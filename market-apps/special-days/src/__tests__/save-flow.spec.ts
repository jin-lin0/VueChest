// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, nextTick, type App as VueApp } from 'vue'
import { createPinia, setActivePinia, type Pinia } from 'pinia'
import App from '../App.vue'
import { useSpecialDaysStore, type SpecialDay } from '../store'
import { dateLabel, midnight } from '../dates'

let app: VueApp | null = null
let root: HTMLDivElement | null = null
let store: ReturnType<typeof useSpecialDaysStore>
let pinia: Pinia

/** 每个用例重置沙箱存储桥，避免持久化数据污染下一用例。 */
const writes: Array<{ key: string; value: unknown }> = []

const cloud = {
  get: vi.fn(),
  set: vi.fn(),
}

function installFakeBridge(local: SpecialDay[] = []) {
  ;(window as unknown as Record<string, unknown>).__VueChest__ = {
    permissions: ['cloud'],
    cloud,
    storage: {
      getStorage: () => local,
      // 与沙箱侧一致地做快照（`sandbox.html` 的 setStorage 就是 JSON 往返）：
      // 直接记引用会让先前那条记录的 value 随后续 push 一起变。
      setStorage: (key: string, value: unknown) => {
        writes.push({ key, value: JSON.parse(JSON.stringify(value)) })
      },
    },
  }
}

function mountApp() {
  root = document.createElement('div')
  document.body.appendChild(root)
  pinia = createPinia()
  setActivePinia(pinia)
  app = createApp(App)
  app.use(pinia)
  app.mount(root)
  store = useSpecialDaysStore()
  return root
}

/** 打开新增弹窗并填好名字/日期 */
function openForm(patch: Record<string, unknown>) {
  store.openAddForm()
  Object.assign(store.form, { name: '奶奶生日', ...patch })
}

const saveButton = () => root!.querySelector<HTMLButtonElement>('.save-btn')!
const errorBox = () => root!.querySelector('.form-error')

/** 当前渲染出来的「日」下拉选项 */
function dayOptions(): number[] {
  const pickers = root!.querySelectorAll('.date-picker')
  const selects = pickers[pickers.length - 1].querySelectorAll('select')
  const daySelect = selects[selects.length - 1]
  return Array.from(daySelect.querySelectorAll('option')).map((o) => Number(o.value))
}

/** 当前渲染出来的第 index 个下拉的选项文本 */
function selectTexts(index: number): string[] {
  const pickers = root!.querySelectorAll('.date-picker')
  const selects = pickers[pickers.length - 1].querySelectorAll('select')
  return Array.from(selects[index].querySelectorAll('option')).map((o) => o.textContent || '')
}

async function settle() {
  await new Promise((resolve) => setTimeout(resolve, 0))
}

beforeEach(async () => {
  document.body.innerHTML = ''
  writes.length = 0
  cloud.get.mockReset().mockResolvedValue({ revision: 0, items: [] })
  cloud.set.mockReset().mockImplementation(async (_key, value) => {
    structuredClone(value)
    return true
  })
  installFakeBridge()
  mountApp()
  await settle()
  writes.length = 0
})

describe('special-days 保存流程', () => {
  it('「每年重复 + 农历七月三十」能存进去（2026 年七月只有 29 天，以前是静默失败）', async () => {
    openForm({ calendarType: 'lunar', lunarMonth: 7, lunarDay: 30 })
    await nextTick()

    saveButton().click()
    await nextTick()

    expect(store.specialDays).toHaveLength(1)
    const saved = store.specialDays[0]
    expect(saved).toMatchObject({ lunarMonth: 7, lunarDay: 30, solarYear: null })
    // 锚点落在之后第一个真实存在的年份，而不是 2026（2026 年七月只有 29 天）
    expect(saved.solarMonth).toBeGreaterThan(0)
    expect(saved.solarDay).toBeGreaterThan(0)
    expect(errorBox()).toBeNull()
    // 而且要真的落到桥接上：只推进微任务、不等任何计时器。
    // 旧实现（500ms 防抖）在这一步是 0 次写入 —— 用户在这 500ms 内点「返回」就整条丢掉。
    expect(writes).toEqual([{ key: 'special_days', value: [saved] }])
    await settle()
    expect(store.showForm).toBe(false)
  })

  it('「只此一次 + 2026 年 + 农历七月三十」失败时给出中文说明，弹窗不关、不写脏数据', async () => {
    openForm({
      repeatType: 'once',
      solarYear: 2026,
      calendarType: 'lunar',
      lunarMonth: 7,
      lunarDay: 30,
    })
    await nextTick()

    saveButton().click()
    await nextTick()

    expect(store.specialDays).toHaveLength(0)
    expect(store.showForm).toBe(true)
    expect(errorBox()?.textContent?.trim()).toBe('农历 2026 年七月只有 29 天')
    expect(errorBox()?.getAttribute('role')).toBe('alert')
    // 保存失败时连桥接都不该被碰
    expect(writes).toEqual([])
  })

  it('存进去之后卡片立刻显示未来的倒计时（不再是「已过」或空白）', async () => {
    openForm({ calendarType: 'lunar', lunarMonth: 7, lunarDay: 30 })
    await nextTick()
    saveButton().click()
    await nextTick()

    const card = root!.querySelector('.day-card')
    expect(card).not.toBeNull()
    expect(card!.querySelector('.day-name')?.textContent).toBe('奶奶生日')
    expect(card!.querySelector('.day-date')?.textContent).toContain('农历七月三十')
    // 2026 年没有七月三十，但 2027 年有 —— 倒计时必须是未来的天数
    expect(Number(card!.querySelector('.countdown-number')?.textContent)).toBeGreaterThan(0)
    expect(card!.querySelector('.countdown-text')?.textContent).toMatch(/^还有 \d+ 天$/)
  })

  it('重新打开弹窗会清掉上一次的错误提示', async () => {
    openForm({
      repeatType: 'once',
      solarYear: 2026,
      calendarType: 'lunar',
      lunarMonth: 7,
      lunarDay: 30,
    })
    await nextTick()
    saveButton().click()
    await nextTick()
    expect(errorBox()).not.toBeNull()

    store.closeForm()
    await nextTick()
    openForm({})
    await nextTick()

    expect(errorBox()).toBeNull()
  })

  it('农历月份下拉显示中文月名（不再内联一份月名数组）', async () => {
    openForm({ calendarType: 'lunar', lunarMonth: 7, lunarDay: 15 })
    await nextTick()

    expect(selectTexts(0)).toEqual([
      '正月',
      '二月',
      '三月',
      '四月',
      '五月',
      '六月',
      '七月',
      '八月',
      '九月',
      '十月',
      '冬月',
      '腊月',
    ])
  })

  it('「只此一次」选好年份后，日期选项不再给出那年不存在的日期', async () => {
    openForm({
      repeatType: 'once',
      solarYear: 2026,
      calendarType: 'lunar',
      lunarMonth: 7,
      lunarDay: 15,
    })
    await nextTick()
    expect(dayOptions()).toHaveLength(29)
    expect(dayOptions()).not.toContain(30)

    // 换成「每年重复」后三十必须重新可选：2026 年没有，但别的年份有
    store.form.repeatType = 'yearly'
    await nextTick()
    expect(dayOptions()).toContain(30)
  })

  it('阳历二月按年份给选项：平年 28 天、闰年 29 天', async () => {
    openForm({
      repeatType: 'once',
      solarYear: 2026,
      calendarType: 'solar',
      solarMonth: 2,
      solarDay: 1,
    })
    await nextTick()
    expect(dayOptions()).toHaveLength(28)

    store.form.solarYear = 2024
    await nextTick()
    expect(dayOptions()).toHaveLength(29)
  })

  it('用户把月份改小后，超范围的天数被收回来（沿用原有的钳制行为）', async () => {
    openForm({
      repeatType: 'once',
      solarYear: 2026,
      calendarType: 'solar',
      solarMonth: 1,
      solarDay: 31,
    })
    await nextTick()

    const monthSelect = root!.querySelector<HTMLSelectElement>('select[aria-label="阳历月份"]')!
    monthSelect.value = '2'
    monthSelect.dispatchEvent(new Event('change'))
    await nextTick()

    expect(store.form.solarMonth).toBe(2)
    expect(store.form.solarDay).toBe(28)
  })
})

describe('列表与月历', () => {
  function day(id: number, name: string, offset: number, emailReminder = false): SpecialDay {
    const date = midnight()
    date.setDate(date.getDate() + offset)
    return {
      id,
      name,
      emailReminder,
      createdAt: new Date().toISOString(),
      repeatType: 'once',
      calendarType: 'solar',
      solarYear: date.getFullYear(),
      solarMonth: date.getMonth() + 1,
      solarDay: date.getDate(),
      lunarMonth: 1,
      lunarDay: 1,
    }
  }
  const names = () => Array.from(root!.querySelectorAll('.day-name'), (el) => el.textContent)
  async function click(selector: string) {
    root!.querySelector<HTMLButtonElement>(selector)!.click()
    await nextTick()
  }

  it('按时间排序，分别筛选开启提醒和已过的日子，支持名称搜索', async () => {
    store.specialDays = [
      day(1, '生日', 4, true),
      day(2, '毕业', -2),
      day(3, '音乐会', 0),
      day(4, '搬家', 1),
    ]
    await nextTick()
    expect(names()).toEqual(['音乐会', '搬家', '生日'])
    expect(root!.querySelector('.featured .near-day')?.textContent).toBe('今天')
    await click('[aria-label="搜索日子"]')
    const search = root!.querySelector<HTMLInputElement>('[aria-label="按名称搜索"]')!
    search.value = '搬'
    search.dispatchEvent(new Event('input'))
    await nextTick()
    expect(names()).toEqual(['搬家'])
    await click('[aria-label="关闭搜索"]')
    await click('.tabs button:nth-child(2)')
    expect(names()).toEqual(['生日'])
    await click('.tabs button:nth-child(3)')
    expect(names()).toEqual(['毕业'])
    expect(root!.querySelector('.countdown-text')?.textContent).toBe('已过 2 天')
  })

  it('月历点选后按选定日期添加，改期后退出原日期筛选并显示新记录', async () => {
    const today = midnight()
    await click('.calendar-toggle')
    await click('.month-grid [aria-current="date"]')
    expect(root!.querySelector('.calendar.expanded')).toBeNull()
    await click('.empty-state button')
    expect(store.form).toMatchObject({
      repeatType: 'once',
      solarYear: today.getFullYear(),
      solarMonth: today.getMonth() + 1,
      solarDay: today.getDate(),
    })
    expect(root!.querySelector('.preview')?.textContent).toContain(dateLabel(today))
    store.form.name = '旅行'
    await nextTick()
    saveButton().click()
    await settle()
    expect(root!.querySelector('.month-grid .marked')?.getAttribute('aria-label')).toContain('旅行')
    expect(root!.querySelector('.clear-date')).not.toBeNull()
    await click('.day-card')
    const old = day(9, '之前的日期', -2)
    Object.assign(store.form, {
      solarYear: old.solarYear,
      solarMonth: old.solarMonth,
      solarDay: old.solarDay,
    })
    saveButton().click()
    await settle()
    expect(root!.querySelector('.clear-date')).toBeNull()
    expect(root!.querySelector('.tabs [aria-pressed="true"]')?.textContent).toContain('已过')
    expect(names()).toEqual(['旅行'])
  })

  it('一次性日期在阳历与农历的不同年份间来回切换时不改变实际日期', async () => {
    store.openAddForm(new Date(2027, 1, 1))
    await nextTick()
    const before = root!.querySelector('.preview')!.textContent
    await click('[aria-label="历法"] button:last-child')
    expect(store.form).toMatchObject({
      calendarType: 'lunar',
      solarYear: 2026,
      lunarMonth: 12,
      lunarDay: 25,
    })
    expect(root!.querySelector('.preview')?.textContent).toBe(before)
    await click('[aria-label="历法"] button:first-child')
    expect(store.form).toMatchObject({
      calendarType: 'solar',
      solarYear: 2027,
      solarMonth: 2,
      solarDay: 1,
    })
    expect(root!.querySelector('.preview')?.textContent).toBe(before)
  })

  it('退出删除确认时保留编辑草稿，未确认前不会删除或取消提醒', async () => {
    store.specialDays = [day(1, '生日', 3, true)]
    await nextTick()
    await click('.day-card')
    store.form.name = '妈妈的生日'
    await click('.delete-btn')
    expect(root!.querySelector('.confirm-body')?.textContent).toContain('邮件提醒')
    root!.querySelector('dialog')!.dispatchEvent(new Event('cancel', { cancelable: true }))
    await nextTick()
    expect(root!.querySelector<HTMLInputElement>('#day-name')?.value).toBe('妈妈的生日')
    expect(store.specialDays[0].name).toBe('生日')
    expect(cloud.set).not.toHaveBeenCalled()
  })
})

describe('当天邮件提醒', () => {
  const toggle = () => root!.querySelector<HTMLButtonElement>('[role="switch"]')!
  const message = () => root!.querySelector<HTMLTextAreaElement>('#reminder-message')!
  const confirmDelete = () => root!.querySelector<HTMLButtonElement>('.confirm-delete')!
  async function beginDelete() {
    root!.querySelector<HTMLButtonElement>('.day-card')!.click()
    await nextTick()
    root!.querySelector<HTMLButtonElement>('.delete-btn')!.click()
    await nextTick()
    expect(confirmDelete()).not.toBeNull()
    expect(store.specialDays).toHaveLength(1)
    confirmDelete().click()
    await settle()
  }

  async function addReminder() {
    openForm({ calendarType: 'lunar', lunarMonth: 8, lunarDay: 15 })
    await nextTick()
    expect(toggle().getAttribute('aria-checked')).toBe('false')
    toggle().click()
    await nextTick()
    message().value = '给奶奶打电话'
    message().dispatchEvent(new Event('input'))
    saveButton().click()
    await settle()
  }

  it('普通记录只在本机保存，不自动开通、不上传', async () => {
    openForm({})
    await nextTick()
    saveButton().click()
    await nextTick()
    expect(cloud.set).not.toHaveBeenCalled()
    expect(store.specialDays[0].emailReminder).toBe(false)
  })

  it('直接在名称中输入的表情随名称保存、显示和同步', async () => {
    store.openAddForm()
    await nextTick()
    const name = '妈妈的生日 🎂'
    const input = root!.querySelector<HTMLInputElement>('#day-name')!
    input.value = name
    input.dispatchEvent(new Event('input'))
    toggle().click()
    await nextTick()
    saveButton().click()
    await settle()

    expect(root!.querySelector('.day-name')?.textContent).toBe(name)
    expect(store.specialDays[0]).not.toHaveProperty('emoji')
    const reminder = cloud.set.mock.calls[0][1].items[0]
    expect(reminder.name).toBe(name)
    expect(reminder).not.toHaveProperty('emoji')
    root!.querySelector<HTMLButtonElement>('.day-card')!.click()
    await nextTick()
    expect(root!.querySelector<HTMLInputElement>('#day-name')?.value).toBe(name)
  })

  it('仅已开启的日子写入账号云端，正文不进入共享存储，改期和关闭同步生效', async () => {
    await addReminder()
    expect(store.showForm).toBe(false)
    expect(root!.querySelector('.reminder')?.textContent?.trim()).toBe('邮件提醒')
    expect(cloud.set).toHaveBeenCalledWith('special_day_reminders', {
      revision: 1,
      items: [expect.objectContaining({ lunarMonth: 8, lunarDay: 15, message: '给奶奶打电话' })],
    })
    expect(JSON.stringify(writes)).not.toContain('给奶奶打电话')
    store.openEditForm(store.specialDays[0])
    await nextTick()
    expect(message().value).toBe('给奶奶打电话')
    store.form.lunarDay = 16
    saveButton().click()
    await settle()
    expect(cloud.set.mock.calls[1][1].items[0].lunarDay).toBe(16)
    store.openEditForm(store.specialDays[0])
    await nextTick()
    toggle().click()
    saveButton().click()
    await settle()
    expect(cloud.set).toHaveBeenLastCalledWith('special_day_reminders', { revision: 3, items: [] })
    expect(root!.querySelector('.reminder')).toBeNull()
    expect(store.specialDays).toHaveLength(1)
  })

  it('保存失败保留编辑内容，撤销失败不删除本机记录', async () => {
    cloud.set.mockRejectedValueOnce(new Error('当前账号没有可用的注册邮箱'))
    await addReminder()
    expect(errorBox()?.textContent).toContain('注册邮箱')
    expect(message().value).toBe('给奶奶打电话')
    expect(writes).toEqual([])
    saveButton().click()
    await settle()
    cloud.set.mockRejectedValueOnce(new Error('网络连接失败'))
    await beginDelete()
    expect(errorBox()?.textContent).toContain('网络连接失败')
    expect(store.specialDays).toHaveLength(1)
    confirmDelete().click()
    await settle()
    expect(cloud.set).toHaveBeenLastCalledWith('special_day_reminders', { revision: 2, items: [] })
    expect(store.specialDays).toHaveLength(0)
  })

  it('从账号恢复提醒，不覆盖本机未开通的日子，跨年的腊月日期编辑后不漂移', async () => {
    openForm({ name: '本机纪念日' })
    await nextTick()
    saveButton().click()
    await nextTick()
    cloud.get.mockResolvedValueOnce({
      revision: 4,
      items: [
        {
          ...store.specialDays[0],
          id: 888,
          name: '回家',
          repeatType: 'once',
          calendarType: 'lunar',
          solarYear: 2027,
          solarMonth: 2,
          solarDay: 1,
          lunarMonth: 12,
          lunarDay: 25,
          message: '买车票',
        },
      ],
    })
    await store.init()
    expect(store.specialDays).toHaveLength(2)
    expect(JSON.stringify(writes)).not.toContain('买车票')
    store.openEditForm(store.specialDays[1])
    await nextTick()
    expect(store.form.solarYear).toBe(2026)
    expect(message().value).toBe('买车票')
    saveButton().click()
    await settle()
    expect(cloud.set.mock.calls[0][1]).toMatchObject({
      revision: 5,
      items: [{ id: 888, solarYear: 2027, solarMonth: 2, solarDay: 1 }],
    })
  })

  it('读取失败不覆盖已有提醒，仍允许添加本机记录', async () => {
    await addReminder()
    cloud.get.mockRejectedValueOnce(new Error('请先登录'))
    await store.init()
    await beginDelete()
    expect(store.specialDays).toHaveLength(1)
    expect(errorBox()?.textContent).toContain('请先登录')
    store.closeForm()
    await nextTick()
    openForm({})
    await nextTick()
    toggle().click()
    await nextTick()
    expect(store.form.emailReminder).toBe(false)
    expect(root!.querySelector('.modal .form-error')?.textContent).toContain('请先登录')
    saveButton().click()
    await settle()
    expect(store.specialDays).toHaveLength(2)
    expect(cloud.set).toHaveBeenCalledTimes(1)
  })
})

// 每个用例结束都拆掉，避免上一个用例的 DOM 和 app 影响下一个
afterEach(() => {
  app?.unmount()
  app = null
  root?.remove()
  root = null
})
