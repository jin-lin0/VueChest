// @vitest-environment happy-dom
// @vitest-environment-options {"settings":{"disableCSSFileLoading":true,"handleDisabledFileLoadingAsSuccess":true}}
import { createApp, nextTick, type App } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { STORAGE_KEYS } from '@/config/storage-keys'
import RhythmApp from '../App.vue'
import { analyze } from '../core/analyze'
const getStorage = vi.hoisted(() => vi.fn((_key: string, fallback?: unknown) => fallback))
const loadPlayView = vi.hoisted(() => vi.fn())
vi.mock('vue-router', () => ({ useRouter: () => ({ push: vi.fn() }) }))
vi.mock('@/lib/storage', () => ({
  getStorage,
  setStorage: vi.fn(),
  removeStorage: vi.fn(),
}))
vi.mock('@/apps/game-center/profile', () => ({ recordGameResult: vi.fn() }))
vi.mock('../core/analyze', () => ({ analyze: vi.fn() }))
vi.mock('../components/PlayView.vue', () => loadPlayView())
let app: App | undefined
beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json({ success: true, data: [] })),
  )
})
afterEach(() => {
  app?.unmount()
  app = undefined
  getStorage.mockReset()
  vi.unstubAllGlobals()
})

describe('rhythm analysis lifecycle', () => {
  it.each(['搜索选曲', '播放器传入'])('%s时从后端读取音频数据', async (entry) => {
    const fetchAudio = vi.fn<(url: string, options?: RequestInit) => Promise<Response>>((url) => {
      if (url.includes('/api/netease/search?')) {
        return Promise.resolve(
          Response.json({
            result: {
              songs: [40, 41, 42, 43].map((id) => ({
                id,
                name: '测试歌曲',
                ar: [{ name: '歌手' }],
              })),
            },
          }),
        )
      }
      return new Promise<Response>(() => {})
    })
    vi.stubGlobal('fetch', fetchAudio)
    if (entry === '播放器传入') {
      getStorage.mockImplementation((key, fallback) =>
        key === STORAGE_KEYS.RHYTHM_SOURCE
          ? { id: '42', title: '测试歌曲', artist: '歌手' }
          : fallback,
      )
    }

    const root = document.createElement('div')
    app = createApp(RhythmApp)
    app.mount(root)
    if (entry === '搜索选曲') {
      const input = root.querySelector<HTMLInputElement>('.search-input')!
      input.value = '测试歌曲'
      input.dispatchEvent(new Event('input'))
      await nextTick()
      root.querySelector<HTMLButtonElement>('.search-btn')!.click()
      await vi.waitFor(() => expect(root.querySelectorAll('.songs li')).toHaveLength(4))
      const selected = root.querySelectorAll<HTMLElement>('.songs li')[2]!
      selected.querySelector('button')!.click()
      await nextTick()
      const highlighted = root.querySelectorAll('.songs li.active')
      expect(highlighted).toHaveLength(1)
      expect(highlighted[0]).toBe(selected)
    }
    await vi.waitFor(() => {
      expect(fetchAudio).toHaveBeenCalledWith(
        expect.stringMatching(/\/api\/netease\/song\/audio\?id=42$/),
        { signal: expect.any(AbortSignal) },
      )
    })
    const signal = fetchAudio.mock.lastCall?.[1]?.signal
    app.unmount()
    app = undefined
    expect(signal?.aborted).toBe(true)
  })

  it('does not create an AudioContext after a pending file read completes on a closed page', async () => {
    const createContext = vi.fn()
    vi.stubGlobal('AudioContext', createContext)
    const root = document.createElement('div')
    app = createApp(RhythmApp)
    app.mount(root)
    const picker = root.querySelector<HTMLInputElement>('input[accept="audio/*"]')!
    let finish!: (value: ArrayBuffer) => void
    const file = {
      name: 'pending.wav',
      size: 44,
      lastModified: 1,
      arrayBuffer: () =>
        new Promise<ArrayBuffer>((resolve) => {
          finish = resolve
        }),
    }
    Object.defineProperty(picker, 'files', { value: [file] })
    picker.dispatchEvent(new Event('change'))
    await nextTick()
    expect(root.textContent).toContain('获取')
    app.unmount()
    app = undefined
    finish(new ArrayBuffer(44))
    await nextTick()
    await nextTick()
    expect(createContext).not.toHaveBeenCalled()
    expect(document.querySelectorAll('link[data-rhythm-font]')).toHaveLength(0)
  })

  it('游玩界面加载失败时保留选曲和谱面，并恢复开始按钮', async () => {
    const duration = 8
    vi.stubGlobal('AudioContext', function AudioContext() {
      return {
        decodeAudioData: async () => ({ duration, sampleRate: 16000, numberOfChannels: 1 }),
        close: async () => {},
      }
    })
    vi.mocked(analyze).mockResolvedValueOnce({
      duration,
      sampleRate: 16000,
      bpm: 120,
      rawBpm: 120,
      offset: 0,
      rawOffset: 0,
      attacks: [0.5, 1, 1.5].map((time) => ({ time, strength: 1 })),
      frameDuration: 0.01,
      rms: new Float32Array(800).fill(0.5),
    })
    let rejectLoad!: (error: Error) => void
    loadPlayView.mockImplementationOnce(
      () =>
        new Promise((_, reject) => {
          rejectLoad = reject
        }),
    )

    const root = document.createElement('div')
    app = createApp(RhythmApp)
    app.mount(root)
    const picker = root.querySelector<HTMLInputElement>('input[accept="audio/*"]')!
    Object.defineProperty(picker, 'files', {
      value: [{ name: '测试节拍.wav', arrayBuffer: async () => new ArrayBuffer(44) }],
    })
    picker.dispatchEvent(new Event('change'))

    await vi.waitFor(() => expect(root.querySelector('.go')).not.toBeNull())
    const start = root.querySelector<HTMLButtonElement>('.go')!
    start.click()
    await vi.waitFor(() => expect(loadPlayView).toHaveBeenCalledTimes(1))
    expect(root.querySelector('.lab')).not.toBeNull()
    expect(start.disabled).toBe(true)
    expect(start.textContent).toContain('正在载入游玩界面')

    rejectLoad(new Error('chunk unavailable'))
    await vi.waitFor(() =>
      expect(root.querySelector('[role="alert"]')?.textContent).toContain('游玩界面加载失败'),
    )
    expect(start.disabled).toBe(false)
    expect(root.querySelector('.chosen-name')?.textContent).toContain('测试节拍.wav')
  })
})
