<script setup lang="ts">
import DOMPurify from 'dompurify'
import {
  computed,
  defineAsyncComponent,
  defineComponent,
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
import { useConfirm } from '@/composables/useConfirm'
import { useToast } from '@/composables/useToast'
import { api } from '@/lib/request'
import { useAuthStore } from '@/stores/auth'
import '@/styles/document-typography.css'
import type { DocEditorMode, DocEditorPreferences } from '@/docs/types'
import {
  docCollectionLabels,
  docLocation,
  fetchDoc,
  type DocCatalog,
  type DocCollection,
  type DocDetail,
  type DocSummary,
} from '@/docs/api'
import DocumentFolderPicker from './docs/DocumentFolderPicker.vue'

const MarkdownEditor = defineAsyncComponent(() => import('./QuestionMarkdownEditor.vue'))
const VisualEditor = defineAsyncComponent({
  loader: () => import('./docs/DocumentVisualEditor.vue'),
  errorComponent: defineComponent({ render: () => null }),
  onError(_error, _retry, fail) {
    useSource('可视化编辑器加载失败，已打开 Markdown。')
    fail()
  },
})
const maxVisualLength = 80_000
const props = defineProps<{
  collection: DocCollection
  catalog: DocCatalog
  preferences: DocEditorPreferences
}>()
const emit = defineEmits<{ saved: [doc: DocSummary]; deleted: [id: string] }>()
const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()
const { addToast } = useToast()
const { confirm } = useConfirm()
const id = computed(() => (typeof route.params.id === 'string' ? route.params.id : ''))
const startFolder = computed(() =>
  typeof route.query.folder === 'string' ? route.query.folder : '',
)
const visual = useTemplateRef<{ flush: () => void }>('visual')
const titleInput = useTemplateRef<HTMLInputElement>('titleInput')

const form = ref({ folderId: '', title: '', markdown: '', version: 0 })
const original = shallowRef<typeof form.value>()
const dirty = computed(
  () =>
    original.value &&
    (form.value.folderId !== original.value.folderId ||
      form.value.title !== original.value.title ||
      form.value.markdown !== original.value.markdown),
)

const mode = ref<DocEditorMode>(props.preferences.defaultMode)
const visualAvailable = computed(() => form.value.markdown.length <= maxVisualLength)
const titleRevealed = ref(false)
const showTitleInput = computed(
  () => !props.preferences.hideTitle || !id.value || titleRevealed.value,
)
const sourceNotice = ref('')
const loading = ref(true)
const saving = ref(false)
const deleting = ref(false)
const busy = computed(() => saving.value || deleting.value)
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
    sourceNotice.value = ''
    titleRevealed.value = false
    original.value = undefined
    try {
      if (docId) {
        const { title, folderId, markdown, version } = await fetchDoc(
          props.collection,
          docId,
          controller.signal,
        )
        if (controller.signal.aborted) return
        form.value = { title, folderId, markdown, version }
      } else {
        const target = props.catalog.folders.find((item) => item.id === folder)
        const canWrite = target && (props.collection === 'help' || target.parentId)
        form.value = { folderId: canWrite ? target.id : '', title: '', markdown: '', version: 0 }
      }
      original.value = { ...form.value }
      applyPreferredMode()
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

function applyPreferredMode() {
  mode.value = visualAvailable.value ? props.preferences.defaultMode : 'source'
  sourceNotice.value =
    !visualAvailable.value && props.preferences.defaultMode === 'visual'
      ? '长文档已在 Markdown 模式中打开。'
      : ''
}

watch(
  () => props.preferences.defaultMode,
  () => {
    if (!showEditorControls.value) return
    visual.value?.flush()
    applyPreferredMode()
  },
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

function useSource(notice = '') {
  visual.value?.flush()
  sourceNotice.value = notice
  mode.value = 'source'
}

function useVisual() {
  if (!visualAvailable.value) return
  sourceNotice.value = ''
  mode.value = 'visual'
}

async function save() {
  if (busy.value || loading.value || loadError.value) return
  visual.value?.flush()
  if (!dirty.value) return
  saveError.value = ''
  const { folderId, markdown, version } = form.value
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
  const path = `/api/docs/admin/${props.collection}`
  const editId = id.value
  saving.value = true
  try {
    const { data } = editId
      ? await api.put<{ data: DocDetail }>(`${path}/${encodeURIComponent(editId)}`, {
          title,
          folderId,
          markdown,
          version,
        })
      : await api.post<{ data: DocDetail }>(path, { title, folderId, markdown })
    form.value.title = data.title
    form.value.version = data.version
    original.value = { ...form.value }
    emit('saved', { id: data.id, title: data.title, folderId: data.folderId })
    addToast('success', '文档已保存')
    if (!editId) {
      await router.replace({
        name: 'admin-doc-edit',
        params: { collection: props.collection, id: data.id },
      })
    }
  } catch (cause) {
    saveError.value = cause instanceof Error ? cause.message : '文档保存失败'
  } finally {
    saving.value = false
  }
}

async function deleteDocument() {
  const documentId = id.value
  const savedDocument = original.value
  if (!authStore.isSuperAdmin || !documentId || !savedDocument || busy.value) return
  if (
    !(await confirm(`确定永久删除「${savedDocument.title}」吗？`)) ||
    id.value !== documentId ||
    busy.value
  )
    return

  deleting.value = true
  saveError.value = ''
  try {
    await api.delete(`/api/docs/admin/${props.collection}/${encodeURIComponent(documentId)}`, {
      body: { version: savedDocument.version },
    })
  } catch (cause) {
    saveError.value = cause instanceof Error ? cause.message : '文档删除失败'
    return
  } finally {
    deleting.value = false
  }
  original.value = undefined
  emit('deleted', documentId)
  addToast('success', '文档已删除')
  await router.replace({
    name: 'admin-docs',
    query: { tab: props.collection === 'kb' ? 'kb' : undefined },
  })
}

function confirmLeave() {
  if (deleting.value) return false
  visual.value?.flush()
  if (!dirty.value) return true
  if (saving.value) return false
  return confirm('本次修改尚未保存。确定离开文档编辑吗？')
}
onBeforeRouteLeave(confirmLeave)
onBeforeRouteUpdate(confirmLeave)

function onBeforeUnload(event: BeforeUnloadEvent) {
  visual.value?.flush()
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

function sanitizePreview(html: string) {
  return DOMPurify.sanitize(html, { USE_PROFILES: { html: true, svg: true } })
}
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
            >{{ docCollectionLabels[collection]
            }}<template v-if="folderPath"> / {{ folderPath }}</template></span
          >
          <ChevronDown :size="14" aria-hidden="true" />
        </button>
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
          :to="docLocation(collection, id)"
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
          @click="deleteDocument"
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
          <div
            v-if="!preferences.hideModeSwitcher"
            class="writing-mode"
            role="group"
            aria-label="编辑模式"
          >
            <button
              type="button"
              :aria-pressed="mode === 'visual'"
              :disabled="!visualAvailable"
              @click="useVisual"
            >
              可视化
            </button>
            <button type="button" :aria-pressed="mode === 'source'" @click="useSource()">
              Markdown
            </button>
          </div>
          <p v-if="sourceNotice" class="source-notice" role="status">{{ sourceNotice }}</p>
          <p v-if="saveError" class="save-error" role="alert">{{ saveError }}</p>
          <Suspense v-if="mode === 'visual'">
            <VisualEditor
              ref="visual"
              v-model="form.markdown"
              :readonly="busy"
              @unavailable="useSource"
            />
            <template #fallback><p class="source-notice" role="status">正在加载编辑器</p></template>
          </Suspense>
          <Suspense v-else>
            <MarkdownEditor
              v-model="form.markdown"
              class="document-source-editor"
              heading="Markdown 正文"
              placeholder="输入 Markdown 正文"
              :sanitize="sanitizePreview"
            />
            <template #fallback
              ><p class="source-notice" role="status">正在加载 Markdown 编辑器</p></template
            >
          </Suspense>
        </div>
      </div>
      <DocumentFolderPicker
        v-model:open="pickingFolder"
        :catalog="catalog"
        :collection="collection"
        :current="form.folderId"
        :moving="Boolean(id || form.folderId)"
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
.writing-mode {
  display: flex;
  align-items: center;
  gap: 16px;
  margin-bottom: 8px;
  border-bottom: 1px solid var(--border-light);
}
.writing-mode button {
  padding: 8px 2px;
  border: 0;
  border-bottom: 2px solid transparent;
  background: transparent;
  color: var(--text-secondary);
  font: inherit;
  font-size: var(--font-size-small);
  cursor: pointer;
}
.writing-mode button[aria-pressed='true'] {
  border-color: var(--accent);
  color: var(--accent-text);
  font-weight: 600;
}
.writing-mode button:disabled {
  opacity: 0.5;
  cursor: default;
}
.source-notice,
.save-error {
  margin: 12px 0;
  color: var(--text-muted);
  font-size: var(--font-size-small);
}
.save-error {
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
