import { builtinTransforms } from './builtinTransforms'
import { operationTools } from './operationTools'
import { base64ToUtf8, utf8ToBase64 } from '@/utils/devtoolbox'
import { opById, newStep, isCustom, type PipelineOperation, type PipelineStep } from './operations'
export type { PipelineOperation, PipelineStep } from './operations'
export { PIPELINE_OPERATIONS } from './operations'

type CustomRunner = (value: string, operationId: string) => Promise<string>
export interface PipelineStage {
  step: PipelineStep
  output: string
}
export class PipelineError extends Error {
  constructor(
    readonly step: PipelineStep,
    readonly stages: PipelineStage[],
    reason: unknown,
  ) {
    super(reason instanceof Error ? reason.message : '处理失败')
  }
}
export async function runPipelineStep(
  input: string,
  operation: PipelineOperation,
  options: Partial<PipelineStep> = {},
  runCustom?: CustomRunner,
): Promise<string> {
  if (isCustom(operation)) {
    if (!runCustom) throw Error('自定义 JS 操作需要手动运行')
    return runCustom(input, operation)
  }
  return builtinTransforms[operation](input, options, operationTools)
}

export async function runPipeline(input: string, steps: PipelineStep[], runCustom?: CustomRunner) {
  let output = input
  const stages: PipelineStage[] = []
  for (const step of steps) {
    if (step.disabled) continue
    try {
      output = await runPipelineStep(output, step.operation, step, runCustom)
    } catch (reason) {
      throw new PipelineError(step, stages, reason)
    }
    stages.push({ step, output })
  }
  return { output, stages }
}

// 分享链接只携带无参数的内置操作，用户代码、查找内容和自定义操作均留在本地。
export function shareable(steps: PipelineStep[]) {
  return (
    steps.length > 0 &&
    steps.length <= 20 &&
    steps.every(
      (step) =>
        !isCustom(step.operation) &&
        Object.entries(step).every(
          ([key, value]) =>
            key === 'id' || key === 'operation' || value === false || value === undefined,
        ),
    )
  )
}
export function encodePipeline(steps: PipelineStep[]) {
  if (!shareable(steps)) throw Error('仅支持分享无参数的内置步骤')
  return utf8ToBase64(JSON.stringify(steps.map((s) => s.operation)), true)
}
export function decodePipeline(value: string): PipelineStep[] {
  const ops: unknown = JSON.parse(base64ToUtf8(value, true))
  if (!Array.isArray(ops) || !ops.length || ops.length > 20) throw Error('流水线配置无效')
  return ops.map((key) => {
    const op = opById.get(key)
    if (!op) throw Error('流水线包含未知步骤')
    return newStep(op.value)
  })
}
