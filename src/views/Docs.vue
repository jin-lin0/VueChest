<script setup lang="ts">
import {
  computed,
  defineAsyncComponent,
  ref,
  watch,
  onMounted,
  onUnmounted,
  nextTick,
  reactive,
  provide,
  shallowRef,
} from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Pencil } from '@lucide/vue'
import { containsId, flattenDocs, folderIdsOfSections } from '../docs/tree'
import type { DocItem, DocSection } from '../docs/types'
import { isFolder } from '../docs/types'
import {
  docEditLocation,
  isDocCollection,
  docLocation,
  docSections,
  fetchDocCatalog,
  type DocCollection,
} from '@/docs/api'
import { useDocEntries, visibilityLabels } from '@/docs/access'
import { listenForDocChanges } from '@/docs/changes'
import { useTheme } from '../composables/useTheme'
import { renderMarkdown, extractToc } from '@/lib/markdown'
import '@/styles/markdown-editor-typography.css'
import type { SelectOption } from '@/components/common/CustomSelect.vue'
import CustomSelect from '@/components/common/CustomSelect.vue'
import DocNavTree, { DOC_EXPANDED_KEY } from '@/components/DocNavTree.vue'
import { readerColorSettings, titleColor } from '@/docs/visibilityColors'
import DocSearch from '@/components/DocSearch.vue'
import SettingRow from '@/components/common/SettingRow.vue'
import { useAuthStore } from '@/stores'
import { getStorage, setStorage } from '@/lib/storage'
import { STORAGE_KEYS } from '@/config/storage-keys'

defineOptions({ name: 'DocsCenter' })

const SettingsModal = defineAsyncComponent(() => import('@/components/common/SettingsModal.vue'))
const DonatePanel = defineAsyncComponent(() => import('@/components/business/DonatePanel.vue'))
const DonorsWall = defineAsyncComponent(() => import('@/components/business/DonorsWall.vue'))

const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()
const { isDark, toggleTheme } = useTheme()

const contentRef = ref<HTMLElement | null>(null)
// 真正的滚动容器是 .app-main（App.vue 中 overflow-y:auto），不是 window
const scroller = ref<HTMLElement | null>(null)

// ---- 侧边栏文件夹展开状态：提升到 Docs.vue 统一管理（共享响应式表） ----
const expandedMap = reactive<Record<string, boolean>>({})
provide(DOC_EXPANDED_KEY, expandedMap)

type DocTab = DocCollection
type FolderDepthPreference = 'active' | '1' | '2' | '3' | 'all'

type FolderDepthSettings = Record<DocTab, FolderDepthPreference>
const validFolderDepths = new Set<FolderDepthPreference>(['active', '1', '2', '3', 'all'])
const folderDepthSettings = reactive<FolderDepthSettings>({
  ...getStorage<FolderDepthSettings>(STORAGE_KEYS.DOCS_FOLDER_DEPTH),
})
function folderDepthFor(tab: DocTab): FolderDepthPreference {
  const depth = folderDepthSettings[tab]
  return depth && validFolderDepths.has(depth) ? depth : tab === 'help' ? 'all' : '1'
}
const folderDepthOptions: SelectOption[] = [
  { value: 'active', label: '仅当前路径', icon: '↳' },
  { value: '1', label: '一级目录', icon: '1' },
  { value: '2', label: '二级目录', icon: '2' },
  { value: '3', label: '三级目录', icon: '3' },
  { value: 'all', label: '全部层级', icon: '∞' },
]
const settingsOpen = ref(false)
const DocumentColorSettings = defineAsyncComponent(
  () => import('@/components/DocumentColorSettings.vue'),
)
const colorSettings = reactive(readerColorSettings())
watch(colorSettings, (settings) => setStorage(STORAGE_KEYS.DOCS_READER_COLORS, { ...settings }))
const titleColors = computed(() => (colorSettings.enabled ? colorSettings.colors : undefined))

interface FolderContextMenuState {
  node: DocItem
  x: number
  y: number
}

const folderContextMenu = ref<FolderContextMenuState | null>(null)

function openFolderContextMenu(payload: FolderContextMenuState) {
  const menuWidth = 224
  const menuHeight = 116
  const viewportPadding = 8
  folderContextMenu.value = {
    node: payload.node,
    x: Math.max(
      viewportPadding,
      Math.min(payload.x, window.innerWidth - menuWidth - viewportPadding),
    ),
    y: Math.max(
      viewportPadding,
      Math.min(payload.y, window.innerHeight - menuHeight - viewportPadding),
    ),
  }
}

function closeFolderContextMenu() {
  folderContextMenu.value = null
}

function setFolderTreeOpen(node: DocItem, open: boolean) {
  if (!isFolder(node)) return
  expandedMap[node.id] = open
  node.children?.forEach((child) => setFolderTreeOpen(child, open))
}

function expandContextFolder() {
  if (folderContextMenu.value) setFolderTreeOpen(folderContextMenu.value.node, true)
  closeFolderContextMenu()
}

function collapseContextFolder() {
  if (folderContextMenu.value) setFolderTreeOpen(folderContextMenu.value.node, false)
  closeFolderContextMenu()
}

function onWindowKeydown(event: KeyboardEvent) {
  if (event.key !== 'Escape') return
  if (folderContextMenu.value) closeFolderContextMenu()
  else tocOpen.value = false
}

// 当前 Tab 下所有文件夹 id（含 section 主文件夹与嵌套子目录）
function allFolderIds(): string[] {
  return folderIdsOfSections(currentSections.value)
}
// 仅打开「包含激活文档」的文件夹路径；不动其它文件夹的状态（修复：切文档时其它文件夹被收起）
function ensureAncestorsOpen(active: string) {
  currentSections.value.forEach((s) => {
    // 激活文档在本 section 内时，展开该主文件夹
    if (containsId(s.items, active)) expandedMap[s.id] = true
    const walk = (list: DocItem[]) =>
      list.forEach((n) => {
        if (n.children?.length) {
          if (containsId(n.children, active)) expandedMap[n.id] = true
          walk(n.children)
        }
      })
    walk(s.items)
  })
}
// 全量展开 / 收起。默认仅展开激活路径，用户主动打开的其它目录保持不变。
const allFoldersOpen = computed(() => {
  const ids = allFolderIds()
  return ids.length > 0 && ids.every((id) => expandedMap[id] === true)
})
function toggleAllFolders() {
  const open = !allFoldersOpen.value
  allFolderIds().forEach((id) => (expandedMap[id] = open))
  if (!open && activeDoc.value) ensureAncestorsOpen(activeDoc.value.id)
}

// 移动端目录抽屉开关
const tocOpen = ref(false)

// ---- 文档入口 ----
const { entries, error: entryError, reload: reloadEntries } = useDocEntries(authStore)
const available = computed(() => entries.value?.collections ?? [])
const sections = shallowRef<Partial<Record<DocTab, DocSection[]>>>({})
const catalogLoading = ref(true)
const catalogError = ref('')
const catalogRevision = reactive<Record<DocTab, number>>({})
const loadedRevision: Record<DocTab, number> = {}
function invalidateCatalog(tab: DocTab) {
  catalogRevision[tab] = (catalogRevision[tab] ?? 0) + 1
}
const activeTab = computed<DocTab>(() => {
  if (isDocCollection(route.query.tab)) return route.query.tab
  if (route.query.doc) return 'help'
  return available.value[0]?.id ?? 'help'
})
const activeEntry = computed(() => available.value.find(({ id }) => id === activeTab.value))
const canEnter = computed(() => !!activeEntry.value)
const entryOptions = computed(() =>
  available.value.map(({ id, name }) => ({ value: id, label: name })),
)
const useEntryPicker = computed(
  () => available.value.length > 2 || available.value.some(({ name }) => name.length > 5),
)
const currentSections = computed(() => sectionsOf(activeTab.value))
const currentAllDocs = computed(() => flattenDocs(currentSections.value.flatMap((s) => s.items)))
const initializedFolderDefaults = new Set<DocTab>()

function folderDepthLimit(preference: FolderDepthPreference): number | 'all' {
  if (preference === 'all') return 'all'
  if (preference === 'active') return 0
  return Number(preference)
}

function sectionsOf(tab: DocTab): DocSection[] {
  return sections.value[tab] ?? []
}

function applyFolderDepth(tab: DocTab) {
  const sections = sectionsOf(tab)
  if (!sections.length) return false

  folderIdsOfSections(sections).forEach((id) => (expandedMap[id] = false))
  folderIdsOfSections(sections, folderDepthLimit(folderDepthFor(tab))).forEach(
    (id) => (expandedMap[id] = true),
  )
  if (activeTab.value === tab && activeDoc.value?.id) ensureAncestorsOpen(activeDoc.value.id)
  return true
}

function initializeFolderDefaults(tab: DocTab) {
  if (initializedFolderDefaults.has(tab)) return
  if (applyFolderDepth(tab)) initializedFolderDefaults.add(tab)
}

function updateFolderDepth(tab: DocTab, value: string | number) {
  const preference = String(value) as FolderDepthPreference
  if (!validFolderDepths.has(preference)) return
  folderDepthSettings[tab] = preference
  setStorage(STORAGE_KEYS.DOCS_FOLDER_DEPTH, { ...folderDepthSettings })

  if (activeTab.value === tab) {
    applyFolderDepth(tab)
    initializedFolderDefaults.add(tab)
  } else {
    initializedFolderDefaults.delete(tab)
  }
}

function selectTab(tab: string | number | null) {
  if (isDocCollection(tab)) navigateDoc(tab)
}

const activeDoc = computed(() => {
  const hasBody = (doc: DocItem) => Boolean(doc.content || doc.loadContent)
  const id = route.query.doc
  return id
    ? currentAllDocs.value.find((doc) => doc.id === id && hasBody(doc))
    : currentAllDocs.value.find(hasBody)
})

const activeTitleColor = computed(() => titleColor(activeDoc.value?.visibility, titleColors.value))
const activeContent = ref('')
const docLoading = ref(false)
const docLoadError = ref('')
const docRetry = ref(0)

const html = computed(() => {
  if (!activeContent.value) return ''
  return renderMarkdown(activeContent.value, { tocLevels: [2, 3] })
})

// ---- 本页目录（TOC）：从二级/三级标题提取 ----
const toc = computed(() => (activeContent.value ? extractToc(activeContent.value, [2, 3]) : []))
const activeHeading = ref('')

function scrollToHeading(id: string) {
  const el = headingEls.find((heading) => heading.id === id)
  if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

function selectHeading(id: string) {
  tocOpen.value = false
  if (route.hash === '#' + id) scrollToHeading(id)
  else void router.replace(docLocation(activeTab.value, activeDoc.value?.id, id))
}

let headingEls: HTMLElement[] = []
const headingOffset = 88
function readingPosition() {
  const el = headingEls.find((heading) => heading.id === activeHeading.value)
  if (!el) return
  const top = el.getBoundingClientRect().top
  if (top <= headingOffset) return { id: el.id, text: el.textContent, top }
}

function collectHeadings(position?: ReturnType<typeof readingPosition>) {
  const root = contentRef.value
  headingEls = root ? (Array.from(root.querySelectorAll('h2, h3')) as HTMLElement[]) : []
  if (position && scroller.value) {
    // 插入新标题可能改变顺序锚点，优先找回同名小节。
    const indexed = headingEls.find((el) => el.id === position.id)
    const anchor =
      indexed?.textContent === position.text
        ? indexed
        : (headingEls.find((el) => el.textContent === position.text) ?? indexed)
    if (anchor) scroller.value.scrollTop += anchor.getBoundingClientRect().top - position.top
  }
  onScroll()
}
function onScroll() {
  if (!headingEls.length) return
  let current = headingEls[0].id
  for (const el of headingEls) {
    if (el.getBoundingClientRect().top <= headingOffset) current = el.id
    else break
  }
  activeHeading.value = current
}

watch(
  [activeTab, () => activeDoc.value?.id, () => activeDoc.value?.version, docRetry],
  async ([tab, id], [previousTab, previousId], onCleanup) => {
    const doc = activeDoc.value
    // 另一标签页保存时保留正文和滚动位置，不重新跳回最初打开的锚点。
    const refreshing = id === previousId && tab === previousTab && !!activeContent.value
    closeFolderContextMenu()
    if (!refreshing) {
      headingEls = []
      activeHeading.value = ''
      activeContent.value = ''
    }
    docLoadError.value = ''
    docLoading.value = Boolean(doc) && !refreshing
    if (!doc) return
    const controller = new AbortController()
    onCleanup(() => controller.abort())
    ensureAncestorsOpen(doc.id)
    let content: string
    try {
      content = doc.content ?? (await doc.loadContent?.(controller.signal)) ?? ''
      if (controller.signal.aborted) return
    } catch (error) {
      if (controller.signal.aborted) return
      headingEls = []
      activeContent.value = ''
      docLoadError.value = error instanceof Error ? error.message : '文档加载失败'
      return
    } finally {
      if (!controller.signal.aborted) docLoading.value = false
    }
    const position = refreshing ? readingPosition() : undefined
    activeContent.value = content
    await nextTick()
    if (controller.signal.aborted) return
    collectHeadings(position)
    if (!refreshing && route.hash) scrollToHeading(route.hash.slice(1))
  },
  { immediate: true },
)
// 两个目录都可能含超管文档，切换身份时不能复用之前的目录和正文。
watch(
  entries,
  () => {
    sections.value = {}
    initializedFolderDefaults.clear()
  },
  { flush: 'sync' },
)
watch(
  [activeTab, () => catalogRevision[activeTab.value] ?? 0, entries, entryError],
  async ([tab, revision], _, onCleanup) => {
    const controller = new AbortController()
    onCleanup(() => controller.abort())
    catalogError.value = entryError.value
    if (!canEnter.value) {
      catalogLoading.value = !entries.value && !entryError.value
      if (entries.value) catalogError.value = '入口不存在或无权访问'
      return
    }
    catalogLoading.value = !sections.value[tab]
    try {
      if (!sections.value[tab] || revision !== loadedRevision[tab]) {
        const catalog = await fetchDocCatalog(tab, controller.signal)
        if (controller.signal.aborted) return
        sections.value = { ...sections.value, [tab]: docSections(tab, catalog) }
        loadedRevision[tab] = revision
      }
      initializeFolderDefaults(tab)
      if (activeDoc.value?.id) ensureAncestorsOpen(activeDoc.value.id)
    } catch (error) {
      if (!controller.signal.aborted) {
        catalogError.value = error instanceof Error ? error.message : '文档目录加载失败'
      }
    } finally {
      if (!controller.signal.aborted) catalogLoading.value = false
    }
  },
  { immediate: true },
)
watch(
  () => route.hash,
  (hash) => {
    if (hash && activeContent.value) scrollToHeading(hash.slice(1))
  },
  { flush: 'post' },
)
const stopListening = listenForDocChanges((tab) => {
  if (tab !== 'entries') invalidateCatalog(tab)
})
onUnmounted(stopListening)
onMounted(() => {
  // 帮助中心默认全开；知识库默认只开一级分类，再补开当前文档所在路径。
  initializeFolderDefaults(activeTab.value)
  ensureAncestorsOpen(activeDoc.value?.id ?? '')
  // 挂到真正的滚动容器 .app-main（而非 window）
  scroller.value = document.querySelector('.app-main')
  scroller.value?.addEventListener('scroll', onScroll, { passive: true })
  window.addEventListener('keydown', onWindowKeydown)
  nextTick(collectHeadings)
})
onUnmounted(() => {
  scroller.value?.removeEventListener('scroll', onScroll)
  window.removeEventListener('keydown', onWindowKeydown)
})

function navigateDoc(tab: DocTab, id?: string) {
  router.push(docLocation(tab, id))
  nextTick(() => scroller.value?.scrollTo({ top: 0 }))
  tocOpen.value = false
}

function selectDoc(id: string) {
  navigateDoc(activeTab.value, id)
}

function onContentClick(event: MouseEvent) {
  if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
    return
  const anchor = (event.target as Element).closest('a')
  const href = anchor?.getAttribute('href')
  if (!href?.startsWith('/docs?') || anchor?.target || anchor?.hasAttribute('download')) return
  event.preventDefault()
  if (route.hash && router.resolve(href).fullPath === route.fullPath) {
    scrollToHeading(route.hash.slice(1))
    return
  }
  void router.push(href).then(() => {
    if (!route.hash) scroller.value?.scrollTo({ top: 0 })
  })
  tocOpen.value = false
}
</script>

<template>
  <div class="docs-page">
    <header class="docs-header">
      <div class="docs-header-left">
        <button class="docs-back" @click="router.push('/')" title="返回首页" aria-label="返回首页">
          <svg
            class="docs-back-icon"
            viewBox="0 0 24 24"
            width="18"
            height="18"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <line x1="19" y1="12" x2="5" y2="12" />
            <polyline points="12 19 5 12 12 5" />
          </svg>
        </button>
        <button class="docs-toc-toggle" @click="tocOpen = true" title="目录" aria-label="打开目录">
          <svg
            class="docs-toc-icon"
            viewBox="0 0 24 24"
            width="18"
            height="18"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <line x1="3" y1="6" x2="21" y2="6" />
            <line x1="3" y1="12" x2="21" y2="12" />
            <line x1="3" y1="18" x2="21" y2="18" />
          </svg>
        </button>
        <div class="docs-brand" @click="router.push('/')">
          <span class="docs-logo">⚡</span>
          <span class="docs-title">VueChest 文档中心</span>
        </div>
      </div>
      <CustomSelect
        v-if="useEntryPicker"
        :model-value="activeEntry?.id ?? null"
        :options="entryOptions"
        :searchable="available.length > 6"
        aria-label="文档入口"
        placeholder="选择文档入口"
        width="clamp(100px, calc(100vw - 244px), 186px)"
        size="sm"
        @update:model-value="selectTab"
      />
      <nav v-else class="docs-tabs">
        <button
          v-for="{ id, name } in available"
          :title="name"
          :key="id"
          class="docs-tab"
          :class="{ active: activeTab === id }"
          @click="selectTab(id)"
        >
          {{ name }}
        </button>
      </nav>
      <div class="docs-header-actions">
        <RouterLink
          v-if="authStore.isAdmin && activeDoc && !docLoading && !catalogError && !docLoadError"
          class="docs-edit"
          :to="docEditLocation(activeTab, activeDoc.id)"
          target="_blank"
          rel="noopener"
          title="在后台编辑文档"
          :aria-label="`编辑「${activeDoc.title}」（新标签页）`"
        >
          <Pencil :size="16" aria-hidden="true" />
          <span>编辑</span>
        </RouterLink>
        <button
          class="docs-theme"
          @click="toggleTheme"
          :title="isDark ? '切换到亮色模式' : '切换到暗色模式'"
        >
          {{ isDark ? '☀️' : '🌙' }}
        </button>
        <button
          class="docs-settings"
          type="button"
          title="目录设置"
          aria-label="打开目录设置"
          @click="settingsOpen = true"
        >
          <svg
            viewBox="0 0 24 24"
            width="17"
            height="17"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="3" />
            <path
              d="M19.4 15a1.7 1.7 0 0 0 .34 1.88l.06.06-2.83 2.83-.06-.06a1.7 1.7 0 0 0-1.88-.34 1.7 1.7 0 0 0-1.03 1.56V21h-4v-.08A1.7 1.7 0 0 0 8.97 19.4a1.7 1.7 0 0 0-1.88.34l-.06.06-2.83-2.83.06-.06A1.7 1.7 0 0 0 4.6 15a1.7 1.7 0 0 0-1.52-1H3v-4h.08A1.7 1.7 0 0 0 4.6 8.97a1.7 1.7 0 0 0-.34-1.88l-.06-.06L7.03 4.2l.06.06a1.7 1.7 0 0 0 1.88.34H9A1.7 1.7 0 0 0 10 3.08V3h4v.08A1.7 1.7 0 0 0 15.03 4.6a1.7 1.7 0 0 0 1.88-.34l.06-.06 2.83 2.83-.06.06a1.7 1.7 0 0 0-.34 1.88V9A1.7 1.7 0 0 0 20.92 10H21v4h-.08A1.7 1.7 0 0 0 19.4 15Z"
            />
          </svg>
        </button>
      </div>
    </header>

    <SettingsModal v-if="settingsOpen" v-model:open="settingsOpen" title="目录设置" :width="440">
      <section v-if="entries?.levels?.length">
        <SettingRow v-model="colorSettings.enabled" label="颜色区分文档权限" />
        <DocumentColorSettings
          v-if="colorSettings.enabled"
          v-model="colorSettings.colors"
          :levels="entries.levels"
        />
      </section>
      <section>
        <h3>默认展开层级</h3>
        <SettingRow v-for="{ id, name } in available" :key="id" :label="name">
          <CustomSelect
            :model-value="folderDepthFor(id)"
            :options="folderDepthOptions"
            :aria-label="name + '默认展开层级'"
            size="sm"
            width="min(164px, 48vw)"
            @change="updateFolderDepth(id, $event)"
          />
        </SettingRow>
      </section>
    </SettingsModal>

    <div class="docs-drawer-backdrop" :class="{ open: tocOpen }" @click="tocOpen = false"></div>

    <div
      v-if="folderContextMenu"
      class="docs-context-backdrop"
      @pointerdown="closeFolderContextMenu"
      @contextmenu.prevent="closeFolderContextMenu"
    ></div>
    <div
      v-if="folderContextMenu"
      class="docs-context-menu"
      role="menu"
      aria-label="目录操作"
      :style="{ left: `${folderContextMenu.x}px`, top: `${folderContextMenu.y}px` }"
      @pointerdown.stop
      @contextmenu.prevent
    >
      <button type="button" role="menuitem" @click="expandContextFolder">
        <span class="docs-context-icon" aria-hidden="true">⇊</span>
        <span class="docs-context-copy">
          <strong>展开全部层级</strong>
          <small>当前目录及其所有子目录</small>
        </span>
      </button>
      <button type="button" role="menuitem" @click="collapseContextFolder">
        <span class="docs-context-icon" aria-hidden="true">⇈</span>
        <span class="docs-context-copy">
          <strong>收起全部层级</strong>
          <small>当前目录及其所有子目录</small>
        </span>
      </button>
    </div>

    <div class="docs-body">
      <aside class="docs-sidebar" :class="{ 'is-open': tocOpen }">
        <div class="docs-drawer-header">
          <span>目录</span>
          <button class="docs-drawer-close" @click="tocOpen = false" aria-label="关闭目录">
            ✕
          </button>
        </div>
        <DocSearch
          v-if="currentSections.length"
          :key="activeTab"
          :sections="currentSections"
          :visibility-colors="titleColors"
          :headings="toc"
          @select="selectDoc"
          @heading="selectHeading"
        >
          <nav :aria-label="(activeEntry?.name ?? '') + '目录'">
            <section v-for="section in currentSections" :key="section.id" class="docs-nav-section">
              <!-- 每个 section 本身作为可折叠的主文件夹；展开后才是里面的子目录/文档 -->
              <DocNavTree
                :nodes="[{ id: section.id, title: section.title, children: section.items }]"
                :active-id="activeDoc?.id ?? ''"
                :visibility-colors="titleColors"
                @select="selectDoc"
                @folder-contextmenu="openFolderContextMenu"
              />
            </section>
          </nav>
          <button
            class="docs-header-btn docs-fab"
            @click="toggleAllFolders"
            :title="allFoldersOpen ? '收起全部目录' : '展开全部目录'"
            :aria-label="allFoldersOpen ? '收起全部目录' : '展开全部目录'"
          >
            <svg
              v-if="allFoldersOpen"
              viewBox="0 0 24 24"
              width="16"
              height="16"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <polyline points="7 11 12 6 17 11" />
              <polyline points="7 18 12 13 17 18" />
            </svg>
            <svg
              v-else
              viewBox="0 0 24 24"
              width="16"
              height="16"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <polyline points="7 13 12 18 17 13" />
              <polyline points="7 6 12 11 17 6" />
            </svg>
          </button>
        </DocSearch>
      </aside>

      <main class="docs-content-wrap">
        <DonatePanel
          v-if="activeDoc?.id === 'site-donate'"
          :show-wall="false"
          class="docs-donate"
        />

        <div v-if="catalogLoading || docLoading" class="docs-loading" role="status">
          <span></span><strong>正在加载文档</strong>
        </div>
        <div v-else-if="catalogError" class="docs-loading error" role="alert">
          <strong>{{ catalogError }}</strong>
          <button
            type="button"
            class="docs-header-btn"
            @click="canEnter ? invalidateCatalog(activeTab) : reloadEntries()"
          >
            重试
          </button>
        </div>
        <div v-else-if="docLoadError" class="docs-loading error" role="alert">
          <strong>{{ docLoadError }}</strong>
          <button type="button" class="docs-header-btn" @click="docRetry++">重试</button>
        </div>
        <div v-else-if="!activeDoc" class="docs-loading" role="status">
          <strong>{{ route.query.doc ? '文档不存在' : '暂无文档' }}</strong>
          <button
            v-if="route.query.doc"
            type="button"
            class="docs-header-btn"
            @click="selectTab(activeTab)"
          >
            返回目录
          </button>
        </div>
        <article
          v-else
          class="docs-content"
          ref="contentRef"
          @click="onContentClick"
          :class="{ 'colored-title': activeTitleColor }"
          :aria-label="
            activeDoc.visibility
              ? activeDoc.title + ' · ' + visibilityLabels[activeDoc.visibility]
              : activeDoc.title
          "
          :style="{ '--doc-heading-color': activeTitleColor }"
        >
          <h1 v-if="!/^<h1[\s>]/i.test(html.trimStart())">{{ activeDoc.title }}</h1>
          <div v-html="html"></div>
        </article>

        <DonorsWall v-if="activeDoc?.id === 'site-donate'" class="docs-donate" />
      </main>

      <!-- 本页目录（右侧大纲） -->
      <aside v-if="toc.length" class="docs-toc">
        <div class="docs-toc-inner">
          <h4 class="docs-toc-title">本页目录</h4>
          <ul class="docs-toc-list">
            <li
              v-for="item in toc"
              :key="item.id"
              class="docs-toc-item"
              :class="[`lv-${item.depth}`, { active: item.id === activeHeading }]"
            >
              <RouterLink
                class="docs-toc-link"
                :to="docLocation(activeTab, activeDoc?.id, item.id)"
                replace
                :aria-current="item.id === activeHeading ? 'location' : undefined"
                @click="route.hash === '#' + item.id && scrollToHeading(item.id)"
              >
                {{ item.text }}
              </RouterLink>
            </li>
          </ul>
        </div>
      </aside>
    </div>
  </div>
</template>

<style scoped>
.docs-page {
  --docs-header-height: 69px;
  min-height: 100vh;
  display: flex;
  flex-direction: column;
  background: var(--bg-page);
  color: var(--text-body);
}

/* ---------- 顶栏 ---------- */
.docs-header {
  position: sticky;
  top: 0;
  z-index: 10;
  /* 入口保持在中轴，右侧编辑按钮显隐不改变中间列的位置。 */
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
  align-items: center;
  padding: var(--space-3) var(--space-6);
  background: var(--bg-glass);
  backdrop-filter: blur(12px);
  border-bottom: 1px solid var(--border-light);
}

.docs-brand {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  cursor: pointer;
  user-select: none;
}
.docs-logo {
  font-size: var(--font-size-heading);
}
.docs-title {
  font-size: var(--font-size-title-lg);
  font-weight: 700;
  color: var(--text-primary);
  letter-spacing: 0.3px;
}

/* ---------- 顶部 Tab（帮助中心 / 知识库） ---------- */
.docs-tabs {
  max-width: max(100px, calc(100vw - 244px));
  display: flex;
  align-items: center;
  gap: var(--space-1);
  background: var(--bg-glass-soft);
  border: 1px solid var(--border-light);
  border-radius: var(--radius-pill);
  padding: 3px;
}
.docs-tab {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  border: none;
  background: transparent;
  color: var(--text-secondary);
  border-radius: var(--radius-pill);
  padding: var(--space-2) var(--space-4);
  font-size: var(--font-size-control);
  font-weight: 600;
  cursor: pointer;
  transition: var(--transition-fast);
  white-space: nowrap;
}
.docs-tab:hover {
  color: var(--text-primary);
}
/* 选中标签配白字，使用固定深色背景保证对比度。 */
.docs-tab.active {
  background: var(--accent-strong);
  color: #fff;
  box-shadow: var(--shadow-sm);
}

.docs-context-backdrop {
  position: fixed;
  inset: 0;
  z-index: 1099;
}
.docs-context-menu {
  position: fixed;
  z-index: 1100;
  min-width: 224px;
  padding: var(--space-1);
  background: var(--bg-card);
  border: 1px solid var(--border-light);
  border-radius: var(--radius-sm);
  box-shadow: var(--shadow-md, var(--shadow-sm));
}
.docs-context-menu button {
  width: 100%;
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-2) var(--space-3);
  border: none;
  border-radius: var(--radius-xs);
  background: transparent;
  color: var(--text-body);
  font-size: var(--font-size-control);
  text-align: left;
  cursor: pointer;
}
.docs-context-menu button:hover,
.docs-context-menu button:focus-visible {
  background: var(--bg-hover);
  color: var(--text-primary);
  outline: none;
}
.docs-context-icon {
  width: 20px;
  color: var(--accent-text);
  font-size: var(--font-size-title-lg);
  line-height: 1;
  text-align: center;
}
.docs-context-copy {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.docs-context-copy strong {
  color: var(--text-primary);
  font-size: var(--font-size-control);
  font-weight: 600;
}
.docs-context-copy small {
  color: var(--text-muted);
  font-size: var(--font-size-meta);
}

.docs-header-actions {
  justify-self: end;
  display: flex;
  align-items: center;
  gap: var(--space-2);
}
.docs-back,
.docs-theme,
.docs-edit,
.docs-settings {
  border: 1px solid var(--border);
  background: var(--bg-glass-soft);
  color: var(--text-body);
  border-radius: var(--radius-pill);
  padding: var(--space-2) var(--space-4);
  font-size: var(--font-size-control);
  cursor: pointer;
  transition: var(--transition);
}
.docs-back:hover,
.docs-theme:hover,
.docs-edit:hover,
.docs-settings:hover {
  border-color: var(--accent);
  color: var(--accent-text);
}
.docs-edit,
.docs-settings {
  width: 36px;
  height: 34px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0;
}
.docs-edit {
  width: auto;
  padding: 0 var(--space-3);
  gap: 6px;
  color: var(--accent-text);
  background: var(--accent-bg);
  font-weight: 600;
  text-decoration: none;
  white-space: nowrap;
}
.docs-header-btn {
  width: 32px;
  height: 32px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 1px solid var(--border);
  background: var(--bg-glass-soft);
  color: var(--text-body);
  border-radius: var(--radius-sm);
  cursor: pointer;
  transition: var(--transition);
}
.docs-header-btn:hover {
  border-color: var(--accent);
  color: var(--accent-text);
}
.docs-header-btn svg {
  display: block;
}
.docs-header-left {
  display: flex;
  align-items: center;
  gap: var(--space-3);
}
/* 移动端才出现的元素，桌面端默认隐藏 */
.docs-toc-toggle,
.docs-drawer-backdrop,
.docs-drawer-header {
  display: none;
}
.docs-back {
  width: 38px;
  height: 34px;
  padding: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
.docs-back-icon {
  display: block;
}
.docs-theme {
  width: 38px;
  padding: 0;
  height: 34px;
  font-size: var(--font-size-body-lg);
}

/* ---------- 主体三栏：侧边栏 / 内容 / 本页目录 ---------- */
.docs-body {
  flex: 1;
  display: grid;
  grid-template-columns: 248px minmax(0, 1fr) 240px;
  align-items: stretch;
}

.docs-sidebar {
  border-right: 1px solid var(--border-light);
  background: var(--bg-card);
  padding: var(--space-5) var(--space-3);
  position: sticky;
  top: var(--docs-header-height);
  align-self: start;
  height: calc(100dvh - var(--docs-header-height));
  overflow-y: auto;
  display: flex;
  flex-direction: column;
}
.docs-sidebar > nav {
  overflow-y: auto;
  min-height: 0;
}
.docs-fab {
  align-self: flex-end;
  margin-top: auto;
  flex-shrink: 0;
}

.docs-nav-section + .docs-nav-section {
  margin-top: var(--space-5);
}

/* ---------- 本页目录（右侧大纲） ---------- */
.docs-toc {
  border-left: 1px solid var(--border-light);
  background: var(--bg-card);
  padding: var(--space-5) var(--space-4);
  position: sticky;
  top: var(--docs-header-height);
  align-self: start;
  height: calc(100dvh - var(--docs-header-height));
  overflow-y: auto;
}
.docs-toc-inner {
  position: sticky;
  top: 0;
}
.docs-toc-title {
  font-size: var(--font-size-small);
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.6px;
  color: var(--text-muted);
  margin: 0 0 var(--space-3);
}
.docs-toc-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 1px;
  border-left: 2px solid var(--border-light);
}
.docs-toc-item {
  margin: 0;
  padding-left: var(--space-3);
  margin-left: -2px;
  border-left: 2px solid transparent;
  transition: border-color var(--transition-fast);
}
.docs-toc-item.lv-3 {
  padding-left: var(--space-6);
}
.docs-toc-item.active {
  border-left-color: var(--accent);
}
.docs-toc-link {
  display: block;
  width: 100%;
  text-align: left;
  text-decoration: none;
  overflow-wrap: anywhere;
  border: none;
  background: transparent;
  color: var(--text-secondary);
  padding: 4px 6px;
  border-radius: var(--radius-sm);
  font-size: var(--font-size-control);
  line-height: 1.5;
  cursor: pointer;
  transition: var(--transition-fast);
}
.docs-toc-link:hover {
  color: var(--text-primary);
  background: var(--bg-hover);
}
.docs-toc-item.active .docs-toc-link {
  color: var(--accent-text);
  font-weight: 600;
}

/* ---------- 内容区 ---------- */
.docs-content-wrap {
  padding: var(--space-8) var(--space-8);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-6);
  min-width: 0;
}
.docs-loading {
  display: grid;
  min-height: 320px;
  width: 100%;
  max-width: 820px;
  place-items: center;
  align-content: center;
  gap: 12px;
  border: 1px solid var(--border-light);
  border-radius: var(--radius-lg);
  background: var(--bg-card);
  color: var(--text-secondary);
}
.docs-loading span {
  width: 34px;
  height: 34px;
  border: 3px solid var(--border-light);
  border-top-color: var(--accent);
  border-radius: 50%;
  animation: docs-spin 0.8s linear infinite;
}
.docs-loading.error {
  color: var(--danger-text);
}
.docs-loading .docs-header-btn {
  width: auto;
  padding: 0 var(--space-3);
}
@keyframes docs-spin {
  to {
    transform: rotate(360deg);
  }
}
.docs-donate {
  width: 100%;
  max-width: 820px;
  min-width: 0;
  background: var(--bg-card);
  border: 1px solid var(--border-light);
  border-radius: var(--radius-lg);
  padding: var(--space-8);
  box-shadow: var(--shadow-sm);
}
.docs-content.colored-title > h1,
.docs-content.colored-title > div :deep(> h1:first-child) {
  color: var(--doc-heading-color);
}
.docs-content {
  width: 100%;
  max-width: 820px;
  min-width: 0;
  background: var(--bg-card);
  border: 1px solid var(--border-light);
  border-radius: var(--radius-lg);
  padding: var(--space-8) var(--space-8);
  box-shadow: var(--shadow-sm);
  overflow-x: auto;
  overflow-wrap: break-word;
  word-break: break-word;
  scroll-margin-top: 72px;
}

/* 目录锚点让出阅读页顶栏空间。 */
.docs-content :deep(h1),
.docs-content :deep(h2),
.docs-content :deep(h3) {
  scroll-margin-top: 72px;
}
.docs-content :deep(ul),
.docs-content :deep(ol) {
  margin: var(--space-3) 0;
  padding-left: var(--space-6);
}
.docs-content :deep(li) {
  margin: var(--space-1) 0;
}

/* 表格 */
.docs-content :deep(table) {
  width: 100%;
  border-collapse: collapse;
  margin: var(--space-4) 0;
}
.docs-content :deep(th),
.docs-content :deep(td) {
  border: 1px solid var(--border-light);
  padding: var(--space-2) var(--space-3);
  text-align: left;
  overflow-wrap: break-word;
  word-break: break-word;
}
.docs-content :deep(th) {
  background: var(--bg-subtle);
}
.docs-content :deep(tr:nth-child(even) td) {
  background: var(--bg-hover);
}

/* 代码块：固定深色面板，适配亮/暗两种主题 */
.docs-content :deep(pre) {
  margin: var(--space-4) 0;
  background: #0d1117;
  border-radius: var(--radius-md);
  padding: var(--space-4);
  overflow-x: auto;
  border: 1px solid #1f2937;
}
.docs-content :deep(pre code) {
  background: transparent;
  color: #e6edf3;
  padding: 0;
  font-size: var(--font-size-body);
  line-height: 1.6;
}

/* ---------- 响应式 ---------- */
@media (max-width: 1180px) {
  /* 中屏隐藏右侧本页目录，避免三栏过挤 */
  .docs-body {
    grid-template-columns: 248px minmax(0, 1fr);
  }
  .docs-toc {
    display: none;
  }
}
@media (max-width: 768px) {
  .docs-header {
    padding: var(--space-3) var(--space-4);
  }
  /* 移动端隐藏品牌文字，仅保留返回与目录图标 */
  .docs-brand {
    display: none;
  }
  /* 移动端目录按钮（汉堡图标） */
  .docs-toc-toggle {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 38px;
    height: 34px;
    padding: 0;
    border: 1px solid var(--border);
    background: var(--bg-glass-soft);
    color: var(--text-body);
    border-radius: var(--radius-pill);
    cursor: pointer;
    transition: var(--transition);
  }
  .docs-toc-toggle:hover {
    border-color: var(--accent);
    color: var(--accent-text);
  }
  .docs-toc-icon {
    display: block;
  }
  .docs-body {
    grid-template-columns: minmax(0, 1fr);
  }
  /* 侧拉抽屉：默认移出视口左侧，打开时滑入 */
  .docs-sidebar {
    position: fixed;
    top: 0;
    left: 0;
    height: 100dvh;
    width: 280px;
    max-width: 82vw;
    z-index: 50;
    transform: translateX(-100%);
    visibility: hidden;
    transition:
      transform 0.25s ease,
      visibility 0.25s;
    border-right: 1px solid var(--border-light);
    box-shadow: var(--shadow-lg);
    padding-top: 0;
  }
  .docs-sidebar.is-open {
    transform: translateX(0);
    visibility: visible;
  }
  /* 抽屉标题栏（含关闭按钮） */
  .docs-drawer-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: var(--space-4) var(--space-3);
    border-bottom: 1px solid var(--border-light);
    position: sticky;
    top: 0;
    background: var(--bg-card);
  }
  .docs-drawer-header span {
    font-size: var(--font-size-body-lg);
    font-weight: 700;
    color: var(--text-primary);
  }
  .docs-drawer-close {
    border: none;
    background: transparent;
    color: var(--text-secondary);
    font-size: var(--font-size-title-lg);
    line-height: 1;
    cursor: pointer;
    width: 32px;
    height: 32px;
    border-radius: var(--radius-sm);
    transition: var(--transition-fast);
  }
  .docs-drawer-close:hover {
    background: var(--bg-hover);
    color: var(--text-primary);
  }
  /* 抽屉遮罩 */
  .docs-drawer-backdrop {
    display: block;
    position: fixed;
    inset: 0;
    background: rgba(0, 0, 0, 0.45);
    opacity: 0;
    visibility: hidden;
    transition:
      opacity 0.25s ease,
      visibility 0.25s ease;
    z-index: 40;
  }
  .docs-drawer-backdrop.open {
    opacity: 1;
    visibility: visible;
  }
  .docs-content-wrap {
    padding: var(--space-5) var(--space-4);
  }
  .docs-content {
    padding: var(--space-5) var(--space-4);
  }
  /* 宽表格在窄屏允许横向滚动，避免撑破布局（长路径列） */
  .docs-content :deep(table) {
    display: block;
    overflow-x: auto;
    -webkit-overflow-scrolling: touch;
  }
}

@media (max-width: 600px) {
  .docs-edit span {
    display: none;
  }
}
@media (max-width: 520px) {
  .docs-header {
    padding-inline: var(--space-2);
  }
  .docs-header-left,
  .docs-header-actions {
    gap: var(--space-1);
  }
  .docs-tab {
    padding-inline: var(--space-2);
  }
  .docs-edit,
  .docs-settings,
  .docs-back,
  .docs-toc-toggle,
  .docs-theme {
    width: 32px;
    padding: 0;
  }
  .docs-content {
    padding: var(--space-4);
  }
  .docs-title {
    font-size: var(--font-size-body-lg);
  }
}
@media (max-width: 350px) {
  .docs-tab {
    padding-inline: 4px;
    font-size: var(--font-size-small);
  }
  .docs-header {
    padding-inline: 4px;
  }
}
</style>
