// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createApp, h, nextTick, type App } from 'vue'
import { createMemoryHistory, createRouter, RouterView, type Router } from 'vue-router'
import QuestionEditor from '../QuestionEditor.vue'
import { adminLayoutKey } from '@/layouts/useAdminLayout'

const api = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn(), post: vi.fn(), confirm: vi.fn() }))
vi.mock('@/lib/request', () => ({ api }))
vi.mock('@/composables/useConfirm', () => ({ useConfirm: () => ({ confirm: api.confirm }) }))
vi.mock('@/components/common/CodeEditor.vue', () => ({ default: { render: () => null } }))
vi.mock('@/components/common/MarkdownEditor.vue', () => ({
  default: { methods: { flush() {} }, render: () => null },
}))
vi.mock('@/lib/storage', () => ({ getStorage: () => null, setStorage: vi.fn() }))

const outline = [
  { id: 9, title: '第一题' },
  { id: 2, title: '第二题' },
]
const scope = 'categoryId=4&keyword=JS&training=yes&sort=updated'
let app: App
let router: Router
async function mount(create = false) {
  router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/admin/questions', name: 'admin-questions', component: { render: () => null } },
      {
        path: '/admin/questions/:id/edit',
        name: 'admin-question-edit',
        component: QuestionEditor,
      },
      {
        path: '/admin/questions/create',
        name: 'admin-question-create',
        component: QuestionEditor,
      },
      { path: '/interview', name: 'interview', component: { render: () => null } },
    ],
  })
  await router.push(
    create
      ? '/admin/questions/create'
      : { path: '/admin/questions/9/edit', state: { questionScope: scope } },
  )
  document.body.innerHTML = '<div id="actions"></div><div id="root"></div>'
  app = createApp({ render: () => h(RouterView) }).use(router)
  app.provide(adminLayoutKey, {
    toolsTarget: '#unused-tools',
    actionsTarget: '#actions',
    openNavigation: vi.fn(),
  })
  app.mount('#root')
  await nextTick()
  await nextTick()
}
const title = () => document.querySelector<HTMLTextAreaElement>('.editor-title-input')!
function button(text: string) {
  return Array.from(document.querySelectorAll('button')).find(
    (b) => (b.getAttribute('aria-label') ?? b.textContent?.trim()) === text,
  )!
}
async function openSaveMenu() {
  button('更多保存方式').click()
  await nextTick()
  await nextTick()
}
function changeTitle(text: string) {
  title().value = text
  title().dispatchEvent(new Event('input', { bubbles: true }))
}
beforeEach(() => {
  api.get.mockImplementation((url: string) => {
    if (url.endsWith('categories')) return Promise.resolve([{ id: 4, name: 'JS' }])
    if (url.startsWith('/api/questions/sequence?')) return Promise.resolve({ questions: outline })
    const question = outline.find((q) => url === '/api/questions/' + q.id)
    if (!question) throw new Error(url)
    return Promise.resolve({ ...question, categoryId: 4, difficulty: 'easy', answer: '答案' })
  })
  api.confirm.mockResolvedValue(false)
  api.put.mockResolvedValue({})
})
afterEach(() => {
  app?.unmount()
  document.body.replaceChildren()
  vi.resetAllMocks()
})

it('保存并下一道沿用筛选顺序和侧栏，最后一道禁用前进', async () => {
  await mount()
  expect(api.get).toHaveBeenCalledWith(
    '/api/questions/sequence?' + scope + '&outline=1',
    expect.any(Object),
  )
  expect(button('上一道').disabled).toBe(true)
  button('题目列表').click()
  await nextTick()
  expect(document.querySelectorAll('.picker-items li')).toHaveLength(2)
  changeTitle('改过的标题')
  await openSaveMenu()
  button('保存并下一道').click()
  await vi.waitFor(() => expect(title().value).toBe('第二题'))
  expect(api.put).toHaveBeenCalledWith(
    '/api/questions/9',
    expect.objectContaining({ title: '改过的标题' }),
  )
  expect(api.confirm).not.toHaveBeenCalled()
  expect(router.options.history.state.questionScope).toBe(scope)
  expect(api.get.mock.calls.filter(([url]) => url.includes('/sequence'))).toHaveLength(1)
  expect(document.querySelector('.picker-items')?.textContent).toContain('改过的标题')
  expect(document.querySelector('.picker-items [aria-current]')?.textContent).toBe('第二题')
  expect(button('下一道').disabled).toBe(true)
  await openSaveMenu()
  expect(button('保存并下一道')).toBeUndefined()
  expect(button('保存并新建')).toBeDefined()
  expect(document.querySelector('.position')?.textContent).toBe('2 / 2')
})

it('首次打开侧栏时滚动到当前题目', async () => {
  await mount()
  const bounds = HTMLElement.prototype.getBoundingClientRect
  const measure = vi
    .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
    .mockImplementation(function (this: HTMLElement) {
      return this.matches('.picker-items [aria-current="true"]')
        ? new DOMRect(0, 400, 100, 50)
        : bounds.call(this)
    })
  try {
    button('题目列表').click()
    await nextTick()
    await nextTick()
    expect(document.querySelector<HTMLElement>('.picker-items')?.scrollTop).toBeGreaterThan(0)
  } finally {
    measure.mockRestore()
  }
})

it('保存失败停留在当前题，切题被取消时保留修改', async () => {
  await mount()
  api.put.mockRejectedValueOnce(new Error('写入失败'))
  changeTitle('修改中')
  await openSaveMenu()
  button('保存并下一道').click()
  await vi.waitFor(() => expect(document.body.textContent).toContain('写入失败'))
  button('下一道').click()
  await vi.waitFor(() => expect(api.confirm).toHaveBeenCalledTimes(1))
  expect(title().value).toBe('修改中')
  expect(router.currentRoute.value.params.id).toBe('9')
})

it.each([false, true])(
  '编辑或新建时返回列表和刷新均保护未保存内容，创建模式 %s',
  async (create) => {
    await mount(create)
    const original = title().value
    changeTitle('暂未保存')
    await nextTick()
    expect(document.querySelector('.save-state')?.textContent?.trim()).toBe('未保存')
    const unload = new Event('beforeunload', { cancelable: true })
    window.dispatchEvent(unload)
    expect(unload.defaultPrevented).toBe(true)
    await router.push('/admin/questions')
    expect(api.confirm).toHaveBeenCalledOnce()
    expect(title().value).toBe('暂未保存')
    changeTitle(original)
    await router.push('/admin/questions')
    expect(router.currentRoute.value.name).toBe('admin-questions')
    expect(api.confirm).toHaveBeenCalledOnce()
  },
)

it('保存并新建沿用分类和难度，不重复提示放弃修改', async () => {
  await mount()
  changeTitle('修改后')
  await openSaveMenu()
  button('保存并新建').click()
  await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('admin-question-create'))
  expect(title().value).toBe('')
  expect(document.querySelector('[aria-label="难度"]')?.textContent).toContain('简单')
  expect(api.confirm).not.toHaveBeenCalled()
})

it('主按钮和键盘快捷键均只保存当前题目', async () => {
  await mount()
  expect(button('保存并新建')).toBeUndefined()
  expect(button('保存并下一道')).toBeUndefined()
  changeTitle('更新标题')
  button('保存').click()
  await nextTick()
  expect(api.put).toHaveBeenCalledTimes(1)
  await vi.waitFor(() =>
    expect(document.querySelector('.save-state')?.textContent?.trim()).toBe('已保存'),
  )
  await openSaveMenu()
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 's', metaKey: true, cancelable: true }))
  await nextTick()
  expect(document.querySelector('[role="menu"]')).toBeNull()
  expect(api.put).toHaveBeenCalledTimes(2)
  expect(router.currentRoute.value.params.id).toBe('9')
  expect(api.post).not.toHaveBeenCalled()
})

it('更多保存方式支持方向键、Escape、外部点击，关闭时不保存', async () => {
  await mount()
  const trigger = button('更多保存方式')
  await openSaveMenu()
  expect(trigger.getAttribute('aria-expanded')).toBe('true')
  expect(document.activeElement).toBe(button('保存并下一道'))
  function key(key: string) {
    document.activeElement!.dispatchEvent(
      new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }),
    )
  }
  key('ArrowDown')
  expect(document.activeElement).toBe(button('保存并新建'))
  key('ArrowDown')
  expect(document.activeElement).toBe(button('保存并下一道'))
  key('Escape')
  await nextTick()
  expect(document.activeElement).toBe(trigger)
  expect(trigger.getAttribute('aria-expanded')).toBe('false')
  await openSaveMenu()
  title().dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
  await nextTick()
  expect(document.querySelector('[role="menu"]')).toBeNull()
  expect(api.put).not.toHaveBeenCalled()
})

it('新建题目时菜单只有保存并新建，标题换行按空格存储', async () => {
  await mount(true)
  await openSaveMenu()
  expect(document.querySelectorAll('[role="menuitem"]')).toHaveLength(1)
  expect(button('保存并新建')).toBeDefined()
  changeTitle('一段很长的标题\n下一行')
  await nextTick()
  expect(title().value).toBe('一段很长的标题 下一行')
})
