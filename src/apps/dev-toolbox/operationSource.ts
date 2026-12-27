import { parseExpressionAt } from 'acorn'
import source from './builtinTransforms.ts?raw'
import type { PipelineStep } from './operations'

// 从未压缩的源码提取方法体，避免线上构建把参数名改成单个字母或内联依赖。
function readBodies() {
  const start = source.indexOf('{', source.indexOf('export const builtinTransforms'))
  const object = parseExpressionAt(source, start, { ecmaVersion: 'latest' })
  if (object.type !== 'ObjectExpression') throw Error('内置操作源码无效')
  const bodies = new Map<string, { body: string; configurable: boolean }>()
  for (const entry of object.properties) {
    if (entry.type !== 'Property' || entry.value.type !== 'FunctionExpression') continue
    const { key, value } = entry
    const name =
      key.type === 'Identifier' ? key.name : key.type === 'Literal' ? key.value : undefined
    if (typeof name !== 'string') continue
    const body = source
      .slice(value.body.start + 1, value.body.end - 1)
      .replace(/^    /gm, '')
      .trim()
    const configurable = value.params.some((p) => p.type === 'Identifier' && p.name === 'options')
    bodies.set(name, { body, configurable })
  }
  return bodies
}
const bodies = readBodies()

export function builtinCode(step: PipelineStep) {
  const entry = bodies.get(step.operation)
  if (!entry) throw Error('找不到操作源码')
  if (!entry.configurable) return entry.body
  const options = Object.fromEntries(
    Object.entries(step).filter(([key]) => !['id', 'operation', 'disabled'].includes(key)),
  )
  return 'const options = ' + JSON.stringify(options, null, 2) + '\n\n' + entry.body
}
