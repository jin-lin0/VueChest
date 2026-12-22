// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, nextTick, type App } from 'vue'
import { createPinia, type Pinia } from 'pinia'
import { createMemoryHistory, createRouter, type Router } from 'vue-router'
import { STORAGE_KEYS } from '@/config/storage-keys'

/** 面板加载期间也必须接收并保留热键和事件触发的打开状态。 */
const mocks = vi.hoisted(() => ({
  isAdmin: false,
  fetchApps: vi.fn(),
  fetchDocCatalog: vi.fn(),
  installState: {
    installedApps: [] as Array<{
      id: number
      name: string
      description: string
      icon: string
      route: string
    }>,
    availableApps: [] as Array<{ id: number; name: string; description: string; icon: string }>,
  },
  storage: new Map<string, unknown>(),
}))

vi.mock('@/stores/market', () => ({
  useMarketStore: () => ({
    get installedApps() {
      return mocks.installState.installedApps
    },
    get availableApps() {
      return mocks.installState.availableApps
    },
    isInstalled: () => false,
    queryCatalog: mocks.fetchApps,
    fetchAppDetail: async () => null,
    ensureBundle: async () => '',
  }),
}))

vi.mock('@/stores/workspace', () => ({
  useWorkspaceStore: () => ({
    config: {
      workspaces: [{ id: 'default', name: '我的工作台', appearance: { icon: 'grid' } }],
      recentApps: [],
    },
    recordRecent: vi.fn(),
    setActiveWorkspace: vi.fn(),
  }),
}))

vi.mock('@/stores/auth', () => ({
  useAuthStore: () => ({ isAdmin: mocks.isAdmin, isAuthenticated: mocks.isAdmin }),
}))

vi.mock('@/lib/request', () => ({
  api: {
    get: async () => ({
      data: {
        collections: mocks.isAdmin
          ? [
              { id: 'help', name: '帮助中心' },
              { id: 'kb', name: '知识库' },
              { id: 's-123456789abcde', name: '团队手册' },
            ]
          : [{ id: 'help', name: '帮助中心' }],
      },
    }),
  },
}))

vi.mock('@/docs/api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/docs/api')>()),
  fetchDocCatalog: mocks.fetchDocCatalog,
}))

vi.mock('@/apps/app-commands', () => ({
  loadBuiltinAppCommandProviders: async () => [],
}))

vi.mock('@/lib/storage', () => ({
  getStorage: (key: string, fallback?: unknown) =>
    mocks.storage.has(key) ? mocks.storage.get(key) : (fallback ?? null),
  setStorage: (key: string, value: unknown) => {
    mocks.storage.set(key, value)
  },
  removeStorage: (key: string) => {
    mocks.storage.delete(key)
  },
  initStorage: async () => {},
  applyStoragePatch: async () => {},
}))

import CommandPalette from '../CommandPalette.vue'
import { openCommandPalette } from '@/lib/command-palette'

let app: App
let root: HTMLElement
let router: Router
let pinia: Pinia

const flush = async () => {
  for (let i = 0; i < 8; i++) await nextTick()
}
// 面板是 defineAsyncComponent + 动态 import，解析要跨若干轮微任务，用轮询等待最稳。
const waitForPanel = () => vi.waitFor(() => expect(backdrop()).not.toBeNull())
const waitForPanelClosed = () => vi.waitFor(() => expect(backdrop()).toBeNull())
const backdrop = () => document.querySelector('.palette-backdrop')
const searchInput = () => document.querySelector<HTMLInputElement>('.palette-search input')
const pressCommandK = () =>
  window.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'k', metaKey: true, bubbles: true, cancelable: true }),
  )

async function mountPalette() {
  app = createApp(CommandPalette)
  app.use(pinia)
  app.use(router)
  app.mount(root)
}

beforeEach(async () => {
  mocks.isAdmin = false
  mocks.installState.installedApps = [
    {
      id: 1,
      name: '示例应用',
      description: '一个测试用应用',
      icon: '🧪',
      route: '/market-installed/1',
    },
  ]
  mocks.installState.availableApps = []
  mocks.storage.clear()
  mocks.fetchApps.mockResolvedValue({ items: [] })
  mocks.fetchDocCatalog.mockReset().mockResolvedValue({ folders: [], documents: [] })

  root = document.createElement('div')
  document.body.appendChild(root)
  pinia = createPinia()
  router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', name: 'home', component: { render: () => null } },
      { path: '/docs', name: 'docs', component: { render: () => null } },
    ],
  })
  await router.push('/')
  await router.isReady()
})

afterEach(() => {
  app?.unmount()
  root.remove()
  document.body.innerHTML = ''
})

describe('CommandPalette 拆分后的协作契约', () => {
  it('面板 chunk 到达前按下 Cmd+K，chunk 到达后立即打开（热键不被懒加载推迟）', async () => {
    await mountPalette()

    // mount 返回时壳已挂载、监听已注册，而面板的 chunk 仍在飞行中
    expect(backdrop()).toBeNull()
    pressCommandK()

    // 面板到位后应当已经处于打开态，不需要用户再按一次
    await waitForPanel()
    expect(document.querySelectorAll('.palette-item').length).toBeGreaterThan(0)
  })

  it('未唤起时不渲染任何面板内容（面板常驻但不可见）', async () => {
    await mountPalette()
    await flush()
    expect(backdrop()).toBeNull()
  })

  it('Cmd/Ctrl+K 是开关：再次按下关闭', async () => {
    await mountPalette()
    await flush()

    pressCommandK()
    await waitForPanel()

    pressCommandK()
    await waitForPanelClosed()
  })

  it('openCommandPalette() 事件能带初值唤起并回填搜索框', async () => {
    await mountPalette()
    await flush()

    openCommandPalette('股票')
    await waitForPanel()
    expect(searchInput()?.value).toBe('股票')
  })

  it('普通用户的文档搜索从公开目录加载结果', async () => {
    mocks.fetchDocCatalog.mockResolvedValue({
      folders: [],
      documents: [{ id: 'new-doc', title: '目录测试文档', folderId: 'getting-started' }],
    })
    await mountPalette()
    openCommandPalette('目录测试')
    await vi.waitFor(() => expect(backdrop()?.textContent).toContain('目录测试文档'))
    expect(mocks.fetchDocCatalog.mock.calls.map(([collection]) => collection)).toEqual(['help'])
  })

  it('文档搜索结果沿用前台配色，权限文字仅在悬停时展示', async () => {
    mocks.storage.set(STORAGE_KEYS.DOCS_READER_COLORS, { enabled: true, colors: { admin: 'red' } })
    mocks.isAdmin = true
    mocks.fetchDocCatalog.mockImplementation(async (collection) => ({
      folders: [],
      documents:
        collection === 'kb'
          ? [
              { id: 'private', title: '笔记甲', visibility: 'super_admin' },
              { id: 'shared', title: '笔记乙', visibility: 'admin' },
            ]
          : [],
    }))
    await mountPalette()
    openCommandPalette('笔记')
    await vi.waitFor(() => expect(backdrop()?.textContent).toContain('笔记甲'))
    const items = Array.from(document.querySelectorAll('.palette-item'))
    const kind = (title: string) =>
      items.find((el) => el.textContent?.includes(title))?.querySelector('.item-kind')?.textContent
    expect(kind('笔记甲')).toBe('文档')
    expect(kind('笔记乙')).toBe('文档')
    expect(
      document.querySelector<HTMLElement>('.palette-item strong[title="管理员"]')?.style.color,
    ).toBe('var(--danger-text)')
    expect(
      document.querySelector<HTMLElement>('.palette-item strong[title="仅超管"]')?.style.color,
    ).toBe('var(--warning-text)')
  })

  it('从自定义入口检索文档时使用入口新名称', async () => {
    mocks.isAdmin = true
    mocks.fetchDocCatalog.mockImplementation(async (collection) => ({
      folders: [],
      documents:
        collection === 's-123456789abcde'
          ? [{ id: 'welcome', title: '新同事指南', visibility: 'admin' }]
          : [],
    }))
    await mountPalette()
    openCommandPalette('团队手册 指南')
    await vi.waitFor(() => expect(backdrop()?.textContent).toContain('新同事指南'))
    expect(backdrop()?.textContent).toContain('团队手册')
    backdrop()?.querySelector<HTMLElement>('.palette-item')?.click()
    await vi.waitFor(() => expect(router.currentRoute.value.fullPath).toBe('/docs?doc=welcome'))
  })

  it('Esc 关闭面板，且不清空 store 之外的持久化内容', async () => {
    await mountPalette()
    await flush()

    pressCommandK()
    await waitForPanel()

    window.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
    )
    await waitForPanelClosed()

    // 再次打开不应残留上一次的关键词
    pressCommandK()
    await waitForPanel()
    expect(searchInput()?.value).toBe('')
  })

  it('带初值打开再关闭后，热键重新打开应清空旧的初值', async () => {
    await mountPalette()
    openCommandPalette('股票')
    await waitForPanel()
    pressCommandK()
    await waitForPanelClosed()
    pressCommandK()
    await waitForPanel()
    expect(searchInput()?.value).toBe('')
  })
})
