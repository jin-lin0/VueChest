<script setup lang="ts">
import { computed, nextTick, ref, useId, watch } from 'vue'
import {
  AlignLeft,
  FileSymlink,
  Fingerprint,
  Globe,
  Calculator,
  Pencil,
  Trash2,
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
import { operationId } from '../navigation'
import PinButton from './PinButton.vue'
import Popover from '@/components/common/Popover.vue'
import {
  isCustom,
  type CustomOperation,
  type FormatDirection,
  opById,
  searchOperations,
  type OperationChoice,
  type OperationGroup,
  type PipelineOperation,
} from '../operations'

const props = defineProps<{
  current?: PipelineOperation
  custom: CustomOperation[]
}>()
const emit = defineEmits<{
  add: [operation: PipelineOperation, targetId?: string, direction?: FormatDirection]
  inspect: [operation?: PipelineOperation, targetId?: string, direction?: FormatDirection]
  remove: [custom: CustomOperation]
}>()
const categories: OperationGroup[] = [
  '我的操作',
  '数据格式',
  '编解码',
  'Web 开发',
  '行处理',
  '清理与替换',
  '提取',
  '大小写',
  '命名',
  '数值与时间',
  '哈希',
]
const icons = {
  行处理: AlignLeft,
  大小写: CaseSensitive,
  命名: Type,
  编解码: CodeXml,
  清理与替换: Replace,
  提取: ListFilter,
  数据格式: FileSymlink,
  'Web 开发': Globe,
  数值与时间: Calculator,
  哈希: Fingerprint,
  我的操作: Braces,
}
const group = ref<OperationGroup>('行处理')
const open = ref(false)
const targetId = ref<string>()
function replace(id: string) {
  targetId.value = id
  open.value = true
}
defineExpose({ replace })
const trigger = ref<HTMLButtonElement>()
const search = ref<HTMLInputElement>()
const query = ref('')
const activeIndex = ref(0)
const listId = useId()
const options = computed(() => searchOperations(query.value, props.custom, group.value))

function focusSearch() {
  // 触屏点选分类时保留列表可用高度，点搜索框再唤起软键盘。
  if (!window.matchMedia('(pointer: coarse)').matches) search.value?.focus({ preventScroll: true })
}
function reveal(item?: Element | null) {
  const list = item?.parentElement
  if (!item || !list) return
  const bounds = list.getBoundingClientRect()
  const rect = item.getBoundingClientRect()
  if (rect.top < bounds.top) list.scrollTop += rect.top - bounds.top
  else if (rect.bottom > bounds.bottom) list.scrollTop += rect.bottom - bounds.bottom
}
watch(
  open,
  (shown) => {
    if (!shown) {
      targetId.value = undefined
      return
    }
    const current = props.current && opById.get(props.current)
    if (props.current && isCustom(props.current)) group.value = '我的操作'
    else if (current) group.value = current.group
    query.value = ''
    activeIndex.value = 0
    nextTick(() => {
      focusSearch()
      reveal(document.getElementById(listId + '-groups')?.querySelector('[aria-pressed=true]'))
    })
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
function choose(item: OperationChoice) {
  close()
  emit('add', item.value, targetId.value, item.direction)
}
function inspect(item?: OperationChoice) {
  close()
  emit('inspect', item?.value, targetId.value, item?.direction)
}
function remove(operation: CustomOperation) {
  close()
  emit('remove', operation)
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
    choose(options.value[activeIndex.value])
  } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
    event.preventDefault()
    activeIndex.value = (activeIndex.value + (event.key === 'ArrowDown' ? 1 : -1) + count) % count
    reveal(document.getElementById(listId + '-' + activeIndex.value)?.parentElement)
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
        <Plus :size="16" />{{ targetId ? '替换操作' : '添加操作' }}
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
        <div
          :id="listId + '-groups'"
          class="categories vc-scrollbar vc-scrollbar--thin"
          role="group"
          aria-label="操作分类"
        >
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
          <div
            v-for="(op, index) in options"
            :key="operationId(op.value, op.direction)"
            class="choice"
            @mouseenter="activeIndex = index"
          >
            <button
              role="option"
              :id="listId + '-' + index"
              :aria-selected="index === activeIndex"
              :title="op.label"
              tabindex="-1"
              @click="choose(op)"
            >
              <span>{{ op.label }}</span
              ><Plus :size="14" />
            </button>
            <PinButton
              class="icon"
              :item-id="operationId(op.value, op.direction)"
              :name="op.label"
            />
            <button
              class="icon"
              :aria-label="(op.custom ? '编辑操作 ' : '查看代码 ') + op.label"
              :title="op.custom ? '编辑操作' : '查看代码'"
              @click="inspect(op)"
            >
              <Pencil v-if="op.custom" :size="15" /><CodeXml v-else :size="16" />
            </button>
            <button
              v-if="op.custom"
              class="icon delete"
              :aria-label="'删除操作 ' + op.label"
              title="删除操作"
              @click="remove(op.custom)"
            >
              <Trash2 :size="15" />
            </button>
          </div>
          <p v-if="!options.length">{{ query.trim() ? '未找到匹配操作' : '暂无自定义操作' }}</p>
        </div>
      </div>
      <footer>
        <button @click="inspect()"><Plus :size="15" />新建 JS 操作</button>
      </footer>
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
  width: min(474px, calc(100vw - 28px));
  max-width: 100cqi;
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
  grid-template-columns: 33% minmax(0, 1fr);
  height: clamp(140px, 100dvh - 275px, 400px);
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
.choice {
  display: flex;
  align-items: center;
  gap: 2px;
}
.choice button {
  justify-content: space-between;
  color: var(--text-body);
  min-width: 0;
}
.choice button span {
  overflow: hidden;
  text-overflow: ellipsis;
}
.choice .icon {
  color: var(--text-muted);
  width: 32px;
  flex: none;
  padding: 0;
  justify-content: center;
}
.choice [role='option'] svg {
  flex: none;
  visibility: hidden;
}
.choice [aria-selected='true'] svg {
  visibility: visible;
}
footer {
  padding: 5px 7px;
  border-top: 1px solid var(--border-light);
  color: var(--accent-text);
}
.picker .delete:hover {
  color: var(--danger-text);
  background: var(--danger-bg);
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
    height: clamp(120px, 100dvh - 260px, 375px);
  }
  .body button {
    min-height: 38px;
    padding-inline: 7px;
    gap: 6px;
  }
  .categories button {
    font-size: var(--font-size-meta);
  }
  .choice [role='option'] svg {
    display: none;
  }
  .choice .icon {
    width: 28px;
    padding: 0;
  }
}
@media (max-width: 360px) {
  .body {
    grid-template-columns: 100px minmax(0, 1fr);
  }
  .categories svg,
  .choice [role='option'] svg {
    display: none;
  }
}
</style>
