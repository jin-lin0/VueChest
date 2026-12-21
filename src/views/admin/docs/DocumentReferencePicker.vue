<script setup lang="ts">
import { computed, nextTick, ref, shallowReactive, useId, useTemplateRef, watch } from 'vue'
import { BookOpenText, FileText, Search } from '@lucide/vue'
import Modal from '@/components/common/Modal.vue'
import { visibilityLabels, type DocEntry } from '@/docs/access'
import { docSections, fetchDocCatalog, type DocCatalog } from '@/docs/api'
import { readerDocuments, type ReaderDocument } from '@/docs/tree'

const props = defineProps<{
  catalog: DocCatalog
  entries: DocEntry[]
  currentId: string
}>()
const emit = defineEmits<{ close: []; select: [doc: ReaderDocument] }>()
const query = ref('')
const listId = useId()
const list = useTemplateRef<HTMLElement>('list')
const active = ref('')
const loading = ref(false)
const failed = ref(false)
const retry = ref(0)
const catalogs = shallowReactive(new Map<string, DocCatalog>())

// 当前入口可立即搜索。其他可见入口只读目录，关闭选择器时取消在途请求。
watch(
  [() => props.entries, () => props.catalog.entry.id, retry],
  async ([entries, currentId], previous, onCleanup) => {
    if (entries !== previous[0] || currentId !== previous[1]) catalogs.clear()
    const controller = new AbortController()
    const { signal } = controller
    onCleanup(() => controller.abort())
    failed.value = false
    const rest = entries.filter((entry) => entry.id !== currentId && !catalogs.has(entry.id))
    loading.value = rest.length > 0
    await Promise.all(
      rest.map(async (entry) => {
        try {
          const catalog = await fetchDocCatalog(entry.id, signal)
          if (!signal.aborted) catalogs.set(entry.id, catalog)
        } catch {
          if (!signal.aborted) failed.value = true
        }
      }),
    )
    if (!signal.aborted) loading.value = false
  },
  { immediate: true },
)

const documents = computed(() => {
  const sources = [props.catalog, ...props.entries.map((entry) => catalogs.get(entry.id))]
  return sources.flatMap((catalog) => {
    if (!catalog) return []
    const docs = readerDocuments(docSections(catalog.entry.id, catalog))
    return docs
      .filter((doc) => doc.id !== props.currentId)
      .map((doc) => ({
        ...doc,
        path: catalog.entry.name + ' / ' + doc.path,
      }))
  })
})
const results = computed(() => {
  const words = query.value.trim().toLowerCase().split(/\s+/)
  return documents.value.filter((doc) => {
    const text = (doc.title + ' ' + doc.path + ' ' + doc.id).toLowerCase()
    return words.every((word) => text.includes(word))
  })
})
const selected = computed(
  () => results.value.find((doc) => doc.id === active.value) ?? results.value[0],
)

watch(query, () => {
  active.value = ''
  if (list.value) list.value.scrollTop = 0
})
function onKeydown(event: KeyboardEvent) {
  if (event.isComposing || !selected.value) return
  if (event.key === 'Enter') {
    event.preventDefault()
    emit('select', selected.value)
    return
  }
  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
  event.preventDefault()
  const index = results.value.indexOf(selected.value)
  const length = results.value.length
  active.value = results.value[(index + (event.key === 'ArrowDown' ? 1 : -1) + length) % length].id
  void nextTick(() =>
    list.value?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }),
  )
}
</script>

<template>
  <Modal
    :open="true"
    title="引用文档"
    :icon="BookOpenText"
    width="min(540px, 94vw)"
    @close="emit('close')"
  >
    <label class="reference-search">
      <Search :size="16" aria-hidden="true" />
      <input
        v-model="query"
        autofocus
        type="search"
        role="combobox"
        placeholder="搜索文档或目录"
        aria-label="搜索文档或目录"
        aria-autocomplete="list"
        aria-expanded="true"
        :aria-controls="listId"
        :aria-activedescendant="selected ? listId + '-' + selected.id : undefined"
        @keydown="onKeydown"
      />
    </label>
    <div ref="list" :id="listId" role="listbox" aria-label="可引用的文档" class="reference-results">
      <button
        v-for="doc in results"
        :key="doc.id"
        :id="listId + '-' + doc.id"
        role="option"
        type="button"
        tabindex="-1"
        :aria-selected="selected?.id === doc.id"
        @click="emit('select', doc)"
      >
        <FileText :size="17" aria-hidden="true" />
        <span>
          <strong>{{ doc.title }}</strong>
          <small>{{ doc.path }}</small>
        </span>
        <small v-if="doc.visibility && doc.visibility !== 'public'">{{
          visibilityLabels[doc.visibility]
        }}</small>
      </button>
    </div>
    <p v-if="failed" role="alert">
      部分目录加载失败
      <button type="button" class="vc-doc-button" :disabled="loading" @click="retry++">重试</button>
    </p>
    <p v-else-if="!results.length" role="status">
      {{ loading ? '正在加载目录' : query.trim() ? '未找到匹配的文档' : '暂无可引用的文档' }}
    </p>
  </Modal>
</template>

<style scoped>
.reference-search,
.reference-results button {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 10px 12px;
  border-radius: 8px;
  color: var(--text-secondary);
}
.reference-search {
  border: 1px solid var(--border-color);
}
.reference-search:focus-within {
  border-color: var(--accent);
}
.reference-search input {
  flex: 1;
  min-width: 0;
  padding: 0;
  border: none;
  outline: none;
  font: inherit;
  color: var(--text-primary);
  background: transparent;
}
.reference-results {
  overflow-y: auto;
  overscroll-behavior: contain;
  max-height: min(360px, 50dvh);
  margin-top: 12px;
}
.reference-results button {
  cursor: pointer;
  background: transparent;
  border: 0;
  text-align: left;
  font: inherit;
}
.reference-results button:hover {
  background: var(--bg-hover);
}
.reference-results [aria-selected='true'] {
  background: var(--accent-bg);
  color: var(--accent-text);
}
.reference-results span {
  display: grid;
  flex: 1;
  min-width: 0;
  gap: 4px;
}
.reference-results strong {
  color: var(--text-primary);
  font-size: var(--font-size-body);
  font-weight: 550;
  overflow-wrap: anywhere;
}
.reference-results [aria-selected='true'] strong {
  color: inherit;
}
.reference-results small,
p {
  color: var(--text-secondary);
  font-size: var(--font-size-small);
}
.reference-results small {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
p {
  text-align: center;
  margin: 20px 0 10px;
}
</style>
