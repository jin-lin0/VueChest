import { createRouter, createWebHistory } from 'vue-router'
import { createRouterGuard } from './guards'

const questionEditorMeta = { adminLayout: 'editor', adminParent: 'admin-questions' } as const

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/',
      name: 'home',
      component: () => import('../views/WorkspaceHome.vue'),
      meta: { title: '首页' },
    },
    {
      path: '/docs',
      name: 'docs',
      component: () => import('../views/Docs.vue'),
      meta: { title: '帮助文档' },
    },
    {
      path: '/api-manager',
      name: 'api-manager',
      component: () => import('../apps/api-manager/App.vue'),
      meta: { title: 'API 管理' },
    },
    {
      path: '/ai-chat',
      name: 'ai-chat',
      component: () => import('../apps/ai-chat/App.vue'),
      meta: { title: 'AI 聊天', requiresAuth: true },
    },
    {
      path: '/stock',
      name: 'stock',
      component: () => import('../apps/stock/App.vue'),
      meta: { title: '股票研究' },
    },
    {
      path: '/bilibili-subtitle',
      name: 'bilibili-subtitle',
      component: () => import('../apps/bilibili-subtitle/App.vue'),
      meta: { title: 'B站字幕' },
    },
    {
      path: '/music',
      name: 'music',
      component: () => import('../apps/music/App.vue'),
      meta: { title: '音乐' },
    },
    {
      path: '/games',
      name: 'game-center',
      component: () => import('../apps/game-center/App.vue'),
      meta: { title: '游戏中心' },
    },
    {
      path: '/ozaki',
      name: 'ozaki',
      component: () => import('../apps/ozaki/App.vue'),
      props: route => ({ startSurf: route.query.practice === 'surf', resume: route.query.resume === '1' }),
      meta: { title: '尾崎八项' },
    },
    {
      path: '/racing',
      name: 'racing',
      component: () => import('../apps/racing/App.vue'),
      meta: { title: '赛车游戏' },
    },
    {
      path: '/interview',
      name: 'interview',
      component: () => import('../apps/interview/App.vue'),
      meta: { title: '面试题库' },
    },
    {
      path: '/stock/knowledge',
      name: 'knowledge',
      component: () => import('../apps/stock/knowledge/App.vue'),
      meta: { title: 'A股短线交易 · 知识中心' },
    },
    {
      path: '/market',
      component: () => import('../views/market/MarketLayout.vue'),
      children: [
        {
          path: '',
          name: 'market',
          component: () => import('../views/market/AppMarket.vue'),
          meta: { title: '应用市场' },
        },
        {
          path: 'installed',
          name: 'market-installed-management',
          component: () => import('../views/market/InstalledApps.vue'),
          meta: { title: '已安装应用' },
        },
        {
          path: 'updates',
          name: 'market-updates',
          component: () => import('../views/market/AppUpdates.vue'),
          meta: { title: '应用更新' },
        },
        {
          path: ':id(\\d+)',
          name: 'market-detail',
          component: () => import('../views/market/AppMarketDetail.vue'),
          meta: { title: '应用详情' },
        },
      ],
    },
    {
      path: '/workspace/templates',
      name: 'workspace-templates',
      component: () => import('../views/WorkspaceTemplates.vue'),
      meta: { title: '工作区模板' },
    },
    {
      path: '/settings/account',
      name: 'account-settings',
      component: () => import('../views/AccountSettings.vue'),
      meta: { title: '设备与云端', requiresAuth: true },
    },
    {
      path: '/developer',
      name: 'developer-center',
      component: () => import('../views/DeveloperCenter.vue'),
      meta: { title: '开发者中心', requiresAuth: true },
    },
    {
      path: '/notifications',
      name: 'notifications',
      component: () => import('../views/Notifications.vue'),
      meta: { title: '通知中心', requiresAuth: true },
    },
    {
      path: '/market/upload',
      name: 'market-upload',
      component: () => import('../views/market/AppUpload.vue'),
      meta: { title: '发布应用', requiresAuth: true },
    },
    {
      // 已安装/可运行的市场应用沙箱页：静态路由，确保直接访问/刷新/深度链接始终可解析。
      // 组件固定为沙箱容器，bundle 仅在 iframe（sandbox）内执行，路径由 appId 推导，
      // 杜绝 bundle 注册 /admin、/login 等核心路由实施劫持。
      path: '/market-installed/:id(\\d+)',
      name: 'market-installed',
      component: () => import('@/components/MarketAppSandbox.vue'),
      props: (route) => ({ appId: Number(route.params.id) }),
      meta: { title: '应用' },
    },
    {
      path: '/snake',
      name: 'snake',
      component: () => import('../apps/snake/App.vue'),
      meta: { title: '贪吃蛇' },
    },
    {
      path: '/dev-toolbox',
      name: 'dev-toolbox',
      component: () => import('../apps/dev-toolbox/App.vue'),
      meta: { title: '开发工具箱' },
    },
    {
      path: '/rhythm',
      name: 'rhythm',
      component: () => import('../apps/rhythm/App.vue'),
      meta: { title: '音游实验室' },
    },
    {
      path: '/neon-survivor',
      name: 'neon-survivor',
      component: () => import('../apps/neon-survivor/App.vue'),
      meta: { title: '星渊幸存者' },
    },
    {
      path: '/snake/local',
      name: 'snake-local',
      component: () => import('../apps/snake/views/LocalBattle.vue'),
      meta: { title: '贪吃蛇 · 本地对战' },
    },
    {
      path: '/snake/ai',
      name: 'snake-ai',
      component: () => import('../apps/snake/views/AiBattle.vue'),
      meta: { title: '贪吃蛇 · 人机对战' },
    },
    {
      path: '/login',
      name: 'login',
      component: () => import('../views/auth/AuthPage.vue'),
      props: { mode: 'login' },
      meta: { title: '登录' },
    },
    {
      path: '/register',
      name: 'register',
      component: () => import('../views/auth/AuthPage.vue'),
      props: { mode: 'register' },
      meta: { title: '注册' },
    },
    {
      path: '/forgot-password',
      name: 'forgot-password',
      component: () => import('../views/auth/AuthPage.vue'),
      props: { mode: 'reset' },
      meta: { title: '找回密码' },
    },
    {
      path: '/admin',
      component: () => import('../layouts/AdminLayout.vue'),
      meta: { requiresAuth: true, requiresAdmin: true },
      children: [
        {
          path: '',
          name: 'admin-dashboard',
          component: () => import('../views/admin/AdminDashboard.vue'),
          meta: { title: '仪表盘' },
        },
        {
          path: 'questions',
          name: 'admin-questions',
          component: () => import('../views/admin/QuestionManagement.vue'),
          meta: { title: '题目管理' },
        },
        {
          path: 'questions/create',
          name: 'admin-question-create',
          component: () => import('../views/admin/QuestionEditor.vue'),
          meta: { ...questionEditorMeta, title: '新建题目' },
        },
        {
          path: 'questions/:id/edit',
          name: 'admin-question-edit',
          component: () => import('../views/admin/QuestionEditor.vue'),
          meta: { ...questionEditorMeta, title: '编辑题目' },
        },
        {
          path: 'docs',
          name: 'admin-docs',
          component: () => import('../views/admin/DocumentManagement.vue'),
          meta: { title: '文档管理', adminLayout: 'workspace' },
          children: [
            {
              path: 'new',
              name: 'admin-doc-create',
              component: () => import('../views/admin/DocumentEditor.vue'),
            },
            {
              path: ':id/edit',
              name: 'admin-doc-edit',
              component: () => import('../views/admin/DocumentEditor.vue'),
            },
          ],
        },
        {
          path: 'apps',
          name: 'admin-apps',
          component: () => import('../views/admin/AppManagement.vue'),
          meta: { title: '应用管理' },
        },
        {
          path: 'users',
          name: 'admin-users',
          component: () => import('../views/admin/UserManagement.vue'),
          meta: { title: '用户管理', requiresSuperAdmin: true },
        },
        {
          path: 'daily',
          name: 'admin-daily',
          component: () => import('../views/admin/DailyTasks.vue'),
          meta: { title: '每日任务', requiresSuperAdmin: true },
        },
      ],
    },
    {
      path: '/:pathMatch(.*)*',
      name: 'not-found',
      component: () => import('../views/NotFound.vue'),
      meta: { title: '页面不存在' },
    },
  ],
})

createRouterGuard(router)

export default router
