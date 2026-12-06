<template>
  <nav
    v-if="pageCount > 1 || total"
    class="custom-pagination"
    :class="{ compact }"
    :aria-label="ariaLabel"
  >
    <span v-if="total !== undefined" class="pagination-total">共 {{ total }} {{ itemLabel }}</span>
    <CustomSelect
      v-if="sizeOptions.length"
      :model-value="pageSize"
      :options="sizeOptions"
      :disabled="disabled"
      aria-label="每页条数"
      size="sm"
      width="108px"
      @update:model-value="changeSize"
    />
    <div v-if="pageCount > 1" class="pagination-pages">
      <button
        type="button"
        aria-label="上一页"
        :disabled="disabled || activePage <= 1"
        @click="changePage(activePage - 1)"
      >
        <span class="pagination-arrow" aria-hidden="true">‹</span>
      </button>
      <template v-for="item in pages" :key="item">
        <button
          v-if="typeof item === 'number'"
          type="button"
          :aria-label="`第 ${item} 页`"
          :aria-current="item === activePage ? 'page' : undefined"
          :disabled="disabled"
          @click="changePage(item)"
        >
          {{ item }}
        </button>
        <button
          v-else
          type="button"
          :aria-label="item === 'earlier' ? '向前跳页' : '向后跳页'"
          :disabled="disabled"
          @click="changePage(activePage + (item === 'earlier' ? -skip : skip))"
        >
          …
        </button>
      </template>
      <button
        type="button"
        aria-label="下一页"
        :disabled="disabled || activePage >= pageCount"
        @click="changePage(activePage + 1)"
      >
        <span class="pagination-arrow" aria-hidden="true">›</span>
      </button>
    </div>
    <form v-if="pageCount > 1 && !compact" class="pagination-jump" @submit.prevent="submitJump">
      <label>
        跳至
        <input
          v-model="jumpPage"
          type="text"
          inputmode="numeric"
          aria-label="跳至页码"
          :placeholder="String(activePage)"
          :disabled="disabled"
        />
        页
      </label>
      <button type="submit" :disabled="disabled || !jumpPage.trim()">跳转</button>
    </form>
  </nav>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import CustomSelect from './CustomSelect.vue'

const props = withDefaults(
  defineProps<{
    currentPage: number
    pageCount?: number
    total?: number
    pageSize?: number
    pageSizes?: readonly number[]
    disabled?: boolean
    compact?: boolean
    ariaLabel?: string
    itemLabel?: string
  }>(),
  { ariaLabel: '分页', itemLabel: '条' },
)

const emit = defineEmits<{
  'update:currentPage': [page: number]
  'update:pageSize': [size: number]
}>()

const pageCount = computed(() =>
  Math.max(1, props.pageCount ?? Math.ceil((props.total ?? 0) / (props.pageSize || 1))),
)
const clampPage = (page: number) => Math.min(pageCount.value, Math.max(1, page))
const activePage = computed(() => clampPage(props.currentPage))
const sizeOptions = computed(() =>
  (props.pageSizes ?? []).map((value) => ({ value, label: `${value} ${props.itemLabel}/页` })),
)
const skip = computed(() => (props.compact ? 3 : 5))
const range = (start: number, end: number) =>
  Array.from({ length: end - start + 1 }, (_, index) => start + index)

const pages = computed<(number | 'earlier' | 'later')[]>(() => {
  const last = pageCount.value
  const current = activePage.value
  const edge = skip.value
  if (last <= edge + 2) return range(1, last)
  if (current < edge) return [...range(1, edge), 'later', last]
  if (current > last - edge + 1) return [1, 'earlier', ...range(last - edge + 1, last)]
  const siblings = props.compact ? 0 : 1
  return [1, 'earlier', ...range(current - siblings, current + siblings), 'later', last]
})

const jumpPage = ref('')
watch([activePage, pageCount], () => (jumpPage.value = ''))

function changePage(page: number) {
  const next = clampPage(page)
  if (!props.disabled && next !== activePage.value) emit('update:currentPage', next)
}

function submitJump() {
  const value = jumpPage.value.trim()
  jumpPage.value = ''
  if (/^\d+$/.test(value)) changePage(Number(value))
}

function changeSize(size: string | number | null) {
  if (typeof size === 'number' && size !== props.pageSize && !props.disabled) {
    emit('update:pageSize', size)
  }
}
</script>

<style scoped>
.custom-pagination {
  --pagination-control-size: 34px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 8px 12px;
  color: var(--text-secondary);
  font-size: var(--font-size-control);
  font-variant-numeric: tabular-nums;
}

.custom-pagination.compact {
  --pagination-control-size: 26px;
}

.pagination-pages,
.pagination-jump,
.pagination-jump label {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
}

.pagination-pages {
  flex-wrap: wrap;
}

.pagination-total {
  white-space: nowrap;
}

.custom-pagination button,
.pagination-jump input {
  min-width: var(--pagination-control-size);
  min-height: var(--pagination-control-size);
  padding-inline: 6px;
  border: 1px solid var(--border-color);
  border-radius: 7px;
  background: var(--bg-card);
  color: var(--text-primary);
  font: inherit;
  text-align: center;
}

.custom-pagination button {
  display: inline-grid;
  place-items: center;
  cursor: pointer;
}

.custom-pagination button:hover:not(:disabled),
.custom-pagination button[aria-current='page'] {
  border-color: var(--accent);
  background: var(--accent-bg);
  color: var(--accent-text);
}

.custom-pagination button[aria-current='page'] {
  font-weight: 700;
}

.custom-pagination button:focus-visible,
.pagination-jump input:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 1px;
}

.custom-pagination button:disabled,
.pagination-jump input:disabled {
  cursor: not-allowed;
  opacity: 0.55;
}

.pagination-arrow {
  font-size: var(--font-size-3xl);
  line-height: 1;
}

.pagination-jump input {
  width: 54px;
  background: var(--bg-input);
}

@media (max-width: 480px) {
  .custom-pagination:not(.compact) {
    --pagination-control-size: 28px;
  }
}
</style>
