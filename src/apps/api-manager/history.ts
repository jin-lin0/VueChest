import { queryFields, withQueryFields } from './request-address'
import type { SavedRequest } from './types'

// 历史只存未解析的参数模板，认证、文件、非 JSON 正文留在当前编辑器中。
const sensitive =
  /authorization|cookie|password|passphrase|passwd|token|secret|credential|api.?key|signature|^key$|session|(^|_)pwd$|private.?key/i
export function historySnapshot(source: SavedRequest, address?: string) {
  let omitted = !!source.auth && source.auth.type !== 'none'
  const scrub = (key: string, value: string) => {
    if (!sensitive.test(key) && !/^\s*(bearer |basic |-----BEGIN .*PRIVATE KEY)/i.test(value))
      return value
    omitted = true
    return ''
  }
  let requestUrl: string | undefined
  if (address !== undefined) {
    const url = address.trim().split('#', 1)[0]
    const fields = queryFields(url).map((field) => {
      const value = scrub(field.name, field.value)
      return value === field.value ? field : { name: field.name, value }
    })
    requestUrl = withQueryFields(url, fields)
  }
  const paramValues = Object.fromEntries(
    Object.entries(source.paramValues).map(([k, v]) => [k, scrub(k, v)]),
  )
  const headers = source.headers.map((h) => ({ ...h, value: scrub(h.name, h.value) }))
  const formFields = source.formFields?.map((f) => {
    if (f.type === 'file') {
      omitted = true
      return { ...f, id: crypto.randomUUID(), filename: undefined, value: '' }
    }
    return { ...f, value: scrub(f.name, f.value) }
  })
  let body = ''
  if (source.body.trim()) {
    try {
      const data = JSON.parse(source.body)
      if (!data || typeof data !== 'object' || source.body.length > 131072) throw Error()
      let changed = false
      const safe = JSON.stringify(
        data,
        (key, v) => {
          if (sensitive.test(key) || (typeof v === 'string' && scrub(key, v) !== v)) {
            changed = true
            return ''
          }
          return v
        },
        2,
      )
      body = changed ? safe : source.body
      if (changed) omitted = true
    } catch {
      omitted = true
    }
  }
  return {
    requestUrl,
    snapshot: { ...source, auth: undefined, paramValues, headers, formFields, body },
    omitted,
  }
}
