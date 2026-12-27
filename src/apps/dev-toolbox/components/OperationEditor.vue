<script setup lang="ts">
import { computed, nextTick, ref, useId, watch } from 'vue'
import { AlignLeft, CodeXml, Play } from '@lucide/vue'
import type { Plugin } from 'prettier'
import { useToast } from '@/composables/useToast'
import Modal from '@/components/common/Modal.vue'
import CodeEditor from './CodeEditor.vue'
import { builtinCode } from '../operationSource'
import { parseScript, executeScript } from '../customOperations'
import { customOperations, saveOperations } from '../textLibrary'
import {
  PIPELINE_OPERATIONS,
  stepLabel,
  type CustomOperation,
  type PipelineStep,
} from '../operations'

const props = defineProps<{
  builtin?: PipelineStep
  operation?: CustomOperation
  sample: string
  replace: boolean
}>()
const emit = defineEmits<{ close: []; saved: [item: CustomOperation] }>()
const { addToast } = useToast()
const codeId = useId()
const nameInput = ref<HTMLInputElement>()
const viewing = ref(!!props.builtin)
const original = props.builtin ? stepLabel(props.builtin, []) : ''
const name = ref(props.operation?.name ?? (original ? original + ' · 副本' : ''))
const code = ref(
  props.builtin ? builtinCode(props.builtin) : (props.operation?.code ?? 'return input'),
)
const error = ref('')
const busy = ref(false)
const output = ref<string>()
const title = computed(() =>
  viewing.value ? original + ' · 内置操作' : props.operation ? '编辑操作' : '新建 JS 操作',
)

watch([name, code], () => {
  output.value = undefined
  error.value = ''
})

function customize() {
  viewing.value = false
  nextTick(() => {
    nameInput.value?.focus()
    nameInput.value?.select()
  })
}

async function save() {
  const title = name.value.trim()
  if (!title || !code.value.trim() || busy.value) return
  if (
    customOperations.value.some((r) => r.name === title && r.id !== props.operation?.id) ||
    PIPELINE_OPERATIONS.some((op) => op.label === title)
  ) {
    error.value = '操作名称已存在'
    return
  }
  const item: CustomOperation = {
    id: props.operation?.id ?? `js:${crypto.randomUUID()}`,
    name: title,
    code: code.value,
  }
  busy.value = true
  try {
    await parseScript(item.code)
    if (name.value.trim() !== title || code.value !== item.code) return
    const next = props.operation
      ? customOperations.value.map((r) => (r.id === item.id ? item : r))
      : [item, ...customOperations.value]
    saveOperations(next)
    emit('saved', item)
  } catch (reason) {
    error.value = reason instanceof SyntaxError ? '语法错误 · ' + reason.message : '操作保存失败'
  } finally {
    busy.value = false
  }
}

async function test() {
  const source = code.value
  busy.value = true
  error.value = ''
  output.value = undefined
  try {
    const result = await executeScript(props.sample, source)
    if (source === code.value) output.value = result
  } catch (reason) {
    if (source === code.value) error.value = reason instanceof Error ? reason.message : '运行失败'
  } finally {
    busy.value = false
  }
}

async function format() {
  const source = code.value
  if (!source.trim() || busy.value || viewing.value) return
  busy.value = true
  try {
    const { imports, body } = await parseScript(source)
    const [prettier, babel, estree] = await Promise.all([
      import('prettier/standalone'),
      import('prettier/plugins/babel'),
      import('prettier/plugins/estree'),
    ])
    const text = await prettier.format(
      'async function transform(input, tools) {\n' + body + '\n}',
      {
        parser: 'babel',
        semi: false,
        singleQuote: true,
        printWidth: 100,
        plugins: [babel, estree] as unknown as Plugin[],
      },
    )
    if (code.value !== source) return
    const formatted = text
      .slice(text.indexOf('{') + 1, text.lastIndexOf('}'))
      .replace(/^  /gm, '')
      .trim()
    code.value = (imports ? imports + '\n\n' : '') + formatted
    addToast('success', '已格式化代码')
  } catch {
    error.value = '格式化失败，请检查语法'
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <Modal open :title="title" :icon="CodeXml" :width="840" @close="emit('close')">
    <div class="operation-form">
      <label v-if="!viewing" class="name-field">
        操作名称
        <input
          ref="nameInput"
          v-model="name"
          maxlength="60"
          autofocus
          @keydown.ctrl.s.prevent="format"
          @keydown.meta.s.prevent="format"
        />
      </label>
      <div class="code-heading">
        <label :for="codeId">JavaScript</label>
        <button v-if="!viewing" class="format" :disabled="busy || !code.trim()" @click="format">
          <AlignLeft :size="15" aria-hidden="true" />格式化
        </button>
      </div>
      <CodeEditor
        :input-id="codeId"
        v-model="code"
        :readonly="viewing"
        class="operation-code"
        language="javascript"
        @save="format"
      />
      <p v-if="error" role="alert">{{ error }}</p>
      <pre v-if="output !== undefined" aria-label="试运行结果">{{ output || '空结果' }}</pre>
    </div>
    <template #footer>
      <button
        v-if="!viewing"
        class="vc-modal-action test"
        :disabled="busy || !code.trim()"
        @click="test"
      >
        <Play :size="14" />试运行
      </button>
      <button class="vc-modal-action" @click="emit('close')">
        {{ viewing ? '关闭' : '取消' }}
      </button>
      <button v-if="viewing" class="vc-modal-action primary" @click="customize">
        另存为自定义操作
      </button>
      <button
        v-else
        class="vc-modal-action primary"
        :disabled="busy || !name.trim() || !code.trim()"
        @click="save"
      >
        {{ operation ? '保存修改' : replace ? '保存并替换' : '保存并添加' }}
      </button>
    </template>
  </Modal>
</template>
<style scoped>
.operation-form,
.name-field {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 8px;
}
.operation-form {
  color: var(--text-primary);
  font-size: var(--font-size-control);
}
.operation-form label {
  font-weight: 550;
}
.code-heading,
.format {
  display: flex;
  align-items: center;
}
.code-heading {
  justify-content: space-between;
  margin-top: 6px;
}
.format {
  gap: 5px;
  padding: 5px 8px;
  margin-right: -8px;
  background: transparent;
  color: var(--accent-text);
  border: 0;
  border-radius: var(--radius-sm);
  font: inherit;
  cursor: pointer;
}
.format:enabled:hover {
  background: var(--accent-bg);
}
.format:disabled {
  opacity: 0.5;
  cursor: default;
}
.name-field input,
.operation-code {
  min-width: 0;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
}
.name-field input {
  background: var(--bg-input);
  height: 40px;
  color: inherit;
  font: inherit;
  font-weight: 400;
  padding: 0 14px;
  outline: none;
}
.operation-code {
  height: clamp(168px, min(46dvh, 92dvh - 284px), 440px);
}
.name-field input:focus,
.operation-code:focus-within {
  border-color: var(--accent);
  box-shadow: 0 0 0 3px var(--accent-bg);
}
.test {
  margin-right: auto;
  display: inline-flex;
  align-items: center;
  gap: 5px;
}
p,
pre {
  margin: 0;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
p {
  color: var(--danger-text);
}
pre {
  max-height: 18dvh;
  overflow: auto;
  font-size: var(--font-size-control);
  padding: 10px;
  border-radius: var(--radius-sm);
  background: var(--bg-subtle);
}
</style>
