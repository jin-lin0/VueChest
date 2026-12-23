import { parse, type AnyNode as Node, type Program } from 'acorn'

export interface MarketAppMeta {
  name: string
  icon: string
  description: string
  version?: string
  permissions?: string[]
}

function field(node: Node | undefined, key: string) {
  if (node?.type !== 'ObjectExpression') return
  for (const prop of node.properties) {
    if (prop.type !== 'Property' || prop.computed || prop.kind !== 'init') continue
    const name =
      prop.key.type === 'Identifier'
        ? prop.key.name
        : prop.key.type === 'Literal'
          ? prop.key.value
          : null
    if (name === key) return prop.value
  }
}

function stringValue(node: Node | null | undefined) {
  if (node?.type === 'Literal' && typeof node.value === 'string') return node.value.trim()
  if (node?.type === 'TemplateLiteral' && !node.expressions.length)
    return node.quasis[0]?.value.cooked?.trim()
}

// 只读取构建产物导出的声明，不执行应用代码，也不扫描组件内部同名的 meta 字段。
function readExport(body: Program['body'], bindings: Map<string, Node>) {
  let result: Node | undefined
  for (const statement of body) {
    if (statement.type === 'VariableDeclaration') {
      for (const { id, init } of statement.declarations) {
        if (id.type !== 'Identifier' || !init) continue
        bindings.set(id.name, init)
        if (id.name === 'MarketApp') result = init
      }
    }
    if (statement.type === 'ReturnStatement') return statement.argument ?? undefined
    if (statement.type !== 'ExpressionStatement') continue
    const expr = statement.expression
    if (expr.type !== 'AssignmentExpression' || expr.operator !== '=') continue
    const { left } = expr
    if (
      left.type === 'MemberExpression' &&
      left.object.type === 'Identifier' &&
      ['window', 'globalThis'].includes(left.object.name) &&
      (left.computed
        ? stringValue(left.property)
        : left.property.type === 'Identifier'
          ? left.property.name
          : '') === 'MarketApp'
    )
      result = expr.right
    if (left.type === 'Identifier' && left.name === 'MarketApp') result = expr.right
  }
  return result
}

export function extractMetaFromBundle(code: string): MarketAppMeta | null {
  try {
    const bindings = new Map<string, Node>()
    const resolve = (node?: Node) => (node?.type === 'Identifier' ? bindings.get(node.name) : node)
    let app = resolve(readExport(parse(code, { ecmaVersion: 'latest' }).body, bindings))
    if (
      app?.type === 'CallExpression' &&
      (app.callee.type === 'FunctionExpression' || app.callee.type === 'ArrowFunctionExpression')
    ) {
      const body = app.callee.body
      app = resolve(body.type === 'BlockStatement' ? readExport(body.body, bindings) : body)
    }
    app = resolve(field(app, 'default')) ?? app
    const meta = resolve(field(app, 'meta'))
    if (
      meta?.type !== 'ObjectExpression' ||
      meta.properties.some((prop) => prop.type === 'SpreadElement' || prop.computed)
    )
      return null
    const get = (key: string) => stringValue(resolve(field(meta, key)))
    const name = get('name'),
      icon = get('icon'),
      version = get('version')
    if (!name || !icon || (field(meta, 'version') && !version)) return null
    const list = resolve(field(meta, 'permissions'))
    if (list && list.type !== 'ArrayExpression') return null
    const permissions: string[] = []
    for (const entry of list?.elements ?? []) {
      const value = stringValue(entry)
      if (!value) return null
      permissions.push(value)
    }
    return { name, icon, description: get('description') || '', version, permissions }
  } catch {
    return null
  }
}
