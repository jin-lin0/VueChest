import { findLunarDate, getLunarDayName, getLunarMonthName, solarToLunar } from './lunar'
import type { SpecialDay } from './store'

type Schedule = Pick<
  SpecialDay,
  | 'calendarType'
  | 'repeatType'
  | 'solarYear'
  | 'solarMonth'
  | 'solarDay'
  | 'lunarMonth'
  | 'lunarDay'
>

export function midnight(date = new Date()) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate())
}

export function distance(date: Date, from: Date) {
  const ordinal = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000
  return ordinal(date) - ordinal(from)
}

// 列表、月历和编辑预览按同一规则找日期。一次性记录始终返回原日，保留已经过去的日子。
export function occurrence(day: Schedule, from: Date): Date | null {
  const { solarYear, solarMonth, solarDay, lunarMonth, lunarDay } = day
  if (day.repeatType === 'once') {
    return solarYear ? new Date(solarYear, solarMonth - 1, solarDay) : null
  }
  if (day.calendarType === 'lunar') {
    const lunar = solarToLunar(from.getFullYear(), from.getMonth() + 1, from.getDate())
    const passed =
      lunar.month > lunarMonth ||
      (lunar.month === lunarMonth && (lunar.isLeapMonth || lunar.day > lunarDay))
    const solar = findLunarDate(lunar.year + Number(passed), lunarMonth, lunarDay, 12)
    return solar ? new Date(solar.year, solar.month - 1, solar.day) : null
  }
  for (let year = from.getFullYear(); year <= from.getFullYear() + 8; year++) {
    const target = new Date(year, solarMonth - 1, solarDay)
    if (target >= from && target.getMonth() === solarMonth - 1) return target
  }
  return null
}

export function dateLabel(date: Date) {
  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日 周${'日一二三四五六'[date.getDay()]}`
}

export function lunarLabel(day: Schedule) {
  return '农历' + getLunarMonthName(day.lunarMonth) + getLunarDayName(day.lunarDay)
}

export function countdown(days: number) {
  if (days === 0) return '今天'
  if (days === 1) return '明天'
  if (days === -1) return '昨天'
  return days > 0 ? `还有 ${days} 天` : `已过 ${-days} 天`
}
