import { operationTools } from './operationTools'
import { isCustom, type CustomOperation } from './operations'
import { STORAGE } from './storage'

export function readOperations(): CustomOperation[] {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE.operations) || '[]')
    if (!Array.isArray(raw)) return []
    return raw.filter(
      (r) =>
        r &&
        typeof r.name === 'string' &&
        typeof r.code === 'string' &&
        typeof r.id === 'string' &&
        isCustom(r.id),
    )
  } catch {
    return []
  }
}
type TransformFn = (input: string, tools: typeof operationTools) => Promise<unknown>
const moduleCache = new Map<string, Promise<TransformFn>>()

export async function parseScript(code: string) {
  const { parse } = await import('acorn')
  const options = { ecmaVersion: 'latest', sourceType: 'module' } as const
  const program = parse(code, { ...options, allowReturnOutsideFunction: true })
  const imports: string[] = []
  let body = ''
  let offset = 0
  for (const statement of program.body) {
    if (statement.type !== 'ImportDeclaration') continue
    imports.push(code.slice(statement.start, statement.end))
    body += code.slice(offset, statement.start)
    offset = statement.end
  }
  body += code.slice(offset)
  const source = `${imports.join('\n')}\nexport async function transform(input, tools) {\n${body}\n}`
  // 保存时只做语法校验，用户显式运行后才会加载模块。
  parse(source, options)
  return { imports: imports.join('\n'), body: body.trim(), source }
}

function getTransform(code: string): Promise<TransformFn> {
  const cached = moduleCache.get(code)
  if (cached) return cached
  const task = (async () => {
    const { source } = await parseScript(code)
    const url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }))
    try {
      const mod = (await import(/* @vite-ignore */ url)) as { transform: TransformFn }
      return mod.transform
    } finally {
      URL.revokeObjectURL(url)
    }
  })()
  moduleCache.set(code, task)
  task.catch(() => moduleCache.delete(code))
  return task
}

export async function executeScript(input: string, code: string) {
  const fn = await getTransform(code)
  const result = await fn(input, operationTools)
  const text = typeof result === 'string' ? result : JSON.stringify(result, null, 2)
  if (text === undefined) throw Error('JS 操作未返回结果')
  return text
}
