// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest'
import { createApp, nextTick, type App } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { STORAGE_KEYS } from '@/config/storage-keys'
import Interview from '../App.vue'

const { cache, get } = vi.hoisted(() => ({ cache: new Map<string, unknown>(), get: vi.fn() }))
vi.mock('@/lib/storage', () => ({
  getStorage: (key: string) => cache.get(key) ?? null,
  setStorage: (key: string, value: unknown) => cache.set(key, value),
  removeStorage: (key: string) => cache.delete(key),
}))
vi.mock('@/stores/auth', () => ({
  useAuthStore: () => ({ isAuthenticated: false, isAdmin: false }),
}))
vi.mock('@/lib/request', () => ({ api: { get } }))
vi.mock('@/components/common/MarkdownViewLazy', () => ({ default: { render: () => null } }))
vi.mock('@/components/common/CodeEditor.vue', async () => {
  const { h, defineComponent } = await import('vue')
  return {
    default: defineComponent({
      props: ['modelValue'],
      emits: ['update:modelValue'],
      setup(props, { emit }) {
        return () =>
          h('textarea', {
            value: props.modelValue,
            onInput: (event: Event) =>
              emit('update:modelValue', (event.target as HTMLTextAreaElement).value),
          })
      },
    }),
  }
})

const source = 'https://www.nowcoder.com/discuss/123'
const questions = [
  {
    id: 9,
    title: '手写函数',
    answer: '参考实现',
    analysis: '解析内容',
    categoryId: 3,
    difficulty: 'easy',
    heat: 10,
    practice: { mode: 'implement', starter: 'function fn() {}', tests: [] },
    sourceUrls: [source],
    followUps: [{ id: 7, title: '闭包' }],
  },
  { id: 7, title: '闭包', answer: '参考答案', options: ['A', 'B'], heat: 0 },
]
const root = document.createElement('div')
let app: App | undefined
const find = (selector: string) => root.querySelector<HTMLElement>(selector)
const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]')!
async function mount(path = '/interview') {
  app?.unmount()
  get.mockImplementation(async (url: string) => {
    if (url.endsWith('/categories')) return [{ id: 3, name: 'JavaScript' }]
    if (url.endsWith('/interviews'))
      return [{ url: source, company: '云杉', round: '一面', position: '前端', questions }]
    if (url.includes('/sequence')) return { ids: [9, 7] }
    if (url.startsWith('/api/questions?')) return { questions, total: 2, totalPages: 1 }
    const q = questions.find((q) => url.startsWith('/api/questions/' + q.id))
    if (q) return q
    throw new Error(url)
  })
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ name: 'interview', path: '/interview', component: Interview }],
  })
  await router.push(path)
  app = createApp(Interview).use(router)
  app.mount(root)
  await nextTick()
  await nextTick()
}
async function openSettings() {
  find('[aria-label="题库设置"]')!.click()
  await vi.waitFor(() => expect(dialog()).toBeTruthy())
}
async function choose(label: string) {
  const item = Array.from(dialog().querySelectorAll('button')).find(
    (button) => button.textContent?.trim() === label,
  )
  expect(item, label).toBeTruthy()
  item!.click()
  await nextTick()
}
async function closeSettings() {
  dialog().querySelector<HTMLButtonElement>('[aria-label="关闭"]')!.click()
  await nextTick()
}
afterEach(() => {
  app?.unmount()
  app = undefined
  cache.clear()
  get.mockReset()
})

it('只读模式自动显示答案并隐藏练习和扩展内容，切回后保留原来的设置和草稿', async () => {
  await mount('/interview?questionId=9')
  await vi.waitFor(() => expect(find('textarea')).toBeTruthy())
  expect(find('.answer-section')).toBeNull()
  const editor = root.querySelector('textarea')!
  editor.value = 'work'
  editor.dispatchEvent(new Event('input'))
  await openSettings()
  await choose('只读模式')
  await choose('大')
  await choose('宽屏')
  expect(find('.answer-section')).toBeTruthy()
  expect(
    find('.detail-meta, .practice, .reveal-button, .question-sources, .analysis-section, .follow'),
  ).toBeNull()
  expect(find('.interview-workbench')?.style.getPropertyValue('--quiz-scale')).toBe('1.125')
  expect(find('.detail-card')?.style.getPropertyValue('--quiz-content-width')).toBe('1040px')
  await mount('/interview?questionId=9')
  expect(find('.answer-section')).toBeTruthy()
  expect(find('textarea')).toBeNull()
  await openSettings()
  await choose('标准模式')
  await vi.waitFor(() => expect(root.querySelector('textarea')?.value).toBe('work'))
  expect(find('.answer-section')).toBeNull()
  await choose('默认显示参考答案')
  await vi.waitFor(() => expect(find('.follow')).toBeTruthy())
  expect(find('.analysis-section')).toBeTruthy()
  expect(find('.question-sources')).toBeTruthy()
  expect(find('.difficulty-pill')).toBeTruthy()
  for (const label of ['显示题目解析', '显示题目元信息', '显示追问', '显示原始链接'])
    await choose(label)
  expect(
    find('.analysis-section, .follow, .question-sources, .difficulty-pill, .question-heat'),
  ).toBeNull()
  expect(find('.answer-section')).toBeTruthy()
  await mount()
  expect(find('.question-meta, .question-heat')).toBeNull()
})

it('仅保存最后一道主线题，筛选恢复后能继续翻题，关闭记忆即清除', async () => {
  await mount()
  await openSettings()
  await choose('记住上次进度')
  await choose('记住筛选条件')
  await closeSettings()
  const input = root.querySelector<HTMLInputElement>('[aria-label="搜索题目"]')!
  input.value = '函数'
  input.dispatchEvent(new Event('input'))
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))
  await nextTick()
  await vi.waitFor(() => expect(find('.question-list')?.inert).toBe(false))
  find('[data-question-id="9"]')!.click()
  await vi.waitFor(() => expect(find('.follow .entry')).toBeTruthy())
  find('.follow .entry')!.click()
  await vi.waitFor(() => expect(find('.detail-card h1')?.textContent).toBe('闭包'))
  expect(cache.get(STORAGE_KEYS.INTERVIEW_PROGRESS)).toEqual({
    id: 9,
    title: '手写函数',
    view: 'all',
  })
  await mount()
  expect(root.querySelector<HTMLInputElement>('[aria-label="搜索题目"]')?.value).toBe('函数')
  expect(find('.resume-question')?.textContent).toContain('手写函数')
  find('.resume-question')!.click()
  await vi.waitFor(() => expect(find('.detail-card h1')?.textContent).toBe('手写函数'))
  expect(get).toHaveBeenCalledWith(expect.stringContaining('/sequence?keyword='), expect.anything())
  find('.question-navigation button:last-child')!.click()
  await vi.waitFor(() => expect(find('.detail-card h1')?.textContent).toBe('闭包'))
  expect(cache.get(STORAGE_KEYS.INTERVIEW_PROGRESS)).toEqual({ id: 7, title: '闭包', view: 'all' })
  await openSettings()
  await choose('只读模式')
  expect(find('button.option-item')).toBeNull()
  expect(root.querySelectorAll('.option-item')).toHaveLength(2)
  await choose('记住上次进度')
  expect(cache.has(STORAGE_KEYS.INTERVIEW_PROGRESS)).toBe(false)
  expect(cache.has(STORAGE_KEYS.INTERVIEW_FILTERS)).toBe(true)
  await choose('记住筛选条件')
  expect(cache.has(STORAGE_KEYS.INTERVIEW_FILTERS)).toBe(false)
  await mount()
  expect(find('.resume-question')).toBeNull()
  expect(root.querySelector<HTMLInputElement>('[aria-label="搜索题目"]')?.value).toBe('')
})

it('面经筛选和练习顺序在重新进入后依然可用，明确的题目链接优先', async () => {
  await mount()
  await openSettings()
  await choose('记住上次进度')
  await choose('记住筛选条件')
  await closeSettings()
  find('.catalog-views button:last-child')!.click()
  await vi.waitFor(() => expect(find('.board .start')).toBeTruthy())
  const input = root.querySelector<HTMLInputElement>('[aria-label="搜索面经"]')!
  input.value = '云杉'
  input.dispatchEvent(new Event('input'))
  find('.board .start')!.click()
  await vi.waitFor(() => expect(find('.session-label')?.textContent).toContain('1 / 2'))
  await mount()
  await vi.waitFor(() =>
    expect(root.querySelector<HTMLInputElement>('[aria-label="搜索面经"]')?.value).toBe('云杉'),
  )
  find('.resume-question')!.click()
  await vi.waitFor(() => expect(find('.session-label')?.textContent).toContain('云杉'))
  expect(find('.detail-card h1')?.textContent).toBe('手写函数')
  await mount('/interview?questionId=7')
  expect(find('.detail-card h1')?.textContent).toBe('闭包')
})

it('仅记住进度时可直接继续，题目被删除后移除失效的入口', async () => {
  cache.set(STORAGE_KEYS.INTERVIEW_SETTINGS, { rememberProgress: true })
  await mount('/interview?questionId=7')
  await mount()
  expect(find('.resume-question')?.textContent).toContain('闭包')
  find('.resume-question')!.click()
  await vi.waitFor(() => expect(find('.detail-card h1')?.textContent).toBe('闭包'))
  expect(get.mock.calls.some(([url]) => url.includes('/sequence'))).toBe(false)
  expect(cache.has(STORAGE_KEYS.INTERVIEW_FILTERS)).toBe(false)
  await mount()
  get.mockRejectedValueOnce(Object.assign(new Error('题目不存在'), { status: 404 }))
  find('.resume-question')!.click()
  await vi.waitFor(() => expect(find('.error-state')?.textContent).toContain('题目不存在'))
  expect(cache.has(STORAGE_KEYS.INTERVIEW_PROGRESS)).toBe(false)
})
