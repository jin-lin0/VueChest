import type { Expression, Pattern, PrivateIdentifier, SpreadElement } from 'acorn'
import { parseCurlCommand } from '@/apps/api-manager/curl-importer'
import { HTTP_METHODS } from '@/apps/api-manager/request-body'
import { buildCurlCommand } from '@/apps/api-manager/request-utils'

export const curlToFetch: (text: string) => Promise<string> = async function (text) {
  const command = text.trim()
  const parsed = parseCurlCommand(/^curl(?:\.exe)?\s/i.test(command) ? command : 'curl ' + command)
  const headers = Object.fromEntries(parsed.headers.map((h) => [h.name, h.value]))
  if (parsed.basicAuth) {
    const { username, password } = parsed.basicAuth
    const bytes = new TextEncoder().encode(username + ':' + password)
    headers.Authorization =
      'Basic ' + btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(''))
  }
  const lines = [
    'fetch(' + JSON.stringify(parsed.url) + ', {',
    '  method: ' + JSON.stringify(parsed.method) + ',',
  ]
  if (parsed.formFields) {
    const form = ['const form = new FormData()']
    for (const field of parsed.formFields) {
      if (field.type === 'file') throw Error('Fetch 文件上传需要手动选择文件')
      form.push(
        'form.append(' + JSON.stringify(field.name) + ', ' + JSON.stringify(field.value) + ')',
      )
    }
    lines.unshift(...form)
    lines.push('  body: form,')
  } else if (parsed.body) lines.push('  body: ' + JSON.stringify(parsed.body) + ',')
  if (Object.keys(headers).length)
    lines.push('  headers: ' + JSON.stringify(headers, null, 2).replace(/\n/g, '\n  ') + ',')
  return [...lines, '})'].join('\n')
}

// 仅解析静态字面量，不执行粘贴进来的 Fetch 代码。
const literal: (node: Expression | SpreadElement | PrivateIdentifier | Pattern) => unknown =
  function (node) {
    if (node.type === 'Literal') return node.value
    if (node.type === 'TemplateLiteral' && !node.expressions.length)
      return node.quasis[0].value.cooked
    if (node.type === 'ObjectExpression') {
      const values = Object.create(null)
      for (const prop of node.properties) {
        if (prop.type !== 'Property' || prop.computed || prop.kind !== 'init' || prop.method)
          throw Error('请使用静态属性')
        const key = prop.key.type === 'Identifier' ? prop.key.name : String(literal(prop.key))
        values[key] = literal(prop.value)
      }
      return values
    }
    if (node.type === 'ArrayExpression') {
      return node.elements.map((item) => {
        if (!item || item.type === 'SpreadElement') throw Error('请使用静态数组')
        return literal(item)
      })
    }
    if (node.type === 'UnaryExpression' && node.operator === '-')
      return -Number(literal(node.argument))
    if (
      node.type === 'CallExpression' &&
      node.callee.type === 'MemberExpression' &&
      node.callee.object.type === 'Identifier' &&
      node.callee.object.name === 'JSON' &&
      node.callee.property.type === 'Identifier' &&
      node.callee.property.name === 'stringify' &&
      node.arguments.length === 1 &&
      node.arguments[0].type !== 'SpreadElement'
    ) {
      return JSON.stringify(literal(node.arguments[0]))
    }
    throw Error('Fetch 参数须为静态值')
  }

export const fetchToCurl: (text: string) => Promise<string> = async function (text) {
  const { parse } = await import('acorn')
  const program = parse(text, { ecmaVersion: 'latest', sourceType: 'module' })
  const statement = program.body[0]
  const expr = statement?.type === 'ExpressionStatement' ? statement.expression : undefined
  const call = expr?.type === 'AwaitExpression' ? expr.argument : expr
  if (
    call?.type !== 'CallExpression' ||
    call.callee.type !== 'Identifier' ||
    call.callee.name !== 'fetch' ||
    !call.arguments.length ||
    call.arguments.length > 2 ||
    program.body.length !== 1
  )
    throw Error('请输入 fetch 调用')
  const [url, config = {}] = call.arguments.map((arg) => literal(arg))
  if (typeof url !== 'string' || !url) throw Error('未找到请求地址')
  if (!config || typeof config !== 'object' || Array.isArray(config)) throw Error('Fetch 参数无效')
  const { method = 'GET', body = '', headers = {} } = Object.fromEntries(Object.entries(config))
  const verb = HTTP_METHODS.find((value) => value === String(method).toUpperCase())
  if (!verb || typeof body !== 'string' || !headers || typeof headers !== 'object')
    throw Error('请求方法、请求头或正文无效')
  const pairs = Array.isArray(headers) ? headers : Object.entries(headers)
  const fields = pairs.map(([name, value], index) => ({
    id: String(index),
    name: String(name),
    value: String(value),
    enabled: true,
  }))
  return buildCurlCommand({ method: verb }, url, fields, body)
}
