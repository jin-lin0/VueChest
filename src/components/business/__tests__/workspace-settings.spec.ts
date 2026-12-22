// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest'
import { createApp, h, KeepAlive, nextTick, type App, type VNode } from 'vue'
import { createPinia } from 'pinia'
import { createMemoryHistory, createRouter, RouterView } from 'vue-router'
import { useWorkspaceStore } from '@/stores/workspace'
import { useConfirm } from '@/composables/useConfirm'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import WorkspaceHome from '@/views/WorkspaceHome.vue'
import CommandPalette from '../CommandPalette.vue'

const cache = vi.hoisted(() => new Map<string, unknown>())
vi.mock('@/lib/storage', () => ({
  getStorage: (key: string, fallback?: unknown) => cache.get(key) ?? fallback,
  setStorage: (key: string, value: unknown) => cache.set(key, value),
}))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ isAuthenticated: false }) }))
vi.mock('@/stores/market', () => ({
  useMarketStore: () => ({
    installedApps: [],
    availableApps: [],
    queryCatalog: async () => ({ items: [] }),
    refreshInstalledMeta: vi.fn(),
  }),
}))
vi.mock('@/apps/app-commands', () => ({ loadBuiltinAppCommandProviders: async () => [] }))
vi.mock('@/lib/request', () => ({ api: { get: async () => ({ data: { collections: [] } }) } }))
vi.mock('@/stores/cloudSync', () => ({
  useCloudSyncStore: () => ({ selection: [], selectedSet: new Set() }),
}))
vi.mock('../LoginDropdown.vue', () => ({ default: { render: () => null } }))

const root = document.createElement('div')
let app: App
const find = (selector: string) => document.querySelector<HTMLElement>(selector)
const button = (text: string) =>
  Array.from(document.querySelectorAll('button')).find((item) => item.textContent?.trim() === text)!
async function mount() {
  const pinia = createPinia()
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: WorkspaceHome },
      { path: '/:pathMatch(.*)*', component: { render: () => null } },
    ],
  })
  await router.push('/')
  document.body.append(root)
  app = createApp({
    render: () => [
      h(RouterView, null, {
        default: ({ Component }: { Component: VNode }) => h(KeepAlive, null, () => Component),
      }),
      h(ConfirmDialog),
      h(CommandPalette),
    ],
  })
    .use(router)
    .use(pinia)
  app.mount(root)
  return { workspace: useWorkspaceStore(pinia), router }
}

afterEach(() => {
  app?.unmount()
  root.remove()
  cache.clear()
})

it('首页全局设置复用分组和控件，切换工作区、更新偏好和管理跳转仍然可用', async () => {
  const { workspace, router } = await mount()
  const original = workspace.config.activeWorkspaceId
  workspace.createWorkspace('学习')
  find('button[aria-label="全局设置"]')!.click()
  await vi.waitFor(() => expect(find('[role="dialog"] .settings-content')).toBeTruthy(), {
    timeout: 3000,
  })
  expect(find('.vc-modal__title')?.textContent?.trim()).toBe('全局设置')
  expect(find('[role="dialog"]')?.textContent).not.toContain('设备与云端')
  find('[role="switch"][aria-label="显示工作区栏"]')!.click()
  find('[role="switch"][aria-label="显示应用描述"]')!.click()
  button('紧凑').click()
  await nextTick()
  expect(workspace.config.preferences).toEqual({
    cardDensity: 'compact',
    showWorkspaceBar: false,
    showAppDescriptions: false,
  })
  expect(find('.workspace-page.compact-cards.hide-app-descriptions')).toBeTruthy()
  find('[role="combobox"][aria-label="当前工作区"]')!.click()
  await vi.waitFor(() => expect(find('[role="option"]')).toBeTruthy())
  find('[role="option"]')!.click()
  await nextTick()
  expect(workspace.config.activeWorkspaceId).toBe(original)
  button('已安装应用').click()
  await vi.waitFor(() => expect(router.currentRoute.value.path).toBe('/market/installed'))
  expect(find('[role="dialog"]')).toBeNull()
})

it('确认框复用通用弹窗，Esc 只取消顶层确认并恢复下层焦点', async () => {
  await mount()
  find('[aria-label="工作区菜单"]')!.click()
  await nextTick()
  button('重命名工作区').click()
  await nextTick()
  const input = find('.workspace-form input')!
  input.focus()
  const { confirm } = useConfirm()
  const response = confirm('继续吗？')
  await nextTick()
  await nextTick()
  expect(find('[role="alertdialog"] .vc-modal__title')?.textContent?.trim()).toBe('确认操作')
  expect(document.activeElement).toBe(find('[role="alertdialog"] [autofocus]'))
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
  expect(await response).toBe(false)
  await nextTick()
  await nextTick()
  expect(document.activeElement).toBe(input)
  expect(find('[role="dialog"]')).toBeTruthy()
  const accepted = confirm('确认？')
  await nextTick()
  button('确定').click()
  expect(await accepted).toBe(true)
})

async function search(query: string) {
  const input = document.querySelector<HTMLInputElement>('.command-trigger input')!
  input.focus()
  input.value = query
  input.dispatchEvent(new Event('input', { bubbles: true }))
  await nextTick()
  return input
}

it('点击和快捷键都能带入首页搜索，退出恢复原结果，缓存的首页不会影响其他页面', async () => {
  const { router } = await mount()
  const input = await search('Base64')
  expect(document.querySelectorAll('.app-card')).toHaveLength(1)
  expect(find('a.card-main')?.getAttribute('href')).toBe('/dev-toolbox')
  expect(find('.drag-handle')).toBeNull()
  const paletteInput = () => document.querySelector<HTMLInputElement>('.palette-search input')
  input.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true }),
  )
  await nextTick()
  expect(paletteInput()).toBeNull()
  const shortcut = () =>
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', metaKey: true }))
  const close = async () => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await vi.waitFor(() => expect(paletteInput()).toBeNull())
  }
  find('.global-search')!.click()
  await vi.waitFor(() => expect(paletteInput()?.value).toBe('Base64'))
  expect(find('.palette-item')?.textContent).toContain('开发工具箱')
  await close()
  expect(document.activeElement).toBe(input)
  expect(input.value).toBe('Base64')
  await router.push('/market')
  shortcut()
  await vi.waitFor(() => expect(paletteInput()?.value).toBe(''))
  await close()
  await router.push('/')
  shortcut()
  await vi.waitFor(() => expect(paletteInput()?.value).toBe('Base64'))
  await close()
})

it('工作区菜单与卡片菜单独立，Esc 返回触发按钮，置顶后仍可正常打开应用', async () => {
  const { router } = await mount()
  const more = find('[aria-label="开发工具箱更多操作"]')!
  more.click()
  await nextTick()
  await nextTick()
  expect(find('.context-menu')?.textContent).not.toContain('重命名')
  const pin = button('移到最前')
  pin.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
  await nextTick()
  expect(document.activeElement).toBe(more)
  expect(find('.context-menu')).toBeNull()
  more.click()
  await nextTick()
  button('移到最前').click()
  await nextTick()
  const link = find('a.card-main')!
  expect(link.getAttribute('aria-label')).toBe('开发工具箱')
  link.click()
  await vi.waitFor(() => expect(router.currentRoute.value.path).toBe('/dev-toolbox'))
})

it('整理时可排序、移除和添加，不覆盖未安装的条目，筛选时禁止重排', async () => {
  const { workspace } = await mount()
  const items = [{ appKey: 'builtin:18' }, { appKey: 'market:99' }, { appKey: 'builtin:15' }]
  workspace.setActiveItems(items)
  await nextTick()
  find('[aria-label="整理应用"]')!.click()
  await nextTick()
  expect(find('a.card-main')).toBeNull()
  const down = (target: HTMLElement) =>
    target.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, bubbles: true }),
    )
  const handle = find('.drag-handle')!
  down(handle)
  await nextTick()
  await nextTick()
  expect(document.activeElement).toBe(handle)
  expect(workspace.activeWorkspace.items).toEqual([items[2], items[1], items[0]])
  await search('开发')
  down(find('.remove-app')!)
  expect(workspace.activeWorkspace.items).toEqual([items[2], items[1], items[0]])
  await search('')
  find('.remove-app')!.click()
  await nextTick()
  expect(workspace.hasApp('builtin:15')).toBe(false)
  button('添加应用').click()
  await vi.waitFor(() => expect(find('.manager-list')).toBeTruthy())
  const appButton = Array.from(document.querySelectorAll<HTMLButtonElement>('.manager-item')).find(
    (item) => item.textContent?.includes('开发工具箱'),
  )!
  appButton.click()
  await nextTick()
  expect(appButton.getAttribute('aria-pressed')).toBe('true')
  find('.vc-modal__footer button')!.click()
  await nextTick()
  find('[aria-label="完成整理"]')!.click()
  await nextTick()
  expect(workspace.activeWorkspace.items).toEqual([items[1], items[0], items[2]])
  expect(find('a.card-main')?.getAttribute('href')).toBe('/games')
})

it('隐藏工作区栏时仍可以通过全局命令整理，退出后保持隐藏偏好', async () => {
  const { workspace, router } = await mount()
  workspace.updatePreferences({ showWorkspaceBar: false })
  await nextTick()
  expect(find('.workspace-bar')).toBeNull()
  await router.push('/?panel=organize')
  await vi.waitFor(() => expect(find('.remove-app')).toBeTruthy())
  find('[aria-label="完成整理"]')!.click()
  await nextTick()
  expect(find('.workspace-bar')).toBeNull()
})

it('个性化抽屉实时预览，取消不会写入，保存只修改当前工作区', async () => {
  const { workspace } = await mount()
  const original = workspace.activeWorkspace.id
  workspace.activeWorkspace.appearance.columns = 4
  workspace.recordRecent('builtin:15')
  const show = async () => {
    find('[aria-label="工作区菜单"]')!.click()
    await nextTick()
    button('工作区个性化').click()
    await vi.waitFor(() => expect(find('.customize')).toBeTruthy(), { timeout: 3000 })
  }
  await show()
  button('列表').click()
  find('[aria-label="最近使用"][role="switch"]')!.click()
  await nextTick()
  expect(find('.workspace-page')?.dataset.layout).toBe('list')
  expect(find('.workspace-page.custom-columns')).toBeNull()
  expect(find('.recent-apps a')?.textContent).toContain('开发工具箱')
  expect(workspace.activeWorkspace.appearance.layout).toBe('cards')
  button('取消').click()
  await nextTick()
  expect(find('.workspace-page')?.dataset.layout).toBe('cards')
  expect(find('.workspace-page.custom-columns')).toBeTruthy()
  await show()
  button('图标').click()
  find('[aria-label="学习"]')!.click()
  button('背景').click()
  await nextTick()
  find('[aria-label="跟随首页背景"]')!.click()
  await nextTick()
  button('青岚').click()
  await nextTick()
  expect(find('.workspace-page.has-wallpaper')).toBeTruthy()
  button('恢复默认').click()
  await nextTick()
  expect(find('.workspace-page.has-wallpaper')).toBeNull()
  expect(find('.workspace-page')?.dataset.layout).toBe('icons')
  find('[aria-label="跟随首页背景"]')!.click()
  await nextTick()
  button('青岚').click()
  button('外观与布局').click()
  await nextTick()
  button('恢复默认').click()
  await nextTick()
  expect(find('.workspace-page')?.dataset.layout).toBe('cards')
  expect(find('.workspace-page.has-wallpaper')).toBeTruthy()
  button('图标').click()
  find('[aria-label="学习"]')!.click()
  await nextTick()
  button('保存').click()
  await vi.waitFor(() => expect(find('.customize')).toBeNull())
  expect(workspace.activeWorkspace.appearance).toMatchObject({
    layout: 'icons',
    icon: 'book',
    background: { preset: 'mint' },
  })
  expect(find('.card-main .description')).toBeNull()
  workspace.createWorkspace('第二个工作区')
  await nextTick()
  expect(find('.workspace-page')?.dataset.layout).toBe('cards')
  expect(find('.workspace-paper')).toBeNull()
  workspace.setActiveWorkspace(original)
  await nextTick()
  expect(find('.workspace-page')?.dataset.layout).toBe('icons')
  expect(find('.workspace-paper')).toBeTruthy()
})

it('首页默认背景从全局设置进入，退出首页不保留未提交的预览', async () => {
  const { workspace, router } = await mount()
  find('[aria-label="全局设置"]')!.click()
  await vi.waitFor(() => expect(button('首页背景')).toBeTruthy())
  button('首页背景').click()
  await vi.waitFor(() => expect(button('晴空')).toBeTruthy())
  button('晴空').click()
  button('保存').click()
  await vi.waitFor(() => expect(find('.customize')).toBeNull())
  workspace.createWorkspace('生活')
  await nextTick()
  expect(find('.workspace-page.has-wallpaper')).toBeTruthy()
  await router.push('/?panel=background')
  await vi.waitFor(() => expect(button('默认')).toBeTruthy())
  button('默认').click()
  await nextTick()
  expect(find('.workspace-page.has-wallpaper')).toBeNull()
  await router.push('/market')
  await router.push('/')
  await nextTick()
  expect(find('.customize')).toBeNull()
  expect(workspace.config.background.preset).toBe('sky')
  expect(find('.workspace-page.has-wallpaper')).toBeTruthy()
})
