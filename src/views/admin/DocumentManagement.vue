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
import { BookOpenText, PanelLeftOpen, Plus, Search, Settings } from '@lucide/vue'
import CustomSelect from '@/components/common/CustomSelect.vue'
import Drawer from '@/components/common/Drawer.vue'
import MarkdownEditorSettings from '@/components/common/MarkdownEditorSettings.vue'
import SidebarEdgeToggle from '@/components/common/SidebarEdgeToggle.vue'
import { useConfirm } from '@/composables/useConfirm'
import { useToast } from '@/composables/useToast'
import { STORAGE_KEYS } from '@/config/storage-keys'
import { api } from '@/lib/request'
import { getStorage, setStorage } from '@/lib/storage'
import { useAuthStore } from '@/stores/auth'
import type { DocEditorPreferences } from '@/docs/types'
import {
  docCollectionLabels,
  fetchDocCatalog,
  type DocCatalog,
  type DocCollection,
  type DocSummary,
} from '@/docs/api'
import DocumentFolderPicker from './docs/DocumentFolderPicker.vue'
import DocumentTree from './docs/DocumentTree.vue'
import type DocumentEditor from './DocumentEditor.vue'

defineProps<{ actionsId: string }>()
const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()
const { confirm } = useConfirm()
const { addToast } = useToast()
const collections = ['help', 'kb'] as const
const collection = computed<DocCollection>(() =>
  (route.params.collection ?? route.query.tab) === 'kb' ? 'kb' : 'help',
)
const activeId = computed(() => (typeof route.params.id === 'string' ? route.params.id : ''))
const editing = computed(() => route.name === 'admin-doc-edit' || route.name === 'admin-doc-create')
const catalog = shallowRef<DocCatalog>()
const activeEditor = useTemplateRef<InstanceType<typeof DocumentEditor>>('activeEditor')
const deletingId = ref('')
const activeFolder = computed(
  () =>
    catalog.value?.documents.find(({ id }) => id === activeId.value)?.folderId ??
    (typeof route.query.folder === 'string' ? route.query.folder : undefined),
)
const query = ref('')
const loading = ref(true)
const error = ref('')
const retry = ref(0)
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

watch(
  [collection, retry],
  async ([tab], _, onCleanup) => {
    const controller = new AbortController()
    onCleanup(() => controller.abort())
    catalog.value = undefined
    loading.value = true
    error.value = ''
    query.value = ''
    try {
      const result = await fetchDocCatalog(tab, controller.signal)
      if (!controller.signal.aborted) catalog.value = result
    } catch (cause) {
      if (!controller.signal.aborted)
        error.value = cause instanceof Error ? cause.message : '目录加载失败'
    } finally {
      if (!controller.signal.aborted) loading.value = false
    }
  },
  { immediate: true },
)

async function pickCollection(tab: DocCollection) {
  if (tab === collection.value) return
  const result = await router.push({
    name: 'admin-docs',
    query: { tab: tab === 'kb' ? 'kb' : undefined },
  })
  if (!isNavigationFailure(result)) sidebarOpen.value = false
}

async function openDocument(id: string) {
  const result = await router.push({
    name: 'admin-doc-edit',
    params: { collection: collection.value, id },
  })
  if (!isNavigationFailure(result) || id === activeId.value) sidebarOpen.value = false
}

async function createDocument(folder: string) {
  const result = await router.push({
    name: 'admin-doc-create',
    params: { collection: collection.value },
    query: { folder },
  })
  if (!isNavigationFailure(result)) {
    sidebarOpen.value = false
    query.value = ''
  }
}

function updateCatalog(doc: DocSummary) {
  if (!catalog.value) return
  const documents = [...catalog.value.documents]
  const index = documents.findIndex(({ id }) => id === doc.id)
  if (index < 0) documents.push(doc)
  else documents[index] = doc
  catalog.value = { ...catalog.value, documents }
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
  if (collection.value === tab && catalog.value) {
    catalog.value = {
      ...catalog.value,
      documents: catalog.value.documents.filter(({ id }) => id !== doc.id),
    }
  }
  addToast('success', '文档已删除')
  if (isActive()) {
    activeEditor.value?.discardDeletedDocument()
    sidebarOpen.value = false
    await nextTick()
    await router.replace({ name: 'admin-docs', query: { tab: tab === 'kb' ? 'kb' : undefined } })
  }
}
</script>

<template>
  <section
    class="doc-workspace"
    :class="{ compact: isCompact, 'directory-collapsed': !isCompact && directoryCollapsed }"
  >
    <Teleport :to="`#${actionsId}`" defer>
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
    </Teleport>
    <MarkdownEditorSettings
      v-model="preferences"
      v-model:open="settingsOpen"
      title="文档编辑设置"
      :return-focus="settingsTrigger"
    >
      <template #before="{ draft }">
        <div class="editor-setting">
          <strong>默认展开层级</strong>
          <CustomSelect
            :model-value="draft.folderDepth"
            :options="folderDepthOptions"
            aria-label="默认展开层级"
            width="145px"
            size="sm"
            @change="draft.folderDepth = $event === 'active' || $event === '2' ? $event : '1'"
          />
        </div>
        <div class="editor-setting">
          <div>
            <strong>隐藏文档标题栏</strong>
            <small>新建文档时仍会显示标题输入框。</small>
          </div>
          <button
            class="setting-switch"
            type="button"
            role="switch"
            aria-label="隐藏文档标题栏"
            :aria-checked="draft.hideTitle"
            @click="draft.hideTitle = !draft.hideTitle"
          >
            <span aria-hidden="true"></span>
          </button>
        </div>
      </template>
    </MarkdownEditorSettings>
    <component
      :is="useDrawer ? Drawer : 'aside'"
      v-bind="useDrawer ? { ...drawerProps, open: sidebarOpen, returnFocus: directoryTrigger } : {}"
      @close="sidebarOpen = false"
    >
      <div :id="directoryId" class="workspace-directory" :inert="!isCompact && directoryCollapsed">
        <div class="collection-tabs" role="group" aria-label="文档类型">
          <button
            v-for="tab in collections"
            :key="tab"
            type="button"
            :aria-pressed="tab === collection"
            @click="pickCollection(tab)"
          >
            {{ docCollectionLabels[tab] }}
          </button>
        </div>
        <div class="directory-tools">
          <label class="directory-search">
            <Search :size="15" aria-hidden="true" />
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
            title="新建文档"
            aria-label="新建文档"
            :disabled="!catalog?.folders.length"
            @click="pickingFolder = true"
          >
            <Plus :size="19" aria-hidden="true" />
          </button>
        </div>
        <nav
          v-if="catalog?.folders.length"
          class="directory-tree"
          :aria-label="docCollectionLabels[collection] + '目录'"
        >
          <DocumentTree
            :catalog="catalog"
            :collection="collection"
            :active-folder="activeFolder"
            :active-document="activeId"
            :search="query"
            :default-depth="preferences.folderDepth"
            :can-delete="authStore.isSuperAdmin"
            :delete-pending="Boolean(deletingId)"
            @create="createDocument"
            @open="openDocument"
            @delete="removeDocument"
          />
        </nav>
        <p v-else-if="loading" class="directory-message" role="status">正在加载目录</p>
        <div v-else-if="error" class="directory-message" role="alert">
          <p>{{ error }}</p>
          <button type="button" class="vc-doc-button" @click="retry++">重试</button>
        </div>
        <p v-else class="directory-message">暂无目录</p>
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
          :deleting="Boolean(deletingId) && deletingId === activeId"
          @saved="updateCatalog"
          @request-delete="removeDocument"
        >
          <template v-if="showDirectoryTrigger" #directory>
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
              <PanelLeftOpen :size="16" aria-hidden="true" /> 目录
            </button>
          </template>
        </component>
        <div v-else class="workspace-empty">
          <template v-if="!Component && catalog?.folders.length">
            <BookOpenText :size="27" :stroke-width="1.5" aria-hidden="true" />
            <p>从目录打开文档</p>
          </template>
          <p v-else-if="loading" role="status">正在加载文档目录</p>
          <button
            v-else-if="error && isCompact"
            class="vc-doc-button"
            type="button"
            @click="retry++"
          >
            目录加载失败，重试
          </button>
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
              <PanelLeftOpen :size="16" aria-hidden="true" /> 目录
            </button>
            <button
              v-if="!Component && catalog?.folders.length"
              class="vc-doc-button primary"
              type="button"
              @click="pickingFolder = true"
            >
              <Plus :size="17" aria-hidden="true" /> 新建文档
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
  grid-template-columns: clamp(230px, 19vw, 272px) minmax(0, 1fr);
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
.directory-trigger {
  flex: none;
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
.collection-tabs {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 3px;
  padding: 3px;
  border: 1px solid var(--border-light);
  border-radius: 8px;
  background: var(--bg-card);
}
.collection-tabs button {
  min-height: 32px;
  border: 0;
  border-radius: 5px;
  background: transparent;
  color: var(--text-secondary);
  font: inherit;
  font-size: var(--font-size-small);
  cursor: pointer;
}
.collection-tabs button[aria-pressed='true'] {
  color: var(--accent-text);
  background: var(--accent-bg);
  font-weight: 650;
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
  gap: 14px;
  padding: 24px;
  color: var(--text-secondary);
}
.workspace-empty p {
  margin: 0;
}
.workspace-empty svg {
  color: var(--accent-text);
}
.workspace-empty-actions {
  display: flex;
  gap: 8px;
}
.workspace-empty-actions:empty {
  display: none;
}
@media (max-width: 480px) {
  .doc-settings-trigger span {
    display: none;
  }
}
</style>
