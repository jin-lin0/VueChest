<script setup lang="ts">
import { computed, reactive, watch } from 'vue'
import {
  Check,
  ChevronRight,
  Folder,
  FolderInput,
  FolderOpen,
  Pencil,
  Plus,
  Trash2,
} from '@lucide/vue'
import {
  canStoreDocuments,
  type DocCatalog,
  type DocCollection,
  type DocFolder,
  type DocSummary,
} from '@/docs/api'
import { useTreeDrag } from './useTreeDrag'
import type { TreeMove, TreeRow } from './treeOrder'
import type { TransferSource } from './documentTransfer'
import type { DocFolderDepth } from '@/docs/types'
import { visibilityLabels } from '@/docs/access'
import { titleColor, type VisibilityColors } from '@/docs/visibilityColors'

const props = defineProps<{
  catalog: DocCatalog
  collection: DocCollection
  activeFolder?: string
  activeDocument?: string
  search?: string
  pickFolder?: boolean
  defaultDepth?: DocFolderDepth
  visibilityColors?: VisibilityColors
  canDelete?: boolean
  canTransfer?: boolean
  deletePending?: boolean
  reordering?: boolean
}>()
const emit = defineEmits<{
  reorder: [move: TreeMove]
  transfer: [source: TransferSource]
  open: [id: string]
  create: [folder: string]
  editFolder: [folder: DocFolder]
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
  ([catalogFolders, collection, depth], [previous, lastCollection, lastDepth]) => {
    const reset = collection !== lastCollection || depth !== lastDepth
    if (reset) expanded.clear()
    else {
      for (const id of expanded) if (!folders.value.has(id)) expanded.delete(id)
    }
    const known = new Set(reset ? [] : previous?.map((folder) => folder.id))
    for (const folder of catalogFolders) {
      if (known.has(folder.id)) continue
      if (props.pickFolder || depth === '2' || (depth === '1' && folder.parentId === null))
        expanded.add(folder.id)
    }
    openActivePath()
  },
  { immediate: true },
)
watch([() => props.activeFolder, () => props.activeDocument], openActivePath)

function canContainDocs(folder: DocFolder) {
  return canStoreDocuments(props.collection, folder)
}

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
    const row: TreeRow = { kind: 'folder', item: folder, depth, expandable, open }
    return open
      ? [
          row,
          ...children,
          ...documents.map((item) => ({ kind: 'document' as const, item, depth: depth + 1 })),
        ]
      : [row]
  }
  return foldersWithin(null).flatMap((folder) => visit(folder, 0))
})

const draggable = computed(
  () => !props.pickFolder && !props.deletePending && !props.reordering && !keyword.value,
)
const { drag, start, step } = useTreeDrag({
  rows,
  catalog: () => props.catalog,
  enabled: draggable,
  expand: (id) => expanded.add(id),
  submit: (move) => emit('reorder', move),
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
  <ul
    class="directory-list"
    :class="{ 'is-dragging': drag }"
    :aria-busy="reordering"
    aria-label="文档目录"
  >
    <li
      v-for="(row, index) in rows"
      :key="row.kind + ':' + row.item.id"
      :class="[row.kind + '-row', { 'drag-source': drag?.source.item === row.item }]"
      :data-drag-index="index"
      :data-drop="drag?.hint?.line === index ? drag.hint.move.position : undefined"
      :style="{ '--depth': row.depth, '--drop-depth': drag?.hint?.depth }"
    >
      <template v-if="row.kind === 'folder'">
        <button
          type="button"
          class="tree-label"
          :aria-keyshortcuts="draggable ? 'Alt+ArrowUp Alt+ArrowDown' : undefined"
          @pointerdown="start($event, index)"
          @keydown.alt.up.prevent="step(index, -1)"
          @keydown.alt.down.prevent="step(index, 1)"
          :class="{ 'is-active': pickFolder && activeFolder === row.item.id }"
          :aria-expanded="
            row.expandable && !(pickFolder && canContainDocs(row.item)) ? row.open : undefined
          "
          :aria-pressed="
            pickFolder && canContainDocs(row.item) ? activeFolder === row.item.id : undefined
          "
          :title="row.item.title"
          @click="openFolder(row.item)"
        >
          <ChevronRight
            :size="13"
            class="tree-caret"
            :class="{
              'is-open': row.open,
              invisible: !row.expandable || (pickFolder && canContainDocs(row.item)),
            }"
            aria-hidden="true"
          />
          <component :is="row.open ? FolderOpen : Folder" :size="16" aria-hidden="true" />
          <span>{{ row.item.title }}</span>
          <Check v-if="pickFolder && activeFolder === row.item.id" :size="15" aria-hidden="true" />
        </button>
      </template>
      <template v-else>
        <button
          type="button"
          class="tree-label document-label"
          :aria-keyshortcuts="draggable ? 'Alt+ArrowUp Alt+ArrowDown' : undefined"
          @pointerdown="start($event, index)"
          @keydown.alt.up.prevent="step(index, -1)"
          @keydown.alt.down.prevent="step(index, 1)"
          :class="{ 'is-active': activeDocument === row.item.id }"
          :aria-current="activeDocument === row.item.id ? 'page' : undefined"
          :title="row.item.title + ' · ' + visibilityLabels[row.item.visibility]"
          :aria-label="row.item.title + ' · ' + visibilityLabels[row.item.visibility]"
          @click="emit('open', row.item.id)"
        >
          <span :style="{ color: titleColor(row.item.visibility, visibilityColors) }">{{
            row.item.title
          }}</span>
        </button>
      </template>
      <button
        v-if="canTransfer && !pickFolder"
        type="button"
        class="tree-action"
        :aria-label="`移动${row.kind === 'folder' ? '目录' : '文档'}「${row.item.title}」`"
        title="移到其他入口"
        aria-haspopup="dialog"
        :disabled="deletePending"
        @click="emit('transfer', row)"
      >
        <FolderInput :size="15" aria-hidden="true" />
      </button>
      <template v-if="row.kind === 'folder' && !pickFolder">
        <button
          type="button"
          class="tree-action"
          :aria-label="`编辑目录「${row.item.title}」`"
          title="编辑目录"
          aria-haspopup="dialog"
          @click="emit('editFolder', row.item)"
        >
          <Pencil :size="14" aria-hidden="true" />
        </button>
        <button
          v-if="canContainDocs(row.item)"
          type="button"
          class="tree-action"
          :aria-label="`在「${row.item.title}」中新建文档`"
          :title="`在「${row.item.title}」中新建文档`"
          @click="emit('create', row.item.id)"
        >
          <Plus :size="16" aria-hidden="true" />
        </button>
      </template>
      <template v-else-if="row.kind === 'document'">
        <button
          v-if="canDelete"
          type="button"
          class="tree-action tree-delete"
          :aria-label="`删除「${row.item.title}」`"
          :title="`删除「${row.item.title}」`"
          :disabled="deletePending"
          @click="emit('delete', row.item)"
        >
          <Trash2 :size="15" aria-hidden="true" />
        </button>
      </template>
    </li>
  </ul>
  <Teleport to="body">
    <div
      v-if="drag"
      class="drag-preview"
      aria-hidden="true"
      :style="{ left: drag.x + 'px', top: drag.y + 'px' }"
    >
      <Folder v-if="drag.source.kind === 'folder'" :size="14" />
      <span>{{ drag.source.item.title }}</span>
    </div>
  </Teleport>
  <p v-if="!rows.length && keyword" class="tree-empty">没有匹配的文档或目录</p>
</template>

<style scoped>
.directory-list {
  margin: 0;
  padding: 0;
  list-style: none;
}
.directory-list[aria-busy='true'] {
  cursor: progress;
}
.directory-list.is-dragging,
.is-dragging button {
  cursor: grabbing;
}
@media (pointer: coarse) {
  .directory-list .tree-label {
    min-height: 38px;
  }
  .tree-action {
    min-width: 32px;
  }
}
.drag-source {
  opacity: 0.4;
}
[data-drop='inside'] {
  background: var(--accent-bg);
  outline: 1px solid var(--accent);
  outline-offset: -1px;
  border-radius: 6px;
}
[data-drop='before']::before,
[data-drop='after']::after {
  content: '';
  position: absolute;
  z-index: 1;
  left: calc(5px + var(--drop-depth) * 16px);
  right: 4px;
  height: 2px;
  background: var(--accent);
  border-radius: 2px;
  pointer-events: none;
}
[data-drop='before']::before {
  top: 0;
}
[data-drop='after']::after {
  bottom: 0;
}
.drag-preview {
  position: fixed;
  z-index: 9999;
  display: flex;
  align-items: center;
  gap: 6px;
  transform: translate(10px, 12px);
  pointer-events: none;
  max-width: min(220px, 65vw);
  padding: 7px 10px;
  border: 1px solid var(--accent);
  border-radius: 7px;
  background: var(--bg-card);
  color: var(--accent-text);
  box-shadow: var(--shadow-md);
  font-size: var(--font-size-small);
}
.drag-preview span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.folder-row,
.document-row {
  position: relative;
  user-select: none;
  -webkit-touch-callout: none;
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
  gap: 5px;
  padding-inline: calc(2px + var(--depth) * 14px) 4px;
  text-align: left;
  font-size: var(--font-size-small);
}
.folder-row > .tree-label {
  font-weight: 600;
}
.document-label {
  padding-inline-start: calc(18px + var(--depth) * 14px);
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
  flex: 0 0 29px;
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
  .directory-list li:not(:hover, :focus-within) .tree-action {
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
