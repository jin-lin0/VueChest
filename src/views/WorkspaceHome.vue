<script setup lang="ts">
import {
  computed,
  defineAsyncComponent,
  useId,
  nextTick,
  onActivated,
  onDeactivated,
  onMounted,
  shallowRef,
  ref,
  watch,
} from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import {
  ArrowUpToLine,
  ArrowUpRight,
  SwatchBook,
  History,
  BookOpen,
  CircleMinus,
  Database,
  Globe,
  LayoutGrid,
  Pencil,
  SlidersHorizontal,
  Store,
  Trash2,
  X,
  Check,
  Ellipsis,
  GripVertical,
  Plus,
  Search,
  Settings,
  Zap,
} from '@lucide/vue'
import { marks, accentStyle, hasBackground } from './workspace/appearance'
import WorkspacePaper from './workspace/WorkspacePaper.vue'
import CardSurface from './workspace/CardSurface.vue'
import './workspace/wallpaper.css'
import { resolveAppearance, type AppearancePreview } from '@/lib/workspace-appearance'
import { APP_MODULES } from '@/config'
import EmptyState from '@/components/common/EmptyState.vue'
import AppIcon from '@/components/business/AppIcon.vue'
import { filterApps, type WorkspaceApp } from '@/lib/app-search'
import { useAuthStore } from '@/stores/auth'
import { useCloudSyncStore } from '@/stores/cloudSync'
import { useMarketStore } from '@/stores/market'
import {
  MAX_WORKSPACES,
  MAX_WORKSPACE_NAME_LENGTH,
  type WorkspaceDefinition,
  useWorkspaceStore,
} from '@/stores/workspace'
import LoginDropdown from '@/components/business/LoginDropdown.vue'
import Modal from '@/components/common/Modal.vue'
import draggable from 'vuedraggable'
import { useConfirm } from '@/composables/useConfirm'
import { openCommandPalette, useCommandPaletteQuery } from '@/lib/command-palette'
import { resolveCloudSyncStatus } from '@/lib/cloud-sync-status'
import { moveWithin } from '@/lib/reorder'
import { useToolShortcuts } from '@/composables/useToolShortcuts'

defineOptions({ name: 'WorkspaceHomeView' })

const WorkspaceAppManager = defineAsyncComponent(
  () => import('./workspace/WorkspaceAppManager.vue'),
)
const NotificationCenter = defineAsyncComponent(
  () => import('@/components/business/NotificationCenter.vue'),
)
const WorkspaceSettings = defineAsyncComponent(
  () => import('@/components/business/WorkspaceSettings.vue'),
)
const DataManagerDialog = defineAsyncComponent(
  () => import('@/components/business/DataManagerDialog.vue'),
)
const workspaceFormId = useId()
const router = useRouter()
const route = useRoute()
const authStore = useAuthStore()
const DocEntryButton = defineAsyncComponent(() => import('@/components/DocEntryButton.vue'))
const cloudSyncStore = useCloudSyncStore()
const marketStore = useMarketStore()
const workspaceStore = useWorkspaceStore()
const { confirm } = useConfirm()

const showDataManager = ref(false)
function openDataManager() {
  showDataManager.value = true
}

workspaceStore.init()

const query = ref('')
const showAppManager = ref(false)
const organizing = ref(false)
const customize = ref<'space' | 'home'>()
const preview = shallowRef<AppearancePreview>()
const active = computed(() => workspaceStore.activeWorkspace)
const look = computed(
  () =>
    preview.value?.appearance ??
    resolveAppearance(active.value.appearance, workspaceStore.config.preferences),
)
function workspaceIcon(space: WorkspaceDefinition) {
  return marks[space.id === active.value.id ? look.value.icon : space.appearance.icon][1]
}
const compact = computed(() => look.value.cardDensity === 'compact')
const showDescriptions = computed(
  () => look.value.layout !== 'icons' && look.value.showAppDescriptions,
)
const wallpaper = computed(() => {
  if (preview.value) return preview.value
  const custom = look.value.background
  const background = custom ?? workspaceStore.config.background
  const photo =
    background.preset === 'photo'
      ? workspaceStore.getPhoto(custom ? active.value.id : undefined)
      : ''
  return { background, photo }
})
const hasWallpaper = computed(() =>
  hasBackground(wallpaper.value.background, wallpaper.value.photo),
)
const pageStyle = computed(() => ({
  ...accentStyle(look.value.color),
  '--space-columns': look.value.columns || undefined,
}))
function closeCustomization() {
  customize.value = undefined
  preview.value = undefined
}
function openCustomization(scope: 'space' | 'home') {
  dismissMenu()
  customize.value = scope
}
watch(active, () => {
  if (customize.value === 'space') closeCustomization()
})
watch(() => workspaceStore.ownerId, closeCustomization)
const hasQuery = computed(() => !!query.value.trim())
useCommandPaletteQuery(query)
const { shortcuts } = useToolShortcuts(query)
const searchField = ref<HTMLInputElement>()
const tabBar = ref<HTMLElement>()
const organizeButton = ref<HTMLButtonElement>()
const showWorkspaceEditor = ref(false)
const workspaceEditorMode = ref<'create' | 'edit'>('create')
const workspaceName = ref('')
const logoClickTimes: number[] = []

const allApps = computed<WorkspaceApp[]>(() => [
  ...APP_MODULES.filter((app) => !app.devOnly || import.meta.env.DEV).map((app) => ({
    ...app,
    appKey: `builtin:${app.id}`,
  })),
  ...marketStore.installedApps.map((app) => ({
    id: app.id,
    name: app.name,
    icon: app.icon,
    route: app.route,
    description: app.description,
    appKey: `market:${app.id}`,
  })),
])

const workspaceApps = computed(() => {
  const apps = new Map(allApps.value.map((app) => [app.appKey, app]))
  return workspaceStore.activeWorkspace.items
    .map(({ appKey }) => apps.get(appKey))
    .filter((app): app is WorkspaceApp => !!app)
})
const recentApps = computed(() => {
  if (!look.value.showRecent || organizing.value || hasQuery.value) return []
  const visible = new Map(workspaceApps.value.map((app) => [app.appKey, app]))
  return workspaceStore.config.recentApps
    .map(({ appKey }) => visible.get(appKey))
    .filter((app): app is WorkspaceApp => !!app)
    .slice(0, 5)
})
const displayApps = computed(() => filterApps(workspaceApps.value, query.value))

const cloudSyncStatus = computed(() =>
  resolveCloudSyncStatus({
    authenticated: authStore.isAuthenticated,
    selectedCount: cloudSyncStore.selection.length,
    selectiveSyncing: cloudSyncStore.isSyncing,
    remoteUpdatedAt: cloudSyncStore.remoteUpdatedAt,
    workspaceSelected: cloudSyncStore.selectedSet.has('workspace'),
    workspaceSyncState: workspaceStore.syncState,
    workspaceLastSyncedAt: workspaceStore.lastSyncedAt,
  }),
)
const syncLabel = computed(() => {
  if (cloudSyncStatus.value === 'local') return '本地保存'
  if (cloudSyncStatus.value === 'disabled') return '未启用云同步'
  if (cloudSyncStatus.value === 'pending') return `${cloudSyncStore.selection.length} 类待首次同步`
  if (cloudSyncStatus.value === 'syncing') return '正在同步所选数据'
  if (cloudSyncStatus.value === 'error') return '同步异常，查看设置'
  return `云同步 · ${cloudSyncStore.selection.length} 类`
})
const commandShortcut =
  typeof navigator !== 'undefined' && navigator.platform.includes('Mac') ? '⌘ K' : 'Ctrl K'

watch(
  () => allApps.value.map((app) => app.appKey),
  (keys) => workspaceStore.reconcileAvailableApps(keys),
  { immediate: true },
)

function clearSearch() {
  query.value = ''
  searchField.value?.focus()
}

function setOrganizing(active: boolean) {
  if (organizing.value === active) return
  organizing.value = active
  if (active) query.value = ''
  void nextTick(() => organizeButton.value?.focus({ preventScroll: true }))
}

function reorderApps(apps: WorkspaceApp[]) {
  if (hasQuery.value) return
  // 其他设备安装的应用可能暂时不可见，只替换本机可见的位置。
  const keys = new Set(workspaceApps.value.map((app) => app.appKey))
  if (apps.length !== keys.size || apps.some((app) => !keys.has(app.appKey))) return
  let i = 0
  workspaceStore.setActiveItems(
    workspaceStore.activeWorkspace.items.map((item) =>
      keys.has(item.appKey) ? { appKey: apps[i++].appKey } : item,
    ),
  )
}

function moveByKeyboard(event: KeyboardEvent, appKey: string, delta: number) {
  if (hasQuery.value) return
  const index = displayApps.value.findIndex((app) => app.appKey === appKey)
  const next = moveWithin(displayApps.value, index, delta)
  if (!next) return
  const handle = event.target as HTMLElement
  reorderApps(next)
  void nextTick(() => handle.focus())
}

const menuPanel = ref<HTMLElement>()
const menu = shallowRef<{ appKey?: string; trigger: HTMLElement; left: number; top: number }>()
function closeMenu() {
  menu.value = undefined
}

function dismissMenu() {
  menu.value?.trigger.focus({ preventScroll: true })
  closeMenu()
}

async function openMenu(event: MouseEvent, appKey?: string) {
  const trigger = event.currentTarget as HTMLElement
  if (menu.value?.trigger === trigger && event.type === 'click') {
    closeMenu()
    return
  }
  const rect = trigger.getBoundingClientRect()
  const pointer = event.type === 'contextmenu' && !!(event.clientX || event.clientY)
  const top = pointer ? event.clientY : rect.bottom + 6
  menu.value = { appKey, trigger, left: 0, top: 0 }
  await nextTick()
  const panel = menuPanel.value
  if (!panel || menu.value?.trigger !== trigger) return
  const { width, height } = panel.getBoundingClientRect()
  const x = pointer ? event.clientX : rect.right - width
  const y = top + height + 8 < window.innerHeight ? top : (pointer ? top : rect.top) - height - 6
  menu.value = {
    ...menu.value,
    left: Math.max(8, Math.min(x, window.innerWidth - width - 8)),
    top: Math.max(8, y),
  }
  panel.querySelector('button')?.focus({ preventScroll: true })
}

watch(
  () => !!menu.value,
  (visible, _, onCleanup) => {
    if (!visible) return
    const onOutside = (event: Event) => {
      const target = event.target as Node
      if (!menuPanel.value?.contains(target) && !menu.value?.trigger.contains(target)) closeMenu()
    }
    document.addEventListener('pointerdown', onOutside, true)
    document.addEventListener('focusin', onOutside)
    document.addEventListener('scroll', closeMenu, true)
    window.addEventListener('resize', closeMenu)
    onCleanup(() => {
      document.removeEventListener('pointerdown', onOutside, true)
      document.removeEventListener('focusin', onOutside)
      document.removeEventListener('scroll', closeMenu, true)
      window.removeEventListener('resize', closeMenu)
    })
  },
)

function openWorkspaceMenu(event: MouseEvent, id: string) {
  workspaceStore.setActiveWorkspace(id)
  void openMenu(event)
}

function moveAppToFront() {
  const index = displayApps.value.findIndex((app) => app.appKey === menu.value?.appKey)
  const next = moveWithin(displayApps.value, index, -index)
  if (next && index > 0) reorderApps(next)
  dismissMenu()
}

function removeApp(appKey: string) {
  workspaceStore.toggleApp(appKey, false)
  closeMenu()
}

function openAppManager() {
  dismissMenu()
  showAppManager.value = true
}

const openCreateWorkspace = () => {
  closeCustomization()
  workspaceEditorMode.value = 'create'
  workspaceName.value = ''
  showWorkspaceEditor.value = true
}

const openEditWorkspace = () => {
  dismissMenu()
  workspaceEditorMode.value = 'edit'
  workspaceName.value = workspaceStore.activeWorkspace?.name || ''
  showWorkspaceEditor.value = true
}

const saveWorkspace = () => {
  if (workspaceEditorMode.value === 'create') {
    workspaceStore.createWorkspace(workspaceName.value)
  } else if (workspaceStore.activeWorkspace) {
    workspaceStore.updateWorkspace(workspaceStore.activeWorkspace.id, workspaceName.value)
  }
  showWorkspaceEditor.value = false
}

const deleteCurrentWorkspace = async () => {
  dismissMenu()
  const current = workspaceStore.activeWorkspace
  if (!current || workspaceStore.config.workspaces.length <= 1) return
  const ok = await confirm(`确定删除工作区“${current.name}”吗？应用本身不会被卸载。`)
  if (!ok) return
  workspaceStore.deleteWorkspace(current.id)
  showWorkspaceEditor.value = false
}

const openSettingsPage = (path: string) => {
  closeCustomization()
  router.push(path)
}

const openSyncSettings = () => {
  closeCustomization()
  if (authStore.isAuthenticated) {
    router.push('/settings/account')
  } else {
    router.push({ path: '/login', query: { redirect: '/settings/account' } })
  }
}

const openRequestedPanel = (panel: unknown) => {
  let handled = true
  if (panel === 'settings' || panel === 'background') openCustomization('home')
  else if (panel === 'personalize') openCustomization('space')
  else if (panel === 'data') void openDataManager()
  else if (panel === 'organize') setOrganizing(true)
  else if (panel === 'create-workspace') openCreateWorkspace()
  else handled = false
  if (handled && route.query.panel) void router.replace('/')
}

watch(
  () => route.query.panel,
  (panel) => openRequestedPanel(panel),
)

const handleLogoClick = () => {
  const now = Date.now()
  logoClickTimes.push(now)
  while (logoClickTimes.length && now - logoClickTimes[0] > 3000) logoClickTimes.shift()
  if (logoClickTimes.length >= 7) {
    logoClickTimes.length = 0
    openDataManager()
  }
}

function revealActiveTab() {
  tabBar.value?.querySelector('.active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
}
watch(() => workspaceStore.config.activeWorkspaceId, revealActiveTab, { flush: 'post' })

onMounted(() => marketStore.refreshInstalledMeta())
onActivated(() => {
  openRequestedPanel(route.query.panel)
  revealActiveTab()
})

onDeactivated(() => {
  closeCustomization()
  showAppManager.value = false
  showWorkspaceEditor.value = false
  showDataManager.value = false
  organizing.value = false
  closeMenu()
})
</script>

<template>
  <div
    class="workspace-page workspace-scene"
    :style="pageStyle"
    :data-layout="look.layout"
    :class="{
      'compact-cards': compact,
      'custom-columns': look.layout !== 'list' && !!look.columns,
      'has-wallpaper': hasWallpaper,
      previewing: !!preview,
      'hide-app-descriptions': !showDescriptions,
      organizing,
    }"
    @keydown.esc="!$event.isComposing && setOrganizing(false)"
  >
    <WorkspacePaper
      v-if="hasWallpaper"
      :background="wallpaper.background"
      :photo="wallpaper.photo"
    />
    <header class="topbar">
      <div class="brand-area">
        <button
          class="brand"
          type="button"
          aria-label="VueChest 数据管理入口"
          @click="handleLogoClick"
        >
          <span class="brand-mark"><Zap :size="23" fill="currentColor" aria-hidden="true" /></span>
          VueChest
        </button>
      </div>

      <div class="command-trigger">
        <Search :size="18" aria-hidden="true" />
        <input
          ref="searchField"
          v-model="query"
          type="search"
          placeholder="搜索应用"
          aria-label="搜索应用"
          autocomplete="off"
          @keydown.enter="!$event.isComposing && openCommandPalette(query)"
          @keydown.esc.stop="!$event.isComposing && (query = '')"
        />
        <button v-if="query" class="clear-search" aria-label="清除筛选" @click="clearSearch">
          <X :size="16" aria-hidden="true" />
        </button>
        <button
          class="global-search"
          title="全局搜索"
          aria-label="全局搜索"
          @click="openCommandPalette(query)"
        >
          <kbd>{{ commandShortcut }}</kbd>
          <Globe :size="17" aria-hidden="true" />
          <span>全局</span>
        </button>
      </div>

      <nav class="top-actions" aria-label="全局导航">
        <RouterLink class="nav-link" to="/market" title="应用市场" aria-label="应用市场">
          <Store :size="18" aria-hidden="true" /><span>应用市场</span>
        </RouterLink>
        <DocEntryButton class="nav-link" title="文档" aria-label="文档">
          <BookOpen :size="18" aria-hidden="true" /><span>文档</span>
        </DocEntryButton>
        <span class="divider" aria-hidden="true"></span>
        <button
          class="icon-action"
          type="button"
          title="全局设置"
          aria-label="全局设置"
          aria-haspopup="dialog"
          :aria-expanded="customize === 'home'"
          @click="openCustomization('home')"
        >
          <Settings :size="18" aria-hidden="true" />
        </button>
        <NotificationCenter v-if="authStore.isAuthenticated" />
        <LoginDropdown />
      </nav>
    </header>

    <div class="workspace-shell">
      <section
        v-if="workspaceStore.config.preferences.showWorkspaceBar || organizing"
        class="workspace-bar"
        aria-label="工作区切换"
      >
        <div ref="tabBar" class="workspace-tabs-wrap">
          <draggable
            :model-value="workspaceStore.config.workspaces"
            item-key="id"
            class="workspace-tabs"
            ghost-class="drag-ghost"
            :animation="160"
            :delay="200"
            :delay-on-touch-only="true"
            @update:model-value="workspaceStore.setWorkspaceOrder"
          >
            <template #item="{ element: space }">
              <button
                class="workspace-tab"
                :class="{ active: workspaceStore.config.activeWorkspaceId === space.id }"
                :aria-pressed="workspaceStore.config.activeWorkspaceId === space.id"
                :title="space.name"
                @click="workspaceStore.setActiveWorkspace(space.id)"
                @contextmenu.prevent="openWorkspaceMenu($event, space.id)"
              >
                <component :is="workspaceIcon(space)" :size="17" aria-hidden="true" />
                <span>{{ space.name }}</span>
              </button>
            </template>
          </draggable>
          <button
            v-if="!organizing"
            class="icon-action add-workspace"
            title="新建工作区"
            aria-label="新建工作区"
            :disabled="workspaceStore.config.workspaces.length >= MAX_WORKSPACES"
            @click="openCreateWorkspace"
          >
            <Plus :size="18" aria-hidden="true" />
          </button>
        </div>
        <div class="workspace-tools">
          <button v-if="organizing" class="tool-button" @click="openAppManager">
            <Plus :size="16" aria-hidden="true" />添加应用
          </button>
          <button
            v-else
            class="icon-action"
            title="工作区菜单"
            aria-label="工作区菜单"
            :aria-expanded="!!menu && !menu.appKey"
            @click="openMenu($event)"
          >
            <Ellipsis :size="19" aria-hidden="true" />
          </button>
          <button
            ref="organizeButton"
            class="tool-button organize-button"
            :aria-label="organizing ? '完成整理' : '整理应用'"
            @click="setOrganizing(!organizing)"
          >
            <component :is="organizing ? Check : SlidersHorizontal" :size="16" aria-hidden="true" />
            {{ organizing ? '完成' : '整理' }}
          </button>
        </div>
      </section>

      <nav v-if="recentApps.length" class="recent-apps" aria-label="最近使用">
        <span><History :size="15" aria-hidden="true" />最近使用</span>
        <RouterLink v-for="app in recentApps" :key="app.appKey" :to="app.route">
          <CardSurface v-if="hasWallpaper" :background="wallpaper.background" />
          <AppIcon :app-key="app.appKey" :icon="app.icon" :size="23" /><span>{{ app.name }}</span>
        </RouterLink>
      </nav>
      <nav v-if="shortcuts.length" class="tool-hits" aria-label="工具直达">
        <RouterLink v-for="item in shortcuts.slice(0, 6)" :key="item.id" :to="item.route"
          @click="workspaceStore.recordRecent('builtin:15')">
          <component :is="item.icon || SlidersHorizontal" :size="21" />
          <span><strong>{{ item.label }}</strong><small>{{ item.description }}</small></span>
          <ArrowUpRight class="go" :size="16" />
        </RouterLink>
      </nav>
      <section class="apps-section" aria-label="工作区应用">
        <draggable
          v-if="displayApps.length"
          :model-value="displayApps"
          item-key="appKey"
          class="app-grid"
          ghost-class="drag-ghost"
          handle=".drag-handle"
          :disabled="hasQuery"
          :animation="180"
          @update:model-value="reorderApps"
        >
          <template #item="{ element: app }">
            <article
              class="app-card"
              @contextmenu.prevent="openMenu($event, app.appKey)"
              @keydown.alt.up.prevent="moveByKeyboard($event, app.appKey, -1)"
              @keydown.alt.down.prevent="moveByKeyboard($event, app.appKey, 1)"
            >
              <CardSurface v-if="hasWallpaper" :background="wallpaper.background" />
              <component
                :is="organizing ? 'div' : RouterLink"
                :to="organizing ? undefined : app.route"
                class="card-main"
                :aria-label="app.name"
                :title="app.name"
                draggable="false"
              >
                <AppIcon :app-key="app.appKey" :icon="app.icon" />
                <strong>
                  <CardSurface
                    v-if="hasWallpaper && look.layout === 'icons'"
                    :background="wallpaper.background"
                  />
                  {{ app.name }}
                </strong>
                <span v-if="showDescriptions" class="description">
                  {{ app.summary || app.description }}
                </span>
              </component>
              <button
                v-if="!hasQuery"
                class="card-control drag-handle"
                title="拖动排序，或用 Alt+↑/↓ 移动"
                :aria-label="`调整「${app.name}」的位置：拖动，或按 Alt 加上下方向键`"
                :tabindex="organizing ? 0 : -1"
              >
                <GripVertical :size="17" aria-hidden="true" />
              </button>
              <button
                v-if="organizing"
                class="card-control remove-app"
                :aria-label="`从工作区移除「${app.name}」`"
                title="从工作区移除"
                @click="removeApp(app.appKey)"
              >
                <CircleMinus :size="18" aria-hidden="true" />
              </button>
              <button
                v-else
                class="card-control card-menu"
                :aria-label="`${app.name}更多操作`"
                :aria-expanded="menu?.appKey === app.appKey"
                title="更多操作"
                @click="openMenu($event, app.appKey)"
              >
                <Ellipsis :size="18" aria-hidden="true" />
              </button>
            </article>
          </template>
        </draggable>
        <EmptyState
          v-else-if="!shortcuts.length"
          :icon="hasQuery ? Search : LayoutGrid"
          :title="hasQuery ? '没有匹配的应用' : '这个工作区还是空的'"
        >
          <CardSurface v-if="hasWallpaper" :background="wallpaper.background" />
          <div class="empty-actions" v-if="hasQuery">
            <button class="tool-button" @click="clearSearch">清除筛选</button>
            <button class="tool-button" @click="openCommandPalette(query)">全局搜索</button>
          </div>
          <button v-else-if="!organizing" class="tool-button" @click="openAppManager">
            <Plus :size="16" />添加应用
          </button>
        </EmptyState>
      </section>
    </div>

    <footer class="page-footer">
      <span aria-live="polite"
        ><template v-if="shortcuts.length">{{ shortcuts.length }} 个工具 · </template>{{ displayApps.length }} 个应用 ·
        {{ workspaceStore.config.workspaces.length }} 个工作区</span
      >
      <button
        class="sync-status"
        :class="cloudSyncStatus"
        :title="authStore.isAuthenticated ? '管理选择性云同步' : '登录后启用选择性云同步'"
        @click="openSyncSettings"
      >
        <span></span>{{ syncLabel }}
      </button>
    </footer>

    <div
      v-if="menu"
      ref="menuPanel"
      class="context-menu"
      :style="{ left: menu.left + 'px', top: menu.top + 'px' }"
      @keydown.esc.stop.prevent="dismissMenu"
    >
      <template v-if="menu.appKey">
        <button v-if="!hasQuery && menu.appKey !== displayApps[0]?.appKey" @click="moveAppToFront">
          <ArrowUpToLine :size="16" />移到最前
        </button>
        <button class="danger" @click="removeApp(menu.appKey)">
          <CircleMinus :size="16" />从工作区移除
        </button>
      </template>
      <template v-else>
        <button @click="openAppManager"><LayoutGrid :size="16" />管理应用</button>
        <button @click="dismissMenu(); openDataManager()"><Database :size="16" />数据管理</button>
        <button @click="openCustomization('space')"><SwatchBook :size="16" />工作区个性化</button>
        <button @click="openEditWorkspace"><Pencil :size="16" />重命名工作区</button>
        <button
          v-if="workspaceStore.config.workspaces.length > 1"
          class="danger"
          @click="deleteCurrentWorkspace"
        >
          <Trash2 :size="16" />删除工作区
        </button>
      </template>
    </div>

    <WorkspaceSettings
      v-if="customize"
      :key="customize"
      :scope="customize"
      :sync-label="syncLabel"
      :command-shortcut="commandShortcut"
      @preview="preview = $event"
      @close="closeCustomization"
      @personalize="openCustomization('space')"
      @navigate="openSettingsPage"
      @new-workspace="openCreateWorkspace"
      @sync="openSyncSettings"
    />
    <WorkspaceAppManager v-if="showAppManager" v-model:open="showAppManager" :apps="allApps" />
    <Modal
      v-model:open="showWorkspaceEditor"
      :icon="workspaceEditorMode === 'create' ? Plus : Pencil"
      :title="workspaceEditorMode === 'create' ? '新建工作区' : '重命名工作区'"
      width="min(460px, 94vw)"
    >
      <form :id="workspaceFormId" class="workspace-form" @submit.prevent="saveWorkspace">
        <label class="name-field">
          <span>名称</span>
          <input
            v-model="workspaceName"
            type="text"
            :maxlength="MAX_WORKSPACE_NAME_LENGTH"
            autofocus
          />
        </label>
      </form>
      <template #footer>
        <button class="vc-modal-action" type="button" @click="showWorkspaceEditor = false">
          取消
        </button>
        <button
          class="vc-modal-action primary"
          type="submit"
          :form="workspaceFormId"
          :disabled="!workspaceName.trim()"
        >
          {{ workspaceEditorMode === 'create' ? '确认创建' : '保存修改' }}
        </button>
      </template>
    </Modal>

    <DataManagerDialog v-if="showDataManager" @close="showDataManager = false" @sync="openSyncSettings" />
  </div>
</template>

<style scoped>
.workspace-page {
  --gutter: clamp(24px, 5vw, 80px);
  --ink: color-mix(in srgb, var(--text-primary) 75%, var(--text-body));
  --rule: color-mix(in srgb, var(--border-light) 84%, var(--accent) 16%);
  --surface-shadow: 0 2px 3px #1d315004, 0 6px 18px #26376306;
  --icon-size: 56px;
  display: flex;
  flex-direction: column;
  min-height: 100%;
  color: var(--ink);
  background:
    radial-gradient(ellipse 72% 440px at 25% 0, rgba(var(--accent-rgb), 0.065), transparent),
    linear-gradient(155deg, transparent 64%, rgba(var(--accent-rgb), 0.035)), var(--bg-page);
}
.topbar,
.workspace-shell,
.page-footer {
  width: min(1160px, 100% - 2 * var(--gutter));
  margin-inline: auto;
}
.workspace-page button {
  border: 0;
  background: transparent;
  color: inherit;
  cursor: pointer;
  font-size: var(--font-size-control);
}
.workspace-page button:disabled {
  opacity: 0.4;
  cursor: default;
}
.workspace-page :is(button, a):focus-visible {
  outline: 2px solid var(--accent-text);
  outline-offset: 2px;
}
.topbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: clamp(16px, 3vw, 48px);
  padding-block: 30px;
}
.workspace-page .brand {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: clamp(var(--font-size-heading), 2vw, var(--font-size-4xl));
  font-weight: 750;
  letter-spacing: -0.04em;
  border-radius: 10px;
}
.brand-mark {
  display: grid;
  place-items: center;
  width: 38px;
  height: 38px;
  color: var(--text-inverse);
  border-radius: 12px;
  background: linear-gradient(145deg, #7495ff, #6754ea 66%, #7e49e7);
  box-shadow:
    inset 0 1px 1px #ffffff66,
    0 4px 10px #4237d12e;
}
.command-trigger {
  display: flex;
  align-items: center;
  flex: 1 1 440px;
  gap: 10px;
  min-width: 0;
  max-width: 460px;
  height: 44px;
  padding: 0 9px 0 15px;
  background: var(--bg-glass);
  color: var(--text-muted);
  border: 1px solid var(--rule);
  border-radius: 13px;
  box-shadow: var(--surface-shadow);
  transition:
    border-color var(--transition),
    box-shadow var(--transition);
}
.command-trigger:focus-within {
  border-color: var(--accent);
  box-shadow: 0 0 0 3px rgba(var(--accent-rgb), 0.12);
}
.command-trigger input {
  flex: 1;
  min-width: 0;
  height: 100%;
  border: 0;
  background: transparent;
  outline: 0;
  color: var(--text-primary);
  font-size: var(--font-size-body);
}
.command-trigger input::placeholder {
  color: var(--text-muted);
}
.command-trigger input::-webkit-search-cancel-button {
  display: none;
}
.global-search,
.clear-search {
  display: flex;
  align-items: center;
  justify-content: center;
  min-width: 26px;
  min-height: 32px;
  border-radius: 6px;
}
.global-search kbd {
  padding: 3px 7px;
  background: var(--bg-page);
  border: 1px solid var(--border-light);
  border-radius: 6px;
  font: 500 var(--font-size-meta) var(--font-sans);
  white-space: nowrap;
}
.global-search:is(:hover, :focus-visible),
.clear-search:hover {
  color: var(--accent-text);
}
.global-search span,
.global-search svg {
  display: none;
}
.top-actions,
.workspace-tools,
.empty-actions {
  display: flex;
  align-items: center;
  gap: 5px;
  flex: none;
}
.top-actions {
  color: var(--text-secondary);
}
.nav-link,
.icon-action,
.tool-button,
.top-actions :deep(.bell-btn) {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 36px;
  height: 36px;
  gap: 7px;
  border-radius: 10px;
  transition:
    background-color var(--transition-fast),
    color var(--transition-fast);
}
.nav-link,
.tool-button {
  padding-inline: 10px;
  text-decoration: none;
  color: inherit;
  font-weight: 500;
  font-size: var(--font-size-control);
}
.divider {
  width: 1px;
  height: 18px;
  margin-inline: 6px;
  background: var(--rule);
}
.top-actions :deep(.bell-btn),
.top-actions :deep(.user-btn) {
  background: transparent;
  color: inherit;
  box-shadow: none;
  border: 0;
  padding: 0;
}
.top-actions :deep(.user-btn) {
  justify-content: center;
  margin-left: 6px;
  width: 36px;
  height: 36px;
  border-radius: 50%;
  background: color-mix(in srgb, var(--accent) 12%, var(--bg-card));
  color: var(--accent-text);
}
.top-actions :deep(.user-icon:has(img)) {
  width: 100%;
  height: 100%;
}
.top-actions :deep(.user-name) {
  display: none;
}
.top-actions :deep(.user-btn:hover),
.top-actions :deep(.bell-btn:hover),
.workspace-page :is(.icon-action:not(:disabled), .nav-link, .tool-button):hover,
.workspace-page .icon-action[aria-expanded='true'] {
  background: rgba(var(--accent-rgb), 0.1);
  color: var(--accent-text);
}
.workspace-shell {
  flex: 1;
  margin-block: 8px 28px;
}
.workspace-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  margin-bottom: 24px;
  border-bottom: 1px solid var(--rule);
}
.workspace-tabs-wrap,
.workspace-tabs {
  display: flex;
  align-items: center;
  min-width: 0;
  gap: 10px;
}
.workspace-tabs {
  overflow-x: auto;
  scrollbar-width: none;
  gap: 24px;
}
.workspace-tabs::-webkit-scrollbar {
  display: none;
}
.workspace-page .workspace-tab {
  display: flex;
  position: relative;
  flex: none;
  align-items: center;
  height: 56px;
  padding-inline: 3px;
  gap: 8px;
  max-width: min(100%, 230px);
  font-weight: 600;
  font-size: var(--font-size-title);
  color: var(--text-muted);
  cursor: grab;
  outline-offset: -2px;
}
.workspace-tab svg {
  flex: none;
}
.workspace-tab span,
.card-main strong {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.workspace-tab.active,
.workspace-tab:hover {
  color: var(--space-accent);
}
.workspace-tab.active::after {
  content: '';
  position: absolute;
  inset: auto 0 0;
  height: 3px;
  background: var(--space-accent);
  border-radius: 3px;
}
.workspace-page .add-workspace {
  color: var(--text-muted);
}
.workspace-tools {
  color: var(--text-secondary);
  gap: 8px;
}
.workspace-page .tool-button {
  border: 1px solid var(--rule);
  padding-inline: 13px;
  background: var(--bg-glass);
  box-shadow: var(--shadow-sm);
  white-space: nowrap;
}
.workspace-page.organizing .organize-button,
.workspace-page.organizing .organize-button:hover {
  color: var(--accent-contrast);
  background: var(--space-light);
  border-color: transparent;
}
.tool-hits {
  display: grid;
  gap: 10px;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 236px), 1fr));
  margin-bottom: 16px;
}
.tool-hits a {
  background: var(--bg-card);
  border: 1px solid var(--border-color);
  border-radius: 14px;
  display: flex;
  align-items: center;
  color: var(--accent-text);
  text-decoration: none;
  gap: 12px;
  padding: 14px 16px;
}
.tool-hits a:is(:hover, :focus-visible) { border-color: var(--accent); }
.tool-hits strong { color: var(--text-primary); font-size: var(--font-size-body); }
.tool-hits small { display: block; color: var(--text-muted); font-size: var(--font-size-meta); }
.tool-hits .go { margin-left: auto; }
.app-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 20px;
}
.app-card {
  position: relative;
  border: 1px solid var(--border-light);
  border-radius: 18px;
  background: var(--bg-card);
  box-shadow: var(--surface-shadow);
  transition:
    transform var(--transition),
    border-color var(--transition),
    box-shadow var(--transition);
}
.card-main {
  display: flex;
  flex-direction: column;
  align-items: center;
  height: 100%;
  padding: 25px 16px 22px;
  border-radius: inherit;
  color: var(--ink);
  text-align: center;
  text-decoration: none;
}
.card-main strong {
  max-width: 100%;
  margin-top: 15px;
  line-height: 1.4;
  font-size: clamp(var(--font-size-title), 1.5vw, calc(var(--font-size-title) + 2px));
  font-weight: 650;
}
.description {
  display: -webkit-box;
  margin-top: 6px;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  color: var(--text-muted);
  overflow-wrap: anywhere;
  text-wrap: balance;
  font-size: var(--font-size-body);
  line-height: 1.5;
}
.workspace-page .card-control {
  position: absolute;
  top: 8px;
  right: 8px;
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border-radius: 9px;
  color: var(--text-muted);
  opacity: 0;
  pointer-events: none;
  transition:
    opacity var(--transition-fast),
    background-color var(--transition-fast);
}
.workspace-page .drag-handle {
  left: 8px;
  right: auto;
  cursor: grab;
  touch-action: none;
}
.workspace-page .drag-handle:active {
  cursor: grabbing;
}
.workspace-page .card-control:hover {
  background: var(--bg-hover);
  color: var(--accent-text);
}
.workspace-page .remove-app,
.workspace-page .remove-app:hover {
  color: var(--danger-text);
}
.workspace-page .remove-app:hover {
  background: var(--danger-bg);
}
.organizing .card-control,
.app-card:focus-within .card-control,
.card-control[aria-expanded='true'] {
  opacity: 1;
  pointer-events: auto;
}
.drag-ghost {
  opacity: 0.3;
}
@media (hover: hover) and (pointer: fine) {
  .app-card:hover .card-control {
    opacity: 1;
    pointer-events: auto;
  }
  .workspace-page:not(.organizing) .app-card:hover {
    transform: translateY(-3px);
    border-color: color-mix(in srgb, var(--space-accent) 45%, var(--border-light));
    box-shadow: 0 8px 24px -6px rgba(var(--accent-rgb), 0.2);
  }
}
.compact-cards {
  --icon-size: 42px;
}
.compact-cards .app-grid {
  grid-template-columns: repeat(auto-fill, minmax(182px, 1fr));
  gap: 14px;
}
.compact-cards .card-main {
  padding: 18px 10px 16px;
}
.compact-cards .card-main strong {
  margin-top: 10px;
  font-size: var(--font-size-title);
}
.compact-cards .description {
  font-size: var(--font-size-small);
  margin-top: 4px;
}
.hide-app-descriptions .card-main {
  padding-block: 22px;
}
.compact-cards.hide-app-descriptions .card-main {
  padding-block: 16px;
}
.empty-state {
  min-height: 260px;
}
.empty-actions {
  gap: 12px;
}
.page-footer {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-wrap: wrap;
  gap: 16px;
  padding: 2px 0 26px;
  color: var(--text-muted);
  font-size: var(--font-size-small);
}
.page-footer .sync-status {
  display: flex;
  align-items: center;
  gap: 7px;
  min-height: 32px;
  font-size: inherit;
}
.sync-status:hover {
  color: var(--accent-text);
}
.sync-status span {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--text-muted);
}
.sync-status.synced span {
  background: var(--success);
}
.sync-status.pending span,
.sync-status.syncing span {
  background: var(--warning);
}
.sync-status.error span {
  background: var(--danger);
}
.context-menu {
  position: fixed;
  z-index: var(--z-drawer);
  width: 174px;
  padding: 6px;
  border: 1px solid var(--border-light);
  border-radius: 13px;
  background: var(--bg-elevated);
  box-shadow: var(--shadow-lg);
}
.context-menu button {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 11px;
  border-radius: 8px;
}
.context-menu button:hover {
  background: var(--bg-hover);
}
.context-menu .danger {
  color: var(--danger-text);
}
.name-field {
  display: grid;
  gap: 8px;
  color: var(--text-secondary);
  font-size: var(--font-size-control);
}
.name-field input {
  width: 100%;
  min-width: 0;
  height: 44px;
  padding: 0 12px;
  border: 1px solid var(--border);
  border-radius: 10px;
  outline: none;
  color: var(--text-primary);
  background: var(--bg-page);
  font-size: var(--font-size-body-lg);
}
.name-field input:focus {
  border-color: var(--accent);
}

@media (max-width: 1000px) {
  .workspace-page {
    --gutter: 24px;
  }
  .topbar {
    gap: 20px;
  }
  .top-actions {
    gap: 2px;
  }
  .app-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 16px;
  }
  .nav-link {
    padding-inline: 7px;
  }
}
@media (max-width: 850px) {
  .topbar {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 16px;
    padding: 18px 0 6px;
  }
  .brand-area {
    container: workspace-brand / inline-size;
  }
  .command-trigger {
    grid-area: 2/1/3/-1;
    max-width: none;
  }
  .top-actions {
    justify-self: end;
  }
  .card-main {
    padding-inline: 12px;
  }
}
@media (max-width: 680px), (pointer: coarse) {
  .global-search kbd {
    display: none;
  }
  .global-search {
    gap: 5px;
    padding-inline: 6px;
  }
  .global-search span,
  .global-search svg {
    display: block;
  }
  .command-trigger input {
    font-size: var(--font-size-body-lg);
  }
  .organizing .card-control {
    height: 40px;
    width: 40px;
    top: 2px;
    right: 2px;
  }
  .organizing .drag-handle {
    left: 2px;
  }
}
@media (max-width: 680px) {
  .workspace-page {
    --gutter: 16px;
    --icon-size: 48px;
  }
  .topbar {
    gap: 12px;
    padding: 14px 0 4px;
  }
  .top-actions {
    gap: 1px;
  }
  .workspace-page .brand {
    gap: 7px;
  }
  .brand-mark {
    width: 32px;
    height: 32px;
    border-radius: 10px;
  }
  .brand-mark svg {
    width: 19px;
  }
  .nav-link span,
  .divider {
    display: none;
  }
  .top-actions :deep(.user-btn) {
    margin-left: 3px;
    width: 32px;
    height: 32px;
  }
  .command-trigger {
    height: 42px;
    padding-inline: 12px 6px;
  }
  .workspace-shell {
    margin-block: 10px 20px;
  }
  .workspace-bar {
    gap: 6px;
    margin-bottom: 16px;
  }
  .workspace-tabs-wrap,
  .workspace-tools {
    gap: 4px;
  }
  .workspace-tabs {
    gap: 14px;
  }
  .workspace-page .workspace-tab {
    height: 50px;
    font-size: var(--font-size-control);
    gap: 5px;
  }
  .workspace-page .tool-button {
    padding-inline: 10px;
    height: 34px;
    gap: 5px;
  }
  .app-grid,
  .compact-cards .app-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 12px;
  }
  .app-card {
    border-radius: 15px;
  }
  .card-main {
    padding: 19px 10px 17px;
  }
  .card-main strong {
    margin-top: 12px;
  }
  .description {
    font-size: var(--font-size-small);
    margin-top: 4px;
  }
  .compact-cards {
    --icon-size: 36px;
  }
  .compact-cards .card-main {
    padding: 14px 8px;
  }
  .compact-cards .card-main strong {
    font-size: var(--font-size-body);
    margin-top: 8px;
  }
  .compact-cards .description {
    -webkit-line-clamp: 1;
  }
  .page-footer {
    padding-bottom: 16px;
    gap: 8px;
  }
}
@media (max-width: 420px) {
  .topbar {
    column-gap: 4px;
  }
  .top-actions :is(.nav-link, .icon-action),
  .top-actions :deep(.bell-btn) {
    min-width: 32px;
    width: 32px;
  }
}
@container workspace-brand (max-width: 132px) {
  .workspace-page .brand {
    font-size: var(--font-size-title);
  }
  .brand-mark {
    width: 28px;
    height: 28px;
  }
}
@container workspace-brand (max-width: 110px) {
  .workspace-page .brand {
    font-size: 0;
    gap: 0;
  }
}
@media (max-width: 390px) {
  .workspace-page {
    --gutter: 12px;
  }
}
@media (max-width: 380px) {
  .workspace-page .workspace-tab svg,
  .organizing .tool-button svg {
    display: none;
  }
}
@media (prefers-reduced-motion: reduce) {
  .app-card,
  .card-control,
  .command-trigger {
    transition: none;
  }
  .workspace-page:not(.organizing) .app-card:hover {
    transform: none;
  }
}
</style>
<style scoped src="./workspace/layout.css"></style>
