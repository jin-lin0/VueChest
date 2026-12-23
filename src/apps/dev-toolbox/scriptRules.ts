export interface ScriptRule {
  id: string
  name: string
  code: string
}
export const RULES_KEY = 'dev-toolbox:tt:rules'
export function readRules(): ScriptRule[] {
  try {
    const raw = JSON.parse(localStorage.getItem(RULES_KEY) || '[]')
    return Array.isArray(raw)
      ? raw.filter(
          (r) =>
            r &&
            typeof r.name === 'string' &&
            typeof r.code === 'string' &&
            typeof r.id === 'string',
        )
      : []
  } catch {
    return []
  }
}
type TransformFn = (input: unknown) => Promise<unknown>
const moduleCache = new Map<string, Promise<TransformFn>>()

function buildModule(code: string): string {
  const lines = code.split('\n')
  const importLines: string[] = []
  const bodyLines: string[] = []
  let inImport = false
  for (const line of lines) {
    const t = line.trim()
    if (inImport || /^import\s/.test(t)) {
      importLines.push(line)
      const closed = t.includes('}') && t.includes('from')
      const endsSemi = t.endsWith(';')
      const endsParen = t.trimEnd().endsWith(')')
      inImport = !(closed || endsSemi || endsParen)
    } else {
      bodyLines.push(line)
    }
  }
  return `${importLines.join('\n')}\nexport async function transform(input) {\n${bodyLines.join('\n')}\n}`
}

function getTransform(code: string): Promise<TransformFn> {
  const cached = moduleCache.get(code)
  if (cached) return cached
  const p = (async () => {
    const src = buildModule(code)
    const url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }))
    try {
      const mod = (await import(/* @vite-ignore */ url)) as { transform: TransformFn }
      return (input: unknown) => mod.transform(input)
    } finally {
      URL.revokeObjectURL(url)
    }
  })()
  moduleCache.set(code, p)
  p.catch(() => moduleCache.delete(code))
  return p
}

export async function executeRule(input: string, code: string) {
  const fn = await getTransform(code)
  const result = await fn(input)
  const text = typeof result === 'string' ? result : JSON.stringify(result, null, 2)
  if (text === undefined) throw Error('JS 规则未返回结果')
  return text
}
