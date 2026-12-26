import { ref } from 'vue'
import { defineStore } from 'pinia'
import { useListStore } from '@vuechest/market/useListStore'
import { findLunarDate, getLunarMonthDays, lunarToSolar, solarToLunar } from './lunar'
import { createReminders } from './reminders'

const STORAGE_KEY = 'special_days'

export interface SpecialDay {
  id: number
  name: string
  repeatType: 'yearly' | 'once'
  calendarType: 'solar' | 'lunar'
  solarYear: number | null
  solarMonth: number
  solarDay: number
  lunarMonth: number
  lunarDay: number
  createdAt: string
  emailReminder?: boolean
}

export interface EditForm extends Omit<SpecialDay, 'id' | 'createdAt'> {
  emailReminder: boolean
  message: string
}

/** 一次性记录保存的是公历落点，编辑腊月日期时需还原成原来的农历年。 */
export function inputYear(day: SpecialDay) {
  if (day.calendarType !== 'lunar' || !day.solarYear) return day.solarYear
  return solarToLunar(day.solarYear, day.solarMonth, day.solarDay).year
}

/** 阳历每月天数；二月按 28 天，闰年另算。 */
const SOLAR_MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]

const isLeapYear = (year: number): boolean =>
  (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0

/** 指定年份时取实际月长；每年重复时二月允许选择 29 日。 */
export function getMaxSolarDay(month: number, year: number | null = null): number {
  const base = SOLAR_MONTH_DAYS[month - 1] || 31
  if (month !== 2) return base
  if (year === null) return 29
  return isLeapYear(year) ? 29 : 28
}

/** 指定年份时取实际农历月长；每年重复时允许选择 30 日。 */
export function getMaxLunarDay(month: number, year: number | null = null): number {
  if (year === null) return 30
  try {
    return getLunarMonthDays(year, month)
  } catch {
    // 年份越界或月份非法：退化为最大值，选项列表不能因此崩掉
    return 30
  }
}

/** 保留超出当前月长的已存日数，避免静默改写；保存时再校验。 */
export function buildDayOptions(max: number, current: number): number[] {
  const upper = Number.isFinite(current) && current > max ? Math.trunc(current) : max
  return Array.from({ length: upper }, (_, i) => i + 1)
}

export interface DayAnchor {
  /** 存进 `SpecialDay.solarYear`：只有「只此一次」才有具体年份 */
  year: number | null
  solarMonth: number
  solarDay: number
}

/**
 * 将表单日期换算为公历锚点，非法日期抛出可展示的 RangeError。
 * 重复农历日期寻找下一个存在的年份；一次性公历日期禁止自动溢出到下月。
 */
export function resolveAnchor(form: EditForm, now: Date = new Date()): DayAnchor {
  const year = form.repeatType === 'once' ? form.solarYear || now.getFullYear() : null

  if (form.calendarType === 'lunar') {
    if (year === null) {
      const solar = findLunarDate(now.getFullYear(), form.lunarMonth, form.lunarDay, 12)
      if (!solar) throw new RangeError('找不到有效的农历日期')
      return { year: null, solarMonth: solar.month, solarDay: solar.day }
    }
    const solar = lunarToSolar(year, form.lunarMonth, form.lunarDay)
    return { year: solar.year, solarMonth: solar.month, solarDay: solar.day }
  }

  const maxDay = getMaxSolarDay(form.solarMonth, year)
  if (form.solarDay > maxDay) {
    throw new RangeError(
      year === null
        ? `阳历 ${form.solarMonth} 月没有 ${form.solarDay} 日`
        : `${year} 年 ${form.solarMonth} 月只有 ${maxDay} 天`,
    )
  }
  return { year, solarMonth: form.solarMonth, solarDay: form.solarDay }
}

export const useSpecialDaysStore = defineStore('special-days', () => {
  const list = useListStore<SpecialDay>({ storageKey: STORAGE_KEY, defaultValue: [] })
  const specialDays = list.items
  const reminders = createReminders()
  const loading = ref(false)
  const saving = ref(false)
  const reminderError = ref('')
  const showForm = ref(false)
  const editingId = ref<number | null>(null)

  const solarMonthOptions = Array.from({ length: 12 }, (_, i) => i + 1)
  const lunarMonthOptions = Array.from({ length: 12 }, (_, i) => i + 1)

  const currentYear = new Date().getFullYear()
  const yearOptions = Array.from({ length: 50 }, (_, i) => currentYear - 10 + i)

  const defaultForm = (): EditForm => ({
    name: '',
    repeatType: 'yearly',
    calendarType: 'solar',
    solarYear: null,
    solarMonth: new Date().getMonth() + 1,
    solarDay: new Date().getDate(),
    lunarMonth: 1,
    lunarDay: 1,
    emailReminder: false,
    message: '',
  })

  const form = ref<EditForm>(defaultForm())

  const init = async () => {
    if (loading.value || saving.value) return
    loading.value = true
    try {
      specialDays.value = await reminders.load(specialDays.value)
      reminderError.value = ''
    } catch (error) {
      reminderError.value = error instanceof Error ? error.message : '邮件提醒读取失败'
    } finally {
      loading.value = false
    }
  }
  const resetForm = () => {
    form.value = defaultForm()
    editingId.value = null
  }

  const openAddForm = (date?: Date) => {
    resetForm()
    if (date) {
      form.value.repeatType = 'once'
      form.value.solarYear = date.getFullYear()
      form.value.solarMonth = date.getMonth() + 1
      form.value.solarDay = date.getDate()
    }
    showForm.value = true
  }
  const openEditForm = (day: SpecialDay) => {
    editingId.value = day.id
    form.value = {
      name: day.name,
      repeatType: day.repeatType || 'yearly',
      calendarType: day.calendarType,
      solarYear: inputYear(day),
      solarMonth: day.solarMonth,
      solarDay: day.solarDay,
      lunarMonth: day.lunarMonth,
      lunarDay: day.lunarDay,
      emailReminder: !!day.emailReminder,
      message: reminders.message(day.id),
    }
    showForm.value = true
  }
  const closeForm = () => {
    if (saving.value) return
    showForm.value = false
    resetForm()
  }

  const saveDay = async (anchor: DayAnchor) => {
    if (saving.value || loading.value || !form.value.name.trim()) return
    const { message, ...fields } = form.value
    const index = specialDays.value.findIndex((item) => item.id === editingId.value)
    const old = specialDays.value[index]
    const day: SpecialDay = {
      ...fields,
      name: fields.name.trim(),
      solarYear: anchor.year,
      solarMonth: anchor.solarMonth,
      solarDay: anchor.solarDay,
      id: old?.id ?? Date.now(),
      createdAt: old?.createdAt ?? new Date().toISOString(),
    }
    saving.value = true
    try {
      if (day.emailReminder || old?.emailReminder) {
        if (reminderError.value) throw new Error(reminderError.value)
        await reminders.update(day.id, day.emailReminder ? day : undefined, message)
      }
      if (old) specialDays.value[index] = day
      else list.add(day)
    } finally {
      saving.value = false
    }
    return day
  }

  const deleteSpecialDay = async (day: SpecialDay) => {
    if (saving.value || loading.value) return
    saving.value = true
    try {
      if (day.emailReminder) {
        if (reminderError.value) throw new Error(reminderError.value)
        await reminders.update(day.id)
      }
      list.remove(day.id)
    } finally {
      saving.value = false
    }
  }

  return {
    specialDays,
    loading,
    saving,
    reminderError,
    showForm,
    editingId,
    form,
    solarMonthOptions,
    lunarMonthOptions,
    yearOptions,
    init,
    openAddForm,
    openEditForm,
    closeForm,
    saveDay,
    deleteSpecialDay,
  }
})
