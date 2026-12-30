export type TimestampUnit = 'auto' | 's' | 'ms'

export const unitOptions = [
  { value: 'auto', label: '自动识别' },
  { value: 's', label: '秒 (s)' },
  { value: 'ms', label: '毫秒 (ms)' },
]

export const parseTimestamp: (input: string, unit?: string) => Date = function (input, unit) {
  const text = input.trim()
  if (!/^[+-]?\d+(?:\.\d{1,3})?$/.test(text)) throw Error('时间戳格式无效')
  const digits = text.replace(/^[+-]/, '').split('.')[0].length
  const seconds = unit === 's' || (unit !== 'ms' && digits <= 10)
  if (!seconds && text.includes('.')) throw Error('毫秒时间戳需为整数')
  const date = new Date(seconds ? Math.round(Number(text) * 1000) : Number(text))
  if (!Number.isFinite(date.getTime())) throw Error('时间戳超出范围')
  return date
}

export const dateText: (date: Date, format?: 'iso' | 'local' | 'utc') => string = function (
  date,
  format = 'iso',
) {
  if (!Number.isFinite(date.getTime())) throw Error('无效的日期时间')
  if (format === 'iso') return date.toISOString()
  const utc = format === 'utc'
  const year = utc ? date.getUTCFullYear() : date.getFullYear()
  const fields = utc
    ? [
        date.getUTCMonth() + 1,
        date.getUTCDate(),
        date.getUTCHours(),
        date.getUTCMinutes(),
        date.getUTCSeconds(),
      ]
    : [date.getMonth() + 1, date.getDate(), date.getHours(), date.getMinutes(), date.getSeconds()]
  const [month, day, h, m, s] = fields.map((n) => String(n).padStart(2, '0'))
  const y = (year < 0 ? '-' : '') + String(Math.abs(year)).padStart(4, '0')
  return `${y}-${month}-${day} ${h}:${m}:${s}`
}
