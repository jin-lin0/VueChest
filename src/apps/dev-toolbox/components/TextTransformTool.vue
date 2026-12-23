<script setup lang="ts">
import { nextTick, computed, defineAsyncComponent, inject, ref, watch, onUnmounted } from 'vue'
import {
  ChevronRight,
  GripVertical,
  Pin,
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
import { useToast } from '@/composables/useToast'
import SettingRow from '@/components/common/SettingRow.vue'
import OperationPicker from './OperationPicker.vue'
import TransformMenu from './TransformMenu.vue'
import EditorPair from './EditorPair.vue'
import { PINS, useToolInput } from '../composables/useToolTab'
import { REALTIME_KEY } from '../composables/useRealtime'
import { decodePipeline, runPipeline } from '../pipeline'
import { newStep, opById, type PipelineOperation, type PipelineStep } from '../operations'
import {
  STORAGE,
  privacy,
  history,
  rules,
  loadLibrary,
  runRule,
  presets,
  persistHistory,
} from '../textLibrary'

const ScriptRule = defineAsyncComponent(() => import('./ScriptRule.vue'))
const ConversionLibrary = defineAsyncComponent(() => import('./ConversionLibrary.vue'))
const seed = useToolInput()
const { addToast } = useToast()
const pins = inject(PINS, null)
const realtime = inject(REALTIME_KEY, ref(true))
const action = seed.action || 'text-transform'
const panel = ref('')
const libraryOpened = ref(false)
watch(panel, (name) => {
  if (name) libraryOpened.value = true
})
loadLibrary()
const privateMode = seed.transient ? ref(true) : privacy
const storageKey = action === 'text-transform' ? STORAGE.input : 'dev-toolbox:input:' + action
const input = ref(
  seed.transient
    ? seed.text
    : privateMode.value
      ? ''
      : (localStorage.getItem(storageKey) ??
        (action === 'text-transform' ? localStorage.getItem('dev-toolbox:tt:input') : '') ??
        ''),
)
const steps = ref<PipelineStep[]>([])
const selectedId = ref('')
const dragging = ref('')
const stepList = ref<HTMLElement>()
const busy = ref(false)
const error = ref('')
const restored = ref<{ step: PipelineStep; output: string }>()
const stages = ref<Array<{ step: PipelineStep; output: string }>>([])
const selected = computed(() => steps.value.find((s) => s.id === selectedId.value))
const index = computed(() => steps.value.findIndex((s) => s.id === selectedId.value))
const manual = computed(() => steps.value.some((s) => s.operation === 'custom-js' && !s.disabled))
const automatic = computed(() => realtime.value && !manual.value)
const previewStage = ref('')
const intermediate = computed(() => stages.value.find((s) => s.step.id === previewStage.value))
const showingStage = computed(
  () => !!intermediate.value && intermediate.value !== stages.value.at(-1),
)
const output = computed(() => intermediate.value?.output ?? stages.value.at(-1)?.output ?? '')
const preview = computed(() =>
  (intermediate.value || stages.value.at(-1))?.step.operation === 'html-decode'
    ? output.value
    : undefined,
)
const enabled = computed(() => steps.value.some((s) => !s.disabled))
const pending = computed(() => !input.value || !enabled.value || busy.value)
const label = (s: PipelineStep) => opById.get(s.operation)?.label || s.operation
function add(op: PipelineOperation) {
  if (steps.value.length >= 20) {
    addToast('warning', '最多添加 20 个步骤')
    return
  }
  const step = newStep(op)
  if (op === 'custom-js') {
    const last = localStorage.getItem('dev-toolbox:tt:current')
    step.ruleId = rules.value.find((r) => r.name === last)?.id
  }
  steps.value.push(step)
  select(step)
}
function select(step: PipelineStep) {
  selectedId.value = step.id
  previewStage.value = step.id
  nextTick(() =>
    stepList.value
      ?.querySelector('.step.on')
      ?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' }),
  )
}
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
function apply(plan: PipelineStep[], text?: string, savedOutput?: string) {
  if (!plan.every((s) => opById.has(s.operation))) {
    addToast('warning', '预设含有未知操作')
    return
  }
  steps.value = plan.map((s) => ({ ...s, id: crypto.randomUUID() }))
  if (text !== undefined) input.value = text
  if (steps.value.length) select(steps.value[steps.value.length - 1])
  panel.value = ''
  if (savedOutput !== undefined) {
    const last = steps.value.filter((s) => !s.disabled).at(-1)
    if (last) restored.value = { step: last, output: savedOutput }
  }
}

if (seed.pipeline) {
  try {
    apply(decodePipeline(seed.pipeline))
  } catch {
    addToast('warning', '无效的转换链接')
  }
} else if (seed.preset) {
  const preset = presets.value.find((p) => p.id === seed.preset)
  if (preset) apply(preset.steps)
  else addToast('warning', '找不到预设')
} else {
  const initial = opById.get(action)
  if (initial) add(initial.value)
}

let revision = 0
let timer: ReturnType<typeof setTimeout>
async function execute(record = true) {
  clearTimeout(timer)
  if (pending.value) return
  const ticket = ++revision
  const text = input.value
  const plan = steps.value.map((s) => ({ ...s }))
  busy.value = true
  error.value = ''
  previewStage.value = ''
  try {
    const result = await runPipeline(text, plan, runRule)
    if (ticket !== revision) return
    stages.value = result.stages
    if (record && !privateMode.value) {
      history.value = [
        {
          id: crypto.randomUUID(),
          input: text,
          output: result.output,
          steps: plan,
          createdAt: Date.now(),
        },
        ...history.value,
      ].slice(0, 20)
      if (!persistHistory()) addToast('warning', '记录未能保存')
    }
  } catch (reason) {
    if (ticket === revision) {
      error.value = reason instanceof Error ? reason.message : '处理失败'
      stages.value = []
    }
  } finally {
    if (ticket === revision) busy.value = false
  }
}
const selectedCode = computed(() =>
  JSON.stringify(
    steps.value
      .filter((s) => s.operation === 'custom-js' && !s.disabled)
      .map((s) => rules.value.find((r) => r.id === s.ruleId)?.code),
  ),
)
watch(
  [input, steps, selectedCode],
  () => {
    clearTimeout(timer)
    revision++
    busy.value = false
    stages.value = []
    previewStage.value = ''
    error.value = ''
    if (restored.value) {
      stages.value = [restored.value]
      restored.value = undefined
      return
    }
    if (automatic.value && !pending.value) timer = setTimeout(() => execute(false), 160)
  },
  { deep: true, immediate: true },
)
watch(realtime, (on) => {
  clearTimeout(timer)
  if (on && !manual.value) execute(false)
})
let saveTimer: ReturnType<typeof setTimeout> | undefined
function save() {
  clearTimeout(saveTimer)
  saveTimer = undefined
  if (privateMode.value || seed.transient) return
  try {
    localStorage.setItem(storageKey, input.value)
  } catch {
    addToast('warning', '输入过长，未保存')
  }
}
watch(input, () => {
  clearTimeout(saveTimer)
  saveTimer = setTimeout(save, 320)
})
watch(privateMode, (enabled) => {
  if (!seed.transient) localStorage.setItem(STORAGE.privacy, enabled ? '1' : '0')
  if (enabled) {
    if (panel.value === '运行记录') panel.value = ''
    localStorage.removeItem(storageKey)
    if (action === 'text-transform') localStorage.removeItem('dev-toolbox:tt:input')
  } else save()
})
onUnmounted(() => {
  clearTimeout(timer)
  revision++
  if (saveTimer) save()
})
function reuse(text: string) {
  input.value = text
  clearSteps()
}
</script>
<template>
  <div class="transform">
    <header class="actions">
      <OperationPicker :action="action" :current="selected?.operation" @add="add" />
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
      <SettingRow v-if="!manual" v-model="realtime" class="realtime" label="实时转换" />
      <button v-if="!automatic" class="run" :disabled="pending" @click="execute()">
        <Play :size="14" />{{ busy ? '处理中…' : '运行' }}
      </button>
      <TransformMenu label="更多操作">
        <button v-if="automatic && !privateMode && enabled" :disabled="pending" @click="execute()">
          <Play :size="15" />运行并记录
        </button>
        <button @click="panel = '批量处理'"><Files :size="15" />批量处理</button>
        <button v-if="!privateMode" @click="panel = '运行记录'">
          <History :size="15" />运行记录
        </button>
        <template v-if="!seed.transient">
          <hr />
          <SettingRow v-model="privateMode" label="隐私模式" />
        </template>
      </TransformMenu>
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
              <button :aria-pressed="step.id === selectedId" @click="select(step)">
                <GripVertical :size="13" />{{ i + 1 }}. {{ label(step) }}
              </button>
              <button :aria-label="'移除第 ' + (i + 1) + ' 步'" @click="remove(i)">
                <X :size="13" />
              </button>
            </div>
          </template>
        </div>
        <button v-if="showingStage" class="final" @click="previewStage = ''">查看最终结果</button>
        <TransformMenu label="步骤设置">
          <template #icon><SlidersHorizontal :size="16" /></template>
          <SettingRow
            label="启用步骤"
            :model-value="!selected.disabled"
            @update:model-value="selected.disabled = !$event"
          />
          <button
            v-if="pins"
            :aria-pressed="pins.has(selected.operation)"
            :aria-label="(pins.has(selected.operation) ? '取消置顶 ' : '置顶 ') + label(selected)"
            @click="pins.toggle(selected.operation)"
          >
            <Pin :size="15" />{{ pins.has(selected.operation) ? '取消置顶' : '置顶操作' }}
          </button>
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
        </TransformMenu>
      </div>
      <div class="settings">
        <label v-if="selected.operation.startsWith('base64-')"
          ><input type="checkbox" v-model="selected.urlSafe" />URL-safe</label
        >
        <label v-if="selected.operation.startsWith('url-')"
          ><input type="checkbox" v-model="selected.fullUrl" />完整 URL</label
        >
        <input
          v-if="
            ['include-lines', 'exclude-lines', 'replace', 'matches', 'regex-replace'].includes(
              selected.operation,
            )
          "
          type="text"
          v-model="selected.pattern"
          aria-label="匹配内容"
          placeholder="匹配内容"
        />
        <input
          v-if="['matches', 'regex-replace'].includes(selected.operation)"
          type="text"
          class="flags"
          :value="selected.flags ?? 'g'"
          @input="selected.flags = ($event.target as HTMLInputElement).value"
          aria-label="正则标志"
        />
        <input
          v-if="['replace', 'regex-replace'].includes(selected.operation)"
          type="text"
          v-model="selected.replacement"
          aria-label="替换为"
          placeholder="替换为"
        />
        <ScriptRule v-if="selected.operation === 'custom-js'" v-model="selected.ruleId" />
      </div>
    </section>
    <EditorPair
      v-model="input"
      text-mode
      :output="output"
      :error="error"
      :preview="preview"
      :stats="action === 'text-stats'"
      :output-label="showingStage ? '第 ' + (index + 1) + ' 步' : '结果'"
      :json-output="output.trimStart().startsWith('{') || output.trimStart().startsWith('[')"
      @run="execute()"
      @reuse="reuse"
    />
    <ConversionLibrary
      v-if="libraryOpened"
      :steps="steps"
      :panel="panel"
      @apply="apply"
      @close="panel = ''"
    />
  </div>
</template>

<style scoped>
.transform {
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
.preset,
.run,
.step-row,
.steps,
.step,
.step button,
.settings,
.settings label {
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
.actions .realtime {
  width: auto;
  flex-wrap: nowrap;
  min-height: 34px;
  margin-inline: 5px;
  padding: 0;
  color: inherit;
  font: inherit;
  white-space: nowrap;
}
.preset,
.run,
.step button,
.final,
.settings :deep(> button) {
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
.settings :deep(> button:hover) {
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
.run:disabled,
.settings :deep(button:disabled) {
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
.settings:not(:empty) {
  flex-wrap: wrap;
  gap: 9px;
  margin: 7px 3px 2px;
  padding-top: 9px;
  border-top: 1px solid var(--border-light);
}
.settings label {
  cursor: pointer;
  accent-color: var(--accent);
}
.settings input[type='text'] {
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
.settings input.flags {
  width: 56px;
}
@media (max-width: 720px) {
  .transform {
    padding: 9px;
    gap: 8px;
  }
  .actions {
    gap: 4px;
    flex-wrap: wrap;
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
  .actions .realtime {
    gap: 6px;
    margin-inline: 2px;
  }
}
@media (max-width: 480px) {
  .preset span {
    display: none;
  }
}
@media (max-width: 370px) {
  .run svg {
    display: none;
  }
  .actions {
    gap: 2px;
  }
  .actions .realtime {
    font-size: var(--font-size-small);
  }
}
</style>
