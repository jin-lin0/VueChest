import { useRouter, type RouteLocationRaw } from 'vue-router'

export function useGameBack(fallback: RouteLocationRaw = { name: 'game-center' }) {
  const router = useRouter()

  return function goBack() {
    // 直接打开游戏页时，浏览器历史可能还有外站，只有 Vue Router 记录的上一页才应回退。
    if (typeof router.options.history.state.back === 'string') {
      router.back()
    } else {
      void router.replace(fallback)
    }
  }
}
