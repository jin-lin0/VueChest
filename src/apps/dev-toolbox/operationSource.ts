import sources from './builtinTransforms.ts?toolbox-source'
import { resolveFormat } from './formats'
import type { PipelineStep } from './operations'

export function builtinCode(step: PipelineStep) {
  const fixed =
    step.operation === 'format' && step.from && step.from !== 'auto'
      ? resolveFormat('', step)
      : undefined
  const entry = sources[fixed ? 'format:' + fixed.from + '-' + fixed.to : step.operation]
  if (!entry) throw Error('找不到操作源码')
  const body = fixed ? "if (!input.trim()) return ''\n" + entry.body : entry.body
  if (!entry.configurable) return body
  const options = fixed
    ? {
        indent: fixed.to === 'CSV' ? undefined : fixed.indent,
        separator: fixed.from === 'CSV' || fixed.to === 'CSV' ? fixed.separator : undefined,
        forceText: fixed.from === 'CSV' ? fixed.forceText : undefined,
      }
    : Object.fromEntries(
        Object.entries(step).filter(([key]) => !['id', 'operation', 'disabled'].includes(key)),
      )
  return 'const options = ' + JSON.stringify(options, null, 2) + '\n\n' + body
}
