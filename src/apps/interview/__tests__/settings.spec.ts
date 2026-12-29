// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest'
import { createApp, nextTick, type App } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { STORAGE_KEYS } from '@/config/storage-keys'
import Interview from '../App.vue'

const { cache, get, useAuthStore } = vi.hoisted(() => ({
  cache: new Map<string, unknown>(),
  get: vi.fn(),
  useAuthStore: vi.fn(() => ({ isAuthenticated: false, isAdmin: false })),
}))
vi.mock('@/lib/storage', () => ({
  getStorage: (key: string) => cache.get(key) ?? null,
  setStorage: (key: string, value: unknown) => cache.set(key, value),
  removeStorage: (key: string) => cache.delete(key),
}))
vi.mock('@/stores/auth', () => ({ useAuthStore }))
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
  {
    id: 7,
    title: '闭包',
    answer: '参考答案',
    categoryId: 3,
    difficulty: 'medium',
    options: ['A', 'B'],
    heat: 0,
  },
]
const root = document.createElement('div')
let app: App | undefined
const find = (selector: string) => root.querySelector<HTMLElement>(selector)
const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]')!
async function mount(path = '/interview') {
  app?.unmount()
  get.mockImplementation(async (url: string) => {
    if (url === '/api/docs') return { data: { collections: [{ id: 'kb', name: '知识库' }] } }
    if (url === '/api/docs/location/niuke') return { data: { collection: 'kb' } }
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
    routes: [
      { name: 'interview', path: '/interview', component: Interview },
      { name: 'docs', path: '/docs', component: { render: () => null } },
      {
        name: 'admin-question-edit',
        path: '/admin/questions/:id/edit',
        component: { render: () => null },
      },
    ],
  })
  await router.push(path)
  app = createApp(Interview).use(router)
  app.mount(root)
  await nextTick()
  await nextTick()
  return router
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

it('知识文档入口打开知识库中的牛客面试题库', async () => {
  useAuthStore.mockReturnValueOnce({ isAuthenticated: true, isAdmin: true })
  const router = await mount()
  await vi.waitFor(() => expect(find('[aria-label="知识文档"]')).toBeTruthy())
  find('[aria-label="知识文档"]')!.click()
  await vi.waitFor(() => expect(router.currentRoute.value.path).toBe('/docs'))
  expect(router.currentRoute.value.fullPath).toBe('/docs?doc=niuke')
})

it('管理员可从每一行的编辑图标直接进入对应题目，隐藏元信息不影响编辑', async () => {
  useAuthStore.mockReturnValueOnce({ isAuthenticated: true, isAdmin: true })
  cache.set(STORAGE_KEYS.INTERVIEW_SETTINGS, { showMeta: false })
  const router = await mount()
  for (const { id, title } of questions) {
    const link = find(`.question-row a[aria-label="编辑题目 ${title}"]`)!
    expect(link.getAttribute('href')).toBe(`/admin/questions/${id}/edit`)
    expect(link.querySelector('svg')).toBeTruthy()
  }
  find('a[aria-label="编辑题目 闭包"]')!.click()
  await vi.waitFor(() => expect(router.currentRoute.value.path).toBe('/admin/questions/7/edit'))
  expect(find('.detail-card')).toBeNull()
})

it.each([
  { isAuthenticated: false, isAdmin: false, mode: 'standard' },
  { isAuthenticated: true, isAdmin: false, mode: 'standard' },
  { isAuthenticated: true, isAdmin: true, mode: 'readonly' },
])('访客、普通用户和只读模式隐藏列表编辑入口 %o', async ({ isAuthenticated, isAdmin, mode }) => {
  useAuthStore.mockReturnValueOnce({ isAuthenticated, isAdmin })
  cache.set(STORAGE_KEYS.INTERVIEW_SETTINGS, { mode })
  await mount()
  expect(root.querySelectorAll('.question-row')).toHaveLength(questions.length)
  expect(find('.question-row a[href^="/admin/questions/"]')).toBeNull()
})

it('只读模式自动显示答案并隐藏练习和扩展内容，切回后保留原来的设置和草稿', async () => {
  await mount('/interview?questionId=9')
  // 题目详情和练习面板分两层按需加载，等两层导入及渲染完成后再编辑。
  await vi.dynamicImportSettled()
  expect(find('.answer-section')).toBeNull()
  const editor = root.querySelector('textarea')!
  expect(editor?.value).toBe(questions[0]!.practice!.starter)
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
  expect(find('.detail-shell')?.style.getPropertyValue('--quiz-content-width')).toBe('1040px')
  await mount('/interview?questionId=9')
  await vi.waitFor(() => expect(find('.answer-section')).toBeTruthy())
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
  await vi.waitFor(() => expect(find('.position')?.textContent).toContain('1 / 2'))
  await mount()
  await vi.waitFor(() =>
    expect(root.querySelector<HTMLInputElement>('[aria-label="搜索面经"]')?.value).toBe('云杉'),
  )
  find('.resume-question')!.click()
  await vi.waitFor(() => expect(find('.session-label')?.textContent).toContain('云杉'))
  expect(find('.detail-card h1')?.textContent).toBe('手写函数')
  await mount('/interview?questionId=7')
  await vi.waitFor(() => expect(find('.detail-card h1')?.textContent).toBe('闭包'))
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
  const load = get.getMockImplementation()!
  get.mockImplementation(async (url: string) => {
    if (url.startsWith('/api/questions/7'))
      throw Object.assign(new Error('题目不存在'), { status: 404 })
    return load(url)
  })
  find('.resume-question')!.click()
  await vi.waitFor(() => expect(find('.error-state')?.textContent).toContain('题目不存在'))
  expect(cache.has(STORAGE_KEYS.INTERVIEW_PROGRESS)).toBe(false)
})

it('列表标出可练习题，隐藏零热度与单页分页，详情切题时保留已展开答案', async () => {
  await mount()
  expect(find('[data-question-id="9"] .mode-tag')?.textContent).toContain('手写实现')
  expect(root.querySelectorAll('.question-row .question-heat')).toHaveLength(1)
  expect(find('.catalog-pagination')).toBeNull()
  find('[data-question-id="9"]')!.click()
  await vi.waitFor(() => expect(find('.position')?.textContent).toBe('1 / 2'))
  await vi.waitFor(() => expect(find('.question-sources a')?.textContent).toContain('云杉 · 一面'))
  expect(find('.question-sources a')?.getAttribute('href')).toBe(source)
  find('.reveal-button')!.click()
  await nextTick()
  expect(find('.answer-section')).toBeTruthy()
  find('.question-navigation button:last-child')!.click()
  await vi.waitFor(() => expect(find('.position')?.textContent).toBe('2 / 2'))
  expect(find('.answer-section')).toBeNull()
  find('.question-navigation button:first-child')!.click()
  await vi.waitFor(() => expect(find('.answer-section')).toBeTruthy())
})

it.each(['guest', 'admin', 'readonly'])(
  '空白答案没有展开入口，仅管理员可补充答案（%s）',
  async (mode) => {
    useAuthStore.mockReturnValueOnce({
      isAuthenticated: mode !== 'guest',
      isAdmin: mode !== 'guest',
    })
    cache.set(STORAGE_KEYS.INTERVIEW_SETTINGS, {
      mode: mode === 'readonly' ? 'readonly' : 'standard',
    })
    cache.set(STORAGE_KEYS.INTERVIEW_SHOW_ANSWER, true)
    await mount()
    get.mockResolvedValueOnce({
      questions: [{ ...questions[1], answer: ' \n\t' }],
      total: 1,
      totalPages: 1,
    })
    const input = root.querySelector<HTMLInputElement>('[aria-label="搜索题目"]')!
    input.value = '闭包'
    input.dispatchEvent(new Event('input'))
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }))
    await vi.waitFor(() => expect(find('.question-title mark')?.textContent).toBe('闭包'))
    expect(!!find('.missing')).toBe(mode !== 'readonly')
    find('[data-question-id="7"]')!.click()
    await vi.waitFor(() => expect(find('.empty-answer')?.textContent).toContain('暂无答案'))
    expect(find('.answer-section, .reveal-button')).toBeNull()
    if (mode === 'admin')
      expect(find('.empty-answer a')?.getAttribute('href')).toBe('/admin/questions/7/edit')
    else expect(find('.empty-answer a')).toBeNull()
  },
)

it('答案筛选按确认提交、取消不生效，清除条件同步更新列表和记忆', async () => {
  cache.set(STORAGE_KEYS.INTERVIEW_SETTINGS, { rememberFilters: true })
  await mount()
  async function openFilters() {
    find('.filter-button')!.click()
    await vi.waitFor(() => expect(dialog()?.getAttribute('aria-label')).toBe('筛选题目'))
  }
  await openFilters()
  await choose('暂无答案')
  await closeSettings()
  expect(find('.filter-tags')).toBeNull()
  await openFilters()
  await choose('已有答案')
  await choose('应用筛选')
  await vi.waitFor(() => expect(find('.filter-tags')?.textContent).toContain('已有答案'))
  expect(get).toHaveBeenCalledWith(
    expect.stringMatching(/questions\?.*answered=yes/),
    expect.anything(),
  )
  expect(cache.get(STORAGE_KEYS.INTERVIEW_FILTERS)).toMatchObject({ answered: 'yes' })
  await mount()
  expect(find('.filter-tags')?.textContent).toContain('已有答案')
  find('[aria-label="清除筛选 已有答案"]')!.click()
  await nextTick()
  expect(find('.filter-tags')).toBeNull()
  expect(cache.get(STORAGE_KEYS.INTERVIEW_FILTERS)).toMatchObject({ answered: '' })
  expect(get.mock.calls.filter(([url]) => url.includes('/questions?')).at(-1)?.[0]).not.toContain(
    'answered=',
  )
})

it('手机底栏展开后定位答案，收起时回到题干', async () => {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query === '(max-width: 760px)',
    addEventListener() {},
    removeEventListener() {},
  }))
  try {
    await mount()
    find('[data-question-id="7"]')!.click()
    await vi.waitFor(() => expect(find('.question-navigation .reveal-button')).toBeTruthy())
    const answer = vi.spyOn(find('#reference-answer')!, 'scrollIntoView')
    const heading = vi.spyOn(find('.detail-card h1')!, 'scrollIntoView')
    expect(answer).not.toHaveBeenCalled()
    find('.reveal-button')!.click()
    await vi.waitFor(() => expect(answer).toHaveBeenCalledOnce())
    find('.reveal-button')!.click()
    await vi.waitFor(() => expect(heading).toHaveBeenCalledOnce())
    expect(find('.answer-section')).toBeNull()
  } finally {
    vi.unstubAllGlobals()
  }
})
