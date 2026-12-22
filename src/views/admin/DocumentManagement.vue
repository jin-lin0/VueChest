<script setup lang="ts">
import {
  computed,
  nextTick,
  onMounted,
  onUnmounted,
  ref,
  shallowRef,
  useId,
  useTemplateRef,
  watch,
} from 'vue'
import { isNavigationFailure, useRoute, useRouter } from 'vue-router'
import {
  BookOpenText,
  BookPlus,
  FolderPlus,
  LoaderCircle,
  Pencil,
  Library,
  Menu,
  PanelLeftOpen,
  Plus,
  Search,
  Settings,
  ShieldCheck,
} from '@lucide/vue'
import CustomSelect from '@/components/common/CustomSelect.vue'
import Drawer from '@/components/common/Drawer.vue'
import SettingRow from '@/components/common/SettingRow.vue'
import MarkdownEditorSettings from '@/components/common/MarkdownEditorSettings.vue'
import SidebarEdgeToggle from '@/components/common/SidebarEdgeToggle.vue'
import { useConfirm } from '@/composables/useConfirm'
import { useToast } from '@/composables/useToast'
import { useAdminLayout } from '@/layouts/useAdminLayout'
import { STORAGE_KEYS } from '@/config/storage-keys'
import { api } from '@/lib/request'
import { getStorage, setStorage } from '@/lib/storage'
import { useAuthStore } from '@/stores/auth'
import type { DocEditorPreferences } from '@/docs/types'
import { useDocEntries, visibilityLabels, type DocEntry } from '@/docs/access'
import { notifyDocsChanged } from '@/docs/changes'
import {
  canStoreDocuments,
  docEditLocation,
  docManagementLocation,
  fetchDocCatalog,
  locateDoc,
  locateFolder,
  type DocCatalog,
  type DocCollection,
  type DocFolder,
  type DocSummary,
} from '@/docs/api'
import { readVisibilityColors } from '@/docs/visibilityColors'
import DocumentEntryDialog from './docs/DocumentEntryDialog.vue'
import DocumentEntrySelect from './docs/DocumentEntrySelect.vue'
import DocumentFolderDialog from './docs/DocumentFolderDialog.vue'
import DocumentColorSettings from '@/components/DocumentColorSettings.vue'
import DocumentFolderPicker from './docs/DocumentFolderPicker.vue'
import DocumentTree from './docs/DocumentTree.vue'
import DocumentTransferDialog from './docs/DocumentTransferDialog.vue'
import { transferScope, type TransferSource } from './docs/documentTransfer'
import { previewOrder, type TreeMove } from './docs/treeOrder'
import type DocumentEditor from './DocumentEditor.vue'

const { toolsTarget, openNavigation } = useAdminLayout()
const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()
const { confirm } = useConfirm()
const { addToast } = useToast()
const activeEditor = useTemplateRef<InstanceType<typeof DocumentEditor>>('activeEditor')
const editorBusy = computed(() => Boolean(activeEditor.value?.saving || activeEditor.value?.dirty))
const pendingOrder = shallowRef<{ snapshot: DocCatalog; preview: DocCatalog }>()
const reordering = computed(() => !!pendingOrder.value)
const entryDialog = shallowRef<{ entry?: DocEntry }>()
const folderDialog = shallowRef<{ catalog: DocCatalog; folder?: DocFolder }>()
const transferDialog = shallowRef<{ catalog: DocCatalog; source: TransferSource }>()
const {
  entries,
  error: entryError,
  reload,
  savingOrder,
  reorderEntries,
} = useDocEntries(authStore, {
  deferRefresh: computed(
    () =>
      reordering.value ||
      editorBusy.value ||
      !!entryDialog.value ||
      !!folderDialog.value ||
      !!transferDialog.value,
  ),
})
const collectionOptions = computed(() =>
  (entries.value?.collections ?? []).map(({ id, name }) => ({
    value: id,
    label: name,
  })),
)
// 无 tab 的首次访问打开首项。拖动后保留当前入口，避免隐式切换文档。
const initialCollection = ref<DocCollection>()
watch(entries, (value) => {
  initialCollection.value = value?.collections[0]?.id
})
const activeId = computed(() => (typeof route.params.id === 'string' ? route.params.id : ''))
const folderQuery = computed(() =>
  typeof route.query.folder === 'string' ? route.query.folder : undefined,
)
const catalog = shallowRef<DocCatalog>()
type CatalogTarget = { kind: 'entry' | 'document' | 'folder'; id: string }
const catalogTarget = computed<CatalogTarget>(() => {
  if (route.name === 'admin-doc-create') return { kind: 'folder', id: folderQuery.value ?? '' }
  if (activeId.value) return { kind: 'document', id: activeId.value }
  const tab = typeof route.query.tab === 'string' ? route.query.tab : initialCollection.value
  return { kind: 'entry', id: tab ?? '' }
})
const editing = computed(() => catalogTarget.value.kind !== 'entry')
const collection = computed(
  () =>
    catalog.value?.entry.id ?? (catalogTarget.value.kind === 'entry' ? catalogTarget.value.id : ''),
)
const canEnter = computed(() =>
  collectionOptions.value.some(({ value }) => value === collection.value),
)
const canTransfer = computed(
  () => !!entries.value?.choices.length && collectionOptions.value.length > 1,
)
const canCreateDoc = computed(() =>
  catalog.value?.folders.some((folder) => canStoreDocuments(collection.value, folder)),
)
const revealedFolder = ref<string>()
watch([activeId, collection, folderQuery], () => {
  revealedFolder.value = undefined
})
const deletingId = ref('')
const activeFolder = computed(
  () =>
    catalog.value?.documents.find(({ id }) => id === activeId.value)?.folderId ?? folderQuery.value,
)
const query = ref('')
const loading = ref(true)
const error = ref('')

const pickingFolder = ref(false)
const sidebarOpen = ref(false)
const directoryCollapsed = ref(false)
const directoryId = useId()
const collapseButtonId = useId()
const directoryTrigger = useTemplateRef<HTMLButtonElement>('directoryTrigger')
const settingsTrigger = useTemplateRef<HTMLButtonElement>('settingsTrigger')
const settingsOpen = ref(false)
const folderDepthOptions = [
  { value: 'active', label: '仅当前路径' },
  { value: '1', label: '一级目录' },
  { value: '2', label: '二级目录（全部）' },
]
const savedPreferences = getStorage<Partial<DocEditorPreferences>>(
  STORAGE_KEYS.DOCS_EDITOR_PREFERENCES,
)
const savedDepth = savedPreferences?.folderDepth
const preferences = shallowRef<DocEditorPreferences>({
  defaultMode: savedPreferences?.defaultMode === 'source' ? 'source' : 'visual',
  folderDepth: savedDepth === 'active' || savedDepth === '2' ? savedDepth : '1',
  colorByVisibility: savedPreferences?.colorByVisibility === true,
  visibilityColors: readVisibilityColors(savedPreferences?.visibilityColors),
  hideTitle: savedPreferences?.hideTitle === true,
  hideModeSwitcher: savedPreferences?.hideModeSwitcher === true,
})
watch(preferences, (value) => setStorage(STORAGE_KEYS.DOCS_EDITOR_PREFERENCES, value))
const compactLayout = window.matchMedia('(max-width: 1060px)')
const isCompact = ref(compactLayout.matches)
const useDrawer = computed(() => isCompact.value && editing.value)
const showDirectoryTrigger = computed(() => useDrawer.value || directoryCollapsed.value)
const directoryTriggerLabel = computed(() => (useDrawer.value ? '打开文档目录' : '展开文档目录'))
const drawerProps = { noPadding: true, title: '文档目录', width: 'min(326px, 88vw)' }

function collapseDirectory() {
  directoryCollapsed.value = true
  void nextTick(() => directoryTrigger.value?.focus({ preventScroll: true }))
}

function openDirectory() {
  if (useDrawer.value) {
    sidebarOpen.value = true
    return
  }
  directoryCollapsed.value = false
  void nextTick(() => document.getElementById(collapseButtonId)?.focus({ preventScroll: true }))
}

function updateCompact(event: MediaQueryListEvent) {
  isCompact.value = event.matches
  sidebarOpen.value = false
}
onMounted(() => compactLayout.addEventListener('change', updateCompact))
onUnmounted(() => compactLayout.removeEventListener('change', updateCompact))

function resolveEntry({ kind, id }: CatalogTarget, signal: AbortSignal) {
  if (kind === 'document') return locateDoc(id, signal)
  if (kind === 'folder') return locateFolder(id, signal)
  return id
}

function targetError(data: DocCatalog, { kind, id }: CatalogTarget) {
  if (kind === 'entry') return data.entry.id === id ? '' : '入口已变更，请重试'
  if (kind === 'document')
    return data.documents.some((doc) => doc.id === id) ? '' : '文档或入口已变更，请重试'
  const folder = data.folders.find((item) => item.id === id)
  if (!folder) return '目录或入口已变更，请重试'
  return canStoreDocuments(data.entry.id, folder) ? '' : '该目录不能直接存放文档，请选择二级目录'
}

watch(
  [entries, entryError, catalogTarget],
  async ([list, failure, destination], [previous], onCleanup) => {
    // 从当前目录树进入新建或编辑可复用已知归属，刷新或切换账号后重新定位。
    const current = catalog.value
    if (current && list === previous && !targetError(current, destination)) return
    const controller = new AbortController()
    const { signal } = controller
    onCleanup(() => controller.abort())
    catalog.value = undefined
    loading.value = !failure
    error.value = failure
    query.value = ''
    if (!list) return
    try {
      const tab = await resolveEntry(destination, signal)
      if (signal.aborted) return
      if (!tab || !list.collections.some((item) => item.id === tab)) {
        if (destination.kind === 'document') error.value = '文档不存在或无权访问'
        else if (destination.kind === 'folder') error.value = '目录不存在或无权访问'
        else if (tab || list.collections.length) error.value = '入口不存在或无权访问'
        return
      }
      const result = await fetchDocCatalog(tab, signal)
      if (signal.aborted) return
      error.value =
        result.entry.id === tab ? targetError(result, destination) : '入口已变更，请重试'
      if (!error.value) catalog.value = result
    } catch (cause) {
      if (!signal.aborted) error.value = cause instanceof Error ? cause.message : '目录加载失败'
    } finally {
      if (!signal.aborted) loading.value = false
    }
  },
  { immediate: true },
)

function openEntryDialog(entry?: DocEntry) {
  if (reordering.value) return
  if (activeEditor.value?.hasPendingChanges()) {
    addToast('info', '请先保存文档修改')
    return
  }
  entryDialog.value = { entry }
}

function openFolderDialog(folder?: DocFolder) {
  if (!catalog.value || deletingId.value || reordering.value) return
  if (activeEditor.value?.hasPendingChanges()) {
    addToast('info', '请先保存文档修改')
    return
  }
  folderDialog.value = { catalog: catalog.value, folder }
}

watch([() => route.fullPath, entries], () => {
  transferDialog.value = undefined
})
function openTransfer(source: TransferSource) {
  if (!canTransfer.value || !catalog.value || deletingId.value || reordering.value) return
  if (activeEditor.value?.hasPendingChanges()) {
    addToast('info', '请先保存文档修改')
    return
  }
  transferDialog.value = { catalog: catalog.value, source }
}

function transferDocument(id: string) {
  const item = catalog.value?.documents.find((doc) => doc.id === id)
  if (item) openTransfer({ kind: 'document', item })
}

async function transferred(target: DocEntry) {
  const dialog = transferDialog.value
  if (!dialog) return
  transferDialog.value = undefined
  const { source } = dialog
  const { children, documents } = transferScope(source, dialog.catalog)
  const documentId =
    source.kind === 'document'
      ? source.item.id
      : documents.find((doc) => doc.id === activeId.value)?.id
  sidebarOpen.value = false
  directoryCollapsed.value = false
  addToast('success', `已移至「${target.name}」`)
  if (
    route.name === 'admin-doc-create' &&
    source.kind === 'folder' &&
    (source.item.id === folderQuery.value ||
      children.some((child) => child.id === folderQuery.value))
  ) {
    reload()
    return
  }
  if (documentId) {
    // 移动后旧目录不再可信。当前文档的地址不变，需主动重新加载权限和正文。
    if (documentId === activeId.value) {
      reload()
      return
    }
    catalog.value = undefined
  }
  const result = await router.replace(
    documentId
      ? docEditLocation(documentId)
      : { name: 'admin-docs', query: { tab: target.id, folder: source.item.id } },
  )
  if (isNavigationFailure(result)) {
    if (catalog.value) await refreshCatalog(catalog.value)
    else reload()
  }
}

let refreshRound = 0
async function refreshCatalog(snapshot: DocCatalog) {
  const round = ++refreshRound
  const isCurrent = () => catalog.value === snapshot && round === refreshRound
  try {
    const result = await fetchDocCatalog(snapshot.entry.id)
    if (isCurrent()) catalog.value = result
  } catch {
    if (isCurrent()) addToast('error', '目录刷新失败，请刷新页面核对')
  }
}

async function reorderTree(move: TreeMove) {
  const snapshot = catalog.value
  if (!snapshot || reordering.value || deletingId.value || query.value.trim()) return
  if (activeEditor.value?.hasPendingChanges()) {
    addToast('info', '请先保存文档修改')
    return
  }
  const { id: tab, version: entryVersion } = snapshot.entry
  const preview = previewOrder(snapshot, move)
  pendingOrder.value = { snapshot, preview }
  if (move.kind === 'document')
    revealedFolder.value = preview.documents.find((doc) => doc.id === move.id)?.folderId
  refreshRound++
  try {
    const { data } = await api.put<{ data: DocCatalog }>(`/api/docs/admin/order/${tab}`, {
      ...move,
      entryVersion,
    })
    if (data.entry.id !== tab || data.entry.version !== entryVersion)
      throw new Error('入口已变更，请刷新核对')
    notifyDocsChanged(tab)
    if (catalog.value !== snapshot) return
    catalog.value = data
    if (move.kind === 'document')
      revealedFolder.value = data.documents.find((doc) => doc.id === move.id)?.folderId
    activeEditor.value?.refreshAfterReorder(data.documents)
  } catch (cause) {
    if (catalog.value !== snapshot) return
    addToast('error', cause instanceof Error ? cause.message : '排序保存失败')
    // 请求失败也可能是响应丢失，按服务端最新结果恢复目录。
    await refreshCatalog(snapshot)
    if (collection.value === tab && catalog.value)
      activeEditor.value?.refreshAfterReorder(catalog.value.documents)
  } finally {
    pendingOrder.value = undefined
  }
}

async function folderChanged(id: string, deleted = false) {
  const dialog = folderDialog.value
  if (!dialog) return
  folderDialog.value = undefined
  const tab = dialog.catalog.entry.id
  notifyDocsChanged(tab)
  addToast('success', deleted ? '目录已删除' : dialog.folder ? '目录已更新' : '目录已创建')
  if (collection.value !== tab || !catalog.value) return
  query.value = ''
  revealedFolder.value = deleted ? undefined : id
  await refreshCatalog(catalog.value)
  if (
    collection.value === tab &&
    route.name === 'admin-doc-create' &&
    folderQuery.value === id &&
    (deleted ||
      !catalog.value?.folders.some((folder) => folder.id === id && canStoreDocuments(tab, folder)))
  ) {
    await router.replace(docManagementLocation(tab))
  }
}

async function entrySaved(entry: DocEntry) {
  const created = !entryDialog.value?.entry
  entryDialog.value = undefined
  if (!notifyDocsChanged('entries')) reload()
  addToast('success', created ? '入口已创建' : '入口已更新')
  if (created) {
    sidebarOpen.value = false
    directoryCollapsed.value = false
    await router.push(docManagementLocation(entry.id))
  }
}

async function entryDeleted(id: DocCollection) {
  entryDialog.value = undefined
  sidebarOpen.value = false
  const next = entries.value?.collections.find((entry) => entry.id !== id)
  if (!notifyDocsChanged('entries')) reload()
  addToast('success', '入口已删除')
  await router.replace(next ? docManagementLocation(next.id) : { name: 'admin-docs' })
}

async function moveEntry(from: number, to: number) {
  try {
    await reorderEntries(from, to)
  } catch (cause) {
    addToast('error', cause instanceof Error ? cause.message : '入口排序保存失败')
  }
}

async function pickCollection(value: string | number | null) {
  const tab = collectionOptions.value.find((option) => option.value === value)?.value
  if (!tab || tab === collection.value) return
  const result = await router.push(docManagementLocation(tab))
  if (!isNavigationFailure(result)) sidebarOpen.value = false
}

async function openDocument(id: string) {
  const result = await router.push(docEditLocation(id))
  if (!isNavigationFailure(result) || id === activeId.value) sidebarOpen.value = false
}

async function createDocument(folder: string) {
  const result = await router.push({
    name: 'admin-doc-create',
    query: { folder },
  })
  if (!isNavigationFailure(result)) {
    sidebarOpen.value = false
    query.value = ''
  }
}

function updateCatalog(doc: DocSummary) {
  notifyDocsChanged(collection.value)
  if (!catalog.value) return
  const documents = [...catalog.value.documents]
  const index = documents.findIndex(({ id }) => id === doc.id)
  const movedOrCreated = documents[index]?.folderId !== doc.folderId
  if (index < 0) documents.push(doc)
  else documents[index] = doc
  catalog.value = { ...catalog.value, documents, canDeleteEntry: false }
  if (movedOrCreated) void refreshCatalog(catalog.value)
}

async function removeDocument(doc: DocSummary) {
  if (!authStore.isSuperAdmin || deletingId.value) return
  const tab = collection.value
  const isActive = () => collection.value === tab && activeId.value === doc.id
  if (isActive() && activeEditor.value?.saving) return
  const warning = isActive() ? '该文档如有未保存修改，也会一并丢失。' : ''
  if (!(await confirm(`确定永久删除「${doc.title}」吗？${warning}`))) return
  if (!authStore.isSuperAdmin || deletingId.value || (isActive() && activeEditor.value?.saving))
    return

  deletingId.value = doc.id
  try {
    await api.delete(`/api/docs/admin/${tab}/${encodeURIComponent(doc.id)}`, {
      body: { version: doc.version },
    })
  } catch (cause) {
    addToast('error', cause instanceof Error ? cause.message : '文档删除失败')
    return
  } finally {
    deletingId.value = ''
  }
  notifyDocsChanged(tab)
  if (collection.value === tab && catalog.value) {
    const documents = catalog.value.documents.filter(({ id }) => id !== doc.id)
    // 只有超管可删除文档，其目录涵盖所有级别。删除入口前服务端仍会加锁查空。
    catalog.value = {
      ...catalog.value,
      documents,
      canDeleteEntry: authStore.isSuperAdmin && documents.length === 0,
    }
    void refreshCatalog(catalog.value)
  }
  addToast('success', '文档已删除')
  if (isActive()) {
    activeEditor.value?.discardDeletedDocument()
    sidebarOpen.value = false
    await nextTick()
    await router.replace(docManagementLocation(tab))
  }
}
</script>

<template>
  <section
    class="doc-workspace"
    :class="{ compact: isCompact, 'directory-collapsed': !isCompact && directoryCollapsed }"
  >
    <Teleport :to="toolsTarget" defer>
      <div class="entry-actions">
        <button
          v-if="entries?.choices.length"
          type="button"
          class="vc-doc-button doc-settings-trigger"
          title="新建入口"
          aria-label="新建入口"
          aria-haspopup="dialog"
          @click="openEntryDialog()"
        >
          <BookPlus :size="17" aria-hidden="true" /><span>新建入口</span>
        </button>
        <button
          ref="settingsTrigger"
          class="vc-doc-button doc-settings-trigger"
          type="button"
          title="文档编辑设置"
          aria-label="文档编辑设置"
          aria-haspopup="dialog"
          @click="settingsOpen = true"
        >
          <Settings :size="17" aria-hidden="true" /><span>设置</span>
        </button>
      </div>
    </Teleport>
    <DocumentEntryDialog
      v-if="entryDialog && entries"
      :entry="entryDialog.entry"
      :choices="entries.choices"
      :can-delete="!!catalog?.canDeleteEntry && catalog.entry.id === entryDialog.entry?.id"
      @deleted="entryDeleted"
      @close="entryDialog = undefined"
      @saved="entrySaved"
    />
    <DocumentTransferDialog
      v-if="transferDialog && entries"
      :catalog="transferDialog.catalog"
      :source="transferDialog.source"
      :entries="entries.collections"
      @close="transferDialog = undefined"
      @moved="transferred"
    />
    <DocumentFolderDialog
      v-if="folderDialog"
      :catalog="folderDialog.catalog"
      :folder="folderDialog.folder"
      @saved="folderChanged"
      @deleted="folderChanged($event, true)"
      @close="folderDialog = undefined"
    />
    <MarkdownEditorSettings
      v-model="preferences"
      v-model:open="settingsOpen"
      title="文档编辑设置"
      :return-focus="activeEditor?.moreTrigger ?? settingsTrigger"
    >
      <template #before="{ draft }">
        <SettingRow label="默认展开层级">
          <CustomSelect
            :model-value="draft.folderDepth"
            :options="folderDepthOptions"
            aria-label="默认展开层级"
            width="145px"
            size="sm"
            @change="draft.folderDepth = $event === 'active' || $event === '2' ? $event : '1'"
          />
        </SettingRow>
        <SettingRow v-model="draft.colorByVisibility" label="颜色区分文档权限" />
        <DocumentColorSettings
          v-if="draft.colorByVisibility && entries?.choices.length"
          v-model="draft.visibilityColors"
          :levels="entries.choices"
        />
        <SettingRow v-model="draft.hideTitle" label="隐藏文档标题栏" />
      </template>
    </MarkdownEditorSettings>
    <component
      :is="useDrawer ? Drawer : 'aside'"
      v-bind="useDrawer ? { ...drawerProps, open: sidebarOpen, returnFocus: directoryTrigger } : {}"
      @close="sidebarOpen = false"
    >
      <div :id="directoryId" class="workspace-directory" :inert="!isCompact && directoryCollapsed">
        <header v-if="collectionOptions.length" class="directory-heading">
          <div class="collection-picker">
            <LoaderCircle
              v-if="savingOrder"
              class="collection-icon order-spinner"
              :size="18"
              role="status"
              aria-label="正在保存入口顺序"
            />
            <Library v-else class="collection-icon" :size="18" aria-hidden="true" />
            <DocumentEntrySelect
              :model-value="canEnter ? collection : null"
              :options="collectionOptions"
              :reorderable="!savingOrder && !!entries?.choices.length"
              @update:model-value="pickCollection"
              @reorder="moveEntry"
            />
          </div>
          <button
            v-if="catalog"
            type="button"
            class="entry-access"
            aria-haspopup="dialog"
            aria-label="编辑入口"
            :title="'编辑入口 · ' + catalog.entry.name"
            @click="openEntryDialog(catalog.entry)"
          >
            <span><ShieldCheck :size="15" aria-hidden="true" />入口最低权限</span>
            <span
              >{{ visibilityLabels[catalog.entry.visibility]
              }}<Pencil :size="14" aria-hidden="true"
            /></span>
          </button>
        </header>
        <div v-if="catalog" class="directory-tools">
          <label class="directory-search">
            <LoaderCircle
              v-if="reordering"
              class="order-spinner"
              :size="15"
              role="status"
              aria-label="正在保存排序"
            />
            <Search v-else :size="15" aria-hidden="true" />
            <input
              v-model="query"
              type="search"
              aria-label="搜索文档"
              placeholder="搜索文档或目录"
            />
          </label>
          <button
            type="button"
            class="vc-doc-button directory-create"
            aria-label="新建目录"
            title="新建目录"
            aria-haspopup="dialog"
            @click="openFolderDialog()"
          >
            <FolderPlus :size="17" aria-hidden="true" />
          </button>
          <button
            type="button"
            class="vc-doc-button directory-create"
            title="新建文档"
            aria-label="新建文档"
            :disabled="!canCreateDoc"
            @click="pickingFolder = true"
          >
            <Plus :size="19" aria-hidden="true" />
          </button>
        </div>
        <nav
          v-if="catalog?.folders.length"
          class="directory-tree"
          :aria-label="catalog.entry.name + '目录'"
        >
          <DocumentTree
            :catalog="pendingOrder?.snapshot === catalog ? pendingOrder.preview : catalog"
            :collection="collection"
            :active-folder="revealedFolder ?? activeFolder"
            :active-document="activeId"
            :search="query"
            :default-depth="preferences.folderDepth"
            :visibility-colors="
              preferences.colorByVisibility ? preferences.visibilityColors : undefined
            "
            :can-delete="authStore.isSuperAdmin"
            :can-transfer="canTransfer"
            @transfer="openTransfer"
            :delete-pending="Boolean(deletingId) || reordering"
            :reordering="reordering"
            @reorder="reorderTree"
            @create="createDocument"
            @edit-folder="openFolderDialog"
            @open="openDocument"
            @delete="removeDocument"
          />
        </nav>
        <p v-else-if="loading" class="directory-message" role="status">正在加载目录</p>
        <div v-else-if="error" class="directory-message" role="alert">
          <p>{{ error }}</p>
          <button type="button" class="vc-doc-button" @click="reload">重试</button>
        </div>
        <p v-else class="directory-message">
          {{ collectionOptions.length ? '暂无目录' : '暂无可用入口' }}
        </p>
      </div>
      <SidebarEdgeToggle
        v-if="!isCompact && !directoryCollapsed"
        :id="collapseButtonId"
        class="directory-edge-toggle"
        :collapsed="false"
        :controls="directoryId"
        label="收起文档目录"
        @toggle="collapseDirectory"
      />
    </component>

    <div v-if="!isCompact || editing" class="workspace-content">
      <RouterView v-slot="{ Component }">
        <component
          :is="Component"
          v-if="Component && catalog"
          :key="activeId || route.fullPath"
          ref="activeEditor"
          :collection="collection"
          :catalog="catalog"
          :preferences="preferences"
          :entries="entries?.collections"
          :reordering="reordering"
          :deleting="Boolean(deletingId) && deletingId === activeId"
          @saved="updateCatalog"
          :can-create-entry="Boolean(entries?.choices.length)"
          @request-entry="openEntryDialog()"
          @request-settings="settingsOpen = true"
          @request-delete="removeDocument"
          :can-transfer="canTransfer"
          @request-transfer="transferDocument"
        >
          <template v-if="showDirectoryTrigger" #directory>
            <button
              type="button"
              class="vc-doc-button admin-trigger"
              aria-label="打开后台导航"
              @click="openNavigation"
            >
              <Menu :size="18" />
            </button>
            <button
              ref="directoryTrigger"
              type="button"
              class="vc-doc-button directory-trigger"
              :aria-label="directoryTriggerLabel"
              :title="directoryTriggerLabel"
              :aria-expanded="useDrawer && sidebarOpen"
              :aria-controls="directoryId"
              @click="openDirectory"
            >
              <PanelLeftOpen :size="17" aria-hidden="true" /><span>目录</span>
            </button>
          </template>
        </component>
        <div v-else class="workspace-empty">
          <template v-if="!Component && catalog">
            <div class="collection-cover" aria-hidden="true">
              <BookOpenText :size="30" :stroke-width="1.6" />
            </div>
            <h2>{{ catalog.entry.name }}</h2>
            <p>{{ catalog.folders.length }} 个目录 · {{ catalog.documents.length }} 篇文档</p>
          </template>
          <p v-else-if="loading" role="status">正在加载文档目录</p>
          <p v-else-if="!error && !collectionOptions.length">暂无可用入口</p>
          <template v-else-if="error && isCompact">
            <p role="alert">{{ error }}</p>
            <button class="vc-doc-button" type="button" @click="reload">重试</button>
          </template>
          <div class="workspace-empty-actions">
            <button
              v-if="showDirectoryTrigger"
              ref="directoryTrigger"
              class="vc-doc-button"
              type="button"
              :aria-label="directoryTriggerLabel"
              :aria-expanded="useDrawer && sidebarOpen"
              :aria-controls="directoryId"
              @click="openDirectory"
            >
              <PanelLeftOpen :size="17" aria-hidden="true" /><span>目录</span>
            </button>
            <button
              v-if="!Component && canCreateDoc"
              class="vc-doc-button primary"
              type="button"
              @click="pickingFolder = true"
            >
              <Plus :size="17" aria-hidden="true" /> 新建文档
            </button>
            <button
              v-else-if="!Component && catalog"
              type="button"
              class="vc-doc-button primary"
              @click="openFolderDialog()"
            >
              <FolderPlus :size="17" aria-hidden="true" /> 新建目录
            </button>
          </div>
        </div>
      </RouterView>
    </div>

    <DocumentFolderPicker
      v-if="catalog"
      v-model:open="pickingFolder"
      :catalog="catalog"
      :collection="collection"
      @select="createDocument"
    />
  </section>
</template>

<style>
.vc-doc-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 34px;
  padding: 0 11px;
  border: 1px solid var(--border-color);
  border-radius: 7px;
  background: var(--bg-card);
  color: var(--text-primary);
  font: inherit;
  font-size: var(--font-size-small);
  font-weight: 600;
  text-decoration: none;
  cursor: pointer;
}
.vc-doc-button:hover {
  background: var(--bg-hover);
}
.vc-doc-button.primary {
  border-color: transparent;
  background: var(--accent-bg);
  color: var(--accent-text);
}
.vc-doc-button.primary:hover {
  border-color: var(--accent);
}
.vc-doc-button:disabled {
  opacity: 0.5;
  cursor: default;
}
</style>

<style scoped>
.doc-workspace {
  display: grid;
  grid-template-columns: clamp(252px, 20vw, 304px) minmax(0, 1fr);
  height: 100%;
  min-height: 0;
  color: var(--text-primary);
  background: var(--bg-card);
}
.doc-workspace > aside {
  position: relative;
  min-width: 0;
  min-height: 0;
  border-right: 1px solid var(--border-light);
}
.doc-workspace.directory-collapsed {
  grid-template-columns: 0 minmax(0, 1fr);
}
.directory-collapsed > aside {
  border-right: 0;
}
.directory-collapsed .workspace-directory {
  visibility: hidden;
}
.directory-edge-toggle {
  z-index: 12;
}
.directory-trigger,
.admin-trigger {
  flex: none;
  background: transparent;
  border: 0;
  padding-inline: 8px;
  color: var(--text-secondary);
}
@media (min-width: 769px) {
  .admin-trigger {
    display: none;
  }
}
@media (max-width: 600px) {
  .directory-trigger span {
    display: none;
  }
}
.doc-workspace:has(.writing-workspace.is-focused) {
  grid-template-columns: minmax(0, 1fr);
}
.doc-workspace:has(.writing-workspace.is-focused) > aside {
  display: none;
}
.doc-workspace.compact {
  grid-template-columns: minmax(0, 1fr);
}
.workspace-directory {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  padding: 16px 12px 8px;
  background: var(--bg-subtle);
}
.directory-heading {
  display: grid;
  gap: 4px;
  padding-bottom: 9px;
  border-bottom: 1px solid var(--border-light);
}
.collection-picker {
  position: relative;
  min-width: 0;
}
.collection-icon {
  position: absolute;
  z-index: 1;
  top: 50%;
  left: 10px;
  transform: translateY(-50%);
  color: var(--accent-text);
  pointer-events: none;
}
.collection-picker :deep(.select-trigger) {
  height: 42px;
  padding-left: 38px;
  border-radius: 9px;
  background: var(--bg-card);
}
.collection-picker :deep(.trigger-text) {
  font-size: var(--font-size-body-lg);
  font-weight: 650;
}
.collection-picker :deep(.select-trigger[aria-disabled='true']) {
  opacity: 1;
  cursor: default;
}
.collection-picker :deep([aria-disabled='true'] .trigger-arrow) {
  display: none;
}
.entry-access,
.entry-access > span {
  display: flex;
  align-items: center;
  gap: 6px;
}
.entry-access {
  justify-content: space-between;
  min-height: 34px;
  padding-inline: 8px;
  background: transparent;
  border: 0;
  border-radius: 7px;
  color: var(--text-secondary);
  font: inherit;
  font-size: var(--font-size-small);
  cursor: pointer;
}
.entry-access span + span {
  font-weight: 600;
}
.entry-access:hover,
.entry-access:focus-visible {
  color: var(--accent-text);
  background: var(--bg-card);
}
.directory-tools {
  display: flex;
  align-items: stretch;
  gap: 6px;
  margin-block: 13px 10px;
}
.directory-search {
  display: flex;
  flex: 1;
  align-items: center;
  gap: 7px;
  min-width: 0;
  padding: 0 8px;
  border: 1px solid var(--border-color);
  border-radius: 7px;
  color: var(--text-muted);
  background: var(--bg-card);
}
.directory-search:focus-within {
  outline: 2px solid var(--accent);
  outline-offset: -1px;
}
.directory-search svg {
  flex: none;
}
.order-spinner {
  color: var(--accent-text);
  animation: order-spin 0.85s linear infinite;
}
@keyframes order-spin {
  to {
    rotate: 360deg;
  }
}
.directory-search input {
  width: 100%;
  min-width: 0;
  border: 0;
  outline: 0;
  background: transparent;
  color: var(--text-primary);
  font: inherit;
  font-size: var(--font-size-small);
}
.directory-create {
  flex: none;
  width: 34px;
  padding: 0;
}
.directory-tree {
  min-height: 0;
  overflow-y: auto;
}
.directory-message {
  margin: 10px 7px;
  color: var(--text-muted);
  font-size: var(--font-size-small);
}
.workspace-content {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
}
.workspace-empty {
  display: flex;
  flex: 1;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  gap: 8px;
  padding: 24px;
  color: var(--text-secondary);
}
.collection-cover {
  display: grid;
  place-items: center;
  width: 62px;
  height: 62px;
  margin-bottom: 8px;
  border-radius: 18px;
  background: var(--accent-bg);
}
.workspace-empty h2 {
  margin: 0;
  max-width: 100%;
  overflow-wrap: anywhere;
  text-align: center;
  color: var(--text-primary);
  font-size: var(--font-size-title);
}
.workspace-empty p {
  margin: 0;
  font-size: var(--font-size-body);
  color: var(--text-muted);
}
.workspace-empty svg {
  color: var(--accent-text);
}
.workspace-empty-actions {
  margin-top: 14px;
  display: flex;
  gap: 8px;
}
.workspace-empty-actions:empty {
  display: none;
}
.entry-actions {
  display: flex;
  gap: 8px;
}
@media (max-width: 480px) {
  .entry-actions {
    gap: 4px;
  }
  .doc-settings-trigger {
    padding-inline: 8px;
  }
  .doc-settings-trigger span {
    display: none;
  }
}
</style>
