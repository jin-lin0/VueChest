import { detectSeparator, csvToJson, jsonToCsv } from './csv'
import type { PipelineStep } from './operations'
export const formats = ['JSON', 'CSV', 'YAML', 'XML', 'TOML', 'INI', 'Markdown', 'HTML'] as const
export type Format = (typeof formats)[number]
export const formatOptions = formats.map((value) => ({ label: value, value }))
export function targets(source: Format): Format[] {
  if (source === 'HTML') return ['Markdown']
  if (source === 'Markdown') return ['HTML']
  if (source === 'JSON') return ['YAML', 'CSV', 'XML', 'TOML', 'INI']
  return ['JSON']
}
export function detectFormat(text: string): Format | undefined {
  const raw = text.trim()
  if (!raw) return
  if (/^[{[]/.test(raw)) {
    try {
      JSON.parse(raw)
      return 'JSON'
    } catch {
      if (!/^\[[^\]\r\n]+\]\s*\n/.test(raw)) return 'JSON'
    }
  }
  if (
    /^<(?:!doctype\s+html|html|body|div|span|main|p|article|section|strong|em|a|ul|h[1-6]|table|br)(?:\s|\/?>)/i.test(
      raw,
    )
  )
    return 'HTML'
  if (raw.startsWith('<')) return 'XML'
  if (/^(?:---\s*$|\s*-\s+[\w.-]+:\s)/m.test(raw)) return 'YAML'
  if (/^(?:#{1,6} |~~~|\x60{3}|>\s|[-*+] )/m.test(raw)) return 'Markdown'
  if (/^\s*(?:\[\[|\w+\s*=\s*(?:["'\[]|true|false|\d+))/m.test(raw)) return 'TOML'
  if (/^\s*(?:\[[\w. -]+\]|[\w.-]+\s*=)/m.test(raw)) return 'INI'
  if (/^[^:\n]+:\s/m.test(raw)) return 'YAML'
  if (detectSeparator(raw)) return 'CSV'
}
export interface FormatConfig {
  indent: number
  separator: string
  forceText: boolean
}
// 按本次收到的文本推断，串联操作和批量处理时每个节点、每个文件都独立解析。
export function resolveFormat(text: string, step: Partial<PipelineStep>) {
  const detected = !step.from || step.from === 'auto' ? detectFormat(text) : undefined
  const from = step.from && step.from !== 'auto' ? step.from : (detected ?? 'JSON')
  const choices = targets(from)
  const to = step.to && choices.includes(step.to) ? step.to : choices[0]
  const separator = step.separator || (from === 'CSV' && detectSeparator(text.trimStart())) || ','
  const indent = step.indent === 4 ? 4 : step.indent === 0 && to !== 'YAML' ? 0 : 2
  return { from, to, detected, separator, indent, forceText: !!step.forceText }
}
export async function convertFormat(
  text: string,
  from: Format,
  to: Format,
  config: FormatConfig,
): Promise<string> {
  if (!targets(from).includes(to)) throw Error('不支持此转换')
  if (!text.trim()) return ''
  const { indent, separator, forceText } = config
  if (from === 'Markdown') return (await import('@/lib/markdown')).renderMarkdown(text)
  if (from === 'HTML') {
    const Turndown = (await import('turndown')).default
    return new Turndown({ headingStyle: 'atx', codeBlockStyle: 'fenced' }).turndown(text)
  }
  const data: unknown = from === 'JSON' ? JSON.parse(text) : null
  const format = from === 'JSON' ? to : from
  const asJson = (value: unknown) => JSON.stringify(value, null, indent) ?? ''
  switch (format) {
    case 'CSV':
      return from === 'JSON'
        ? jsonToCsv(data, separator)
        : asJson(csvToJson(text, separator, forceText))
    case 'YAML': {
      const yaml = await import('js-yaml')
      return from === 'JSON' ? yaml.dump(data, { indent: indent || 2 }) : asJson(yaml.load(text))
    }
    case 'XML': {
      const { XMLParser, XMLBuilder, XMLValidator } = await import('fast-xml-parser')
      const options = { ignoreAttributes: false, attributeNamePrefix: '@_' }
      if (from === 'JSON')
        return new XMLBuilder({ ...options, format: !!indent, indentBy: ' '.repeat(indent) }).build(
          data,
        )
      const check = XMLValidator.validate(text)
      if (check !== true) throw Error(check.err.msg)
      return asJson(new XMLParser(options).parse(text))
    }
    case 'INI':
    case 'TOML': {
      if (from === 'JSON' && (!data || typeof data !== 'object' || Array.isArray(data)))
        throw Error('请输入 JSON 对象')
      const codec = format === 'INI' ? await import('ini') : await import('smol-toml')
      return from === 'JSON'
        ? codec.stringify(data as Record<string, unknown>)
        : asJson(codec.parse(text))
    }
    default:
      throw Error('不支持此转换')
  }
}
