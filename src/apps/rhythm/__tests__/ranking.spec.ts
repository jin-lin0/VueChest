// @vitest-environment happy-dom
import { createApp, defineComponent, h, nextTick, type App } from 'vue'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { STORAGE_KEYS } from '@/config/storage-keys'
import RhythmApp from '../App.vue'
import { localRanking } from '../core/ranking'
import type { RhythmScoreRecord } from '../core/library'

const storage = vi.hoisted(() => new Map<string, unknown>())
vi.mock('@/lib/storage', () => ({
  getStorage: (key: string, fallback?: unknown) => storage.get(key) ?? fallback,
  removeStorage: (key: string) => storage.delete(key),
  setStorage: (key: string, data: unknown) => storage.set(key, data),
}))
vi.mock('vue-router', () => ({ useRouter: () => ({}) }))
vi.mock('@/apps/game-center/profile', () => ({ recordGameResult: vi.fn() }))
vi.mock('../core/analyze', () => ({
  analyze: async () => ({
    duration: 10,
    frameDuration: 0.01,
    bpm: 120,
    offset: 0,
    attacks: [
      { time: 1, strength: 10 },
      { time: 2, strength: 10 },
    ],
    rms: new Float32Array(1000),
  }),
}))
vi.mock('../components/PlayView.vue', () => ({
  default: defineComponent({
    emits: ['result', 'exit'],
    setup(_, { emit }) {
      return () =>
        h(
          'button',
          {
            class: 'finish',
            onClick: () => {
              emit('result', {
                duration: 10,
                score: 850000,
                accuracy: 85,
                rank: 'A',
                averageError: 0,
                difficulty: 'NORMAL',
                miss: 0,
                maxCombo: 2,
                counts: { perfect: 1, great: 1, good: 0, miss: 0, skipped: 0 },
              })
              emit('exit')
            },
          },
          '结算',
        )
    },
  }),
}))

const song = { id: '42', title: '测试曲目', artist: '测试歌手', plays: 1 }
let app: App | undefined
afterEach(() => {
  app?.unmount()
  storage.clear()
  vi.unstubAllGlobals()
})

function mount(songs = [song]) {
  const requests = vi.fn(async (url: string, options?: RequestInit) => {
    if (url.endsWith('/api/rhythm/plays') && options?.method === 'POST') {
      return Response.json({ success: true })
    }
    if (url.endsWith('/api/netease/song/audio?id=42')) return new Response(new ArrayBuffer(8))
    if (url.includes('/api/rhythm/ranking')) return Response.json({ success: true, data: songs })
    throw new Error('unexpected request')
  })
  vi.stubGlobal('fetch', requests)
  vi.stubGlobal('AudioContext', function () {
    return { decodeAudioData: async () => ({ duration: 10 }), close: async () => {} }
  })
  const root = document.createElement('div')
  app = createApp(RhythmApp)
  app.mount(root)
  return { root, requests }
}

async function play(root: HTMLElement) {
  await vi.waitFor(() => expect(root.querySelector('.go')).toBeTruthy())
  root.querySelector<HTMLButtonElement>('.go')!.click()
  await vi.waitFor(() => expect(root.querySelector('.finish')).toBeTruthy())
  root.querySelector<HTMLButtonElement>('.finish')!.click()
  await nextTick()
}

describe('曲目榜', () => {
  it('部分成绩损坏时保留可确认的分数，选曲不会因缺少准确率而中断', async () => {
    const title = song.title + ' - ' + song.artist
    storage.set(STORAGE_KEYS.RHYTHM_SCORES, [
      null, { title, songId: title, score: 456, rank: 'S' },
    ])
    const { root } = mount()
    await vi.waitFor(() => expect(root.querySelector('.ranking .song')).toBeTruthy())
    root.querySelector<HTMLButtonElement>('.ranking .song')!.click()
    await vi.waitFor(() => expect(root.querySelector('.extras .score')?.textContent).toContain('456'))
    expect(root.querySelector('.extras .score')?.textContent).toContain('—')
    await play(root)
    expect(storage.get(STORAGE_KEYS.RHYTHM_SCORES)).toMatchObject([
      { score: 850000 }, { score: 456 },
    ])
  })

  it('本机取每首曲目的最高分，重复演奏只占一席，最多一百首', () => {
    const history = Array.from(
      { length: 102 },
      (_, i) => ({ title: '曲目' + i, songId: String(i), score: i * 100 }) as RhythmScoreRecord,
    )
    const rows = localRanking([...history, { ...history[0], score: 99900 }])
    expect(rows).toHaveLength(100)
    expect(rows[0]).toMatchObject({ key: '0', plays: 2, bestScore: 99900 })
    expect(rows.at(-1)?.bestScore).toBe(300)
  })

  it('点击全站榜选曲，完成后提交本局计数并刷新，保留本机成绩', async () => {
    const { root, requests } = mount()
    await vi.waitFor(() =>
      expect(root.querySelector('.ranking .song')?.textContent).toContain('测试曲目'),
    )
    root.querySelector<HTMLButtonElement>('.ranking .song')!.click()
    await play(root)
    await vi.waitFor(() =>
      expect(requests.mock.calls.filter(([url]) => url.includes('/ranking'))).toHaveLength(2),
    )
    const posts = requests.mock.calls.filter(([url]) => url.endsWith('/plays'))
    expect(posts).toHaveLength(1)
    const records = storage.get(STORAGE_KEYS.RHYTHM_SCORES) as RhythmScoreRecord[]
    expect(records[0].score).toBe(850000)
    expect(JSON.parse(String(posts[0][1]?.body))).toEqual({
      id: records[0].id,
      songId: '42',
      total: 2,
      perfect: 1,
      great: 1,
      good: 0,
      miss: 0,
      skipped: 0,
    })
    const choices = root.querySelectorAll<HTMLButtonElement>('.ranking .choices button')
    expect(Array.from(choices, (button) => button.textContent?.trim())).toEqual([
      '全站热玩',
      '本机',
    ])
    expect(root.querySelector('.ranking .value')?.textContent).toBe('1 次')
    expect(requests.mock.lastCall?.[0]).toMatch(/\/api\/rhythm\/ranking$/)
    choices[1].click()
    await nextTick()
    expect(root.querySelector('.ranking .value')?.textContent).toBe('850,000')
  })

  it('第 100 首可以点选，右侧随最后选择自动制谱，切歌后不复用之前的音频', async () => {
    const songs = Array.from({ length: 101 }, (_, index) => ({
      ...song,
      id: String(index + 1),
      title: '曲目' + (index + 1),
    }))
    const { root, requests } = mount(songs)
    await vi.waitFor(() =>
      expect(root.querySelectorAll('.desktop-ranking .song')).toHaveLength(100),
    )
    const list = root.querySelectorAll<HTMLButtonElement>('.desktop-ranking .song')
    requests.mockImplementation(async (url) => {
      if (url.endsWith('id=1')) return new Promise<Response>(() => {})
      return new Response(new ArrayBuffer(8))
    })
    list[0].click()
    const first = requests.mock.lastCall?.[1]?.signal
    list[99].click()
    expect(first?.aborted).toBe(true)
    await vi.waitFor(() =>
      expect(root.querySelector('.chosen-name')?.textContent).toContain('曲目100'),
    )
    expect(root.querySelector<HTMLButtonElement>('.go')?.disabled).toBe(false)
    expect(list[99].getAttribute('aria-pressed')).toBe('true')
    list[42].click()
    await vi.waitFor(() =>
      expect(root.querySelector('.chosen-name')?.textContent).toContain('曲目43'),
    )
    list[99].click()
    expect(requests.mock.calls.filter(([url]) => url.endsWith('audio?id=100'))).toHaveLength(2)
  })

  it('本地文件只进入本机榜，不上报文件名或成绩', async () => {
    const { root, requests } = mount()
    const picker = root.querySelector<HTMLInputElement>('input[accept="audio/*"]')!
    Object.defineProperty(picker, 'files', {
      value: [{ name: '本地节拍.wav', arrayBuffer: async () => new ArrayBuffer(8) }],
    })
    picker.dispatchEvent(new Event('change'))
    await play(root)
    root.querySelectorAll<HTMLButtonElement>('.ranking .choices button')[1].click()
    await nextTick()
    expect(root.querySelector('.ranking .song')?.textContent).toContain('本地节拍.wav')
    expect(requests.mock.calls.some(([, options]) => options?.method === 'POST')).toBe(false)
    expect(JSON.stringify(requests.mock.calls)).not.toContain('本地节拍')
  })
})
