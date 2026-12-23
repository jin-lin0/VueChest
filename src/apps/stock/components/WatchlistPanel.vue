<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ChevronDown, ChevronUp, FolderInput, GripVertical, RefreshCw, X } from '@lucide/vue'
import { useStockStore } from '@/stores/stock'
import Modal from '@/components/common/Modal.vue'
import CustomSelect from '@/components/common/CustomSelect.vue'
import { formatPrice, summaryTimestamp } from '../data-quality'
import type { WatchlistItem } from '../model'
const props = defineProps<{ compact?: boolean }>()
const emit = defineEmits<{ open: [symbol: string]; manage: []; search: [] }>()
const stock = useStockStore()
const filter = ref<string | null>(null)
const sort = ref('manual')
const options = [
  { label: '自定义排序', value: 'manual' },
  { label: '涨幅优先', value: 'up' },
  { label: '跌幅优先', value: 'down' },
  { label: '价格从高到低', value: 'price' },
]
const groups = computed(() => [...new Set(stock.favorites.map((item) => item.group || ''))])
const edit = ref<WatchlistItem | null>(null)
const name = ref('')
const dragging = ref('')
const manual = computed(() => sort.value === 'manual')
const rows = computed(() => {
  const prices = new Map(stock.favoritesData.map((q) => [q.symbol, q]))
  const items = stock.favorites
    .filter((item) => props.compact || filter.value === null || (item.group || '') === filter.value)
    .map((item) => ({ ...item, quote: prices.get(item.symbol) }))
  if (manual.value) return items
  return items.sort((a, b) => {
    const key = sort.value === 'price' ? 'price' : 'changePercent'
    const x = a.quote?.[key],
      y = b.quote?.[key]
    if (x == null || y == null) return x == null ? (y == null ? 0 : 1) : -1
    return sort.value === 'down' ? x - y : y - x
  })
})
watch(groups, (values) => {
  if (filter.value !== null && !values.includes(filter.value)) filter.value = null
})
function assign(item: WatchlistItem) {
  edit.value = item
  name.value = item.group || ''
}
function save() {
  if (edit.value) stock.assignGroup(edit.value, name.value)
  edit.value = null
}
function move(symbol: string, to: number) {
  if (!manual.value || to < 0 || to >= rows.value.length) return
  const order = rows.value.map((item) => item.symbol)
  const from = order.indexOf(symbol)
  if (from < 0 || from === to) return
  order.splice(to, 0, ...order.splice(from, 1))
  const byKey = new Map(stock.favorites.map((item) => [item.symbol, item]))
  const moving = new Set(order)
  let i = 0
  stock.reorderFavorites(
    stock.favorites.map((item) => (moving.has(item.symbol) ? byKey.get(order[i++])! : item)),
  )
}
function change(percent: number | null | undefined) {
  return percent == null ? '—' : (percent > 0 ? '+' : '') + percent.toFixed(2) + '%'
}
</script>
<template>
  <section class="watch" :class="{ compact }">
    <header>
      <strong
        >自选观察 <small>{{ rows.length }}</small></strong
      >
      <CustomSelect
        v-if="!compact && stock.favorites.length"
        v-model="sort"
        :options="options"
        width="144px"
        aria-label="自选排序"
      />
      <button
        title="刷新自选行情"
        :disabled="stock.isFavoritesLoading"
        @click="stock.refreshQuotes()"
      >
        <RefreshCw :size="15" />
      </button>
      <button v-if="compact" @click="emit('manage')">管理</button>
    </header>
    <div v-if="!compact && groups.some(Boolean)" class="groups">
      <button :class="{ on: filter === null }" @click="filter = null">全部</button>
      <button v-for="g in groups" :key="g" :class="{ on: filter === g }" @click="filter = g">
        {{ g || '未分组' }}
      </button>
    </div>
    <div v-if="!rows.length" class="empty">
      暂无自选 <button @click="emit('search')">搜索标的</button>
    </div>
    <article
      v-for="(item, i) in rows"
      :key="item.symbol"
      :class="{ current: item.symbol === stock.formattedCode }"
      :draggable="manual"
      @dragstart="dragging = item.symbol"
      @dragend="dragging = ''"
      @dragover.prevent
      @drop.prevent="move(dragging, i)"
    >
      <GripVertical v-if="manual" class="handle" :size="14" />
      <button
        class="quote"
        :aria-label="'研究' + item.name"
        @click="emit('open', item.symbol)"
        @keydown.alt.up.prevent="move(item.symbol, i - 1)"
        @keydown.alt.down.prevent="move(item.symbol, i + 1)"
      >
        <span
          ><b>{{ item.name }}</b
          ><small>{{ item.symbol.toUpperCase() }}</small></span
        >
        <span class="price"
          ><b>{{ formatPrice(item.quote?.price, item.type === 'fund' ? 3 : 2) }}</b
          ><small
            :class="{
              up: (item.quote?.changePercent ?? 0) > 0,
              down: (item.quote?.changePercent ?? 0) < 0,
            }"
            >{{ change(item.quote?.changePercent) }}</small
          ></span
        >
        <small v-if="!compact" class="time">{{
          summaryTimestamp(item.quote?.asOf) || '时间未知'
        }}</small>
      </button>
      <template v-if="!compact">
        <button class="folder" title="设置分组" @click="assign(item)">
          <FolderInput :size="16" /><span>{{ item.group || '未分组' }}</span>
        </button>
        <template v-if="manual"
          ><button :disabled="i === 0" aria-label="上移" @click="move(item.symbol, i - 1)">
            <ChevronUp :size="16" />
          </button>
          <button
            :disabled="i === rows.length - 1"
            aria-label="下移"
            @click="move(item.symbol, i + 1)"
          >
            <ChevronDown :size="16" /></button
        ></template>
      </template>
      <button title="移出自选" @click="stock.removeFavorite(item.symbol)"><X :size="15" /></button>
    </article>
    <Modal
      :open="!!edit"
      :title="'设置分组 · ' + edit?.name"
      :icon="FolderInput"
      :width="380"
      @close="edit = null"
    >
      <form class="group-editor" @submit.prevent="save">
        <input v-model="name" maxlength="20" placeholder="分组名称" aria-label="分组名称" />
        <div class="groups">
          <button type="button" :class="{ on: !name }" @click="name = ''">未分组</button>
          <button
            v-for="group in groups.filter(Boolean)"
            :key="group"
            type="button"
            :class="{ on: name === group }"
            @click="name = group"
          >
            {{ group }}
          </button>
        </div>
        <button class="save">保存分组</button>
      </form>
    </Modal>
  </section>
</template>
<style scoped>
.watch {
  padding: 18px;
  border-radius: 16px;
  background: var(--bg-card);
  border: 1px solid var(--border-light);
  min-width: 0;
  font-variant-numeric: tabular-nums;
}
.compact {
  padding: 12px;
}
header,
.groups,
article,
button,
.price {
  display: flex;
  align-items: center;
  gap: 6px;
}
header {
  padding-bottom: 12px;
  flex-wrap: wrap;
}
header strong {
  margin-right: auto;
}
button {
  border: 0;
  background: none;
  border-radius: 8px;
  font-size: var(--font-size-small);
  color: var(--text-secondary);
  padding: 7px;
  cursor: pointer;
  justify-content: center;
}
button:disabled {
  opacity: 0.45;
  cursor: default;
}
button:not(:disabled):hover,
.on,
article.current {
  color: var(--accent-text);
  background: var(--accent-bg);
}
.groups {
  flex-wrap: wrap;
  margin: 0 0 12px;
}
.groups button {
  border: 1px solid var(--border-light);
  padding: 7px 12px;
  overflow-wrap: anywhere;
}
article {
  border-top: 1px solid var(--border-light);
  gap: 3px;
  padding: 5px 0;
}
.quote {
  flex: 1;
  justify-content: space-between;
  text-align: left;
  min-width: 0;
}
.quote b,
.quote span,
.folder span {
  display: block;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.quote span {
  min-width: 0;
}
.quote .price {
  flex: none;
  text-align: right;
}
small {
  display: block;
  color: var(--text-muted);
  font-size: var(--font-size-meta);
  margin-top: 3px;
}
header small {
  display: inline;
}
.up {
  color: var(--stock-up);
}
.down {
  color: var(--stock-down);
}
.handle {
  cursor: grab;
  color: var(--text-muted);
  flex: none;
}
.compact article {
  gap: 0;
}
.compact button {
  padding: 6px 4px;
}
.compact .quote {
  gap: 4px;
}
.folder {
  width: 120px;
  justify-content: flex-start;
}
.folder svg {
  flex: none;
}
.empty {
  padding: 25px 0;
  text-align: center;
  color: var(--text-muted);
  font-size: var(--font-size-body);
}
.empty button {
  margin: 10px auto;
  color: var(--accent-text);
}
.group-editor input {
  padding: 10px;
  width: 100%;
  box-sizing: border-box;
  background: var(--bg-input);
  color: var(--text-primary);
  border: 1px solid var(--border);
  border-radius: 8px;
  margin-bottom: 12px;
}
.save {
  margin-left: auto;
  color: white;
  background: var(--accent);
  padding: 9px 16px;
}
@media (max-width: 760px) {
  .watch {
    padding: 12px;
  }
  .time,
  .handle {
    display: none;
  }
  .folder {
    width: auto;
    max-width: 74px;
    font-size: var(--font-size-meta);
  }
  button {
    padding: 6px 4px;
  }
  article {
    gap: 0;
  }
}
@media (max-width: 385px) {
  .folder span {
    display: none;
  }
  .quote {
    gap: 3px;
  }
}
</style>
