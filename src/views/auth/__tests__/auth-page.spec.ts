// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createApp, nextTick, type App } from 'vue'
import { createPinia } from 'pinia'
import { createMemoryHistory, createRouter, RouterView } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { authReturnPath } from '@/lib/internal-link'
import AuthPage from '../AuthPage.vue'

const mocks = vi.hoisted(() => ({ post: vi.fn(), sync: vi.fn() }))
vi.mock('@/lib/request', () => ({ api: { post: mocks.post } }))
vi.mock('@/stores/market', () => ({ useMarketStore: () => ({ syncWithServer: mocks.sync }) }))
vi.mock('@/composables/useToast', () => ({ useToast: () => ({ addToast: vi.fn() }) }))

let app: App
const user = {
  id: 1,
  username: 'tester',
  email: 'demo@example.org',
  role: 'user' as const,
  isActive: true,
}
const target = '/developer?appId=12&version=1.2.0'
async function mount(path: string, signedIn = false) {
  const pinia = createPinia()
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: { render: () => null } },
      { path: '/login', component: AuthPage, props: { mode: 'login' } },
      { path: '/register', component: AuthPage, props: { mode: 'register' } },
      { path: '/forgot-password', component: AuthPage, props: { mode: 'reset' } },
      { path: '/developer', component: { render: () => null } },
      { path: '/settings/account', component: { render: () => null } },
    ],
  })
  app = createApp(RouterView).use(pinia).use(router)
  const auth = useAuthStore(pinia)
  if (signedIn) {
    auth.user = user
    auth.token = 'session'
  }
  await router.push({ path, query: { redirect: target } })
  await router.isReady()
  app.mount(document.body.appendChild(document.createElement('div')))
  return { router, auth }
}

function input(name: string) {
  return document.querySelector<HTMLInputElement>('#' + name)!
}
function fill(name: string, value: string) {
  input(name).value = value
  input(name).dispatchEvent(new Event('input', { bubbles: true }))
}
function submit() {
  document
    .querySelector('form')!
    .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
}
beforeEach(() => {
  vi.resetAllMocks()
  localStorage.clear()
})
afterEach(() => {
  app.unmount()
  document.body.replaceChildren()
})

it('注册继承登录页的回跳目标并启动应用同步', async () => {
  const { router } = await mount('/login')
  document.querySelector<HTMLAnchorElement>('a[href^="/register"]')!.click()
  await vi.waitFor(() => expect(router.currentRoute.value.path).toBe('/register'))
  fill('username', ' tester ')
  fill('email', user.email)
  await nextTick()
  fill('code', '123456')
  fill('password', 'abc123')
  fill('confirmation', 'abc123')
  mocks.post.mockResolvedValue({ data: { token: 'new', user } })
  submit()
  await vi.waitFor(() => expect(router.currentRoute.value.fullPath).toBe(target))
  expect(mocks.sync).toHaveBeenCalledOnce()
  expect(mocks.post).toHaveBeenCalledWith(
    '/api/auth/register',
    expect.objectContaining({ username: 'tester' }),
    { auth: false },
  )
})

it('更换地址清空验证码，切回原邮箱保留倒计时', async () => {
  await mount('/register')
  fill('email', user.email)
  await nextTick()
  const send = document.querySelector<HTMLButtonElement>('.send')!
  mocks.post.mockResolvedValue({ data: { cooldown: 30 } })
  send.click()
  await vi.waitFor(() => expect(send.textContent).toContain('秒后重发'))
  fill('code', '123456')
  fill('email', 'another@example.org')
  await nextTick()
  expect(input('code').value).toBe('')
  expect(send.disabled).toBe(false)
  fill('email', user.email)
  await nextTick()
  expect(send.disabled).toBe(true)
})

it('账号重置密码后清理旧会话，并回到已预填邮箱的登录表单', async () => {
  const { auth, router } = await mount('/forgot-password', true)
  expect(input('email').readOnly).toBe(true)
  fill('password', 'abc123')
  fill('confirmation', 'abc123')
  fill('code', '12abcd')
  submit()
  expect(mocks.post).not.toHaveBeenCalled()
  fill('code', '123456')
  mocks.post.mockResolvedValue({ success: true })
  submit()
  await vi.waitFor(() => expect(router.currentRoute.value.path).toBe('/login'))
  expect(auth.isAuthenticated).toBe(false)
  expect(router.currentRoute.value.query.redirect).toBe(target)
  expect(input('username').value).toBe(user.email)
  expect(input('password').value).toBe('')
})

it('忽略站外地址、重复参数及认证页面循环回跳', async () => {
  await mount('/login')
  for (const path of [
    '//outside.test',
    '/login?redirect=/login',
    '/forgot-password',
    '/register',
    ['/developer', '/market'],
  ]) {
    expect(authReturnPath(path)).toBeUndefined()
  }
})
