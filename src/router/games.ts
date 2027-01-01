import type { Router } from 'vue-router'
import { APP_MODULES } from '@/config'
import { gameForPath } from '@/apps/game-center/routes'

// Install before the first navigation so direct visits and in-app launches
// use the same hook, without loading the profile on unrelated routes.
export function registerGames(router: Router) {
  const route = '/ashen-moon'
  APP_MODULES.push({
    id: 20,
    name: '烬月',
    icon: '⚔️',
    route,
    summary: '3D 近战对决',
    description: '月下刀剑对决，弹反、闪避与连招迎战本地 AI 剑魔',
    defaultHidden: true,
  })

  router.addRoute({
    path: route,
    name: 'ashen-moon',
    component: () => import('../apps/ashen-moon/Route.vue'),
    meta: { title: '烬月' },
  })
  router.afterEach((to, from, failure) => {
    if (failure || to.path === from.path) return
    const game = gameForPath(to.path)
    if (game) {
      void import('@/apps/game-center/profile').then(({ recordGameLaunch }) => recordGameLaunch(game))
    }
  })
}
