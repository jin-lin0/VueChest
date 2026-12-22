// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest'
import { createApp, h, nextTick, Teleport, type App } from 'vue'
import { createMemoryHistory, createRouter, RouterView } from 'vue-router'
import AdminLayout from '../AdminLayout.vue'
import { useAdminLayout } from '../useAdminLayout'

vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ user: null, isSuperAdmin: false }) }))

let app: App
afterEach(() => {
  app?.unmount()
  document.body.replaceChildren()
})

async function mount(path: string) {
  const editor = { render: () => h('div', '题目编辑器') }
  const shared = { render: () => h('div', '共享页面') }
  const toolbarPage = {
    setup() {
      const { toolsTarget, actionsTarget, openNavigation } = useAdminLayout()
      return () =>
        h('section', [
          h(Teleport, { to: toolsTarget, defer: true }, [h('button', '工具')]),
          h(Teleport, { to: actionsTarget, defer: true }, [h('button', '保存')]),
          h('button', { onClick: openNavigation }, '打开导航'),
        ])
    },
  }
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      {
        path: '/admin',
        component: AdminLayout,
        children: [
          {
            path: 'toolbar',
            name: 'toolbar',
            component: toolbarPage,
            meta: { adminParent: 'admin-questions', adminLayout: 'editor' },
          },
          { path: 'first', name: 'first', component: shared },
          { path: 'second', name: 'second', component: shared },
          { path: 'apps', name: 'admin-apps', component: { render: () => h('h1', '应用管理') } },
          {
            path: 'questions',
            name: 'admin-questions',
            meta: { title: '题目管理' },
            component: { render: () => h('h1', '题目管理') },
          },
          { path: 'questions/create', name: 'admin-question-create', component: editor },
          { path: 'questions/:id/edit', name: 'admin-question-edit', component: editor },
          {
            path: 'docs',
            name: 'admin-docs',
            meta: { adminLayout: 'workspace' },
            component: { render: () => h('section', '文档管理') },
            children: [{ path: ':id/edit', name: 'admin-doc-edit', component: editor }],
          },
        ],
      },
    ],
  })
  await router.push(path)
  app = createApp(RouterView).use(router)
  app.mount(document.body.appendChild(document.createElement('div')))
  return async (to: string) => {
    await router.push(to)
    await nextTick()
  }
}

it('侧栏切换后第一帧就显示对应工作区，旧标题不会留在新布局中', async () => {
  const navigate = await mount('/admin/questions')
  const oldTitle = document.querySelector('.page-content h1')!
  expect(oldTitle.textContent).toBe('题目管理')
  await navigate('/admin/docs')
  expect(oldTitle.isConnected).toBe(false)
  expect(document.querySelector('[data-admin-layout="workspace"] .page-content')?.textContent).toBe(
    '文档管理',
  )
  await navigate('/admin/questions')
  expect(document.querySelector('[data-admin-layout="workspace"]')).toBeNull()
  expect(document.querySelector('.page-content')?.textContent).toBe('题目管理')
})

it('切换页面组件时滚动容器回到顶部', async () => {
  const navigate = await mount('/admin/questions')
  document.querySelector('.page-content')!.scrollTop = 240
  await navigate('/admin/apps')
  expect(document.querySelector('.page-content')!.scrollTop).toBe(0)
})

it.each([
  ['/admin/first', '/admin/second'],
  ['/admin/docs', '/admin/docs/1/edit'],
  ['/admin/questions/create', '/admin/questions/2/edit'],
  ['/admin/apps', '/admin/apps?view=reviews'],
])('从 %s 切到 %s 时复用当前工作区', async (from, to) => {
  const navigate = await mount(from)
  const page = document.querySelector('.page-content')!
  const content = page.firstElementChild
  page.scrollTop = 120
  await navigate(to)
  const current = document.querySelector('.page-content')!
  expect(current.firstElementChild).toBe(content)
  expect(current.scrollTop).toBe(120)
})

it('任意后台页面可使用顶栏和移动导航，离开后清理按钮', async () => {
  const navigate = await mount('/admin/toolbar')
  const header = document.querySelector('.top-header')!
  expect(header.querySelector('.page-tools')?.textContent).toBe('工具')
  expect(header.querySelector('.page-actions')?.textContent).toBe('保存')
  const parent = header.querySelector('.breadcrumb a')!
  expect(parent.getAttribute('href')).toBe('/admin/questions')
  expect(parent.textContent).toBe('题目管理')
  document.querySelector<HTMLButtonElement>('.page-content button')!.click()
  await nextTick()
  expect(header.querySelector('.mobile-menu-btn')?.getAttribute('aria-expanded')).toBe('true')
  await navigate('/admin/apps')
  expect(header.querySelector('.page-tools')?.textContent).toBe('')
  expect(header.querySelector('.page-actions')?.textContent).toBe('')
  expect(header.querySelector('.breadcrumb a')).toBeNull()
})
