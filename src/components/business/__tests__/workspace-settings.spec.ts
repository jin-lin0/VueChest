// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest'
import { createApp, h, nextTick, type App } from 'vue'
import { createPinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import { useWorkspaceStore } from '@/stores/workspace'
import { useConfirm } from '@/composables/useConfirm'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import WorkspaceHome from '@/views/WorkspaceHome.vue'

const cache = vi.hoisted(() => new Map<string, unknown>())
vi.mock('@/lib/storage', () => ({
  getStorage: (key: string, fallback?: unknown) => cache.get(key) ?? fallback,
  setStorage: (key: string, value: unknown) => cache.set(key, value),
}))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ isAuthenticated: false }) }))
vi.mock('@/stores/market', () => ({
  useMarketStore: () => ({ installedApps: [], refreshInstalledMeta: vi.fn() }),
}))
vi.mock('@/stores/cloudSync', () => ({
  useCloudSyncStore: () => ({ selection: [], selectedSet: new Set() }),
}))
vi.mock('../LoginDropdown.vue', () => ({ default: { render: () => null } }))
vi.mock('../NotificationCenter.vue', () => ({ default: { render: () => null } }))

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
      { path: '/market/installed', component: { render: () => null } },
    ],
  })
  await router.push('/')
  document.body.append(root)
  app = createApp({ render: () => [h(WorkspaceHome), h(ConfirmDialog)] })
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
  find('.workspace-tools button')!.click()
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
