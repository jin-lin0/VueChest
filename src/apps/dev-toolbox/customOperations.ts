import {
  resolveModule,
  isModuleUrl,
  loadModule,
  unsupportedModule,
  type ModuleName,
} from './operationModules'

type TransformFn = (input: string, load: typeof loadModule) => Promise<unknown>
const moduleCache = new Map<string, Promise<TransformFn>>()

export async function parseScript(code: string) {
  const [{ parse }, { simple }] = await Promise.all([import('acorn'), import('acorn-walk')])
  const options = { ecmaVersion: 'latest', sourceType: 'module' } as const
  const program = parse(code, { ...options, allowReturnOutsideFunction: true })
  const imports: string[] = []
  const packages = new Set<string>()
  const bindings = new Set<string>()
  const locations = new Map<ModuleName, { start: number; end: number }>()
  let unsupported = ''
  function bundledPackage(name: string, { start, end }: { start: number; end: number }) {
    const key = resolveModule(name)
    if (!key) {
      if (!isModuleUrl(name)) unsupported ||= unsupportedModule(name)
      return false
    }
    if (!locations.has(key)) locations.set(key, { start, end })
    packages.add(name.split('/')[0])
    return true
  }
  const bundled: string[] = []
  const external: string[] = []
  let loader = '__load'
  while (code.includes(loader)) loader += '_'
  const edits: { start: number; end: number; replacement?: string }[] = []
  for (const statement of program.body) {
    if (statement.type !== 'ImportDeclaration') continue
    imports.push(code.slice(statement.start, statement.end))
    edits.push({ start: statement.start, end: statement.end })
    for (const specifier of statement.specifiers) bindings.add(specifier.local.name)
    const name = String(statement.source.value)
    if (!bundledPackage(name, statement)) {
      external.push(code.slice(statement.start, statement.end))
      continue
    }
    const load = 'await ' + loader + '(' + JSON.stringify(name) + ')'
    if (!statement.specifiers.length) bundled.push(load)
    for (const specifier of statement.specifiers) {
      const key =
        specifier.type === 'ImportSpecifier'
          ? specifier.imported.type === 'Identifier'
            ? specifier.imported.name
            : specifier.imported.value
          : 'default'
      const suffix =
        specifier.type === 'ImportNamespaceSpecifier' ? '' : '[' + JSON.stringify(key) + ']'
      bundled.push('const ' + specifier.local.name + ' = (' + load + ')' + suffix)
    }
  }
  // 使用原始位置定位已有导入，避开注释、字符串和运行器添加的代码。
  simple(program, {
    Pattern(node) {
      if (node.type === 'Identifier') bindings.add(node.name)
    },
    ImportExpression(node) {
      const { source, start } = node
      const name =
        source.type === 'Literal'
          ? String(source.value)
          : source.type === 'TemplateLiteral' && !source.expressions.length
            ? source.quasis[0].value.cooked
            : undefined
      if (name != null && !bundledPackage(name, node)) return
      // 变量形式由运行器识别包名，完整 URL 和导入属性交给原模块的 import()。
      const replacement =
        name == null ? `((name, options) => ${loader}(name, () => import(name, options)))` : loader
      edits.push({ start, end: start + 'import'.length, replacement })
    },
  })
  // 静态声明移到模块顶层，动态导入仅在站内执行时替换加载器。
  let offset = 0
  let body = ''
  let runtime = ''
  for (const { start, end, replacement } of edits.sort((a, b) => a.start - b.start)) {
    const part = code.slice(offset, start)
    body += part + (replacement ? 'import' : '')
    runtime += part + (replacement ?? '')
    offset = end
  }
  body += code.slice(offset)
  runtime += code.slice(offset)
  const setup = bundled.map((line) => line + ';').join('\n')
  const source = `${external.join('\n')}\nexport async function transform(input, ${loader}) {\n${setup}\n${runtime}\n}`
  parse(source, options)
  // 静态导入必须留在模块顶层。不要统一缩进函数体，避免改变多行模板字符串。
  const functionCode = [...imports, 'async function transform(input) {', body.trim(), '}'].join(
    '\n',
  )
  const moduleCode = functionCode + '\n\nexport { transform }\n'
  parse(moduleCode, options)
  return {
    imports: imports.join('\n'),
    body: body.trim(),
    packages: [...packages].sort(),
    bindings,
    locations,
    unsupported,
    source,
    functionCode,
    moduleCode,
  }
}

function getTransform(code: string): Promise<TransformFn> {
  const cached = moduleCache.get(code)
  if (cached) return cached
  const task = (async () => {
    const { source, unsupported } = await parseScript(code)
    if (unsupported) throw Error(unsupported)
    const url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }))
    try {
      const mod = (await import(/* @vite-ignore */ url)) as { transform: TransformFn }
      return mod.transform
    } finally {
      URL.revokeObjectURL(url)
    }
  })()
  if (moduleCache.size >= 40) moduleCache.delete(moduleCache.keys().next().value!)
  moduleCache.set(code, task)
  task.catch(() => moduleCache.delete(code))
  return task
}

export async function executeScript(input: string, code: string) {
  const fn = await getTransform(code)
  const result = await fn(input, loadModule).catch((reason: unknown) => {
    if (
      reason instanceof ReferenceError &&
      /^(?:tools is not defined|Can't find variable: tools)\b/i.test(reason.message)
    )
      throw Error('未定义 tools，请直接导入依赖或重新另存内置操作')
    throw reason
  })
  const text = typeof result === 'string' ? result : JSON.stringify(result, null, 2)
  if (text === undefined) throw Error('JS 操作未返回结果')
  return text
}
