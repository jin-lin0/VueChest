// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, nextTick, type App } from 'vue'
import { createMemoryHistory, createRouter, type Router } from 'vue-router'

const mocks = vi.hoisted(() => ({
  apiGet: vi.fn(),
  apiPost: vi.fn(),
  apiPut: vi.fn(),
  apiDelete: vi.fn(),
  confirm: vi.fn(),
  storage: new Map<string, unknown>(),
}))

vi.mock('@/lib/request', () => ({
  // 组件经 '@/components' 间接带入了音乐 store → musicApi，它会读 API_BASE
  API_BASE: 'http://localhost:3000',
  api: { get: mocks.apiGet, post: mocks.apiPost, delete: mocks.apiDelete, put: mocks.apiPut },
}))

vi.mock('@/composables/useConfirm', () => ({
  useConfirm: () => ({ confirm: mocks.confirm }),
  useConfirmController: () => ({ confirm: mocks.confirm }),
}))

vi.mock('@/lib/storage', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/storage')>()),
  getStorage: (key: string) => mocks.storage.get(key) ?? null,
  setStorage: (key: string, value: unknown) => mocks.storage.set(key, value),
}))

import QuestionManagement from '../QuestionManagement.vue'

const questions = [
  {
    id: 7,
    title: '两数之和',
    categoryId: 1,
    difficulty: 'easy',
    options: [],
    answer: 'a',
    analysis: '',
  },
  {
    id: 8,
    title: '反转链表',
    categoryId: 1,
    difficulty: 'medium',
    options: [],
    answer: 'b',
    analysis: '',
  },
  {
    id: 9,
    title: '最长回文',
    categoryId: 1,
    difficulty: 'hard',
    options: [],
    answer: 'c',
    analysis: '',
  },
]

let app: App
let root: HTMLElement
let router: Router

async function flush() {
  for (let i = 0; i < 8; i++) await nextTick()
}

async function mount() {
  const placeholder = { render: () => null }
  router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/admin/questions', component: placeholder },
      { path: '/admin/questions/:id/edit', name: 'admin-question-edit', component: placeholder },
    ],
  })
  await router.push('/admin/questions')
  root = document.createElement('div')
  document.body.append(root)
  app = createApp(QuestionManagement).use(router)
  app.mount(root)
  await flush()
}

/** 勾选第 index 道题的复选框，触发真实的 @change。 */
async function checkRow(index: number) {
  const box = root.querySelectorAll<HTMLInputElement>('.row-check input[type="checkbox"]')[index]
  if (!box) throw new Error(`第 ${index} 行的复选框没渲染出来`)
  box.checked = true
  box.dispatchEvent(new Event('change', { bubbles: true }))
  await flush()
}

function button(scope: ParentNode, label: string) {
  const element = Array.from(scope.querySelectorAll('button')).find(
    (item) => (item.getAttribute('aria-label') ?? item.textContent?.trim()) === label,
  )
  if (!element) throw new Error(`找不到按钮「${label}」`)
  return element
}

const categories = [
  { id: 1, name: '前端', Questions: questions.map(({ id }) => ({ id })) },
  { id: 2, name: '后端', Questions: [] },
]

beforeEach(() => {
  mocks.storage.clear()
  mocks.apiGet.mockReset().mockImplementation((path: string) => {
    if (path === '/api/questions/categories') return Promise.resolve(categories)
    if (path.startsWith('/api/questions?')) {
      return Promise.resolve({ questions, total: questions.length, totalPages: 1 })
    }
    return Promise.reject(new Error(`unexpected path: ${path}`))
  })
  mocks.apiPost.mockReset().mockResolvedValue({ data: { requested: 3, deleted: 3 } })
  mocks.apiPut.mockReset().mockResolvedValue({})
  mocks.apiDelete.mockReset().mockResolvedValue({})
  mocks.confirm.mockReset().mockResolvedValue(true)
})

afterEach(() => {
  app?.unmount()
  root?.remove()
})

it('点击题目直接进入编辑页，勾选和删除保留独立操作', async () => {
  await mount()
  await checkRow(0)
  expect(router.currentRoute.value.path).toBe('/admin/questions')

  mocks.confirm.mockResolvedValueOnce(false)
  const deleteButton = button(root, '删除题目 两数之和')
  expect(deleteButton.title).toBe('删除题目')
  expect(deleteButton.querySelector('svg')).toBeTruthy()
  expect(deleteButton.textContent?.trim()).toBe('')
  deleteButton.click()
  await flush()
  expect(mocks.confirm).toHaveBeenCalledWith('确定删除「两数之和」？')
  expect(router.currentRoute.value.path).toBe('/admin/questions')

  const question = root.querySelector<HTMLAnchorElement>('a.row-body')!
  expect(question.getAttribute('href')).toBe('/admin/questions/7/edit')
  question.click()
  await vi.waitFor(() => expect(router.currentRoute.value.path).toBe('/admin/questions/7/edit'))
})

describe('后台批量删除题目', () => {
  it('勾中多道题后点批量删除，只发一次批量请求，不再逐个 DELETE', async () => {
    await mount()
    await checkRow(0)
    await checkRow(1)
    await checkRow(2)

    button(root, '批量删除').click()
    await flush()

    expect(mocks.apiDelete).not.toHaveBeenCalled()
    expect(mocks.apiPost).toHaveBeenCalledTimes(1)
    expect(mocks.apiPost.mock.calls[0][0]).toBe('/api/questions/batch-delete')
    expect(mocks.apiPost.mock.calls[0][1]).toEqual({ ids: [7, 8, 9] })
  })

  it('服务端只删掉一部分时如实提示，不谎报全部成功', async () => {
    mocks.apiPost.mockResolvedValue({ data: { requested: 3, deleted: 1 } })
    await mount()
    await checkRow(0)
    await checkRow(1)
    await checkRow(2)
    button(root, '批量删除').click()
    await flush()

    const text = document.body.innerText
    expect(text).toContain('已删除 1 道题目')
    expect(text).toContain('2 道已不存在')
  })

  it('请求失败后仍然刷新列表，界面回到服务端的真实状态', async () => {
    mocks.apiPost.mockRejectedValue(new Error('网络连接失败，请检查网络或确认服务已启动'))
    await mount()
    const listCalls = () =>
      mocks.apiGet.mock.calls.filter((c) => String(c[0]).startsWith('/api/questions?'))
    const before = listCalls().length

    await checkRow(0)
    button(root, '批量删除').click()
    await flush()

    expect(listCalls().length).toBeGreaterThan(before)
    expect(document.body.innerText).toContain('网络连接失败')
  })

  it('用户取消确认时不发任何请求', async () => {
    mocks.confirm.mockResolvedValue(false)
    await mount()
    await checkRow(0)
    button(root, '批量删除').click()
    await flush()

    expect(mocks.apiPost).not.toHaveBeenCalled()
    expect(mocks.apiDelete).not.toHaveBeenCalled()
  })
})

describe('后台题目分页', () => {
  it('保留当前列表和页码直到下一页加载完成', async () => {
    const firstPage = { questions, total: 4, totalPages: 2 }
    const secondPage = { ...firstPage, questions: [{ ...questions[0]!, id: 10, title: '新一页' }] }
    let resolveNextPage!: (page: typeof secondPage) => void
    const nextPage = new Promise<typeof secondPage>((resolve) => {
      resolveNextPage = resolve
    })
    mocks.apiGet.mockImplementation((path: string) => {
      if (path === '/api/questions/categories') return Promise.resolve(categories)
      return new URLSearchParams(path.split('?')[1]).get('page') === '2'
        ? nextPage
        : Promise.resolve(firstPage)
    })

    await mount()
    const firstList = root.querySelector('.question-list')
    const activePage = () => root.querySelector('[aria-current="page"]')?.textContent?.trim()
    root.querySelector<HTMLButtonElement>('button[aria-label="第 2 页"]')!.click()
    await flush()

    expect(root.querySelector('.question-list')).toBe(firstList)
    expect(firstList?.textContent).toContain('两数之和')
    expect(firstList?.hasAttribute('inert')).toBe(true)
    expect(root.querySelector('.loading-state')).toBeNull()
    expect(activePage()).toBe('1')

    resolveNextPage(secondPage)
    await flush()

    expect(root.querySelector('.question-list')).toBe(firstList)
    expect(firstList?.textContent).toContain('新一页')
    expect(firstList?.textContent).not.toContain('两数之和')
    expect(firstList?.hasAttribute('inert')).toBe(false)
    expect(activePage()).toBe('2')
  })
})

function dialog(title: string) {
  const element = document.querySelector<HTMLElement>(`[role="dialog"][aria-label="${title}"]`)
  if (!element) throw new Error(`找不到弹窗「${title}」`)
  return element
}

async function setInput(input: HTMLInputElement, value: string) {
  input.value = value
  input.dispatchEvent(new Event('input', { bubbles: true }))
  await flush()
}

it('重新进入题目管理时恢复筛选与页码，清除图标仅清掉关键词', async () => {
  mocks.apiGet.mockImplementation((path: string) =>
    Promise.resolve(
      path === '/api/questions/categories' ? categories : { questions, total: 30, totalPages: 3 },
    ),
  )
  const choose = async (field: string, option: string) => {
    root.querySelector<HTMLElement>(`[role="combobox"][aria-label="${field}"]`)!.click()
    await flush()
    Array.from(document.querySelectorAll<HTMLElement>('[role="option"]'))
      .find((item) => item.textContent?.trim() === option)!
      .click()
    await flush()
  }
  await mount()
  await setInput(root.querySelector<HTMLInputElement>('input.search-input')!, '链表')
  await choose('分类筛选', '前端')
  await choose('难度筛选', '中等')
  await choose('搜索范围', '仅题目')
  button(root, '第 2 页').click()
  await flush()

  root.querySelector<HTMLAnchorElement>('a.row-body')!.click()
  await vi.waitFor(() => expect(router.currentRoute.value.path).toBe('/admin/questions/7/edit'))
  app.unmount()
  root.remove()
  await mount()

  const input = root.querySelector<HTMLInputElement>('input.search-input')!
  expect(input.value).toBe('链表')
  expect(root.querySelector('[aria-label="分类筛选"]')?.textContent).toContain('前端')
  expect(root.querySelector('[aria-current="page"]')?.textContent?.trim()).toBe('2')
  expect(mocks.apiGet).toHaveBeenLastCalledWith(
    `/api/questions?${new URLSearchParams({
      page: '2',
      limit: '10',
      categoryId: '1',
      difficulty: 'medium',
      keyword: '链表',
      searchScope: 'title',
    })}`,
    expect.any(Object),
  )
  const clear = button(root, '清除搜索')
  expect(clear.textContent?.trim()).toBe('')
  expect(clear.querySelector('svg')).toBeTruthy()
  clear.click()
  await flush()
  expect(input.value).toBe('')
  expect(document.activeElement).toBe(input)
  expect(mocks.apiGet).toHaveBeenLastCalledWith(
    '/api/questions?page=1&limit=10&categoryId=1&difficulty=medium',
    expect.any(Object),
  )
})

describe('题目分类管理', () => {
  it('点击分类题数关闭弹窗并打开该分类的完整题目列表', async () => {
    await mount()
    await setInput(root.querySelector<HTMLInputElement>('input.search-input')!, '数组')
    const manage = button(root, '管理分类')
    expect(manage.textContent?.trim()).toBe('管理分类')
    manage.click()
    await flush()

    const panel = dialog('管理分类')
    const createButton = button(panel, '新建分类')
    expect(createButton.querySelector('svg')).toBeTruthy()
    expect(createButton.textContent?.trim()).toBe('')
    expect(
      panel.querySelector<HTMLButtonElement>('[aria-label="删除分类「前端」"]')?.disabled,
    ).toBe(true)
    button(panel, '查看「前端」的 3 道题目').click()
    await flush()

    expect(root.querySelector<HTMLInputElement>('input.search-input')!.value).toBe('')
    expect(root.querySelector('[aria-label="分类筛选"]')?.textContent).toContain('前端')
    expect(mocks.apiGet).toHaveBeenLastCalledWith(
      expect.stringMatching(/^\/api\/questions\?page=1&limit=10&categoryId=1$/),
      expect.any(Object),
    )
    await vi.waitFor(() => {
      expect(document.querySelector('[role="dialog"][aria-label="管理分类"]')).toBeNull()
    })
  })

  it('在同一个弹窗新建、改名和删除空分类', async () => {
    let available = [...categories]
    mocks.apiGet.mockImplementation((path: string) =>
      Promise.resolve(
        path === '/api/questions/categories'
          ? available
          : { questions, total: questions.length, totalPages: 1 },
      ),
    )
    mocks.apiPost.mockImplementation(async (_path: string, { name }: { name: string }) => {
      available = [...available, { id: 3, name, Questions: [] }]
    })
    mocks.apiPut.mockImplementation(async (_path: string, { name }: { name: string }) => {
      available = available.map((category) =>
        category.id === 3 ? { ...category, name } : category,
      )
    })
    mocks.apiDelete.mockImplementation(async () => {
      available = available.filter(({ id }) => id !== 3)
    })

    await mount()
    button(root, '管理分类').click()
    await flush()
    button(dialog('管理分类'), '新建分类').click()
    await flush()
    const create = dialog('新建分类')
    await setInput(create.querySelector('input')!, '  算法  ')
    button(create, '保存分类').click()
    await flush()
    expect(mocks.apiPost).toHaveBeenCalledWith('/api/questions/categories', {
      name: '算法',
      description: '',
    })

    dialog('管理分类').querySelector<HTMLButtonElement>('[aria-label="编辑分类「算法」"]')!.click()
    await flush()
    const edit = dialog('编辑分类')
    await setInput(edit.querySelector('input')!, '数据结构')
    button(edit, '保存分类').click()
    await flush()
    expect(mocks.apiPut).toHaveBeenCalledWith('/api/questions/categories/3', {
      name: '数据结构',
      description: '',
    })

    dialog('管理分类')
      .querySelector<HTMLButtonElement>('[aria-label="删除分类「数据结构」"]')!
      .click()
    await flush()
    expect(mocks.confirm).toHaveBeenCalledWith('确定要删除空分类「数据结构」吗？')
    expect(mocks.apiDelete).toHaveBeenCalledWith('/api/questions/categories/3')
    expect(dialog('管理分类').textContent).not.toContain('数据结构')
  })

  it('通过一次请求移动所选题目，并同步列表和分类题数', async () => {
    let moved = false
    mocks.apiGet.mockImplementation((path: string) => {
      const currentQuestions = moved
        ? questions.map((question) =>
            question.id === 7 ? { ...question, categoryId: 2 } : question,
          )
        : questions
      if (path === '/api/questions/categories') {
        return Promise.resolve(
          categories.map((category) => ({
            ...category,
            Questions: currentQuestions.filter(({ categoryId }) => categoryId === category.id),
          })),
        )
      }
      return Promise.resolve({
        questions: currentQuestions,
        total: questions.length,
        totalPages: 1,
      })
    })
    mocks.apiPost.mockImplementation(async () => {
      moved = true
      return { data: { requested: 2, moved: 1 } }
    })

    await mount()
    await checkRow(0)
    await checkRow(1)
    const moveButton = button(root, '移动到分类')
    expect(moveButton.textContent?.trim()).toBe('移动到分类')
    moveButton.click()
    await flush()
    const panel = dialog('移动到分类')
    const confirmMove = button(panel, '确认移动')
    expect(confirmMove.textContent?.trim()).toBe('')
    expect(confirmMove.disabled).toBe(true)
    panel.querySelector<HTMLElement>('[role="combobox"]')!.click()
    await flush()
    Array.from(document.querySelectorAll<HTMLElement>('[role="option"]'))
      .find((option) => option.textContent?.trim() === '后端')!
      .click()
    await flush()
    button(panel, '确认移动').click()
    await flush()

    expect(mocks.apiPost).toHaveBeenCalledTimes(1)
    expect(mocks.apiPost).toHaveBeenCalledWith('/api/questions/batch-category', {
      ids: [7, 8],
      categoryId: 2,
    })
    expect(document.body.textContent).toContain('已将 1 道题目移动到「后端」')
    expect(document.body.textContent).toContain('其余题目已在目标分类或已不存在')
    expect(root.querySelector('.question-row .cat-tag')?.textContent).toBe('后端')
    expect(root.querySelector('.batch-bar')).toBeNull()

    button(root, '管理分类').click()
    await flush()
    expect(dialog('管理分类').querySelector('[aria-label="查看「后端」的 1 道题目"]')).toBeTruthy()
  })
})

it('翻页保留已选项，修改筛选时清空选择', async () => {
  mocks.apiGet.mockImplementation(async (path: string) => {
    if (path.endsWith('/categories')) return categories
    const second = path.includes('page=2')
    return { questions: second ? [questions[2]] : questions.slice(0, 2), total: 3, totalPages: 2 }
  })
  await mount()
  await checkRow(0)
  const pageCheck = () => root.querySelector<HTMLInputElement>('[aria-label="全选当前页"]')!
  expect(pageCheck().indeterminate).toBe(true)
  button(root, '第 2 页').click()
  await flush()
  expect(root.querySelector('.batch-bar')?.textContent).toContain('已选 1 道题')
  pageCheck().click()
  await flush()
  expect(root.querySelector('.batch-bar')?.textContent).toContain('已选 2 道题')
  button(root, '第 1 页').click()
  await flush()
  expect(root.querySelector<HTMLInputElement>('.row-check input')!.checked).toBe(true)
  await setInput(root.querySelector<HTMLInputElement>('input.search-input')!, '手写')
  expect(root.querySelector('.batch-bar')).toBeNull()
})

it('全选匹配项分批编辑，后续批次失败时保留未完成部分供重试', async () => {
  const ids = Array.from({ length: 153 }, (_, i) => i + 1)
  mocks.apiGet.mockImplementation(async (path: string) => {
    if (path.endsWith('/categories')) return categories
    if (path.includes('/sequence?')) return { ids }
    return { questions, total: 153, totalPages: 16 }
  })
  mocks.apiPost
    .mockResolvedValueOnce({ data: { updated: 100 } })
    .mockRejectedValueOnce(new Error('更新失败'))
  await mount()
  await checkRow(0)
  button(root, '全选 153 道').click()
  await flush()
  button(root, '批量编辑').click()
  await flush()
  const panel = dialog('批量编辑')
  panel.querySelector<HTMLElement>('[aria-label="目标难度"]')!.click()
  await flush()
  const option = Array.from(document.querySelectorAll<HTMLElement>('[role="option"]')).find(
    (el) => el.textContent?.trim() === '中等',
  )!
  option.click()
  await flush()
  button(panel, '确认编辑').click()
  await flush()
  expect(mocks.apiPost.mock.calls.map(([path, body]) => [path, body.ids])).toEqual([
    ['/api/questions/batch-edit', ids.slice(0, 100)],
    ['/api/questions/batch-edit', ids.slice(100)],
  ])
  expect(mocks.apiPost.mock.calls[0][1]).toMatchObject({ action: 'difficulty', value: 'medium' })
  expect(root.querySelector('.batch-bar')?.textContent).toContain('已选 53 道题')
  expect(document.body.textContent).toContain('已处理 100 道')
})

it('预览保留选择，进入编辑时带上高级筛选和排序', async () => {
  mocks.storage.set(
    (await import('@/config/storage-keys')).STORAGE_KEYS.QUESTION_LIST_PREFERENCES,
    {
      filters: { tags: ['手写', 'JS'], training: 'yes', sources: 'no' },
      sort: 'heat',
    },
  )
  await mount()
  await checkRow(1)
  button(root, '预览题目 两数之和').click()
  await flush()
  const panel = dialog('题目预览')
  expect(panel.textContent).toContain('参考答案')
  expect(root.querySelector('.batch-bar')?.textContent).toContain('已选 1 道题')
  panel.querySelector<HTMLAnchorElement>('a')!.click()
  await vi.waitFor(() => expect(router.currentRoute.value.params.id).toBe('7'))
  const params = new URLSearchParams(String(router.options.history.state.questionScope))
  expect(Object.fromEntries(params)).toEqual({
    training: 'yes',
    sources: 'no',
    tags: '["手写","JS"]',
    sort: 'heat',
  })
})
