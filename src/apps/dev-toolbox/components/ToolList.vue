<script setup lang="ts">
import { Pin, Search, ChevronDown, X } from '@lucide/vue'
import { ref } from 'vue'
import type { Entry } from '../catalog'
const input = ref<HTMLInputElement>()
const dragging = ref('')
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
    items: Entry[]
  }[]
  activeId: string
  pinnedIds: string[]
  search: string
  empty: boolean
}>()
const emit = defineEmits<{
  'update:search': [v: string]
  move: [id: string, target: string]
  pin: [id: string]
  select: [id: string]
  ctxmenu: [e: MouseEvent, id: string]
  toggle: [key: string]
}>()

function selectFirst(e: KeyboardEvent) {
  if (!e.isComposing && props.search.trim()) {
    const first = props.sections[0]?.items[0]
    if (first) emit('select', first.id)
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
      @keydown.enter="selectFirst"
      @keydown.esc.stop="emit('update:search', '')"
      :value="search"
      class="tb-search-input"
      type="text"
      placeholder="搜索工具或操作"
      aria-label="搜索工具"
      @input="emit('update:search', ($event.target as HTMLInputElement).value)"
    />
    <button
      v-if="search"
      class="tb-search-clear"
      aria-label="清除"
      @click="emit('update:search', '')"
    >
      <X :size="14" /></button
    ><kbd v-else>⌘ K</kbd>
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
    <div v-else class="tb-group-title">{{ sec.title }}</div>
    <template v-if="sec.items.length">
      <div
        v-for="t in sec.items"
        :key="t.id"
        class="tb-row"
        :class="{ current: t.id === activeId, dragging: dragging === t.id }"
        :draggable="sec.key === 'pins'"
        @dragstart="dragging = t.id"
        @dragend="dragging = ''"
        @dragover="dragging && sec.key === 'pins' && $event.preventDefault()"
        @drop="sec.key === 'pins' && emit('move', dragging, t.id)"
        @keydown.alt.up.prevent="move(t.id, -1)"
        @keydown.alt.down.prevent="move(t.id, 1)"
      >
        <button
          class="tb-tool-btn"
          :aria-current="t.id === activeId ? 'page' : undefined"
          :title="t.name + (t.id !== t.tool.id ? ' · ' + t.tool.name : '')"
          @click="emit('select', t.id)"
          @contextmenu="emit('ctxmenu', $event, t.id)"
        >
          <span class="tb-tool-icon"><component :is="t.tool.icon" :size="16" /></span>
          <span class="tb-tool-name"
            >{{ t.name
            }}<small v-if="sec.key === 'search' && t.id !== t.tool.id">{{
              t.tool.name
            }}</small></span
          ></button
        ><button
          class="tb-pin"
          :aria-pressed="pinnedIds.includes(t.id)"
          :aria-label="(pinnedIds.includes(t.id) ? '取消置顶 ' : '置顶 ') + t.name"
          :title="pinnedIds.includes(t.id) ? '取消置顶' : '置顶'"
          @click="emit('pin', t.id)"
        >
          <Pin :size="14" :fill="pinnedIds.includes(t.id) ? 'currentColor' : 'none'" />
        </button>
      </div>
    </template>
  </template>
  <p v-if="empty" class="tb-empty">未找到匹配「{{ search }}」的工具</p>
</template>

<style scoped>
.tb-search {
  position: sticky;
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
  width: 100%;
  align-items: center;
  gap: 0.6rem;
  padding: 0.6rem 0.75rem;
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
.tb-row {
  display: flex;
  align-items: center;
  border-radius: 9px;
}
.tb-row.current,
.tb-row:hover {
  color: var(--accent-text);
  background: var(--accent-bg);
}
.tb-row .tb-tool-btn {
  min-width: 0;
  flex: 1;
  padding: 9px;
  font-size: var(--font-size-body);
  white-space: nowrap;
}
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
.tb-pin:hover,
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
.tb-pin-dot {
  font-size: var(--font-size-meta);
  opacity: 0.85;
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
.tb-tool-icon {
  display: flex;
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
.tb-row .tb-tool-btn {
  padding: 8px;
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
