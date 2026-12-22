// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, nextTick, type App } from 'vue'
import { createPinia } from 'pinia'
import { createMemoryHistory, createRouter, RouterView, type Router } from 'vue-router'
import { useMarketStore, PermissionCancelledError } from '@/stores/market'
import { useWorkspaceStore } from '@/stores/workspace'
import AppMarket from '../AppMarket.vue'
import AppMarketDetail from '../AppMarketDetail.vue'
import InstalledApps from '../InstalledApps.vue'
import AppUpdates from '../AppUpdates.vue'
import MarketLayout from '../MarketLayout.vue'

const mocks = vi.hoisted(() => ({ get: vi.fn(), clear: vi.fn(), patch: vi.fn() }))
vi.mock('@/lib/request', () => ({ api: { get: mocks.get } }))
vi.mock('@/lib/storage', () => ({
  getStorage: (_: string, fallback: unknown) => fallback,
  setStorage: vi.fn(),
  applyStoragePatch: mocks.patch,
}))
vi.mock('@/lib/sandbox-bridge', () => ({
  clearSandboxStorage: mocks.clear,
  inspectSandboxStorage: vi.fn(),
}))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ isAuthenticated: false }) }))
vi.mock('@/components/AppComments.vue', () => ({ default: { render: () => null } }))

const item = {
  id: 1,
  name: '测试应用',
  icon: '🎯',
  description: '效率工具',
  version: '1.0.0',
  category: '工具',
  downloads: 3,
  updatedAt: '2026-01-02',
  size: 135,
}
const installed = { ...item, route: '/market-installed/1', installedAt: 100, updatedAt: undefined }
let app: App
let router: Router
let store: ReturnType<typeof useMarketStore>
let root: HTMLElement
let items: (typeof item)[]
let pages: number
const el = (selector: string) => document.querySelector<HTMLElement>(selector)!
const button = (label: string) =>
  Array.from(document.querySelectorAll('button')).find(
    (node) => node.textContent?.trim() === label,
  )!
function type(value: string, composing = false) {
  const input = el('.search-input') as HTMLInputElement
  input.value = value
  input.dispatchEvent(new InputEvent('input', { isComposing: composing }))
}
async function flush() {
  await vi.advanceTimersByTimeAsync(0)
  await nextTick()
}
async function click(selector: string) {
  el(selector).click()
  await flush()
}
async function mount(path = '/market') {
  const pinia = createPinia()
  router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/market-installed/:id', component: { render: () => null } },
      { path: '/', component: { render: () => null } },
      {
        path: '/market',
        component: MarketLayout,
        children: [
          { path: '', name: 'market', component: AppMarket },
          { path: 'installed', name: 'market-installed-management', component: InstalledApps },
          { path: 'updates', name: 'market-updates', component: AppUpdates },
          { path: ':id', name: 'market-detail', component: AppMarketDetail },
        ],
      },
    ],
  })
  app = createApp(RouterView)
  app.use(pinia)
  store = useMarketStore(pinia)
  vi.spyOn(store, 'fetchApps')
  await router.push(path)
  app.use(router)
  app.mount(root)
  await flush()
}
beforeEach(() => {
  vi.useFakeTimers()
  vi.clearAllMocks()
  items = []
  pages = 1
  mocks.get.mockImplementation(async (url: string) => {
    if (url.endsWith('/categories')) return { data: [{ name: '工具' }] }
    if (url.endsWith('/versions')) return { data: [] }
    if (url.endsWith('/1')) return { data: item }
    return { data: { items, total: items.length, totalPages: pages } }
  })
  root = document.createElement('main')
  root.className = 'app-main'
  document.body.append(root)
})
afterEach(() => {
  app.unmount()
  root.remove()
  vi.useRealTimers()
})
describe('发现应用', () => {
  it('输入法组合时不搜索，连续输入只发送最后的关键词', async () => {
    await mount()
    type('gong', true)
    await vi.advanceTimersByTimeAsync(500)
    for (const q of ['工', '工具', '工具箱']) {
      type(q)
      await vi.advanceTimersByTimeAsync(60)
    }
    expect(store.fetchApps).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(300)
    expect(store.fetchApps).toHaveBeenCalledTimes(2)
    expect(store.fetchApps).toHaveBeenLastCalledWith(
      expect.objectContaining({ keyword: '工具箱', page: 1, limit: 18 }),
    )
  })
  it('等待防抖和请求时不闪空态', async () => {
    await mount()
    expect(root.textContent).toContain('暂无应用')
    type('测试')
    await nextTick()
    expect(el('.market-skel')).toBeTruthy()
    expect(root.textContent).not.toContain('暂无应用')
    await vi.advanceTimersByTimeAsync(500)
    expect(root.textContent).toContain('没有匹配的应用')
    store.isLoading = true
    await nextTick()
    expect(el('.market-skel')).toBeTruthy()
  })
  it('立即清空搜索，忽略空白关键词', async () => {
    await mount('/market?q=1')
    await click('.search-clear')
    expect(store.fetchApps).toHaveBeenLastCalledWith(
      expect.objectContaining({ keyword: undefined }),
    )
    type('   ')
    await vi.advanceTimersByTimeAsync(500)
    expect(store.fetchApps).toHaveBeenCalledTimes(2)
    expect(router.currentRoute.value.fullPath).toBe('/market')
  })
  it('切换分类时立即提交新词，清除页码，取消待执行的搜索', async () => {
    pages = 3
    items = [item]
    await mount('/market?page=2')
    type('测试')
    await click('.category-tab:nth-child(2)')
    expect(store.fetchApps).toHaveBeenLastCalledWith(
      expect.objectContaining({ keyword: '测试', category: '工具', page: 1 }),
    )
    await vi.advanceTimersByTimeAsync(500)
    expect(store.fetchApps).toHaveBeenCalledTimes(2)
  })
  it('翻页和详情往返保留搜索、分类、排序、筛选和滚动位置', async () => {
    pages = 3
    items = [item]
    await mount('/market?q=测试&category=工具&sort=rating&official=1')
    await click('[aria-label="下一页"]')
    const list = router.currentRoute.value.fullPath
    expect(store.fetchApps).toHaveBeenLastCalledWith(
      expect.objectContaining({ page: 2, sort: 'rating', official: true }),
    )
    root.scrollTop = 360
    await click('.mk-hit')
    expect(router.currentRoute.value.name).toBe('market-detail')
    expect(root.scrollTop).toBe(0)
    expect(mocks.get.mock.calls.some(([url]) => url.endsWith('/versions'))).toBe(false)
    await click('.mk-back')
    expect(router.currentRoute.value.fullPath).toBe(list)
    expect(root.scrollTop).toBe(360)
  })
  it('隐藏已安装把安装列表传给服务端，命令面板请求不覆盖发现页', async () => {
    items = [item]
    await mount()
    store.installedApps.push(installed)
    await click('.mk-tools .mk-btn')
    await click('[aria-label="隐藏已安装"]')
    expect(store.fetchApps).toHaveBeenLastCalledWith(expect.objectContaining({ exclude: [1] }))
    items = []
    await store.queryCatalog({ keyword: '其它' })
    expect(store.availableApps).toHaveLength(1)
  })
})
describe('市场应用操作', () => {
  it('已安装按名称和描述组合搜索，不向应用目录发请求', async () => {
    await mount('/market/installed')
    store.installedApps.push(installed, { ...installed, id: 2, name: '另一个应用' })
    type('测试 工具')
    await vi.advanceTimersByTimeAsync(400)
    expect(root.querySelectorAll('.mk-row')).toHaveLength(1)
    expect(root.textContent).toContain('测试应用')
    expect(store.fetchApps).not.toHaveBeenCalled()
  })
  it('安装失败可原地重试，取消授权不会继续显示失败状态', async () => {
    items = [item]
    await mount()
    const install = vi
      .spyOn(store, 'installApp')
      .mockRejectedValueOnce(new Error('下载失败'))
      .mockRejectedValueOnce(new PermissionCancelledError('install'))
    await click('.mk-actions button')
    expect(button('重试')).toBeTruthy()
    button('重试').click()
    await flush()
    expect(install).toHaveBeenCalledTimes(2)
    expect(button('安装')).toBeTruthy()
  })
  it('首次安装放入当前工作区，安装按钮变成打开', async () => {
    items = [item]
    await mount()
    const workspace = useWorkspaceStore()
    vi.spyOn(store, 'installApp').mockImplementation(async () => {
      store.installedApps.push(installed)
    })
    await click('.mk-actions button')
    expect(workspace.activeWorkspace.items.some((entry) => entry.appKey === 'market:1')).toBe(true)
    expect(el('.mk-actions a').getAttribute('href')).toBe('/market-installed/1')
    await click('.mk-actions .mk-icon')
    button('添加到工作区').click()
    await flush()
    await vi.waitFor(() => expect(el('[role="dialog"]')).toBeTruthy())
    await click('[role="dialog"] [role="switch"]')
    expect(workspace.activeWorkspace.items.some((entry) => entry.appKey === 'market:1')).toBe(false)
    expect(store.isInstalled(1)).toBe(true)
  })
  it.each([false, true])('卸载前确认，按用户选择删除本地数据 %s', async (remove) => {
    await mount('/market/installed')
    store.installedApps.push(installed)
    await nextTick()
    await click('.mk-actions .mk-icon')
    button('卸载').click()
    await flush()
    await vi.waitFor(() => expect(el('[role="dialog"]')).toBeTruthy())
    const toggle = '[aria-label="同时删除本地数据"]'
    expect(el(toggle).getAttribute('aria-checked')).toBe('false')
    expect(store.isInstalled(1)).toBe(true)
    if (remove) await click(toggle)
    button('确认卸载').click()
    await flush()
    expect(store.isInstalled(1)).toBe(false)
    expect(mocks.clear).toHaveBeenCalledTimes(remove ? 1 : 0)
  })
  it('命令面板清除数据入口仍需确认，取消后不再重复弹出', async () => {
    await mount()
    store.installedApps.push(installed)
    await router.push('/market/installed?action=clear&app=1')
    await flush()
    await vi.waitFor(() => expect(button('确认清除')).toBeTruthy())
    button('取消').click()
    await flush()
    expect(router.currentRoute.value.fullPath).toBe('/market/installed')
    expect(mocks.clear).not.toHaveBeenCalled()
  })
  it('需要确认新权限的更新不会显示全部更新入口', async () => {
    await mount('/market/updates')
    store.installedApps.push(installed)
    store.latestApps[1] = {
      ...item,
      author: '作者',
      isOfficial: false,
      createdAt: item.updatedAt,
      version: '2.0.0',
      permissions: ['clipboard'],
    }
    await flush()
    expect(root.textContent).toContain('需确认新权限')
    expect(root.textContent).not.toContain('全部更新')
  })
})
