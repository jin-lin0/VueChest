import { ref, computed, watch } from 'vue'
import { defineStore } from 'pinia'
import { applyStoragePatch, getStorage, setStorage } from '@/lib/storage'
import { STORAGE_KEYS } from '@/config'
import { api } from '@/lib/request'
import { musicApi } from '@/lib/musicApi'
import { useAuthStore } from '@/stores/auth'
import { useToast } from '@/composables/useToast'
import { createLatestOnly } from '@/utils/common'
import {
  formatMusicDuration as formatDuration,
  parseLyrics,
  parseMusicAlbum as parseAlbum,
  parseMusicArtist as parseArtist,
  parseMusicPlaylist as parsePlaylist,
  parseNeteaseSong,
} from './music-parsers'
import type {
  Album,
  Artist,
  FavoriteGroup,
  HotSearch,
  LyricLine,
  Playlist,
  SearchSuggest,
  Song,
} from './music-types'

export type {
  Album,
  Artist,
  FavoriteGroup,
  HotSearch,
  LyricLine,
  Playlist,
  SearchSuggest,
  Song,
  SuggestItem,
} from './music-types'

// 首次登录迁移本地收藏时的分批大小：服务端 routes/musicFavorites.js 的
// MAX_BATCH_SONGS 是 200，这里留出余量取 100（与 stock/gateway.ts 的报价分批同量级）。
const MIGRATE_BATCH_SIZE = 100

export const useMusicStore = defineStore('music', () => {
  const { addToast } = useToast()
  const auth = useAuthStore()

  const searchQuery = ref('')
  const searchResults = ref<Song[]>([])
  const searchFailed = ref(false)
  const isSearching = ref(false)

  // Player state
  const playlist = ref<Song[]>(getStorage<Song[]>(STORAGE_KEYS.MUSIC_QUEUE, []) || [])
  type Progress = { song: Song; seconds: number; duration: number }
  const progress = ref(getStorage<Progress>(STORAGE_KEYS.MUSIC_PROGRESS))
  const playbackId = ref(0)
  const playbackError = ref('')
  const showLyrics = ref(false)
  // 手动指定的下一首优先于随机和单曲循环，播放后即消费。
  const nextId = ref('')
  const currentIndex = ref(-1)
  const activeSong = ref<Song | null>(null)
  const isPlaying = ref(false)
  const currentTime = ref(0)
  const duration = ref(0)
  const volume = ref(getStorage<number>(STORAGE_KEYS.MUSIC_VOLUME) ?? 0.7)
  const playMode = ref<'list' | 'single' | 'random'>(
    getStorage<'list' | 'single' | 'random'>(STORAGE_KEYS.MUSIC_PLAY_MODE, 'list') || 'list',
  )
  const songUrl = ref('')
  const showPlaylist = ref(false)
  const playerBarVisible = ref(false)
  const lyrics = ref<LyricLine[]>([])
  const isLoadingUrl = ref(false)

  // ===== Discover 发现页 =====
  const personalizedPlaylists = ref<Playlist[]>([]) // 推荐歌单
  const newSongs = ref<Song[]>([]) // 新歌速递
  const isLoadingDiscover = ref(false)
  const playlistCats = ref<string[]>([]) // 歌单分类标签
  const activeCat = ref<string>('全部')
  const catPlaylists = ref<Playlist[]>([]) // 当前分类下的歌单
  const isLoadingCat = ref(false)

  // ===== 搜索增强 =====
  const searchSuggestions = ref<SearchSuggest>({ songs: [], artists: [], albums: [] })
  const hotSearches = ref<HotSearch[]>([])

  // ===== 歌手 / 专辑详情 =====
  const detailView = ref<'none' | 'artist' | 'album'>('none')
  const currentArtist = ref<Artist | null>(null)
  const artistHotSongs = ref<Song[]>([])
  const artistAlbums = ref<Album[]>([])
  const isLoadingArtist = ref(false)
  const currentAlbum = ref<Album | null>(null)
  const albumSongs = ref<Song[]>([])
  const isLoadingAlbum = ref(false)

  // ===== 推荐歌手 / 排行榜（发现页浅入口）=====
  const topArtists = ref<Artist[]>([])
  const isLoadingArtists = ref(false)
  // 网易云歌手按地区筛选（area 码：华语 7 / 欧美 96 / 日本 8 / 韩国 16 / 其他 0）
  const artistCats = [
    { key: '华语', area: 7 },
    { key: '欧美', area: 96 },
    { key: '日本', area: 8 },
    { key: '韩国', area: 16 },
    { key: '其他', area: 0 },
  ]
  const activeArtistArea = ref<number>(7) // 默认华语（7）点亮
  const topBoards = ref<Playlist[]>([]) // 全部榜单（排行榜入口用）
  const isLoadingBoards = ref(false)

  // ===== 相似推荐 =====
  const simiSongs = ref<Song[]>([])
  const isLoadingSimi = ref(false)

  // Search history
  const searchHistory = ref<string[]>(
    getStorage<string[]>(STORAGE_KEYS.MUSIC_SEARCH_HISTORY, []) || [],
  )
  const playHistory = ref<Song[]>(getStorage<Song[]>(STORAGE_KEYS.MUSIC_PLAY_HISTORY, []) || [])

  watch(playlist, (value) => setStorage(STORAGE_KEYS.MUSIC_QUEUE, value.slice(0, 200)), {
    deep: true,
  })
  watch(playMode, (value) => setStorage(STORAGE_KEYS.MUSIC_PLAY_MODE, value))

  // ===== 收藏（我的喜欢 + 用户分组）=====
  // 游客收藏与各账号待同步收藏分别持久化，断网时也不能丢失归属。
  function localFavoritesKey(): string | null {
    if (!auth.isAuthenticated) return STORAGE_KEYS.MUSIC_FAVORITES
    return auth.user?.id == null
      ? null
      : `${STORAGE_KEYS.MUSIC_FAVORITES_PENDING_PREFIX}:${auth.user.id}`
  }
  const readFavorites = (key: string | null) => (key ? (getStorage<Song[]>(key, []) ?? []) : [])
  const localFavorites = ref<Song[]>(readFavorites(localFavoritesKey()))
  const favorites = ref<Song[]>(localFavorites.value)

  // 认领游客数据和本地写入串行执行，避免切换账号时重复认领或清掉新收藏。
  let favoriteStorageTask = Promise.resolve()
  function writeFavoriteStorage(write: () => Promise<void>): Promise<void> {
    const task = favoriteStorageTask.then(write)
    favoriteStorageTask = task.catch(() => {})
    return task
  }

  function claimGuestFavorites(key: string, isCurrent: () => boolean): Promise<void> {
    return writeFavoriteStorage(async () => {
      if (!isCurrent()) return
      const guest = readFavorites(STORAGE_KEYS.MUSIC_FAVORITES)
      if (guest.length) {
        const owned = readFavorites(key)
        const ids = new Set(owned.map((song) => song.id))
        await applyStoragePatch({
          [key]: [...owned, ...guest.filter((song) => !ids.has(song.id))],
          [STORAGE_KEYS.MUSIC_FAVORITES]: [],
        })
      }
      localFavorites.value = readFavorites(localFavoritesKey())
      if (!groupsLoaded.value) favorites.value = localFavorites.value
    })
  }

  // 登录后的收藏分组（含默认组“我的喜欢”与用户自建组）
  const favoriteGroups = ref<FavoriteGroup[]>([])
  const groupsLoaded = ref(false)
  const isSyncingFavorites = ref(false)
  let favoritesEpoch = 0
  let favoritesLoad: Promise<boolean> | null = null
  const pendingFavoriteChanges = new Set<string>()

  // 收藏属于账号。切换或退出后立即清空账号镜像，迟到的请求也必须失效。
  watch(
    [() => auth.token, () => auth.user?.id, () => auth.isAuthenticated],
    () => {
      favoritesEpoch += 1
      favoritesLoad = null
      pendingFavoriteChanges.clear()
      groupsLoaded.value = false
      isSyncingFavorites.value = false
      favoriteGroups.value = []
      localFavorites.value = readFavorites(localFavoritesKey())
      favorites.value = localFavorites.value
    },
    { flush: 'sync' },
  )

  function favoriteSession() {
    const epoch = favoritesEpoch
    const token = auth.token
    const userId = auth.user?.id
    return () =>
      auth.isAuthenticated &&
      favoritesEpoch === epoch &&
      auth.token === token &&
      auth.user?.id === userId
  }

  const currentSong = computed(() => {
    if (currentIndex.value >= 0 && currentIndex.value < playlist.value.length) {
      return playlist.value[currentIndex.value]
    }
    return null
  })

  const currentLyricIndex = computed(() => {
    if (lyrics.value.length === 0) return -1
    let idx = -1
    for (let i = 0; i < lyrics.value.length; i++) {
      if (lyrics.value[i].time <= currentTime.value) {
        idx = i
      } else {
        break
      }
    }
    return idx
  })

  const isFavorite = computed(() => {
    const song = activeSong.value || currentSong.value
    if (!song) return false
    return favorites.value.some((s) => s.id === song.id)
  })

  const saveSearchHistory = () => {
    setStorage(STORAGE_KEYS.MUSIC_SEARCH_HISTORY, searchHistory.value)
  }

  const addSearchHistory = (keyword: string) => {
    const q = keyword.trim()
    if (!q) return
    searchHistory.value = searchHistory.value.filter((s) => s !== q)
    searchHistory.value.unshift(q)
    if (searchHistory.value.length > 15) searchHistory.value.pop()
    saveSearchHistory()
  }

  const removeSearchHistory = (keyword: string) => {
    searchHistory.value = searchHistory.value.filter((s) => s !== keyword)
    saveSearchHistory()
  }

  const clearSearchHistory = () => {
    searchHistory.value = []
    saveSearchHistory()
  }

  // 每类可重入请求独立持有时序守卫，旧响应不得更新结果或 loading。
  const beginSearch = createLatestOnly()
  const beginSuggest = createLatestOnly()
  const beginPlaylistTracks = createLatestOnly()
  const beginCatPlaylists = createLatestOnly()
  const beginArtistList = createLatestOnly()
  const beginArtist = createLatestOnly()
  const beginAlbum = createLatestOnly()
  const beginSimiSongs = createLatestOnly()

  const searchSongs = async (keyword: string) => {
    const q = keyword.trim()
    if (!q) return
    const isCurrent = beginSearch()
    searchFailed.value = false
    isSearching.value = true
    searchQuery.value = q
    addSearchHistory(q)
    try {
      const result = (await musicApi.search(q)) as Record<string, unknown>
      if (!isCurrent()) return
      const songs =
        ((result.result as Record<string, unknown>)?.songs as Record<string, unknown>[]) || []
      searchResults.value = songs.map(parseNeteaseSong)
    } catch (e) {
      console.error('Search failed:', e)
      // 过期请求的失败与当前结果无关，不能把已经拿到的新结果清空
      if (!isCurrent()) return
      searchFailed.value = true
      searchResults.value = []
    } finally {
      // 过期请求结束时还有更新的请求在飞，转圈要继续
      if (isCurrent()) isSearching.value = false
    }
  }

  const loadPlaylistTracks = async (playlistId: string) => {
    // 这里换的是**整个播放队列**，过期响应盖上来等于队列变成了用户没点的那个歌单
    const isCurrent = beginPlaylistTracks()
    try {
      const data = await musicApi.playlistTracks(playlistId)
      if (!isCurrent()) return
      const tracks = (data || []).map(parseNeteaseSong)
      const newPlaylist = [...new Map(tracks.map((song) => [song.id, song])).values()]
      const playingSongId = activeSong.value?.id
      if (!newPlaylist.length) {
        addToast('warning', '歌单暂无可播放歌曲')
        return false
      }
      nextId.value = ''
      playlist.value = newPlaylist

      if (playingSongId) {
        // 正在播放歌曲时，尝试在新列表中找到同一首歌
        const idx = newPlaylist.findIndex((s) => s.id === playingSongId)
        currentIndex.value = idx >= 0 ? idx : -1
      } else currentIndex.value = -1
      return true
    } catch {
      if (isCurrent()) addToast('error', '歌单加载失败，请重试')
      return false
    }
  }

  function saveProgress() {
    const song = activeSong.value
    if (!song || playbackError.value || !Number.isFinite(currentTime.value)) return
    const seconds =
      duration.value && currentTime.value >= duration.value - 1 ? 0 : Math.max(0, currentTime.value)
    progress.value = { song, seconds, duration: duration.value }
    setStorage(STORAGE_KEYS.MUSIC_PROGRESS, progress.value)
  }

  function moveSong(from: number, to: number) {
    const list = playlist.value
    if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return
    const anchor = activeSong.value || currentSong.value
    list.splice(to, 0, ...list.splice(from, 1))
    currentIndex.value = anchor ? list.findIndex((item) => item.id === anchor.id) : -1
    nextId.value = ''
  }

  function queueNext(song: Song) {
    if (song.id === activeSong.value?.id) return
    beginPlaylistTracks()
    const others = playlist.value.filter((item) => item.id !== song.id)
    const current = others.findIndex((item) => item.id === activeSong.value?.id)
    others.splice(current + 1, 0, song)
    playlist.value = others
    currentIndex.value = current
    nextId.value = song.id
    addToast('success', '已设为下一首')
  }

  function appendSongs(songs: Song[]) {
    beginPlaylistTracks()
    const ids = new Set(playlist.value.map((item) => item.id))
    let count = 0
    for (const song of songs) {
      if (ids.has(song.id)) continue
      ids.add(song.id)
      playlist.value.push(song)
      count++
    }
    addToast('success', count ? '已加入 ' + count + ' 首' : '歌曲已在队列中')
  }

  async function getLyrics(song: Song, ticket: number) {
    try {
      const text = await musicApi.lyric(song.id)
      if (ticket === playbackId.value) lyrics.value = parseLyrics(text)
    } catch {
      if (ticket === playbackId.value) lyrics.value = []
    }
  }

  function failPlayback(message: string) {
    playbackError.value = message
    isPlaying.value = false
    isLoadingUrl.value = false
  }

  async function playSong(song: Song, list?: Song[], seconds = 0) {
    beginPlaylistTracks()
    nextId.value = ''
    if (list) playlist.value = [...new Map(list.map((item) => [item.id, item])).values()]
    if (!playlist.value.some((item) => item.id === song.id)) playlist.value.push(song)
    currentIndex.value = playlist.value.findIndex((item) => item.id === song.id)
    const ticket = ++playbackId.value
    isLoadingUrl.value = true
    playbackError.value = ''
    songUrl.value = ''
    lyrics.value = []
    simiSongs.value = []
    currentTime.value = Number.isFinite(seconds) ? Math.max(0, seconds) : 0
    duration.value = 0
    activeSong.value = song
    playerBarVisible.value = true
    try {
      songUrl.value = musicApi.songUrlPath(song.id)
    } catch {
      songUrl.value = ''
    }
    if (!songUrl.value) {
      failPlayback('无法获取播放地址')
      return false
    }
    isPlaying.value = true
    playHistory.value = [song, ...playHistory.value.filter((item) => item.id !== song.id)].slice(
      0,
      80,
    )
    setStorage(STORAGE_KEYS.MUSIC_PLAY_HISTORY, playHistory.value)
    void getLyrics(song, ticket)
    void fetchSimiSongs(song.id)
    return true
  }

  function togglePlay() {
    if (activeSong.value && playbackError.value) {
      void playSong(activeSong.value, undefined, currentTime.value)
    } else if (activeSong.value) isPlaying.value = !isPlaying.value
    else if (progress.value) void playSong(progress.value.song, undefined, progress.value.seconds)
    else if (playlist.value.length) void playSong(playlist.value[0])
  }

  function closePlayer() {
    saveProgress()
    ++playbackId.value
    void fetchSimiSongs('')
    playerBarVisible.value = false
    isLoadingUrl.value = false
    isPlaying.value = false
    showLyrics.value = false
    playbackError.value = ''
    activeSong.value = null
    songUrl.value = ''
    currentIndex.value = -1
    lyrics.value = []
    currentTime.value = duration.value = 0
  }

  // 预取和切歌共用同一次随机选择，队列或播放模式变化时重新计算。
  const nextInQueue = computed(() => {
    const queue = playlist.value
    if (!queue.length) return null
    if (nextId.value) {
      const requested = queue.find((item) => item.id === nextId.value)
      if (requested) return requested
    }
    const index = currentIndex.value
    if (playMode.value === 'random' && queue.length > 1) {
      const count = index < 0 ? queue.length : queue.length - 1
      return queue[(index + 1 + Math.floor(Math.random() * count)) % queue.length]
    }
    return queue[(index + 1) % queue.length]
  })

  // 单曲循环只影响自然播完，显式点播和手动切歌仍按队列走。
  const nextSong = computed(() =>
    playMode.value === 'single' && !nextId.value && currentSong.value
      ? currentSong.value
      : nextInQueue.value,
  )

  function playNext(ended = false) {
    const next = ended ? nextSong.value : nextInQueue.value
    if (next) void playSong(next)
  }

  function playPrev() {
    const n = playlist.value.length
    if (n === 0) return
    const index =
      playMode.value === 'random'
        ? Math.floor(Math.random() * n)
        : currentIndex.value < 0
          ? n - 1
          : (currentIndex.value + n - 1) % n
    void playSong(playlist.value[index])
  }

  const setVolume = (v: number) => {
    volume.value = Math.max(0, Math.min(1, v))
    setStorage(STORAGE_KEYS.MUSIC_VOLUME, volume.value)
  }

  const getDefaultGroup = (): FavoriteGroup | null =>
    favoriteGroups.value.find((g) => g.isDefault) || null

  // 收藏每批迁移最多 100 首，仅清理服务端确认收到的歌曲。
  // 未迁移记录保留账号归属，供该账号重试。
  const migrateLocalFavorites = async (
    groups: FavoriteGroup[],
    storageKey: string,
    isCurrent: () => boolean,
  ): Promise<{ groups: FavoriteGroup[]; remaining: number } | null> => {
    const persisted = [...readFavorites(storageKey)]
    const def = groups.find((group) => group.isDefault)
    if (!def || persisted.length === 0) return { groups, remaining: persisted.length }

    const idsIn = (items: FavoriteGroup[]) =>
      new Set((items.find((group) => group.isDefault)?.songs ?? []).map((song) => song.id))
    const onboard = idsIn(groups)
    const pending = persisted.filter((song) => !onboard.has(song.id))

    for (let offset = 0; offset < pending.length; offset += MIGRATE_BATCH_SIZE) {
      // 每一批发送前都核对账号，不能在旧请求返回后借新账号的 token 继续迁移。
      if (!isCurrent()) return null
      try {
        await api.post(`/api/music-favorites/groups/${def.id}/songs/batch`, {
          songs: pending.slice(offset, offset + MIGRATE_BATCH_SIZE),
        })
      } catch {
        // 是否清理本地副本由最终服务端列表决定。
      }
    }

    if (!isCurrent()) return null
    if (pending.length) {
      try {
        const { data } = await api.get<{ data: FavoriteGroup[] }>('/api/music-favorites/groups')
        if (!isCurrent()) return null
        if (!data.some((group) => group.isDefault))
          return { groups, remaining: readFavorites(storageKey).length }
        groups = data
      } catch {
        return { groups, remaining: readFavorites(storageKey).length }
      }
    }

    const server = idsIn(groups)
    const migrated = new Set(persisted.filter((song) => server.has(song.id)).map((song) => song.id))
    await writeFavoriteStorage(async () => {
      if (!isCurrent()) return
      const leftover = readFavorites(storageKey).filter((song) => !migrated.has(song.id))
      await applyStoragePatch({ [storageKey]: leftover })
      if (isCurrent()) localFavorites.value = leftover
    })
    return { groups, remaining: readFavorites(storageKey).length }
  }

  // 同一会话的并发调用共用完成结果；账号变化后可立即开始新一轮加载。
  const loadFavoriteGroups = (): Promise<boolean> => {
    const storageKey = localFavoritesKey()
    if (!auth.isAuthenticated || !storageKey) return Promise.resolve(false)
    if (favoritesLoad) return favoritesLoad
    const isCurrent = favoriteSession()
    isSyncingFavorites.value = true
    const task = (async () => {
      try {
        await claimGuestFavorites(storageKey, isCurrent)
        if (!isCurrent()) return false
        const { data } = await api.get<{ data: FavoriteGroup[] }>('/api/music-favorites/groups')
        if (!isCurrent()) return false
        if (!data.some((group) => group.isDefault)) throw new Error('收藏数据缺少默认分组')
        const result = await migrateLocalFavorites(data, storageKey, isCurrent)
        if (!result || !isCurrent()) return false
        favoriteGroups.value = result.groups
        favorites.value = getDefaultGroup()?.songs ?? []
        groupsLoaded.value = true
        if (result.remaining > 0) {
          addToast(
            'warning',
            `有 ${result.remaining} 首收藏未能同步到账号，已保留在本地，下次加载此账号收藏时会自动重试`,
          )
        }
        return true
      } catch (error) {
        if (isCurrent()) console.error('加载音乐收藏分组失败:', error)
        return false
      } finally {
        if (isCurrent()) {
          isSyncingFavorites.value = false
          favoritesLoad = null
        }
      }
    })()
    favoritesLoad = task
    return task
  }

  // 打开收藏页时调用：上次没加载成功就重试，已成功则什么都不做。
  // 逻辑放这里而不是模板里，一是模板保持哑的，二是「重试 / 不重试」这个判断能被单测覆盖。
  const ensureFavoriteGroupsLoaded = async (): Promise<boolean> => {
    if (groupsLoaded.value) return true
    return loadFavoriteGroups()
  }

  // 点击爱心：切换“我的喜欢”成员（登录→服务端，未登录→本地）
  const toggleFavoriteSong = async (song: Song) => {
    const epoch = favoritesEpoch
    const storageKey = localFavoritesKey()
    const key = `${epoch}:${song.id}`
    if (pendingFavoriteChanges.has(key)) return
    pendingFavoriteChanges.add(key)
    const desired = !favorites.value.some((item) => item.id === song.id)
    const isCurrent = auth.isAuthenticated
      ? favoriteSession()
      : () => favoritesEpoch === epoch && !auth.isAuthenticated

    try {
      // 加载/迁移完成后落实本次点击的意图，不能先改本地，再被云端旧快照覆盖。
      if (favoritesLoad) await favoritesLoad
      if (!isCurrent()) return
      if (auth.isAuthenticated && groupsLoaded.value) {
        const def = getDefaultGroup()
        if (!def || def.songs.some((item) => item.id === song.id) === desired) return
        if (desired) {
          await api.post(`/api/music-favorites/groups/${def.id}/songs`, { song })
        } else {
          await api.delete(
            `/api/music-favorites/groups/${def.id}/songs/${encodeURIComponent(song.id)}`,
          )
        }
        if (!isCurrent()) return
        const others = def.songs.filter((item) => item.id !== song.id)
        def.songs = desired ? [...others, song] : others
        favorites.value = [...def.songs]
      } else {
        if (!storageKey) throw new Error('账号信息尚未加载')
        await writeFavoriteStorage(async () => {
          if (!isCurrent()) return
          const others = readFavorites(storageKey).filter((item) => item.id !== song.id)
          const items = desired ? [...others, song] : others
          await applyStoragePatch({ [storageKey]: items })
          if (isCurrent()) {
            localFavorites.value = items
            favorites.value = items
          }
        })
      }
    } catch (error) {
      if (isCurrent()) {
        console.error('同步“我的喜欢”失败:', error)
        addToast('error', '收藏未能保存，请稍后重试')
      }
    } finally {
      pendingFavoriteChanges.delete(key)
    }
  }

  const isFavoriteSong = (songId: string) => {
    return favorites.value.some((s) => s.id === songId)
  }

  // 新建收藏分组（登录后可用）
  const createFavoriteGroup = async (name: string): Promise<FavoriteGroup | null> => {
    const authStore = useAuthStore()
    if (!authStore.isAuthenticated) return null
    const isCurrent = favoriteSession()
    try {
      const { data } = await api.post<{ data: FavoriteGroup }>('/api/music-favorites/groups', {
        name,
      })
      if (!isCurrent()) return null
      favoriteGroups.value = [...favoriteGroups.value, data]
      return data
    } catch (e) {
      console.error('创建收藏分组失败:', e)
      return null
    }
  }

  // 删除收藏分组（默认组不可删）
  const deleteFavoriteGroup = async (groupId: number) => {
    const authStore = useAuthStore()
    if (!authStore.isAuthenticated) return
    const isCurrent = favoriteSession()
    try {
      await api.delete(`/api/music-favorites/groups/${groupId}`)
      if (!isCurrent()) return
      favoriteGroups.value = favoriteGroups.value.filter((g) => g.id !== groupId)
    } catch (e) {
      console.error('删除收藏分组失败:', e)
    }
  }

  // 把歌曲加入某分组（已存在则忽略）
  const addToGroup = async (song: Song, groupId: number) => {
    const authStore = useAuthStore()
    if (!authStore.isAuthenticated) return
    const g = favoriteGroups.value.find((x) => x.id === groupId)
    if (!g || g.songs.some((s) => s.id === song.id)) return
    const isCurrent = favoriteSession()
    try {
      await api.post(`/api/music-favorites/groups/${groupId}/songs`, { song })
      if (!isCurrent()) return
      if (!g.songs.some((item) => item.id === song.id)) g.songs = [...g.songs, song]
      if (g.isDefault) favorites.value = [...g.songs]
    } catch (e) {
      console.error('加入分组失败:', e)
    }
  }

  // 从某分组移除歌曲
  const removeFromGroup = async (songId: string, groupId: number) => {
    const authStore = useAuthStore()
    if (!authStore.isAuthenticated) return
    const g = favoriteGroups.value.find((x) => x.id === groupId)
    if (!g) return
    const isCurrent = favoriteSession()
    try {
      await api.delete(`/api/music-favorites/groups/${groupId}/songs/${songId}`)
      if (!isCurrent()) return
      g.songs = g.songs.filter((s) => s.id !== songId)
      if (g.isDefault) favorites.value = [...g.songs]
    } catch (e) {
      console.error('移出分组失败:', e)
    }
  }

  // 批量操作在整个异步期间绑定同一账号；云端批量加入后重新取回真实分组。
  async function changeSongs(songs: Song[], remove = false, groupId?: number) {
    const epoch = favoritesEpoch
    const current = () => epoch === favoritesEpoch
    const distinct = [...new Map(songs.map((song) => [song.id, song])).values()]
    if (!distinct.length) return false
    try {
      if (auth.isAuthenticated && !groupsLoaded.value) await ensureFavoriteGroupsLoaded()
      if (!current()) return false
      if (auth.isAuthenticated && groupsLoaded.value) {
        const group =
          groupId == null ? getDefaultGroup() : favoriteGroups.value.find((g) => g.id === groupId)
        if (!group) throw Error()
        if (remove) {
          for (const song of distinct) {
            if (!current()) return false
            await removeFromGroup(song.id, group.id)
          }
        } else {
          for (let i = 0; i < distinct.length; i += MIGRATE_BATCH_SIZE) {
            if (!current()) return false
            await api.post('/api/music-favorites/groups/' + group.id + '/songs/batch', {
              songs: distinct.slice(i, i + MIGRATE_BATCH_SIZE),
            })
          }
          if (!current() || !(await loadFavoriteGroups())) throw Error()
        }
        if (!current()) return false
        const saved = favoriteGroups.value.find((g) => g.id === group.id)
        if (!saved || distinct.some((s) => saved.songs.some((item) => item.id === s.id) === remove))
          throw Error()
      } else {
        const key = localFavoritesKey()
        if (!key || groupId) throw Error()
        await writeFavoriteStorage(async () => {
          if (!current()) return
          const map = new Map(readFavorites(key).map((song) => [song.id, song]))
          distinct.forEach((song) => (remove ? map.delete(song.id) : map.set(song.id, song)))
          const items = [...map.values()]
          await applyStoragePatch({ [key]: items })
          if (current()) localFavorites.value = favorites.value = items
        })
      }
      if (!current()) return false
      addToast('success', remove ? '已从歌单移除' : '已收藏到歌单')
      return true
    } catch {
      if (current()) addToast('error', '部分歌曲未能保存，请重试')
      return false
    }
  }

  const isInGroup = (songId: string, groupId: number) => {
    const g = favoriteGroups.value.find((x) => x.id === groupId)
    return !!g?.songs.some((s) => s.id === songId)
  }

  const toggleFavorite = () => {
    const song = activeSong.value || currentSong.value
    if (song) toggleFavoriteSong(song)
  }

  const cyclePlayMode = () => {
    const modes: Array<'list' | 'single' | 'random'> = ['list', 'single', 'random']
    const idx = modes.indexOf(playMode.value)
    playMode.value = modes[(idx + 1) % modes.length]
  }

  function removeFromQueue(ids: string[]) {
    const removed = new Set(ids)
    const current = activeSong.value
    const before = playlist.value
    const index = currentIndex.value
    if (removed.has(nextId.value)) nextId.value = ''
    playlist.value = before.filter((song) => !removed.has(song.id))
    if (current && removed.has(current.id)) {
      const next =
        before.slice(index + 1).find((song) => !removed.has(song.id)) || playlist.value[0]
      if (isPlaying.value && next) void playSong(next)
      else closePlayer()
    } else currentIndex.value = playlist.value.findIndex((song) => song.id === current?.id)
  }
  function removeSongFromPlaylist(index: number) {
    const song = playlist.value[index]
    if (song) removeFromQueue([song.id])
  }
  function clearPlaylist() {
    beginPlaylistTracks()
    closePlayer()
    nextId.value = ''
    playlist.value = []
  }

  const shufflePlaylist = () => {
    nextId.value = ''
    const currentId = activeSong.value?.id
    const shuffled = [...playlist.value]
    for (let index = shuffled.length - 1; index > 0; index -= 1) {
      const randomIndex = Math.floor(Math.random() * (index + 1))
      ;[shuffled[index], shuffled[randomIndex]] = [shuffled[randomIndex], shuffled[index]]
    }
    playlist.value = shuffled
    currentIndex.value = currentId ? shuffled.findIndex((item) => item.id === currentId) : -1
  }

  function removeHistory(ids: string[]) {
    const removed = new Set(ids)
    playHistory.value = playHistory.value.filter((item) => !removed.has(item.id))
    setStorage(STORAGE_KEYS.MUSIC_PLAY_HISTORY, playHistory.value)
    if (progress.value && removed.has(progress.value.song.id)) {
      progress.value = null
      setStorage(STORAGE_KEYS.MUSIC_PROGRESS, null)
    }
  }
  const clearPlayHistory = () => {
    progress.value = null
    setStorage(STORAGE_KEYS.MUSIC_PROGRESS, null)
    playHistory.value = []
    setStorage(STORAGE_KEYS.MUSIC_PLAY_HISTORY, [])
  }

  const removePlayHistoryItem = (songId: string) => removeHistory([songId])

  // ===== Discover 发现页 =====
  const fetchDiscover = async () => {
    if (personalizedPlaylists.value.length > 0 && newSongs.value.length > 0) return
    isLoadingDiscover.value = true
    try {
      const [pl, ns] = await Promise.all([
        musicApi.personalized(12).catch(() => null),
        musicApi.topSong(0).catch(() => null),
      ])
      const results = (pl?.result as Record<string, unknown>[]) || []
      personalizedPlaylists.value = results.map(parsePlaylist)
      const data = (ns?.data as Record<string, unknown>[]) || []
      newSongs.value = data.slice(0, 24).map(parseNeteaseSong)
    } catch (e) {
      console.error('Fetch discover failed:', e)
    } finally {
      isLoadingDiscover.value = false
    }
  }

  const playRandom = async (): Promise<Song | null> => {
    let source = playlist.value.length
      ? playlist.value
      : favorites.value.length
        ? favorites.value
        : playHistory.value

    if (!source.length) {
      await fetchDiscover()
      source = newSongs.value
    }
    if (!source.length) return null

    const alternatives = source.filter((song) => song.id !== activeSong.value?.id)
    const candidates = alternatives.length ? alternatives : source
    const song = candidates[Math.floor(Math.random() * candidates.length)]
    if (!song) return null
    const played = await playSong(song, source)
    return played ? song : null
  }

  const fetchPlaylistCats = async () => {
    if (playlistCats.value.length > 0) return
    try {
      const data = await musicApi.playlistCatlist()
      const sub = (data.sub as Record<string, unknown>[]) || []
      // 取热门标签（hot 优先），最多 14 个
      const hot = sub.filter((s) => s.hot).map((s) => s.name as string)
      const rest = sub.filter((s) => !s.hot).map((s) => s.name as string)
      playlistCats.value = ['全部', ...hot, ...rest].slice(0, 15)
    } catch (e) {
      console.error('Fetch catlist failed:', e)
      playlistCats.value = ['全部', '华语', '流行', '摇滚', '民谣', '电子']
    }
  }

  const fetchCatPlaylists = async (cat: string) => {
    // activeCat 同步落地（标签立刻高亮），列表异步到达——过期响应会让两者对不上
    const isCurrent = beginCatPlaylists()
    activeCat.value = cat
    isLoadingCat.value = true
    try {
      const data = await musicApi.topPlaylist(cat)
      if (!isCurrent()) return
      const playlists = (data.playlists as Record<string, unknown>[]) || []
      catPlaylists.value = playlists.map(parsePlaylist)
    } catch (e) {
      console.error('Fetch category playlists failed:', e)
      if (!isCurrent()) return
      catPlaylists.value = []
    } finally {
      if (isCurrent()) isLoadingCat.value = false
    }
  }

  // ===== 搜索增强 =====
  const fetchSearchSuggest = async (keyword: string) => {
    const q = keyword.trim()
    if (!q) {
      clearSuggestions()
      return
    }
    const isCurrent = beginSuggest()
    try {
      const data = await musicApi.searchSuggest(q)
      if (!isCurrent()) return
      const result = (data.result as Record<string, unknown>) || {}
      const songs = ((result.songs as Record<string, unknown>[]) || []).map((s) => ({
        id: String(s.id),
        name: s.name as string,
        extra: ((s.artists as Record<string, unknown>[]) || [])
          .map((a) => a.name as string)
          .join(' / '),
      }))
      const artists = ((result.artists as Record<string, unknown>[]) || []).map((a) => ({
        id: String(a.id),
        name: a.name as string,
        picUrl: (a.img1v1Url as string) || (a.picUrl as string) || '',
      }))
      const albums = ((result.albums as Record<string, unknown>[]) || []).map((al) => ({
        id: String(al.id),
        name: al.name as string,
        extra: ((al.artist as Record<string, unknown>)?.name as string) || '',
        picUrl: (al.picUrl as string) || '',
      }))
      searchSuggestions.value = { songs, artists, albums }
    } catch (e) {
      console.error('Fetch suggest failed:', e)
      if (!isCurrent()) return
      clearSuggestions()
    }
  }

  const clearSuggestions = () => {
    beginSuggest()
    searchSuggestions.value = { songs: [], artists: [], albums: [] }
  }

  const fetchHotSearches = async () => {
    if (hotSearches.value.length > 0) return
    try {
      const data = await musicApi.searchHot()
      const list = (data.data as Record<string, unknown>[]) || []
      hotSearches.value = list.slice(0, 12).map((h) => ({
        searchWord: h.searchWord as string,
        score: (h.score as number) || 0,
        iconUrl: (h.iconUrl as string) || '',
        content: (h.content as string) || '',
      }))
    } catch (e) {
      console.error('Fetch hot searches failed:', e)
    }
  }

  // ===== 歌手 / 专辑详情 =====
  const openArtist = async (artistId: string) => {
    if (!artistId) return
    const isCurrent = beginArtist()
    detailView.value = 'artist'
    isLoadingArtist.value = true
    currentArtist.value = null
    artistHotSongs.value = []
    artistAlbums.value = []
    try {
      const [detail, albums] = await Promise.all([
        musicApi.artist(artistId),
        musicApi.artistAlbum(artistId, 30).catch(() => null),
      ])
      if (!isCurrent()) return
      const a = (detail.artist as Record<string, unknown>) || {}
      currentArtist.value = {
        id: String(a.id ?? artistId),
        name: (a.name as string) || '未知歌手',
        picUrl: (a.picUrl as string) || (a.img1v1Url as string) || '',
        musicSize: a.musicSize as number | undefined,
        albumSize: a.albumSize as number | undefined,
        briefDesc: a.briefDesc as string | undefined,
      }
      artistHotSongs.value = ((detail.hotSongs as Record<string, unknown>[]) || []).map(
        parseNeteaseSong,
      )
      const hotAlbums = (albums?.hotAlbums as Record<string, unknown>[]) || []
      artistAlbums.value = hotAlbums.map(parseAlbum)
    } catch (e) {
      console.error('Open artist failed:', e)
    } finally {
      if (isCurrent()) isLoadingArtist.value = false
    }
  }

  const openAlbum = async (albumId: string) => {
    if (!albumId) return
    const isCurrent = beginAlbum()
    detailView.value = 'album'
    isLoadingAlbum.value = true
    currentAlbum.value = null
    albumSongs.value = []
    try {
      const data = await musicApi.album(albumId)
      if (!isCurrent()) return
      const al = (data.album as Record<string, unknown>) || {}
      currentAlbum.value = parseAlbum(al)
      albumSongs.value = ((data.songs as Record<string, unknown>[]) || []).map(parseNeteaseSong)
    } catch (e) {
      console.error('Open album failed:', e)
    } finally {
      if (isCurrent()) isLoadingAlbum.value = false
    }
  }

  const closeDetail = () => {
    detailView.value = 'none'
  }

  // 分类歌手（默认华语，切换分类时调用，刷新列表）
  const fetchArtistList = async (area: number, limit = 30) => {
    const isCurrent = beginArtistList()
    isLoadingArtists.value = true
    activeArtistArea.value = area
    try {
      const data = (await musicApi.artistList(area, limit)) as Record<string, unknown>
      if (!isCurrent()) return
      const list = (data.artists as Record<string, unknown>[]) || []
      topArtists.value = list.map(parseArtist)
    } catch (e) {
      console.error('Fetch artist list failed:', e)
      if (!isCurrent()) return
      topArtists.value = []
    } finally {
      if (isCurrent()) isLoadingArtists.value = false
    }
  }

  // 全部榜单（排行榜入口用），只需拉一次
  const fetchTopBoards = async () => {
    if (topBoards.value.length > 0) return
    isLoadingBoards.value = true
    try {
      const data = (await musicApi.toplist()) as Record<string, unknown>
      const list = (data.list as Record<string, unknown>[]) || []
      topBoards.value = list.map((item) => ({
        id: String(item.id),
        name: item.name as string,
        coverUrl: (item.coverImgUrl as string) || '',
        trackCount: (item.trackCount as number) || 0,
        description: (item.description as string) || '',
        server: 'netease',
      }))
    } catch (e) {
      console.error('Fetch top boards failed:', e)
      topBoards.value = []
    } finally {
      isLoadingBoards.value = false
    }
  }

  // ===== 相似推荐 =====
  const fetchSimiSongs = async (songId: string) => {
    const isCurrent = beginSimiSongs()
    if (!songId) {
      simiSongs.value = []
      isLoadingSimi.value = false
      return
    }
    isLoadingSimi.value = true
    try {
      const data = await musicApi.simiSong(songId, 20)
      if (!isCurrent()) return
      simiSongs.value = ((data.songs as Record<string, unknown>[]) || []).map(parseNeteaseSong)
    } catch (e) {
      console.error('Fetch similar songs failed:', e)
      if (!isCurrent()) return
      simiSongs.value = []
    } finally {
      if (isCurrent()) isLoadingSimi.value = false
    }
  }

  return {
    searchFailed,
    progress,
    playbackId,
    playbackError,
    showLyrics,
    saveProgress,
    queueNext,
    moveSong,
    appendSongs,
    changeSongs,
    failPlayback,
    searchQuery,
    searchResults,
    isSearching,
    playlist,
    currentIndex,
    activeSong,
    isPlaying,
    currentTime,
    duration,
    volume,
    playMode,
    songUrl,
    showPlaylist,
    playerBarVisible,
    lyrics,
    isLoadingUrl,
    // discover
    personalizedPlaylists,
    newSongs,
    isLoadingDiscover,
    playlistCats,
    activeCat,
    catPlaylists,
    isLoadingCat,
    // search enhance
    searchSuggestions,
    hotSearches,
    // detail
    detailView,
    currentArtist,
    artistHotSongs,
    artistAlbums,
    isLoadingArtist,
    currentAlbum,
    albumSongs,
    isLoadingAlbum,
    // 推荐歌手 / 排行榜
    topArtists,
    isLoadingArtists,
    artistCats,
    activeArtistArea,
    topBoards,
    isLoadingBoards,
    // similar
    simiSongs,
    isLoadingSimi,
    searchHistory,
    playHistory,
    favorites,
    favoriteGroups,
    groupsLoaded,
    isSyncingFavorites,
    currentSong,
    nextSong,
    currentLyricIndex,
    isFavorite,
    searchSongs,
    loadPlaylistTracks,
    playSong,
    // new methods
    fetchDiscover,
    playRandom,
    fetchPlaylistCats,
    fetchCatPlaylists,
    fetchSearchSuggest,
    clearSuggestions,
    fetchHotSearches,
    openArtist,
    openAlbum,
    closeDetail,
    fetchArtistList,
    fetchTopBoards,
    fetchSimiSongs,
    togglePlay,
    closePlayer,
    playNext,
    playPrev,
    setVolume,
    toggleFavorite,
    isFavoriteSong,
    toggleFavoriteSong,
    loadFavoriteGroups,
    ensureFavoriteGroupsLoaded,
    createFavoriteGroup,
    deleteFavoriteGroup,
    addToGroup,
    removeFromGroup,
    isInGroup,
    cyclePlayMode,
    removeSongFromPlaylist,
    removeFromQueue,
    clearPlaylist,
    shufflePlaylist,
    clearPlayHistory,
    removePlayHistoryItem,
    removeHistory,
    formatDuration,
    removeSearchHistory,
    clearSearchHistory,
  }
})
