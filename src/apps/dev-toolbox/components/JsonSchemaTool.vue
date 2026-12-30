<script setup lang="ts">
import { computed, onDeactivated, onScopeDispose, ref, watch } from 'vue'
import Ajv, { type ErrorObject, type ValidateFunction } from 'ajv'
import addFormats from 'ajv-formats'
import CopyButton from '@/components/common/CopyButton.vue'
import { useToast } from '@/composables/useToast'
import { useRealtime } from '../composables/useRealtime'
import { useSharedInput } from '../composables/useToolTab'
import CodeEditor from './CodeEditor.vue'

defineOptions({ name: 'JsonSchemaTool' })

const example = JSON.stringify(
  { type: 'object', properties: { a: { type: 'number' } }, required: ['a'] },
  null,
  2,
)
const schemaInput = ref(example)
const dataInput = useSharedInput()
const valid = ref<boolean>()
const error = ref('')
const report = computed(() => (valid.value ? '校验通过' : error.value))
const { addToast } = useToast()

function describe(e: ErrorObject) {
  const path = e.instancePath || '$'
  const { missingProperty, additionalProperty, type, format } = e.params
  switch (e.keyword) {
    case 'required':
      return path + ' · 缺少字段 ' + missingProperty
    case 'additionalProperties':
      return path + ' · 多余字段 ' + additionalProperty
    case 'type':
      return path + ' · 需要 ' + type
    case 'format':
      return path + ' · 格式应为 ' + format
    default:
      return path + ' · ' + (e.message || e.keyword)
  }
}

let validate: ValidateFunction | undefined
let timer: ReturnType<typeof setTimeout>
function reset() {
  clearTimeout(timer)
  valid.value = undefined
  error.value = ''
}

function run() {
  reset()
  if (!dataInput.value.trim()) return
  timer = setTimeout(() => {
    let field = 'Schema'
    try {
      if (!validate) {
        const schema = JSON.parse(schemaInput.value)
        if (schema?.$async) throw Error('不支持异步校验')
        // 只缓存当前 Schema，新定义复用同一个 $id 时不会命中旧规则。
        const ajv = new Ajv({ allErrors: true, strict: false })
        addFormats(ajv)
        validate = ajv.compile(schema)
      }
      field = 'JSON'
      const data = JSON.parse(dataInput.value)
      valid.value = validate(data)
      if (!valid.value) error.value = (validate.errors ?? []).map(describe).join('\n')
    } catch (reason) {
      error.value = field + ' · ' + (reason instanceof Error ? reason.message : '校验失败')
    }
  }, 180)
}
watch(schemaInput, () => {
  validate = undefined
})
watch([schemaInput, dataInput], reset)
useRealtime(run, { watch: [schemaInput, dataInput], immediate: true })
onDeactivated(reset)
onScopeDispose(reset)

function loadExample(ok: boolean) {
  schemaInput.value = example
  dataInput.value = JSON.stringify({ a: ok ? 1 : 'x' }, null, 2)
}

function clearAll() {
  schemaInput.value = ''
  dataInput.value = ''
  reset()
}
</script>
<template>
  <div class="analysis-tool json-schema-app">
    <div class="controls">
      <button class="control" @click="loadExample(true)">通过示例</button>
      <button class="control" @click="loadExample(false)">失败示例</button>
      <button class="control push" @click="clearAll">清空</button>
    </div>
    <div class="grid">
      <section class="panel">
        <header><strong>JSON Schema</strong></header>
        <CodeEditor v-model="schemaInput" language="json" aria-label="JSON Schema" @save="run" />
      </section>
      <section class="panel">
        <header><strong>待校验 JSON</strong></header>
        <CodeEditor v-model="dataInput" language="json" aria-label="待校验 JSON" @save="run" />
      </section>
    </div>
    <section class="panel result">
      <header>
        <strong>校验结果</strong>
        <span v-if="valid" role="status">通过</span>
        <span class="push" />
        <CopyButton :text="report" variant="mini" :icon="false" :toast="addToast" />
      </header>
      <pre v-if="error" class="status" role="alert">{{ error }}</pre>
    </section>
  </div>
</template>
<style scoped src="./analysis.css"></style>
<style scoped>
.grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
  flex: 1 0 auto;
  min-height: 240px;
}
.grid .panel {
  display: flex;
  flex-direction: column;
}
.panel .code-editor {
  flex: 1;
  min-height: 190px;
}
[role='status'] {
  color: var(--success-text);
}
pre {
  white-space: pre-wrap;
  max-height: 30dvh;
  overflow: auto;
  line-height: 1.65;
  font-size: var(--font-size-control);
}
@media (max-width: 880px) {
  .grid {
    grid-template-columns: minmax(0, 1fr);
    gap: 8px;
  }
}
</style>
