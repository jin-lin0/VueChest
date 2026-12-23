<script setup lang="ts">
import { computed, nextTick, ref, useId, watch } from 'vue'
import {
  AlignLeft,
  Braces,
  CaseSensitive,
  CodeXml,
  ListFilter,
  Plus,
  Replace,
  Search,
  Type,
  X,
} from '@lucide/vue'
import Popover from '@/components/common/Popover.vue'
import {
  groupLinks,
  opById,
  PIPELINE_OPERATIONS,
  type OperationGroup,
  type PipelineOperation,
} from '../operations'

const props = defineProps<{ action: string; current?: PipelineOperation }>()
const emit = defineEmits<{ add: [operation: PipelineOperation] }>()
const categories = [...new Set(PIPELINE_OPERATIONS.map((op) => op.group))]
const icons = {
  行处理: AlignLeft,
  大小写: CaseSensitive,
  命名: Type,
  编解码: CodeXml,
  清理与替换: Replace,
  提取: ListFilter,
  开发: Braces,
}
const group = ref<OperationGroup>(groupLinks[props.action] || '行处理')
const open = ref(!!groupLinks[props.action])
const trigger = ref<HTMLButtonElement>()
const search = ref<HTMLInputElement>()
const query = ref('')
const activeIndex = ref(0)
const listId = useId()
const options = computed(() => {
  const term = query.value.trim().toLowerCase()
  if (!term) return PIPELINE_OPERATIONS.filter((op) => op.group === group.value)
  const terms = term.split(/\s+/)
  return PIPELINE_OPERATIONS.filter((op) => {
    const text = [op.label, op.value, op.group].join(' ').toLowerCase()
    return terms.every((term) => text.includes(term))
  })
})

function focusSearch() {
  // 触屏点选分类时保留列表可用高度，点搜索框再唤起软键盘。
  if (!window.matchMedia('(pointer: coarse)').matches) search.value?.focus({ preventScroll: true })
}
watch(
  open,
  (shown) => {
    if (!shown) return
    const current = props.current && opById.get(props.current)
    if (current) group.value = current.group
    query.value = ''
    activeIndex.value = 0
    nextTick(focusSearch)
  },
  { immediate: true },
)
watch(options, () => {
  activeIndex.value = 0
})

function changeGroup(name: OperationGroup) {
  group.value = name
  query.value = ''
  focusSearch()
}
function close() {
  open.value = false
  trigger.value?.focus({ preventScroll: true })
}
function choose(operation: PipelineOperation) {
  close()
  emit('add', operation)
}
function onEscape(event: KeyboardEvent) {
  if (event.isComposing) return
  event.preventDefault()
  close()
}
function onKey(event: KeyboardEvent) {
  if (event.isComposing) return
  const count = options.value.length
  if (!count) return
  if (event.key === 'Enter') {
    event.preventDefault()
    choose(options.value[activeIndex.value].value)
  } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
    event.preventDefault()
    activeIndex.value = (activeIndex.value + (event.key === 'ArrowDown' ? 1 : -1) + count) % count
    document
      .getElementById(listId + '-' + activeIndex.value)
      ?.scrollIntoView?.({ block: 'nearest' })
  }
}
</script>
<template>
  <Popover v-model:open="open" align="start">
    <template #trigger="{ toggle }">
      <button
        ref="trigger"
        class="add"
        :aria-expanded="open"
        aria-haspopup="dialog"
        @click="toggle"
      >
        <Plus :size="16" />添加操作
      </button>
    </template>
    <section class="picker" role="dialog" aria-label="选择操作" @keydown.esc="onEscape">
      <div class="search">
        <Search :size="16" />
        <input
          v-model="query"
          ref="search"
          role="combobox"
          aria-label="搜索操作"
          aria-autocomplete="list"
          :aria-controls="listId"
          :aria-expanded="open"
          :aria-activedescendant="options.length ? listId + '-' + activeIndex : undefined"
          placeholder="搜索操作"
          @keydown="onKey"
        />
        <button v-if="query" aria-label="清空搜索" @click="changeGroup(group)">
          <X :size="15" />
        </button>
      </div>
      <div class="body">
        <div class="categories vc-scrollbar vc-scrollbar--thin" role="group" aria-label="操作分类">
          <button
            v-for="name in categories"
            :key="name"
            :aria-pressed="!query.trim() && name === group"
            @click="changeGroup(name)"
          >
            <component :is="icons[name]" :size="15" />{{ name }}
          </button>
        </div>
        <div
          class="options vc-scrollbar vc-scrollbar--thin"
          :key="group + '-' + query"
          :id="listId"
          role="listbox"
          aria-label="可选操作"
        >
          <button
            v-for="(op, index) in options"
            :key="op.value"
            role="option"
            :id="listId + '-' + index"
            :aria-selected="index === activeIndex"
            tabindex="-1"
            @mouseenter="activeIndex = index"
            @click="choose(op.value)"
          >
            {{ op.label }} <Plus :size="14" />
          </button>
          <p v-if="!options.length">未找到匹配操作</p>
        </div>
      </div>
    </section>
  </Popover>
</template>
<style scoped>
button,
.search {
  display: flex;
  align-items: center;
  gap: 9px;
}
button {
  padding: 0 10px;
  min-height: 34px;
  font: inherit;
  border: none;
  background: none;
  color: inherit;
  cursor: pointer;
  border-radius: var(--radius-sm);
  white-space: nowrap;
}
.add {
  padding: 0 13px;
  background: var(--accent);
  color: var(--accent-contrast);
  font-weight: 550;
  gap: 6px;
}
.add:hover,
.add[aria-expanded='true'] {
  background: var(--accent-strong);
}
.picker {
  width: min(408px, calc(100vw - 28px));
  border: 1px solid var(--border-light);
  background: var(--bg-elevated);
  box-shadow: var(--shadow-lg);
  border-radius: var(--radius-md);
  overflow: hidden;
}
.search {
  border-bottom: 1px solid var(--border-light);
  color: var(--text-muted);
  height: 44px;
  padding: 0 10px 0 14px;
}
.search input {
  border: 0;
  background: none;
  color: var(--text-primary);
  font: inherit;
  min-width: 0;
  flex: 1;
  outline: none;
}
.search:focus-within {
  color: var(--accent-text);
}
.body {
  display: grid;
  grid-template-columns: 37% minmax(0, 1fr);
  height: clamp(140px, 100dvh - 224px, 302px);
}
.body > div {
  min-width: 0;
  padding: 7px;
  overflow-y: auto;
  overscroll-behavior: contain;
}
.categories {
  background: var(--bg-subtle);
  border-right: 1px solid var(--border-light);
}
.body button {
  width: 100%;
  margin-bottom: 2px;
}
.options button {
  justify-content: space-between;
  color: var(--text-body);
}
.options svg {
  visibility: hidden;
}
.options [aria-selected='true'] svg {
  visibility: visible;
}
.picker button:hover {
  background: var(--bg-subtle);
  color: var(--accent-text);
}
.picker button[aria-pressed='true'],
.options button[aria-selected='true'] {
  background: var(--accent-bg);
  color: var(--accent-text);
}
.options p {
  color: var(--text-muted);
  text-align: center;
  padding: 12px 0;
}
@media (max-width: 480px) {
  .add {
    padding-inline: 10px;
  }
  .picker {
    width: calc(100vw - 20px);
  }
  .body {
    grid-template-columns: 115px minmax(0, 1fr);
    height: clamp(140px, 100dvh - 214px, 334px);
  }
  .body button {
    min-height: 38px;
    padding-inline: 7px;
    gap: 6px;
  }
  .categories button {
    font-size: var(--font-size-small);
  }
}
@media (max-width: 360px) {
  .body {
    grid-template-columns: 100px minmax(0, 1fr);
  }
  .categories svg {
    display: none;
  }
}
</style>
