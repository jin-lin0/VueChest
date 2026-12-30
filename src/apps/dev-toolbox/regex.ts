export interface RegexOptions {
  pattern?: string
  flags?: string
  capture?: string
  replacement?: string
}

export interface MatchItem {
  index: number
  value: string
  groups: (string | undefined)[]
  named?: Record<string, string | undefined>
}

export const matchList: (input: string, options: RegexOptions) => MatchItem[] = function (
  input,
  options,
) {
  if (!options.pattern) throw Error('请输入正则表达式')
  const regex = new RegExp(options.pattern, options.flags ?? 'g')
  const first = regex.global ? null : regex.exec(input)
  const results = regex.global ? input.matchAll(regex) : first ? [first] : []
  const matches = []
  let fields = 0
  for (const m of results) {
    fields += m.length
    if (matches.length >= 10000 || fields > 100000)
      throw Error('匹配过多，请缩短文本或限定匹配范围')
    matches.push({ index: m.index, value: m[0], groups: m.slice(1), named: m.groups })
  }
  return matches
}

export const extractGroup: (matches: MatchItem[], capture?: string) => string = function (
  matches,
  capture = '',
) {
  return matches
    .map((m) => {
      if (!capture || capture === '0') return m.value
      if (/^[1-9]\d*$/.test(capture) && Number(capture) <= m.groups.length)
        return m.groups[Number(capture) - 1] ?? ''
      if (m.named && Object.prototype.hasOwnProperty.call(m.named, capture))
        return m.named[capture] ?? ''
      throw Error('未找到捕获组 ' + capture)
    })
    .join('\n')
}

export const replaceMatches: (input: string, options: RegexOptions) => string = function (
  input,
  options,
) {
  if (!options.pattern) throw Error('请输入正则表达式')
  return input.replace(new RegExp(options.pattern, options.flags ?? 'g'), options.replacement ?? '')
}

export function inspectRegex(input: string, options: RegexOptions) {
  const matches = matchList(input, options)
  const replaced = options.replacement === undefined ? undefined : replaceMatches(input, options)
  return { matches, replaced }
}
