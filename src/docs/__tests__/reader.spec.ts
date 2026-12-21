// @vitest-environment happy-dom

import { BroadcastChannel } from 'node:worker_threads'
import { createApp, nextTick, type App } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Docs from '@/views/Docs.vue'
import { listenForDocChanges, notifyDocsChanged } from '../changes'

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
  ;(window as unknown as import('happy-dom').Window).happyDOM.setViewport({
    width: 1440,
    height: 900,
  })
  version = 1
  auth.isAdmin = true
  get.mockReset().mockImplementation(async (path: string) => {
    if (path === '/api/docs')
      return {
        data: {
          collections: auth.isAdmin
            ? [
                { id: 'help', name: '帮助中心' },
                { id: 'kb', name: '知识库' },
              ]
            : [{ id: 'help', name: '帮助中心' }],
        },
      }
    if (path === '/api/docs/location/agent') return { data: { collection: 'kb' } }
    if (path === '/api/docs/location/intro') return { data: { collection: 'help' } }
    if (path.startsWith('/api/docs/location/'))
      throw Object.assign(new Error('不可读'), { status: 404 })
    if (path === '/api/docs/kb' || path === '/api/docs/help') {
      return {
        data: {
          folders: [{ id: 'topics', title: '专题', parentId: null }],
          documents:
            path === '/api/docs/help'
              ? [{ ...entries[0], id: 'intro', version }]
              : entries.map((doc) => ({ ...doc, version })),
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
      { path: '/', component: {} },
      { path: '/docs', component: Docs },
      { path: '/admin/docs/:id/edit', name: 'admin-doc-edit', component: {} },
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
  it('阅读路径、相邻文档和小节使用当前入口，退出专注阅读还原独立折叠状态', async () => {
    const load = get.getMockImplementation()!
    get.mockImplementation(async (path: string) =>
      path.endsWith('/guide')
        ? { data: { markdown: '# 测试文档\n\n## 查看 `foo` 和 **bar**' } }
        : load(path),
    )
    await mount('/docs?tab=kb')
    await vi.waitFor(() =>
      expect(root.querySelector('.docs-toc-link')?.textContent).toBe('查看 foo 和 bar'),
    )
    expect(root.querySelector('.docs-path')?.textContent).toContain('专题')
    expect(root.querySelector('.docs-pagination .next')?.getAttribute('href')).toBe(
      '/docs?doc=agent',
    )
    root.querySelector<HTMLButtonElement>('[aria-label="收起目录"]')!.click()
    await nextTick()
    root.querySelector<HTMLButtonElement>('[aria-label="专注阅读"]')!.click()
    await nextTick()
    expect(root.querySelector<HTMLElement>('.docs-toc')?.hidden).toBe(true)
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await nextTick()
    expect(root.querySelector<HTMLElement>('.docs-sidebar')?.hidden).toBe(true)
    expect(root.querySelector<HTMLElement>('.docs-toc')?.hidden).toBe(false)
    expect(get).toHaveBeenCalledTimes(3)
  })

  it('普通读者按文档 ID 直达可读入口，并保留小节锚点', async () => {
    auth.isAdmin = false
    const load = get.getMockImplementation()!
    get.mockImplementation(async (path: string) => {
      if (path === '/api/docs/location/agent') return { data: { collection: 'help' } }
      if (path === '/api/docs/help') return load('/api/docs/kb')
      return load(path)
    })
    const router = await mount('/docs?doc=agent#part')
    await vi.waitFor(() => expect(root.textContent).toContain('正文版本 1'))
    expect(router.currentRoute.value.fullPath).toBe('/docs?doc=agent#part')
    expect(get.mock.calls.map(([path]) => path)).toEqual([
      '/api/docs',
      '/api/docs/location/agent',
      '/api/docs/help',
      '/api/docs/help/agent',
    ])
  })

  it('跨入口移动时阅读地址、编辑地址和书签锚点保持不变', async () => {
    const router = await mount('/docs?doc=agent#part')
    expect(get.mock.calls.map(([path]) => path)).toEqual([
      '/api/docs',
      '/api/docs/location/agent',
      '/api/docs/kb',
      '/api/docs/kb/agent',
    ])
    const load = get.getMockImplementation()!
    get.mockImplementation(async (path: string) => {
      if (path === '/api/docs/kb') return { data: { folders: [], documents: [] } }
      if (path === '/api/docs/location/agent') return { data: { collection: 'help' } }
      if (path === '/api/docs/help') return load('/api/docs/kb')
      return load(path)
    })
    notifyDocsChanged('kb')
    notifyDocsChanged('help')
    await vi.waitFor(() =>
      expect(root.querySelector('.docs-tab.active')?.textContent).toContain('帮助中心'),
    )
    await vi.waitFor(() =>
      expect(get).toHaveBeenCalledWith('/api/docs/help/agent', expect.anything()),
    )
    await vi.waitFor(() => expect(edit()?.getAttribute('href')).toBe('/admin/docs/agent/edit'))
    expect(router.currentRoute.value.fullPath).toBe('/docs?doc=agent#part')
    expect(root.textContent).toContain('正文版本 1')
  })

  it('正文保留单篇链接、锚点和独立的入口导航', async () => {
    const load = get.getMockImplementation()!
    get.mockImplementation(async (path: string) => {
      if (path === '/api/docs/help/intro')
        return {
          data: {
            markdown: '[文章](/docs?doc=agent#part) [入口](/docs?tab=kb)',
          },
        }
      return load(path)
    })
    await mount('/docs?doc=intro')
    expect(
      Array.from(root.querySelectorAll('article a'), (link) => link.getAttribute('href')),
    ).toEqual(['/docs?doc=agent#part', '/docs?tab=kb'])
  })

  it('未授权或无效的 ID 不回退到首篇文档，迟到的位置查询不能切换页面', async () => {
    const router = await mount('/docs')
    const load = get.getMockImplementation()!
    let release!: () => void
    const slow = new Promise<void>((resolve) => {
      release = resolve
    })
    get.mockImplementation(async (path: string) => {
      if (path === '/api/docs/location/agent') await slow
      return load(path)
    })
    await router.push('/docs?doc=agent')
    await vi.waitFor(() =>
      expect(get).toHaveBeenCalledWith('/api/docs/location/agent', expect.anything()),
    )
    await router.push('/docs?doc=missing')
    release()
    await vi.waitFor(() => expect(root.textContent).toContain('文档不存在'))
    await router.push('/docs?doc=intro&doc=agent')
    await nextTick()
    expect(root.querySelector('article')).toBeNull()
    expect(get.mock.calls.map(([path]) => path)).not.toContain('/api/docs/kb')
  })

  it('其他设备移动后旧目录中的正文读取失败，按 ID 恢复且不改地址', async () => {
    const router = await mount('/docs?tab=kb')
    const load = get.getMockImplementation()!
    get.mockImplementation(async (path: string) => {
      if (path === '/api/docs/kb/agent') throw Object.assign(new Error('已移动'), { status: 404 })
      if (path === '/api/docs/location/agent') return { data: { collection: 'help' } }
      if (path === '/api/docs/help') return load('/api/docs/kb')
      return load(path)
    })
    await router.push('/docs?doc=agent')
    await vi.waitFor(() =>
      expect(get).toHaveBeenCalledWith('/api/docs/help/agent', expect.anything()),
    )
    await vi.waitFor(() => expect(edit()?.getAttribute('href')).toBe('/admin/docs/agent/edit'))
    expect(router.currentRoute.value.fullPath).toBe('/docs?doc=agent')
    expect(get.mock.calls.filter(([path]) => path === '/api/docs/location/agent')).toHaveLength(1)
  })

  it('排序保存时管理页已关闭，阅读页仍能接收更新通知', async () => {
    await mount('/docs')
    const editor = listenForDocChanges(vi.fn())
    editor.close()
    get.mockClear()
    editor.notifyEntries()
    await vi.waitFor(() => expect(get.mock.calls[0]?.[0]).toBe('/api/docs'))
  })

  it('管理员从默认文章和搜索结果能直达各自的编辑器，搜索不下载其他正文', async () => {
    const router = await mount('/docs?tab=kb')
    expect(edit()?.getAttribute('href')).toBe('/admin/docs/guide/edit')
    expect(edit()?.target).toBe('_blank')
    expect(edit()?.rel).toContain('noopener')
    const input = root.querySelector<HTMLInputElement>('input[type=search]')!
    input.value = '专题 aGENt'
    input.dispatchEvent(new Event('input'))
    await nextTick()
    expect(get).toHaveBeenCalledTimes(3)
    root.querySelector<HTMLButtonElement>('nav.matches button')!.click()
    await vi.waitFor(() => expect(edit()?.getAttribute('href')).toBe('/admin/docs/agent/edit'))
    expect(input.value).toBe('')
    expect(router.currentRoute.value.fullPath).toBe('/docs?doc=agent')
    expect(root.querySelector('.docs-toc-link')?.getAttribute('href')).toBe('/docs?doc=agent#mdh-0')
    expect(get.mock.calls.map(([path]) => path)).not.toContain('/api/docs/location/agent')
    await router.push('/docs?doc=intro')
    await vi.waitFor(() => expect(edit()?.getAttribute('href')).toBe('/admin/docs/intro/edit'))
    await router.push('/docs?doc=missing')
    expect(edit()).toBeNull()
  })

  it('普通读者没有编辑入口，也不会请求知识库', async () => {
    auth.isAdmin = false
    await mount('/docs')
    expect(edit()).toBeNull()
    expect(get.mock.calls.map(([path]) => path)).toEqual([
      '/api/docs',
      '/api/docs/help',
      '/api/docs/help/intro',
    ])
  })

  it('普通用户可以只开放知识库，收紧入口后清除目录与正文，禁止直链读取', async () => {
    auth.isAdmin = false
    get.mockResolvedValueOnce({ data: { collections: [{ id: 'kb', name: '知识库' }] } })
    const router = await mount('/docs')
    expect(root.querySelector('.docs-tab')?.textContent).toContain('知识库')
    expect(root.textContent).toContain('正文版本 1')
    expect(edit()).toBeNull()
    get.mockResolvedValueOnce({ data: { collections: [] } })
    notifyDocsChanged('entries')
    await vi.waitFor(() => expect(root.textContent).toContain('入口不存在或无权访问'))
    expect(root.querySelector('.docs-tab')).toBeNull()
    expect(root.textContent).not.toContain('正文版本 1')
    expect(root.textContent).not.toContain('Agent 开发')
    await router.push('/docs?doc=agent')
    expect(get.mock.calls.map(([url]) => url)).toEqual([
      '/api/docs',
      '/api/docs/kb',
      '/api/docs/kb/guide',
      '/api/docs',
    ])
  })

  it('自定义入口按服务端名称展示，编辑链接仅含文档 ID', async () => {
    const id = 's-123456789abcde'
    const load = get.getMockImplementation()!
    get.mockImplementation(async (path: string) => {
      if (path === '/api/docs')
        return {
          data: {
            collections: [
              { id: 'help', name: '帮助中心' },
              { id: 'kb', name: '知识库' },
              { id, name: '团队手册' },
            ],
          },
        }
      if (path === '/api/docs/location/guide') return { data: { collection: id } }
      if (path === '/api/docs/' + id) return load('/api/docs/kb')
      return load(path)
    })
    await mount('/docs?doc=guide')
    await vi.waitFor(() =>
      expect(root.querySelector('[aria-label="文档入口"]')?.textContent).toContain('团队手册'),
    )
    expect(edit()?.getAttribute('href')).toBe('/admin/docs/guide/edit')
    version++
    notifyDocsChanged(id)
    await vi.waitFor(() => expect(root.textContent).toContain('正文版本 2'))
    expect(get.mock.calls[get.mock.calls.length - 1]?.[0]).toBe('/api/docs/' + id + '/guide')
  })

  it('慢速切换只显示正文占位，加载后恢复文章与本页目录', async () => {
    const router = await mount('/docs?tab=kb')
    const load = get.getMockImplementation()!
    let finish!: () => void
    const pending = new Promise<void>((resolve) => {
      finish = resolve
    })
    get.mockImplementation(async (path: string) => {
      if (path === '/api/docs/kb/agent') await pending
      return load(path)
    })
    await router.push('/docs?doc=agent')
    await vi.waitFor(() =>
      expect(root.querySelector('[role="status"][aria-label="正在加载文档"]')).toBeTruthy(),
    )
    expect(root.querySelector('.docs-skeleton .skeleton')).toBeTruthy()
    expect(root.querySelector('article, .docs-toc-link, .docs-pagination')).toBeNull()
    finish()
    await vi.waitFor(() => expect(root.querySelector('.docs-toc-link')).toBeTruthy())
    expect(root.querySelector('.docs-skeleton')).toBeNull()
  })

  it('加载失败可重试，成功后恢复编辑入口', async () => {
    const load = get.getMockImplementation()!
    get
      .mockImplementationOnce(load)
      .mockImplementationOnce(load)
      .mockRejectedValueOnce(new Error('连接失败'))
    await mount('/docs?tab=kb')
    expect(edit()).toBeNull()
    root.querySelector<HTMLButtonElement>('[role="alert"] button')!.click()
    await vi.waitFor(() => expect(edit()?.getAttribute('href')).toBe('/admin/docs/guide/edit'))
  })

  it('跨页更新只在当前版本变化时重读正文', async () => {
    await mount('/docs?doc=agent')
    get.mockClear()
    notifyDocsChanged('help')
    notifyDocsChanged('kb')
    await vi.waitFor(() => expect(get).toHaveBeenCalledTimes(1))
    expect(get.mock.calls[0][0]).toBe('/api/docs/kb')
    version++
    notifyDocsChanged('kb')
    await vi.waitFor(() => expect(root.textContent).toContain('正文版本 2'))
    expect(get.mock.calls.slice(1).map(([path]) => path)).toEqual([
      '/api/docs/kb',
      '/api/docs/kb/agent',
    ])
  })
})
