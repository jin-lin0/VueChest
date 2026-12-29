import { builtinTransforms } from './builtinTransforms'
import { operationTools } from './operationTools'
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

export { shareable, encodePipeline, decodePipeline } from './pipelineLink'
