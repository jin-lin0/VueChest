import { matchList, extractGroup, replaceMatches } from './regex'
import { jsonCodec } from './json'
import type { BuiltinOperation, PipelineStep } from './operations'
import { convertFormat, resolveFormat } from './formats'
import { dateText, parseTimestamp } from './time'
import { parameters, digest, parseColor, multipart } from './transformHelpers'
import { curlToFetch, fetchToCurl } from './requests'

type Transform = (input: string, options: Partial<PipelineStep>) => string | Promise<string>

// 方法体同时是用户可查看和另存的 JS 源码。第三方依赖按需加载。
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
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
  },
  'url-encode'(input, options) {
    return options.fullUrl ? encodeURI(input) : encodeURIComponent(input)
  },
  'url-decode'(input, options) {
    return options.fullUrl ? decodeURI(input) : decodeURIComponent(input)
  },
  async 'html-encode'(input) {
    const { escapeUTF8 } = await import('entities')
    return escapeUTF8(input)
  },
  async 'html-decode'(input) {
    const { decodeHTML } = await import('entities')
    return decodeHTML(input)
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
    // 只在整行符合转储格式时丢弃地址和 ASCII 栏，保留普通的连续字节。
    const cleaned = input.replace(/^[\da-f]{8} {2}([\da-f ]+) {2}\|.*\|\r?$/gim, '$1')
    if (!/^(?:0x[0-9a-f]{2}|[0-9a-f]{2}|[\s,])*$/i.test(cleaned)) throw Error('十六进制字节无效')
    const tokens = cleaned.match(/0x[0-9a-f]{2}|[0-9a-f]{2}/gi) ?? []
    const bytes = Uint8Array.from(tokens, (t) => parseInt(t.replace(/^0x/i, ''), 16))
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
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
    if (!input.trim()) return ''
    const rows = input.trimEnd().split(/\r?\n/)
    const codes = rows.every((row) => /\tU\+[\da-f]+\t/i.test(row))
      ? rows.map((row) => row.split('\t')[1])
      : input.trim().split(/\s+/)
    return codes
      .map((raw) => {
        const hex = raw.replace(/^(?:U\+|0x)/i, '')
        if (!/^[\da-f]{1,6}$/i.test(hex)) throw Error('码点格式无效')
        const point = parseInt(hex, 16)
        if (point > 0x10ffff || (point >= 0xd800 && point <= 0xdfff)) throw Error('码点超出范围')
        return String.fromCodePoint(point)
      })
      .join('')
  },
  async 'gzip-compress'(input) {
    const { gzipSync, strToU8 } = await import('fflate')
    let binary = ''
    for (const byte of gzipSync(strToU8(input), { mtime: 0 })) binary += String.fromCharCode(byte)
    return btoa(binary)
  },
  async 'gzip-decompress'(input) {
    const { gunzipSync, strFromU8 } = await import('fflate')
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
  async camel(input) {
    const { camelCase } = await import('change-case')
    return input
      .split(/\r\n?|\n/)
      .map((line) => camelCase(line))
      .join('\n')
  },
  async pascal(input) {
    const { pascalCase } = await import('change-case')
    return input
      .split(/\r\n?|\n/)
      .map((line) => pascalCase(line))
      .join('\n')
  },
  async snake(input) {
    const { snakeCase } = await import('change-case')
    return input
      .split(/\r\n?|\n/)
      .map((line) => snakeCase(line))
      .join('\n')
  },
  async constant(input) {
    const { constantCase } = await import('change-case')
    return input
      .split(/\r\n?|\n/)
      .map((line) => constantCase(line))
      .join('\n')
  },
  async kebab(input) {
    const { kebabCase } = await import('change-case')
    return input
      .split(/\r\n?|\n/)
      .map((line) => kebabCase(line))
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
    return replaceMatches(input, options)
  },
  matches(input, options) {
    return extractGroup(matchList(input, options), options.capture)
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
  async 'json-format'(input, options) {
    const { parse, stringify } = await jsonCodec()
    return stringify(parse(input), null, options.indent === 4 ? 4 : 2) ?? ''
  },
  async 'json-minify'(input) {
    const { parse, stringify } = await jsonCodec()
    return stringify(parse(input)) ?? ''
  },
  'json-escape'(input) {
    return JSON.stringify(input)
  },
  'json-unescape'(input) {
    const value = JSON.parse(input)
    if (typeof value !== 'string') throw Error('请输入 JSON 字符串')
    return value
  },
  async 'json-path'(input, options) {
    const { parse, stringify, isRawJSON } = await jsonCodec()
    let value = parse(input)
    const raw = (options.pattern ?? '$').trim()
    if (!raw) throw Error('请输入 JSON 路径')
    const route = raw.startsWith('$') ? raw.slice(1) : /^[.[]/.test(raw) ? raw : '.' + raw
    const segment = /\.([^.[\]]+)|\[(\d+|"(?:[^"\\]|\\.)*")\]/y
    let offset = 0
    while (offset < route.length) {
      const match = segment.exec(route)
      if (!match) throw Error('JSON 路径无效')
      const key = match[1] ?? (match[2].startsWith('"') ? JSON.parse(match[2]) : match[2])
      if (
        !value ||
        isRawJSON(value) ||
        typeof value !== 'object' ||
        !Object.prototype.hasOwnProperty.call(value, key)
      )
        throw Error('未找到字段 ' + key)
      value = Reflect.get(value, key)
      offset = segment.lastIndex
    }
    return typeof value === 'string' ? value : (stringify(value, null, 2) ?? '')
  },
  format(input, options) {
    const config = resolveFormat(input, options)
    return convertFormat(input, config.from, config.to, config)
  },
  'query-json'(input, options) {
    return JSON.stringify(parameters(input, options.inferTypes), null, 2)
  },
  async 'json-query'(input) {
    const { parse, stringify, isRawJSON } = await jsonCodec()
    const data = parse(input)
    if (!data || typeof data !== 'object' || Array.isArray(data) || isRawJSON(data))
      throw Error('请输入 JSON 对象')
    const parts = []
    for (const [name, field] of Object.entries(data)) {
      for (const value of Array.isArray(field) ? field : [field]) {
        const text =
          value == null ? '' : typeof value === 'object' ? stringify(value) : String(value)
        parts.push(encodeURIComponent(name) + '=' + encodeURIComponent(text))
      }
    }
    return parts.join('&')
  },
  'form-data'(input, options) {
    const form = input.trim()
    const data = /^--|^Content-Type:\s*multipart\/form-data/i.test(form)
      ? multipart(form)
      : parameters(
          form
            .split(/\r?\n/)
            .map((line) => line.trim())
            .filter(Boolean)
            .join('&'),
          options.inferTypes,
        )
    return JSON.stringify(data, null, 2)
  },
  query(input, options) {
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
        params: parameters(query, options.inferTypes),
      },
      null,
      2,
    )
  },
  async punycode(input, options) {
    const { default: idn } = await import('punycode/punycode.js')
    return options.labelOnly ? idn.encode(input.trim()) : idn.toASCII(input.trim())
  },
  async 'punycode-decode'(input, options) {
    const { default: idn } = await import('punycode/punycode.js')
    return options.labelOnly ? idn.decode(input.trim()) : idn.toUnicode(input.trim())
  },
  async curl(input) {
    return curlToFetch(input)
  },
  async 'fetch-curl'(input) {
    return fetchToCurl(input)
  },
  jwt(input, options) {
    const parts = input.trim().split('.')
    if (parts.length !== 3 || !parts[0] || !parts[1]) throw Error('JWT 格式无效')
    const [header, payload] = parts.slice(0, 2).map((part) => {
      const raw = atob(part.replace(/-/g, '+').replace(/_/g, '/'))
      const bytes = Uint8Array.from(raw, (ch) => ch.charCodeAt(0))
      return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
    })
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
  async ua(input) {
    const { UAParser } = await import('ua-parser-js')
    const { browser, engine, os, device, cpu } = new UAParser(input.trim()).getResult()
    return JSON.stringify({ browser, engine, os, device, cpu }, null, 2)
  },
  radix(input, options) {
    const from = options.fromBase ?? 10
    const to = options.toBase ?? 16
    if (![from, to].every((base) => Number.isInteger(base) && base >= 2 && base <= 36))
      throw Error('进制必须在 2–36 之间')
    const raw = input.trim().toLowerCase()
    let digits = raw.replace(/^[+-]/, '')
    if (
      (from === 16 && digits.startsWith('0x')) ||
      (from === 2 && digits.startsWith('0b')) ||
      (from === 8 && digits.startsWith('0o'))
    )
      digits = digits.slice(2)
    if (!/^[a-z0-9]+(?:_[a-z0-9]+)*$/.test(digits)) throw Error('数字格式无效')
    let value = 0n
    for (const digit of digits.replace(/_/g, '')) {
      const n = parseInt(digit, from)
      if (!Number.isInteger(n)) throw Error('无效的 ' + from + ' 进制数字')
      value = value * BigInt(from) + BigInt(n)
    }
    return (raw.startsWith('-') ? -value : value).toString(to).toUpperCase()
  },
  'timestamp-date'(input, options) {
    return dateText(parseTimestamp(input, options.unit), options.dateFormat)
  },
  'date-timestamp'(input, options) {
    const ms = Date.parse(input.trim())
    if (!Number.isFinite(ms)) throw Error('无效的日期时间')
    return String(options.unit === 'ms' ? ms : ms / 1000)
  },
  async cron(input, options) {
    const { CronExpressionParser } = await import('cron-parser')
    const cron = CronExpressionParser.parse(input.trim())
    const count = Math.min(100, Math.max(1, options.count ?? 5))
    return Array.from({ length: count }, () =>
      dateText(cron.next().toDate(), options.dateFormat ?? 'local'),
    ).join('\n')
  },
  async 'color-convert'(input, options) {
    const color = await parseColor(input)
    if (options.colorFormat === 'RGB') return color.toRgbString()
    if (options.colorFormat === 'HSL') return color.toHslString()
    return color.toHex()
  },
  async md5(input) {
    const { default: SparkMD5 } = await import('spark-md5')
    return SparkMD5.hash(input)
  },
  sha1(input) {
    return digest(input, 'SHA-1')
  },
  sha256(input) {
    return digest(input, 'SHA-256')
  },
  sha512(input) {
    return digest(input, 'SHA-512')
  },
}
