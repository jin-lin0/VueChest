import { autoType } from './csv'

export const parameters: (input: string, infer?: boolean) => Record<string, unknown> = function (
  input,
  infer = false,
) {
  const raw = input.trim()
  const search = /^[a-z][\w+.-]*:\/\//i.test(raw) ? new URL(raw).search : raw
  const values = new Map()
  for (const [key, value] of new URLSearchParams(search)) {
    const items = values.get(key) ?? []
    items.push(infer ? autoType(value) : value)
    values.set(key, items)
  }
  return Object.fromEntries(
    Array.from(values, ([key, items]) => [key, items.length === 1 ? items[0] : items]),
  )
}

export const digest: (input: string, algorithm: string) => Promise<string> = async function (
  input,
  algorithm,
) {
  if (!globalThis.crypto?.subtle) throw Error(algorithm + ' 需要 HTTPS 或 localhost')
  const result = await crypto.subtle.digest(algorithm, new TextEncoder().encode(input))
  return Array.from(new Uint8Array(result), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

export const parseColor: (value: string) => Promise<import('colord').Colord> = async function (
  value,
) {
  const { colord, extend } = await import('colord')
  const { default: names } = await import('colord/plugins/names')
  extend([names])
  const raw = value.trim().replace(/^#\s+/, '#')
  const color = colord(/^[0-9a-f]{3,8}$/i.test(raw) ? '#' + raw : raw)
  if (!color.isValid()) throw Error('颜色格式无效')
  return color
}

export const multipart: (text: string) => { name: string; filename?: string; content: string }[] =
  function (text) {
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
