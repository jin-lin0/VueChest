// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, nextTick, type App } from 'vue'
import DailyTasks from '../DailyTasks.vue'
import type { TaskItem } from '../daily/types'

const api = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn(), post: vi.fn() }))
vi.mock('@/lib/request', () => ({ api }))
vi.mock('@/composables/useConfirm', () => ({ useConfirm: () => ({ confirm: async () => true }) }))

let app: App
let root: HTMLElement
const base: TaskItem = {
  id: 'workbuddy-cn',
  name: 'WorkBuddy 国内版',
  timeZone: 'Asia/Shanghai',
  executor: 'server',
  enabled: true,
  credentialFields: [],
  configured: true,
  running: false,
  todayCompleted: true,
  lastCompletedDate: null,
  lastRun: null,
  lastSuccessAt: null,
  lastFailureAt: null,
}

async function flush() {
  for (let i = 0; i < 6; i++) await nextTick()
}

async function mount(configured = true) {
  const items: TaskItem[] = [
    { ...base, configured, todayCompleted: configured },
    {
      ...base,
      id: 'workbuddy-travel',
      name: 'WorkBuddy 派猫旅行',
      credentialSourceName: base.name,
      todayCompleted: false,
      pending: configured,
      configured,
    },
    {
      ...base,
      id: 'modelscope',
      name: '魔搭 ModelScope',
      todayCompleted: false,
      configured: false,
      credentialFields: [
        { key: 'token', label: '国内站访问令牌（ms-）', type: 'password', required: true },
      ],
    },
  ]
  api.get.mockResolvedValue({ data: { items } })
  root = document.createElement('div')
  document.body.append(root)
  app = createApp(DailyTasks)
  app.mount(root)
  await flush()
  return Array.from(root.querySelectorAll<HTMLElement>('.task-row'))
}

function button(row: HTMLElement, label: string) {
  const item = Array.from(row.querySelectorAll('button')).find(
    (b) => b.textContent?.trim() === label,
  )
  if (!item) throw new Error(`找不到按钮 ${label}`)
  return item
}

beforeEach(() => {
  vi.resetAllMocks()
})
afterEach(() => {
  app?.unmount()
  root?.remove()
})

describe('每日任务', () => {
  it('派猫共用账号，按独立状态检查奖励和暂停，不重复统计凭据', async () => {
    const [, travel] = await mount()
    expect(root.querySelector('.task-summary')?.textContent?.replace(/\s/g, '')).toContain(
      '凭据已配置1/2',
    )
    expect(travel!.textContent).toContain('旅行中')
    expect(travel!.textContent).not.toContain('更新凭据')
    expect(travel!.textContent).not.toContain('今日已完成')
    api.post.mockResolvedValue({ data: { success: true, results: [{ status: 'pending' }] } })
    button(travel!, '检查奖励').click()
    await flush()
    expect(api.post).toHaveBeenCalledWith('/api/daily/admin/tasks/workbuddy-travel/run', {
      collectOnly: true,
    })
    button(travel!, '定时执行').click()
    await flush()
    expect(api.put).toHaveBeenCalledWith('/api/daily/admin/tasks/workbuddy-travel/enabled', {
      enabled: false,
    })
  })

  it('未配置 WorkBuddy 时不允许单独填写派猫凭据或启动', async () => {
    const [, travel] = await mount(false)
    expect(travel!.textContent).toContain('待配置 WorkBuddy 国内版')
    expect(button(travel!, '立即执行').disabled).toBe(true)
    expect(button(travel!, '定时执行').disabled).toBe(true)
  })

  it('用密码输入框录入魔搭访问令牌，保存时只提交 token', async () => {
    const [, , ms] = await mount()
    button(ms!, '配置凭据').click()
    await flush()
    const input = document.querySelector<HTMLInputElement>('[role=dialog] input[type=password]')!
    expect(input.required).toBe(true)
    input.value = ' ms-example '
    input.dispatchEvent(new Event('input'))
    input.form!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    await flush()
    expect(api.put).toHaveBeenCalledWith('/api/daily/admin/credentials/modelscope', {
      token: 'ms-example',
    })
    expect(root.textContent).not.toContain('ms-example')
  })
})
