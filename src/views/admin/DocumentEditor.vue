<script setup lang="ts">
import {
  computed,
  nextTick,
  onMounted,
  onUnmounted,
  ref,
  shallowRef,
  useTemplateRef,
  watch,
} from 'vue'
import { onBeforeRouteLeave, onBeforeRouteUpdate, useRoute, useRouter } from 'vue-router'
import { ChevronDown, ExternalLink, FolderOpen, Pencil, Trash2 } from '@lucide/vue'
import MarkdownEditor from '@/components/common/MarkdownEditor.vue'
import CustomSelect from '@/components/common/CustomSelect.vue'
import { visibilityLabels, visibilityOptions } from '@/docs/access'
import { useConfirm } from '@/composables/useConfirm'
import { useToast } from '@/composables/useToast'
import { api } from '@/lib/request'
import { useAuthStore } from '@/stores/auth'
import type { DocEditorPreferences } from '@/docs/types'
import {
  canStoreDocuments,
  docEditLocation,
  docLocation,
  fetchDoc,
  type DocCatalog,
  type DocCollection,
  type DocDetail,
  type DocSummary,
} from '@/docs/api'
import DocumentFolderPicker from './docs/DocumentFolderPicker.vue'

const props = defineProps<{
  collection: DocCollection
  catalog: DocCatalog
  preferences: DocEditorPreferences
  deleting: boolean
  reordering?: boolean
  canTransfer?: boolean
}>()
const emit = defineEmits<{
  saved: [doc: DocSummary]
  'request-delete': [doc: DocSummary]
  'request-transfer': [id: string]
}>()
const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()
const { addToast } = useToast()
const { confirm } = useConfirm()
const id = computed(() => (typeof route.params.id === 'string' ? route.params.id : ''))
const startFolder = computed(() =>
  typeof route.query.folder === 'string' ? route.query.folder : '',
)
const bodyEditor = useTemplateRef<InstanceType<typeof MarkdownEditor>>('bodyEditor')
const titleInput = useTemplateRef<HTMLInputElement>('titleInput')

const options = computed(() => visibilityOptions(props.catalog.choices))
function newForm(folderId = '') {
  return {
    folderId,
    title: '',
    markdown: '',
    version: 0,
    visibility: props.catalog.entry.visibility,
  }
}
const form = ref(newForm())
const original = shallowRef<typeof form.value>()
const dirty = computed(
  () =>
    original.value &&
    (form.value.folderId !== original.value.folderId ||
      form.value.title !== original.value.title ||
      form.value.markdown !== original.value.markdown ||
      form.value.visibility !== original.value.visibility),
)

const titleRevealed = ref(false)
const showTitleInput = computed(
  () => !props.preferences.hideTitle || !id.value || titleRevealed.value,
)
const loading = ref(true)
const saving = ref(false)
const busy = computed(() => saving.value || props.deleting || props.reordering)
const pickingFolder = ref(false)
const loadError = ref('')
const showEditorControls = computed(() => !loading.value && !loadError.value)
const saveError = ref('')
const retry = ref(0)

const folderPath = computed(() => {
  const folders = new Map(props.catalog.folders.map((folder) => [folder.id, folder]))
  const path = []
  let folder = folders.get(form.value.folderId)
  while (folder) {
    path.unshift(folder.title)
    folder = folder.parentId ? folders.get(folder.parentId) : undefined
  }
  return path.join(' / ')
})

watch(
  [id, startFolder, retry],
  async ([docId, folder], _, onCleanup) => {
    const controller = new AbortController()
    onCleanup(() => controller.abort())
    loading.value = true
    loadError.value = ''
    saveError.value = ''
    titleRevealed.value = false
    form.value = newForm()
    original.value = undefined
    try {
      if (docId) {
        const doc = await fetchDoc(props.collection, docId, controller.signal)
        if (controller.signal.aborted) return
        const { title, folderId, markdown, version, visibility } = doc
        form.value = { title, folderId, markdown, version, visibility }
      } else {
        const target = props.catalog.folders.find((item) => item.id === folder)
        const canWrite = target && canStoreDocuments(props.collection, target)
        form.value = newForm(canWrite ? target.id : '')
      }
      original.value = { ...form.value }
    } catch (cause) {
      if (!controller.signal.aborted)
        loadError.value = cause instanceof Error ? cause.message : '文档加载失败'
    } finally {
      if (!controller.signal.aborted) {
        loading.value = false
        if (!docId) void nextTick(() => titleInput.value?.focus())
      }
    }
  },
  { immediate: true },
)

watch(
  () => props.preferences.hideTitle,
  () => {
    titleRevealed.value = false
  },
)

function focusTitle() {
  titleRevealed.value = true
  void nextTick(() => titleInput.value?.focus())
}

function toggleTitle() {
  if (titleRevealed.value) titleRevealed.value = false
  else focusTitle()
}

async function save() {
  if (busy.value || loading.value || loadError.value) return
  bodyEditor.value?.flush()
  if (!dirty.value) return
  saveError.value = ''
  const { folderId, markdown, version, visibility } = form.value
  const title = form.value.title.trim()
  if (!title) {
    saveError.value = '请输入文档标题。'
    focusTitle()
    return
  }
  if (!folderId) {
    pickingFolder.value = true
    return
  }
  if (!markdown.trim()) {
    saveError.value = '请输入文档正文。'
    return
  }
  const visibilityChanged = visibility !== original.value?.visibility
  if (!props.catalog.choices.includes(visibility)) {
    saveError.value = '当前权限已变化，请保留修改并重新打开文档'
    return
  }
  const path = `/api/docs/admin/${props.collection}`
  const editId = id.value
  const values = {
    title,
    folderId,
    markdown,
    entryVersion: props.catalog.entry.version,
    ...(!editId || visibilityChanged ? { visibility } : {}),
  }
  saving.value = true
  try {
    const levels = props.catalog.choices
    if (
      editId &&
      original.value &&
      levels.indexOf(visibility) < levels.indexOf(original.value.visibility)
    ) {
      if (!(await confirm(`将「${title}」的可见范围扩大至「${visibilityLabels[visibility]}」吗？`)))
        return
    }
    const { data } = editId
      ? await api.put<{ data: DocDetail }>(`${path}/${encodeURIComponent(editId)}`, {
          ...values,
          version,
        })
      : await api.post<{ data: DocDetail }>(path, values)
    if (data.visibility !== visibility) {
      saveError.value = '返回的文档可见范围与设置不一致，请重新打开文档核对'
      return
    }
    form.value = { ...form.value, title: data.title, version: data.version }
    original.value = { ...form.value }
    emit('saved', {
      id: data.id,
      title: data.title,
      folderId: data.folderId,
      version: data.version,
      visibility: data.visibility,
    })
    addToast('success', '文档已保存')
    if (!editId) {
      await router.replace(docEditLocation(data.id))
    }
  } catch (cause) {
    saveError.value = cause instanceof Error ? cause.message : '文档保存失败'
  } finally {
    saving.value = false
  }
}

function requestDelete() {
  const savedDocument = original.value
  if (!authStore.isSuperAdmin || !id.value || !savedDocument || busy.value) return
  emit('request-delete', {
    id: id.value,
    title: savedDocument.title,
    folderId: savedDocument.folderId,
    version: savedDocument.version,
    visibility: savedDocument.visibility,
  })
}

function discardDeletedDocument() {
  original.value = undefined
}
function hasPendingChanges() {
  bodyEditor.value?.flush()
  return dirty.value || saving.value
}
// 排序或移动会更新版本。读回被影响的文档，避免下次保存时写回旧目录。
function refreshAfterReorder(documents: DocSummary[]) {
  if (!id.value || hasPendingChanges()) return
  const current = documents.find((doc) => doc.id === id.value)
  if (!current || current.version !== original.value?.version) retry.value++
}
defineExpose({ saving, dirty, hasPendingChanges, discardDeletedDocument, refreshAfterReorder })

function confirmLeave() {
  if (props.deleting) return false
  bodyEditor.value?.flush()
  if (!dirty.value) return true
  if (saving.value) return false
  return confirm('本次修改尚未保存。确定离开文档编辑吗？')
}
onBeforeRouteLeave(confirmLeave)
onBeforeRouteUpdate(confirmLeave)

function onBeforeUnload(event: BeforeUnloadEvent) {
  bodyEditor.value?.flush()
  if (dirty.value) event.preventDefault()
}
function onShortcut(event: KeyboardEvent) {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
    event.preventDefault()
    void save()
  }
}
onMounted(() => {
  window.addEventListener('beforeunload', onBeforeUnload)
  window.addEventListener('keydown', onShortcut)
})
onUnmounted(() => {
  window.removeEventListener('beforeunload', onBeforeUnload)
  window.removeEventListener('keydown', onShortcut)
})
</script>

<template>
  <div class="writing-workspace">
    <header v-if="$slots.directory || showEditorControls" class="writing-header">
      <div class="writing-location">
        <slot name="directory" />
        <button
          v-if="showEditorControls"
          class="folder-location"
          type="button"
          :disabled="busy"
          :title="folderPath"
          aria-label="更换文档目录"
          @click="pickingFolder = true"
        >
          <FolderOpen :size="16" aria-hidden="true" />
          <span
            >{{ catalog.entry.name
            }}<template v-if="folderPath"> / {{ folderPath }}</template></span
          >
          <ChevronDown :size="14" aria-hidden="true" />
        </button>
      </div>
      <div v-if="showEditorControls" class="visibility">
        <span>文档权限</span>
        <CustomSelect
          v-model="form.visibility"
          :options="options"
          :disabled="busy || options.length < 2"
          aria-label="文档权限"
          size="sm"
          width="112px"
        />
      </div>
      <div v-if="showEditorControls" class="writing-actions">
        <span class="save-state" role="status">{{
          deleting ? '正在删除' : saving ? '正在保存' : dirty ? '有未保存修改' : id ? '已保存' : ''
        }}</span>
        <button
          v-if="id && preferences.hideTitle"
          type="button"
          class="vc-doc-button"
          :disabled="busy"
          :aria-expanded="showTitleInput"
          :title="titleRevealed ? '收起文档标题栏' : '编辑文档标题'"
          :aria-label="titleRevealed ? '收起文档标题栏' : '编辑文档标题'"
          @click="toggleTitle"
        >
          <Pencil :size="16" aria-hidden="true" />
        </button>
        <RouterLink
          v-if="id"
          class="vc-doc-button view-document"
          :to="docLocation(id)"
          target="_blank"
          rel="noopener"
          title="打开阅读页"
          aria-label="打开阅读页"
          ><ExternalLink :size="16" aria-hidden="true"
        /></RouterLink>
        <button
          v-if="id && authStore.isSuperAdmin"
          class="vc-doc-button delete-document"
          type="button"
          title="删除文档"
          aria-label="删除文档"
          :disabled="busy"
          @click="requestDelete"
        >
          <Trash2 :size="16" aria-hidden="true" />
        </button>
        <button
          class="vc-doc-button primary"
          type="button"
          :disabled="busy || !dirty"
          @click="save"
        >
          保存
        </button>
      </div>
    </header>
    <p v-if="loading" class="writing-status" role="status">正在加载文档</p>
    <div v-else-if="loadError" class="writing-status" role="alert">
      <p>{{ loadError }}</p>
      <button type="button" class="vc-doc-button" @click="retry++">重试</button>
    </div>
    <template v-else>
      <div class="writing-scroll">
        <div class="writing-paper" :class="{ 'without-title': !showTitleInput }" :inert="busy">
          <input
            v-if="showTitleInput"
            ref="titleInput"
            v-model="form.title"
            class="writing-title"
            aria-label="文档标题"
            maxlength="200"
            placeholder="输入文档标题"
          />
          <p v-if="saveError" class="save-error" role="alert">{{ saveError }}</p>
          <MarkdownEditor
            ref="bodyEditor"
            v-model="form.markdown"
            label="文档正文"
            :preferred-mode="preferences.defaultMode"
            :hide-mode-switcher="preferences.hideModeSwitcher"
            :readonly="busy"
          />
        </div>
      </div>
      <DocumentFolderPicker
        v-model:open="pickingFolder"
        :catalog="catalog"
        :collection="collection"
        :current="form.folderId"
        :moving="Boolean(id || form.folderId)"
        :can-transfer="canTransfer && !!id"
        @transfer="emit('request-transfer', id)"
        @select="form.folderId = $event"
      />
    </template>
  </div>
</template>

<style scoped>
.writing-workspace {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
  min-width: 0;
}
.writing-header {
  display: flex;
  flex: none;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 57px;
  padding: 9px clamp(12px, 3vw, 28px);
  border-bottom: 1px solid var(--border-light);
}
.writing-location {
  display: flex;
  flex: 1;
  align-items: center;
  min-width: 0;
  gap: 8px;
}
.visibility {
  display: flex;
  flex: none;
  align-items: center;
  gap: 8px;
  color: var(--text-secondary);
  font-size: var(--font-size-small);
}
@media (max-width: 480px) {
  .visibility > span {
    display: none;
  }
}
@media (max-width: 680px) {
  .writing-header:has(.visibility) {
    flex-wrap: wrap;
    gap: 4px 8px;
  }
  .writing-header:has(.visibility) .writing-location {
    flex-basis: 100%;
  }
}
.folder-location {
  display: flex;
  align-items: center;
  min-width: 0;
  gap: 7px;
  padding: 7px 6px;
  border: 0;
  border-radius: 5px;
  background: transparent;
  color: var(--text-secondary);
  cursor: pointer;
  font: inherit;
  font-size: var(--font-size-small);
}
.folder-location:hover {
  background: var(--bg-hover);
  color: var(--text-primary);
}
.folder-location span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.folder-location svg,
.writing-actions {
  flex: none;
}
.writing-actions {
  display: flex;
  align-items: center;
  gap: 7px;
}
.writing-actions .primary {
  min-width: 58px;
}
.delete-document:hover {
  color: var(--danger-text);
}
.save-state {
  margin-right: 4px;
  color: var(--text-muted);
  font-size: var(--font-size-caption);
}
.writing-status {
  margin: 32px auto;
  color: var(--text-secondary);
}
.writing-scroll {
  flex: 1;
  min-width: 0;
  min-height: 0;
  overflow: auto;
}
.writing-paper {
  padding: clamp(18px, 3vw, 32px) clamp(18px, 1.75vw, 28px) 40px;
}
.writing-paper.without-title {
  padding-block-start: var(--space-3);
}
.writing-title {
  display: block;
  width: 100%;
  margin-bottom: 18px;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--text-primary);
  font: inherit;
  font-size: clamp(26px, 3.2vw, 38px);
  font-weight: 700;
  line-height: 1.28;
}
.writing-title::placeholder {
  color: var(--text-muted);
}
.writing-title:focus {
  outline-offset: 5px;
}
.save-error {
  margin: 12px 0;
  font-size: var(--font-size-small);
  color: var(--danger-text);
}
@media (max-width: 500px) {
  .writing-header {
    gap: 6px;
  }
  .writing-actions {
    gap: 5px;
  }
  .writing-actions .save-state {
    display: none;
  }
}
</style>
