// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, nextTick, type App } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import AppManagement from '../AppManagement.vue'

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  confirm: vi.fn(),
  toast: vi.fn(),
  verify: vi.fn(),
  download: vi.fn(),
}))
vi.mock('@/lib/request', () => ({ api: mocks }))
vi.mock('@/composables/useConfirm', () => ({ useConfirm: () => ({ confirm: mocks.confirm }) }))
vi.mock('@/composables/useToast', () => ({ useToast: () => ({ addToast: mocks.toast }) }))
vi.mock('@/lib/bundle-integrity', async (original) => ({
  ...(await original<typeof import('@/lib/bundle-integrity')>()),
  fetchVerifiedBundle: mocks.verify,
}))
vi.mock('@/utils/common', async (original) => ({
  ...(await original<typeof import('@/utils/common')>()),
  downloadFile: mocks.download,
}))

const createdAt = '2026-01-02T12:00:00Z'
const app = {
  id: 8,
  name: '便签',
  icon: '📝',
  version: '1.0.0',
  status: 'approved',
  author: '作者',
  category: '工具',
  description: '描述',
  readme: '说明',
  screenshots: ['https://example.com/1.png'],
  downloads: 4,
  isListed: true,
  isOfficial: false,
  createdAt,
  permissions: ['notify', 'cloud'],
  allowNetwork: ['old.test'],
}
const version = {
  id: 12,
  appId: app.id,
  app,
  version: '1.1.0',
  reviewStatus: 'pending',
  status: 'active',
  submissionCount: 3,
  size: 1024,
  permissions: ['clipboard', 'cloud'],
  allowNetwork: ['new.test'],
  updatedAt: createdAt,
  reviews: [{ id: 3, action: 'rejected', message: '请检查权限', createdAt }],
}
const report = {
  id: 21,
  appId: 8,
  app,
  reason: 'privacy',
  details: '未经授权联网',
  status: 'open',
  createdAt,
}
const page = (item: unknown) => ({ data: { items: [item], total: 1, page: 1, totalPages: 1 } })
let instance: App
function response(path: string) {
  if (path === '/api/market/admin/counts') return { data: { catalog: 1, reviews: 1, reports: 1 } }
  if (path === '/api/market/admin/categories') return { data: ['工具'] }
  if (path.startsWith('/api/market/apps?')) return page(app)
  if (path === '/api/market/apps/8') return { data: app }
  if (path.startsWith('/api/market/admin/versions')) return { data: [version] }
  if (path === '/api/market/admin/apps/8/versions/12') return { data: version }
  if (path === '/api/market/admin/apps/8/download?versionId=12')
    return { data: { name: '便签', version: '1.1.0', fileUrl: 'bundle.js', sha256: 'digest' } }
  if (path.startsWith('/api/market/admin/reports?')) return page(report)
  throw new Error('未预期的请求 ' + path)
}
async function flush() {
  for (let i = 0; i < 10; i++) await nextTick()
}
async function mount(view = 'catalog') {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/admin/apps', name: 'admin-apps', component: AppManagement },
      { path: '/market/:id', component: { render: () => null } },
    ],
  })
  await router.push({ name: 'admin-apps', query: { view } })
  instance = createApp(AppManagement).use(router)
  instance.mount(document.body.appendChild(document.createElement('div')))
  await flush()
  return router
}
function button(label: string) {
  const el = Array.from(document.querySelectorAll('button')).find(
    (item) => (item.getAttribute('aria-label') ?? item.textContent?.trim()) === label,
  )
  if (!el) throw new Error('找不到按钮 ' + label)
  return el
}
async function click(label: string) {
  button(label).click()
  await flush()
}
async function type(selector: string, value: string) {
  const el = document.querySelector<HTMLInputElement | HTMLTextAreaElement>(selector)!
  el.value = value
  el.dispatchEvent(new Event('input', { bubbles: true }))
  await flush()
}
async function submit() {
  document
    .querySelector('[role="dialog"] form')!
    .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
  await flush()
}
beforeEach(() => {
  vi.clearAllMocks()
  mocks.get.mockImplementation(async (path: string) => response(path))
  mocks.confirm.mockResolvedValue(true)
  mocks.verify.mockResolvedValue({ code: 'code' })
})
afterEach(() => {
  instance?.unmount()
  document.body.replaceChildren()
})
describe('应用管理', () => {
  it('修改基本信息并移除截图，只提交资料字段', async () => {
    await mount()
    await click('编辑应用 便签')
    await type('[role="dialog"] input[maxlength="100"]', '  新便签 ')
    await click('说明与截图')
    await click('移除截图 1')
    await submit()
    expect(mocks.put).toHaveBeenCalledWith('/api/market/apps/8', {
      name: '新便签',
      icon: app.icon,
      category: app.category,
      description: app.description,
      isOfficial: false,
      readme: app.readme,
      screenshots: [],
    })
  })
  it('保留来源筛选，发布链接指定目标 ID，下架前需确认', async () => {
    const router = await mount()
    await click('第三方')
    await router.push('/admin/apps?view=reviews&appId=8')
    await flush()
    expect(mocks.get).toHaveBeenCalledWith('/api/market/admin/versions?appId=8', expect.anything())
    await router.push('/admin/apps')
    await flush()
    expect(button('第三方').getAttribute('aria-pressed')).toBe('true')
    expect(
      mocks.get.mock.calls.findLast(([path]) => path.startsWith('/api/market/apps?'))?.[0],
    ).toContain('official=false')
    await click('更多操作 便签')
    expect(document.querySelector('a[href*="upload"][href*="appId=8"]')).toBeTruthy()
    mocks.confirm.mockResolvedValueOnce(false)
    await click('下架应用')
    expect(mocks.put).not.toHaveBeenCalled()
    await click('更多操作 便签')
    await click('下架应用')
    expect(mocks.put).toHaveBeenCalledWith('/api/market/admin/apps/8/listing', { isListed: false })
  })
  it('展示新增与移除的权限、域名和历史意见，通过时携带所审版本的提交次数', async () => {
    await mount('reviews')
    await click('去审核')
    const text = document.querySelector('[role="dialog"]')?.textContent
    for (const value of [
      '新增 剪贴板',
      '移除 显示通知',
      '新增 new.test',
      '移除 old.test',
      '请检查权限',
    ])
      expect(text).toContain(value)
    await click('拒绝')
    expect(button('确认拒绝').disabled).toBe(true)
    await click('取消')
    await click('通过审核')
    expect(mocks.post).toHaveBeenCalledWith('/api/market/apps/8/versions/12/approve', {
      submissionCount: 3,
    })
  })
  it('用后台接口下载并校验待审包，重新提交冲突时保留拒绝意见', async () => {
    await mount('reviews')
    await click('去审核')
    await click('下载 JS')
    expect(mocks.verify).toHaveBeenCalledWith('bundle.js', 'digest')
    expect(mocks.download).toHaveBeenCalledWith('便签-v1.1.0.js', 'code', 'application/javascript')
    await click('拒绝')
    await type('textarea', '  无法启动  ')
    mocks.post.mockRejectedValueOnce(new Error('该版本已重新提交'))
    await click('确认拒绝')
    expect(mocks.post).toHaveBeenCalledWith('/api/market/apps/8/versions/12/reject', {
      submissionCount: 3,
      category: 'functionality',
      message: '无法启动',
    })
    expect(document.querySelector('[role="alert"]')?.textContent).toContain('已重新提交')
    expect(document.querySelector('textarea')?.value.trim()).toBe('无法启动')
  })
  it('处理举报需要填写说明，不连带下架应用', async () => {
    await mount('reports')
    await click('标记已处理')
    expect(button('确认处理').disabled).toBe(true)
    await type('textarea', '问题已解决')
    await submit()
    expect(mocks.put).toHaveBeenCalledTimes(1)
    expect(mocks.put).toHaveBeenCalledWith('/api/market/admin/reports/21', {
      status: 'resolved',
      resolutionNote: '问题已解决',
    })
    await click('已驳回')
    expect(mocks.get).toHaveBeenCalledWith(
      expect.stringContaining('reports?status=dismissed'),
      expect.anything(),
    )
  })
})
