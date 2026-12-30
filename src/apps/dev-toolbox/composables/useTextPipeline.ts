import { computed, inject, onUnmounted, ref, watch, type Ref } from 'vue'
import { useToast } from '@/composables/useToast'
import { PipelineError, runPipeline, type PipelineStep, type PipelineStage } from '../pipeline'
import { history, persistHistory, customOperations, runCustom } from '../textLibrary'
import { isCustom, stepLabel } from '../operations'
import { REALTIME_KEY } from './useRealtime'

const modes = [
  { value: 'auto', label: '实时转换' },
  { value: 'manual', label: '手动运行' },
  { value: 'step', label: '分步执行' },
] as const
type Mode = (typeof modes)[number]['value']

export function useTextPipeline(
  input: Ref<string>,
  steps: Ref<PipelineStep[]>,
  privateMode: Ref<boolean>,
  stepwise: Ref<boolean>,
) {
  const { addToast } = useToast()
  const realtime = inject(REALTIME_KEY, ref(true))
  const enabled = computed(() => steps.value.filter((s) => !s.disabled))
  const hasScript = computed(() => enabled.value.some((s) => isCustom(s.operation)))
  const modeOptions = computed(() => (hasScript.value ? modes.slice(1) : modes))
  const mode = computed<Mode>({
    get: () => (stepwise.value ? 'step' : realtime.value && !hasScript.value ? 'auto' : 'manual'),
    set: (value) => {
      stepwise.value = value === 'step'
      if (!stepwise.value && !hasScript.value) realtime.value = value === 'auto'
    },
  })

  const busy = ref(false)
  const error = ref('')
  const stages = ref<PipelineStage[]>([])
  const restored = ref<PipelineStage>()
  const previewStage = ref('')
  const failed = computed(() => !stepwise.value && !!error.value)
  const current = computed(
    () =>
      stages.value.find((s) => s.step.id === previewStage.value) ??
      (failed.value ? undefined : stages.value.at(-1)),
  )
  const reviewing = computed(
    () => !!current.value && (failed.value || current.value !== stages.value.at(-1)),
  )
  const output = computed(() => current.value?.output ?? '')
  const nextStep = computed(() => {
    if (!stepwise.value) return
    const index = enabled.value.findIndex((s) => s.id === current.value?.step.id)
    return enabled.value[index + 1]
  })
  const editable = computed(() => !!current.value && !!nextStep.value)
  const pending = computed(
    () =>
      !input.value || !enabled.value.length || busy.value || (stepwise.value && !nextStep.value),
  )
  const completed = computed(() => new Set(stages.value.map((s) => s.step.id)))
  function outputFor(id: string) {
    return stages.value.find((stage) => stage.step.id === id)?.output
  }
  function inputFor(id: string) {
    const index = steps.value.findIndex((step) => step.id === id)
    const previous = steps.value
      .slice(0, index)
      .filter((step) => !step.disabled)
      .at(-1)
    return previous ? (outputFor(previous.id) ?? '') : input.value
  }
  let revision = 0
  let running: AbortController | undefined
  let timer: ReturnType<typeof setTimeout>

  function invalidate() {
    clearTimeout(timer)
    running?.abort()
    revision++
    busy.value = false
    error.value = ''
  }
  function restart() {
    invalidate()
    stages.value = []
    previewStage.value = ''
  }
  function editOutput(text: string) {
    const stage = current.value
    if (!editable.value || !stage || text === stage.output) return
    invalidate()
    stage.output = text
    stages.value.splice(stages.value.indexOf(stage) + 1)
  }

  async function execute(record = true) {
    clearTimeout(timer)
    if (pending.value) return
    const next = nextStep.value
    // 回看时直接前进到已完成的结果，避免重复执行 JS 或覆盖后续手动编辑。
    if (next && completed.value.has(next.id)) return next
    const ticket = ++revision
    running = new AbortController()
    const text = input.value
    const plan = steps.value.map((s) => ({ ...s }))
    const source = next ? (current.value?.output ?? text) : text
    busy.value = true
    error.value = ''
    previewStage.value = ''
    try {
      const result = await runPipeline(
        source,
        next ? [{ ...next }] : plan,
        runCustom,
        running.signal,
      )
      if (ticket !== revision) return
      if (next) stages.value.push(...result.stages)
      else stages.value = result.stages
      if (record && !privateMode.value && (!next || next === enabled.value.at(-1))) {
        history.value = [
          {
            id: crypto.randomUUID(),
            input: text,
            output: result.output,
            steps: plan,
            stepwise: stepwise.value,
            createdAt: Date.now(),
          },
          ...history.value,
        ].slice(0, 20)
        if (!persistHistory()) addToast('warning', '记录未能保存')
      }
    } catch (reason) {
      if (ticket !== revision) return
      const message = reason instanceof Error ? reason.message : '处理失败'
      if (reason instanceof PipelineError) {
        if (!next) stages.value = reason.stages
        error.value = stepLabel(reason.step, customOperations.value) + ' · ' + message
      } else {
        error.value = message
        if (!next) stages.value = []
      }
    } finally {
      if (ticket === revision) busy.value = false
    }
    return next
  }

  // 只丢弃从第一个变更节点开始的结果，调整后续参数时保留已编辑的文本。
  const stepKeys = computed(() =>
    enabled.value.map((step) =>
      JSON.stringify([
        step,
        isCustom(step.operation)
          ? customOperations.value.find((r) => r.id === step.operation)?.code
          : undefined,
      ]),
    ),
  )
  watch(
    [input, stepKeys, stepwise],
    ([text, keys, stepping], [previousText, previousKeys, wasStepping]) => {
      const sameSource = text === previousText && stepping === wasStepping
      let count = 0
      while (count < keys.length && keys[count] === previousKeys?.[count]) count++
      // 其他标签重新加载自定义操作时，当前任务不受影响。
      if (sameSource && count === keys.length && count === previousKeys?.length) return
      invalidate()
      previewStage.value = ''
      if (restored.value) {
        stages.value = [restored.value]
        restored.value = undefined
        return
      }
      if (stepping && sameSource) {
        const unchanged = new Set(enabled.value.slice(0, count).map((step) => step.id))
        stages.value = stages.value.filter((s) => unchanged.has(s.step.id))
      } else {
        stages.value = []
      }
      if (mode.value === 'auto' && !pending.value) timer = setTimeout(() => execute(false), 160)
    },
    { immediate: true },
  )
  watch(realtime, () => {
    if (stepwise.value) return
    clearTimeout(timer)
    if (mode.value === 'auto') execute(false)
  })
  onUnmounted(invalidate)
  return {
    mode,
    modeOptions,
    stepwise,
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
    restart,
  }
}
