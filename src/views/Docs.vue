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
  shallowRef,
  provide,
} from 'vue'
import { useRoute, useRouter, type RouteLocationRaw } from 'vue-router'
import {
  ArrowLeft,
  ArrowRight,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Copy,
  Link2,
  Maximize,
  Minimize,
  Moon,
  PanelLeft,
  PanelRight,
  Pencil,
  Settings2,
  Sun,
  Zap,
} from '@lucide/vue'
import { containsId, folderIdsOfSections, readerDocuments } from '../docs/tree'
import type { DocItem } from '../docs/types'
import { isFolder } from '../docs/types'
import {
  docEditLocation,
  isDocCollection,
  docLocation,
  docEntryLocation,
  type DocCollection,
} from '@/docs/api'
import { useDocEntries, visibilityLabels } from '@/docs/access'
import { useReaderCatalog } from '@/docs/useReaderCatalog'
import { useTheme } from '../composables/useTheme'
import { renderMarkdown } from '@/lib/markdown'
import '@/styles/markdown-editor-typography.css'
import type { SelectOption } from '@/components/common/CustomSelect.vue'
import DocNavTree, { DOC_EXPANDED_KEY } from '@/components/DocNavTree.vue'
import { readerColorSettings, titleColor } from '@/docs/visibilityColors'
import DocSearch from '@/components/DocSearch.vue'
import Skeleton from '@/components/common/Skeleton.vue'
import { useMediaQuery } from '@/composables/useMediaQuery'
import { useToast } from '@/composables/useToast'
import { copyToClipboard } from '@/utils/clipboard'
import { documentWidths, useDocumentWidth } from '@/docs/useDocumentWidth'
import { useAuthStore } from '@/stores'
import { getStorage, setStorage } from '@/lib/storage'
import { STORAGE_KEYS } from '@/config/storage-keys'

defineOptions({ name: 'DocsCenter' })

const Drawer = defineAsyncComponent(() => import('@/components/common/Drawer.vue'))
const SettingRow = defineAsyncComponent(() => import('@/components/common/SettingRow.vue'))
const SettingChoices = defineAsyncComponent(() => import('@/components/common/SettingChoices.vue'))
const CustomSelect = defineAsyncComponent(() => import('@/components/common/CustomSelect.vue'))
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
  if (event.key !== 'Escape' || event.isComposing || event.defaultPrevented) return
  if (folderContextMenu.value) closeFolderContextMenu()
  else if (!settingsOpen.value && !directoryOpen.value && !outlineOpen.value) focused.value = false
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

const { width, maxWidth } = useDocumentWidth()
const { addToast } = useToast()
const smallScreen = useMediaQuery('(max-width: 800px)')
const compactOutline = useMediaQuery('(max-width: 1120px)')
const focused = ref(false)
const directoryHidden = ref(false)
const outlineHidden = ref(false)
const directoryOpen = ref(false)
const outlineOpen = ref(false)
const showDirectory = computed(() =>
  smallScreen.value ? directoryOpen.value : !focused.value && !directoryHidden.value,
)
const showOutline = computed(() =>
  compactOutline.value ? outlineOpen.value : !focused.value && !outlineHidden.value,
)
watch(smallScreen, () => {
  directoryOpen.value = false
})
watch(compactOutline, () => {
  outlineOpen.value = false
})
function toggleDirectory() {
  if (smallScreen.value) directoryOpen.value = !directoryOpen.value
  else directoryHidden.value = !directoryHidden.value
}
function toggleOutline() {
  if (compactOutline.value) outlineOpen.value = !outlineOpen.value
  else outlineHidden.value = !outlineHidden.value
}

// ---- 文档入口 ----
const { entries, error: entryError, reload: reloadEntries } = useDocEntries(authStore)
const available = computed(() => entries.value?.collections ?? [])
const {
  activeTab,
  currentSections,
  activeDoc,
  catalogLoading,
  catalogError,
  retryCatalog,
  recoverMissingDoc,
} = useReaderCatalog(entries, entryError)
const activeEntry = computed(() => available.value.find(({ id }) => id === activeTab.value))
const documents = computed(() => readerDocuments(currentSections.value))
const currentIndex = computed(() =>
  documents.value.findIndex((item) => item.id === activeDoc.value?.id),
)
const previousDoc = computed(() => documents.value[currentIndex.value - 1])
const nextDoc = computed(() =>
  currentIndex.value < 0 ? undefined : documents.value[currentIndex.value + 1],
)
const entryOptions = computed(() =>
  available.value.map(({ id, name }) => ({ value: id, label: name })),
)
const useEntryPicker = computed(
  () => available.value.length > 2 || available.value.some(({ name }) => name.length > 5),
)
const initializedFolderDefaults = new Set<DocTab>()

function folderDepthLimit(preference: FolderDepthPreference): number | 'all' {
  if (preference === 'all') return 'all'
  if (preference === 'active') return 0
  return Number(preference)
}

function applyFolderDepth(tab: DocTab) {
  const sections = currentSections.value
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
  if (isDocCollection(tab)) navigateDoc(docEntryLocation(tab))
}

const activeTitleColor = computed(() => titleColor(activeDoc.value?.visibility, titleColors.value))
const activeContent = ref('')
const docLoading = ref(false)
const docLoadError = ref('')
const docRetry = ref(0)

const html = computed(() => {
  if (!activeContent.value) return ''
  return renderMarkdown(activeContent.value, { tocLevels: [2, 3] })
})

// 直接使用渲染后的文本，行内代码和链接只显示其可读内容。
const toc = shallowRef<{ id: string; text: string; depth: number; element: HTMLElement }[]>([])
const codeBlocks = shallowRef<HTMLElement[]>([])
const activeHeading = ref('')
const outlineList = ref<HTMLElement>()
async function copyContent(text: string) {
  const ok = await copyToClipboard(text)
  if (ok) addToast('success', '已复制')
  else addToast('error', '复制失败')
}
function copyHeadingLink(id: string) {
  if (!activeDoc.value) return
  const { href } = router.resolve(docLocation(activeDoc.value.id, id))
  void copyContent(new URL(href, window.location.href).href)
}

function scrollToHeading(id: string) {
  const el = toc.value.find((heading) => heading.id === id)?.element
  if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

function onOutlineClick(id: string) {
  outlineOpen.value = false
  if (route.hash === '#' + id) scrollToHeading(id)
}

function selectHeading(id: string) {
  directoryOpen.value = false
  outlineOpen.value = false
  if (route.hash === '#' + id) scrollToHeading(id)
  else if (activeDoc.value) void router.replace(docLocation(activeDoc.value.id, id))
}

function resetContent() {
  toc.value = []
  codeBlocks.value = []
  activeHeading.value = ''
  activeContent.value = ''
}
const headingOffset = 88
function readingPosition() {
  const el = toc.value.find((heading) => heading.id === activeHeading.value)?.element
  if (!el) return
  const top = el.getBoundingClientRect().top
  if (top <= headingOffset) return { id: el.id, text: el.textContent, top }
}

function collectHeadings(position?: ReturnType<typeof readingPosition>) {
  const root = contentRef.value
  if (!root) return
  const headingEls = Array.from(root.querySelectorAll<HTMLElement>('h2[id], h3[id]'))
  toc.value = headingEls.map((element) => ({
    id: element.id,
    text: element.textContent?.trim() ?? '',
    depth: Number(element.tagName[1]),
    element,
  }))
  codeBlocks.value = Array.from(root.querySelectorAll<HTMLElement>('pre'))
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
  if (!toc.value.length) return
  let current = toc.value[0].id
  for (const { id, element } of toc.value) {
    if (element.getBoundingClientRect().top <= headingOffset) current = id
    else break
  }
  const page = scroller.value
  if (page && page.scrollTop > 0 && page.scrollHeight - page.scrollTop <= page.clientHeight + 1) {
    current = toc.value[toc.value.length - 1].id
  }
  activeHeading.value = current
}

watch(
  [activeHeading, showOutline, outlineList],
  () => {
    const list = outlineList.value
    const current = list?.querySelector<HTMLElement>('[aria-current="location"]')
    if (!list || !current) return
    const bounds = list.getBoundingClientRect()
    const item = current.getBoundingClientRect()
    if (item.top < bounds.top || item.bottom > bounds.bottom) {
      list.scrollTop += item.top - bounds.top - (bounds.height - item.height) / 2
    }
  },
  { flush: 'post' },
)

// 只有影响正文宽度的设置才恢复位置，关闭移动抽屉时不能打断锚点滚动。
watch([width, directoryHidden, outlineHidden, focused], () => {
  const position = readingPosition()
  nextTick(() => {
    const anchor = toc.value.find((item) => item.id === position?.id)
    if (position && anchor && scroller.value) {
      scroller.value.scrollTop += anchor.element.getBoundingClientRect().top - position.top
    }
    onScroll()
  })
})

watch(
  [activeTab, () => activeDoc.value?.id, () => activeDoc.value?.version, docRetry],
  async ([tab, id], [previousTab, previousId], onCleanup) => {
    const doc = activeDoc.value
    // 另一标签页保存时保留正文和滚动位置，不重新跳回最初打开的锚点。
    const refreshing = id === previousId && tab === previousTab && !!activeContent.value
    closeFolderContextMenu()
    if (!refreshing) {
      resetContent()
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
      resetContent()
      if (
        error instanceof Error &&
        'status' in error &&
        error.status === 404 &&
        recoverMissingDoc(doc.id)
      )
        return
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
watch(entries, () => initializedFolderDefaults.clear(), { flush: 'sync' })
watch(currentSections, (sections) => {
  if (!sections.length) return
  initializeFolderDefaults(activeTab.value)
  if (activeDoc.value) ensureAncestorsOpen(activeDoc.value.id)
})
watch(
  () => route.hash,
  (hash) => {
    if (hash && activeContent.value) scrollToHeading(hash.slice(1))
  },
  { flush: 'post' },
)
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

function navigateDoc(location: RouteLocationRaw) {
  router.push(location)
  nextTick(() => scroller.value?.scrollTo({ top: 0 }))
  directoryOpen.value = false
  outlineOpen.value = false
}

function selectDoc(id: string) {
  navigateDoc(docLocation(id))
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
  directoryOpen.value = false
  outlineOpen.value = false
}
</script>

<template>
  <div class="docs-page" :style="{ '--doc-width': maxWidth }">
    <header class="docs-header">
      <button
        v-if="!focused"
        class="docs-tool"
        type="button"
        :title="showDirectory ? '收起目录' : '打开目录'"
        :aria-label="showDirectory ? '收起目录' : '打开目录'"
        :aria-expanded="showDirectory"
        @click="toggleDirectory"
      >
        <PanelLeft :size="18" />
      </button>
      <RouterLink class="docs-brand" to="/" aria-label="返回首页" title="返回首页">
        <Zap :size="20" fill="currentColor" aria-hidden="true" />
        <span>VueChest</span>
      </RouterLink>
      <span v-if="focused" class="focus-title">{{ activeDoc?.title }}</span>
      <CustomSelect
        v-else-if="useEntryPicker"
        :model-value="activeEntry?.id ?? null"
        :options="entryOptions"
        :searchable="available.length > 6"
        aria-label="文档入口"
        placeholder="选择文档入口"
        width="clamp(86px, calc(100vw - 260px), 186px)"
        size="sm"
        @update:model-value="selectTab"
      />
      <nav v-else class="docs-tabs" aria-label="文档入口">
        <button
          v-for="{ id, name } in available"
          :key="id"
          type="button"
          class="docs-tab"
          :title="name"
          :aria-current="activeTab === id ? 'page' : undefined"
          :class="{ active: activeTab === id }"
          @click="selectTab(id)"
        >
          {{ name }}
        </button>
      </nav>
      <div class="docs-header-actions">
        <RouterLink
          v-if="
            !focused &&
            authStore.isAdmin &&
            activeDoc &&
            !docLoading &&
            !catalogError &&
            !docLoadError
          "
          class="docs-tool docs-edit"
          :to="docEditLocation(activeDoc.id)"
          target="_blank"
          rel="noopener"
          title="在后台编辑文档"
          :aria-label="`编辑「${activeDoc.title}」（新标签页）`"
        >
          <Pencil :size="16" aria-hidden="true" /><span>编辑</span>
        </RouterLink>
        <button
          v-if="!focused"
          class="docs-tool docs-theme"
          type="button"
          @click="toggleTheme"
          :title="isDark ? '切换到亮色模式' : '切换到暗色模式'"
          :aria-label="isDark ? '切换到亮色模式' : '切换到暗色模式'"
        >
          <Sun v-if="isDark" :size="18" /><Moon v-else :size="18" />
        </button>
        <button
          class="docs-tool"
          type="button"
          title="阅读设置"
          aria-label="阅读设置"
          @click="settingsOpen = true"
        >
          <Settings2 :size="18" />
        </button>
        <button
          v-if="focused || !smallScreen"
          class="docs-tool"
          type="button"
          :title="focused ? '退出专注阅读' : '专注阅读'"
          :aria-label="focused ? '退出专注阅读' : '专注阅读'"
          :aria-pressed="focused"
          @click="focused = !focused"
        >
          <Minimize v-if="focused" :size="18" /><Maximize v-else :size="18" />
        </button>
        <button
          v-if="!focused && toc.length"
          class="docs-tool"
          type="button"
          :title="showOutline ? '收起本页目录' : '打开本页目录'"
          :aria-label="showOutline ? '收起本页目录' : '打开本页目录'"
          :aria-expanded="showOutline"
          @click="toggleOutline"
        >
          <PanelRight :size="18" />
        </button>
      </div>
    </header>

    <SettingsModal v-if="settingsOpen" v-model:open="settingsOpen" title="阅读设置" :width="440">
      <section>
        <SettingRow label="正文宽度">
          <SettingChoices v-model="width" label="正文宽度" :options="documentWidths" />
        </SettingRow>
      </section>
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
      <component
        :is="smallScreen ? Drawer : 'aside'"
        v-bind="
          smallScreen
            ? {
                open: directoryOpen,
                title: '目录',
                closeLabel: '关闭目录',
                width: 'min(330px, 88vw)',
              }
            : { class: 'docs-sidebar', hidden: !showDirectory }
        "
        @update:open="directoryOpen = $event"
      >
        <DocSearch
          v-if="currentSections.length"
          :key="activeTab"
          :documents="documents"
          :visibility-colors="titleColors"
          :headings="toc"
          @select="selectDoc"
          @heading="selectHeading"
        >
          <template #tools>
            <button
              type="button"
              class="docs-tool"
              @click="toggleAllFolders"
              :title="allFoldersOpen ? '收起全部目录' : '展开全部目录'"
              :aria-label="allFoldersOpen ? '收起全部目录' : '展开全部目录'"
            >
              <ChevronsDownUp v-if="allFoldersOpen" :size="16" /><ChevronsUpDown
                v-else
                :size="16"
              />
            </button>
          </template>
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
        </DocSearch>
      </component>

      <main class="docs-content-wrap">
        <DonatePanel
          v-if="activeDoc?.id === 'site-donate'"
          :show-wall="false"
          class="docs-donate"
        />

        <div
          v-if="catalogLoading || docLoading"
          class="docs-skeleton"
          role="status"
          aria-label="正在加载文档"
        >
          <Skeleton v-if="!focused" width="min(36%, 160px)" :height="12" />
          <Skeleton class="skeleton-title" width="min(65%, 320px)" :height="30" />
          <Skeleton v-for="line in ['100%', '92%', '68%']" :key="line" :width="line" :height="14" />
          <Skeleton class="skeleton-section" width="min(46%, 214px)" :height="22" />
          <Skeleton width="96%" :height="14" />
          <Skeleton width="78%" :height="14" />
        </div>
        <div v-else-if="catalogError" class="docs-message error" role="alert">
          <strong>{{ catalogError }}</strong>
          <button
            type="button"
            class="docs-header-btn"
            @click="
              available.length && (activeTab || route.query.doc) ? retryCatalog() : reloadEntries()
            "
          >
            重试
          </button>
        </div>
        <div v-else-if="docLoadError" class="docs-message error" role="alert">
          <strong>{{ docLoadError }}</strong>
          <button type="button" class="docs-header-btn" @click="docRetry++">重试</button>
        </div>
        <div v-else-if="!activeDoc" class="docs-message" role="status">
          <strong>{{ route.query.doc !== undefined ? '文档不存在' : '暂无文档' }}</strong>
          <button
            v-if="route.query.doc !== undefined"
            type="button"
            class="docs-header-btn"
            @click="router.push('/docs')"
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
          <div v-if="documents[currentIndex] && !focused" class="docs-path">
            <span v-if="activeEntry">{{ activeEntry.name }}</span>
            <ChevronRight v-if="activeEntry" :size="13" aria-hidden="true" />
            <span>{{ documents[currentIndex].path }}</span>
          </div>
          <h1 v-if="!/^<h1[\s>]/i.test(html.trimStart())">{{ activeDoc.title }}</h1>
          <div v-html="html"></div>
          <Teleport v-for="heading in toc" :key="heading.id" :to="heading.element">
            <button
              type="button"
              class="docs-tool heading-copy"
              title="复制小节链接"
              :aria-label="'复制小节链接 · ' + heading.text"
              @click="copyHeadingLink(heading.id)"
            >
              <Link2 :size="16" />
            </button>
          </Teleport>
          <Teleport v-for="(block, index) in codeBlocks" :key="'code-' + index" :to="block">
            <button
              type="button"
              class="docs-tool code-copy"
              title="复制代码"
              aria-label="复制代码"
              @click="copyContent(block.textContent ?? '')"
            >
              <Copy :size="15" />
            </button>
          </Teleport>
        </article>

        <DonorsWall v-if="activeDoc?.id === 'site-donate'" class="docs-donate" />
        <nav
          v-if="activeDoc && !docLoading && !docLoadError && (previousDoc || nextDoc)"
          class="docs-pagination"
          aria-label="相邻文档"
          @click="onContentClick"
        >
          <RouterLink v-if="previousDoc" :to="docLocation(previousDoc.id)">
            <span><ArrowLeft :size="14" />上一篇</span>
            {{ previousDoc.title }}
          </RouterLink>
          <RouterLink v-if="nextDoc" class="next" :to="docLocation(nextDoc.id)">
            <span>下一篇<ArrowRight :size="14" /></span>
            {{ nextDoc.title }}
          </RouterLink>
        </nav>
      </main>

      <aside
        v-if="(catalogLoading || docLoading) && !compactOutline && showOutline"
        class="docs-toc"
        aria-hidden="true"
      ></aside>
      <component
        v-else-if="toc.length && activeDoc"
        :is="compactOutline ? Drawer : 'aside'"
        v-bind="
          compactOutline
            ? {
                open: outlineOpen,
                side: 'right',
                title: '本页目录',
                closeLabel: '关闭本页目录',
                width: 'min(320px, 86vw)',
              }
            : { class: 'docs-toc', hidden: !showOutline }
        "
        @update:open="outlineOpen = $event"
      >
        <h4 v-if="!compactOutline" class="docs-toc-title">本页目录</h4>
        <ul class="docs-toc-list" ref="outlineList">
          <li
            v-for="item in toc"
            :key="item.id"
            class="docs-toc-item"
            :class="[`lv-${item.depth}`, { active: item.id === activeHeading }]"
          >
            <RouterLink
              class="docs-toc-link"
              :to="docLocation(activeDoc.id, item.id)"
              replace
              :aria-current="item.id === activeHeading ? 'location' : undefined"
              @click="onOutlineClick(item.id)"
            >
              {{ item.text }}
            </RouterLink>
          </li>
        </ul>
      </component>
    </div>
  </div>
</template>

<style scoped>
.docs-page {
  --docs-header: 56px;
  background: var(--bg-card);
  min-height: 100%;
  color: var(--text-primary);
}
.docs-header,
.docs-brand,
.docs-header-actions,
.docs-tabs,
.docs-tool,
.docs-path,
.docs-pagination span {
  display: flex;
  align-items: center;
}
.docs-header {
  position: sticky;
  top: 0;
  z-index: 20;
  height: var(--docs-header);
  gap: 12px;
  padding-inline: 18px;
  background: var(--bg-card);
  border-bottom: 1px solid var(--border-light);
}
.docs-brand {
  gap: 6px;
  text-decoration: none;
  color: var(--text-primary);
  font-size: var(--font-size-title-lg);
  letter-spacing: -0.5px;
  font-weight: 750;
  margin-right: 10px;
}
.docs-brand svg {
  color: var(--accent-text);
}
.docs-header-actions {
  margin-left: auto;
  gap: 4px;
}
.docs-tool,
.docs-header-btn,
.docs-tab {
  cursor: pointer;
  font: inherit;
  font-size: var(--font-size-body);
  border: none;
  background: transparent;
  color: var(--text-secondary);
  border-radius: 7px;
  padding: 0 8px;
  height: 34px;
  text-decoration: none;
  transition:
    background 0.15s,
    color 0.15s;
}
.docs-tool {
  justify-content: center;
  gap: 6px;
  min-width: 34px;
  flex: none;
}
.docs-tool:hover,
.docs-header-btn:hover,
.docs-tool[aria-pressed='true'] {
  color: var(--accent-text);
  background: var(--accent-bg);
}
.docs-tabs {
  gap: 16px;
  min-width: 0;
}
.docs-tab,
.focus-title {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.docs-tab {
  font-weight: 550;
  position: relative;
  padding-inline: 4px;
  height: var(--docs-header);
}
.docs-tab:hover,
.docs-tab.active {
  color: var(--accent-text);
}
.docs-tab.active:not(:only-child)::after {
  content: '';
  position: absolute;
  inset: auto 4px 0;
  height: 2px;
  background: var(--accent);
}
.docs-tab:only-child,
.focus-title {
  font-size: var(--font-size-body);
  color: var(--text-secondary);
  border-left: 1px solid var(--border-color);
  padding-left: 18px;
  height: auto;
  border-radius: 0;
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

.docs-body {
  display: flex;
  align-items: flex-start;
}
.docs-sidebar,
.docs-toc {
  position: sticky;
  top: var(--docs-header);
  height: calc(100dvh - var(--docs-header));
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
}
.docs-sidebar {
  flex: 0 0 clamp(250px, 20vw, 310px);
  padding: 20px 14px;
  background: var(--bg-page);
  border-right: 1px solid var(--border-light);
}
.docs-nav-section + .docs-nav-section {
  margin-top: 4px;
}
.docs-toc {
  flex: 0 0 clamp(212px, 18vw, 272px);
  padding: 30px 20px 24px 0;
}
.docs-toc-title {
  margin: 0 0 12px;
  font-size: var(--font-size-body);
  font-weight: 600;
}
.docs-toc-list {
  list-style: none;
  padding: 0;
  margin: 0;
  border-left: 1px solid var(--border-color);
  overflow-y: auto;
  max-height: calc(100% - 36px);
  scrollbar-width: thin;
  overscroll-behavior: contain;
}
.docs-toc-link {
  display: block;
  border-left: 2px solid transparent;
  padding: 6px 10px 6px 14px;
  text-decoration: none;
  line-height: 1.5;
  font-size: var(--font-size-small);
  overflow-wrap: anywhere;
  color: var(--text-secondary);
}
.lv-3 .docs-toc-link {
  padding-left: 28px;
}
.docs-toc-link:hover {
  color: var(--accent-text);
}
.docs-toc-item.active .docs-toc-link {
  border-color: var(--accent);
  color: var(--accent-text);
  font-weight: 600;
}
.docs-content-wrap {
  min-width: 0;
  flex: 1;
  padding: 30px clamp(28px, 4vw, 72px) 60px;
}
.docs-content-wrap > * {
  max-width: var(--doc-width);
  margin-inline: auto;
}
.docs-content {
  overflow-wrap: anywhere;
}
.docs-content :deep(img) {
  max-width: 100%;
  height: auto;
}
.docs-path {
  color: var(--text-secondary);
  gap: 6px;
  margin-bottom: 12px;
  font-size: var(--font-size-small);
}
.docs-path svg {
  flex-shrink: 0;
}
.docs-path span:first-child {
  white-space: nowrap;
}
.docs-pagination {
  margin-top: 48px;
  border-top: 1px solid var(--border-light);
  display: flex;
  gap: 20px;
  padding-top: 20px;
}
.docs-pagination a {
  max-width: 48%;
  overflow-wrap: anywhere;
  font-weight: 550;
  text-decoration: none;
  color: var(--accent-text);
}
.docs-pagination a:hover {
  text-decoration: underline;
}
.docs-pagination .next {
  margin-left: auto;
  text-align: right;
}
.docs-pagination span {
  font-size: var(--font-size-small);
  font-weight: 400;
  margin-bottom: 6px;
  gap: 6px;
  color: var(--text-secondary);
}
.docs-pagination .next span {
  justify-content: flex-end;
}
.docs-skeleton {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 15px;
  padding-top: 4px;
  animation: show-placeholder 0.15s 0.12s both;
}
.skeleton-title {
  margin-block: 6px 24px;
}
.skeleton-section {
  margin-block: 18px 8px;
}
@keyframes show-placeholder {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}
@media (prefers-reduced-motion: reduce) {
  .docs-skeleton,
  .docs-skeleton > * {
    animation: none;
  }
}
.docs-message {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  color: var(--text-secondary);
}
.docs-message.error {
  color: var(--danger-text);
}
.docs-message .docs-header-btn {
  background: var(--accent-bg);
  color: var(--accent-text);
  padding-inline: var(--space-3);
}
.docs-donate {
  margin-block: var(--space-6);
}
.docs-content.colored-title > h1,
.docs-content.colored-title > div :deep(> h1:first-child) {
  color: var(--doc-heading-color);
}
.docs-content :deep(h2[id]),
.docs-content :deep(h3[id]),
.docs-content :deep(pre) {
  position: relative;
}
.heading-copy,
.code-copy {
  position: absolute;
  opacity: 0;
}
.heading-copy {
  right: 100%;
  top: 0;
  width: 28px;
  min-width: 28px;
}
.code-copy {
  top: 8px;
  right: 8px;
  background: #242e3b;
  color: #e6edf3;
}
.code-copy:hover {
  background: #394457;
  color: #fff;
}
.docs-content :deep(:is(h2, h3, pre):hover .docs-tool),
.docs-tool:focus-visible {
  opacity: 1;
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
  border: 1px solid #1f2937;
}
.docs-content :deep(pre code) {
  display: block;
  overflow-x: auto;
  background: transparent;
  color: #e6edf3;
  padding: 0;
  font-size: var(--font-size-body);
  line-height: 1.6;
}

@media (max-width: 1120px) {
  .docs-toc-list {
    max-height: 100%;
  }
  .docs-toc-link {
    padding-block: 9px;
    font-size: var(--font-size-body);
  }
}
@media (max-width: 800px) {
  .docs-page {
    --docs-header: 50px;
  }
  .docs-header {
    padding-inline: 10px;
    gap: 6px;
  }
  .docs-brand {
    margin-right: 4px;
  }
  .docs-header-actions {
    gap: 0;
  }
  .docs-edit span {
    display: none;
  }
  .docs-content-wrap {
    padding: 22px 20px 40px;
  }
  .heading-copy {
    position: static;
    display: inline-flex;
    vertical-align: middle;
    margin-left: 4px;
    opacity: 0.65;
  }
  .docs-content :deep(pre) {
    padding-top: 46px;
  }
  .code-copy {
    opacity: 1;
  }
  .docs-content :deep(h1) {
    font-size: var(--font-size-4xl);
  }
  .docs-content :deep(h2) {
    font-size: var(--font-size-heading);
  }
  .docs-content :deep(th),
  .docs-content :deep(td) {
    padding: 6px 8px;
  }
}
@media (max-width: 620px) {
  .docs-brand span {
    display: none;
  }
  .docs-tabs {
    gap: 6px;
  }
  .docs-tab:only-child,
  .focus-title {
    padding-left: 8px;
  }
}
@media (max-width: 400px) {
  .docs-header {
    padding-inline: 6px;
    gap: 3px;
  }
  .docs-tabs {
    gap: 0;
  }
  .docs-tab {
    font-size: var(--font-size-small);
  }
}
</style>
