import { diffChars, diffLines, diffWordsWithSpace } from 'diff'

export interface Comparison {
  before: string
  after: string
  mode: 'line' | 'word' | 'char'
  ignoreCase: boolean
  trim: boolean
}

export interface Difference {
  type: 'added' | 'removed' | 'unchanged'
  text: string
  before?: number
  after?: number
  block?: number
  noNewline?: boolean
}

export function compareText({ before, after, mode, ignoreCase, trim }: Comparison) {
  const normalize = (text: string) => text.replace(/\r\n?/g, '\n')
  const left = normalize(before)
  const right = normalize(after)
  const options = { timeout: 1200, ignoreCase }
  const changes =
    mode === 'line'
      ? diffLines(left, right, { ...options, ignoreWhitespace: trim })
      : mode === 'word'
        ? diffWordsWithSpace(left, right, options)
        : diffChars(left, right, options)
  if (!changes) throw Error('对比超时，请缩短文本或按行对比')
  const items: Difference[] = []
  let original = 1
  let modified = 1
  let added = 0
  let removed = 0
  let blocks = 0
  let inBlock = false
  for (const part of changes) {
    const type = part.added ? 'added' : part.removed ? 'removed' : 'unchanged'
    if (part.added) added += part.count
    if (part.removed) removed += part.count
    if (type !== 'unchanged' && !inBlock) blocks++
    inBlock = type !== 'unchanged'
    const block = inBlock ? blocks : undefined
    if (mode !== 'line') {
      items.push({ type, text: part.value, block })
      continue
    }
    const lines = part.value.split('\n')
    const terminated = part.value.endsWith('\n')
    if (terminated) lines.pop()
    for (const [index, text] of lines.entries()) {
      items.push({
        type,
        text,
        block,
        before: part.added ? undefined : original++,
        after: part.removed ? undefined : modified++,
        noNewline: !terminated && index === lines.length - 1 && inBlock,
      })
    }
  }
  return { items, added, removed, blocks }
}

export const signs = { added: '+', removed: '-', unchanged: ' ' }

export function copyDifferences(items: Difference[], lineMode: boolean) {
  if (lineMode)
    return items
      .map(
        (item) =>
          signs[item.type] + item.text + (item.noNewline ? '\n\\ No newline at end of file' : ''),
      )
      .join('\n')
  return items
    .map(({ type, text }) => {
      if (type === 'added') return '{+' + text + '+}'
      if (type === 'removed') return '[-' + text + '-]'
      return text
    })
    .join('')
}
