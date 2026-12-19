// @vitest-environment happy-dom
import { createApp, nextTick, type App } from 'vue'
import { createMemoryHistory, createRouter, RouterView } from 'vue-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import Docs from '@/views/Docs.vue'
import DocumentTree from '@/views/admin/docs/DocumentTree.vue'
import DocumentEditor from '@/views/admin/DocumentEditor.vue'
import type { DocCatalog } from '../api'

const { get, put } = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn() }))
vi.mock('@/stores', () => ({ useAuthStore: () => ({ isAdmin: true, isSuperAdmin: true }) }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ isSuperAdmin: true }) }))
vi.mock('@/lib/request', () => ({ api: { get, put } }))
vi.mock('@/composables/useToast', () => ({ useToast: () => ({ addToast: vi.fn() }) }))
vi.mock('@/composables/useConfirm', () => ({ useConfirm: () => ({ confirm: vi.fn() }) }))
vi.mock('@/components/common/MarkdownEditor.vue', () => ({
  default: { render: () => null, methods: { flush() {} } },
}))
vi.mock('@/components/business/DonatePanel.vue', () => ({ default: {} }))
vi.mock('@/components/business/DonorsWall.vue', () => ({ default: {} }))

const catalog: DocCatalog = {
  folders: [
    { id: 'root', parentId: null, title: '知识文档' },
    { id: 'group', parentId: 'root', title: '专题' },
  ],
  documents: [
    { id: 'private', folderId: 'group', title: '笔记', version: 0, superAdminOnly: true },
    { id: 'shared', folderId: 'group', title: '笔记', version: 0, superAdminOnly: false },
  ],
}

let app: App
const root = document.createElement('main')
afterEach(() => {
  app.unmount()
  root.replaceChildren()
})

describe('文档可见范围', () => {
  it('阅读页按文档权限显示标记，同名文档切换后不残留，正文自带标题时不重复', async () => {
    get.mockImplementation(async (path: string) => {
      if (path === '/api/docs/kb') return { data: catalog }
      return { data: { markdown: path.endsWith('/private') ? '# 笔记\n\n个人' : '共享' } }
    })
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/docs', component: Docs },
        { path: '/admin/docs/:collection/:id/edit', name: 'admin-doc-edit', component: {} },
      ],
    })
    await router.push('/docs?tab=kb&doc=private')
    app = createApp(Docs).use(router)
    app.mount(root)
    await vi.waitFor(() => expect(root.querySelector('article')?.textContent).toContain('个人'))
    expect(root.querySelectorAll('article h1')).toHaveLength(1)
    expect(root.querySelector('article .doc-access-badge')?.textContent).toContain('仅超管')
    expect(root.querySelectorAll('.doc-nav-item .doc-access-badge')).toHaveLength(1)
    expect(root.querySelector('.doc-nav-item.active .doc-access-badge')).not.toBeNull()
    const input = root.querySelector<HTMLInputElement>('input[type=search]')!
    input.value = '笔记'
    input.dispatchEvent(new Event('input'))
    await nextTick()
    expect(root.querySelectorAll('.matches button')).toHaveLength(2)
    expect(root.querySelectorAll('.matches .doc-access-badge')).toHaveLength(1)
    input.value = ''
    input.dispatchEvent(new Event('input'))
    await router.push('/docs?tab=kb&doc=shared')
    await vi.waitFor(() => expect(root.querySelector('article')?.textContent).toContain('共享'))
    expect(root.querySelector('article .doc-access-badge')).toBeNull()
    expect(root.querySelector('.doc-nav-item.active .doc-access-badge')).toBeNull()
  })

  it('后台搜索只标记受限的条目，保留原始标题', () => {
    app = createApp(DocumentTree, { catalog, collection: 'kb', search: '笔记' })
    app.mount(root)
    const labels = root.querySelectorAll('.document-label')
    expect(labels).toHaveLength(2)
    expect(labels[0]?.getAttribute('title')).toBe('笔记')
    expect(labels[0]?.textContent).toContain('仅超管')
    expect(labels[1]?.textContent).toBe('笔记')
  })

  it('后台改名不写入权限，保存后目录和编辑器仍使用服务端标记', async () => {
    const doc = { ...catalog.documents[0]!, markdown: '正文' }
    get.mockResolvedValue({ data: doc })
    put.mockResolvedValue({ data: { ...doc, title: '新标题', version: 1 } })
    const saved = vi.fn()
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        {
          path: '/admin/docs/kb/:id/edit',
          component: DocumentEditor,
          props: {
            collection: 'kb',
            catalog,
            deleting: false,
            preferences: { hideTitle: false, defaultMode: 'source' },
            onSaved: saved,
          },
        },
        { path: '/docs', component: {} },
      ],
    })
    await router.push('/admin/docs/kb/private/edit')
    app = createApp(RouterView).use(router)
    app.mount(root)
    const badge = () => root.querySelector('.writing-header .doc-access-badge')
    await vi.waitFor(() => expect(badge()?.textContent).toContain('仅超管'))
    const input = root.querySelector<HTMLInputElement>('.writing-title')!
    expect(input.value).toBe(doc.title)
    input.value = '新标题'
    input.dispatchEvent(new Event('input'))
    await nextTick()
    root.querySelector<HTMLButtonElement>('.writing-actions .primary')!.click()
    await vi.waitFor(() => expect(saved).toHaveBeenCalledOnce())
    expect(put).toHaveBeenCalledWith('/api/docs/admin/kb/private', {
      folderId: 'group',
      title: '新标题',
      markdown: '正文',
      version: 0,
    })
    expect(saved.mock.calls[0]?.[0]).toMatchObject({ title: '新标题', superAdminOnly: true })
    expect(badge()?.textContent).toContain('仅超管')
  })
})
