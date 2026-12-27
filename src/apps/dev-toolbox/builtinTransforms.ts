import type { BuiltinOperation, PipelineStep } from './operations'
import type { operationTools } from './operationTools'

type Transform = (
  input: string,
  options: Partial<PipelineStep>,
  tools: typeof operationTools,
) => string | Promise<string>

// 方法体同时是用户可查看和另存的 JS 源码。依赖从 tools 注入，保持编译后与副本行为一致。
export const builtinTransforms: Record<BuiltinOperation, Transform> = {
  'base64-encode'(input, options) {
    const bytes = new TextEncoder().encode(input)
    let raw = ''
    for (let i = 0; i < bytes.length; i += 32768) {
      raw += String.fromCharCode(...bytes.subarray(i, i + 32768))
    }
    const encoded = btoa(raw)
    return options.urlSafe
      ? encoded.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
      : encoded
  },
  'base64-decode'(input, options) {
    const raw = input.trim()
    const encoded = options.urlSafe ? raw.replace(/-/g, '+').replace(/_/g, '/') : raw
    const bytes = Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0))
    return new TextDecoder().decode(bytes)
  },
  'url-encode'(input, options) {
    return options.fullUrl ? encodeURI(input) : encodeURIComponent(input)
  },
  'url-decode'(input, options) {
    return options.fullUrl ? decodeURI(input) : decodeURIComponent(input)
  },
  'html-encode'(input) {
    return input
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;')
  },
  'html-decode'(input) {
    return input
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'")
      .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
      .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
      .replace(/&amp;/g, '&')
  },
  'hex-dump'(input) {
    const bytes = new TextEncoder().encode(input)
    const lines = []
    for (let i = 0; i < bytes.length; i += 16) {
      const row = bytes.subarray(i, i + 16)
      const offset = i.toString(16).padStart(8, '0')
      const hex = Array.from({ length: 16 }, (_, j) =>
        j < row.length ? row[j].toString(16).padStart(2, '0') : '  ',
      )
      const left = hex.slice(0, 8).join(' ')
      const right = hex.slice(8).join(' ')
      const ascii = Array.from(row, (b) =>
        b >= 32 && b < 127 ? String.fromCharCode(b) : '.',
      ).join('')
      lines.push(`${offset}  ${left}  ${right}  |${ascii}|`)
    }
    return lines.join('\n')
  },
  'hex-restore'(input) {
    const cleaned = input.replace(/  \|.*\|$/gm, '').replace(/^[0-9a-fA-F]{8}\s{2,}/gm, '')
    const tokens = cleaned.match(/0x[0-9a-fA-F]{1,2}|[0-9a-fA-F]{2}/g) ?? []
    const bytes = Uint8Array.from(tokens, (t) => parseInt(t.replace(/^0x/, ''), 16))
    return new TextDecoder().decode(bytes)
  },
  unicode(input) {
    const encoder = new TextEncoder()
    return Array.from(input, (ch) => {
      const cp = ch.codePointAt(0) ?? 0
      const hex = cp.toString(16).toUpperCase()
      let glyph = ch
      if (ch === ' ') glyph = '␠ (空格)'
      else if (ch === '\t') glyph = '␉ (Tab)'
      else if (ch === '\n') glyph = '␊ (LF)'
      else if (ch === '\r') glyph = '␍ (CR)'
      else if (cp < 32 || cp === 127) glyph = '␛ U+' + hex.padStart(2, '0')
      const bytes = Array.from(encoder.encode(ch), (b) =>
        b.toString(16).toUpperCase().padStart(2, '0'),
      )
      return [glyph, 'U+' + hex.padStart(4, '0'), bytes.join(' ')].join('\t')
    }).join('\n')
  },
  'unicode-decode'(input) {
    return input
      .trim()
      .split(/\s+/)
      .map((raw) => {
        const hex = raw.replace(/^(?:U\+|0x)/i, '')
        if (!/^[\da-f]{1,6}$/i.test(hex)) throw Error('码点格式无效')
        return String.fromCodePoint(parseInt(hex, 16))
      })
      .join('')
  },
  async 'gzip-compress'(input, _options, tools) {
    const { gzipSync, strToU8 } = await tools.gzip()
    let binary = ''
    for (const byte of gzipSync(strToU8(input))) binary += String.fromCharCode(byte)
    return btoa(binary)
  },
  async 'gzip-decompress'(input, _options, tools) {
    const { gunzipSync, strFromU8 } = await tools.gzip()
    const bytes = Uint8Array.from(atob(input.trim()), (char) => char.charCodeAt(0))
    return strFromU8(gunzipSync(bytes))
  },
  uppercase(input) {
    return input.toUpperCase()
  },
  lowercase(input) {
    return input.toLowerCase()
  },
  titlecase(input) {
    return input.toLowerCase().replace(/(^|\s)(\p{L})/gu, (_, pre, ch) => pre + ch.toUpperCase())
  },
  sentence(input) {
    return input
      .toLowerCase()
      .replace(/(^|[.!?。！？\n]\s*)(\p{L})/gu, (_, pre, ch) => pre + ch.toUpperCase())
  },
  'half-width'(input) {
    return input.replace(/[！-～　]/g, (c) =>
      c === '　' ? ' ' : String.fromCharCode(c.charCodeAt(0) - 0xfee0),
    )
  },
  'full-width'(input) {
    return input.replace(/[ -~]/g, (c) =>
      c === ' ' ? '　' : String.fromCharCode(c.charCodeAt(0) + 0xfee0),
    )
  },
  camel(input, _options, tools) {
    return input
      .split(/\r?\n/)
      .map((line) =>
        tools
          .words(line)
          .map((word, index) => (index ? tools.capitalize(word) : word))
          .join(''),
      )
      .join('\n')
  },
  pascal(input, _options, tools) {
    return input
      .split(/\r?\n/)
      .map((line) => tools.words(line).map(tools.capitalize).join(''))
      .join('\n')
  },
  snake(input, _options, tools) {
    return input
      .split(/\r?\n/)
      .map((line) => tools.words(line).join('_'))
      .join('\n')
  },
  constant(input, _options, tools) {
    return input
      .split(/\r?\n/)
      .map((line) => tools.words(line).join('_').toUpperCase())
      .join('\n')
  },
  kebab(input, _options, tools) {
    return input
      .split(/\r?\n/)
      .map((line) => tools.words(line).join('-'))
      .join('\n')
  },
  'trim-lines'(input) {
    return input
      .split(/\r\n?|\n/)
      .map((line) => line.trim())
      .join('\n')
  },
  'unique-lines'(input) {
    return [...new Set(input.split(/\r\n?|\n/))].join('\n')
  },
  'sort-lines'(input) {
    return input
      .split(/\r\n?|\n/)
      .sort((a, b) => a.localeCompare(b))
      .join('\n')
  },
  'sort-desc'(input) {
    return input
      .split(/\r\n?|\n/)
      .sort((a, b) => b.localeCompare(a))
      .join('\n')
  },
  'remove-empty'(input) {
    return input
      .split(/\r\n?|\n/)
      .filter((line) => line.trim())
      .join('\n')
  },
  'reverse-lines'(input) {
    return input
      .split(/\r\n?|\n/)
      .reverse()
      .join('\n')
  },
  'strip-space'(input) {
    return input.replace(/\s+/g, '')
  },
  'newline-lf'(input) {
    return input.split(/\r\n?|\n/).join('\n')
  },
  'newline-crlf'(input) {
    return input.split(/\r\n?|\n/).join('\r\n')
  },
  'include-lines'(input, options) {
    const pattern = options.pattern
    if (!pattern) throw Error('请输入过滤内容')
    return input
      .split(/\r\n?|\n/)
      .filter((line) => line.includes(pattern))
      .join('\n')
  },
  'exclude-lines'(input, options) {
    const pattern = options.pattern
    if (!pattern) throw Error('请输入过滤内容')
    return input
      .split(/\r\n?|\n/)
      .filter((line) => !line.includes(pattern))
      .join('\n')
  },
  replace(input, options) {
    if (!options.pattern) throw Error('请输入查找内容')
    return input.split(options.pattern).join(options.replacement ?? '')
  },
  'regex-replace'(input, options) {
    if (!options.pattern) throw Error('请输入正则表达式')
    const regex = new RegExp(options.pattern, options.flags ?? 'g')
    return input.replace(regex, options.replacement ?? '')
  },
  matches(input, options) {
    if (!options.pattern) throw Error('请输入正则表达式')
    const regex = new RegExp(options.pattern, options.flags ?? 'g')
    return (input.match(regex) || []).slice(0, regex.global ? undefined : 1).join('\n')
  },
  emails(input) {
    return (input.match(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi) || []).join('\n')
  },
  urls(input) {
    return (input.match(/https?:\/\/[^\s<>"'，。]+/gi) || []).join('\n')
  },
  digits(input) {
    return (input.match(/\d+(?:\.\d+)?/g) || []).join('\n')
  },
  ips(input) {
    return (input.match(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g) || [])
      .filter((ip) => ip.split('.').every((v) => Number(v) < 256))
      .join('\n')
  },
  'json-format'(input) {
    return JSON.stringify(JSON.parse(input), null, 2)
  },
  'json-minify'(input) {
    return JSON.stringify(JSON.parse(input))
  },
  'json-escape'(input) {
    return JSON.stringify(input)
  },
  'json-unescape'(input) {
    const value = JSON.parse(input)
    if (typeof value !== 'string') throw Error('请输入 JSON 字符串')
    return value
  },
  'json-path'(input, options, tools) {
    const value = tools.jsonValue(input, options.pattern ?? '$')
    return typeof value === 'string' ? value : JSON.stringify(value, null, 2)
  },
  format(input, options, tools) {
    const config = tools.resolveFormat(input, options)
    return tools.convertFormat(input, config.from, config.to, config)
  },
  'query-json'(input, options, tools) {
    return JSON.stringify(tools.parameters(input, options.inferTypes), null, 2)
  },
  'json-query'(input) {
    const data = JSON.parse(input)
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw Error('请输入 JSON 对象')
    const parts = []
    for (const [name, field] of Object.entries(data)) {
      for (const value of Array.isArray(field) ? field : [field]) {
        const text =
          value == null ? '' : typeof value === 'object' ? JSON.stringify(value) : String(value)
        parts.push(encodeURIComponent(name) + '=' + encodeURIComponent(text))
      }
    }
    return parts.join('&')
  },
  'form-data'(input, options, tools) {
    const form = input.trim()
    const data = /^--|^Content-Type:\s*multipart\/form-data/i.test(form)
      ? tools.multipart(form)
      : tools.parameters(
          form
            .split(/\r?\n/)
            .map((line) => line.trim())
            .filter(Boolean)
            .join('&'),
          options.inferTypes,
        )
    return JSON.stringify(data, null, 2)
  },
  query(input, options, tools) {
    const raw = input.trim()
    const url = /^[a-z][\w+.-]*:\/\//i.test(raw) ? new URL(raw) : undefined
    const query = new URLSearchParams(url ? url.search : raw).toString()
    return JSON.stringify(
      {
        href: url?.href,
        origin: url?.origin,
        hostname: url?.hostname,
        pathname: url?.pathname,
        hash: url?.hash,
        query,
        params: tools.parameters(query, options.inferTypes),
      },
      null,
      2,
    )
  },
  async punycode(input, options, tools) {
    const idn = await tools.punycode()
    return options.labelOnly ? idn.encode(input.trim()) : idn.toASCII(input.trim())
  },
  async 'punycode-decode'(input, options, tools) {
    const idn = await tools.punycode()
    return options.labelOnly ? idn.decode(input.trim()) : idn.toUnicode(input.trim())
  },
  async curl(input, _options, tools) {
    const { curlToFetch } = await tools.requests()
    return curlToFetch(input)
  },
  async 'fetch-curl'(input, _options, tools) {
    const { fetchToCurl } = await tools.requests()
    return fetchToCurl(input)
  },
  jwt(input, options, tools) {
    const parts = input.trim().split('.')
    if (parts.length !== 3 || !parts[0] || !parts[1]) throw Error('JWT 格式无效')
    const header = JSON.parse(tools.base64ToUtf8(parts[0], true))
    const payload = JSON.parse(tools.base64ToUtf8(parts[1], true))
    if (options.jwtPart === 'signature') return parts[2]
    if (options.jwtPart === 'header') return JSON.stringify(header, null, 2)
    if (options.jwtPart === 'payload') return JSON.stringify(payload, null, 2)
    const now = Date.now() / 1000
    const claims = Object.fromEntries(
      ['iat', 'exp', 'nbf']
        .filter((key) => typeof payload?.[key] === 'number')
        .map((key) => [key, new Date(payload[key] * 1000).toLocaleString()]),
    )
    return JSON.stringify(
      {
        header,
        payload,
        signature: parts[2],
        claims,
        expired: typeof payload?.exp === 'number' ? now >= payload.exp : undefined,
        activeFrom: typeof payload?.nbf === 'number' ? now >= payload.nbf : undefined,
      },
      null,
      2,
    )
  },
  async ua(input, _options, tools) {
    const { UAParser } = await tools.userAgent()
    const { browser, engine, os, device, cpu } = new UAParser(input.trim()).getResult()
    return JSON.stringify({ browser, engine, os, device, cpu }, null, 2)
  },
  radix(input, options, tools) {
    const value = tools.parseRadix(
      input.trim().replace(/_/g, '').replace(/^\+/, ''),
      options.fromBase ?? 10,
    )
    return tools.formatRadix(value, options.toBase ?? 16).toUpperCase()
  },
  'timestamp-date'(input, options, tools) {
    const text = input.trim()
    if (!/^-?\d+$/.test(text)) throw Error('请输入数字时间戳')
    const seconds =
      options.unit === 's' || (options.unit !== 'ms' && text.replace(/^-/, '').length <= 10)
    return tools.dateText(new Date(Number(text) * (seconds ? 1000 : 1)), options.dateFormat)
  },
  'date-timestamp'(input, options) {
    const ms = Date.parse(input.trim())
    if (!Number.isFinite(ms)) throw Error('无效的日期时间')
    return String(options.unit === 'ms' ? ms : Math.floor(ms / 1000))
  },
  async cron(input, options, tools) {
    const { CronExpressionParser } = await tools.cron()
    const cron = CronExpressionParser.parse(input.trim())
    const count = Math.min(100, Math.max(1, options.count ?? 5))
    return Array.from({ length: count }, () =>
      tools.dateText(cron.next().toDate(), options.dateFormat ?? 'local'),
    ).join('\n')
  },
  'color-convert'(input, options, tools) {
    const { r, g, b } = tools.parseColor(input)
    if (options.colorFormat === 'RGB') return `rgb(${r}, ${g}, ${b})`
    if (options.colorFormat === 'HSL') {
      const { h, s, l } = tools.rgbToHsl(r, g, b)
      return `hsl(${h}, ${s}%, ${l}%)`
    }
    return tools.rgbToHex(r, g, b)
  },
  md5(input, _options, tools) {
    return tools.md5(input)
  },
  sha1(input, _options, tools) {
    return tools.digest(input, 'SHA-1')
  },
  sha256(input, _options, tools) {
    return tools.digest(input, 'SHA-256')
  },
  sha512(input, _options, tools) {
    return tools.digest(input, 'SHA-512')
  },
}
