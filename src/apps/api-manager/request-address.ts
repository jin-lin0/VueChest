import type { ApiItem } from './defaults'

export interface QueryField {
  name: string
  value: string
  original?: string
}

function decode(value: string) {
  try {
    return decodeURIComponent(value.replace(/\+/g, ' '))
  } catch {
    return value
  }
}

export function encodeTemplateValue(value: string) {
  // 环境变量留到发送时解析。
  return value
    .split(/({{\s*[\w.-]+\s*}})/g)
    .map((part, index) => (index % 2 ? part : encodeURIComponent(part)))
    .join('')
}

export function hasParameter(url: string, name: string) {
  return url.replace(/{{\s*[\w.-]+\s*}}/g, '').includes('{' + name + '}')
}

export function splitAddress(url: string) {
  const hashIndex = url.indexOf('#')
  const address = hashIndex === -1 ? url : url.slice(0, hashIndex)
  const hash = hashIndex === -1 ? '' : url.slice(hashIndex)
  const start = address.indexOf('?')
  return {
    base: start === -1 ? address : address.slice(0, start),
    query: start === -1 ? '' : address.slice(start + 1),
    hash,
  }
}

function readField(original: string): QueryField {
  const separator = original.indexOf('=')
  return {
    name: decode(separator < 0 ? original : original.slice(0, separator)),
    value: separator < 0 ? '' : decode(original.slice(separator + 1)),
    original,
  }
}

export function queryFields(url: string): QueryField[] {
  const { query } = splitAddress(url)
  return query ? query.split('&').map(readField) : []
}

export function withQueryFields(url: string, fields: QueryField[]) {
  const { base, hash } = splitAddress(url)
  const query = fields
    .filter((field) => field.name || field.original !== undefined)
    .map(({ name, value, original }) => {
      // 保留重复键、无等号开关和未编辑项的原始编码。
      if (original !== undefined) {
        const previous = readField(original)
        if (previous.name === name && previous.value === value) return original
      }
      return encodeTemplateValue(name) + '=' + encodeTemplateValue(value)
    })
    .join('&')
  return base + (query ? '?' + query : '') + hash
}

export function addressError(url: string, allowVariables = false): string | undefined {
  if (!url.trim()) return '请输入请求地址'
  const template = /{{\s*[\w.-]+\s*}}/g
  if (!allowVariables && template.test(url)) return '请求地址中有未设置的环境变量'
  const address = allowVariables
    ? url
        .trim()
        .replace(/^{{\s*[\w.-]+\s*}}/, 'https://example.org')
        .replace(template, 'value')
    : url.trim()
  if (!/^https?:\/\/[^/]/i.test(address)) return '请输入以 http:// 或 https:// 开头的地址'
  try {
    const parsed = new URL(address)
    if (parsed.username || parsed.password) return '请移除地址中的账号信息，改用鉴权'
  } catch {
    return '请求地址格式有误'
  }
}

export function draftName(url: string) {
  try {
    return new URL(url).host || '新请求'
  } catch {
    return '新请求'
  }
}

export function createDraftApi(
  url = '',
  method: ApiItem['method'] = 'GET',
  name = draftName(url),
): ApiItem {
  return {
    id: crypto.randomUUID(),
    name,
    method,
    url,
    params: [],
    description: '',
    category: '自定义',
    userCreated: true,
    catalogVisible: false,
  }
}
