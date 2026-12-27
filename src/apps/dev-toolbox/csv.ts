// 只看第一行中引号外的分隔符，避免带标点的表头误导自动识别。
export function detectSeparator(text: string): string | undefined {
  const counts = new Map<string, number>()
  let quoted = false
  for (const ch of text) {
    if (ch === '"') quoted = !quoted
    if (quoted) continue
    if (ch === '\r' || ch === '\n') break
    if (ch === ',' || ch === ';' || ch === '\t') counts.set(ch, (counts.get(ch) || 0) + 1)
  }
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0]
}

function csvEscape(v: string, separator: string): string {
  if (v.includes(separator) || /["\n\r]/.test(v)) return '"' + v.replace(/"/g, '""') + '"'
  return v
}

export function autoType(s: string): unknown {
  const t = s.trim()
  if (t === '') return ''
  if (t === 'true') return true
  if (t === 'false') return false
  if (t === 'null') return null
  if (/^-?\d+(\.\d+)?$/.test(t)) {
    // 带前导零的数字字符串（如邮编 007、工号 01.50）保留原样，避免静默数据丢失
    if (/^-?0\d/.test(t) || (!t.includes('.') && !Number.isSafeInteger(Number(t)))) return s
    return Number(t)
  }
  return s
}

export function jsonToCsv(data: unknown, separator: string): string {
  const escapeCell = (s: string) => csvEscape(s, separator)
  if (!Array.isArray(data)) throw new Error('JSON 顶层必须是对象数组')
  if (data.length === 0) return ''
  const headers: string[] = []
  for (const row of data) {
    if (!row || typeof row !== 'object' || Array.isArray(row)) throw Error('CSV 需要对象数组')
    for (const k of Object.keys(row)) if (!headers.includes(k)) headers.push(k)
  }
  if (headers.length === 0) throw new Error('对象中未找到可展开的字段')
  const lines: string[] = [headers.map(escapeCell).join(separator)]
  for (const row of data) {
    const vals = headers.map((h) => {
      const v = Object.prototype.hasOwnProperty.call(row, h) ? row[h] : undefined
      if (v === null || v === undefined) return escapeCell('')
      if (typeof v === 'object') return escapeCell(JSON.stringify(v))
      return escapeCell(String(v))
    })
    lines.push(vals.join(separator))
  }
  return lines.join('\n')
}

function parseCsv(text: string, separator: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let inQuotes = false
  let i = 0
  const n = text.length
  while (i < n) {
    const c = text[i]
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"'
          i += 2
          continue
        }
        inQuotes = false
        i++
        continue
      }
      field += c
      i++
      continue
    } else {
      if (c === '"') {
        inQuotes = true
        i++
        continue
      }
      if (c === separator) {
        row.push(field)
        field = ''
        i++
        continue
      }
      if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++
        row.push(field)
        rows.push(row)
        row = []
        field = ''
        i++
        continue
      }
      field += c
      i++
    }
  }
  if (inQuotes) throw Error('CSV 引号未闭合')
  row.push(field)
  rows.push(row)
  return rows.filter((r) => !(r.length === 1 && r[0].trim() === ''))
}

export function csvToJson(text: string, separator: string, forceText: boolean) {
  const rows = parseCsv(text.replace(/^\uFEFF/, ''), separator)
  if (rows.length === 0) return []
  const headers = rows[0]
  if (new Set(headers).size !== headers.length) throw Error('CSV 表头不能重复')
  const out: Record<string, unknown>[] = []
  for (let i = 1; i < rows.length; i++) {
    if (rows[i].length > headers.length) throw Error('CSV 第 ' + (i + 1) + ' 行列数超过表头')
    const obj: Record<string, unknown> = Object.create(null)
    headers.forEach((h, idx) => {
      obj[h] = forceText ? (rows[i][idx] ?? '') : autoType(rows[i][idx] ?? '')
    })
    out.push(obj)
  }
  return out
}
