import type { SpecialDay } from './store'

const KEY = 'special_day_reminders'

interface Snapshot {
  revision: number
  items: (SpecialDay & { message: string })[]
}

interface Runtime {
  permissions?: string[]
  cloud?: {
    get(key: string): Promise<Snapshot | null>
    set(key: string, value: Snapshot): Promise<boolean>
  }
}

// 沙箱的云存储桥没有超时，断网时仍需让本机日子可编辑。
async function withTimeout<T>(request: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('提醒同步超时，请重新打开应用确认')), 12000)
  })
  try {
    return await Promise.race([request, timeout])
  } finally {
    clearTimeout(timer)
  }
}

/** 正文只留在当前账号的云端快照里，不能写入所有沙箱可读的 special_days。 */
export function createReminders() {
  const runtime = (window as Window & { __VueChest__?: Runtime }).__VueChest__
  const cloud = runtime?.permissions?.includes('cloud') ? runtime.cloud : undefined
  let snapshot: Snapshot | undefined

  async function load(local: SpecialDay[]) {
    if (!cloud) throw new Error('请先授权云端存储')
    const data = await withTimeout(cloud.get(KEY))
    if (!data || !Number.isSafeInteger(data.revision) || !Array.isArray(data.items)) {
      throw new Error('邮件提醒服务暂不可用')
    }
    snapshot = data
    if (!data.items.length && !local.some((day) => day.emailReminder)) return local
    const merged = new Map(local.map((day) => [day.id, { ...day, emailReminder: false }]))
    for (const item of data.items) {
      const day = { ...item, emailReminder: true, message: undefined }
      merged.set(day.id, day)
    }
    return [...merged.values()]
  }

  function message(id: number) {
    return snapshot?.items.find((item) => item.id === id)?.message ?? ''
  }

  async function update(id: number, day?: SpecialDay, text = '') {
    if (!cloud || !snapshot) throw new Error('请登录后重新打开应用')
    const items = snapshot.items.filter((item) => item.id !== id)
    if (day) {
      items.push({ ...day, emailReminder: undefined, message: text.trim() })
    }
    const next = { revision: snapshot.revision + 1, items }
    if (!(await withTimeout(cloud.set(KEY, next)))) throw new Error('邮件提醒保存失败')
    snapshot = next
  }

  return { load, message, update }
}
