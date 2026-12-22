import { computed, inject, nextTick, provide, ref, shallowRef, watch, type InjectionKey } from 'vue'
import { onBeforeRouteUpdate, useRoute, useRouter, type LocationQueryRaw } from 'vue-router'
import {
  PermissionCancelledError,
  useMarketStore,
  type InstalledApp,
  type MarketAppItem,
} from '@/stores/market'
import { useWorkspaceStore } from '@/stores/workspace'
import { useToast } from '@/composables/useToast'

export type MarketEntry = Pick<MarketAppItem, 'id' | 'name' | 'icon'>
type Dialog = 'workspaces' | 'manage' | 'uninstall' | 'clear'
const paths = {
  discover: '/market',
  installed: '/market/installed',
  updates: '/market/updates',
  developer: '/developer',
}
const key: InjectionKey<ReturnType<typeof createMarket>> = Symbol('market')

export function provideMarket() {
  const market = createMarket()
  provide(key, market)
  return market
}
export function useMarket() {
  const market = inject(key)
  if (!market) throw new Error('缺少应用市场布局')
  return market
}

function createMarket() {
  const store = useMarketStore()
  const workspace = useWorkspaceStore()
  const router = useRouter()
  const route = useRoute()
  const { addToast } = useToast()
  const isDetail = computed(() => route.name === 'market-detail')
  const source = computed(() => {
    const from = route.query.from
    if (isDetail.value && (from === 'installed' || from === 'updates' || from === 'developer'))
      return from
    if (route.path === paths.installed) return 'installed'
    if (route.path === paths.updates) return 'updates'
    return 'discover'
  })
  const keyword = computed(() => (typeof route.query.q === 'string' ? route.query.q : ''))
  const search = ref(keyword.value)
  const pending = ref(false)
  const lastLists = ref<Record<string, string>>({})
  const tabs = computed(() => [
    { id: 'discover', title: '发现应用', to: lastLists.value.discover || paths.discover },
    {
      id: 'installed',
      title: '已安装',
      to: lastLists.value.installed || paths.installed,
      count: store.installedApps.length,
    },
    { id: 'updates', title: '更新', to: paths.updates, count: store.availableUpdates.length },
  ])
  let timer: ReturnType<typeof setTimeout> | undefined
  function cancelSearch() {
    clearTimeout(timer)
    pending.value = false
  }
  function applyFilters(changes: LocationQueryRaw = {}) {
    clearTimeout(timer)
    const q = search.value.trim()
    search.value = q
    return router
      .replace({
        path: route.path,
        query: { ...route.query, page: undefined, q: q || undefined, ...changes },
      })
      .finally(() => {
        if (search.value === q) pending.value = false
      })
  }
  function typeSearch(value: string) {
    search.value = value
    clearTimeout(timer)
    if (!value.trim()) return void applyFilters()
    pending.value = true
    timer = setTimeout(() => void applyFilters(), 300)
  }
  watch(
    () => route.fullPath,
    (_, __, onCleanup) => {
      search.value = keyword.value
      if (!isDetail.value) lastLists.value[source.value] = route.fullPath
      onCleanup(cancelSearch)
    },
    { immediate: true },
  )

  function detailLink(id: number) {
    return {
      name: 'market-detail',
      params: { id },
      query: { ...route.query, from: source.value, action: undefined, app: undefined },
    }
  }
  function goBack() {
    const filters = { ...route.query }
    delete filters.from
    const target = { path: paths[source.value], query: source.value === 'developer' ? {} : filters }
    if (window.history.state?.back === router.resolve(target).fullPath) router.back()
    else void router.replace(target)
  }

  // 滚动容器是 App 的 main。列表数据异步就绪后再恢复位置，避免空骨架把偏移截断。
  const positions = new Map<string, number>()
  const root = ref<HTMLElement>()
  function scrollRoot() {
    return root.value?.closest<HTMLElement>('.app-main')
  }
  function restoreScroll() {
    const path = route.fullPath
    void nextTick(() => {
      const main = scrollRoot()
      if (main && route.fullPath === path) main.scrollTop = positions.get(path) || 0
    })
  }
  onBeforeRouteUpdate((to, from) => {
    if (from.path !== to.path) {
      if (from.name !== 'market-detail') positions.set(from.fullPath, scrollRoot()?.scrollTop || 0)
      dialog.value = null
    } else if (to.fullPath !== from.fullPath) positions.delete(to.fullPath)
  })
  watch(() => route.fullPath, restoreScroll, { immediate: true, flush: 'post' })

  const dialog = shallowRef<{ kind: Dialog; app: InstalledApp } | null>(null)
  const errors = ref<Record<number, string>>({})
  function openDialog(kind: Dialog, id: number) {
    const app = store.installedApps.find((item) => item.id === id)
    if (app) dialog.value = { kind, app }
  }

  async function install(app: MarketEntry, versionId?: number) {
    if (store.isUpdating(app.id)) return
    const installed = store.isInstalled(app.id)
    const targetId = workspace.activeWorkspace.id
    const owner = workspace.ownerId
    delete errors.value[app.id]
    try {
      if (versionId) await store.installVersion(app.id, versionId)
      else if (installed) await store.updateApp(app.id)
      else await store.installApp(app.id)
      if (owner !== workspace.ownerId || !store.isInstalled(app.id)) return
      if (!installed) {
        const target =
          workspace.config.workspaces.find((w) => w.id === targetId) ?? workspace.activeWorkspace
        workspace.setWorkspaceApp(target.id, `market:${app.id}`, true)
        addToast('success', `已安装「${app.name}」，已添加到${target.name}`)
      } else addToast('success', versionId ? '版本已切换' : '应用已更新')
    } catch (e) {
      if (e instanceof PermissionCancelledError) return
      errors.value[app.id] = e instanceof Error ? e.message : '操作失败，请重试'
      addToast('error', errors.value[app.id])
    }
  }
  return {
    root,
    source,
    tabs,
    isDetail,
    keyword,
    search,
    pending,
    applyFilters,
    typeSearch,
    detailLink,
    goBack,
    restoreScroll,
    dialog,
    openDialog,
    install,
    errors,
  }
}
