import { readFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { babelParse, walkIdentifiers } from 'vue/compiler-sfc'
import type { Plugin } from 'vite'

// 只读取内置操作及其已知依赖。页面收到的是裁剪后的 JS，无需再解析项目 TS 文件。
const helpers = [
  'regex',
  'json',
  'csv',
  'formats',
  'transformHelpers',
  'time',
  'requests',
  '../api-manager/request-body',
  '../api-manager/curl-importer',
  '../api-manager/request-utils',
]
const query = '?toolbox-source'
type Node = Parameters<typeof walkIdentifiers>[0]
type ObjectExpression = Extract<Node, { type: 'ObjectExpression' }>
type Declaration = { node: Node; code: string }
type MethodGroup = { object: ObjectExpression; source: string; prefix: string }

function collect(code: string, declarations: Map<string, Declaration>, groups: MethodGroup[]) {
  // 编译器导出的解析器和作用域遍历器可能使用不同小版本的 Babel 类型。
  const ast = babelParse(code, { sourceType: 'module' }).program as Extract<
    Node,
    { type: 'Program' }
  >
  for (const statement of ast.body) {
    const node = statement.type === 'ExportNamedDeclaration' ? statement.declaration : statement
    if (node?.type === 'FunctionDeclaration' && node.id) {
      declarations.set(node.id.name, { node, code: code.slice(node.start!, node.end!) })
    }
    if (node?.type !== 'VariableDeclaration') continue
    for (const { id, init } of node.declarations) {
      if (id.type !== 'Identifier' || !init) continue
      if (id.name === 'builtinTransforms' || id.name === 'formatConverters') {
        if (init.type !== 'ObjectExpression') throw Error(id.name + ' 必须为方法表')
        const prefix = id.name === 'formatConverters' ? 'format:' : ''
        groups.push({ object: init, source: code, prefix })
        if (!prefix) continue
      }
      const value = code.slice(init.start!, init.end!)
      declarations.set(id.name, {
        node: init,
        code:
          init.type === 'FunctionExpression' && !init.id
            ? value.replace(/function\s*\(/, 'function ' + id.name + '(')
            : 'const ' + id.name + ' = ' + value,
      })
    }
  }
}

function dependencies(body: Node, declarations: Map<string, Declaration>) {
  const visited = new Set<string>()
  const constants: string[] = []
  const functions: string[] = []
  function visit(node: Node) {
    walkIdentifiers(node, ({ name }) => {
      const decl = declarations.get(name)
      if (!decl || visited.has(name)) return
      visited.add(name)
      visit(decl.node)
      const list = decl.code.startsWith('const ') ? constants : functions
      list.push(decl.code)
    })
  }
  visit(body)
  return { constants, functions }
}

export function toolboxSources(): Plugin {
  return {
    name: 'dev-toolbox-sources',
    enforce: 'pre',
    async load(id) {
      if (!id.endsWith('/dev-toolbox/builtinTransforms.ts' + query)) return
      const entry = id.slice(0, -query.length)
      const declarations = new Map<string, Declaration>()
      const ts = await import('typescript')
      const compile = async (file: string) => {
        this.addWatchFile(file)
        const source = await readFile(file, 'utf8')
        return ts.transpileModule(source, {
          compilerOptions: { target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.ESNext },
          fileName: file,
        }).outputText
      }
      const files = await Promise.all([
        compile(entry),
        ...helpers.map((name) => compile(resolve(dirname(entry), name + '.ts'))),
      ])
      const groups: MethodGroup[] = []
      for (const file of files) collect(file, declarations, groups)
      if (groups.length !== 2) throw Error('内置操作或格式转换源码缺失')
      const { format } = await import('prettier')
      const operations: Record<string, { body: string; configurable: boolean }> = {}
      for (const { object, source, prefix } of groups) {
        for (const prop of object.properties) {
          if (prop.type !== 'ObjectMethod') throw Error('请用方法声明内置操作')
          const { key } = prop
          const name =
            key.type === 'Identifier' ? key.name : key.type === 'StringLiteral' ? key.value : null
          if (typeof name !== 'string') throw Error('内置操作名无效')
          const { constants, functions } = dependencies(prop, declarations)
          const main = source.slice(prop.body.start! + 1, prop.body.end! - 1)
          const js = [...constants, main, ...functions].join('\n\n')
          const body = await format(js, {
            parser: 'babel',
            semi: false,
            singleQuote: true,
            printWidth: 100,
          })
          operations[prefix + name] = {
            body: body.trim(),
            configurable: prop.params.some((p) => p.type === 'Identifier' && p.name === 'options'),
          }
        }
      }
      return 'export default ' + JSON.stringify(operations)
    },
  }
}
