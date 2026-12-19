// @vitest-environment happy-dom

import { BroadcastChannel } from 'node:worker_threads'
import { createApp, nextTick, type App } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Docs from '@/views/Docs.vue'
import { notifyDocsChanged } from '../changes'

const { auth, get } = vi.hoisted(() => ({ auth: { isAdmin: false }, get: vi.fn() }))
vi.mock('@/stores', () => ({ useAuthStore: () => auth }))
vi.mock('@/lib/request', () => ({ api: { get } }))
vi.mock('@/components/business/DonatePanel.vue', () => ({ default: {} }))
vi.mock('@/components/business/DonorsWall.vue', () => ({ default: {} }))

const entries = [
  { id: 'guide', title: '知识文档总览', folderId: 'topics', version: 1 },
  { id: 'agent', title: 'Agent 开发', folderId: 'topics', version: 1 },
]
let app: App
let root: HTMLElement
let version: number

beforeEach(() => {
  vi.stubGlobal('BroadcastChannel', BroadcastChannel)
  version = 1
  auth.isAdmin = true
  get.mockReset().mockImplementation(async (path: string) => {
    if (path === '/api/docs/kb' || path === '/api/docs/help') {
      return {
        data: {
          folders: [{ id: 'topics', title: '专题', parentId: null }],
          documents: entries.map((doc) => ({ ...doc, version })),
        },
      }
    }
    return { data: { markdown: '# 标题\n\n## 检索与重排\n\n正文版本 ' + version } }
  })
  root = document.createElement('main')
  root.className = 'app-main'
  document.body.append(root)
})

afterEach(() => {
  app.unmount()
  root.remove()
  vi.unstubAllGlobals()
})

async function mount(path: string) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/docs', component: Docs },
      { path: '/admin/docs/:collection/:id/edit', name: 'admin-doc-edit', component: {} },
    ],
  })
  await router.push(path)
  app = createApp(Docs)
  app.use(router)
  app.mount(root)
  await vi.waitFor(() => expect(root.querySelector('article, [role="alert"]')).toBeTruthy())
  return router
}

const edit = () => root.querySelector<HTMLAnchorElement>('.docs-edit')

describe('文档阅读页', () => {
  it('管理员从默认文章和搜索结果能直达各自的编辑器，搜索不下载其他正文', async () => {
    const router = await mount('/docs?tab=kb')
    expect(edit()?.getAttribute('href')).toBe('/admin/docs/kb/guide/edit')
    expect(edit()?.target).toBe('_blank')
    expect(edit()?.rel).toContain('noopener')
    const input = root.querySelector<HTMLInputElement>('input[type=search]')!
    input.value = '专题 aGENt'
    input.dispatchEvent(new Event('input'))
    await nextTick()
    expect(get).toHaveBeenCalledTimes(2)
    root.querySelector<HTMLButtonElement>('nav.matches button')!.click()
    await vi.waitFor(() => expect(edit()?.getAttribute('href')).toBe('/admin/docs/kb/agent/edit'))
    expect(input.value).toBe('')
    expect(root.querySelector('.docs-toc-link')?.getAttribute('href')).toBe(
      '/docs?tab=kb&doc=agent#mdh-0',
    )
    await router.push('/docs?doc=guide')
    await vi.waitFor(() => expect(edit()?.getAttribute('href')).toBe('/admin/docs/help/guide/edit'))
    await router.push('/docs?doc=missing')
    expect(edit()).toBeNull()
  })

  it('普通读者没有编辑入口，也不会请求知识库', async () => {
    auth.isAdmin = false
    await mount('/docs')
    expect(edit()).toBeNull()
    expect(get.mock.calls.map(([path]) => path)).toEqual(['/api/docs/help', '/api/docs/help/guide'])
  })

  it('加载失败可重试，成功后恢复编辑入口', async () => {
    const load = get.getMockImplementation()!
    get.mockImplementationOnce(load).mockRejectedValueOnce(new Error('连接失败'))
    await mount('/docs?tab=kb')
    expect(edit()).toBeNull()
    root.querySelector<HTMLButtonElement>('[role="alert"] button')!.click()
    await vi.waitFor(() => expect(edit()?.getAttribute('href')).toBe('/admin/docs/kb/guide/edit'))
  })

  it('跨页更新只在当前版本变化时重读正文', async () => {
    await mount('/docs?tab=kb&doc=agent')
    notifyDocsChanged('help')
    notifyDocsChanged('kb')
    await vi.waitFor(() => expect(get).toHaveBeenCalledTimes(3))
    expect(get.mock.calls[2][0]).toBe('/api/docs/kb')
    version++
    notifyDocsChanged('kb')
    await vi.waitFor(() => expect(root.textContent).toContain('正文版本 2'))
    expect(get.mock.calls.slice(3).map(([path]) => path)).toEqual([
      '/api/docs/kb',
      '/api/docs/kb/agent',
    ])
  })
})
