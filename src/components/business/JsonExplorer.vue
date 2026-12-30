<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ChevronRight, Search, Copy } from '@lucide/vue'
import { copyToClipboard } from '@/utils/clipboard'
import { useToast } from '@/composables/useToast'
const props = defineProps<{
  text: string
  extractable?: boolean
  selectable?: boolean
  codec?: {
    parse: (text: string) => unknown
    stringify: typeof JSON.stringify
    isRawJSON: (value: unknown) => boolean
  }
}>()
const emit = defineEmits<{ extract: [text: string]; select: [path: string] }>()
const { addToast } = useToast()
const filter = defineModel<string>('filter', { default: '' })
const closed = ref(new Set<string>())
const expanded = ref(new Set<string>())
const limit = ref(150)
watch(
  () => props.text,
  () => {
    closed.value.clear()
    expanded.value.clear()
    limit.value = 150
  },
)
watch(filter, () => (limit.value = 150))
const root = computed(() => {
  try {
    return (props.codec ?? JSON).parse(props.text)
  } catch {
    return undefined
  }
})
function toggle(path: string, open: boolean) {
  if (open) {
    expanded.value.delete(path)
    closed.value.add(path)
  } else {
    closed.value.delete(path)
    expanded.value.add(path)
  }
}
async function copy(path: string) {
  const ok = await copyToClipboard(path)
  addToast(ok ? 'success' : 'error', ok ? '路径已复制' : '复制失败')
}
const rows = computed(() => {
  const results: {
    path: string
    depth: number
    key: string
    value: unknown
    label: string
    branch: boolean
    open: boolean
  }[] = []
  const term = filter.value.trim().toLowerCase()
  function walk(value: unknown, key: string, path: string, depth: number) {
    const branch = value !== null && typeof value === 'object' && !props.codec?.isRawJSON(value)
    const label = branch
      ? Array.isArray(value)
        ? '[' + value.length + ']'
        : '{' + Object.keys(value as object).length + '}'
      : (props.codec ?? JSON).stringify(value)
    const open = !!term || (!closed.value.has(path) && (depth < 2 || expanded.value.has(path)))
    if (!term || (key + ' ' + label).toLowerCase().includes(term))
      results.push({ path, key, depth, value, label, branch, open })
    if (!branch || !open || depth >= 100 || results.length > limit.value) return
    for (const k of Object.keys(value as object)) {
      const suffix = Array.isArray(value)
        ? '[' + k + ']'
        : /^[a-zA-Z_$][\w$]*$/.test(k)
          ? '.' + k
          : '[' + JSON.stringify(k) + ']'
      walk((value as Record<string, unknown>)[k], k, path + suffix, depth + 1)
      if (results.length > limit.value) break
    }
  }
  if (root.value !== undefined) walk(root.value, '$', '$', 0)
  return results
})
</script>
<template>
  <div class="json-tree">
    <label
      ><Search :size="15" /><input
        type="search"
        v-model="filter"
        placeholder="搜索键或值"
        aria-label="搜索键或值"
    /></label>
    <small v-if="!rows.length">{{ root === undefined ? '请输入有效的 JSON' : '无匹配节点' }}</small>
    <div
      v-for="row in rows.slice(0, limit)"
      :key="row.path"
      class="json-row"
      :style="{ paddingLeft: Math.min(row.depth, 9) * 14 + 'px' }"
    >
      <button
        class="node"
        :title="row.path"
        :disabled="!row.branch || !!filter.trim()"
        @click="toggle(row.path, row.open)"
      >
        <ChevronRight
          v-if="row.branch"
          :size="14"
          :style="{ transform: row.open ? 'rotate(90deg)' : '' }"
        /><b>{{ row.key }}</b
        ><span>{{ row.label }}</span>
      </button>
      <button title="复制路径" :aria-label="'复制路径 ' + row.path" @click="copy(row.path)">
        <Copy :size="13" />
      </button>
      <button
        v-if="extractable"
        @click="emit('extract', (props.codec ?? JSON).stringify(row.value, null, 2))"
      >
        提取
      </button>
      <button v-if="selectable" :aria-label="'选择 ' + row.path" @click="emit('select', row.path)">
        选择
      </button>
    </div>
    <button v-if="rows.length > limit" @click="limit += 150">加载更多</button>
  </div>
</template>
<style scoped>
.json-tree {
  padding: 6px 10px;
  overflow: auto;
  min-height: 0;
  flex: 1;
  font-size: var(--font-size-body);
  color: var(--text-secondary);
}
.json-tree label,
.json-row,
.json-row button {
  display: flex;
  align-items: center;
  gap: 6px;
}
.json-tree label {
  position: sticky;
  top: 0;
  background: var(--bg-card);
  padding: 5px 8px;
  border-bottom: 1px solid var(--border-light);
}
.json-tree input,
.json-tree button {
  border: 0;
  background: none;
  color: inherit;
  font-size: inherit;
  padding: 6px;
  min-width: 0;
}
.json-tree input {
  flex: 1;
}
.json-tree button:enabled {
  cursor: pointer;
}
.json-row:hover,
.json-tree button:enabled:hover {
  background: var(--accent-bg);
  color: var(--accent-text);
  border-radius: 5px;
}
.json-row .node {
  flex: 1;
  font-family: monospace;
  white-space: nowrap;
  text-align: left;
}
.json-row .node :is(span, b) {
  overflow: hidden;
  text-overflow: ellipsis;
}
.json-row b {
  color: var(--accent-text);
  max-width: 55%;
}
.json-row svg {
  flex-shrink: 0;
}
</style>
