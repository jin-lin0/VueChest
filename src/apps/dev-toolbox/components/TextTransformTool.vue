<script setup lang="ts">
import { nextTick, computed, defineAsyncComponent, ref, toRef, watch } from 'vue'
import {
  ChevronRight,
  GripVertical,
  CodeXml,
  Check,
  StepForward,
  X,
  Play,
  ArrowLeft,
  ArrowRight,
  BookMarked,
  Files,
  History,
  SlidersHorizontal,
  ShieldCheck,
  RotateCcw,
} from '@lucide/vue'
import { useConfirm } from '@/composables/useConfirm'
import { useToast } from '@/composables/useToast'
import SettingChoices from '@/components/common/SettingChoices.vue'
import SettingRow from '@/components/common/SettingRow.vue'
import { operationId } from '../navigation'
import PinButton from './PinButton.vue'
import OperationPicker from './OperationPicker.vue'
import OperationSettings from './OperationSettings.vue'
import { resolveFormat } from '../formats'
import ActionMenu from '@/components/common/ActionMenu.vue'
import EditorPair from './EditorPair.vue'
import { useToolInput } from '../composables/useToolTab'
import { useTextDraft } from '../composables/useTextDraft'
import { useTextPipeline } from '../composables/useTextPipeline'
import { decodePipeline } from '../pipeline'
import {
  newStep,
  opById,
  stepLabel,
  isCustom,
  formatChoiceFor,
  type CustomOperation,
  type FormatDirection,
  type PipelineOperation,
  type PipelineStep,
} from '../operations'
import {
  privacy,
  customOperations,
  saveOperations,
  presets,
  type HistoryItem,
  type PipelinePlan,
} from '../textLibrary'

const OperationEditor = defineAsyncComponent(() => import('./OperationEditor.vue'))
const ConversionLibrary = defineAsyncComponent(() => import('./ConversionLibrary.vue'))
const seed = useToolInput()
const { addToast } = useToast()
const { confirm } = useConfirm()
const picker = ref<InstanceType<typeof OperationPicker>>()
const editor = ref<{
  builtin?: PipelineStep
  operation?: CustomOperation
  sample: string
  targetId?: string
}>()
const panel = ref('')
const libraryOpened = ref(false)
watch(panel, (name) => {
  if (name) libraryOpened.value = true
})
const steps = seed.plan ? toRef(seed.plan, 'steps') : ref<PipelineStep[]>([])
const stepwise = seed.plan ? toRef(seed.plan, 'stepwise', false) : ref(false)
const protectedInput = computed(
  () =>
    seed.transient || steps.value.some((s) => ['jwt', 'curl', 'fetch-curl'].includes(s.operation)),
)
const privateMode = computed(() => protectedInput.value || privacy.value)
const input = ref(seed.text)
const selectedId = ref('')
const dragging = ref('')
const stepList = ref<HTMLElement>()
const {
  mode,
  modeOptions,
  enabled,
  busy,
  pending,
  error,
  restored,
  previewStage,
  current,
  reviewing,
  output,
  nextStep,
  completed,
  inputFor,
  outputFor,
  editable,
  execute,
  editOutput,
  restart: resetResults,
} = useTextPipeline(input, steps, privateMode, stepwise)
const selected = computed(() => steps.value.find((s) => s.id === selectedId.value))
const index = computed(() => steps.value.findIndex((s) => s.id === selectedId.value))
const resultFormat = computed(() => {
  const step = current.value?.step
  return step?.operation === 'format' ? resolveFormat(inputFor(step.id), step) : undefined
})
const preview = computed(() => {
  const step = current.value?.step
  if (!step) return undefined
  if (step.operation === 'html-decode' || resultFormat.value?.to === 'HTML') return output.value
  if (resultFormat.value?.from === 'HTML') return inputFor(step.id)
  return undefined
})
const filename = computed(() => {
  const format = resultFormat.value?.to
  const extension = format === 'Markdown' ? 'md' : format?.toLowerCase() || 'txt'
  return 'result.' + extension
})
const outputLabel = computed(() => {
  if (!current.value || (!reviewing.value && !editable.value)) return '结果'
  const number = steps.value.findIndex((step) => step.id === current.value?.step.id) + 1
  return '第 ' + number + ' 步'
})
async function run() {
  const step = await execute()
  if (step) select(step)
}
const label = (step: PipelineStep) => stepLabel(step, customOperations.value)
const customById = (id: string) => customOperations.value.find((item) => item.id === id)
const missing = computed(
  () =>
    selected.value && isCustom(selected.value.operation) && !customById(selected.value.operation),
)

const selectedFormat = computed(() => formatChoiceFor(selected.value))

function inspect(operation?: PipelineOperation, targetId?: string, direction?: FormatDirection) {
  const step = steps.value.find((item) => item.id === targetId)
  editor.value = {
    builtin:
      operation && !isCustom(operation)
        ? !direction && step?.operation === operation
          ? step
          : { ...newStep(operation), ...direction }
        : undefined,
    operation: operation ? customById(operation) : undefined,
    sample: step ? inputFor(step.id) : (current.value?.output ?? input.value),
    targetId,
  }
}
function onSaved(operation: CustomOperation) {
  const editing = editor.value
  editor.value = undefined
  if (editing && !editing.operation) add(operation.id, editing.targetId)
}
async function deleteOperation(operation: CustomOperation) {
  const references = presets.value.filter((preset) =>
    preset.steps.some((step) => step.operation === operation.id),
  )
  const affected = references.length ? '有 ' + references.length + ' 个预设需替换此操作。' : ''
  if (!(await confirm('删除操作「' + operation.name + '」？' + affected))) return
  try {
    saveOperations(customOperations.value.filter((item) => item.id !== operation.id))
  } catch {
    addToast('error', '操作删除失败')
  }
}
function add(op: PipelineOperation, targetId?: string, direction?: FormatDirection) {
  const target = steps.value.findIndex((s) => s.id === targetId)
  if (target < 0 && steps.value.length >= 20) {
    addToast('warning', '最多添加 20 个步骤')
    return
  }
  const step = { ...newStep(op), ...direction }
  if (target < 0) steps.value.push(step)
  else {
    step.disabled = steps.value[target].disabled
    steps.value.splice(target, 1, step)
  }
  select(step)
}
function select(step: PipelineStep) {
  selectedId.value = step.id
  previewStage.value = step.id
  nextTick(() => {
    const list = stepList.value
    const item = list?.querySelector('.step.on')?.getBoundingClientRect()
    if (!list || !item) return
    const bounds = list.getBoundingClientRect()
    if (item.left < bounds.left) list.scrollLeft += item.left - bounds.left
    else if (item.right > bounds.right) list.scrollLeft += item.right - bounds.right
  })
}
function restart() {
  resetResults()
  const first = enabled.value[0]
  if (first) select(first)
}
watch(stepwise, (stepping) => {
  if (stepping && !current.value && enabled.value[0]) select(enabled.value[0])
})
function remove(i: number) {
  const [old] = steps.value.splice(i, 1)
  if (old.id === selectedId.value) {
    const next = steps.value[Math.min(i, steps.value.length - 1)]
    if (next) select(next)
    else selectedId.value = ''
  }
}
function clearSteps() {
  steps.value = []
  selectedId.value = ''
}
function reorder(from: number, to: number) {
  if (from < 0 || to < 0 || to >= steps.value.length || from === to) return
  const [step] = steps.value.splice(from, 1)
  steps.value.splice(to, 0, step)
  select(step)
}
function apply(plan: PipelinePlan | HistoryItem) {
  if (!plan.steps.every((s) => opById.has(s.operation) || isCustom(s.operation))) {
    addToast('warning', '预设含有未知操作')
    return
  }
  stepwise.value = !!plan.stepwise
  steps.value = plan.steps.map((s) => ({ ...s, id: crypto.randomUUID() }))
  const last = enabled.value.at(-1)
  if ('output' in plan) {
    input.value = plan.input
    if (last) restored.value = { step: last, output: plan.output }
  }
  const target = stepwise.value && !restored.value ? enabled.value[0] : last
  if (steps.value.length) select(target ?? steps.value[steps.value.length - 1])
  panel.value = ''
}

if (seed.pipeline) {
  try {
    apply({ steps: decodePipeline(seed.pipeline), stepwise: seed.stepwise })
  } catch {
    addToast('warning', '无效的转换链接')
  }
} else if (seed.operation) {
  add(seed.operation, undefined, seed.direction)
} else if (seed.preset) {
  const preset = presets.value.find((p) => p.id === seed.preset)
  if (preset) apply(preset)
  else addToast('warning', '找不到预设')
} else if (steps.value.length) {
  select(enabled.value[0] ?? steps.value[0])
}

// 先装载入口的全部步骤，确认是否需要隐私模式后再恢复草稿。
const { reuseOutput } = useTextDraft(input, seed, privateMode)

watch(privateMode, (enabled) => {
  if (enabled && panel.value === '运行记录') panel.value = ''
})
function reuse(text: string) {
  input.value = text
  if (stepwise.value) restart()
  else clearSteps()
}
</script>
<template>
  <div class="transform">
    <header class="actions">
      <OperationPicker
        ref="picker"
        :current="selected?.operation"
        :custom="customOperations"
        @add="add"
        @inspect="inspect"
        @remove="deleteOperation"
      />
      <button class="preset" aria-label="预设" title="预设" @click="panel = '预设'">
        <BookMarked :size="16" /><span>预设</span>
      </button>
      <span class="push" />
      <ShieldCheck
        v-if="privateMode"
        :size="16"
        role="img"
        aria-label="隐私模式已开启"
        class="privacy"
      />
      <div class="execution">
        <SettingChoices v-model="mode" :options="modeOptions" label="执行模式" outlined />
        <button v-if="stepwise && current && !nextStep" class="run" @click="restart">
          <RotateCcw :size="14" />重新开始
        </button>
        <button
          v-else-if="mode !== 'auto'"
          class="run"
          :title="nextStep && label(nextStep)"
          :disabled="pending"
          @click="run"
        >
          <StepForward v-if="stepwise" :size="15" /><Play v-else :size="14" />
          {{ busy ? '处理中…' : stepwise ? '下一步' : '运行' }}
        </button>
      </div>
      <ActionMenu label="更多操作">
        <button v-if="stepwise && current && nextStep" @click="restart">
          <RotateCcw :size="15" />重新开始
        </button>
        <button
          v-if="mode === 'auto' && !privateMode && enabled.length"
          :disabled="pending"
          @click="run"
        >
          <Play :size="15" />运行并记录
        </button>
        <button @click="panel = '批量处理'"><Files :size="15" />批量处理</button>
        <button v-if="!privateMode" @click="panel = '运行记录'">
          <History :size="15" />运行记录
        </button>
        <template v-if="!protectedInput">
          <hr />
          <SettingRow v-model="privacy" label="隐私模式" />
        </template>
      </ActionMenu>
    </header>
    <section v-if="selected" class="operations" aria-label="处理步骤">
      <div class="step-row">
        <div class="steps vc-scrollbar vc-scrollbar--thin" ref="stepList">
          <template v-for="(step, i) in steps" :key="step.id">
            <ChevronRight v-if="i" :size="13" />
            <div
              class="step"
              draggable="true"
              :class="{
                on: step.id === selectedId,
                muted: step.disabled,
                moving: dragging === step.id,
              }"
              @dragstart="dragging = step.id"
              @dragend="dragging = ''"
              @dragover.prevent
              @drop.stop.prevent="
                reorder(
                  steps.findIndex((s) => s.id === dragging),
                  i,
                )
              "
              @keydown.alt.left.prevent="reorder(i, i - 1)"
              @keydown.alt.right.prevent="reorder(i, i + 1)"
            >
              <button
                :aria-pressed="step.id === selectedId"
                :aria-current="nextStep?.id === step.id ? 'step' : undefined"
                @click="select(step)"
              >
                <StepForward v-if="nextStep?.id === step.id" :size="14" class="next" />
                <Check v-else-if="stepwise && completed.has(step.id)" :size="14" class="done" />
                <GripVertical v-else :size="13" />
                <span :title="label(step)">{{ i + 1 }}. {{ label(step) }}</span>
              </button>
              <button :aria-label="'移除第 ' + (i + 1) + ' 步'" @click="remove(i)">
                <X :size="13" />
              </button>
            </div>
          </template>
        </div>
        <button v-if="reviewing" class="final" @click="previewStage = ''">
          {{ stepwise ? '返回最新结果' : error ? '查看错误' : '查看最终结果' }}
        </button>
        <PinButton
          v-if="!missing"
          class="code"
          :item-id="operationId(selected.operation, selectedFormat?.direction)"
          :name="
            selectedFormat?.label ??
            customById(selected.operation)?.name ??
            opById.get(selected.operation)!.label
          "
        />
        <button v-if="missing" class="final" @click="picker?.replace(selected.id)">
          替换此步骤
        </button>
        <button
          v-else
          class="code"
          :aria-label="isCustom(selected.operation) ? '编辑操作' : '查看代码'"
          :title="isCustom(selected.operation) ? '编辑操作' : '查看代码'"
          @click="inspect(selected.operation, selected.id)"
        >
          <CodeXml :size="16" />
        </button>
        <ActionMenu label="步骤设置">
          <template #icon><SlidersHorizontal :size="16" /></template>
          <button v-if="!missing" @click="picker?.replace(selected.id)">
            <RotateCcw :size="15" />替换此步骤
          </button>
          <SettingRow
            label="启用步骤"
            :model-value="!selected.disabled"
            @update:model-value="selected.disabled = !$event"
          />
          <template v-if="steps.length > 1">
            <hr />
            <button :disabled="!index" @click="reorder(index, index - 1)">
              <ArrowLeft :size="15" />步骤前移
            </button>
            <button :disabled="index === steps.length - 1" @click="reorder(index, index + 1)">
              <ArrowRight :size="15" />步骤后移
            </button>
            <hr />
            <button class="danger" @click="clearSteps"><RotateCcw :size="15" />清空步骤</button>
          </template>
        </ActionMenu>
      </div>
      <OperationSettings
        v-model="steps[index]"
        :key="selected.id"
        :input="inputFor(selected.id)"
        :output="outputFor(selected.id)"
        :standalone="enabled.length === 1"
        @reuse="reuseOutput"
      />
    </section>
    <p v-if="stepwise && error && !reviewing" class="step-error" role="alert">
      {{ error }}
    </p>
    <EditorPair
      v-model="input"
      text-mode
      :output="output"
      :error="stepwise || reviewing ? undefined : error"
      :editable-output="editable"
      :preview="preview"
      :filename="filename"
      :json-input="input.trimStart().startsWith('{') || input.trimStart().startsWith('[')"
      :output-label="outputLabel"
      :json-output="output.trimStart().startsWith('{') || output.trimStart().startsWith('[')"
      @run="run"
      @update:output="editOutput"
      @reuse="reuse"
    />
    <OperationEditor
      v-if="editor"
      :operation="editor.operation"
      :builtin="editor.builtin"
      :sample="editor.sample"
      :replace="!!editor.targetId"
      @saved="onSaved"
      @close="editor = undefined"
    />
    <ConversionLibrary
      v-if="libraryOpened"
      :steps="steps"
      :panel="panel"
      :stepwise="stepwise"
      @apply="apply"
      @close="panel = ''"
    />
  </div>
</template>

<style scoped>
.transform {
  container-type: inline-size;
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  overflow: auto;
  background: var(--bg-page);
  font-size: var(--font-size-control);
  color: var(--text-secondary);
}
.actions,
.execution,
.preset,
.run,
.step-row,
.steps,
.step,
.step button,
.code {
  display: flex;
  align-items: center;
  gap: 6px;
}
.actions,
.operations {
  flex: none;
}
.push {
  margin-left: auto;
}
.privacy {
  color: var(--accent-text);
}
.actions {
  flex-wrap: wrap;
}
.next {
  color: var(--accent-text);
}
.done {
  color: var(--success-text);
}
.step-error {
  margin: 0;
  color: var(--danger-text);
  overflow-wrap: anywhere;
}
.preset,
.run,
.step button,
.final,
.code {
  min-height: 34px;
  padding: 0 10px;
  border-radius: var(--radius-sm);
  border: 0;
  background: none;
  font: inherit;
  white-space: nowrap;
  color: inherit;
  cursor: pointer;
}
.preset:hover,
.step button:hover,
.final:hover,
.code:hover {
  color: var(--accent-text);
  background: var(--accent-bg);
}
.run {
  background: var(--accent);
  color: var(--accent-contrast);
  padding: 0 13px;
}
.run:enabled:hover {
  background: var(--accent-strong);
}
.run:disabled {
  cursor: default;
  opacity: 0.5;
}
.operations {
  padding: 7px 9px;
  background: var(--bg-card);
  border: 1px solid var(--border-light);
  border-radius: var(--radius-md);
}
.step-row {
  min-width: 0;
}
.steps {
  flex: 1;
  min-width: 0;
  overflow-x: auto;
  gap: 4px;
  padding-block: 1px;
}
.steps > svg {
  flex: none;
  color: var(--text-muted);
}
.step {
  flex: none;
  gap: 0;
  background: var(--bg-subtle);
  border: 1px solid transparent;
  border-radius: var(--radius-sm);
}
.step.on {
  border-color: var(--accent-light);
  background: var(--accent-bg);
  color: var(--accent-text);
}
.step.muted button:first-child {
  opacity: 0.6;
  text-decoration: line-through;
}
.step.moving {
  opacity: 0.45;
}
.step button {
  min-height: 30px;
  padding-inline: 7px;
}
.step button:first-child {
  cursor: grab;
}
.step button:last-child:hover {
  background: var(--danger-bg);
  color: var(--danger-text);
}
.step button:focus-visible {
  outline-offset: -2px;
}
.final {
  color: var(--accent-text);
  padding-inline: 4px;
}
.code {
  padding: 0 7px;
}
.step button:first-child {
  max-width: 275px;
}
.step button:first-child span {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
@container (max-width: 640px) {
  .execution {
    order: 1;
    flex: 1 0 100%;
  }
  .execution :deep(.choices),
  .execution :deep(.choices button) {
    flex: 1;
    min-width: 0;
  }
  .execution :deep(.choices button) {
    padding-inline: 4px;
  }
}
@media (max-width: 720px) {
  .transform {
    padding: 9px;
    gap: 8px;
  }
  .actions {
    gap: 4px;
  }
  .operations {
    padding: 5px;
  }
  .step-row {
    gap: 3px;
  }
  .preset,
  .run {
    padding-inline: 8px;
  }
  .step button {
    padding-inline: 4px;
    gap: 3px;
  }
  .steps {
    gap: 2px;
  }
}
</style>
