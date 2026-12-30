<script setup lang="ts">
import { ref, computed, reactive, nextTick, watch, onMounted, onBeforeUnmount, provide } from 'vue'
import { mainEntries, GROUPS, resolveEntry } from './catalog'
import {
  createNavigation,
  operationId,
  operationKey,
  toolItem,
  type SidebarItem,
} from './navigation'
import { formatChoiceFor } from './operations'
import { PINS } from './composables/usePins'
import { provideTextDrafts } from './composables/useTextDraft'
import { useRouter, useRoute } from 'vue-router'
import Drawer from '@/components/common/Drawer.vue'
// 外壳自身的侧栏列表保持同步：它和 dev-toolbox 一起进场，拆出去只会多一次请求
import { ArrowLeft, PanelLeft, Columns2, Rows2, Maximize2, Upload, X, Menu } from '@lucide/vue'
import ToolPane from './components/ToolPane.vue'
import { OPEN_TOOL, defaultTool, destinations, type ToolSeed } from './composables/useToolTab'
import { takeTransfer } from '@/lib/app-transfer'
import { useToast } from '@/composables/useToast'
import ToolList from './components/ToolList.vue'
import { loadLibrary, customOperations, presets } from './textLibrary'
import { REALTIME_KEY } from './composables/useRealtime'

defineOptions({ name: 'DevToolboxView' })

const router = useRouter()
const route = useRoute()
loadLibrary()
const { discard } = provideTextDrafts()

/* ---------- 全局「实时转换」开关 ---------- */
const REALTIME_STORE_KEY = 'dev-toolbox:realtime'
const realtimeEnabled = ref(localStorage.getItem(REALTIME_STORE_KEY) !== '0')
provide(REALTIME_KEY, realtimeEnabled)

watch(realtimeEnabled, (v) => localStorage.setItem(REALTIME_STORE_KEY, v ? '1' : '0'))

const ACTIVE_KEY = 'dev-toolbox:active'
const PIN_KEY = 'dev-toolbox:pinned'
const COLLAPSE_KEY = 'dev-toolbox:collapsed'

const collapsed = ref(false)
const layout = ref<'split' | 'stack' | 'focus'>('split')

const navigation = computed(() => createNavigation(presets.value, customOperations.value))
const current = ref(0)
let seq = 0
const tabs = ref<{ key: number; id: string; title: string; seed: ToolSeed; file?: boolean }[]>([])
const activeTab = computed(() => tabs.value.find((t) => t.key === current.value))
const activeId = computed(() => activeTab.value?.id || defaultTool)
const fileInput = ref<HTMLInputElement>()
const { addToast } = useToast()
const canImport = computed(() => destinations.some((d) => d.value === byId(activeId.value).tool.id))
const byId = (id: string) => resolveEntry(id) ?? resolveEntry(defaultTool)!
const highlightedId = computed(() => {
  const id = activeId.value
  return q.value || isPinned(id) ? id : byId(id).tool.id
})
async function importFiles(files: FileList | null) {
  if (!files?.length) return
  const id = activeId.value
  const plan = activeTab.value?.seed.plan
  if (!canImport.value || files.length > 10 || Array.from(files).some((f) => f.size > 512 * 1024)) {
    if (fileInput.value) fileInput.value.value = ''
    addToast('warning', '请选择不超过 10 个 512 KB 以内的文本文件')
    return
  }
  try {
    if (id === 'diff' && files.length === 2) {
      const [left, right] = Array.from(files)
      const [text, compare] = await Promise.all([left.text(), right.text()])
      selectTool(id, { seed: { text, compare }, name: left.name + ' ↔ ' + right.name })
      return
    }
    for (const file of Array.from(files))
      selectTool(byId(id).id, { seed: { text: await file.text(), plan }, name: file.name })
  } catch {
    addToast('error', '文件读取失败')
  } finally {
    if (fileInput.value) fileInput.value.value = ''
  }
}
function closeTab(key: number) {
  const i = tabs.value.findIndex((t) => t.key === key)
  if (i < 0) return
  tabs.value.splice(i, 1)
  if (key === current.value) {
    const t = tabs.value[Math.max(0, i - 1)]
    if (t) selectTool(t.id, { key: t.key })
    else selectTool(defaultTool)
  }
}
provide(OPEN_TOOL, (id, seed) => selectTool(id, { seed }))

function storedList(key: string): string[] {
  try {
    const data = JSON.parse(localStorage.getItem(key) || '[]')
    return Array.isArray(data) ? data.filter((id) => typeof id === 'string') : []
  } catch {
    return []
  }
}
const pinnedIds = ref(navigation.value.restorePins(storedList(PIN_KEY)))
provide(PINS, { has: isPinned, toggle: togglePin })
const collapsedGroups = reactive(new Set(storedList(COLLAPSE_KEY)))
const search = ref('')
const drawerOpen = ref(false)
const sidebar = ref<InstanceType<typeof ToolList>>()
const mobileList = ref<InstanceType<typeof ToolList>>()
const panes = ref<InstanceType<typeof ToolPane>[]>([])
const q = computed(() => search.value.trim())
const filteredTools = computed(() => navigation.value.search(q.value))
const sidebarSections = computed(() => {
  const sections: {
    key: string
    title: string
    items: SidebarItem[]
    collapsible?: boolean
    collapsed?: boolean
  }[] = []
  if (q.value) return [{ key: 'search', title: '搜索结果', items: filteredTools.value }]
  const pins = pinnedIds.value
  if (pins.length)
    sections.push({
      key: 'pins',
      title: '置顶',
      items: pins.map((id) => navigation.value.items.get(id)!),
    })
  for (const group of GROUPS) {
    const items = mainEntries.filter((e) => e.tool.group === group && !pins.includes(e.id))
    if (!items.length) continue
    const closed = collapsedGroups.has(group)
    sections.push({
      key: group,
      title: group,
      items: closed ? [] : items.map(toolItem),
      collapsible: true,
      collapsed: closed,
    })
  }
  return sections
})
function togglePin(id: string) {
  if (!navigation.value.items.has(id)) return
  if (isPinned(id)) pinnedIds.value = pinnedIds.value.filter((pin) => pin !== id)
  else pinnedIds.value.unshift(id)
  closeMenu()
}
function movePin(id: string, target: string) {
  const from = pinnedIds.value.indexOf(id),
    to = pinnedIds.value.indexOf(target)
  if (from < 0 || to < 0 || from === to) return
  pinnedIds.value.splice(from, 1)
  pinnedIds.value.splice(to, 0, id)
}
watch(
  pinnedIds,
  (ids) => {
    try {
      localStorage.setItem(PIN_KEY, JSON.stringify(ids))
    } catch {
      addToast('warning', '置顶未能保存')
    }
  },
  { deep: true, immediate: true },
)

// 置顶和标签只引用操作、预设的 ID。删除来源时，保留正在编辑的副本。
watch(navigation, (nav, previous) => {
  pinnedIds.value = nav.restorePins(pinnedIds.value)
  // 已关闭的标签也可能还有待保存的输入。
  for (const id of previous.items.keys()) {
    if (!nav.items.has(id)) discard(id)
  }
  for (const tab of tabs.value) {
    if (!tab.seed.preset && !tab.seed.operation) continue
    const item = nav.items.get(tab.id)
    if (item) tab.title = tabTitle(item.name, tab.key)
    else {
      tab.id = defaultTool
      tab.seed.operation = undefined
      tab.seed.direction = undefined
      tab.seed.preset = undefined
      tab.title += ' · 草稿'
      tab.seed.detached = true
      if (tab.key === current.value) selectTool(tab.id, { key: tab.key })
    }
  }
})

function routeTool() {
  const { tool, p, mode, preset, operation } = route.query
  const pipeline = tool === defaultTool && typeof p === 'string' ? p : undefined
  const stepwise = pipeline && mode === 'step' ? true : undefined
  let id = pipeline ? defaultTool : navigation.value.fromRoute(tool, operation, preset)
  if (!id && tool === defaultTool) {
    addToast('warning', preset ? '找不到预设' : '找不到操作')
    selectTool(defaultTool)
    return
  }
  const last = localStorage.getItem(ACTIVE_KEY)
  id ??= last && navigation.value.items.has(last) ? last : defaultTool
  if (
    activeTab.value?.id === id &&
    activeTab.value.seed.pipeline === pipeline &&
    activeTab.value.seed.stepwise === stepwise
  )
    return
  const transfer = id === 'json' || id === 'diff' ? takeTransfer(id) : undefined
  selectTool(id, { syncRoute: false, seed: transfer, pipeline, stepwise })
}
watch(
  () => [
    route.query.tool,
    route.query.p,
    route.query.mode,
    route.query.preset,
    route.query.operation,
  ],
  routeTool,
)
onMounted(() => {
  routeTool()
  document.addEventListener('click', closeMenu)
  document.addEventListener('keydown', onKey, true)
})
onBeforeUnmount(() => {
  document.removeEventListener('click', closeMenu)
  document.removeEventListener('keydown', onKey, true)
})
function tabTitle(base: string, currentKey?: number) {
  const titles = new Set(tabs.value.filter((t) => t.key !== currentKey).map((t) => t.title))
  let title = base
  for (let i = 2; titles.has(title); i++) title = base + ' · ' + i
  return title
}
function selectTool(
  id: string,
  opts: {
    syncRoute?: boolean
    seed?: ToolSeed
    key?: number
    name?: string
    pipeline?: string
    stepwise?: boolean
  } = {},
) {
  const item = navigation.value.items.get(id)
  if (!item) return
  const entry = byId(id)
  let tab = opts.seed
    ? undefined
    : tabs.value.find((t) =>
        opts.key
          ? t.key === opts.key
          : !t.seed.transient &&
            !t.seed.detached &&
            (t.id === id ||
              (entry.tool.views.length > 1 && byId(t.id).tool.id === entry.tool.id)) &&
            t.seed.pipeline === opts.pipeline &&
            t.seed.stepwise === opts.stepwise,
      )
  if (!tab) {
    tab = {
      key: ++seq,
      id,
      title: tabTitle(opts.name || item.name),
      file: !!opts.name,
      seed: {
        text: '',
        ...opts.seed,
        action: entry.id,
        plan:
          entry.id === 'text-transform'
            ? {
                steps:
                  opts.seed?.plan?.steps.map((step) => ({ ...step, id: crypto.randomUUID() })) ??
                  [],
                stepwise: !!opts.seed?.plan?.stepwise,
              }
            : undefined,
        pipeline: opts.pipeline,
        stepwise: opts.stepwise,
        preset: item.preset,
        operation: item.operation,
        direction: item.direction,
        transient: !!opts.seed,
      },
    }
    tabs.value.push(tab)
  } else if (tab.id !== id) {
    tab.id = id
    tab.seed.action = entry.id
    tab.seed.direction = item.direction
    if (!tab.file) tab.title = tabTitle(item.name, tab.key)
  }
  current.value = tab.key
  nextTick(() =>
    document
      .querySelector('.tool-tabs .selected')
      ?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' }),
  )
  localStorage.setItem(ACTIVE_KEY, id)
  if (opts.syncRoute !== false)
    router.replace({
      query: {
        ...route.query,
        tool: entry.id,
        p: tab.seed.pipeline,
        mode: tab.seed.stepwise ? 'step' : undefined,
        preset: tab.seed.preset,
        operation: item.operation && operationKey(item.operation, item.direction),
      },
    })
}

// 单独打开的格式转换可以原位换向，保留草稿，原方向的置顶项仍能打开正确的工具。
watch(
  () => {
    const seed = activeTab.value?.seed
    if (seed?.operation !== 'format' || seed.plan?.steps.length !== 1) return
    const step = seed.plan.steps[0]
    if (step.operation === 'format') return operationId('format', formatChoiceFor(step)?.direction)
  },
  (id) => {
    if (id && id !== activeId.value) selectTool(id, { key: current.value })
  },
)
function toggleCollapse(key: string) {
  if (collapsedGroups.has(key)) collapsedGroups.delete(key)
  else collapsedGroups.add(key)
  localStorage.setItem(COLLAPSE_KEY, JSON.stringify([...collapsedGroups]))
}

/* ---------- 右键置顶菜单 ---------- */
const menu = reactive<{ visible: boolean; x: number; y: number; toolId: string | null }>({
  visible: false,
  x: 0,
  y: 0,
  toolId: null,
})

function openMenu(e: MouseEvent, id: string) {
  e.preventDefault()
  menu.toolId = id
  menu.x = e.clientX
  menu.y = e.clientY
  menu.visible = true
}

function closeMenu() {
  menu.visible = false
  menu.toolId = null
}

function closeDrawer() {
  drawerOpen.value = false
}

async function onToolClick(id: string, keyboard: boolean) {
  selectTool(id)
  search.value = ''
  const drawer = drawerOpen.value
  closeDrawer()
  if (!keyboard) return
  await nextTick()
  // 等抽屉将焦点还给触发按钮，再移交给当前工具。
  if (drawer) await nextTick()
  panes.value.forEach((pane) => pane.focusIfActive())
}

function onKey(e: KeyboardEvent) {
  if (e.isComposing || e.defaultPrevented || e.repeat) return
  if (e.key === 'Escape' && menu.visible) {
    e.preventDefault()
    e.stopPropagation()
    return closeMenu()
  }
  if (
    (e.metaKey || e.ctrlKey) &&
    !e.altKey &&
    !e.shiftKey &&
    e.key.toLowerCase() === 'k' &&
    (drawerOpen.value || !document.querySelector('[aria-modal=true]'))
  ) {
    e.preventDefault()
    e.stopPropagation()
    const mobile = window.innerWidth <= 720
    if (mobile) drawerOpen.value = true
    else {
      collapsed.value = false
      if (layout.value === 'focus') layout.value = 'split'
    }
    nextTick(() => (mobile ? mobileList : sidebar).value?.focusSearch())
  }
}
function isPinned(id: string) {
  return pinnedIds.value.includes(id)
}
function setMenuPin() {
  if (menu.toolId) togglePin(menu.toolId)
}
function resetPins() {
  pinnedIds.value = []
  closeMenu()
}
</script>
<template>
  <div class="tb-app" :class="['layout-' + layout, { compact: collapsed || layout === 'focus' }]">
    <header class="tb-header">
      <button class="tb-menu-btn" aria-label="打开工具列表" @click="drawerOpen = true">
        <Menu :size="17" />
      </button>
      <button class="back-btn" aria-label="返回工作台" @click="router.push('/')">
        <ArrowLeft :size="17" />
      </button>
      <div class="tb-title"><h1>开发工具箱</h1></div>
      <button
        class="view-btn desk"
        aria-label="切换侧栏"
        :aria-pressed="collapsed"
        @click="collapsed = !collapsed"
      >
        <PanelLeft :size="16" />
      </button>
      <div class="tb-realtime">
        <input
          type="file"
          hidden
          ref="fileInput"
          multiple
          @change="importFiles(fileInput?.files ?? null)"
        />
        <button
          v-if="canImport"
          class="view-btn"
          aria-label="导入文本文件"
          title="导入文本文件"
          @click="fileInput?.click()"
        >
          <Upload :size="16" />
        </button>
        <div class="layouts desk">
          <button
            class="view-btn"
            title="左右分栏"
            aria-label="左右分栏"
            :aria-pressed="layout === 'split'"
            @click="layout = 'split'"
          >
            <Columns2 :size="16" />
          </button>
          <button
            class="view-btn"
            title="上下分栏"
            aria-label="上下分栏"
            :aria-pressed="layout === 'stack'"
            @click="layout = 'stack'"
          >
            <Rows2 :size="16" />
          </button>
          <button
            class="view-btn"
            title="专注"
            aria-label="专注"
            :aria-pressed="layout === 'focus'"
            @click="layout = layout === 'focus' ? 'split' : 'focus'"
          >
            <Maximize2 :size="16" />
          </button>
        </div>
      </div>
    </header>

    <div class="tb-body">
      <nav
        class="tb-sidebar vc-scrollbar vc-scrollbar--thin"
        aria-label="工具列表"
        @scroll="closeMenu"
      >
        <ToolList
          ref="sidebar"
          v-model:search="search"
          :sections="sidebarSections"
          :active-id="highlightedId"
          :pinned-ids="pinnedIds"
          :empty="!!(q && !filteredTools.length)"
          @pin="togglePin"
          @move="movePin"
          @select="onToolClick"
          @ctxmenu="openMenu"
          @toggle="toggleCollapse"
        />
      </nav>

      <main class="tb-content">
        <div class="tool-tabs">
          <div v-for="t in tabs" :key="t.key" :class="{ selected: t.key === current }">
            <button :aria-pressed="t.key === current" @click="selectTool(t.id, { key: t.key })">
              {{ t.title }}
            </button>
            <button :aria-label="'关闭 ' + t.title" @click="closeTab(t.key)">
              <X :size="13" />
            </button>
          </div>
        </div>
        <ToolPane
          v-for="t in tabs"
          :key="t.key"
          ref="panes"
          v-show="t.key === current"
          :active="t.key === current"
          :entry="byId(t.id)"
          :seed="t.seed"
          @select="selectTool($event, { key: t.key })"
          @dragover="canImport && $event.preventDefault()"
          @drop="
            (event: DragEvent) => {
              if (canImport && event.dataTransfer?.files.length) {
                event.preventDefault()
                importFiles(event.dataTransfer.files)
              }
            }
          "
        />
      </main>
    </div>

    <!-- 移动端抽屉：与桌面侧栏共用 ToolList -->
    <Drawer :open="drawerOpen" aria-label="工具列表" @close="closeDrawer">
      <ToolList
        ref="mobileList"
        v-model:search="search"
        :sections="sidebarSections"
        :active-id="highlightedId"
        :pinned-ids="pinnedIds"
        :empty="!!(q && !filteredTools.length)"
        @pin="togglePin"
        @move="movePin"
        @select="onToolClick"
        @ctxmenu="openMenu"
        @toggle="toggleCollapse"
      />
    </Drawer>

    <!-- 右键菜单 -->
    <div
      v-if="menu.visible"
      class="tb-ctx-menu"
      :style="{ left: menu.x + 'px', top: menu.y + 'px' }"
      @click.stop
    >
      <button
        class="tb-ctx-item"
        :disabled="menu.toolId ? isPinned(menu.toolId) : true"
        @click="setMenuPin"
      >
        置顶
      </button>
      <button
        class="tb-ctx-item"
        :disabled="menu.toolId ? !isPinned(menu.toolId) : true"
        @click="setMenuPin"
      >
        取消置顶
      </button>
      <div class="tb-ctx-sep"></div>
      <button class="tb-ctx-item" @click="resetPins">重置置顶</button>
    </div>
  </div>
</template>

<style scoped>
.tb-app {
  height: 100%;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  color: var(--text-body);
}
.tb-header {
  display: flex;
  align-items: center;
  gap: 1rem;
  padding: 1.25rem 1.5rem 1rem;
  border-bottom: 1px solid var(--border-light);
}
.tb-title h1 {
  margin: 0;
  font-size: var(--font-size-4xl);
  color: var(--text-primary);
}
.tb-sub {
  margin: 0.25rem 0 0;
  font-size: var(--font-size-control);
  color: var(--text-muted);
}
.back-btn {
  background: var(--bg-subtle);
  color: var(--text-secondary);
  border: 1px solid var(--border-light);
  padding: 0.4rem 0.85rem;
  border-radius: var(--radius-sm);
  cursor: pointer;
  white-space: nowrap;
}
.back-btn:hover {
  color: var(--text-primary);
}
.back-label {
  display: inline;
}
.tb-menu-btn {
  display: none;
  align-items: center;
  justify-content: center;
  width: 38px;
  height: 38px;
  flex: none;
  border: 1px solid var(--border-light);
  background: var(--bg-subtle);
  color: var(--text-secondary);
  border-radius: var(--radius-sm);
  cursor: pointer;
  font-size: var(--font-size-heading);
  line-height: 1;
}
.tb-menu-btn:hover {
  color: var(--text-primary);
}

/* 全局「实时转换」开关 */
.tb-realtime {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 0.75rem;
}
.tb-body {
  flex: 1;
  display: flex;
  min-height: 0;
}
.tb-sidebar {
  width: 240px;
  flex-shrink: 0;
  border-right: 1px solid var(--border-light);
  padding: 0.6rem 0.6rem 1rem;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
}
.tb-content {
  flex: 1;
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
}
/* 让直接子组件（各工具根节点）填充内容区，避免由 flex 撑出的高度上 height:100% 塌陷留白 */
.tb-content > :deep(*) {
  flex: 1 1 auto;
  min-height: 0;
  min-width: 0;
}

/* 右键菜单 */
.tb-ctx-menu {
  position: fixed;
  z-index: 1000;
  min-width: 132px;
  background: var(--bg-card);
  border: 1px solid var(--border-light);
  border-radius: var(--radius-sm);
  box-shadow: var(--shadow-md, var(--shadow-sm));
  padding: 0.3rem;
}
.tb-ctx-item {
  display: block;
  width: 100%;
  text-align: left;
  padding: 0.45rem 0.7rem;
  border: none;
  background: transparent;
  color: var(--text-body);
  cursor: pointer;
  border-radius: var(--radius-xs);
  font-size: var(--font-size-body);
}
.tb-ctx-item:hover:not(:disabled) {
  background: var(--bg-subtle);
  color: var(--text-primary);
}
.tb-ctx-item:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}
.tb-ctx-sep {
  height: 1px;
  margin: 0.25rem 0.3rem;
  background: var(--border-light);
}

@media (max-width: 720px) {
  /* 顶栏：换行紧凑、隐藏副标题与「返回」文字、显示汉堡按钮 */
  .tb-header {
    flex-wrap: wrap;
    gap: 0.5rem 0.75rem;
    padding: 0.8rem 1rem 0.7rem;
  }
  .tb-menu-btn {
    display: inline-flex;
  }
  .back-btn {
    padding: 0.4rem 0.6rem;
  }
  .back-label {
    display: none;
  }
  .tb-title {
    flex: 1;
    min-width: 0;
  }
  .tb-title h1 {
    font-size: var(--font-size-title-lg);
  }
  .tb-sub {
    display: none;
  }
  .tb-realtime {
    margin-left: 0;
    gap: 0.4rem;
  }

  /* 侧边栏改为抽屉：隐藏桌面 nav，改用 Drawer */
  .tb-sidebar {
    display: none;
  }
}

@media (max-width: 420px) {
  /* 极窄屏：实时开关只留开关本身，省空间 */
  .rt-text {
    display: none;
  }
}

.tb-header {
  background: var(--bg-card);
  padding: 12px 18px;
  gap: 10px;
}
.tb-title h1 {
  font-size: var(--font-size-heading);
}
.tb-sidebar {
  background: var(--bg-card);
  width: 236px;
  padding: 14px 10px;
}
.tb-sidebar :deep(.tb-row) {
  flex-shrink: 0;
}
.compact .tb-sidebar {
  display: none;
}
.tb-content .tool-tabs {
  background: var(--bg-card);
  display: flex;
  align-items: stretch;
  gap: 3px;
  overflow-x: auto;
  flex: 0 0 auto;
  border-bottom: 1px solid var(--border-light);
  padding: 4px 10px 0;
}
.tool-tabs > div,
.layouts,
.tb-header .back-btn,
.view-btn {
  display: flex;
  align-items: center;
}
.tool-tabs > div {
  border-bottom: 2px solid transparent;
  padding: 3px;
  border-radius: 7px 7px 0 0;
}
.tool-tabs .selected {
  color: var(--accent-text);
  border-color: var(--accent);
  background: var(--accent-bg);
}
.tool-tabs button,
.view-btn {
  border: 0;
  cursor: pointer;
  background: transparent;
  padding: 7px;
  color: inherit;
  font-size: var(--font-size-body);
  max-width: 210px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  border-radius: 7px;
}
.view-btn[aria-pressed='true'],
.view-btn:hover,
.tool-tabs button:hover {
  color: var(--accent-text);
  background: var(--accent-bg);
}
.layouts {
  border: 1px solid var(--border-light);
  border-radius: 9px;
  padding: 2px;
}
.tool-pane {
  display: flex;
  flex-direction: column;
  overflow: auto;
}

.tool-pane :deep(.toolbar) {
  flex-wrap: wrap;
  gap: 8px;
}
.tool-pane :deep(.tb-group) {
  flex-wrap: wrap;
}
.tool-pane :deep(.seg button.active) {
  background: var(--accent-bg);
  color: var(--accent-text);
}
.tool-pane :deep(.card) {
  border-radius: 14px;
  box-shadow: var(--shadow-sm);
}
.tool-pane :deep(.toolbar .btn.primary) {
  background: var(--accent);
  color: var(--accent-contrast);
}
.layout-stack .tool-pane :deep(.grid),
.layout-focus .tool-pane :deep(.grid) {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  grid-template-rows: repeat(2, minmax(240px, 1fr));
  overflow: auto;
}
@media (max-width: 720px) {
  .desk {
    display: none;
  }
  .tb-header {
    padding: 10px;
  }
  .tb-title h1 {
    font-size: var(--font-size-title);
  }
  .tb-header .view-btn {
    padding: 4px;
  }
  .tool-pane :deep(.grid) {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
