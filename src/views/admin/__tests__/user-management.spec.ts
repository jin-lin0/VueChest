// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createApp, nextTick, type App } from 'vue'
import UserManagement from '../UserManagement.vue'

const api = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn(), post: vi.fn() }))
const confirm = vi.hoisted(() => vi.fn())
vi.mock('@/lib/request', () => ({ api }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ user: { id: 1 } }) }))
vi.mock('@/composables/useConfirm', () => ({ useConfirm: () => ({ confirm }) }))

const owner = {
  id: 1,
  username: 'owner',
  role: 'super_admin',
  isActive: true,
  installedApps: [1, 2],
  createdAt: '2026-01-01',
}
const member = { ...owner, id: 2, username: 'member', role: 'user', isActive: false }
const page = { data: { items: [owner, member], total: 2, page: 1, totalPages: 1 } }

let app: App
let root: HTMLElement

async function flush() {
  for (let i = 0; i < 4; i++) await nextTick()
}

function button(label: string, scope: ParentNode = document) {
  const el = Array.from(scope.querySelectorAll('button')).find(
    (item) => (item.getAttribute('aria-label') ?? item.textContent?.trim()) === label,
  )
  if (!el) throw new Error(`找不到按钮「${label}」`)
  return el
}

function fill(selector: string, value: string) {
  const input = document.querySelector<HTMLInputElement>(selector)!
  input.value = value
  input.dispatchEvent(new Event('input', { bubbles: true }))
}

function dialog() {
  return document.querySelector<HTMLElement>('[role="dialog"]')!
}

async function submit() {
  dialog()
    .querySelector('form')!
    .dispatchEvent(new Event('submit', { cancelable: true }))
  await flush()
}

beforeEach(async () => {
  vi.resetAllMocks()
  api.get.mockResolvedValue(page)
  root = document.createElement('div')
  document.body.append(root)
  app = createApp(UserManagement)
  app.mount(root)
  await flush()
})

afterEach(() => {
  app.unmount()
  document.body.replaceChildren()
})

it('搜索、角色和状态可以组合筛选，清除搜索保留其他条件，空结果可重置', async () => {
  root.querySelector<HTMLElement>('[aria-label="按角色筛选"]')!.click()
  await flush()
  const option = Array.from(document.querySelectorAll<HTMLElement>('[role="option"]')).find(
    (el) => el.textContent?.trim() === '普通用户',
  )
  option!.click()
  await flush()
  fill('[aria-label="搜索用户"]', ' member ')
  button('已停用').click()
  await flush()
  expect(api.get.mock.lastCall?.[0]).toBe(
    '/api/users?page=1&limit=20&keyword=member&role=user&active=false',
  )
  api.get.mockResolvedValueOnce({ data: { ...page.data, items: [], total: 0 } })
  button('清除搜索').click()
  await flush()
  expect(api.get.mock.lastCall?.[0]).toBe('/api/users?page=1&limit=20&role=user&active=false')
  expect(document.activeElement).toBe(root.querySelector('[aria-label="搜索用户"]'))
  expect(root.textContent).toContain('没有符合条件的用户')
  button('清除筛选', root.querySelector('.empty-state')!).click()
  await flush()
  expect(api.get.mock.lastCall?.[0]).toBe('/api/users?page=1&limit=20')
  expect(button('全部').getAttribute('aria-pressed')).toBe('true')
})

it('当前账号没有停用入口，保存资料时不提交状态或密码', async () => {
  expect(root.querySelector('[aria-label="停用用户 owner"]')).toBeNull()
  button('编辑用户 owner').click()
  await flush()
  expect(dialog().querySelector('[role="switch"]')).toBeNull()
  expect(dialog().querySelector('[autocomplete="new-password"]')).toBeNull()
  fill('input[type="email"]', 'owner@example.com')
  await submit()
  expect(api.put).toHaveBeenCalledWith('/api/users/1', {
    username: 'owner',
    email: 'owner@example.com',
    role: 'super_admin',
  })
})

it('编辑他人可调整角色和状态，取消改密会丢弃输入并还原密码遮挡', async () => {
  button('编辑用户 member').click()
  await flush()
  button('管理员', dialog()).click()
  button('启用账号').click()
  button('修改密码').click()
  await flush()
  fill('input[type="password"]', 'discard-this')
  button('显示密码').click()
  await flush()
  expect(dialog().querySelector<HTMLInputElement>('[autocomplete="new-password"]')?.type).toBe(
    'text',
  )
  button('取消修改').click()
  await flush()
  button('修改密码').click()
  await flush()
  expect(dialog().querySelector<HTMLInputElement>('input[type="password"]')?.value).toBe('')
  await submit()
  expect(api.put).toHaveBeenCalledWith('/api/users/2', {
    username: 'member',
    email: null,
    role: 'admin',
    isActive: true,
  })
})

it('主动改密时校验长度，纠正后只提交一次', async () => {
  button('编辑用户 member').click()
  await flush()
  button('修改密码').click()
  await flush()
  fill('input[type="password"]', 'short')
  await submit()
  expect(api.put).not.toHaveBeenCalled()
  expect(dialog().querySelector('[role="alert"]')?.textContent).toContain('至少需要 6 个字符')
  expect(document.activeElement).toBe(dialog().querySelector('[aria-invalid="true"]'))
  fill('input[type="password"]', 'new-value')
  await Promise.all([submit(), submit()])
  expect(api.put).toHaveBeenCalledTimes(1)
  expect(api.put).toHaveBeenCalledWith(
    '/api/users/2',
    expect.objectContaining({ password: 'new-value' }),
  )
})

it('新建用户默认普通用户，用户名和密码分别校验', async () => {
  button('新建用户').click()
  await flush()
  fill('[autofocus]', 'ab')
  await submit()
  expect(dialog().querySelector('[role="alert"]')?.textContent).toContain('用户名')
  fill('[autofocus]', '  editor  ')
  await submit()
  expect(dialog().querySelector('[role="alert"]')?.textContent).toContain('密码')
  expect(api.post).not.toHaveBeenCalled()
  fill('input[type="password"]', 'fixture-only')
  await submit()
  expect(api.post).toHaveBeenCalledWith('/api/users', {
    username: 'editor',
    email: null,
    role: 'user',
    password: 'fixture-only',
  })
})

it('恢复账号需要确认，确认后只更新状态', async () => {
  confirm.mockResolvedValueOnce(false).mockResolvedValueOnce(true)
  button('恢复用户 member').click()
  await flush()
  expect(api.put).not.toHaveBeenCalled()
  button('恢复用户 member').click()
  await flush()
  expect(api.put).toHaveBeenCalledWith('/api/users/2', { isActive: true })
  expect(api.get).toHaveBeenCalledTimes(2)
})
