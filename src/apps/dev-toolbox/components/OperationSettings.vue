<script setup lang="ts">
import { jsonCodec } from '../json'
import { computed, defineAsyncComponent, ref, shallowRef } from 'vue'
import { useRouter } from 'vue-router'
import { ArrowLeftRight, Terminal } from '@lucide/vue'
import CustomSelect from '@/components/common/CustomSelect.vue'
import Modal from '@/components/common/Modal.vue'
import { sendToApp } from '@/lib/app-transfer'
import { formatOptions, resolveFormat, targets, type Format } from '../formats'
import type { PipelineStep } from '../operations'

const step = defineModel<PipelineStep>({ required: true })
const props = defineProps<{ input: string; output?: string; standalone: boolean }>()
const emit = defineEmits<{ reuse: [input: string] }>()
const router = useRouter()
const JsonExplorer = defineAsyncComponent(() => import('@/components/business/JsonExplorer.vue'))
const choosingPath = ref(false)
const codec = shallowRef<Awaited<ReturnType<typeof jsonCodec>>>()
async function showPaths() {
  codec.value = await jsonCodec()
  choosingPath.value = true
}
const operation = computed(() => step.value.operation)
const format = computed(() => resolveFormat(props.input, step.value))
const sources = computed(() => [
  { value: 'auto', label: format.value.detected ? '自动 · ' + format.value.from : '自动识别' },
  ...formatOptions,
])
const destinations = computed(() =>
  formatOptions.filter((o) => targets(format.value.from).includes(o.value)),
)
const baseOptions = Array.from({ length: 35 }, (_, i) => ({ label: i + 2 + ' 进制', value: i + 2 }))
const curl = computed(() => (operation.value === 'curl' ? props.input : props.output))

function selectPath(path: string) {
  step.value.pattern = path
  choosingPath.value = false
}

function changeSource(value: string | number) {
  step.value.from = value as Format | 'auto'
  step.value.to = format.value.to
}
function swap() {
  if (operation.value === 'radix') {
    const { fromBase = 10, toBase = 16 } = step.value
    step.value.fromBase = toBase
    step.value.toBase = fromBase
  } else {
    const { from, to } = format.value
    step.value.from = to
    step.value.to = from
  }
  if (props.standalone && props.output !== undefined) emit('reuse', props.output)
}
</script>

<template>
  <div class="settings">
    <template v-if="operation === 'format'">
      <CustomSelect
        :model-value="step.from ?? 'auto'"
        aria-label="输入格式"
        :options="sources"
        width="145px"
        size="sm"
        @change="changeSource"
      />
      <button aria-label="交换格式" title="交换格式" @click="swap">
        <ArrowLeftRight :size="15" />
      </button>
      <CustomSelect
        :model-value="format.to"
        aria-label="输出格式"
        :options="destinations"
        size="sm"
        width="122px"
        @change="step.to = $event as Format"
      />
      <CustomSelect
        v-if="['JSON', 'YAML', 'XML'].includes(format.to)"
        :model-value="format.indent"
        aria-label="缩进"
        size="sm"
        width="120px"
        :options="[
          { label: '缩进 2 格', value: 2 },
          { label: '缩进 4 格', value: 4 },
          ...(format.to === 'YAML' ? [] : [{ label: '紧凑', value: 0 }]),
        ]"
        @change="step.indent = Number($event)"
      />
      <CustomSelect
        v-if="format.from === 'CSV' || format.to === 'CSV'"
        :model-value="step.separator || (format.from === 'CSV' ? 'auto' : ',')"
        aria-label="分隔符"
        size="sm"
        width="132px"
        :options="[
          ...(format.from === 'CSV' ? [{ label: '自动分隔符', value: 'auto' }] : []),
          { label: '逗号', value: ',' },
          { label: '分号', value: ';' },
          { label: '制表符', value: '\t' },
        ]"
        @change="step.separator = $event === 'auto' ? undefined : String($event)"
      />
      <label v-if="format.from === 'CSV'"
        ><input type="checkbox" v-model="step.forceText" />保留文本</label
      >
    </template>
    <CustomSelect
      v-if="operation === 'json-format'"
      :model-value="step.indent ?? 2"
      :options="[
        { value: 2, label: '缩进 2 格' },
        { value: 4, label: '缩进 4 格' },
      ]"
      aria-label="JSON 缩进"
      size="sm"
      width="122px"
      @change="step.indent = Number($event)"
    />
    <template v-if="operation === 'radix'">
      <CustomSelect
        :model-value="step.fromBase ?? 10"
        :options="baseOptions"
        aria-label="输入进制"
        size="sm"
        width="120px"
        searchable
        @change="step.fromBase = Number($event)"
      />
      <button aria-label="交换进制" title="交换进制" @click="swap">
        <ArrowLeftRight :size="15" />
      </button>
      <CustomSelect
        :model-value="step.toBase ?? 16"
        :options="baseOptions"
        aria-label="输出进制"
        size="sm"
        width="120px"
        searchable
        @change="step.toBase = Number($event)"
      />
    </template>
    <CustomSelect
      v-if="operation === 'jwt'"
      :model-value="step.jwtPart ?? 'all'"
      aria-label="JWT 字段"
      size="sm"
      width="140px"
      :options="[
        { label: '完整解析', value: 'all' },
        { label: 'Header', value: 'header' },
        { label: 'Payload', value: 'payload' },
        { label: '签名', value: 'signature' },
      ]"
      @change="step.jwtPart = $event as PipelineStep['jwtPart']"
    />
    <CustomSelect
      v-if="operation === 'timestamp-date' || operation === 'date-timestamp'"
      :model-value="step.unit ?? (operation === 'timestamp-date' ? 'auto' : 's')"
      aria-label="时间戳单位"
      size="sm"
      width="128px"
      :options="[
        ...(operation === 'timestamp-date' ? [{ label: '自动识别', value: 'auto' }] : []),
        { label: '秒', value: 's' },
        { label: '毫秒', value: 'ms' },
      ]"
      @change="step.unit = $event as PipelineStep['unit']"
    />
    <CustomSelect
      v-if="operation === 'cron' || operation === 'timestamp-date'"
      :model-value="step.dateFormat ?? (operation === 'cron' ? 'local' : 'iso')"
      aria-label="日期格式"
      size="sm"
      width="128px"
      :options="[
        { label: 'ISO 8601', value: 'iso' },
        { label: '本地时间', value: 'local' },
        { label: 'UTC', value: 'utc' },
      ]"
      @change="step.dateFormat = $event as PipelineStep['dateFormat']"
    />
    <CustomSelect
      v-if="operation === 'cron'"
      :model-value="step.count ?? 5"
      aria-label="执行次数"
      size="sm"
      width="145px"
      :options="[1, 5, 10, 20].map((value) => ({ label: '接下来 ' + value + ' 次', value }))"
      @change="step.count = Number($event)"
    />
    <CustomSelect
      v-if="operation === 'color-convert'"
      :model-value="step.colorFormat ?? 'HEX'"
      aria-label="颜色格式"
      size="sm"
      width="110px"
      :options="['HEX', 'RGB', 'HSL'].map((value) => ({ label: value, value }))"
      @change="step.colorFormat = $event as PipelineStep['colorFormat']"
    />
    <button
      v-if="operation === 'curl' || operation === 'fetch-curl'"
      :disabled="!curl"
      @click="curl && sendToApp(router, { tool: 'curl', text: curl })"
    >
      <Terminal :size="15" />到工作台调试
    </button>
    <label v-if="operation.startsWith('base64-')"
      ><input type="checkbox" v-model="step.urlSafe" />URL-safe</label
    >
    <label v-if="operation.startsWith('url-')"
      ><input type="checkbox" v-model="step.fullUrl" />完整 URL</label
    >
    <label v-if="operation.startsWith('punycode')"
      ><input type="checkbox" v-model="step.labelOnly" />纯标签</label
    >
    <label v-if="['query', 'query-json', 'form-data'].includes(operation)">
      <input type="checkbox" v-model="step.inferTypes" />推断类型
    </label>
    <input
      v-if="operation === 'json-path'"
      type="text"
      v-model="step.pattern"
      aria-label="JSON 路径"
      placeholder="JSON 路径"
    />
    <template v-if="operation === 'json-path'">
      <button :disabled="!input.trim()" @click="showPaths">选择字段</button>
      <Modal v-model:open="choosingPath" title="选择字段" :width="620">
        <JsonExplorer :text="input" :codec="codec" selectable @select="selectPath" />
      </Modal>
    </template>
    <input
      v-if="
        ['include-lines', 'exclude-lines', 'replace', 'matches', 'regex-replace'].includes(
          operation,
        )
      "
      type="text"
      v-model="step.pattern"
      aria-label="匹配内容"
      placeholder="匹配内容"
    />
    <input
      v-if="['matches', 'regex-replace'].includes(operation)"
      type="text"
      class="flags"
      :value="step.flags ?? 'g'"
      @input="step.flags = ($event.target as HTMLInputElement).value"
      aria-label="正则标志"
    />
    <input
      v-if="operation === 'matches'"
      type="text"
      v-model="step.capture"
      aria-label="捕获组编号或名称"
      placeholder="捕获组编号或名称"
    />
    <input
      v-if="['replace', 'regex-replace'].includes(operation)"
      type="text"
      v-model="step.replacement"
      aria-label="替换为"
      placeholder="替换为"
    />
  </div>
</template>
<style scoped>
.settings:not(:empty),
label,
button {
  display: flex;
  align-items: center;
  gap: 6px;
}
.settings:not(:empty) {
  flex-wrap: wrap;
  gap: 9px;
  margin: 7px 3px 2px;
  padding-top: 9px;
  border-top: 1px solid var(--border-light);
}
label {
  cursor: pointer;
  accent-color: var(--accent);
}
input[type='text'] {
  min-width: 0;
  width: 160px;
  max-width: 100%;
  background: var(--bg-input);
  border: 1px solid var(--border);
  padding: 6px 9px;
  border-radius: 6px;
  color: var(--text-body);
  font: inherit;
}
input.flags {
  width: 56px;
}
button {
  cursor: pointer;
  background: none;
  border: 0;
  border-radius: var(--radius-sm);
  font: inherit;
  white-space: nowrap;
  color: inherit;
  padding: 7px;
}
button:enabled:hover {
  color: var(--accent-text);
  background: var(--accent-bg);
}
button:disabled {
  opacity: 0.5;
  cursor: default;
}
@media (max-width: 480px) {
  .settings:not(:empty) {
    gap: 5px;
    margin-inline: 0;
  }
  .settings :deep(.custom-select) {
    min-width: 0 !important;
    flex: 1 1 36%;
  }
}
</style>
