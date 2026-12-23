// 音乐上游返回原始 JSON 或歌词文本，使用独立请求层；自有收藏接口仍使用 api。

import { API_BASE } from '@/lib/request'

// /api/netease/* 必须指向自有后端
const BACKEND = API_BASE

// ===== 路由配置表（全仓唯一路径来源）=====
export const MUSIC_ENDPOINTS = {
  // —— 自有后端 /api/netease/*（NeteaseCloudMusicApi 原始 shape）——
  search: (kw: string, limit = 30) =>
    `/api/netease/search?keywords=${encodeURIComponent(kw)}&limit=${limit}`,
  toplist: () => `/api/netease/toplist`,
  personalized: (limit = 12) => `/api/netease/personalized?limit=${limit}`,
  topSong: (type = 0) => `/api/netease/top/song?type=${type}`,
  playlistCatlist: () => `/api/netease/playlist/catlist`,
  topPlaylist: (cat: string, limit = 18) =>
    `/api/netease/top/playlist?limit=${limit}&cat=${encodeURIComponent(cat)}`,
  searchSuggest: (kw: string) => `/api/netease/search/suggest?keywords=${encodeURIComponent(kw)}`,
  searchHot: () => `/api/netease/search/hot`,
  artist: (id: string) => `/api/netease/artist?id=${id}`,
  artistAlbum: (id: string, limit = 30) => `/api/netease/artist/album?id=${id}&limit=${limit}`,
  album: (id: string) => `/api/netease/album?id=${id}`,
  artistList: (area: number, limit = 30) => `/api/netease/artist/list?area=${area}&limit=${limit}`,
  simiSong: (id: string, limit = 20) => `/api/netease/simi/song?id=${id}&limit=${limit}`,

  // —— 自有后端播放器专用接口 ——
  // 歌单曲目：精简后的网易云 track 结构（字段与 parseNeteaseSong 对齐）。
  playlistTracks: (id: string) => `/api/netease/playlist/tracks?id=${id}`,
  // 歌词：纯文本 LRC。
  lyric: (id: string) => `/api/netease/lyric/text?id=${id}`,
  // 播放地址：后端 302 跳转到 CDN 直链，因此这里必须给绝对地址，
  // 否则 <audio src> 会去前端域而不是后端。
  songUrl: (id: string, br = 320000) => `${BACKEND}/api/netease/song/stream?id=${id}&br=${br}`,
  songSource: (id: string) => `/api/netease/song/source?id=${encodeURIComponent(id)}`,
  // Web Audio 需要读取音频字节，由后端读取 CDN 后返回。
  songAudio: (id: string) => `/api/netease/song/audio?id=${encodeURIComponent(id)}`,
}

// ===== 缓存 =====
export const CACHE_TTL = 5 * 60 * 1000

/** 限制包含用户输入的缓存键数量，避免长会话内存持续增长。 */
export const MAX_CACHE_ENTRIES = 300

// 用 Map 而不是普通对象：既保插入顺序（据此淘汰最久未用），也不受原型键（'constructor' 等）干扰。
const cache = new Map<string, { data: unknown; expire: number }>()

/** 空歌词也是有效缓存值，命中判定不能依赖 data 的真假。 */
function readCache<T>(key: string): { hit: boolean; data?: T } {
  const entry = cache.get(key)
  if (!entry) return { hit: false }
  if (Date.now() >= entry.expire) {
    cache.delete(key)
    return { hit: false }
  }
  // 命中即移到末尾：淘汰顺序按「最久未用」而不是「最早写入」
  cache.delete(key)
  cache.set(key, entry)
  return { hit: true, data: entry.data as T }
}

function writeCache(key: string, data: unknown) {
  cache.delete(key)
  cache.set(key, { data, expire: Date.now() + CACHE_TTL })
  if (cache.size <= MAX_CACHE_ENTRIES) return

  // 超限：先批量丢掉已过期的（LRU 顺序下它们必然排在最前面，这里只是把逐条淘汰合成一次），
  // 再从最久未用的开始淘汰到上限。
  const now = Date.now()
  for (const [k, entry] of cache) {
    if (now >= entry.expire) cache.delete(k)
  }
  while (cache.size > MAX_CACHE_ENTRIES) {
    const oldest = cache.keys().next()
    if (oldest.done) break
    cache.delete(oldest.value)
  }
}

// ===== 请求层（第三方结构：无 success 校验，只校验 HTTP 状态）=====
async function requestJson<T>(path: string, base: string, cacheKey?: string): Promise<T> {
  if (cacheKey) {
    const cached = readCache<T>(cacheKey)
    if (cached.hit) return cached.data as T
  }
  const res = await fetch(base + path)
  if (!res.ok) throw new Error(`Music API error: ${res.status}`)
  const data = (await res.json()) as T
  if (cacheKey) writeCache(cacheKey, data)
  return data
}

async function requestText(path: string, base: string, cacheKey?: string): Promise<string> {
  if (cacheKey) {
    const cached = readCache<string>(cacheKey)
    if (cached.hit) return cached.data as string
  }
  const res = await fetch(base + path)
  if (!res.ok) throw new Error(`Music API error: ${res.status}`)
  const text = await res.text()
  if (cacheKey) writeCache(cacheKey, text)
  return text
}

// ===== 业务服务（store 只调这些，不再出现 raw fetch / 硬编码 URL）=====
export const musicApi = {
  // —— netease 后端（base = BACKEND）——
  search(keyword: string, limit = 30) {
    return requestJson<Record<string, unknown>>(
      MUSIC_ENDPOINTS.search(keyword, limit),
      BACKEND,
      `search:${keyword}:${limit}`,
    )
  },
  toplist() {
    return requestJson<Record<string, unknown>>(MUSIC_ENDPOINTS.toplist(), BACKEND, 'toplist')
  },
  personalized(limit = 12) {
    return requestJson<Record<string, unknown>>(
      MUSIC_ENDPOINTS.personalized(limit),
      BACKEND,
      `personalized:${limit}`,
    )
  },
  topSong(type = 0) {
    return requestJson<Record<string, unknown>>(
      MUSIC_ENDPOINTS.topSong(type),
      BACKEND,
      `newsong:${type}`,
    )
  },
  playlistCatlist() {
    return requestJson<Record<string, unknown>>(
      MUSIC_ENDPOINTS.playlistCatlist(),
      BACKEND,
      'catlist',
    )
  },
  topPlaylist(cat: string, limit = 18) {
    return requestJson<Record<string, unknown>>(
      MUSIC_ENDPOINTS.topPlaylist(cat, limit),
      BACKEND,
      `catpl:${cat}:${limit}`,
    )
  },
  searchSuggest(keyword: string) {
    return requestJson<Record<string, unknown>>(
      MUSIC_ENDPOINTS.searchSuggest(keyword),
      BACKEND,
      `suggest:${keyword}`,
    )
  },
  searchHot() {
    return requestJson<Record<string, unknown>>(MUSIC_ENDPOINTS.searchHot(), BACKEND, 'hotsearch')
  },
  artist(id: string) {
    return requestJson<Record<string, unknown>>(MUSIC_ENDPOINTS.artist(id), BACKEND, `artist:${id}`)
  },
  artistAlbum(id: string, limit = 30) {
    return requestJson<Record<string, unknown>>(
      MUSIC_ENDPOINTS.artistAlbum(id, limit),
      BACKEND,
      `artistalbum:${id}:${limit}`,
    )
  },
  album(id: string) {
    return requestJson<Record<string, unknown>>(MUSIC_ENDPOINTS.album(id), BACKEND, `album:${id}`)
  },
  artistList(area: number, limit = 30) {
    return requestJson<Record<string, unknown>>(
      MUSIC_ENDPOINTS.artistList(area, limit),
      BACKEND,
      `artistlist:${area}:${limit}`,
    )
  },
  simiSong(id: string, limit = 20) {
    return requestJson<Record<string, unknown>>(
      MUSIC_ENDPOINTS.simiSong(id, limit),
      BACKEND,
      `simi:${id}:${limit}`,
    )
  },

  // —— 自有后端播放器专用接口 ——
  playlistTracks(id: string) {
    return requestJson<Record<string, unknown>[]>(
      MUSIC_ENDPOINTS.playlistTracks(id),
      BACKEND,
      `playlist:${id}`,
    )
  },
  // 返回可直接作为 <audio src> 的地址（后端 302 跳转到 CDN 直链）
  songUrlPath(id: string, br = 320000) {
    return MUSIC_ENDPOINTS.songUrl(id, br)
  },
  async songSource(id: string, signal: AbortSignal) {
    const response = await fetch(BACKEND + MUSIC_ENDPOINTS.songSource(id), { signal })
    if (!response.ok) throw new Error(`Music API error: ${response.status}`)
    const { url } = await response.json()
    const source = new URL(url)
    if (source.protocol !== 'https:' || source.username || source.password)
      throw new Error('无效的播放地址')
    return source
  },
  async songAudio(id: string, signal: AbortSignal) {
    const response = await fetch(BACKEND + MUSIC_ENDPOINTS.songAudio(id), { signal })
    if (!response.ok) {
      const body = (await response.json().catch(() => null)) as { error?: string } | null
      throw new Error(body?.error || `音频请求失败 ${response.status}`)
    }
    return response.arrayBuffer()
  },
  lyric(id: string) {
    return requestText(MUSIC_ENDPOINTS.lyric(id), BACKEND, `lrc:${id}`)
  },
}
