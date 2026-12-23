// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest'
import { createApp, nextTick, reactive, type App } from 'vue'
import MusicPlayer from '../MusicPlayer.vue'
import { useMusicStore } from '@/stores/music'

vi.mock('vue-router', () => ({ useRoute: () => ({ path: '/music' }), useRouter: () => ({}) }))
vi.mock('@/stores/music', () => ({ useMusicStore: vi.fn() }))
let app: App
afterEach(() => {
  app?.unmount()
  vi.restoreAllMocks()
})

it('续播定位、连续切歌和播放失败只响应当前音频实例', async () => {
  const root = document.createElement('div')
  const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue()
  const pause = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {})
  const player = reactive({
    showPlaylist: false,
    playerBarVisible: true,
    activeSong: { id: 'first', name: '第一首', artists: '歌手' },
    playbackId: 1,
    songUrl: '/first',
    isPlaying: true,
    currentTime: 27,
    duration: 0,
    volume: 0.5,
    showLyrics: false,
    playlist: [],
    playMode: 'list',
    saveProgress: vi.fn(),
    failPlayback: vi.fn(),
  })
  vi.mocked(useMusicStore).mockReturnValue(player as unknown as ReturnType<typeof useMusicStore>)
  app = createApp(MusicPlayer)
  app.mount(root)
  await nextTick()
  const first = root.querySelector('audio')!
  Object.defineProperty(first, 'duration', { value: 100 })
  first.dispatchEvent(new Event('loadedmetadata'))
  expect(first.currentTime).toBe(27)
  expect(first.volume).toBe(0.5)
  expect(play).toHaveBeenCalledTimes(1)
  player.playbackId++
  player.songUrl = '/second'
  player.currentTime = 0
  await nextTick()
  const second = root.querySelector('audio')!
  expect(second).not.toBe(first)
  expect(play).toHaveBeenCalledTimes(2)
  expect(pause).toHaveBeenCalled()
  first.dispatchEvent(new Event('error'))
  expect(player.failPlayback).not.toHaveBeenCalled()
  second.dispatchEvent(new Event('error'))
  expect(player.failPlayback).toHaveBeenCalledOnce()
  player.isPlaying = false
  await nextTick()
  expect(player.saveProgress).toHaveBeenCalled()
})
