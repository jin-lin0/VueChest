import {
  base64ToUtf8,
  formatRadix,
  parseRadix,
  hexToRgb,
  hslToRgb,
  rgbToHsl,
  rgbToHex,
} from '@/utils/devtoolbox'
import { convertFormat, resolveFormat } from './formats'
import { autoType as inferValue } from './csv'

function words(line: string) {
  return line
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .toLowerCase()
    .split(/[\s_.-]+/)
    .filter(Boolean)
}

function parameters(input: string, infer = false) {
  const raw = input.trim()
  const search = /^[a-z][\w+.-]*:\/\//i.test(raw) ? new URL(raw).search : raw
  const values = new Map<string, unknown[]>()
  for (const [key, value] of new URLSearchParams(search)) {
    const items = values.get(key) ?? []
    items.push(infer ? inferValue(value) : value)
    values.set(key, items)
  }
  return Object.fromEntries(
    Array.from(values, ([key, items]) => [key, items.length === 1 ? items[0] : items]),
  )
}

function multipart(text: string) {
  const boundary =
    text.match(/\bboundary\s*=\s*"?([^";\s]+)/i)?.[1] ?? text.match(/^--([^\r\n]+)\r?$/m)?.[1]
  if (!boundary) throw Error('未找到表单分隔符')
  const parts = []
  for (const raw of text.split('--' + boundary).slice(1)) {
    if (raw.startsWith('--')) break
    const match = raw.match(/^\r?\n([\s\S]+?)\r?\n\r?\n([\s\S]*)$/)
    if (!match) continue
    const name = match[1].match(/(?:^|;)\s*name="([^"]*)"/im)?.[1]
    if (name === undefined) continue
    const filename = match[1].match(/;\s*filename="([^"]*)"/i)?.[1]
    parts.push({ name, filename, content: match[2].replace(/\r?\n$/, '') })
  }
  if (!parts.length) throw Error('未找到表单字段')
  return parts
}

// 只访问 JSON 自有字段。支持查看器复制的 $.items[0]["custom.key"] 形式。
function jsonValue(text: string, path: string) {
  let value: unknown = JSON.parse(text)
  const raw = path.trim()
  if (!raw) throw Error('请输入 JSON 路径')
  const route = raw.startsWith('$') ? raw.slice(1) : /^[.[]/.test(raw) ? raw : '.' + raw
  const segment = /\.([^.[\]]+)|\[(\d+|"(?:[^"\\]|\\.)*")\]/y
  let offset = 0
  while (offset < route.length) {
    const match = segment.exec(route)
    if (!match) throw Error('JSON 路径无效')
    const key = match[1] ?? (match[2].startsWith('"') ? JSON.parse(match[2]) : match[2])
    if (!value || typeof value !== 'object' || !Object.prototype.hasOwnProperty.call(value, key))
      throw Error('未找到字段 ' + key)
    value = (value as Record<string, unknown>)[key]
    offset = segment.lastIndex
  }
  return value
}

function dateText(date: Date, format: 'iso' | 'local' | 'utc' = 'iso') {
  if (!Number.isFinite(date.getTime())) throw Error('无效的日期时间')
  if (format === 'iso') return date.toISOString()
  const shifted =
    format === 'utc' ? date : new Date(date.getTime() - date.getTimezoneOffset() * 60000)
  return shifted.toISOString().replace('T', ' ').slice(0, 19)
}

function parseColor(value: string) {
  const raw = value.trim()
  const hex = hexToRgb(raw.replace(/^#\s+/, '#'))
  if (hex) return hex
  const match =
    /^(rgb|hsl)a?\(\s*(\d{1,3})[,\s]+(\d{1,3})%?[,\s]+(\d{1,3})%?\s*(?:[,/]\s*[\d.]+%?)?\s*\)$/i.exec(
      raw,
    )
  if (!match) throw Error('颜色格式无效')
  const [a, b, c] = match.slice(2).map(Number)
  if (match[1].toLowerCase() === 'hsl')
    return hslToRgb(Math.min(a, 360), Math.min(b, 100), Math.min(c, 100))
  return { r: Math.min(a, 255), g: Math.min(b, 255), b: Math.min(c, 255) }
}

async function digest(input: string, algorithm: 'SHA-1' | 'SHA-256' | 'SHA-512') {
  if (!crypto?.subtle) throw Error(algorithm + ' 需要 HTTPS 或 localhost')
  const result = await crypto.subtle.digest(algorithm, new TextEncoder().encode(input))
  return Array.from(new Uint8Array(result), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

// 内置操作和用户保存的 JS 副本使用同一组工具。第三方编解码器仅在需要时加载。
export const operationTools = Object.freeze({
  words,
  capitalize: (word: string) => word.charAt(0).toUpperCase() + word.slice(1),
  parameters,
  multipart,
  jsonValue,
  dateText,
  parseColor,
  digest,
  base64ToUtf8,
  formatRadix,
  parseRadix,
  rgbToHex,
  rgbToHsl,
  convertFormat,
  resolveFormat,
  gzip: () => import('fflate'),
  punycode: () => import('punycode'),
  userAgent: () => import('ua-parser-js'),
  cron: () => import('cron-parser'),
  // @ts-expect-error spark-md5 没有类型声明
  md5: async (text: string): Promise<string> => (await import('spark-md5')).default.hash(text),
  requests: () => import('./requests'),
})
