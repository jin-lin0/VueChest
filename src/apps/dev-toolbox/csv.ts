import { jsonCodec } from './json'
// 只看第一行中引号外的分隔符，避免带标点的表头误导自动识别。
export const detectSeparator: (text: string) => string | undefined = function (text) {
  const counts = new Map()
  let quoted = false
  for (const ch of text) {
    if (ch === '"') quoted = !quoted
    if (quoted) continue
    if (ch === '\r' || ch === '\n') break
    if (ch === ',' || ch === ';' || ch === '\t') counts.set(ch, (counts.get(ch) || 0) + 1)
  }
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0]
}

export const autoType: (s: string) => unknown = function (s) {
  const t = s.trim()
  if (t === '') return s
  if (t === 'true') return true
  if (t === 'false') return false
  if (t === 'null') return null
  if (/^-?\d+(\.\d+)?$/.test(t)) {
    // 带前导零的数字字符串（如邮编 007、工号 01.50）保留原样，避免静默数据丢失
    if (/^-?0\d/.test(t) || !Number.isSafeInteger(Math.trunc(Number(t)))) return s
    return Number(t)
  }
  return s
}

export const jsonToCsv: (input: string, separator: string) => Promise<string> = async function (
  input,
  separator,
) {
  const { default: Papa } = await import('papaparse')
  const { parse, isRawJSON, stringify } = await jsonCodec()
  const data = parse(input)
  if (!Array.isArray(data)) throw Error('JSON 顶层必须是对象数组')
  if (!data.length) return ''
  const headers = new Set()
  for (const row of data) {
    if (!row || typeof row !== 'object' || Array.isArray(row) || isRawJSON(row))
      throw Error('CSV 需要对象数组')
    for (const key of Object.keys(row)) headers.add(key)
  }
  if (!headers.size) throw Error('对象中未找到可展开的字段')
  const keys = Array.from(headers, String)
  const rows = data.map((row) =>
    keys.map((key) => {
      const value = Object.prototype.hasOwnProperty.call(row, key) ? row[key] : null
      if (value == null) return ''
      return typeof value === 'object' ? stringify(value) : String(value)
    }),
  )
  return Papa.unparse([keys, ...rows], { delimiter: separator, newline: '\n' })
}

export const csvToJson: (
  text: string,
  separator: string,
  forceText: boolean,
) => Promise<unknown[]> = async function (text, separator, forceText) {
  const { default: Papa } = await import('papaparse')
  const { data, errors } = Papa.parse(text, { delimiter: separator, skipEmptyLines: true })
  if (errors.length) {
    const err = errors[0]
    throw Error(err.type === 'Quotes' ? 'CSV 引号无效' : err.message)
  }
  if (!data.length) return []
  const [headers, ...rows] = data
  if (!Array.isArray(headers)) throw Error('CSV 表头无效')
  if (new Set(headers).size !== headers.length) throw Error('CSV 表头不能重复')
  return rows.map((row, i) => {
    if (!Array.isArray(row) || row.length > headers.length)
      throw Error('CSV 第 ' + (i + 2) + ' 行列数超过表头')
    return Object.fromEntries(
      headers.map((key, index) => {
        const value = row[index] ?? ''
        return [key, forceText ? value : autoType(value)]
      }),
    )
  })
}
