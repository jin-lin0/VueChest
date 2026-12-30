<script setup lang="ts">
import { Pin, Search, ArrowDown, ArrowUp, ChevronDown, X } from '@lucide/vue'
import { computed, nextTick, ref, useId, watch } from 'vue'
import type { SidebarItem } from '../navigation'
const listId = useId()
const shortcut = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘ K' : 'Ctrl K'
const input = ref<HTMLInputElement>()
const dragging = ref('')
const sorting = ref(false)
const cursor = ref(0)
const focused = ref(false)
function focusSearch() {
  input.value?.focus()
  input.value?.select()
}
defineExpose({ focusSearch })
const props = defineProps<{
  sections: {
    key: string
    title: string
    collapsible?: boolean
    collapsed?: boolean
    items: SidebarItem[]
  }[]
  activeId: string
  pinnedIds: string[]
  search: string
  empty: boolean
}>()
watch([() => props.search, () => props.pinnedIds.length], () => {
  if (props.search || props.pinnedIds.length < 2) sorting.value = false
})
const filtering = computed(() => !!props.search.trim())
const visible = computed(() => props.sections.flatMap((section) => section.items))
const highlighted = computed(() =>
  filtering.value && focused.value ? visible.value[cursor.value]?.id : undefined,
)
watch(
  () => props.search,
  () => {
    cursor.value = 0
    if (filtering.value) nextTick(() => reveal(visible.value[0]?.id))
  },
)
const emit = defineEmits<{
  'update:search': [v: string]
  move: [id: string, target: string]
  pin: [id: string]
  select: [id: string, keyboard: boolean]
  ctxmenu: [e: MouseEvent, id: string]
  toggle: [key: string]
}>()

function clearSearch() {
  emit('update:search', '')
  focusSearch()
}
function row(id: string) {
  return document.getElementById(listId + '-' + id)
}
function reveal(id?: string) {
  if (id) row(id)?.scrollIntoView?.({ block: 'nearest' })
}
function focusItem(id?: string) {
  const button = id && row(id)?.querySelector<HTMLButtonElement>('.tb-tool-btn')
  if (!button) return focusSearch()
  button.focus({ preventScroll: true })
  reveal(id)
}
function onKey(e: KeyboardEvent, item?: SidebarItem, pinned = false) {
  if (e.defaultPrevented || e.isComposing || e.ctrlKey || e.metaKey || e.shiftKey) return
  if (e.key === 'Escape' && props.search) {
    e.preventDefault()
    e.stopPropagation()
    return clearSearch()
  }
  const direction = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
  if (e.altKey) {
    if (item && pinned && direction) {
      e.preventDefault()
      move(item.id, direction)
      nextTick(() => focusItem(item.id))
    }
    return
  }
  const items = visible.value
  if (!items.length) return
  if (!item && filtering.value) {
    if (e.key === 'Enter') {
      e.preventDefault()
      if (!e.repeat && items[cursor.value]) emit('select', items[cursor.value].id, true)
    } else if (direction) {
      e.preventDefault()
      cursor.value = (cursor.value + direction + items.length) % items.length
      reveal(items[cursor.value].id)
    }
    return
  }
  if (direction) {
    e.preventDefault()
    const index = item ? items.indexOf(item) + direction : direction > 0 ? 0 : items.length - 1
    focusItem(items[index]?.id)
  } else if (item && (e.key === 'Home' || e.key === 'End')) {
    e.preventDefault()
    focusItem(items[e.key === 'Home' ? 0 : items.length - 1].id)
  }
}
function move(id: string, offset: number) {
  const next = props.pinnedIds[props.pinnedIds.indexOf(id) + offset]
  if (next) emit('move', id, next)
}
</script>
<template>
  <div class="tb-search">
    <span class="tb-search-icon"><Search :size="15" /></span>
    <input
      ref="input"
      @keydown="onKey($event)"
      @focus="focused = true"
      @blur="focused = false"
      :value="search"
      class="tb-search-input"
      type="text"
      placeholder="工具、操作或预设"
      aria-label="搜索工具"
      role="combobox"
      autocomplete="off"
      aria-autocomplete="list"
      aria-haspopup="grid"
      aria-keyshortcuts="Meta+K Control+K"
      :aria-expanded="filtering && !empty"
      :aria-controls="filtering && !empty ? listId : undefined"
      :aria-activedescendant="highlighted ? listId + '-' + highlighted : undefined"
      @input="emit('update:search', ($event.target as HTMLInputElement).value)"
    />
    <button v-if="search" class="tb-search-clear" aria-label="清除" @click="clearSearch">
      <X :size="14" /></button
    ><kbd v-else>{{ shortcut }}</kbd>
  </div>
  <template v-for="sec in sections" :key="sec.key">
    <button
      v-if="sec.collapsible"
      class="tb-group-title tb-group-toggle"
      :aria-expanded="!sec.collapsed"
      :class="{ collapsed: sec.collapsed }"
      @click="emit('toggle', sec.key)"
    >
      <ChevronDown class="tb-caret" :size="13" /><span>{{ sec.title }}</span>
    </button>
    <div v-else class="tb-group-title tb-heading">
      {{ sec.title }}
      <button
        v-if="sec.key === 'pins' && sec.items.length > 1"
        class="tb-sort"
        :aria-pressed="sorting"
        @click="sorting = !sorting"
      >
        {{ sorting ? '完成' : '排序' }}
      </button>
    </div>
    <div
      v-if="sec.items.length"
      class="tb-items"
      :id="filtering ? listId : undefined"
      :role="filtering ? 'grid' : undefined"
      :aria-label="filtering ? sec.title : undefined"
    >
      <div
        v-for="(t, index) in sec.items"
        :key="t.id"
        :id="listId + '-' + t.id"
        :role="filtering ? 'row' : undefined"
        :aria-selected="filtering ? highlighted === t.id : undefined"
        class="tb-row"
        :class="{ current: t.id === activeId, dragging: dragging === t.id }"
        :draggable="sec.key === 'pins'"
        @dragstart="dragging = t.id"
        @dragend="dragging = ''"
        @dragover="dragging && sec.key === 'pins' && $event.preventDefault()"
        @drop.prevent="sec.key === 'pins' && emit('move', dragging, t.id)"
        @keydown="onKey($event, t, sec.key === 'pins')"
      >
        <div class="tb-primary" :role="filtering ? 'gridcell' : undefined">
          <button
            class="tb-tool-btn"
            :aria-current="t.id === activeId ? 'page' : undefined"
            :aria-keyshortcuts="sec.key === 'pins' ? 'Alt+ArrowUp Alt+ArrowDown' : undefined"
            :title="t.name + (t.detail ? ' · ' + t.detail : '')"
            @click="emit('select', t.id, $event.detail === 0)"
            @contextmenu="emit('ctxmenu', $event, t.id)"
          >
            <span class="tb-tool-icon"><component :is="t.icon" :size="16" /></span>
            <span class="tb-tool-name"
              >{{ t.name
              }}<small v-if="sec.key === 'search' && t.detail">{{ t.detail }}</small></span
            >
          </button>
        </div>
        <div class="tb-controls" :role="filtering ? 'gridcell' : undefined">
          <template v-if="sorting && sec.key === 'pins'">
            <button
              class="tb-pin"
              :aria-label="'上移 ' + t.name"
              :disabled="index === 0"
              @click="move(t.id, -1)"
            >
              <ArrowUp :size="15" />
            </button>
            <button
              class="tb-pin"
              :aria-label="'下移 ' + t.name"
              :disabled="index === sec.items.length - 1"
              @click="move(t.id, 1)"
            >
              <ArrowDown :size="15" />
            </button>
          </template>
          <button
            v-else
            class="tb-pin"
            :aria-pressed="pinnedIds.includes(t.id)"
            :aria-label="(pinnedIds.includes(t.id) ? '取消置顶 ' : '置顶 ') + t.name"
            :title="pinnedIds.includes(t.id) ? '取消置顶' : '置顶'"
            @click="emit('pin', t.id)"
          >
            <Pin :size="14" :fill="pinnedIds.includes(t.id) ? 'currentColor' : 'none'" />
          </button>
        </div>
      </div>
    </div>
  </template>
  <p v-if="empty" class="tb-empty" role="status">无匹配结果</p>
</template>

<style scoped>
.tb-search {
  position: sticky;
  flex-shrink: 0;
  top: 0;
  z-index: 2;
  display: flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.45rem 0.6rem;
  margin-bottom: 0.4rem;
  background: var(--bg-card);
  border: 1px solid var(--border-light);
  border-radius: var(--radius-sm);
}
.tb-search:focus-within {
  border-color: var(--accent);
}
.tb-search-icon {
  opacity: 0.55;
  font-size: var(--font-size-body);
}
.tb-search-input {
  flex: 1;
  min-width: 0;
  border: none;
  outline: none;
  background: transparent;
  color: var(--text-body);
  font-size: var(--font-size-body);
}
.tb-search-input::placeholder {
  color: var(--text-muted);
}
.tb-search-clear {
  border: none;
  background: transparent;
  color: var(--text-muted);
  cursor: pointer;
  font-size: var(--font-size-control);
  padding: 0 0.2rem;
}
.tb-search-clear:hover {
  color: var(--text-primary);
}

.tb-group-title {
  margin: 0.7rem 0.3rem 0.3rem;
  font-size: var(--font-size-meta);
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--text-muted);
}
.tb-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.tb-sort {
  cursor: pointer;
  padding: 5px 6px;
  border: 0;
  background: transparent;
  color: var(--accent-text);
  font-size: var(--font-size-control);
}
.tb-group-toggle {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  width: 100%;
  text-align: left;
  background: transparent;
  border: none;
  cursor: pointer;
  text-transform: uppercase;
}
.tb-group-toggle:hover {
  color: var(--text-secondary);
}
.tb-caret {
  font-size: var(--font-size-caption);
  transition: transform 0.15s ease;
}
.tb-empty {
  margin: 0.5rem 0.4rem;
  font-size: var(--font-size-control);
  color: var(--text-muted);
}

.tb-tool-btn {
  display: flex;
  min-width: 0;
  white-space: nowrap;
  width: 100%;
  align-items: center;
  gap: 0.6rem;
  padding: 8px;
  border-radius: var(--radius-sm);
  cursor: pointer;
  color: var(--text-secondary);
  border: 1px solid transparent;
  background: transparent;
  font-size: var(--font-size-body);
  text-align: left;
  transition: var(--transition-fast);
}
.tb-tool-btn:hover {
  background: var(--bg-subtle);
  color: var(--text-primary);
}
.tb-items {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 3px;
  flex: none;
}
.tb-row {
  scroll-margin-block-start: 52px;
  display: flex;
  align-items: center;
  border-radius: 9px;
}
.tb-row[aria-selected='true'],
.tb-row:focus-within {
  outline: 2px solid var(--accent);
  outline-offset: -2px;
}
.tb-row[aria-selected='true'],
.tb-row.current,
.tb-row:hover {
  color: var(--accent-text);
  background: var(--accent-bg);
}
.tb-primary {
  min-width: 0;
  flex: 1;
}
.tb-controls {
  display: flex;
}
.tb-row[aria-selected='true'] .tb-tool-btn,
.tb-row.current .tb-tool-btn,
.tb-row .tb-tool-btn:hover {
  background: transparent;
  color: var(--accent-text);
}
.tb-tool-icon {
  display: flex;
  color: var(--accent-text);
}
.tb-pin {
  border: none;
  background: none;
  color: var(--text-muted);
  cursor: pointer;
  opacity: 0.55;
  padding: 8px;
}
.tb-pin:disabled {
  opacity: 0.25;
  cursor: default;
}
.tb-pin:enabled:hover,
.tb-pin:not([aria-pressed]):enabled,
.tb-pin[aria-pressed='true'] {
  color: var(--accent-text);
  opacity: 1;
}
.tb-tool-name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
@media (max-width: 720px) {
  .tb-search {
    padding: 0.5rem 0.6rem;
  }
  .tb-tool-btn {
    justify-content: flex-start;
  }
}
kbd {
  font: inherit;
  font-size: var(--font-size-caption);
  color: var(--text-muted);
  white-space: nowrap;
}
.tb-tool-name small {
  display: block;
  color: var(--text-muted);
  font-size: var(--font-size-caption);
  margin-top: 2px;
}
.collapsed .tb-caret {
  transform: rotate(-90deg);
}
.tb-row.dragging {
  opacity: 0.5;
}
.tb-row[draggable='true'] .tb-tool-btn {
  cursor: grab;
}
.tb-group-toggle {
  font-weight: 600;
  letter-spacing: 0;
}
@media (hover: hover) {
  .tb-row:not(:hover, :focus-within) .tb-pin[aria-pressed='false'] {
    opacity: 0;
  }
}
@media (max-width: 720px) {
  kbd {
    display: none;
  }
}
</style>
