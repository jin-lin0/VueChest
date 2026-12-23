// @vitest-environment happy-dom
import { createApp, h, nextTick, type App } from 'vue'
import { createMemoryHistory, createRouter, RouterView } from 'vue-router'
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import Docs from '@/views/Docs.vue'
import DocumentManagement from '@/views/admin/DocumentManagement.vue'
import { adminLayoutKey } from '@/layouts/useAdminLayout'
import DocumentTree from '@/views/admin/docs/DocumentTree.vue'
import DocumentEditor from '@/views/admin/DocumentEditor.vue'
import type { DocCatalog } from '../api'
import { defaultVisibilityColors, readVisibilityColors } from '../visibilityColors'
import { STORAGE_KEYS } from '@/config/storage-keys'
import { getStorage, setStorage } from '@/lib/storage'

const { get, put, post, remove, confirm, auth } = vi.hoisted(() => ({
  get: vi.fn(),
  put: vi.fn(),
  post: vi.fn(),
  remove: vi.fn(),
  confirm: vi.fn(),
  auth: { isAuthenticated: true, isAdmin: true, isSuperAdmin: true },
}))
vi.mock('@/stores', () => ({ useAuthStore: () => ({ isAdmin: true, isSuperAdmin: true }) }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => auth }))
vi.mock('@/lib/storage', () => ({ getStorage: vi.fn(), setStorage: vi.fn() }))
vi.mock('@/lib/request', () => ({ api: { get, put, post, delete: remove } }))
vi.mock('@/composables/useToast', () => ({ useToast: () => ({ addToast: vi.fn() }) }))
vi.mock('@/composables/useConfirm', () => ({ useConfirm: () => ({ confirm }) }))
vi.mock('@/components/common/MarkdownEditor.vue', () => ({
  default: {
    props: ['modelValue'],
    emits: ['update:modelValue'],
    setup(
      props: { modelValue: string },
      { emit }: { emit: (name: string, value: string) => void },
    ) {
      return () =>
        h('textarea', {
          value: props.modelValue,
          onInput: (e: Event) => emit('update:modelValue', (e.target as HTMLTextAreaElement).value),
        })
    },
    methods: { flush() {} },
  },
}))
vi.mock('@/components/business/DonatePanel.vue', () => ({ default: {} }))
vi.mock('@/components/business/DonorsWall.vue', () => ({ default: {} }))

const catalog: DocCatalog = {
  canDeleteEntry: false,
  entry: { id: 'kb', name: '知识库', visibility: 'admin', version: 5 },
  choices: ['admin', 'super_admin'],
  folders: [
    { id: 'root', parentId: null, title: '知识文档', sortOrder: 0, version: 0, canDelete: false },
    { id: 'group', parentId: 'root', title: '专题', sortOrder: 0, version: 0, canDelete: false },
  ],
  documents: [
    { id: 'private', folderId: 'group', title: '笔记', version: 0, visibility: 'super_admin' },
    { id: 'shared', folderId: 'group', title: '笔记', version: 0, visibility: 'admin' },
  ],
}

let app: App
const root = document.createElement('main')
beforeEach(() => {
  vi.resetAllMocks()
  auth.isSuperAdmin = true
})
afterEach(() => {
  app.unmount()
  root.replaceChildren()
  document.getElementById('test-doc-actions')?.remove()
})

describe('文档可见范围', () => {
  it('阅读页按单独保存的配色显示标题，同名文档切换不残留，正文自带标题时不重复', async () => {
    vi.mocked(getStorage).mockImplementation((key) =>
      key === STORAGE_KEYS.DOCS_READER_COLORS ? { enabled: true, colors: { admin: 'red' } } : null,
    )
    get.mockImplementation(async (path: string) => {
      if (path === '/api/docs') return { data: { collections: [catalog.entry] } }
      if (path === '/api/docs/location/private') return { data: { collection: 'kb' } }
      if (path === '/api/docs/kb') return { data: catalog }
      return { data: { markdown: path.endsWith('/private') ? '# 笔记\n\n个人' : '共享' } }
    })
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/', component: {} },
        { path: '/docs', component: Docs },
        { path: '/admin/docs/:id/edit', name: 'admin-doc-edit', component: {} },
      ],
    })
    await router.push('/docs?doc=private')
    app = createApp(Docs).use(router)
    app.mount(root)
    await vi.waitFor(() => expect(root.querySelector('article')?.textContent).toContain('个人'))
    expect(root.querySelectorAll('article h1')).toHaveLength(1)
    const headingColor = () =>
      root.querySelector('article')?.style.getPropertyValue('--doc-heading-color')
    const activeColor = () => root.querySelector<HTMLElement>('.doc-nav-item.active')?.style.color
    expect(headingColor()).toBe('var(--warning-text)')
    expect(activeColor()).toBe('var(--warning-text)')
    expect(root.querySelector('.doc-access-badge')).toBeNull()
    const input = root.querySelector<HTMLInputElement>('input[type=search]')!
    input.value = '笔记'
    input.dispatchEvent(new Event('input'))
    await nextTick()
    expect(root.querySelectorAll('.matches button')).toHaveLength(2)
    expect(root.querySelector<HTMLElement>('.matches span[title="管理员"]')?.style.color).toBe(
      'var(--danger-text)',
    )
    input.value = ''
    input.dispatchEvent(new Event('input'))
    await router.push('/docs?doc=shared')
    await vi.waitFor(() => expect(root.querySelector('article')?.textContent).toContain('共享'))
    expect(headingColor()).toBe('var(--danger-text)')
    expect(activeColor()).toBe('var(--danger-text)')
  })

  it('后台搜索只给标题着色，悬停和读屏仍能获取权限', () => {
    app = createApp(DocumentTree, {
      catalog,
      collection: 'kb',
      search: '笔记',
      visibilityColors: defaultVisibilityColors,
    })
    app.mount(root)
    const labels = root.querySelectorAll('.document-label')
    expect(labels).toHaveLength(2)
    expect(labels[0]?.getAttribute('title')).toBe('笔记 · 仅超管')
    expect(labels[1]?.getAttribute('aria-label')).toBe('笔记 · 管理员')
    expect(Array.from(labels).map((label) => label.textContent?.trim())).toEqual(['笔记', '笔记'])
    expect(labels[0]?.querySelector('span')?.style.color).toBe('var(--warning-text)')
    expect(labels[1]?.querySelector('span')?.style.color).toBe('var(--info-text)')
    expect(root.querySelector('.doc-access-badge')).toBeNull()
  })

  it('目录和文档以标题作为首个操作，Alt 加方向键排序，普通方向键不提交', () => {
    const onReorder = vi.fn()
    app = createApp(DocumentTree, { catalog, collection: 'kb', defaultDepth: '2', onReorder })
    app.mount(root)
    const labels = root.querySelectorAll<HTMLButtonElement>(
      '.directory-list li > .tree-label:first-child',
    )
    expect(labels).toHaveLength(catalog.folders.length + catalog.documents.length)
    const title = root.querySelector<HTMLButtonElement>('.document-label')!
    title.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }))
    expect(onReorder).not.toHaveBeenCalled()
    title.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true }))
    expect(onReorder).toHaveBeenCalledWith({
      kind: 'document',
      id: 'private',
      version: 0,
      targetId: 'shared',
      targetVersion: 0,
      position: 'after',
    })
  })

  it('本地配色缺失或损坏时只恢复无效项', () => {
    expect(
      readVisibilityColors({ admin: 'red', user: 'invalid', public: 'constructor', extra: 'blue' }),
    ).toEqual({ ...defaultVisibilityColors, admin: 'red' })
    expect(readVisibilityColors(null)).toEqual(defaultVisibilityColors)
  })

  async function openDocumentMenu() {
    root.querySelector<HTMLButtonElement>('[aria-label="更多操作"]')!.click()
    await nextTick()
  }

  const select = (name = '文档权限') =>
    (root.querySelector<HTMLElement>(`[role=combobox][aria-label="${name}"]`) ??
      document.querySelector<HTMLElement>(`[role=dialog] [role=combobox][aria-label="${name}"]`))!
  const editEntry = () => root.querySelector<HTMLButtonElement>('[aria-label="编辑入口"]')!
  const submitDialog = () =>
    document
      .querySelector<HTMLFormElement>('.dialog-form')!
      .dispatchEvent(new Event('submit', { cancelable: true }))
  async function choose(label: string, name = '文档权限') {
    const trigger = select(name)
    trigger.click()
    await nextTick()
    const options = Array.from(document.querySelectorAll<HTMLElement>('[role=option]'))
    expect(options.find((item) => item.textContent?.trim() === label)).toBeTruthy()
    options.find((item) => item.textContent?.trim() === label)!.click()
    await nextTick()
    return options.map((item) => item.textContent?.trim())
  }
  async function mountManagement(path = '/admin/docs') {
    const actions = document.createElement('div')
    actions.id = 'test-doc-actions'
    document.body.append(actions)
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/', component: {} },
        { path: '/docs', component: {} },
        {
          path: '/admin/docs',
          name: 'admin-docs',
          component: DocumentManagement,
          children: [
            { path: ':id/edit', name: 'admin-doc-edit', component: DocumentEditor },
            { path: 'new', name: 'admin-doc-create', component: DocumentEditor },
          ],
        },
      ],
    })
    await router.push(path)
    app = createApp(RouterView).use(router)
    app.provide(adminLayoutKey, {
      toolsTarget: '#' + actions.id,
      actionsTarget: '#unused-actions',
      openNavigation: vi.fn(),
    })
    app.mount(root)
    if (path === '/admin/docs') await vi.waitFor(() => expect(editEntry()).toBeTruthy())
    return { actions, router }
  }

  it('新建直链只按目录定位，使用所在入口权限和版本，保存后切换到文档地址', async () => {
    const help = { id: 'help', name: '帮助中心', visibility: 'public', version: 3 }
    const body = {
      title: '新文档',
      folderId: 'group',
      markdown: '正文',
      visibility: 'admin',
    } as const
    const created = { ...body, id: 'created', version: 0 }
    const documents = [...catalog.documents]
    get.mockImplementation(async (path: string) => {
      if (path === '/api/docs')
        return { data: { collections: [help, catalog.entry], choices: catalog.choices } }
      if (path === '/api/docs/admin/folders/group/location') return { data: { collection: 'kb' } }
      if (path === '/api/docs/kb') return { data: { ...catalog, documents: [...documents] } }
      if (path === '/api/docs/kb/created') return { data: created }
      throw new Error(path)
    })
    const { router } = await mountManagement('/admin/docs/new?folder=group&tab=help')
    await vi.waitFor(() =>
      expect(root.querySelector('.folder-location')?.textContent).toContain('专题'),
    )
    await openDocumentMenu()
    expect(select().textContent).toContain('管理员')
    type('.writing-title', body.title)
    type('textarea', body.markdown)
    post.mockImplementationOnce(async () => {
      documents.push(created)
      return { data: created }
    })
    await nextTick()
    save().click()
    await vi.waitFor(() =>
      expect(router.currentRoute.value.fullPath).toBe('/admin/docs/created/edit'),
    )
    expect(post).toHaveBeenCalledWith('/api/docs/admin/kb', { ...body, entryVersion: 5 })
    await vi.waitFor(() => expect(root.querySelector('textarea')?.value).toBe(body.markdown))
  })

  it('新建链接缺少有效目录、目录不可见或不允许存放文档时不回退到默认入口', async () => {
    get.mockImplementation(async (path: string) => {
      if (path === '/api/docs')
        return { data: { collections: [catalog.entry], choices: catalog.choices } }
      if (path === '/api/docs/admin/folders/hidden/location')
        throw Object.assign(new Error('不可用'), { status: 404 })
      if (path === '/api/docs/kb') return { data: catalog }
      if (path === '/api/docs/admin/folders/root/location') return { data: { collection: 'kb' } }
      throw new Error(path)
    })
    const { router } = await mountManagement('/admin/docs/new')
    for (const query of ['', '?folder=..', '?folder=group&folder=root', '?folder=hidden']) {
      if (query) await router.push('/admin/docs/new' + query)
      await vi.waitFor(() => expect(root.textContent).toContain('目录不存在或无权访问'))
      expect(root.querySelector('.writing-title')).toBeNull()
    }
    expect(get.mock.calls.map(([url]) => url)).toEqual([
      '/api/docs',
      '/api/docs/admin/folders/hidden/location',
    ])
    await router.push('/admin/docs/new?folder=root')
    await vi.waitFor(() => expect(root.textContent).toContain('请选择二级目录'))
    expect(root.querySelector('.writing-title')).toBeNull()
  })

  it('编辑直链按 ID 定位，移动当前文档后地址不变，并按新入口和版本保存', async () => {
    const help = { id: 'help', name: '帮助中心', visibility: 'public' as const, version: 3 }
    const before = { ...catalog.documents[1]!, markdown: '原文' }
    const after = { ...before, folderId: 'guide', version: 1 }
    let moved = false
    get.mockImplementation(async (path: string) => {
      if (path === '/api/docs')
        return { data: { collections: [help, catalog.entry], choices: catalog.choices } }
      if (path === '/api/docs/location/shared')
        return { data: { collection: moved ? 'help' : 'kb' } }
      if (path === '/api/docs/kb') return { data: catalog }
      if (path === '/api/docs/kb/shared') return { data: before }
      if (path === '/api/docs/help')
        return {
          data: {
            ...catalog,
            entry: help,
            folders: [{ ...catalog.folders[0], id: 'guide', title: '指南' }],
            documents: moved ? [after] : [],
          },
        }
      if (path === '/api/docs/help/shared') return { data: after }
      throw new Error(path)
    })
    const { router } = await mountManagement('/admin/docs/shared/edit')
    await vi.waitFor(() => expect(root.querySelector('textarea')?.value).toBe('原文'))
    expect(root.querySelector('.folder-location')?.textContent).toContain('知识库')
    expect(get.mock.calls.map(([url]) => url)).toEqual([
      '/api/docs',
      '/api/docs/location/shared',
      '/api/docs/kb',
      '/api/docs/kb/shared',
    ])
    put.mockImplementationOnce(async () => {
      moved = true
      return {
        data: {
          status: 'moved',
          kind: 'document',
          id: 'shared',
          collection: 'help',
          folderId: 'guide',
        },
      }
    })
    root.querySelector<HTMLButtonElement>('.folder-location')!.click()
    await nextTick()
    document.querySelector<HTMLButtonElement>('[role=dialog] .transfer')!.click()
    // 目录选择弹窗退场时也有“移到这里”，只点击目标目录所在弹窗的按钮。
    const move = await vi.waitFor(() => {
      const target = select('目标目录')
      expect(target.textContent).toContain('指南')
      const button = target.closest('[role=dialog]')!.querySelector<HTMLButtonElement>('.primary')!
      expect(button.disabled).toBe(false)
      return button
    })
    move.click()
    expect(put).toHaveBeenCalledWith('/api/docs/admin/transfer/kb', {
      kind: 'document',
      id: 'shared',
      version: 0,
      entryVersion: 5,
      destination: { collection: 'help', entryVersion: 3, folder: { id: 'guide', version: 0 } },
      confirmExpansion: false,
    })
    await vi.waitFor(() =>
      expect(root.querySelector('.folder-location')?.textContent).toContain('指南'),
    )
    expect(router.currentRoute.value.fullPath).toBe('/admin/docs/shared/edit')
    expect(root.querySelector('.folder-location')?.textContent).toContain('帮助中心')
    put.mockResolvedValueOnce({ data: { ...after, version: 2, markdown: '新正文' } })
    type('textarea', '新正文')
    await nextTick()
    save().click()
    await vi.waitFor(() =>
      expect(put).toHaveBeenLastCalledWith('/api/docs/admin/help/shared', {
        entryVersion: 3,
        version: 1,
        folderId: 'guide',
        markdown: '新正文',
        title: '笔记',
      }),
    )
  })

  it('不可访问的编辑直链不使用默认入口，迟到的位置查询不会打开旧文档', async () => {
    let release!: () => void
    const pending = new Promise<void>((resolve) => {
      release = resolve
    })
    get.mockImplementation(async (path: string) => {
      if (path === '/api/docs')
        return { data: { collections: [catalog.entry], choices: catalog.choices } }
      if (path === '/api/docs/location/shared') {
        await pending
        return { data: { collection: 'kb' } }
      }
      throw Object.assign(new Error('文档不可用'), { status: 404 })
    })
    const { router } = await mountManagement('/admin/docs/shared/edit')
    await vi.waitFor(() => expect(get).toHaveBeenCalledTimes(2))
    await router.push('/admin/docs/private/edit?tab=kb')
    release()
    await vi.waitFor(() => expect(root.textContent).toContain('文档不存在或无权访问'))
    expect(root.querySelector('.writing-title')).toBeNull()
    expect(get.mock.calls.map(([url]) => url)).toEqual([
      '/api/docs',
      '/api/docs/location/shared',
      '/api/docs/location/private',
    ])
  })

  it('入口下拉只展示可访问项，切换目录同步更新地址、搜索和最低权限', async () => {
    const help = { id: 'help', name: '帮助中心', visibility: 'public', version: 0 }
    get.mockImplementation(async (path: string) => {
      if (path === '/api/docs')
        return {
          data: {
            collections: [help, catalog.entry],
            choices: ['public', 'user', 'admin', 'super_admin'],
          },
        }
      if (path === '/api/docs/help') return { data: { ...catalog, entry: help, documents: [] } }
      if (path === '/api/docs/kb') return { data: catalog }
      throw new Error(path)
    })
    const { router } = await mountManagement()
    expect(select('文档入口').textContent).toContain('帮助中心')
    type('input[type=search]', '检索词')
    const list = await choose('知识库', '文档入口')
    expect(list).toEqual(['帮助中心', '知识库'])
    await vi.waitFor(() => expect(editEntry()?.textContent).toContain('管理员'))
    expect(router.currentRoute.value.query.tab).toBe('kb')
    expect(root.querySelector<HTMLInputElement>('input[type=search]')?.value).toBe('')
    expect(put).not.toHaveBeenCalled()
  })

  it('下拉排序保留当前入口和目录，调整后仍可切换到不在首位的帮助中心', async () => {
    const help = { id: 'help', name: '帮助中心', visibility: 'public', version: 0 }
    get.mockImplementation(async (path: string) => {
      if (path === '/api/docs')
        return { data: { collections: [help, catalog.entry], choices: catalog.choices } }
      return {
        data: path === '/api/docs/help' ? { ...catalog, entry: help, documents: [] } : catalog,
      }
    })
    put.mockResolvedValue({ data: ['kb', 'help'] })
    const { router } = await mountManagement()
    const trigger = select('文档入口')
    trigger.click()
    await nextTick()
    trigger.dispatchEvent(new KeyboardEvent('keydown', { altKey: true, key: 'ArrowDown' }))
    await vi.waitFor(() =>
      expect(put).toHaveBeenCalledWith('/api/docs/admin/entries/order', {
        previous: ['help', 'kb'],
        order: ['kb', 'help'],
      }),
    )
    await nextTick()
    expect(trigger.textContent).toContain('帮助中心')
    expect(trigger.getAttribute('aria-expanded')).toBe('true')
    expect(get).toHaveBeenCalledTimes(2)
    const options = Array.from(document.querySelectorAll<HTMLElement>('[role=option]'))
    expect(options.map((item) => item.textContent?.trim())).toEqual(['知识库', '帮助中心'])
    options[0].click()
    await vi.waitFor(() => expect(router.currentRoute.value.query.tab).toBe('kb'))
    await choose('帮助中心', '文档入口')
    await vi.waitFor(() => expect(router.currentRoute.value.query.tab).toBe('help'))
    expect(trigger.textContent).toContain('帮助中心')
  })

  it('跨入口移动整棵目录，取消扩大权限时不跳转，确认后定位新目录', async () => {
    const help = { id: 'help', name: '帮助中心', visibility: 'public', version: 3 }
    const destination = { ...catalog, entry: help, folders: [], documents: [] }
    get.mockImplementation(async (path: string) => {
      if (path === '/api/docs')
        return { data: { collections: [catalog.entry, help], choices: catalog.choices } }
      return { data: path === '/api/docs/kb' ? catalog : destination }
    })
    const warning = { data: { status: 'confirm', changes: [{ visibility: 'public', count: 1 }] } }
    put
      .mockResolvedValueOnce(warning)
      .mockResolvedValueOnce(warning)
      .mockResolvedValueOnce({
        data: { status: 'moved', kind: 'folder', id: 'root', collection: 'help', folderId: null },
      })
    confirm.mockResolvedValueOnce(false).mockResolvedValueOnce(true)
    const { router } = await mountManagement()
    root.querySelector<HTMLButtonElement>('[aria-label="移动目录「知识文档」"]')!.click()
    await vi.waitFor(() => expect(select('上级目录').textContent).toContain('一级目录'))
    const move = document.querySelector<HTMLButtonElement>('[role=dialog] .primary')!
    move.click()
    await vi.waitFor(() => expect(confirm).toHaveBeenCalledWith(expect.stringContaining('公开')))
    expect(put).toHaveBeenCalledTimes(1)
    expect(router.currentRoute.value.query.tab).toBeUndefined()
    expect(move.disabled).toBe(false)
    move.click()
    await vi.waitFor(() =>
      expect(router.currentRoute.value.query).toEqual({ tab: 'help', folder: 'root' }),
    )
    expect(put).toHaveBeenLastCalledWith('/api/docs/admin/transfer/kb', {
      kind: 'folder',
      id: 'root',
      version: 0,
      entryVersion: 5,
      destination: { collection: 'help', entryVersion: 3, folder: null },
      children: [{ id: 'group', version: 0 }],
      documents: [
        { id: 'private', version: 0 },
        { id: 'shared', version: 0 },
      ],
      confirmExpansion: true,
    })
  })

  it('入口列表筛选后禁止排序，清空搜索恢复排序', async () => {
    const collections = Array.from({ length: 7 }, (_, index) => ({
      ...catalog.entry,
      id: 's-' + String(index).padStart(14, '0'),
      name: '文集' + index,
    }))
    get.mockImplementation(async (path: string) =>
      path === '/api/docs'
        ? { data: { collections, choices: catalog.choices } }
        : { data: { ...catalog, entry: collections[0] } },
    )
    await mountManagement()
    select('文档入口').click()
    await nextTick()
    const search = document.querySelector<HTMLInputElement>('[aria-label="搜索选项"]')!
    search.value = '文集'
    search.dispatchEvent(new Event('input'))
    await nextTick()
    search.dispatchEvent(new KeyboardEvent('keydown', { altKey: true, key: 'ArrowDown' }))
    expect(put).not.toHaveBeenCalled()
    expect(document.querySelector('[role=option][data-drag-index]')).toBeNull()
    search.value = ''
    search.dispatchEvent(new Event('input'))
    await nextTick()
    expect(document.querySelectorAll('[role=option][data-drag-index]')).toHaveLength(7)
  })

  it('新建入口只提交名称与最低权限，保存失败保留输入，成功后打开服务端创建的目录', async () => {
    const id = 's-0123456789abcd'
    const entry = { id, name: '学习资料', visibility: 'user', version: 0 }
    const collections = [catalog.entry]
    get.mockImplementation(async (path: string) => {
      if (path === '/api/docs')
        return {
          data: {
            collections: [...collections],
            choices: ['public', 'user', 'admin', 'super_admin'],
          },
        }
      if (path === '/api/docs/' + id)
        return {
          data: {
            entry,
            choices: ['user', 'admin', 'super_admin'],
            folders: [{ id: 'folder-' + id, parentId: null, title: '默认目录' }],
            documents: [],
          },
        }
      if (path === '/api/docs/kb') return { data: catalog }
      throw new Error(path)
    })
    post.mockRejectedValueOnce(new Error('入口名称不可用')).mockImplementationOnce(async () => {
      collections.push({ ...catalog.entry, ...entry, visibility: 'user' })
      return { data: entry }
    })
    const { actions, router } = await mountManagement()
    actions.querySelector<HTMLButtonElement>('[aria-label="新建入口"]')!.click()
    await nextTick()
    const name = document.querySelector<HTMLInputElement>('.dialog-form input')!
    expect(select('入口最低权限').textContent).toContain('管理员')
    name.value = ' 学习资料 '
    name.dispatchEvent(new Event('input'))
    await choose('登录用户', '入口最低权限')
    submitDialog()
    await vi.waitFor(() =>
      expect(document.querySelector('.dialog-form [role=alert]')?.textContent).toContain(
        '入口名称不可用',
      ),
    )
    expect(name.value).toBe(' 学习资料 ')
    expect(select('入口最低权限').textContent).toContain('登录用户')
    submitDialog()
    await vi.waitFor(() => expect(root.textContent).toContain('默认目录'))
    expect(router.currentRoute.value.query.tab).toBe(id)
    expect(select('文档入口').textContent).toContain('学习资料')
    expect(post).toHaveBeenLastCalledWith('/api/docs/admin/entries', {
      name: '学习资料',
      visibility: 'user',
    })
  })

  it('编辑入口删除按钮遵循服务端判定，即使可见列表为空也不能删除隐藏文档', async () => {
    get.mockImplementation(async (path: string) =>
      path === '/api/docs'
        ? { data: { collections: [catalog.entry], choices: catalog.choices } }
        : { data: { ...catalog, documents: [], canDeleteEntry: false } },
    )
    await mountManagement()
    editEntry().click()
    await nextTick()
    const button = document.querySelector<HTMLButtonElement>('.delete-action')!
    expect(button.disabled).toBe(true)
    button.click()
    expect(remove).not.toHaveBeenCalled()
  })

  it('删除最后一个入口需确认，冲突不关闭，成功后仍可新建入口', async () => {
    let exists = true
    get.mockImplementation(async (path: string) =>
      path === '/api/docs'
        ? { data: { collections: exists ? [catalog.entry] : [], choices: catalog.choices } }
        : { data: { ...catalog, documents: [], canDeleteEntry: true } },
    )
    const { actions } = await mountManagement()
    editEntry().click()
    await nextTick()
    const button = document.querySelector<HTMLButtonElement>('.delete-action')!
    confirm.mockResolvedValueOnce(false).mockResolvedValue(true)
    remove
      .mockRejectedValueOnce(new Error('入口内仍有文档，无法删除'))
      .mockImplementationOnce(async () => {
        exists = false
      })
    button.click()
    await nextTick()
    expect(confirm).toHaveBeenCalledOnce()
    await vi.waitFor(() => expect(button.disabled).toBe(false))
    expect(remove).not.toHaveBeenCalled()
    button.click()
    await vi.waitFor(() =>
      expect(document.querySelector('.dialog-form [role=alert]')?.textContent).toContain(
        '仍有文档',
      ),
    )
    button.click()
    await vi.waitFor(() => expect(root.textContent).toContain('暂无可用入口'))
    expect(remove).toHaveBeenCalledWith('/api/docs/admin/entries/kb', { body: { version: 5 } })
    expect(actions.querySelector('[aria-label="新建入口"]')).toBeTruthy()
  })

  it('新增子目录后展开父级，删除使用入口和目录各自的版本，隐藏内容阻止删除', async () => {
    const parent = {
      id: 'root',
      title: '一级分类',
      parentId: null,
      sortOrder: 0,
      version: 3,
      canDelete: false,
    }
    const child = {
      id: 'new',
      title: '新目录',
      parentId: 'root',
      sortOrder: 0,
      version: 2,
      canDelete: true,
    }
    const folders: DocCatalog['folders'] = [parent]
    get.mockImplementation(async (path: string) =>
      path === '/api/docs'
        ? { data: { collections: [catalog.entry], choices: catalog.choices } }
        : { data: { ...catalog, documents: [], folders: [...folders] } },
    )
    vi.mocked(getStorage).mockReturnValue({ folderDepth: 'active' })
    post.mockImplementation(async () => {
      folders.push(child)
      return { data: child }
    })
    const edit = (title: string) =>
      root.querySelector<HTMLButtonElement>(`[aria-label="编辑目录「${title}」"]`)
    const removeButton = () => document.querySelector<HTMLButtonElement>('.delete-action')!
    await mountManagement()
    edit(parent.title)!.click()
    await nextTick()
    expect(removeButton().disabled).toBe(true)
    document.querySelector<HTMLButtonElement>('.delete-action + button')!.click()
    await nextTick()
    root.querySelector<HTMLButtonElement>('[aria-label="新建目录"]')!.click()
    await nextTick()
    const name = document.querySelector<HTMLInputElement>('.dialog-form input[type=text]')!
    name.value = child.title
    name.dispatchEvent(new Event('input'))
    await choose(parent.title, '上级目录')
    submitDialog()
    await vi.waitFor(() => expect(edit(child.title)).toBeTruthy())
    expect(post).toHaveBeenCalledWith('/api/docs/admin/folders/kb', {
      title: child.title,
      parentId: parent.id,
      entryVersion: 5,
    })
    edit(child.title)!.click()
    await nextTick()
    confirm.mockResolvedValue(true)
    remove.mockImplementation(async () => {
      folders.pop()
    })
    removeButton().click()
    await vi.waitFor(() => expect(edit(child.title)).toBeNull())
    expect(remove).toHaveBeenCalledWith('/api/docs/admin/folders/kb/new', {
      body: { entryVersion: 5, version: 2 },
    })
  })

  it('目录默认不着色，配色取消后不写入，应用后仅改变标题颜色', async () => {
    vi.mocked(getStorage).mockReturnValue({ folderDepth: '2', hideTitle: true })
    get.mockImplementation(async (path: string) =>
      path === '/api/docs'
        ? { data: { collections: [catalog.entry], choices: catalog.choices } }
        : { data: catalog },
    )
    const { actions } = await mountManagement()
    type('input[type=search]', '笔记')
    await nextTick()
    expect(root.querySelectorAll('.document-label')).toHaveLength(2)
    expect(root.querySelector('.doc-access-badge')).toBeNull()
    const toggle = () =>
      document.querySelector<HTMLButtonElement>('[role=switch][aria-label="颜色区分文档权限"]')!
    const title = () => root.querySelector<HTMLElement>('.document-label span')!
    const redOption = () =>
      document.querySelector<HTMLButtonElement>('[aria-label="仅超管 · 红色"]')!
    const reset = () => document.querySelector<HTMLButtonElement>('.reset-colors')!
    expect(title().style.color).toBe('')
    for (const action of ['取消', '应用']) {
      actions.querySelector<HTMLButtonElement>('[aria-label="文档编辑设置"]')!.click()
      await vi.waitFor(() => expect(toggle()?.getAttribute('aria-checked')).toBe('false'))
      toggle().click()
      await nextTick()
      expect(redOption().getAttribute('aria-pressed')).toBe('false')
      redOption().click()
      await nextTick()
      expect(redOption().getAttribute('aria-pressed')).toBe('true')
      expect(title().style.color).toBe('')
      reset().click()
      await nextTick()
      expect(redOption().getAttribute('aria-pressed')).toBe('false')
      redOption().click()
      await nextTick()
      Array.from(document.querySelectorAll<HTMLButtonElement>('.vc-modal-action'))
        .find((item) => item.textContent?.trim() === action)!
        .click()
      await nextTick()
      if (action === '取消') expect(setStorage).not.toHaveBeenCalled()
    }
    expect(root.querySelector('.doc-access-badge')).toBeNull()
    expect(title().style.color).toBe('var(--danger-text)')
    expect(setStorage).toHaveBeenCalledWith(
      STORAGE_KEYS.DOCS_EDITOR_PREFERENCES,
      expect.objectContaining({
        colorByVisibility: true,
        visibilityColors: { ...defaultVisibilityColors, super_admin: 'red' },
        hideTitle: true,
        folderDepth: '2',
      }),
    )
    expect(put).not.toHaveBeenCalled()
    expect(post).not.toHaveBeenCalled()
  })

  it.each([true, false])(
    '入口权限按服务端可选范围编辑，取消不保存，确认后重读目录，超管 %s',
    async (superAdmin) => {
      auth.isSuperAdmin = superAdmin
      const levels = superAdmin
        ? ['public', 'user', 'admin', 'super_admin']
        : ['public', 'user', 'admin']
      let entry = { ...catalog.entry }
      get.mockImplementation(async (path: string) => {
        if (path === '/api/docs') return { data: { collections: [entry], choices: levels } }
        if (path === '/api/docs/kb')
          return {
            data: { ...catalog, entry, choices: levels.slice(levels.indexOf(entry.visibility)) },
          }
        throw new Error(path)
      })
      put.mockImplementation(async (_, body) => {
        entry = {
          ...entry,
          name: body.name,
          visibility: body.visibility,
          version: entry.version + 1,
        }
        return { data: entry }
      })
      await mountManagement()
      expect(editEntry().textContent).toContain('管理员')
      expect(select('文档入口').textContent).toContain('知识库')
      expect(select('文档入口').getAttribute('aria-disabled')).toBe('true')
      editEntry().click()
      await nextTick()
      const name = document.querySelector<HTMLInputElement>('.dialog-form input')!
      name.value = '内部文档'
      name.dispatchEvent(new Event('input'))
      const next = superAdmin ? '仅超管' : '登录用户'
      confirm.mockResolvedValueOnce(false).mockResolvedValueOnce(true)
      const options = await choose(next, '入口最低权限')
      expect(options).toEqual(
        superAdmin ? ['公开', '登录用户', '管理员', '仅超管'] : ['公开', '登录用户', '管理员'],
      )
      submitDialog()
      await vi.waitFor(() => expect(confirm).toHaveBeenCalledOnce())
      expect(put).not.toHaveBeenCalled()
      expect(editEntry().textContent).toContain('管理员')
      submitDialog()
      await vi.waitFor(() => expect(editEntry()?.textContent).toContain(next))
      expect(select('文档入口').textContent).toContain('内部文档')
      expect(put).toHaveBeenCalledWith('/api/docs/admin/entries/kb', {
        name: '内部文档',
        version: 5,
        visibility: superAdmin ? 'super_admin' : 'user',
      })
      expect(get.mock.calls.filter(([url]) => url === '/api/docs/kb')).toHaveLength(2)
    },
  )

  const save = () => root.querySelector<HTMLButtonElement>('.writing-actions .primary')!
  function type(selector: string, value: string) {
    const el = root.querySelector<HTMLInputElement>(selector)!
    el.value = value
    el.dispatchEvent(new Event('input'))
  }
  async function mountEditor(id: string, collection = 'kb') {
    const saved = vi.fn()
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/', component: {} },
        {
          path: '/admin/docs/:id/edit',
          name: 'admin-doc-edit',
          component: DocumentEditor,
          props: {
            collection,
            catalog: {
              ...catalog,
              choices:
                collection === 'help'
                  ? ['public', 'user', 'admin', 'super_admin']
                  : auth.isSuperAdmin
                    ? catalog.choices
                    : ['admin'],
            },
            deleting: false,
            preferences: { hideTitle: false, defaultMode: 'source' },
            onSaved: saved,
          },
        },
        { path: '/docs', component: {} },
      ],
    })
    await router.push('/admin/docs/' + id + '/edit')
    app = createApp(RouterView).use(router)
    app.mount(root)
    await vi.waitFor(() => expect(root.querySelector('.writing-title')).not.toBeNull())
    await openDocumentMenu()
    return { saved, router }
  }

  it('切换正文宽度与专注写作保留未保存的文档，退出后恢复操作', async () => {
    get.mockResolvedValue({ data: { ...catalog.documents[0]!, markdown: '正文' } })
    await mountEditor('private')
    const paper = root.querySelector('.writing-workspace')!
    const text = root.querySelector('textarea')
    type('textarea', '未保存的修改')
    root.querySelector<HTMLButtonElement>('[aria-label="正文宽度"] button')!.click()
    await nextTick()
    expect(setStorage).toHaveBeenCalledWith(STORAGE_KEYS.DOCS_WIDTH, 'comfortable')
    expect(paper.getAttribute('style')).toContain('760px')
    await openDocumentMenu()
    expect(root.querySelector('.delete-document')).toBeNull()
    root.querySelector<HTMLButtonElement>('[aria-label="专注写作"]')!.click()
    await nextTick()
    expect(paper.classList.contains('is-focused')).toBe(true)
    expect(save().disabled).toBe(false)
    expect(root.querySelector('.folder-location')).toBeNull()
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await nextTick()
    expect(root.querySelector('.folder-location')).toBeTruthy()
    expect(root.querySelector('textarea')).toBe(text)
    expect(text?.value).toBe('未保存的修改')
    expect(put).not.toHaveBeenCalled()
  })

  it('后台改名时保留现有权限，保存后不再显示未保存状态', async () => {
    const doc = { ...catalog.documents[0]!, markdown: '正文' }
    get.mockResolvedValue({ data: doc })
    put.mockResolvedValue({ data: { ...doc, title: '新标题', version: 1 } })
    const { saved } = await mountEditor('private')
    expect(select().textContent).toContain('仅超管')
    type('.writing-title', '新标题')
    await nextTick()
    save().click()
    await vi.waitFor(() => expect(saved).toHaveBeenCalledOnce())
    expect(put).toHaveBeenCalledWith('/api/docs/admin/kb/private', {
      folderId: 'group',
      title: '新标题',
      markdown: '正文',
      entryVersion: 5,
      version: 0,
    })
    expect(saved.mock.calls[0]?.[0]).toMatchObject({ title: '新标题', visibility: 'super_admin' })
    expect(select().textContent).toContain('仅超管')
    expect(save().disabled).toBe(true)
  })

  it.each([
    ['help', '公开', 'public'],
    ['kb', '管理员', 'admin'],
  ])('取消 %s 限制前说明范围，取消确认后不写入', async (collection, audience, visibility) => {
    const doc = { ...catalog.documents[0]!, markdown: '正文' }
    get.mockResolvedValue({ data: doc })
    put.mockResolvedValue({ data: { ...doc, visibility, version: 1 } })
    const { saved } = await mountEditor('private', collection)
    await choose(audience)
    await nextTick()
    expect(save().disabled).toBe(false)
    confirm.mockResolvedValueOnce(false).mockResolvedValueOnce(true)
    save().click()
    await vi.waitFor(() => expect(confirm).toHaveBeenCalledWith(expect.stringContaining(audience)))
    await vi.waitFor(() => expect(save().disabled).toBe(false))
    expect(put).not.toHaveBeenCalled()
    save().click()
    await vi.waitFor(() => expect(saved).toHaveBeenCalledOnce())
    expect(put.mock.calls[0]?.[1]).toMatchObject({ visibility, version: 0 })
    expect(saved.mock.calls[0]?.[0]).toMatchObject({ visibility, version: 1 })
    expect(save().disabled).toBe(true)
  })

  it('只改可见性即可保存，失败时保留原稿和设置，重试成功后更新标记', async () => {
    const doc = { ...catalog.documents[1]!, markdown: '正文' }
    get.mockResolvedValue({ data: doc })
    put
      .mockRejectedValueOnce(new Error('保存失败'))
      .mockResolvedValueOnce({ data: { ...doc, visibility: 'super_admin', version: 1 } })
    const { saved } = await mountEditor('shared')
    await choose('仅超管')
    await nextTick()
    save().click()
    await vi.waitFor(() =>
      expect(root.querySelector('.save-error')?.textContent).toContain('保存失败'),
    )
    expect(saved).not.toHaveBeenCalled()
    expect(select().textContent).toContain('仅超管')
    save().click()
    await vi.waitFor(() => expect(saved).toHaveBeenCalledOnce())
    expect(put.mock.calls[1]?.[1]).toMatchObject({ visibility: 'super_admin', version: 0 })
    expect(confirm).not.toHaveBeenCalled()
  })

  it('入口最低权限已是管理员时，普通管理员只能保留管理员权限', async () => {
    auth.isSuperAdmin = false
    const doc = { ...catalog.documents[1]!, markdown: '正文' }
    get.mockResolvedValue({ data: doc })
    put.mockResolvedValue({ data: { ...doc, title: '改名', version: 1 } })
    const { saved } = await mountEditor('shared')
    expect(select().getAttribute('aria-disabled')).toBe('true')
    expect(select().textContent).toContain('管理员')
    type('.writing-title', '改名')
    await nextTick()
    save().click()
    await vi.waitFor(() => expect(saved).toHaveBeenCalledOnce())
    expect(put.mock.calls[0]?.[1]).not.toHaveProperty('visibility')
  })

  it.each([true, false])(
    '超管身份 %s 新建默认采用入口权限，只有超管可选仅超管',
    async (isSuperAdmin) => {
      auth.isSuperAdmin = isSuperAdmin
      const saved = vi.fn()
      const router = createRouter({
        history: createMemoryHistory(),
        routes: [
          { path: '/', component: {} },
          {
            path: '/admin/docs/new',
            component: DocumentEditor,
            props: {
              collection: 'kb',
              catalog: { ...catalog, choices: isSuperAdmin ? catalog.choices : ['admin'] },
              deleting: false,
              preferences: { hideTitle: false },
              onSaved: saved,
            },
          },
          {
            path: '/admin/docs/:id/edit',
            name: 'admin-doc-edit',
            component: { render: () => null },
          },
          { path: '/docs', component: {} },
        ],
      })
      await router.push('/admin/docs/new?folder=group')
      app = createApp(RouterView).use(router)
      app.mount(root)
      await nextTick()
      await openDocumentMenu()
      if (isSuperAdmin) {
        expect(select().textContent).toContain('管理员')
        expect(await choose('仅超管')).toEqual(['管理员', '仅超管'])
      } else expect(select().getAttribute('aria-disabled')).toBe('true')
      type('.writing-title', '新文档')
      type('textarea', '正文')
      const body = { title: '新文档', folderId: 'group', markdown: '正文' }
      post.mockResolvedValue({
        data: {
          ...body,
          id: 'new',
          version: 0,
          visibility: isSuperAdmin ? 'super_admin' : 'admin',
        },
      })
      await nextTick()
      save().click()
      await vi.waitFor(() => expect(saved).toHaveBeenCalledOnce())
      expect(post).toHaveBeenCalledWith('/api/docs/admin/kb', {
        ...body,
        entryVersion: 5,
        visibility: isSuperAdmin ? 'super_admin' : 'admin',
      })
      expect(saved.mock.calls[0]?.[0].visibility).toBe(isSuperAdmin ? 'super_admin' : 'admin')
      await vi.waitFor(() =>
        expect(router.currentRoute.value.fullPath).toBe('/admin/docs/new/edit'),
      )
    },
  )
})
