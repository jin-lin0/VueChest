import { base64ToUtf8, utf8ToBase64 } from '@/utils/devtoolbox'
import { opById, newStep, isCustom, type PipelineStep } from './operations'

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
