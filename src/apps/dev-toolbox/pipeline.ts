import { analyze } from './analysis'
import { isCustom, type PipelineOperation, type PipelineStep } from './operations'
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
  signal?: AbortSignal,
): Promise<string> {
  if (isCustom(operation)) {
    if (!runCustom) throw Error('自定义 JS 操作需要手动运行')
    return runCustom(input, operation)
  }
  if ((operation === 'matches' || operation === 'regex-replace') && typeof Worker !== 'undefined')
    return analyze(operation, { text: input, options: { ...options } }, signal)
  const { builtinTransforms } = await import('./builtinTransforms')
  signal?.throwIfAborted()
  return builtinTransforms[operation](input, options)
}

export async function runPipeline(
  input: string,
  steps: PipelineStep[],
  runCustom?: CustomRunner,
  signal?: AbortSignal,
) {
  let output = input
  const stages: PipelineStage[] = []
  for (const step of steps) {
    if (step.disabled) continue
    try {
      signal?.throwIfAborted()
      output = await runPipelineStep(output, step.operation, step, runCustom, signal)
    } catch (reason) {
      throw new PipelineError(step, stages, reason)
    }
    stages.push({ step, output })
  }
  return { output, stages }
}

export { shareable, encodePipeline, decodePipeline } from './pipelineLink'
