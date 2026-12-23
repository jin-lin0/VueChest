// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createApp, nextTick, type App } from 'vue'
import { createPinia } from 'pinia'
import { createRouter, createMemoryHistory } from 'vue-router'
import AppUpload from '../AppUpload.vue'

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  meta: vi.fn(),
  auth: { isAdmin: true },
}))
vi.mock('@/lib/request', () => ({ api: mocks }))
vi.mock('@/lib/storage', () => ({
  getStorage: (_key: string, fallback: unknown) => fallback,
  setStorage: vi.fn(),
  applyStoragePatch: vi.fn(),
}))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => mocks.auth }))
vi.mock('@/lib/app-loader', () => ({ extractMetaFromBundle: mocks.meta }))

const target = {
  id: 9,
  name: '新名称',
  version: '1.0.0',
  allowNetwork: ['api.test'],
  status: 'approved',
}
const meta = { name: '原名称', icon: '🎨', version: '2.0.0', permissions: ['cloud'] }
let instance: App
beforeEach(() => {
  vi.clearAllMocks()
  mocks.auth.isAdmin = true
  mocks.get.mockResolvedValue({ data: target })
  mocks.meta.mockReturnValue(meta)
  mocks.post.mockImplementation(async (path: string) => {
    if (path === '/api/uploads/presign')
      return { data: { uploadUrl: 'upload', key: 'apps/7/app.js' } }
    if (path === '/api/uploads/complete') return { data: {} }
    if (path === '/api/market/apps')
      return {
        data: { id: 9, status: mocks.auth.isAdmin ? 'approved' : 'pending', isListed: false },
      }
    throw new Error(path)
  })
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true }))
})
afterEach(() => {
  instance?.unmount()
  document.body.replaceChildren()
  vi.unstubAllGlobals()
})
async function mount(path?: string) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/market/upload', component: AppUpload },
      { path: '/:pathMatch(.*)*', component: { render: () => null } },
    ],
  })
  await router.push(
    path ?? '/market/upload?appId=9&from=' + (mocks.auth.isAdmin ? 'admin' : 'developer'),
  )
  instance = createApp(AppUpload).use(createPinia()).use(router)
  instance.mount(document.body.appendChild(document.createElement('div')))
  await nextTick()
  await nextTick()
  return router
}
async function drop(name: string) {
  const file = new File(['中文'], name, { type: 'application/javascript' })
  const event = new Event('drop', { bubbles: true, cancelable: true })
  Object.defineProperty(event, 'dataTransfer', { value: { files: [file] } })
  document.querySelector('.file-zone')!.dispatchEvent(event)
  await nextTick()
  await vi.waitFor(() => {
    const zone = document.querySelector('.file-zone')!
    expect(zone.querySelector('.file-name, [role="alert"]')).toBeTruthy()
  })
}
const submit = () => document.querySelector<HTMLButtonElement>('.submit-btn')!
it('发布新版本绑定原应用 ID 和联网域名，按实际字节显示文件，保留下架提示', async () => {
  await mount()
  await drop('notes.js')
  expect(document.body.textContent).toContain('notes.js')
  expect(document.body.textContent).toContain('6 B')
  submit().click()
  await vi.waitFor(() =>
    expect(document.querySelector('h2')?.textContent).toBe('已发布，应用仍处于下架状态'),
  )
  expect(mocks.post).toHaveBeenLastCalledWith('/api/market/apps', {
    appId: 9,
    version: '2.0.0',
    fileSize: 6,
    fileKey: 'apps/7/app.js',
    releaseNotes: '',
    permissions: ['cloud'],
    allowNetwork: ['api.test'],
    sha256: expect.stringMatching(/^[a-f0-9]{64}$/),
  })
})
it('更换无效或旧版文件后禁止提交原包', async () => {
  await mount()
  await drop('good.js')
  expect(submit().disabled).toBe(false)
  await drop('bad.zip')
  expect(submit().disabled).toBe(true)
  mocks.meta.mockReturnValueOnce({ ...meta, version: '1.0.0' })
  await drop('old.js')
  expect(submit().disabled).toBe(true)
  expect(document.querySelector('[role="alert"]')?.textContent).toContain('高于')
  expect(mocks.post).not.toHaveBeenCalled()
})
it('普通开发者版本提交后仅提示待审核', async () => {
  mocks.auth.isAdmin = false
  await mount()
  await drop('notes.js')
  submit().click()
  await vi.waitFor(() => expect(document.querySelector('h2')?.textContent).toBe('已提交审核'))
})

it('提交前拦截服务端不支持的版本号及带路径的联网域名', async () => {
  await mount()
  mocks.meta.mockReturnValueOnce({ ...meta, version: '2.0.1-beta!' })
  await drop('wrong-version.js')
  expect(submit().disabled).toBe(true)
  expect(document.querySelector('[role="alert"]')?.textContent).toContain('版本号')
  await drop('notes.js')
  const input = document.querySelector<HTMLTextAreaElement>('[aria-label="联网域名白名单"]')!
  input.value = 'https://api.test/path'
  input.dispatchEvent(new Event('input'))
  await nextTick()
  expect(submit().disabled).toBe(true)
  expect(mocks.post).not.toHaveBeenCalled()
  input.value = 'API.TEST，api.test *.example.org'
  input.dispatchEvent(new Event('input'))
  await nextTick()
  submit().click()
  await vi.waitFor(() =>
    expect(mocks.post).toHaveBeenLastCalledWith(
      '/api/market/apps',
      expect.objectContaining({ allowNetwork: ['api.test', '*.example.org'] }),
    ),
  )
})

it('从首页发布的待审应用可直接进入自己的提交记录', async () => {
  mocks.auth.isAdmin = false
  const router = await mount('/market/upload?returnTo=/')
  await drop('notes.js')
  submit().click()
  await vi.waitFor(() =>
    expect(document.querySelector('.success')?.textContent).toContain('查看提交记录'),
  )
  document.querySelector<HTMLButtonElement>('.success .primary')!.click()
  await vi.waitFor(() =>
    expect(router.currentRoute.value.fullPath).toBe('/developer?appId=9&version=2.0.0'),
  )
})
