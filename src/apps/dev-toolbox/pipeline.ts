import { base64ToUtf8, utf8ToBase64 } from '@/utils/devtoolbox'
import { opById, newStep, type PipelineOperation, type PipelineStep } from './operations'
export type { PipelineOperation, PipelineStep } from './operations'
export { PIPELINE_OPERATIONS } from './operations'

function splitWords(raw: string): string[] {
  return (
    raw
      // 驼峰/帕斯卡边界：aB -> a B，AB Cdef -> AB Cdef
      .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
      .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
      // 分隔符统一成空格
      .replace(/[\s_\-.]+/g, ' ')
      .split(' ')
      .map((w) => w.trim())
      .filter(Boolean)
  )
}

function cap(w: string): string {
  return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()
}

const COLS = 16

function toHexDump(text: string): string {
  const bytes = new TextEncoder().encode(text)
  const lines: string[] = []
  for (let i = 0; i < bytes.length; i += COLS) {
    const slice = bytes.subarray(i, i + COLS)
    const offset = i.toString(16).padStart(8, '0')
    const hex: string[] = []
    for (let j = 0; j < COLS; j++) {
      hex.push(j < slice.length ? slice[j].toString(16).padStart(2, '0') : '  ')
    }
    const left = hex.slice(0, 8).join(' ')
    const right = hex.slice(8).join(' ')
    let ascii = ''
    for (let j = 0; j < slice.length; j++) {
      const b = slice[j]
      ascii += b >= 0x20 && b < 0x7f ? String.fromCharCode(b) : '.'
    }
    lines.push(`${offset}  ${left}  ${right}  |${ascii}|`)
  }
  return lines.join('\n')
}

function fromHexDump(text: string): string {
  // 1) 去掉 hexdump 的 |ascii| 栏
  let cleaned = text.replace(/  \|.*\|$/gm, '')
  // 2) 去掉每行开头的 8 位偏移（hexdump -C 风格）
  cleaned = cleaned.replace(/^[0-9a-fA-F]{8}\s{2,}/gm, '')
  // 3) 抽取所有 2 位十六进制字节（兼容空格/换行/0x 前缀/纯十六进制串）
  const tokens = cleaned.match(/0x[0-9a-fA-F]{1,2}|[0-9a-fA-F]{2}/g)
  if (!tokens) return ''
  const bytes = Uint8Array.from(tokens, (t) => parseInt(t.replace(/^0x/, ''), 16))
  return new TextDecoder().decode(bytes)
}

function escapeHtml(s: string): string {
  return s.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string,
  )
}

function unescapeHtml(s: string): string {
  return s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h: string) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d: string) => String.fromCodePoint(Number(d)))
    .replace(/&amp;/g, '&') // 必须最后处理，避免把已还原的 & 再次误伤
}

function displayGlyph(ch: string, cp: number): string {
  if (cp === 0x20) return '␠ (空格)'
  if (cp === 0x09) return '␉ (Tab)'
  if (cp === 0x0a) return '␊ (LF)'
  if (cp === 0x0d) return '␍ (CR)'
  if (cp < 0x20 || cp === 0x7f) return `␛ U+${cp.toString(16).toUpperCase().padStart(2, '0')}`
  return ch
}

function bytesToBase64(bytes: Uint8Array) {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}

function base64ToBytes(value: string) {
  const binary = atob(value.trim())
  return Uint8Array.from(binary, (char) => char.charCodeAt(0))
}

function bufferToHex(buffer: ArrayBuffer) {
  return Array.from(new Uint8Array(buffer), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

function convertName(input: string, operation: PipelineOperation) {
  return input
    .split(/\r?\n/)
    .map((line) => {
      const words = splitWords(line).map((w) => w.toLowerCase())
      switch (operation) {
        case 'camel':
          return words.map((w, i) => (i ? cap(w) : w)).join('')
        case 'pascal':
          return words.map(cap).join('')
        case 'snake':
          return words.join('_')
        case 'constant':
          return words.join('_').toUpperCase()
        case 'kebab':
          return words.join('-')
      }
    })
    .join('\n')
}
type RuleRunner = (value: string, ruleId: string) => Promise<string>
export async function runPipelineStep(
  input: string,
  operation: PipelineOperation,
  options: Partial<PipelineStep> = {},
  runRule?: RuleRunner,
): Promise<string> {
  const lines = () => input.split(/\r\n?|\n/)
  const pattern = options.pattern || ''
  const replacement = options.replacement || ''
  switch (operation) {
    case 'base64-encode':
      return utf8ToBase64(input, options.urlSafe)
    case 'base64-decode':
      return base64ToUtf8(input, options.urlSafe)
    case 'url-encode':
      return options.fullUrl ? encodeURI(input) : encodeURIComponent(input)
    case 'url-decode':
      return options.fullUrl ? decodeURI(input) : decodeURIComponent(input)
    case 'html-encode':
      return escapeHtml(input)
    case 'html-decode':
      return unescapeHtml(input)
    case 'hex-dump':
      return toHexDump(input)
    case 'hex-restore':
      return fromHexDump(input)
    case 'unicode': {
      const encoder = new TextEncoder()
      return Array.from(input, (ch) => {
        const cp = ch.codePointAt(0)!
        return [
          displayGlyph(ch, cp),
          'U+' + cp.toString(16).toUpperCase().padStart(4, '0'),
          Array.from(encoder.encode(ch), (b) => b.toString(16).toUpperCase().padStart(2, '0')).join(
            ' ',
          ),
        ].join('\t')
      }).join('\n')
    }
    case 'unicode-decode':
      return input
        .trim()
        .split(/\s+/)
        .map((raw) => {
          const hex = raw.replace(/^(?:U\+|0x)/i, '')
          if (!/^[\da-f]{1,6}$/i.test(hex)) throw Error('码点格式无效')
          return String.fromCodePoint(parseInt(hex, 16))
        })
        .join('')
    case 'gzip-compress': {
      const { gzipSync, strToU8 } = await import('fflate')
      return bytesToBase64(gzipSync(strToU8(input)))
    }
    case 'gzip-decompress': {
      const { gunzipSync, strFromU8 } = await import('fflate')
      return strFromU8(gunzipSync(base64ToBytes(input)))
    }
    case 'json-format':
      return JSON.stringify(JSON.parse(input), null, 2)
    case 'json-minify':
      return JSON.stringify(JSON.parse(input))
    case 'sha256': {
      if (!crypto?.subtle) throw new Error('SHA-256 需要 HTTPS 或 localhost')
      return bufferToHex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input)))
    }

    case 'uppercase':
      return input.toUpperCase()
    case 'lowercase':
      return input.toLowerCase()
    case 'titlecase':
      return input.toLowerCase().replace(/(^|\s)(\p{L})/gu, (_, pre, ch) => pre + ch.toUpperCase())
    case 'sentence':
      return input
        .toLowerCase()
        .replace(/(^|[.!?。！？\n]\s*)(\p{L})/gu, (_, pre, ch) => pre + ch.toUpperCase())
    case 'half-width':
      return input.replace(/[！-～　]/g, (c) =>
        c === '　' ? ' ' : String.fromCharCode(c.charCodeAt(0) - 0xfee0),
      )
    case 'full-width':
      return input.replace(/[ -~]/g, (c) =>
        c === ' ' ? '　' : String.fromCharCode(c.charCodeAt(0) + 0xfee0),
      )
    case 'camel':
    case 'pascal':
    case 'snake':
    case 'constant':
    case 'kebab':
      return convertName(input, operation)
    case 'trim-lines':
      return lines()
        .map((line) => line.trim())
        .join('\n')
    case 'unique-lines':
      return [...new Set(lines())].join('\n')
    case 'sort-lines':
      return lines()
        .sort((a, b) => a.localeCompare(b))
        .join('\n')
    case 'sort-desc':
      return lines()
        .sort((a, b) => b.localeCompare(a))
        .join('\n')
    case 'remove-empty':
      return lines()
        .filter((l) => l.trim())
        .join('\n')
    case 'reverse-lines':
      return lines().reverse().join('\n')
    case 'strip-space':
      return input.replace(/\s+/g, '')
    case 'newline-lf':
      return lines().join('\n')
    case 'newline-crlf':
      return lines().join('\r\n')
    case 'include-lines':
    case 'exclude-lines':
      if (!pattern) throw Error('请输入过滤内容')
      return lines()
        .filter((l) => l.includes(pattern) === (operation === 'include-lines'))
        .join('\n')
    case 'replace':
      if (!pattern) throw Error('请输入查找内容')
      return input.split(pattern).join(replacement)
    case 'matches':
    case 'regex-replace': {
      if (!pattern) throw Error('请输入正则表达式')
      const flags = options.flags ?? 'g'
      const re = new RegExp(pattern, flags)
      if (operation === 'regex-replace') return input.replace(re, replacement)
      return (input.match(re) || []).slice(0, re.global ? undefined : 1).join('\n')
    }
    case 'emails':
      return (input.match(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi) || []).join('\n')
    case 'urls':
      return (input.match(/https?:\/\/[^\s<>"'，。]+/gi) || []).join('\n')
    case 'digits':
      return (input.match(/\d+(?:\.\d+)?/g) || []).join('\n')
    case 'ips':
      return (input.match(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g) || [])
        .filter((ip) => ip.split('.').every((v) => Number(v) < 256))
        .join('\n')
    case 'custom-js':
      if (!runRule || !options.ruleId) throw Error('请选择 JS 规则')
      return runRule(input, options.ruleId)
  }
}

export async function runPipeline(input: string, steps: PipelineStep[], runRule?: RuleRunner) {
  let output = input
  const stages: Array<{ step: PipelineStep; output: string }> = []
  for (const step of steps) {
    if (step.disabled) continue
    output = await runPipelineStep(output, step.operation, step, runRule)
    stages.push({ step, output })
  }
  return { output, stages }
}

// 分享链接只携带无参数的内置操作，用户代码、查找内容和规则引用均留在本地。
export function shareable(steps: PipelineStep[]) {
  return (
    steps.length > 0 &&
    steps.length <= 20 &&
    steps.every(
      (s) =>
        s.operation !== 'custom-js' &&
        !s.disabled &&
        !s.urlSafe &&
        !s.fullUrl &&
        s.pattern === undefined &&
        s.replacement === undefined &&
        s.flags === undefined,
    )
  )
}
export function encodePipeline(steps: PipelineStep[]) {
  if (!shareable(steps)) throw Error('仅支持分享无参数的内置步骤')
  return utf8ToBase64(JSON.stringify(steps.map((s) => s.operation)), true)
}
export function decodePipeline(value: string): PipelineStep[] {
  const ops: unknown = JSON.parse(base64ToUtf8(value, true))
  if (!Array.isArray(ops) || !ops.length || ops.length > 20) throw Error('流水线配置无效')
  return ops.map((key) => {
    const op = opById.get(key)
    if (!op || op.value === 'custom-js') throw Error('流水线包含未知步骤')
    return newStep(op.value)
  })
}
