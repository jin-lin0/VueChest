<script setup lang="ts">
import { inject, ref, computed, watch, onUnmounted } from 'vue'
import { ArrowLeftRight } from '@lucide/vue'
import CustomSelect from '@/components/common/CustomSelect.vue'
import EditorPair from './EditorPair.vue'
import { detectSeparator } from '../csv'
import { useToolInput } from '../composables/useToolTab'
import { useRealtime, REALTIME_KEY } from '../composables/useRealtime'
import {
  formats,
  formatOptions,
  convertFormat,
  targets,
  detectFormat,
  type Format,
} from '../formats'
const seed = useToolInput()
const initial = formats.find((f) => f.toLowerCase() === seed.action)
const source = ref<Format | 'auto'>(initial || (seed.action === 'json-csv' ? 'JSON' : 'auto'))
const input = ref(seed.text)
const detected = computed(() => (source.value === 'auto' ? detectFormat(input.value) : undefined))
const from = computed<Format>(() =>
  source.value === 'auto' ? detected.value || 'JSON' : source.value,
)
const destination = ref<Format>(seed.action === 'json-csv' ? 'CSV' : targets(from.value)[0])
const toOptions = computed(() => formatOptions.filter((o) => targets(from.value).includes(o.value)))
const sourceOptions = computed(() => [
  {
    value: 'auto',
    label: source.value === 'auto' && detected.value ? '自动 · ' + from.value : '自动识别',
  },
  ...formatOptions,
])
const separator = ref(',')
watch(
  [input, source],
  () => {
    if (source.value === 'auto' && from.value === 'CSV') {
      separator.value = detectSeparator(input.value.trimStart()) || ','
    }
  },
  { immediate: true },
)
const forceText = ref(false)
const indent = ref(2)
const output = ref('')
const error = ref('')
const preview = computed(() =>
  destination.value === 'HTML' ? output.value : from.value === 'HTML' ? input.value : undefined,
)
const ext = computed(() =>
  destination.value === 'Markdown' ? 'md' : destination.value.toLowerCase(),
)
watch(
  from,
  (value) => {
    if (!targets(value).includes(destination.value)) destination.value = targets(value)[0]
  },
  { flush: 'sync' },
)
watch(destination, (to) => {
  if (to === 'YAML' && indent.value === 0) indent.value = 2
})
function swap(text = output.value) {
  const before = from.value
  source.value = destination.value
  destination.value = before
  if (text) input.value = text
}
let version = 0
let timer: ReturnType<typeof setTimeout>
async function run() {
  clearTimeout(timer)
  const ticket = ++version
  error.value = ''
  try {
    const value = await convertFormat(input.value, from.value, destination.value, {
      separator: separator.value,
      forceText: forceText.value,
      indent: indent.value,
    })
    if (ticket === version) output.value = value
  } catch (e) {
    if (ticket === version) {
      error.value = e instanceof Error ? e.message : '转换失败'
      output.value = ''
    }
  }
}
useRealtime(run)
const realtime = inject(REALTIME_KEY, ref(true))
watch(
  [input, source, destination, separator, forceText, indent],
  () => {
    version++
    clearTimeout(timer)
    output.value = error.value = ''
    if (realtime.value) timer = setTimeout(run, 150)
  },
  { immediate: true },
)
watch(realtime, () => clearTimeout(timer))
onUnmounted(() => {
  version++
  clearTimeout(timer)
})
</script>
<template>
  <div class="format-app">
    <div class="selectors">
      <CustomSelect
        v-model="source"
        aria-label="输入格式"
        :options="sourceOptions"
        width="142px"
        size="sm"
      />
      <button class="swap" aria-label="交换格式" title="交换格式" @click="swap()">
        <ArrowLeftRight :size="16" />
      </button>
      <CustomSelect
        v-model="destination"
        aria-label="输出格式"
        size="sm"
        width="116px"
        :options="toOptions"
      />
      <CustomSelect
        v-if="['JSON', 'YAML', 'XML'].includes(destination)"
        v-model="indent"
        aria-label="缩进"
        size="sm"
        width="116px"
        :options="[
          { label: '缩进 2 格', value: 2 },
          { label: '缩进 4 格', value: 4 },
          ...(destination === 'YAML' ? [] : [{ label: '紧凑', value: 0 }]),
        ]"
      />
      <CustomSelect
        v-if="from === 'CSV' || destination === 'CSV'"
        v-model="separator"
        aria-label="分隔符"
        size="sm"
        width="105px"
        :options="[
          { label: '逗号', value: ',' },
          { label: '分号', value: ';' },
          { label: '制表符', value: '\t' },
        ]"
      />
      <label v-if="from === 'CSV'"><input type="checkbox" v-model="forceText" />保留文本</label>
    </div>
    <EditorPair
      v-model="input"
      :input-label="from"
      :output-label="destination"
      :json-input="from === 'JSON'"
      :json-output="destination === 'JSON'"
      :output="output"
      :preview="preview"
      :error="error"
      :filename="'result.' + ext"
      @run="run"
      @reuse="swap"
    />
  </div>
</template>
<style scoped>
.format-app {
  display: flex;
  flex-direction: column;
  background: var(--bg-page);
  padding: 14px;
  gap: 12px;
  overflow: auto;
}
.selectors,
.swap,
label {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  font-size: var(--font-size-control);
  color: var(--text-secondary);
}
.swap {
  padding: 8px;
  border: 1px solid var(--border-light);
  background: var(--bg-card);
  border-radius: var(--radius-sm);
  cursor: pointer;
}
.swap:hover {
  color: var(--accent-text);
}
</style>
