import type { ExtractResult } from './types'
export function timeLabel(seconds: number) {
  const total = Math.max(0, Math.floor(seconds))
  const pad = (n: number) => String(n).padStart(2, '0')
  return (
    (total >= 3600 ? pad(Math.floor(total / 3600)) + ':' : '') +
    pad(Math.floor(total / 60) % 60) +
    ':' +
    pad(total % 60)
  )
}
export function sourceUrl(id: string, page: number, seconds: number) {
  return (
    'https://www.bilibili.com/video/' +
    encodeURIComponent(id) +
    '?p=' +
    page +
    '&t=' +
    Math.floor(seconds)
  )
}
export function cues(result: ExtractResult) {
  return (result.all ? result.pages : [result]).flatMap((page) => {
    const p = page.page || 1
    const error = 'error' in page ? page.error : ''
    const lines = (error || page.timed || page.text || '').split('\n')
    return lines.map((line, index) => {
      const match = line.match(/^\[(\d+(?:\.\d+)?)s\]\s*/)
      const seconds = match ? Number(match[1]) : null
      return {
        page: p,
        part: page.part,
        error,
        index,
        seconds,
        text: line.slice(match?.[0].length || 0),
        url: seconds === null ? '' : sourceUrl(result.bvid, p, seconds),
      }
    })
  })
}
export function linkedSummary(content: string, result: ExtractResult, sourceId: string) {
  const page = result.all
    ? result.pages.find((p) => sourceId === result.bvid + ':' + p.cid)
    : result
  if (!page?.timed) return content
  const seconds = new Set(
    [...page.timed.matchAll(/^\[(\d+(?:\.\d+)?)s\]/gm)].map((m) => Math.floor(Number(m[1]))),
  )
  return content.replace(/\[(\d+(?:\.\d+)?)s\](?!\()/g, (token, s) => {
    const sec = Number(s)
    return seconds.has(Math.floor(sec))
      ? '[' + timeLabel(sec) + '](' + sourceUrl(result.bvid, page.page || 1, sec) + ')'
      : token
  })
}
