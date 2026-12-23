// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest'
import { createApp, nextTick, type App } from 'vue'
import { createPinia } from 'pinia'
import MusicPlayer from '../MusicPlayer.vue'
import { useMusicStore, type Song } from '@/stores/music'
import { musicApi } from '@/lib/musicApi'

vi.mock('vue-router', () => ({ useRoute: () => ({ path: '/music' }), useRouter: () => ({}) }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ isAuthenticated: false }) }))
vi.mock('@/lib/storage', () => ({
  getStorage: (_key: string, fallback: unknown) => fallback ?? null,
  setStorage: vi.fn(),
}))
vi.mock('@/lib/musicApi', () => ({
  musicApi: {
    lyric: async () => '',
    simiSong: async () => ({ songs: [] }),
    songUrlPath: (id: string) => '/stream/' + id,
    songSource: vi.fn(async (id: string) => new URL('https://cdn.test/' + id)),
  },
}))

let app: App
afterEach(() => {
  app?.unmount()
  vi.restoreAllMocks()
  vi.clearAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

const songs: Song[] = ['1', '2', '3'].map((id) => ({
  id,
  name: '歌' + id,
  artists: '歌手',
  album: '专辑',
  coverUrl: '',
  server: 'netease',
  url: '',
}))

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (error: unknown) => void
  const promise = new Promise<T>((done, fail) => {
    resolve = done
    reject = fail
  })
  return { promise, resolve, reject }
}

async function mountPlayer(seconds = 0) {
  const root = document.createElement('div')
  const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue()
  const pause = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {})
  const pinia = createPinia()
  const music = useMusicStore(pinia)
  music.setVolume(0.5)
  app = createApp(MusicPlayer)
  app.use(pinia)
  app.mount(root)
  await music.playSong(songs[0], songs, seconds)
  await nextTick()
  const audio = root.querySelector('audio')!
  Object.defineProperties(audio, {
    duration: { value: 100 },
    readyState: { value: 4 },
    ended: { value: false, writable: true },
    error: { value: null, writable: true },
  })
  audio.dispatchEvent(new Event('loadedmetadata'))
  return { root, audio, music, play, pause }
}

async function nearEnd(audio: HTMLAudioElement) {
  audio.currentTime = 90
  audio.dispatchEvent(new Event('timeupdate'))
  await nextTick()
}

it('续播定位、切歌和失败重试复用同一音频，迟到的播放失败不影响新歌', async () => {
  const { root, audio, music, play, pause } = await mountPlayer(27)
  expect(audio.currentTime).toBe(27)
  expect(audio.volume).toBe(0.5)
  expect(play).toHaveBeenCalledOnce()
  const pending = deferred<void>()
  play.mockReturnValueOnce(pending.promise)
  music.playNext()
  await nextTick()
  music.playNext()
  await nextTick()
  pending.reject(new DOMException('blocked', 'NotAllowedError'))
  audio.dispatchEvent(new Event('error'))
  await nextTick()
  expect(root.querySelector('audio')).toBe(audio)
  expect(audio.getAttribute('src')).toBe('/stream/3')
  expect(play).toHaveBeenCalledTimes(3)
  expect(music.playbackError).toBe('')
  Object.assign(audio, { error: { code: 4 } })
  audio.dispatchEvent(new Event('error'))
  await nextTick()
  expect(music.playbackError).toBeTruthy()
  expect(pause).toHaveBeenCalled()
  music.togglePlay()
  await nextTick()
  expect(play).toHaveBeenCalledTimes(4)
  expect(music.playbackError).toBe('')
  music.currentTime = 35
  music.togglePlay()
  await nextTick()
  expect(music.progress?.seconds).toBe(35)
})

it('后台曲终只推进一次，优先用预解析地址，地址失效仅回退一次', async () => {
  const { audio, music, play } = await mountPlayer()
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
  expect(musicApi.songSource).not.toHaveBeenCalled()
  await nearEnd(audio)
  expect(musicApi.songSource).toHaveBeenCalledOnce()
  expect(document.querySelector('link[rel="preconnect"]')?.getAttribute('href')).toBe(
    'https://cdn.test',
  )
  Object.assign(audio, { ended: true })
  for (const type of ['timeupdate', 'pause', 'ended']) audio.dispatchEvent(new Event(type))
  await nextTick()
  expect(music.activeSong?.id).toBe('2')
  expect(play).toHaveBeenCalledTimes(2)
  expect(audio.getAttribute('src')).toBe('https://cdn.test/2')
  expect(document.querySelector('link[rel="preconnect"]')).toBeNull()
  Object.assign(audio, { ended: false, error: { code: 4 } })
  audio.dispatchEvent(new Event('error'))
  expect(audio.getAttribute('src')).toBe('/stream/2')
  expect(play).toHaveBeenCalledTimes(3)
  expect(music.playbackError).toBe('')
  audio.dispatchEvent(new Event('error'))
  expect(play).toHaveBeenCalledTimes(3)
  expect(music.isPlaying).toBe(false)
})

it('单曲原生循环时仍可点播下一首，改动队列会取消旧预取', async () => {
  const { audio, music } = await mountPlayer()
  music.playMode = 'single'
  await nearEnd(audio)
  expect(audio.loop).toBe(true)
  expect(musicApi.songSource).not.toHaveBeenCalled()
  const slow = deferred<URL>()
  vi.mocked(musicApi.songSource).mockReturnValueOnce(slow.promise)
  music.queueNext(songs[1])
  await nextTick()
  expect(audio.loop).toBe(false)
  const [, signal] = vi.mocked(musicApi.songSource).mock.calls[0]
  music.queueNext(songs[2])
  await nextTick()
  expect(signal.aborted).toBe(true)
  slow.resolve(new URL('https://cdn.test/old'))
  await nextTick()
  Object.assign(audio, { ended: true })
  audio.dispatchEvent(new Event('ended'))
  await nextTick()
  expect(music.activeSong?.id).toBe('3')
  expect(audio.getAttribute('src')).toBe('https://cdn.test/3')
  expect(audio.loop).toBe(true)
})

it('随机模式沿用预取结果，过期地址不参与播放', async () => {
  vi.useFakeTimers()
  const { audio, music } = await mountPlayer()
  const random = vi.spyOn(Math, 'random').mockReturnValue(0)
  music.playMode = 'random'
  await nearEnd(audio)
  const nextId = vi.mocked(musicApi.songSource).mock.calls[0][0]
  expect(nextId).toBe('2')
  random.mockReturnValue(0.99)
  vi.setSystemTime(Date.now() + 60_000)
  music.playNext(true)
  await nextTick()
  expect(music.activeSong?.id).toBe(nextId)
  expect(audio.getAttribute('src')).toBe('/stream/' + nextId)
})

it('预取失败不打断播放，正常切歌后忽略迟到的 ended 事件', async () => {
  const { audio, music } = await mountPlayer()
  vi.mocked(musicApi.songSource).mockRejectedValueOnce(new Error('超时'))
  await nearEnd(audio)
  expect(music.isPlaying).toBe(true)
  Object.assign(audio, { ended: true })
  audio.dispatchEvent(new Event('pause'))
  await nextTick()
  Object.assign(audio, { ended: false })
  audio.dispatchEvent(new Event('ended'))
  expect(audio.getAttribute('src')).toBe('/stream/2')
  expect(music.activeSong?.id).toBe('2')
})

it('后台定时器未运行时，曲终先结算睡眠定时', async () => {
  vi.useFakeTimers()
  const { root, audio, music, play } = await mountPlayer()
  root.querySelector<HTMLButtonElement>('.sleep-btn')!.click()
  await nextTick()
  root.querySelector<HTMLButtonElement>('.sleep-menu-actions .primary')!.click()
  vi.setSystemTime(Date.now() + 31 * 60_000)
  Object.assign(audio, { ended: true })
  audio.dispatchEvent(new Event('ended'))
  await nextTick()
  expect(music.isPlaying).toBe(false)
  expect(music.activeSong?.id).toBe('1')
  expect(play).toHaveBeenCalledOnce()
})

it('返回前台补上遗漏的曲终，后台起播被拒后只在可见时重试一次', async () => {
  const { audio, music, play } = await mountPlayer()
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false)
  Object.assign(audio, { ended: true })
  document.dispatchEvent(new Event('visibilitychange'))
  window.dispatchEvent(new Event('pageshow'))
  await nextTick()
  expect(music.activeSong?.id).toBe('2')
  hidden.mockReturnValue(true)
  play.mockRejectedValueOnce(new DOMException('blocked', 'NotAllowedError'))
  audio.dispatchEvent(new Event('ended'))
  Object.assign(audio, { ended: false })
  await nextTick()
  expect(music.activeSong?.id).toBe('3')
  expect(play).toHaveBeenCalledTimes(3)
  expect(music.isPlaying).toBe(true)
  hidden.mockReturnValue(false)
  document.dispatchEvent(new Event('visibilitychange'))
  window.dispatchEvent(new Event('pageshow'))
  expect(play).toHaveBeenCalledTimes(4)
})

it('用户暂停和关闭播放器后，回到前台不会恢复播放', async () => {
  const { root, audio, music, play } = await mountPlayer()
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
  play.mockRejectedValueOnce(new DOMException('blocked', 'NotAllowedError'))
  music.playNext()
  await nextTick()
  music.togglePlay()
  await nextTick()
  hidden.mockReturnValue(false)
  Object.assign(audio, { ended: true })
  document.dispatchEvent(new Event('visibilitychange'))
  audio.dispatchEvent(new Event('ended'))
  await nextTick()
  expect(music.activeSong?.id).toBe('2')
  expect(music.isPlaying).toBe(false)
  music.closePlayer()
  await nextTick()
  window.dispatchEvent(new Event('pageshow'))
  expect(root.querySelector('audio')).toBeNull()
  expect(audio.hasAttribute('src')).toBe(false)
  expect(play).toHaveBeenCalledTimes(2)
})

it('系统媒体按钮控制当前队列，关闭后注销', async () => {
  const handlers = new Map<string, (() => void) | null>()
  vi.stubGlobal('navigator', {
    mediaSession: {
      setActionHandler(action: string, handler: (() => void) | null) {
        if (action === 'previoustrack') throw new Error('unsupported')
        handlers.set(action, handler)
      },
    },
  })
  const { music } = await mountPlayer()
  handlers.get('pause')!()
  expect(music.isPlaying).toBe(false)
  handlers.get('play')!()
  expect(music.isPlaying).toBe(true)
  handlers.get('nexttrack')!()
  await nextTick()
  expect(music.currentSong?.id).toBe('2')
  music.closePlayer()
  await nextTick()
  expect(handlers.get('nexttrack')).toBeNull()
})
