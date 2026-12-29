<script setup lang="ts">
import { computed, nextTick, ref, shallowRef, watch } from 'vue'
import { useRouter } from 'vue-router'
import {
  Bell,
  CodeXml,
  Database,
  UserRound,
  BookOpenText,
  Cloud,
  GripVertical,
  Image,
  SunMoon,
  SwatchBook,
  House,
  LayoutGrid,
  PanelsTopLeft,
  Plus,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  Store,
  Trash2,
  X,
  type LucideIcon,
} from '@lucide/vue'
import { marks } from '@/views/workspace/appearance'
import { APP_MODULES } from '@/config'
import { useAuthStore } from '@/stores/auth'
import AppIcon from './AppIcon.vue'
import { useMarketStore, type MarketAppItem } from '@/stores/market'
import { useWorkspaceStore } from '@/stores/workspace'
import { getStorage, setStorage } from '@/lib/storage'
import { useToolShortcuts } from '@/composables/useToolShortcuts'
import { useToast } from '@/composables/useToast'
import { useTheme } from '@/composables/useTheme'
import { useOverlay } from '@/composables/useOverlay'
import { loadBuiltinAppCommandProviders } from '@/apps/app-commands'
import type { AppCommandOutcome, AppCommandProvider } from '@/lib/app-command'
import { readerColorSettings, titleColor } from '@/docs/visibilityColors'
import { useDocEntries, visibilityLabels } from '@/docs/access'
import { docLocation, fetchDocCatalog, type DocCollection } from '@/docs/api'

/** 面板异步加载，显隐由父级 open 控制。 */
const props = defineProps<{ open: boolean; initialQuery: string }>()
const emit = defineEmits<{ close: [] }>()

const router = useRouter()
const { isDark, toggleTheme } = useTheme()
const authStore = useAuthStore()
const marketStore = useMarketStore()
const workspaceStore = useWorkspaceStore()
const { addToast } = useToast()
const appCommandProviders = ref<AppCommandProvider[]>([])

// 驱动 <Transition> 的内部可见态。immediate 是必要的：热键可能在面板 chunk 尚未加载完时就被按下，
// 那样组件一挂载 open 就已经是 true，必须立刻可见（这种情形不追求入场动画）。
const isOpen = ref(false)
const { entries: docEntries } = useDocEntries(authStore, { enabled: isOpen })
watch(
  () => props.open,
  (value) => {
    isOpen.value = value
  },
  { immediate: true },
)
const RECENT_ACTIONS_KEY = 'command-palette:recent-actions'
const query = ref('')
const selectedIndex = ref(0)
const panel = ref<HTMLElement | null>(null)
const commandCatalogVersion = ref(0)
const recentActionIds = ref<string[]>(getStorage<string[]>(RECENT_ACTIONS_KEY, []) || [])
let commandProvidersPromise: Promise<AppCommandProvider[]> | null = null

interface CommandItem {
  id: string
  type: 'app' | 'navigation' | 'action'
  label: string
  description: string
  icon?: string | LucideIcon
  route?: string
  action?: () => AppCommandOutcome | void | Promise<AppCommandOutcome | void>
  appKey?: string
  iconKey?: string
  keywords: string
  kindLabel?: string
  labelColor?: string
  labelHint?: string
  priority?: number
  disabledReason?: () => string | null
}

async function ensureCommandProviders() {
  if (appCommandProviders.value.length) return
  commandProvidersPromise ||= loadBuiltinAppCommandProviders()
  try {
    appCommandProviders.value = await commandProvidersPromise
    commandCatalogVersion.value += 1
  } catch {
    commandProvidersPromise = null
    addToast('error', 'App 快捷操作加载失败')
  }
}

const appCommands = computed<CommandItem[]>(() => [
  ...APP_MODULES.filter((app) => !app.devOnly || import.meta.env.DEV).map((app) => ({
    id: `app-builtin-${app.id}`,
    type: 'app' as const,
    label: app.name,
    description: app.description,
    icon: app.icon,
    route: app.route,
    appKey: `builtin:${app.id}`,
    keywords: `${app.name} ${app.description} ${app.summary ?? ''} application tool`,
  })),
  ...marketStore.installedApps.map((app) => ({
    id: `app-market-${app.id}`,
    type: 'app' as const,
    label: app.name,
    description: app.description,
    icon: app.icon,
    route: app.route,
    appKey: `market:${app.id}`,
    keywords: `${app.name} ${app.description} market`,
  })),
])

const marketMatches = shallowRef<MarketAppItem[]>([])
watch([isOpen, () => query.value.trim()], ([visible, keyword], _, onCleanup) => {
  marketMatches.value = []
  if (!visible || !keyword) return
  let active = true
  const timer = setTimeout(async () => {
    const data = await marketStore.queryCatalog({ keyword, limit: 20 }).catch(() => null)
    if (active && data) marketMatches.value = data.items
  }, 250)
  onCleanup(() => {
    active = false
    clearTimeout(timer)
  })
})
const marketCommands = computed<CommandItem[]>(() =>
  marketMatches.value
    .filter((app) => !marketStore.isInstalled(app.id))
    .map((app) => ({
      id: `market-${app.id}`,
      type: 'navigation' as const,
      label: `${app.name}（市场）`,
      description: app.description,
      icon: app.icon,
      iconKey: `market:${app.id}`,
      route: `/market/${app.id}`,
      keywords: `${app.name} ${app.description} 市场 安装`,
    })),
)

const workspaceCommands = computed<CommandItem[]>(() =>
  workspaceStore.config.workspaces.map((workspace) => ({
    id: `workspace-${workspace.id}`,
    type: 'navigation' as const,
    label: `切换到 ${workspace.name}`,
    description: '切换当前工作区并返回首页',
    icon: marks[workspace.appearance.icon][1],
    action: () => {
      workspaceStore.setActiveWorkspace(workspace.id)
      router.push('/')
    },
    keywords: `${workspace.name} 工作区 切换 workspace`,
  })),
)

const navigationCommands = computed<CommandItem[]>(() => {
  const entries: CommandItem[] = [
    {
      id: 'nav-home',
      type: 'navigation',
      label: '返回工作台',
      description: '打开当前工作区',
      icon: House,
      route: '/',
      keywords: '首页 工作台 home workspace',
    },
    {
      id: 'nav-data',
      type: 'navigation',
      label: '数据管理',
      description: '本机备份与云同步',
      icon: Database,
      route: '/?panel=data',
      keywords: '导入 导出 备份 恢复点 游戏存档 云同步',
    },
    {
      id: 'nav-market',
      type: 'navigation',
      label: '应用市场',
      description: '发现和安装新应用',
      icon: Store,
      route: '/market',
      keywords: '市场 安装 market apps',
    },
    {
      id: 'nav-installed-apps',
      type: 'navigation',
      label: '已安装应用管理',
      description: '管理应用数据、权限、版本和卸载',
      icon: LayoutGrid,
      route: '/market/installed',
      keywords: '已安装 应用 数据 权限 卸载',
    },
    {
      id: 'nav-app-updates',
      type: 'navigation',
      label: '应用更新',
      description: '检查、批量更新和自动更新',
      icon: RefreshCw,
      route: '/market/updates',
      keywords: '应用 更新 版本 update',
    },
    {
      id: 'nav-workspace-templates',
      type: 'navigation',
      label: '工作区模板',
      description: '导入、导出和分享工作区',
      icon: PanelsTopLeft,
      route: '/workspace/templates',
      keywords: '工作区 模板 分享 导入 导出',
    },
    {
      id: 'action-global-settings',
      type: 'navigation',
      label: '打开全局设置',
      description: '调整首页显示和设备偏好',
      icon: Settings,
      route: '/?panel=settings',
      keywords: '全局 设置 preferences',
    },
    {
      id: 'action-toggle-theme',
      type: 'action',
      label: isDark.value ? '切换到浅色模式' : '切换到深色模式',
      description: '切换主题',
      icon: SunMoon,
      action: toggleTheme,
      keywords: '主题 深色 暗色 浅色 亮色 夜间 theme dark light',
    },
    {
      id: 'action-personalize',
      type: 'navigation',
      label: '工作区个性化',
      description: '调整当前工作区外观与布局',
      icon: SwatchBook,
      route: '/?panel=personalize',
      keywords: '图标 列数 密度 颜色 背景 外观 个性化 customize',
    },
    {
      id: 'action-background',
      type: 'navigation',
      label: '首页背景',
      description: '更换默认背景',
      icon: Image,
      route: '/?panel=background',
      keywords: '壁纸 照片 背景 主题 wallpaper',
    },
    {
      id: 'action-create-workspace',
      type: 'navigation',
      label: '创建工作区',
      description: '新建一个空白工作区',
      icon: Plus,
      route: '/?panel=create-workspace',
      keywords: '新建 创建 工作区',
    },
    {
      id: 'action-organize-apps',
      type: 'navigation',
      label: '整理当前工作区',
      description: '添加、移除或排序应用',
      icon: GripVertical,
      route: '/?panel=organize',
      keywords: '整理 应用 工作区',
    },
  ]
  if (docEntries.value?.collections.length)
    entries.push({
      id: 'nav-docs',
      type: 'navigation',
      label: '文档中心',
      description: docEntries.value.collections.map(({ name }) => name).join(' · '),
      icon: BookOpenText,
      route: '/docs',
      keywords: '帮助 文档 docs guide',
    })
  if (authStore.isAdmin) {
    entries.push({
      id: 'nav-admin',
      type: 'navigation',
      label: '管理后台',
      description: '管理应用、题库与用户',
      icon: ShieldCheck,
      route: '/admin',
      keywords: '管理 后台 admin',
    })
  }
  if (authStore.isAuthenticated) {
    entries.push(
      {
        id: 'nav-developer',
        type: 'navigation',
        label: '开发者中心',
        description: '应用发布与审核',
        icon: CodeXml,
        route: '/developer',
        keywords: '版本 发布 审核 developer',
      },
      {
        id: 'nav-notifications',
        type: 'navigation',
        label: '通知中心',
        description: '审核、评论和举报',
        icon: Bell,
        route: '/notifications',
        keywords: '消息 未读 通知 notifications',
      },
      {
        id: 'nav-profile',
        type: 'navigation',
        label: '账号资料',
        description: '用户名、头像与密码',
        icon: UserRound,
        route: '/settings/account?tab=profile',
        keywords: '个人资料 昵称 邮箱 用户名 密码 头像 profile',
      },
      {
        id: 'nav-account-settings',
        type: 'navigation',
        label: '设备与云端',
        description: '管理登录设备和云端工作区',
        icon: Cloud,
        route: '/settings/account',
        keywords: '设备 会话 登录 云端 同步 account sessions',
      },
    )
  }
  return entries
})

const dataCommands = computed<CommandItem[]>(() =>
  marketStore.installedApps.map((app) => ({
    id: `clear-data-${app.id}`,
    type: 'navigation' as const,
    label: `清除 ${app.name} 数据`,
    description: '打开应用管理并确认清除本地数据',
    icon: Trash2,
    route: `/market/installed?action=clear&app=${app.id}`,
    keywords: `${app.name} 清除 数据 storage`,
  })),
)

const docsByCollection = shallowRef<Partial<Record<DocCollection, CommandItem[]>>>({})
const docsCommands = computed(
  () => docEntries.value?.collections.flatMap(({ id }) => docsByCollection.value[id] ?? []) ?? [],
)

const appActionCommands = computed<CommandItem[]>(() => {
  // App 内的动态命令（如流水线预设）需要在每次打开面板时重新读取。
  void commandCatalogVersion.value
  return appCommandProviders.value.flatMap((provider) =>
    provider.commands().map((command) => ({
      id: `action-${provider.appKey}-${command.id}`,
      type: 'action' as const,
      label: command.label,
      description: command.description,
      icon: command.icon,
      appKey: provider.appKey,
      keywords: `${provider.appName} ${command.label} ${command.description} ${(command.keywords || []).join(' ')}`,
      kindLabel: provider.appName,
      priority: command.priority || 0,
      disabledReason: command.disabledReason,
      action: () => command.execute({ router }),
    })),
  )
})

const { shortcuts, loadShortcuts } = useToolShortcuts(query)
const toolCommands = computed<CommandItem[]>(() =>
  shortcuts.value.map((item) => ({
    ...item,
    type: 'navigation',
    icon: item.icon || CodeXml,
    appKey: 'builtin:15',
    kindLabel: '开发工具箱',
    keywords: query.value,
    priority: 70,
  })),
)
const allCommands = computed(() => [
  ...toolCommands.value,
  ...appActionCommands.value,
  ...appCommands.value,
  ...marketCommands.value,
  ...workspaceCommands.value,
  ...navigationCommands.value,
  ...dataCommands.value,
  ...docsCommands.value,
])

const results = computed(() => {
  const text = query.value.trim().toLowerCase()
  if (text) {
    return allCommands.value
      .map((item) => {
        const label = item.label.toLowerCase()
        const haystack = `${item.label} ${item.description} ${item.keywords}`.toLowerCase()
        const tokens = text.split(/\s+/).filter(Boolean)
        if (!tokens.every((token) => haystack.includes(token))) return { item, score: -1 }
        const score =
          label === text ? 1000 : label.startsWith(text) ? 800 : label.includes(text) ? 600 : 300
        return { item, score: score + (item.priority || 0) }
      })
      .filter((entry) => entry.score >= 0)
      .sort((a, b) => b.score - a.score)
      .map((entry) => entry.item)
      .slice(0, 14)
  }

  const recent = new Map(
    workspaceStore.config.recentApps.map((item, index) => [item.appKey, index]),
  )

  const apps = [...appCommands.value].sort((a, b) => {
    return (recent.get(a.appKey || '') ?? 999) - (recent.get(b.appKey || '') ?? 999)
  })
  const recentActions = new Map(recentActionIds.value.map((id, index) => [id, index]))
  const actions = [...appActionCommands.value].sort((a, b) => {
    const recentA = recentActions.get(a.id)
    const recentB = recentActions.get(b.id)
    if (recentA !== undefined || recentB !== undefined) {
      return (recentA ?? 999) - (recentB ?? 999)
    }
    return (b.priority || 0) - (a.priority || 0)
  })
  return [...actions.slice(0, 4), ...apps.slice(0, 6), ...navigationCommands.value].slice(0, 14)
})

const handleOpen = (initialQuery = '') => {
  commandCatalogVersion.value += 1
  void ensureCommandProviders()
  query.value = initialQuery
  selectedIndex.value = 0
}

const close = () => {
  query.value = ''
  emit('close')
}

useOverlay({ isOpen: () => isOpen.value, element: () => panel.value, onClose: close })

// 父级每次打开面板都会更新 initialQuery（例如从首页搜索按钮带过来的词），
// 这里跟着跑一次打开时的初始化动作。isOpen 在 props.open 变 false 时由上面的 watch 归位。
watch(
  () => [props.open, props.initialQuery] as const,
  ([visible, initialQuery]) => {
    if (visible) handleOpen(initialQuery)
  },
  { immediate: true },
)

const execute = async (item: CommandItem | undefined) => {
  if (!item) return
  const disabledReason = item.disabledReason?.()
  if (disabledReason) {
    addToast('info', disabledReason)
    return
  }
  if (item.appKey) workspaceStore.recordRecent(item.appKey)
  if (item.type === 'action') {
    recentActionIds.value = [
      item.id,
      ...recentActionIds.value.filter((id) => id !== item.id),
    ].slice(0, 12)
    setStorage(RECENT_ACTIONS_KEY, recentActionIds.value)
  }
  close()
  try {
    if (item.action) {
      const outcome = await item.action()
      if (outcome?.message) addToast(outcome.type || 'success', outcome.message)
    } else if (item.route) {
      await router.push(item.route)
    }
  } catch (error) {
    addToast('error', error instanceof Error ? error.message : '命令执行失败')
  }
}

// 首次加载目录前，当前第一项可能只是工具箱首页。等待时只响应最后一次有效的回车。
let pendingEnter = 0
watch([isOpen, query, selectedIndex], () => { pendingEnter++ }, { flush: 'sync' })

const handleKeydown = async (event: KeyboardEvent) => {
  if (event.isComposing) return
  if (event.key === 'Enter') {
    event.preventDefault()
    const current = ++pendingEnter
    if (selectedIndex.value === 0) await loadShortcuts()
    if (current === pendingEnter && isOpen.value) void execute(results.value[selectedIndex.value])
    return
  }
  if (!results.value.length) return
  if (event.key === 'ArrowDown') {
    event.preventDefault()
    selectedIndex.value = Math.min(selectedIndex.value + 1, results.value.length - 1)
  } else if (event.key === 'ArrowUp') {
    event.preventDefault()
    selectedIndex.value = Math.max(selectedIndex.value - 1, 0)
  } else return
  void nextTick(() => {
    panel.value?.querySelector('.palette-item.selected')?.scrollIntoView({ block: 'nearest' })
  })
}

watch(query, () => {
  selectedIndex.value = 0
})

watch(
  [docEntries, () => query.value.trim().length >= 2],
  ([access, search], _, onCleanup) => {
    docsByCollection.value = {}
    if (!access || !search) return
    const controller = new AbortController()
    onCleanup(() => controller.abort())
    const colors = readerColorSettings()
    for (const { id: collection, name: label } of access.collections) {
      void fetchDocCatalog(collection, controller.signal)
        .then(({ documents }) => {
          if (controller.signal.aborted) return
          docsByCollection.value = {
            ...docsByCollection.value,
            [collection]: documents.map((doc) => ({
              id: `doc-${doc.id}`,
              type: 'navigation',
              label: doc.title,
              description: label,
              icon: BookOpenText,
              route: router.resolve(docLocation(doc.id)).fullPath,
              keywords: `文档 ${label} docs guide ${doc.title} ${doc.id}`,
              kindLabel: '文档',
              labelColor: colors.enabled ? titleColor(doc.visibility, colors.colors) : undefined,
              labelHint: visibilityLabels[doc.visibility],
            })),
          }
        })
        .catch(() => {
          /* 文档检索不可用不影响其他命令。 */
        })
    }
  },
  { immediate: true },
)
</script>

<template>
  <Teleport to="body">
    <Transition name="palette">
      <div v-if="isOpen" class="palette-backdrop vc-dialog-backdrop" @mousedown.self="close">
        <section
          ref="panel"
          class="palette-panel vc-dialog-surface"
          role="dialog"
          aria-modal="true"
          aria-label="全局命令面板"
        >
          <div class="palette-search">
            <span class="palette-mark"><Search :size="19" aria-hidden="true" /></span>
            <input
              v-model="query"
              autofocus
              @keydown="handleKeydown"
              type="text"
              placeholder="搜索应用、页面、操作或文档…"
              autocomplete="off"
              aria-label="搜索命令"
            />
            <button type="button" class="close-palette" aria-label="关闭全局搜索" @click="close">
              <kbd>ESC</kbd>
              <X :size="20" aria-hidden="true" />
            </button>
          </div>

          <div class="palette-results">
            <p class="palette-heading">{{ query ? '搜索结果' : '快捷操作与最近使用' }}</p>
            <button
              v-for="(item, index) in results"
              :key="item.id"
              class="palette-item"
              :class="{ selected: selectedIndex === index, disabled: item.disabledReason?.() }"
              :aria-disabled="Boolean(item.disabledReason?.())"
              @mouseenter="selectedIndex = index"
              @click="execute(item)"
            >
              <AppIcon
                v-if="typeof item.icon === 'string' && (item.type === 'app' || item.iconKey)"
                :icon="item.icon"
                :app-key="item.iconKey || item.appKey"
                :size="36"
              />
              <span v-else-if="item.icon" class="item-icon" aria-hidden="true">
                <component v-if="typeof item.icon !== 'string'" :is="item.icon" :size="18" />
                <template v-else>{{ item.icon }}</template>
              </span>
              <span class="item-copy">
                <strong :style="{ color: item.labelColor }" :title="item.labelHint">{{
                  item.label
                }}</strong>
                <small>{{ item.description }}</small>
              </span>
              <span class="item-kind">
                {{
                  item.kindLabel ||
                  (item.type === 'action' ? '操作' : item.type === 'app' ? '应用' : '页面')
                }}
              </span>
            </button>

            <div v-if="results.length === 0" class="palette-empty">
              <Search :size="22" aria-hidden="true" />
              <p>没有找到“{{ query }}”</p>
            </div>
          </div>

          <footer class="palette-footer">
            <span><kbd>↑</kbd><kbd>↓</kbd> 选择</span>
            <span><kbd>↵</kbd> 打开 / 执行</span>
            <span class="palette-count">{{ results.length }} 项</span>
          </footer>
        </section>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.palette-backdrop {
  position: fixed;
  inset: 0;
  z-index: 2400;
  display: flex;
  justify-content: center;
  align-items: flex-start;
  padding: min(15vh, 140px) 20px 20px;
}

.palette-panel {
  width: min(680px, 100%);
}

.palette-search {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 18px 20px;
  border-bottom: 1px solid var(--border-light);
}

.palette-mark {
  display: grid;
  width: 34px;
  height: 34px;
  place-items: center;
  border-radius: 10px;
  background: linear-gradient(135deg, var(--accent, #667eea), #764ba2);
  color: white;
  font-size: var(--font-size-title-lg);
  font-weight: 800;
}

.palette-search input {
  min-width: 0;
  flex: 1;
  border: 0;
  outline: 0;
  background: transparent;
  color: var(--text-primary);
  font-size: var(--font-size-title-lg);
}

.close-palette {
  display: grid;
  place-items: center;
  color: var(--text-secondary);
  border: 0;
  background: transparent;
  cursor: pointer;
}

.close-palette svg {
  display: none;
}

kbd {
  display: inline-flex;
  min-width: 24px;
  height: 22px;
  align-items: center;
  justify-content: center;
  padding: 0 6px;
  border: 1px solid var(--border-light);
  border-radius: 6px;
  background: var(--bg-hover);
  color: var(--text-secondary);
  font: 600 var(--font-size-meta) / 1 var(--font-sans);
  box-shadow: 0 1px 0 rgba(0, 0, 0, 0.08);
}

.palette-results {
  max-height: min(52vh, 480px);
  overflow-y: auto;
  padding: 10px;
}

.palette-heading {
  padding: 5px 10px 8px;
  color: var(--text-secondary);
  font-size: var(--font-size-meta);
  font-weight: 800;
  letter-spacing: 0.12em;
}

.palette-item {
  display: flex;
  width: 100%;
  align-items: center;
  gap: 13px;
  padding: 11px 12px;
  border: 0;
  border-radius: 13px;
  background: transparent;
  color: var(--text-primary);
  text-align: left;
  cursor: pointer;
}

.palette-item.selected {
  background: color-mix(in srgb, var(--accent, #667eea) 11%, var(--bg-hover));
}

.palette-item.disabled {
  cursor: not-allowed;
  opacity: 0.48;
}

.item-icon {
  display: grid;
  width: 38px;
  height: 38px;
  flex: 0 0 38px;
  place-items: center;
  border: 1px solid var(--border-light);
  border-radius: 11px;
  background: var(--bg-card);
  font-size: var(--font-size-heading);
}

.item-copy {
  min-width: 0;
  flex: 1;
  display: flex;
  flex-direction: column;
}

.item-copy strong {
  overflow: hidden;
  font-size: var(--font-size-body);
  text-overflow: ellipsis;
  white-space: pre;
}

.item-copy small {
  overflow: hidden;
  color: var(--text-secondary);
  font-size: var(--font-size-small);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.item-kind {
  color: var(--text-secondary);
  font-size: var(--font-size-meta);
}

.palette-empty {
  display: grid;
  min-height: 170px;
  place-items: center;
  align-content: center;
  gap: 6px;
  color: var(--text-secondary);
}

.palette-empty svg {
  color: var(--accent-text);
}

.palette-footer {
  display: flex;
  align-items: center;
  gap: 18px;
  padding: 11px 20px;
  border-top: 1px solid var(--border-light);
  color: var(--text-secondary);
  font-size: var(--font-size-meta);
}

.palette-footer span {
  display: flex;
  align-items: center;
  gap: 4px;
}

.palette-count {
  margin-left: auto;
}

.palette-enter-active,
.palette-leave-active {
  transition: opacity 0.18s ease;
}

.palette-enter-active .palette-panel,
.palette-leave-active .palette-panel {
  transition:
    transform 0.18s ease,
    opacity 0.18s ease;
}

.palette-enter-from,
.palette-leave-to {
  opacity: 0;
}

.palette-enter-from .palette-panel,
.palette-leave-to .palette-panel {
  transform: translateY(-14px) scale(0.98);
  opacity: 0;
}

@media (max-width: 640px), (pointer: coarse) {
  .palette-footer > span:not(.palette-count),
  .close-palette kbd {
    display: none;
  }

  .close-palette svg {
    display: block;
  }

  .close-palette {
    width: 36px;
    height: 36px;
  }
}

@media (max-width: 640px) {
  .palette-backdrop {
    padding: 10px;
  }

  .palette-results {
    max-height: calc(100dvh - 150px);
  }
}
</style>
