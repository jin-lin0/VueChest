<script setup lang="ts">
import { ref, computed, watch, onMounted, onUnmounted, defineAsyncComponent } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  ChevronUp,
  ChevronDown,
  ListPlus,
  GripVertical,
  Captions,
  Heart,
  History,
  ListMusic,
  LoaderCircle,
  Music2,
  Pause,
  Piano,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Timer,
  X,
} from '@lucide/vue'
import { useMusicStore } from '@/stores/music'
import { useMusicMediaSession } from '@/apps/music/useMusicMediaSession'
import { useNextSongSource } from '@/apps/music/useNextSongSource'
import { setStorage } from '@/lib/storage'
import { STORAGE_KEYS } from '@/config/storage-keys'
import Drawer from '@/components/common/Drawer.vue'
import EmptyState from '@/components/common/EmptyState.vue'

defineOptions({ name: 'MusicPlayer' })

const music = useMusicStore()
useMusicMediaSession(music)
const takeNextSource = useNextSongSource(music)
const router = useRouter()

function sendToRhythm() {
  const song = music.activeSong || music.currentSong
  if (!song || !music.songUrl) return
  setStorage(STORAGE_KEYS.RHYTHM_SOURCE, {
    id: song.id,
    title: song.name,
    artist: song.artists,
  })
  music.isPlaying = false
  router.push('/rhythm')
}

// —— 播放失败提示 toast ——
const playErrorToast = ref('')
let playErrorTimer: ReturnType<typeof setTimeout> | null = null

const showPlayerToast = (message: string, duration = 3200) => {
  playErrorToast.value = message
  if (playErrorTimer) clearTimeout(playErrorTimer)
  playErrorTimer = setTimeout(() => {
    playErrorToast.value = ''
    playErrorTimer = null
  }, duration)
}

onUnmounted(() => {
  if (playErrorTimer) clearTimeout(playErrorTimer)
})

const QueueSelection = defineAsyncComponent(() => import('@/apps/music/components/SongList.vue'))
const selecting = ref(false)
const NowPlaying = defineAsyncComponent(() => import('@/apps/music/components/NowPlaying.vue'))
// 沉浸式游戏页隐藏播放条，并把空格和方向键等快捷键留给游戏。
const route = useRoute()
const GAME_ROUTE_PREFIXES = ['/snake', '/racing', '/rhythm', '/neon-survivor']
const isGameRoute = computed(() => GAME_ROUTE_PREFIXES.some((p) => route.path.startsWith(p)))

// 播放条作为 App.vue 外壳的 flex 兄弟节点钉在底部（见 App.vue 的 .app / .app-main 布局），
// 预留空间只在根布局发生一次，本组件不再操作 body / 不再向各页面注入逻辑。

// --- Refs ---
const audioRef = ref<HTMLAudioElement | null>(null)
const showLyrics = computed({ get: () => music.showLyrics, set: (v) => (music.showLyrics = v) })
const dragId = ref('')
const drawerTab = ref<'playlist' | 'simi' | 'history'>('playlist')
watch(
  () => music.showPlaylist,
  (open) => {
    if (open) drawerTab.value = 'playlist'
    selecting.value = false
  },
)
const sleepControlRef = ref<HTMLElement | null>(null)
const showSleepMenu = ref(false)
const sleepMinutes = ref(30)
const sleepEndsAt = ref<number | null>(null)
const sleepRemaining = ref(0)
const sleepPresets = [15, 30, 45, 60, 90]
let sleepTimer: ReturnType<typeof setInterval> | null = null

let savedTime = 0
let loadedId = -1
let playAttempt = 0
let usingPreparedSource = false
let retryWhenVisible = false

function persist() {
  if (music.activeSong) music.saveProgress()
}
watch(audioRef, (audio, _, onCleanup) => {
  if (!audio) return
  onCleanup(() => {
    audio.pause()
    audio.removeAttribute('src')
    audio.load()
  })
})

function currentAudio(event: Event) {
  const audio = audioRef.value
  return event.currentTarget === audio && loadedId === music.playbackId ? audio : null
}
function seekTo(seconds: number) {
  const audio = audioRef.value
  if (!audio || !music.duration) return
  audio.currentTime = Math.max(0, Math.min(seconds, music.duration))
  music.currentTime = audio.currentTime
}
function onAudioLoaded(event: Event) {
  const el = currentAudio(event)
  if (!el || !el.readyState) return
  music.duration = Number.isFinite(el.duration) ? el.duration : 0
  if (music.currentTime) seekTo(music.currentTime)
  savedTime = music.currentTime
}
function onTimeUpdate(event: Event) {
  const el = currentAudio(event)
  if (!el || !el.readyState) return
  music.currentTime = el.currentTime
  if (Math.abs(savedTime - el.currentTime) >= 5) {
    persist()
    savedTime = el.currentTime
  }
  if (el.ended) advanceIfEnded()
}
function onPlaying(event: Event) {
  const audio = currentAudio(event)
  if (!audio || audio.paused) return
  usingPreparedSource = retryWhenVisible = false
  music.isLoadingUrl = false
}
function onWaiting(event: Event) {
  if (currentAudio(event) && music.isPlaying) music.isLoadingUrl = true
}
function onPause(event: Event) {
  const audio = currentAudio(event)
  if (!audio?.paused || audio.error || retryWhenVisible) return
  if (audio.ended) advanceIfEnded()
  else music.isPlaying = false
}
function togglePlayPause() {
  if (audioRef.value) music.togglePlay()
}

// 结束时可能依次收到 timeupdate、pause 和 ended，恢复页面时也可能补发。
// playNext 会同步更新 playbackId，旧曲目的后续事件不能再推进队列。
function advanceIfEnded() {
  if (!audioRef.value?.ended || loadedId !== music.playbackId || !music.isPlaying) return
  tickSleepTimer()
  if (music.isPlaying) music.playNext(true)
}
function resumePlayback() {
  if (document.hidden) return
  tickSleepTimer()
  const audio = audioRef.value
  if (!audio || !music.isPlaying || loadedId !== music.playbackId) return
  if (audio.ended) advanceIfEnded()
  else if (retryWhenVisible) startPlayback(audio)
}
function fail(event: Event) {
  const audio = currentAudio(event)
  if (audio?.error && music.songUrl && !music.playbackError) handlePlaybackFailure(audio)
}
function handlePlaybackFailure(audio: HTMLAudioElement) {
  // 预取的签名可能提前失效。只在起播前通过正常接口重试一次。
  if (usingPreparedSource && music.isPlaying) {
    usingPreparedSource = false
    audio.src = music.songUrl
    startPlayback(audio)
  } else {
    music.failPlayback('暂不可播放，点击重试')
  }
}
function startPlayback(audio: HTMLAudioElement) {
  const attempt = ++playAttempt
  retryWhenVisible = false
  audio.play().catch((error) => {
    if (
      attempt !== playAttempt ||
      audio !== audioRef.value ||
      loadedId !== music.playbackId ||
      !music.isPlaying
    )
      return
    if (error?.name === 'NotAllowedError') {
      if (document.hidden) retryWhenVisible = true
      else music.failPlayback('点击继续播放')
    } else if (error?.name !== 'AbortError') {
      handlePlaybackFailure(audio)
    }
  })
}
watch(
  [audioRef, () => music.playbackId, () => music.isPlaying],
  ([audio, id, playing], [previous]) => {
    retryWhenVisible = false
    if (!audio) return
    audio.volume = music.volume
    if (audio !== previous || id !== loadedId) {
      loadedId = id
      const prepared = takeNextSource()
      usingPreparedSource = !!prepared
      // 复用用户启动的音频元素。即使 URL 未变，重试和重播也要重新选取资源。
      if (!music.songUrl) {
        audio.removeAttribute('src')
        audio.load()
        return
      }
      audio.src = prepared || music.songUrl
    }
    if (!playing) {
      audio.pause()
      persist()
      return
    }
    startPlayback(audio)
  },
  { flush: 'post' },
)
watch(
  () => music.volume,
  (v) => {
    if (audioRef.value) audioRef.value.volume = v
  },
)
function moveTo(index: number) {
  music.moveSong(
    music.playlist.findIndex((item) => item.id === dragId.value),
    index,
  )
  dragId.value = ''
}
// --- Format helpers ---
const formatTime = (seconds: number): string => {
  const m = Math.floor(seconds / 60)
  const s = Math.floor(seconds % 60)
  return `${m}:${String(s).padStart(2, '0')}`
}

const playModeKey = computed(() => music.playMode || 'list')

const playModeLabel = computed(() => {
  const labels: Record<string, string> = {
    list: '列表循环',
    single: '单曲循环',
    random: '随机播放',
  }
  return labels[music.playMode] || labels.list
})

// --- Playlist ---
const playFromPlaylist = (index: number) => {
  const song = music.playlist[index]
  if (song?.id === music.activeSong?.id) music.togglePlay()
  else if (song) music.playSong(song)
}

const tickSleepTimer = () => {
  if (!sleepEndsAt.value) return
  sleepRemaining.value = Math.max(0, Math.ceil((sleepEndsAt.value - Date.now()) / 1000))
  if (sleepRemaining.value > 0) return
  audioRef.value?.pause()
  music.isPlaying = false
  sleepEndsAt.value = null
  if (sleepTimer) clearInterval(sleepTimer)
  sleepTimer = null
  showSleepMenu.value = false
  showPlayerToast('睡眠定时结束，播放已暂停', 3800)
}

const startSleepTimer = () => {
  const wasActive = Boolean(sleepEndsAt.value)
  const minutes = Math.max(1, Math.min(180, Number(sleepMinutes.value) || 30))
  sleepMinutes.value = minutes
  sleepEndsAt.value = Date.now() + minutes * 60_000
  sleepRemaining.value = minutes * 60
  if (sleepTimer) clearInterval(sleepTimer)
  sleepTimer = setInterval(tickSleepTimer, 1000)
  showSleepMenu.value = false
  showPlayerToast(wasActive ? `睡眠定时已更新为 ${minutes} 分钟` : `已开启 ${minutes} 分钟睡眠定时`)
}

const cancelSleepTimer = () => {
  sleepEndsAt.value = null
  sleepRemaining.value = 0
  if (sleepTimer) clearInterval(sleepTimer)
  sleepTimer = null
  showSleepMenu.value = false
  showPlayerToast('已取消睡眠定时')
}

const selectSleepPreset = (minutes: number) => {
  sleepMinutes.value = minutes
}

const sleepLabel = computed(() => {
  if (!sleepRemaining.value) return '定时'
  if (sleepRemaining.value < 60) return `${sleepRemaining.value}s`
  const minutes = Math.ceil(sleepRemaining.value / 60)
  return `${minutes}m`
})

const sleepEndLabel = computed(() => {
  if (!sleepEndsAt.value) return ''
  return new Date(sleepEndsAt.value).toLocaleTimeString('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
  })
})

const sleepRemainingLabel = computed(() => {
  if (!sleepRemaining.value) return ''
  const minutes = Math.floor(sleepRemaining.value / 60)
  const seconds = sleepRemaining.value % 60
  return `${minutes}:${String(seconds).padStart(2, '0')}`
})

const onDocumentPointerDown = (event: PointerEvent) => {
  if (!showSleepMenu.value) return
  if (!sleepControlRef.value?.contains(event.target as Node)) showSleepMenu.value = false
}

// --- Keyboard shortcuts ---
const onKeydown = (e: KeyboardEvent) => {
  if (isGameRoute.value || e.defaultPrevented || e.isComposing) return
  if (e.code === 'Escape' && showSleepMenu.value) {
    showSleepMenu.value = false
    return
  }
  if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return
  const focusedControl = e
    .composedPath()
    .some(
      (target) =>
        target instanceof HTMLElement &&
        (target.isContentEditable ||
          target.matches(
            'input, textarea, select, button, [role="textbox"], [role="combobox"], [role="button"]',
          )),
    )
  if (focusedControl) return
  if (e.code === 'Space') {
    e.preventDefault()
    togglePlayPause()
  } else if (e.code === 'ArrowLeft') {
    music.playPrev()
  } else if (e.code === 'ArrowRight') {
    music.playNext()
  } else if (e.code === 'ArrowUp') {
    e.preventDefault()
    music.setVolume(music.volume + 0.05)
  } else if (e.code === 'ArrowDown') {
    e.preventDefault()
    music.setVolume(music.volume - 0.05)
  } else if (e.code === 'KeyM') {
    music.setVolume(music.volume > 0 ? 0 : 0.7)
  }
}

onMounted(() => {
  window.addEventListener('pagehide', persist)
  window.addEventListener('pageshow', resumePlayback)
  document.addEventListener('visibilitychange', resumePlayback)
  window.addEventListener('keydown', onKeydown)
  document.addEventListener('pointerdown', onDocumentPointerDown)
})

onUnmounted(() => {
  persist()
  window.removeEventListener('pagehide', persist)
  window.removeEventListener('pageshow', resumePlayback)
  document.removeEventListener('visibilitychange', resumePlayback)
  window.removeEventListener('keydown', onKeydown)
  document.removeEventListener('pointerdown', onDocumentPointerDown)
  if (sleepTimer) clearInterval(sleepTimer)
})
</script>

<template>
  <!-- Playlist drawer: always mountable, independent of playback state -->
  <Drawer
    :open="music.showPlaylist"
    side="right"
    :show-close="false"
    :width="'min(430px, 96vw)'"
    :style="{
      '--vc-drawer-overlay': 'rgba(0, 0, 0, 0.55)',
      '--vc-drawer-radius': 'var(--radius-lg) 0 0 var(--radius-lg)',
      '--vc-drawer-body-pad': '8px',
      '--vc-drawer-header-pad': '14px 16px',
    }"
    @close="music.showPlaylist = false"
  >
    <template #header>
      <div class="drawer-tabs">
        <button :class="{ active: drawerTab === 'playlist' }" @click="drawerTab = 'playlist'">
          播放列表 ({{ music.playlist.length }})
        </button>
        <button :class="{ active: drawerTab === 'simi' }" @click="drawerTab = 'simi'">
          相似推荐
        </button>
        <button :class="{ active: drawerTab === 'history' }" @click="drawerTab = 'history'">
          最近播放
        </button>
      </div>
      <button class="drawer-close" aria-label="关闭播放列表" @click="music.showPlaylist = false">
        <X :size="19" aria-hidden="true" />
      </button>
    </template>

    <!-- 播放列表 -->
    <QueueSelection
      v-if="drawerTab === 'playlist' && selecting && music.playlist.length"
      queue
      :songs="music.playlist"
      @done="selecting = false"
    />
    <template v-else-if="drawerTab === 'playlist'">
      <div v-if="music.playlist.length" class="queue-toolbar">
        <button @click="selecting = true">多选</button>
        <button @click="music.shufflePlaylist">随机排序</button>
        <button @click="music.clearPlaylist">清空队列</button>
      </div>
      <EmptyState v-if="music.playlist.length === 0" :icon="ListMusic" title="播放列表为空" />
      <div
        v-for="(song, index) in music.playlist"
        :key="song.id"
        draggable="true"
        @dragstart="dragId = song.id"
        @dragend="dragId = ''"
        @dragover.prevent
        @drop.prevent="moveTo(index)"
        @keydown.alt.up.prevent.self="music.moveSong(index, index - 1)"
        @keydown.alt.down.prevent.self="music.moveSong(index, index + 1)"
        class="song-item"
        :class="{ playing: song.id === music.activeSong?.id }"
        role="button"
        tabindex="0"
        @keydown.enter.self.prevent="playFromPlaylist(index)"
        @keydown.space.self.prevent="playFromPlaylist(index)"
        @click="playFromPlaylist(index)"
      >
        <GripVertical :size="14" class="grip" /><span class="song-index">{{ index + 1 }}</span>
        <div class="song-info">
          <div class="song-name">{{ song.name }}</div>
          <div class="song-artist">{{ song.artists }}</div>
        </div>
        <button
          class="remove-btn"
          title="上移"
          :disabled="!index"
          @click.stop="music.moveSong(index, index - 1)"
        >
          <ChevronUp :size="16" />
        </button>
        <button
          class="remove-btn"
          title="下移"
          :disabled="index === music.playlist.length - 1"
          @click.stop="music.moveSong(index, index + 1)"
        >
          <ChevronDown :size="16" />
        </button>
        <button
          class="remove-btn"
          aria-label="从播放列表移除"
          @click.stop="music.removeSongFromPlaylist(index)"
        >
          <X :size="16" aria-hidden="true" />
        </button>
      </div>
    </template>

    <!-- 相似推荐 -->
    <template v-else-if="drawerTab === 'simi'">
      <div v-if="music.isLoadingSimi" class="drawer-loading">加载中...</div>
      <EmptyState
        v-else-if="music.simiSongs.length === 0"
        :icon="Music2"
        title="暂无相似歌曲推荐"
      />
      <div
        v-for="song in music.simiSongs"
        :key="song.id"
        class="song-item"
        :class="{ playing: music.activeSong?.id === song.id }"
        role="button"
        tabindex="0"
        @keydown.enter.self.prevent="music.playSong(song, music.simiSongs)"
        @keydown.space.self.prevent="music.playSong(song, music.simiSongs)"
        @click="music.playSong(song, music.simiSongs)"
      >
        <img
          v-if="song.coverUrl"
          :src="song.coverUrl + '?param=80y80'"
          class="simi-cover"
          alt=""
          loading="lazy"
        />
        <div class="song-info">
          <div class="song-name">{{ song.name }}</div>
          <div class="song-artist">{{ song.artists }}</div>
        </div>
        <button
          v-if="music.activeSong?.id !== song.id"
          class="remove-btn"
          title="下一首播放"
          @click.stop="music.queueNext(song)"
        >
          <ListPlus :size="16" /></button
        ><button
          class="remove-btn"
          :class="{ favorited: music.isFavoriteSong(song.id) }"
          aria-label="收藏歌曲"
          :aria-pressed="music.isFavoriteSong(song.id)"
          @click.stop="music.toggleFavoriteSong(song)"
        >
          <Heart
            :size="16"
            :fill="music.isFavoriteSong(song.id) ? 'currentColor' : 'none'"
            aria-hidden="true"
          />
        </button>
      </div>
    </template>
    <template v-else>
      <div v-if="music.playHistory.length" class="queue-toolbar">
        <span>最近 {{ music.playHistory.length }} 首</span>
        <button @click="music.clearPlayHistory">清空记录</button>
      </div>
      <EmptyState v-if="music.playHistory.length === 0" :icon="History" title="暂无播放记录" />
      <div
        v-for="song in music.playHistory"
        :key="song.id"
        class="song-item"
        role="button"
        tabindex="0"
        @keydown.enter.self.prevent="music.playSong(song)"
        @keydown.space.self.prevent="music.playSong(song)"
        @click="music.playSong(song)"
      >
        <img
          v-if="song.coverUrl"
          :src="song.coverUrl + '?param=80y80'"
          class="simi-cover"
          alt=""
          loading="lazy"
        />
        <div class="song-info">
          <div class="song-name">{{ song.name }}</div>
          <div class="song-artist">{{ song.artists }}</div>
        </div>
        <button
          v-if="music.activeSong?.id !== song.id"
          class="remove-btn"
          title="下一首播放"
          @click.stop="music.queueNext(song)"
        >
          <ListPlus :size="16" /></button
        ><button
          class="remove-btn"
          aria-label="移除播放记录"
          @click.stop="music.removePlayHistoryItem(song.id)"
        >
          <X :size="16" aria-hidden="true" />
        </button>
      </div>
    </template>
  </Drawer>

  <template v-if="music.playerBarVisible && music.activeSong">
    <!-- Player bar（游戏页用 v-show 隐藏，但 audio 仍挂载、音乐继续播放）-->
    <div class="player-bar" v-show="!isGameRoute">
      <input
        class="seek"
        type="range"
        min="0"
        :max="music.duration"
        step=".1"
        :disabled="!music.duration"
        :value="music.currentTime"
        aria-label="播放进度"
        @input="seekTo(($event.target as HTMLInputElement).valueAsNumber)"
      />
      <div class="player-controls">
        <!-- Song info -->
        <button
          class="player-song-info"
          :title="music.playbackError || '打开播放详情'"
          @click="music.playbackError ? music.togglePlay() : (showLyrics = true)"
        >
          <img
            v-if="music.activeSong.coverUrl"
            :src="music.activeSong.coverUrl + '?param=80y80'"
            class="player-cover"
            alt=""
          />
          <div v-else class="player-cover-placeholder">
            <Music2 :size="22" aria-hidden="true" />
          </div>
          <div class="player-song-text">
            <div class="player-song-name">{{ music.activeSong.name }}</div>
            <div class="player-song-artist" :class="{ error: music.playbackError }" role="status">
              {{ music.playbackError || music.activeSong.artists }}
            </div>
          </div>
        </button>
        <div class="center-controls">
          <button
            class="mode-btn"
            :title="playModeLabel"
            :aria-label="playModeLabel"
            @click="music.cyclePlayMode()"
          >
            <Repeat v-if="playModeKey === 'list'" :size="18" aria-hidden="true" />
            <Repeat1 v-else-if="playModeKey === 'single'" :size="18" aria-hidden="true" />
            <Shuffle v-else :size="18" aria-hidden="true" />
          </button>
          <button class="ctrl-btn" aria-label="上一首" @click="music.playPrev()">
            <SkipBack :size="18" aria-hidden="true" />
          </button>
          <button
            class="play-btn"
            :aria-busy="music.isLoadingUrl"
            :aria-label="music.isPlaying ? '暂停' : music.playbackError ? '重试' : '播放'"
            @click="togglePlayPause"
          >
            <LoaderCircle
              v-if="music.isLoadingUrl && music.isPlaying"
              class="spin-icon"
              :size="20"
              aria-hidden="true"
            />
            <Pause v-else-if="music.isPlaying" :size="20" fill="currentColor" aria-hidden="true" />
            <Play v-else :size="20" fill="currentColor" aria-hidden="true" />
          </button>
          <button class="ctrl-btn" aria-label="下一首" @click="music.playNext()">
            <SkipForward :size="18" aria-hidden="true" />
          </button>
          <button
            class="fav-btn"
            :class="{ favorited: music.isFavorite }"
            aria-label="收藏当前歌曲"
            :aria-pressed="music.isFavorite"
            @click="music.toggleFavorite()"
          >
            <Heart
              :size="18"
              :fill="music.isFavorite ? 'currentColor' : 'none'"
              aria-hidden="true"
            />
          </button>
        </div>

        <!-- Right controls -->
        <div class="right-controls">
          <span class="time-display">
            {{ formatTime(music.currentTime) }} / {{ formatTime(music.duration) }}
          </span>
          <button
            class="lyrics-btn"
            title="发送到音游制谱"
            aria-label="发送到音游制谱"
            @click="sendToRhythm"
          >
            <Piano :size="17" aria-hidden="true" />
          </button>
          <button
            class="lyrics-btn"
            :class="{ active: showLyrics }"
            title="歌词"
            aria-label="显示歌词"
            :aria-pressed="showLyrics"
            @click="showLyrics = !showLyrics"
          >
            <Captions :size="17" aria-hidden="true" />
          </button>
          <div ref="sleepControlRef" class="sleep-control">
            <button
              class="sleep-btn"
              :class="{ active: sleepEndsAt }"
              @click="showSleepMenu = !showSleepMenu"
              :title="sleepEndsAt ? `睡眠定时至 ${sleepEndLabel}` : '睡眠定时'"
              :aria-label="sleepEndsAt ? `睡眠定时至 ${sleepEndLabel}` : '睡眠定时'"
              :aria-expanded="showSleepMenu"
            >
              <Timer :size="16" aria-hidden="true" />
              <span v-if="sleepEndsAt">{{ sleepLabel }}</span>
            </button>
            <div v-if="showSleepMenu" class="sleep-menu" @click.stop>
              <header>
                <strong>睡眠定时</strong>
                <button
                  type="button"
                  class="sleep-menu-close"
                  aria-label="关闭睡眠定时"
                  @click="showSleepMenu = false"
                >
                  <X :size="15" aria-hidden="true" />
                </button>
              </header>
              <div v-if="sleepEndsAt" class="sleep-running-status">
                <span>运行中</span>
                <strong>{{ sleepRemainingLabel }}</strong>
                <small>{{ sleepEndLabel }} 暂停播放</small>
              </div>
              <div class="sleep-presets" aria-label="常用睡眠时长">
                <button
                  v-for="minutes in sleepPresets"
                  :key="minutes"
                  type="button"
                  :class="{ active: sleepMinutes === minutes }"
                  @click="selectSleepPreset(minutes)"
                >
                  {{ minutes }} 分
                </button>
              </div>
              <label class="sleep-custom-duration">
                <span>自定义</span>
                <input v-model.number="sleepMinutes" type="number" min="1" max="180" />
                <span>分钟</span>
              </label>
              <div class="sleep-menu-actions">
                <button class="primary" type="button" @click="startSleepTimer">
                  {{ sleepEndsAt ? '更新计时' : '开始计时' }}
                </button>
                <button v-if="sleepEndsAt" class="cancel" type="button" @click="cancelSleepTimer">
                  取消定时
                </button>
              </div>
            </div>
          </div>
          <button
            class="list-btn"
            @click="music.showPlaylist = !music.showPlaylist"
            :title="`播放列表(${music.playlist.length})`"
            aria-label="播放列表"
            :aria-expanded="music.showPlaylist"
          >
            <ListMusic :size="18" aria-hidden="true" />
          </button>
          <input
            class="volume-control"
            aria-label="音量"
            type="range"
            :value="music.volume"
            min="0"
            max="1"
            step=".01"
            @input="music.setVolume(($event.target as HTMLInputElement).valueAsNumber)"
          /><button
            class="close-btn"
            @click="music.closePlayer()"
            title="关闭播放器"
            aria-label="关闭播放器"
          >
            <X :size="16" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>

    <!-- Audio element -->
    <audio
      ref="audioRef"
      :loop="music.nextSong?.id === music.activeSong.id"
      @timeupdate="onTimeUpdate"
      @ended="advanceIfEnded"
      @pause="onPause"
      @loadedmetadata="onAudioLoaded"
      @playing="onPlaying"
      @waiting="onWaiting"
      @error="fail"
    ></audio>

    <!-- 不可播放 / 加载失败 提示 -->
    <Transition name="toast-fade">
      <div v-if="playErrorToast" class="play-error-toast">{{ playErrorToast }}</div>
    </Transition>

    <NowPlaying v-if="showLyrics && !isGameRoute" @seek="seekTo" @rhythm="sendToRhythm" />
  </template>
</template>
<style scoped>
.spin-icon {
  animation: turn 1s linear infinite;
}
@keyframes turn {
  to {
    transform: rotate(360deg);
  }
}
.player-bar {
  flex: none;
  position: relative;
  background: var(--bg-elevated);
  color: var(--text-primary);
  box-shadow: 0 -4px 22px #0000000a;
  z-index: 200;
  border-top: 1px solid var(--border-light);
  padding-bottom: env(safe-area-inset-bottom);
}
.player-controls,
.center-controls,
.right-controls,
.drawer-tabs,
.song-item,
.queue-toolbar,
.player-song-info {
  display: flex;
  align-items: center;
  gap: 8px;
}
.player-controls {
  height: 74px;
  padding: 0 clamp(12px, 3vw, 48px);
  justify-content: space-between;
}
button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  background: none;
  border: 0;
  color: inherit;
  padding: 7px;
  border-radius: 10px;
  font: inherit;
}
button:not(:disabled):hover,
.song-item:hover {
  background: var(--bg-hover);
  color: var(--accent-text);
}
button:disabled {
  opacity: 0.4;
  cursor: default;
}
input[type='range'] {
  accent-color: var(--accent);
  cursor: pointer;
  margin: 0;
}
.seek {
  position: absolute;
  width: 100%;
  left: 0;
  top: -6px;
  height: 12px;
}
.volume-control {
  width: 76px;
}
.player-song-info {
  padding: 0;
  flex: 1;
  text-align: left;
  justify-content: flex-start;
  min-width: 0;
  max-width: 28vw;
  gap: 12px;
}
.player-cover,
.player-cover-placeholder,
.simi-cover {
  width: 46px;
  height: 46px;
  flex: none;
  border-radius: 10px;
  object-fit: cover;
  background: var(--accent-bg);
  display: grid;
  place-items: center;
}
.player-song-text,
.song-info {
  min-width: 0;
  flex: 1;
}
.player-song-name,
.song-name,
.player-song-artist,
.song-artist {
  font-size: var(--font-size-body);
  font-weight: 600;
  white-space: nowrap;
  text-overflow: ellipsis;
  overflow: hidden;
}
.player-song-artist,
.song-artist,
.drawer-loading,
.song-index,
.time-display,
.queue-toolbar {
  font-size: var(--font-size-meta);
  color: var(--text-muted);
  font-weight: 400;
  font-variant-numeric: tabular-nums;
}
.song-artist,
.player-song-artist {
  margin-top: 3px;
}
.player-controls .play-btn {
  border-radius: 50%;
  width: 42px;
  height: 42px;
  background: var(--accent);
  color: var(--accent-contrast);
}
.player-controls .play-btn:hover {
  background: var(--accent-strong);
  color: white;
}
.right-controls {
  gap: 4px;
  justify-content: flex-end;
  min-width: 28vw;
}
.time-display {
  margin-right: 10px;
}
.favorited,
.error {
  color: var(--danger-text, #d93e60);
}
.drawer-tabs {
  font-size: var(--font-size-small);
  gap: 2px;
}
.active,
.playing,
.song-item.playing .song-index {
  color: var(--accent-text);
  background: var(--accent-bg);
}
.queue-toolbar {
  justify-content: space-between;
  padding: 4px 10px;
}
.song-item {
  padding: 10px;
  border-radius: 10px;
  cursor: pointer;
  gap: 5px;
}
.grip {
  cursor: grab;
  color: var(--text-muted);
}
.song-index {
  width: 26px;
  text-align: center;
}
.simi-cover {
  width: 38px;
  height: 38px;
  margin-right: 6px;
}
.sleep-control {
  position: relative;
}
.sleep-menu {
  position: absolute;
  bottom: calc(100% + 18px);
  right: -48px;
  width: min(284px, 92vw);
  border-radius: 16px;
  background: var(--bg-elevated);
  box-shadow: 0 8px 36px #0002;
  padding: 16px;
  border: 1px solid var(--border-light);
  font-size: var(--font-size-small);
}
.sleep-menu header,
.sleep-custom-duration,
.sleep-menu-actions,
.sleep-presets,
.sleep-running-status {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 4px;
}
.sleep-menu header {
  font-size: var(--font-size-body);
}
.sleep-running-status,
.sleep-custom-duration,
.sleep-presets {
  margin: 12px 0;
}
.sleep-presets button {
  font-size: var(--font-size-meta);
  padding: 8px 4px;
  flex: 1;
}
.sleep-custom-duration input {
  width: 80px;
  background: var(--bg-input);
  color: inherit;
  padding: 6px;
  border: 1px solid var(--border);
  border-radius: 6px;
}
.sleep-menu-actions .primary {
  flex: 1;
  color: white;
  background: var(--accent);
}
.sleep-btn {
  gap: 4px;
  font-size: var(--font-size-meta);
}
.play-error-toast {
  position: fixed;
  bottom: 95px;
  left: 50%;
  transform: translateX(-50%);
  background: #202633;
  color: var(--text-inverse);
  padding: 10px 18px;
  border-radius: 12px;
  font-size: var(--font-size-small);
  z-index: 210;
}
@media (max-width: 920px) {
  .volume-control,
  .time-display {
    display: none;
  }
  .right-controls {
    min-width: 0;
  }
}
@media (max-width: 680px) {
  .lyrics-btn,
  .fav-btn,
  .ctrl-btn:first-of-type,
  .mode-btn {
    display: none;
  }
  .player-controls {
    height: 64px;
    gap: 3px;
    padding: 0 8px;
  }
  .center-controls,
  .right-controls {
    gap: 0;
  }
  .player-song-info {
    max-width: none;
    gap: 7px;
  }
  .player-cover,
  .player-cover-placeholder {
    width: 34px;
    height: 34px;
  }
  .player-controls .play-btn {
    width: 34px;
    height: 34px;
  }
  .player-controls button:not(.player-song-info) {
    padding: 6px;
  }
  .song-item {
    padding: 9px 4px;
    gap: 2px;
  }
  .drawer-tabs button {
    padding: 6px;
    font-size: var(--font-size-meta);
  }
}
@media (max-width: 385px) {
  .center-controls .ctrl-btn:nth-child(2),
  .sleep-btn span {
    display: none;
  }
}
</style>
