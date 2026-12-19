<script setup lang="ts">
import { computed, reactive, watch } from 'vue'
import { Check, ChevronRight, Folder, FolderOpen, Plus, Trash2 } from '@lucide/vue'
import type { DocCatalog, DocCollection, DocFolder, DocSummary } from '@/docs/api'
import type { DocFolderDepth } from '@/docs/types'
import DocAccessBadge from '@/components/DocAccessBadge.vue'

const props = defineProps<{
  catalog: DocCatalog
  collection: DocCollection
  activeFolder?: string
  activeDocument?: string
  search?: string
  pickFolder?: boolean
  defaultDepth?: DocFolderDepth
  canDelete?: boolean
  deletePending?: boolean
}>()
const emit = defineEmits<{
  open: [id: string]
  create: [folder: string]
  pick: [folder: string]
  delete: [doc: DocSummary]
}>()

const expanded = reactive(new Set<string>())
const folders = computed(() => new Map(props.catalog.folders.map((folder) => [folder.id, folder])))
const keyword = computed(() => props.search?.trim().toLocaleLowerCase() ?? '')
const matches = (value: string) => value.toLocaleLowerCase().includes(keyword.value)

function foldersWithin(parentId: string | null) {
  return props.catalog.folders.filter((folder) => folder.parentId === parentId)
}

function openActivePath() {
  const { activeFolder, defaultDepth } = props
  let folder = activeFolder
    ? folders.value.get(activeFolder)
    : defaultDepth === undefined
      ? foldersWithin(null)[0]
      : undefined
  while (folder) {
    expanded.add(folder.id)
    folder = folder.parentId ? folders.value.get(folder.parentId) : undefined
  }
}

watch(
  [() => props.catalog.folders, () => props.collection, () => props.defaultDepth],
  ([catalogFolders, , depth]) => {
    expanded.clear()
    for (const folder of catalogFolders) {
      if (depth === '2' || (depth === '1' && folder.parentId === null)) expanded.add(folder.id)
    }
    openActivePath()
  },
  { immediate: true },
)
watch([() => props.activeFolder, () => props.activeDocument], openActivePath)

function canContainDocs(folder: DocFolder) {
  return props.collection === 'help' || folder.parentId !== null
}

type TreeRow =
  | { folder: DocFolder; depth: number; open: boolean; expandable: boolean; documents?: never }
  | { documents: DocSummary[]; depth: number; folder?: never }

const rows = computed(() => {
  function visit(folder: DocFolder, depth: number, matchingAncestor = false): TreeRow[] {
    const match = matchingAncestor || matches(folder.title)
    const descendants = foldersWithin(folder.id)
    const documents = props.pickFolder
      ? []
      : props.catalog.documents.filter(
          (doc) => doc.folderId === folder.id && (match || matches(doc.title)),
        )
    const children = descendants.flatMap((child) => visit(child, depth + 1, match))
    if (!match && !documents.length && !children.length) return []
    const expandable = Boolean(children.length || documents.length)
    const open = expandable && (Boolean(keyword.value) || expanded.has(folder.id))
    const row: TreeRow = { folder, depth, expandable, open }
    return open ? [row, ...children, { documents, depth: depth + 1 }] : [row]
  }
  return foldersWithin(null).flatMap((folder) => visit(folder, 0))
})

function openFolder(folder: DocFolder) {
  if (props.pickFolder && canContainDocs(folder)) {
    emit('pick', folder.id)
  } else if (!expanded.delete(folder.id)) {
    expanded.add(folder.id)
  }
}
</script>

<template>
  <ul class="directory-list" aria-label="文档目录">
    <template v-for="(row, index) in rows" :key="row.folder?.id ?? index">
      <li v-if="row.folder" class="folder-row" :style="{ '--depth': row.depth }">
        <button
          type="button"
          class="tree-label"
          :class="{ 'is-active': pickFolder && activeFolder === row.folder.id }"
          :aria-expanded="row.expandable ? row.open : undefined"
          :aria-pressed="
            pickFolder && canContainDocs(row.folder) ? activeFolder === row.folder.id : undefined
          "
          :title="row.folder.title"
          @click="openFolder(row.folder)"
        >
          <ChevronRight
            :size="13"
            class="tree-caret"
            :class="{ 'is-open': row.open, invisible: !row.expandable }"
            aria-hidden="true"
          />
          <component :is="row.open ? FolderOpen : Folder" :size="16" aria-hidden="true" />
          <span>{{ row.folder.title }}</span>
          <Check
            v-if="pickFolder && activeFolder === row.folder.id"
            :size="15"
            aria-hidden="true"
          />
        </button>
        <button
          v-if="!pickFolder && canContainDocs(row.folder)"
          type="button"
          class="tree-action"
          :aria-label="`在「${row.folder.title}」中新建文档`"
          :title="`在「${row.folder.title}」中新建文档`"
          @click="emit('create', row.folder.id)"
        >
          <Plus :size="16" aria-hidden="true" />
        </button>
      </li>
      <template v-else>
        <li
          v-for="doc in row.documents"
          :key="doc.id"
          class="document-row"
          :style="{ '--depth': row.depth }"
        >
          <button
            type="button"
            class="tree-label document-label"
            :class="{ 'is-active': activeDocument === doc.id }"
            :aria-current="activeDocument === doc.id ? 'page' : undefined"
            :title="doc.title"
            @click="emit('open', doc.id)"
          >
            <span>{{ doc.title }}</span>
            <DocAccessBadge v-if="doc.superAdminOnly" />
          </button>
          <button
            v-if="canDelete"
            type="button"
            class="tree-action tree-delete"
            :aria-label="`删除「${doc.title}」`"
            :title="`删除「${doc.title}」`"
            :disabled="deletePending"
            @click="emit('delete', doc)"
          >
            <Trash2 :size="15" aria-hidden="true" />
          </button>
        </li>
      </template>
    </template>
  </ul>
  <p v-if="!rows.length && keyword" class="tree-empty">没有匹配的文档或目录</p>
</template>

<style scoped>
.directory-list {
  margin: 0;
  padding: 0;
  list-style: none;
}
.folder-row,
.document-row {
  display: flex;
  align-items: center;
  gap: 2px;
}
.tree-label,
.tree-action {
  display: flex;
  align-items: center;
  min-height: 34px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--text-secondary);
  cursor: pointer;
  font: inherit;
}
.tree-label {
  width: 100%;
  min-width: 0;
  gap: 8px;
  padding-inline: calc(6px + var(--depth) * 16px) 8px;
  text-align: left;
  font-size: var(--font-size-small);
}
.folder-row > .tree-label {
  font-weight: 600;
}
.document-label {
  padding-inline-start: calc(34px + var(--depth) * 16px);
}
.tree-label span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  flex: 1;
}
.tree-label svg {
  flex: none;
}
.tree-caret {
  color: var(--text-muted);
}
.tree-caret.is-open {
  transform: rotate(90deg);
}
.invisible {
  visibility: hidden;
}
.tree-label:hover,
.tree-action:hover {
  background: var(--bg-hover);
  color: var(--text-primary);
}
.tree-label.is-active {
  background: var(--accent-bg);
  color: var(--accent-text);
  font-weight: 600;
}
.tree-action {
  flex: 0 0 34px;
  justify-content: center;
}
.tree-delete {
  color: var(--text-muted);
}
.tree-delete:hover:not(:disabled) {
  color: var(--danger-text);
}
.tree-action:disabled {
  opacity: 0.5;
  cursor: default;
}
@media (hover: hover) and (pointer: fine) {
  .document-row:not(:hover):not(:has(:focus-visible)) .tree-delete {
    opacity: 0;
    pointer-events: none;
  }
}
.tree-empty {
  padding: 10px;
  font-size: var(--font-size-small);
  color: var(--text-muted);
}
</style>
