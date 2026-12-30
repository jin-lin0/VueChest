<script setup lang="ts">
import { computed, nextTick, ref, useId, watch } from 'vue'
import { AlignLeft, CodeXml, Download, Play } from '@lucide/vue'
import type { Plugin } from 'prettier'
import { useToast } from '@/composables/useToast'
import { downloadFile } from '@/utils/common'
import ActionMenu from '@/components/common/ActionMenu.vue'
import CopyButton from '@/components/common/CopyButton.vue'
import Modal from '@/components/common/Modal.vue'
import CodeEditor from './CodeEditor.vue'
import ModulePicker from './ModulePicker.vue'
import { moduleImport, type ModuleName } from '../operationModules'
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
const editor = ref<InstanceType<typeof CodeEditor>>()
const nameInput = ref<HTMLInputElement>()
const viewing = ref(!!props.builtin)
const original = props.builtin ? stepLabel(props.builtin, []) : ''
const name = ref(props.operation?.name ?? (original ? original + ' · 副本' : ''))
const code = ref(
  props.builtin ? builtinCode(props.builtin) : (props.operation?.code ?? 'return input'),
)
const prepared = ref<Awaited<ReturnType<typeof parseScript>>>()
watch(
  code,
  async (value, _, onCleanup) => {
    prepared.value = undefined
    if (!value.trim()) return
    let cancelled = false
    onCleanup(() => {
      cancelled = true
    })
    try {
      const script = await parseScript(value)
      if (!cancelled) prepared.value = script
    } catch {
      // 编辑中暂不显示语法错误，保存或试运行时再提示。
    }
  },
  { immediate: true },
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

async function insertModule(module: ModuleName) {
  if (viewing.value || busy.value) return
  const source = code.value
  // 输入尚未完成时也允许插入，不改动原有代码。
  const script = prepared.value ?? (await parseScript(source).catch(() => undefined))
  if (source !== code.value) return
  const location = script?.locations.get(module)
  if (location) {
    editor.value?.selectRange(location.start, location.end)
    return
  }
  const statement = moduleImport(module, script?.bindings)
  code.value = statement + '\n' + source
  await nextTick()
  editor.value?.selectRange(statement.length + 1, statement.length + 1)
}

function download() {
  if (!prepared.value) return
  const base = (viewing.value ? original : name.value.trim()) || 'transform'
  downloadFile(
    base.replace(/[\\/:*?"<>|]/g, '-') + '.mjs',
    prepared.value.moduleCode,
    'text/javascript',
  )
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
    const script = await parseScript(item.code)
    if (name.value.trim() !== title || code.value !== item.code) return
    if (script.unsupported) {
      error.value = script.unsupported
      return
    }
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
    await parseScript(source)
    const [prettier, babel, estree] = await Promise.all([
      import('prettier/standalone'),
      import('prettier/plugins/babel'),
      import('prettier/plugins/estree'),
    ])
    const text = await prettier.format(source, {
      parser: 'babel',
      semi: false,
      singleQuote: true,
      printWidth: 100,
      plugins: [babel, estree] as unknown as Plugin[],
    })
    if (code.value !== source) return
    code.value = text.trim()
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
        <ModulePicker
          v-if="!viewing"
          :locations="prepared?.locations"
          :disabled="busy"
          @select="insertModule"
        />
        <ActionMenu label="导出">
          <template #icon><Download :size="15" aria-hidden="true" />导出</template>
          <CopyButton
            :text="prepared?.functionCode"
            :icon="false"
            :toast="addToast"
            label="复制函数"
          />
          <button :disabled="!prepared" @click="download">下载 JS</button>
          <template v-if="prepared?.packages.length && !prepared.unsupported">
            <hr />
            <CopyButton
              :text="'pnpm add ' + prepared.packages.join(' ')"
              :icon="false"
              :toast="addToast"
              label="复制安装命令"
            />
          </template>
        </ActionMenu>
      </div>
      <code v-if="prepared?.packages.length" class="dependencies" aria-label="内置 npm 依赖">{{
        prepared.packages.join(' · ')
      }}</code>
      <CodeEditor
        ref="editor"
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
      <button class="vc-modal-action test" :disabled="busy || !code.trim()" @click="test">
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
  --operation-height: clamp(168px, min(46dvh, 92dvh - 284px), 440px);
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
.dependencies {
  color: var(--text-secondary);
  font-size: var(--font-size-meta);
  overflow-wrap: anywhere;
}
.code-heading {
  position: relative;
  justify-content: flex-end;
  gap: 4px;
  flex-wrap: wrap;
  margin-top: 6px;
}
.code-heading label {
  margin-right: auto;
}
.format {
  gap: 5px;
  min-height: 34px;
  padding: 5px 8px;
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
  height: var(--operation-height);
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
@media (max-width: 400px) {
  .format svg {
    display: none;
  }
  .code-heading {
    gap: 0;
  }
}
@media (max-width: 355px) {
  .code-heading:has(.format) label {
    flex-basis: 100%;
  }
}
</style>
