import { detectSeparator, csvToJson, jsonToCsv } from './csv'
import type { PipelineStep } from './operations'
export const formats = ['JSON', 'CSV', 'YAML', 'XML', 'TOML', 'INI', 'Markdown', 'HTML'] as const
export type Format = (typeof formats)[number]
export const formatOptions = formats.map((value) => ({ label: value, value }))
export const targets: (source: Format) => Format[] = function (source) {
  if (source === 'HTML') return ['Markdown']
  if (source === 'Markdown') return ['HTML']
  if (source === 'JSON') return ['YAML', 'CSV', 'XML', 'TOML', 'INI']
  return ['JSON']
}
export const detectFormat: (text: string) => Format | undefined = function (text) {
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
export const resolveFormat: (
  text: string,
  step: Partial<PipelineStep>,
) => FormatConfig & {
  from: Format
  to: Format
  detected?: Format
} = function (text, step) {
  const detected = !step.from || step.from === 'auto' ? detectFormat(text) : undefined
  const from = step.from && step.from !== 'auto' ? step.from : (detected ?? 'JSON')
  const choices = targets(from)
  const to = step.to && choices.includes(step.to) ? step.to : choices[0]
  const separator = step.separator || (from === 'CSV' ? '' : ',')
  const indent = step.indent === 4 ? 4 : step.indent === 0 && to !== 'YAML' ? 0 : 2
  return { from, to, detected, separator, indent, forceText: !!step.forceText }
}
function jsonObject(input: string) {
  const data = JSON.parse(input)
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw Error('请输入 JSON 对象')
  return data
}

// 运行和导出共用同一个方向的实现。自动识别时才需要整张表。
const formatConverters: Record<string, (input: string, options: FormatConfig) => Promise<string>> =
  {
    async 'Markdown-HTML'(input) {
      const { marked } = await import('marked')
      const { default: DOMPurify } = await import('dompurify')
      return DOMPurify.sanitize(await marked.parse(input), {
        USE_PROFILES: { html: true },
        ADD_ATTR: ['target'],
      })
    },
    async 'HTML-Markdown'(input) {
      const Turndown = (await import('turndown')).default
      return new Turndown({ headingStyle: 'atx', codeBlockStyle: 'fenced' }).turndown(input)
    },
    'JSON-CSV'(input, options) {
      return jsonToCsv(input, options.separator)
    },
    async 'CSV-JSON'(input, options) {
      const separator = options.separator || detectSeparator(input.trimStart()) || ','
      const rows = await csvToJson(input, separator, options.forceText)
      return JSON.stringify(rows, null, options.indent)
    },
    async 'JSON-YAML'(input, options) {
      const yaml = await import('js-yaml')
      return yaml.dump(JSON.parse(input), { indent: options.indent || 2 })
    },
    async 'YAML-JSON'(input, options) {
      const yaml = await import('js-yaml')
      return JSON.stringify(yaml.load(input), null, options.indent) ?? ''
    },
    async 'JSON-XML'(input, options) {
      const { XMLBuilder } = await import('fast-xml-parser')
      return new XMLBuilder({
        ignoreAttributes: false,
        attributeNamePrefix: '@_',
        format: !!options.indent,
        indentBy: ' '.repeat(options.indent),
      }).build(JSON.parse(input))
    },
    async 'XML-JSON'(input, options) {
      const { XMLParser, XMLValidator } = await import('fast-xml-parser')
      const check = XMLValidator.validate(input)
      if (check !== true) throw Error(check.err.msg)
      const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@_' })
      return JSON.stringify(parser.parse(input), null, options.indent)
    },
    async 'JSON-INI'(input) {
      const ini = await import('ini')
      return ini.stringify(jsonObject(input))
    },
    async 'INI-JSON'(input, options) {
      const ini = await import('ini')
      return JSON.stringify(ini.parse(input), null, options.indent)
    },
    async 'JSON-TOML'(input) {
      const toml = await import('smol-toml')
      return toml.stringify(jsonObject(input))
    },
    async 'TOML-JSON'(input, options) {
      const toml = await import('smol-toml')
      return JSON.stringify(toml.parse(input), null, options.indent)
    },
  }

export async function convertFormat(text: string, from: Format, to: Format, config: FormatConfig) {
  const convert = formatConverters[from + '-' + to]
  if (!convert) throw Error('不支持此转换')
  if (!text.trim()) return ''
  return convert(text, config)
}
