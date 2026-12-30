import { DateTime } from 'luxon'

export const localZone = Intl.DateTimeFormat().resolvedOptions().timeZone

export function wallTimeChoices(text: string, zone: string) {
  const requested = DateTime.fromISO(text, { zone: 'UTC' })
  const time = DateTime.fromISO(text, { zone })
  if (!requested.isValid || !time.isValid) throw Error('无效的日期时间')
  if (time.toUTC(0, { keepLocalTime: true }).toMillis() !== requested.toMillis())
    throw Error('该时区不存在此时间')
  return time.getPossibleOffsets().sort((a, b) => a.toMillis() - b.toMillis())
}

export function zonedTime(ms: number, zone: string) {
  const time = DateTime.fromMillis(ms, { zone, locale: 'zh-CN' })
  if (!time.isValid) throw Error('无效的日期时间')
  return {
    label: zone,
    offset: 'UTC' + time.toFormat('ZZ'),
    value: time.toFormat('yyyy-MM-dd ccc HH:mm:ss' + (time.millisecond ? '.SSS' : '')),
  }
}
