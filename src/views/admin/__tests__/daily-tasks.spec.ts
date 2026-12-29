// @vitest-environment happy-dom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, nextTick, type App } from 'vue'
import DailyTasks from '../DailyTasks.vue'
import type { TaskItem } from '../daily/types'

const api = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn(), post: vi.fn() }))
const confirm = vi.hoisted(() => vi.fn())
vi.mock('@/lib/request', () => ({
  api,
  API_BASE: 'http://localhost:3000',
  getAuthToken: () => 'test-login',
}))
vi.mock('@/composables/useConfirm', () => ({ useConfirm: () => ({ confirm }) }))

let app: App
let root: HTMLElement
const base: TaskItem = {
  id: 'workbuddy-cn',
  name: 'WorkBuddy 国内版',
  timeZone: 'Asia/Shanghai',
  executor: 'server',
  enabled: true,
  credentialFields: [
    { key: 'accessToken', label: 'Access Token', type: 'password', required: true },
    { key: 'refreshToken', label: 'Refresh Token', type: 'password', required: true },
  ],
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

async function mount(configured = true, extra: TaskItem[] = []) {
  const items: TaskItem[] = [
    { ...base, configured, todayCompleted: configured },
    {
      ...base,
      id: 'workbuddy-travel',
      name: 'WorkBuddy 派猫旅行',
      credentialSource: base.id,
      credentialSourceName: base.name,
      credentialFields: [],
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
    ...extra,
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
  confirm.mockResolvedValue(true)
})
afterEach(() => {
  app?.unmount()
  root?.remove()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

async function lobsterDialog(localLogin = true) {
  const rows = await mount(true, [
    {
      ...base,
      id: 'lobsterai',
      name: '有道 LobsterAI',
      configured: false,
      todayCompleted: false,
      localLogin,
    },
  ])
  button(
    rows.find((row) => row.getAttribute('aria-label') === '有道 LobsterAI')!,
    '配置凭据',
  ).click()
  await flush()
  return document.querySelector<HTMLElement>('[role=dialog]')!
}

async function miniMaxDialog() {
  const rows = await mount(true, [
    {
      ...base,
      id: 'minimax',
      name: 'MiniMax Code',
      configured: false,
      todayCompleted: false,
      credentialFields: [],
    },
  ])
  button(rows.find((row) => row.getAttribute('aria-label') === 'MiniMax Code')!, '配置凭据').click()
  await flush()
  return document.querySelector<HTMLElement>('[role=dialog]')!
}

function mockPopup() {
  const popup = { opener: {}, closed: false, location: { replace: vi.fn() }, close: vi.fn() }
  vi.spyOn(window, 'open').mockReturnValue(popup as unknown as Window)
  return popup
}

describe('每日任务', () => {
  it('站点任务名在新标签页打开官网，未配置凭据也可访问，内部任务保留纯文本', async () => {
    const rows = await mount(true, [
      { ...base, id: 'juejin', name: '掘金', executor: 'worker' },
      {
        ...base,
        id: 'stock-digest',
        name: '策略选股日报',
        executor: 'global',
        requiresCredentials: false,
      },
    ])
    const links = Array.from(root.querySelectorAll<HTMLAnchorElement>('.task-row h3 a'))
    expect(links.map((link) => [link.textContent?.trim(), link.href])).toEqual([
      ['WorkBuddy 国内版', 'https://www.workbuddy.cn/profile/growth-center'],
      ['WorkBuddy 派猫旅行', 'https://www.workbuddy.cn/profile/growth-center'],
      ['魔搭 ModelScope', 'https://modelscope.cn/'],
      ['掘金', 'https://juejin.cn/user/center/signin'],
    ])
    for (const link of links) {
      expect(link.target).toBe('_blank')
      expect(link.relList.contains('noopener')).toBe(true)
      expect(link.relList.contains('noreferrer')).toBe(true)
    }
    expect(rows.at(-1)?.querySelector('h3')?.textContent).toBe('策略选股日报')
  })

  it('本机有道授权打开官方登录页，收到保存事件后刷新任务，无需前端写入令牌', async () => {
    const dialog = await lobsterDialog()
    const popup = mockPopup()
    const url = 'https://lobsterai.youdao.com/portal#/login?state=demo'
    const events = [{ type: 'authorize', url }, { type: 'saved' }]
    const request = vi
      .fn()
      .mockResolvedValue(
        new Response(events.map((item) => `data: ${JSON.stringify(item)}\n\n`).join('')),
      )
    vi.stubGlobal('fetch', request)
    expect(dialog.querySelector('input')).toBeNull()
    button(dialog, '有道一键登录').click()
    await vi.waitFor(() => expect(popup.close).toHaveBeenCalledOnce())
    expect(request).toHaveBeenCalledWith(
      'http://localhost:3000/api/daily/admin/login/lobsterai',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({ Authorization: 'Bearer test-login' }),
      }),
    )
    expect(popup.opener).toBeNull()
    expect(popup.location.replace).toHaveBeenCalledWith(url)
    expect(api.put).not.toHaveBeenCalled()
    expect(api.get).toHaveBeenCalledTimes(2)
  })

  it('线上 MiniMax 可一键授权，显示设备确认码，保存后刷新列表', async () => {
    const dialog = await miniMaxDialog()
    const popup = mockPopup()
    const url = 'https://account.minimax.cn/device'
    let send!: (event: object) => void
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        send = (data) =>
          controller.enqueue(new TextEncoder().encode('data: ' + JSON.stringify(data) + '\n\n'))
      },
    })
    const request = vi.fn().mockResolvedValue(new Response(stream))
    vi.stubGlobal('fetch', request)
    expect(dialog.querySelector('input,textarea')).toBeNull()
    button(dialog, 'MiniMax 一键登录').click()
    send({ type: 'authorize', url, userCode: 'AB-CD' })
    await vi.waitFor(() => expect(dialog.querySelector('code')?.textContent).toBe('AB-CD'))
    expect(request).toHaveBeenCalledWith(
      'http://localhost:3000/api/daily/admin/login/minimax',
      expect.objectContaining({ method: 'POST', redirect: 'error' }),
    )
    expect(popup.location.replace).toHaveBeenCalledWith(url)
    send({ type: 'saved' })
    await vi.waitFor(() => expect(popup.close).toHaveBeenCalledOnce())
    expect(api.put).not.toHaveBeenCalled()
    expect(api.get).toHaveBeenCalledTimes(2)
  })

  it('MiniMax 不打开非官方域名的登录页', async () => {
    const dialog = await miniMaxDialog()
    const popup = mockPopup()
    const event = { type: 'authorize', url: 'https://account.minimax.cn.example.org/login' }
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response('data: ' + JSON.stringify(event) + '\n\n')),
    )
    button(dialog, 'MiniMax 一键登录').click()
    await vi.waitFor(() => expect(dialog.textContent).toContain('登录地址无效'))
    expect(popup.location.replace).not.toHaveBeenCalled()
    expect(popup.close).toHaveBeenCalledOnce()
    expect(api.get).toHaveBeenCalledTimes(1)
  })

  it('手动取消有道登录会断开等待连接和关闭弹窗', async () => {
    const dialog = await lobsterDialog()
    const popup = mockPopup()
    const request = vi.fn(
      (_url: string, { signal }: RequestInit) =>
        new Promise((_resolve, reject) => {
          signal?.addEventListener('abort', () => reject(signal.reason))
        }),
    )
    vi.stubGlobal('fetch', request)
    button(dialog, '有道一键登录').click()
    await flush()
    button(dialog, '取消登录').click()
    await flush()
    expect(request.mock.calls[0]?.[1].signal?.aborted).toBe(true)
    expect(popup.close).toHaveBeenCalledOnce()
    expect(api.get).toHaveBeenCalledTimes(1)
  })

  it('浏览器拦截时不启动授权，仍可切换到手动配置', async () => {
    const dialog = await lobsterDialog()
    vi.spyOn(window, 'open').mockReturnValue(null)
    const request = vi.fn()
    vi.stubGlobal('fetch', request)
    button(dialog, '有道一键登录').click()
    await flush()
    expect(request).not.toHaveBeenCalled()
    expect(dialog.querySelector('[role=alert]')?.textContent).toContain('允许弹窗')
    button(dialog, '手动填写令牌').click()
    await flush()
    expect(dialog.querySelectorAll('input[type=password]')).toHaveLength(2)
  })

  it('线上部署展示可复制命令，避免把回调发给远程服务器', async () => {
    const dialog = await lobsterDialog(false)
    expect(dialog.textContent).not.toContain('有道一键登录')
    expect(dialog.querySelector('code')?.textContent).toBe('pnpm run login lobsterai')
    button(dialog, '刷新状态').click()
    await flush()
    expect(api.get).toHaveBeenCalledTimes(2)
  })

  it('AI 福利站默认使用本机独立登录，刷新状态不提交浏览器凭据', async () => {
    const rows = await mount(true, [
      { ...base, id: 'apifuli', name: 'AI 福利站', configured: false, todayCompleted: false },
    ])
    button(rows.find((row) => row.getAttribute('aria-label') === 'AI 福利站')!, '配置凭据').click()
    await flush()
    const dialog = document.querySelector<HTMLElement>('[role=dialog]')!
    expect(dialog.querySelector('code')?.textContent).toBe('pnpm run login apifuli')
    expect(dialog.querySelector('input,textarea')).toBeNull()
    button(dialog, '刷新状态').click()
    await flush()
    expect(api.get).toHaveBeenCalledTimes(2)
    expect(api.put).not.toHaveBeenCalled()
    expect(api.post).not.toHaveBeenCalled()
  })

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
    expect(travel!.textContent).not.toContain('立即执行')
    expect(button(travel!, '定时执行').disabled).toBe(true)
    button(travel!, '配置凭据').click()
    await flush()
    const dialog = document.querySelector<HTMLElement>('[role=dialog]')!
    expect(dialog.textContent).toContain('WorkBuddy 国内版')
    expect(dialog.querySelectorAll('input[type=password]')).toHaveLength(2)
    expect(api.post).not.toHaveBeenCalled()
  })

  it('用密码输入框录入魔搭访问令牌，保存时只提交 token', async () => {
    const [, , ms] = await mount()
    button(ms!, '配置凭据').click()
    await flush()
    const input = document.querySelector<HTMLInputElement>('[role=dialog] input[type=password]')!
    expect(input.required).toBe(true)
    expect(document.activeElement).toBe(input)
    expect(document.querySelector('[role=dialog] a')?.getAttribute('href')).toBe(
      'https://modelscope.cn/my/access/token',
    )
    input.value = ' ms-example '
    input.dispatchEvent(new Event('input'))
    input.form!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    await flush()
    expect(api.put).toHaveBeenCalledWith('/api/daily/admin/credentials/modelscope', {
      token: 'ms-example',
    })
    expect(root.textContent).not.toContain('ms-example')
  })

  it.each([
    ['apifuli', 'AI 福利站', 'https://apifuli.com/checkin'],
    ['xingchi', '星驰 API', 'https://xingchiapi.com/dashboard'],
  ])('%s 只提交已填写的网页登录凭据，链接不带凭据', async (id, name, href) => {
    const rows = await mount(true, [
      {
        ...base,
        id,
        name,
        configured: false,
        todayCompleted: false,
        credentialFields: [
          {
            key: 'accessToken',
            label: '网页登录令牌（auth_token）',
            type: 'password',
            required: true,
          },
          {
            key: 'refreshToken',
            label: '刷新令牌（refresh_token）',
            type: 'password',
            required: false,
          },
        ],
      },
    ])
    button(rows.find((row) => row.getAttribute('aria-label') === name)!, '配置凭据').click()
    await flush()
    const dialog = document.querySelector<HTMLElement>('[role=dialog]')!
    if (id === 'apifuli') {
      button(dialog, '手动填写令牌').click()
      await flush()
    }
    const fields = dialog.querySelectorAll<HTMLInputElement>('input[type=password]')
    expect(Array.from(fields, (field) => field.required)).toEqual([true, false])
    fields[0]!.value = ' web-session '
    fields[0]!.dispatchEvent(new Event('input'))
    expect(dialog.querySelectorAll('a')).toHaveLength(1)
    expect(dialog.querySelector('a')?.href).toBe(href)
    fields[0]!.form!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    await flush()
    expect(api.put).toHaveBeenCalledWith('/api/daily/admin/credentials/' + id, {
      accessToken: 'web-session',
    })
    expect(root.textContent).not.toContain('web-session')
  })

  it('网易云音乐保存前在浏览器去除无关 Cookie', async () => {
    const id = 'netease-music'
    const cookie = 'MUSIC_U=test==; __csrf=csrf'
    const rows = await mount(true, [
      {
        ...base,
        id,
        name: id,
        configured: false,
        todayCompleted: false,
        credentialFields: [{ key: 'cookie', label: 'Cookie', type: 'password', required: true }],
      },
    ])
    button(rows.at(-1)!, '配置凭据').click()
    await flush()
    const input = document.querySelector<HTMLInputElement>('[role=dialog] input[type=password]')!
    input.value = 'Cookie: unrelated=private; ' + cookie + '; another=private'
    input.dispatchEvent(new Event('input'))
    input.form!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    await flush()
    expect(api.put).toHaveBeenCalledWith('/api/daily/admin/credentials/' + id, { cookie })
    expect(api.post).not.toHaveBeenCalled()
  })

  it('New API 从站点安全页获取令牌，仅向当前任务保存，标题链接到钱包', async () => {
    const rows = await mount(true, [
      {
        ...base,
        id: 'newapi-rplay',
        name: 'RPlay 灵感实验室',
        configured: false,
        todayCompleted: false,
        site: {
          href: 'https://rplay.cc/wallet',
          credentialHref: 'https://rplay.cc/security',
          credentialTitle: '安全与访问 · 创建令牌',
        },
        credentialFields: [
          { key: 'accessToken', label: '面板访问令牌', type: 'password', required: true },
        ],
      },
    ])
    const row = rows.at(-1)!
    expect(row.querySelector('h3 a')?.getAttribute('href')).toBe('https://rplay.cc/wallet')
    button(row, '配置凭据').click()
    await flush()
    const dialog = document.querySelector<HTMLElement>('[role=dialog]')!
    const input = dialog.querySelector<HTMLInputElement>('input[type=password]')!
    expect(input.required).toBe(true)
    expect(dialog.querySelector('a')?.href).toBe('https://rplay.cc/security')
    input.value = ' nap_example '
    input.dispatchEvent(new Event('input'))
    api.put.mockRejectedValueOnce(new Error('请检查钱包权限'))
    input.form!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    await flush()
    expect(dialog.textContent).toContain('请检查钱包权限')
    expect(api.put).toHaveBeenCalledWith('/api/daily/admin/credentials/newapi-rplay', {
      accessToken: 'nap_example',
    })
    expect(dialog.textContent).not.toContain('nap_example')
    expect(api.post).not.toHaveBeenCalled()
    expect(api.get).toHaveBeenCalledTimes(1)
  })

  it('定时执行前优先展示待手动签到的任务，筛选后保持同组顺序', async () => {
    const bytejump: TaskItem = {
      ...base,
      id: 'newapi-bytejump',
      name: 'ByteJump',
      site: { href: 'https://ai.ajaxws.xyz/wallet', manualCheckin: true },
      todayCompleted: false,
      ranToday: false,
    }
    const lastRun = {
      id: 1,
      status: 'manual',
      success: true,
      durationMs: 10,
      createdAt: '2026-12-25T01:17:00Z',
    }
    const rows = await mount(true, [
      { ...bytejump, id: 'paused', name: '暂停', enabled: false },
      { ...bytejump, id: 'missing', name: '未配置', configured: false },
      { ...bytejump, id: 'finished', name: '已签', todayCompleted: true },
      { ...bytejump, id: 'rest', name: '休息', scheduledToday: false },
      {
        ...bytejump,
        id: 'closed',
        name: '已关闭',
        ranToday: true,
        lastRun: { ...lastRun, status: 'inactive' },
      },
      bytejump,
      { ...base, id: 'auto', name: '自动签到', todayCompleted: false },
      {
        ...base,
        id: 'newapi-rplay',
        name: 'RPlay',
        site: { href: 'https://rplay.cc/wallet' },
        todayCompleted: false,
        ranToday: true,
        lastRun,
      },
    ])
    const names = () =>
      Array.from(root.querySelectorAll('.task-row'), (row) => row.getAttribute('aria-label'))
    expect(names()).toEqual([
      'ByteJump',
      'RPlay',
      base.name,
      'WorkBuddy 派猫旅行',
      '魔搭 ModelScope',
      '暂停',
      '未配置',
      '已签',
      '休息',
      '已关闭',
      '自动签到',
    ])
    expect(root.querySelectorAll('.verify-link')).toHaveLength(2)
    expect(rows[0]!.querySelector<HTMLAnchorElement>('.verify-link')?.href).toBe(
      bytejump.site!.href,
    )
    expect(button(rows[0]!, '核对状态').disabled).toBe(false)
    root.querySelector<HTMLButtonElement>('.summary-item.open')!.click()
    await flush()
    expect(names()).toEqual(['ByteJump', 'RPlay', 'WorkBuddy 派猫旅行', '已关闭', '自动签到'])
    expect(api.post).not.toHaveBeenCalled()
  })

  it('New API 需要验证时跳转官网，核对状态后按接口结果标记完成并取消置顶', async () => {
    const task: TaskItem = {
      ...base,
      id: 'newapi-bytejump',
      name: 'ByteJump',
      site: { href: 'https://ai.ajaxws.xyz/wallet' },
      todayCompleted: false,
      ranToday: true,
      lastRun: {
        id: 1,
        status: 'manual',
        success: true,
        durationMs: 140,
        detail: '请在官网钱包完成验证并签到',
        createdAt: '2026-12-25T01:17:00.000Z',
      },
    }
    const rows = await mount(true, [task])
    const row = rows[0]!
    expect(row.getAttribute('aria-label')).toBe(task.name)
    const link = row.querySelector<HTMLAnchorElement>('a.verify-link')!
    expect(link.href).toBe('https://ai.ajaxws.xyz/wallet')
    expect(link.relList.contains('noreferrer')).toBe(true)
    expect(link.textContent).toContain('去签到')
    expect(row.textContent).not.toContain('已完成')
    expect(row.textContent).not.toContain('旅行中')
    api.post.mockResolvedValueOnce({
      data: { success: true, results: [{ status: 'already_done', summary: '今日已签到' }] },
    })
    api.get.mockResolvedValueOnce({
      data: {
        items: [
          base,
          {
            ...task,
            todayCompleted: true,
            lastRun: { ...task.lastRun, status: 'already_done', detail: '今日已签到' },
          },
        ],
      },
    })
    button(row, '核对状态').click()
    await flush()
    expect(api.post).toHaveBeenCalledWith('/api/daily/admin/tasks/newapi-bytejump/run', {
      force: false,
    })
    expect(root.querySelector('.verify-link')).toBeNull()
    expect(root.querySelector('.task-row')?.getAttribute('aria-label')).toBe(base.name)
    expect(root.querySelector('[aria-label="ByteJump"]')?.textContent).toContain('已完成')
  })

  it('新站点配置后可立即执行，隔天不延用旧的待验证状态', async () => {
    const rows = await mount(true, [
      {
        ...base,
        id: 'newapi-rplay',
        name: 'RPlay 灵感实验室',
        todayCompleted: false,
        ranToday: false,
        site: { href: 'https://rplay.cc/wallet' },
        lastRun: {
          id: 1,
          status: 'manual',
          success: true,
          durationMs: 2,
          createdAt: '2026-12-24T00:01:00Z',
        },
      },
    ])
    const row = rows.at(-1)!
    expect(row.querySelector('.verify-link')).toBeNull()
    api.post.mockResolvedValueOnce({
      data: { success: true, results: [{ status: 'success', summary: '签到成功' }] },
    })
    button(row, '立即执行').click()
    await flush()
    expect(api.post).toHaveBeenCalledWith('/api/daily/admin/tasks/newapi-rplay/run', {
      force: false,
    })
  })

  it('概览跳转只展示匹配的任务，失败日志使用独立的结果筛选', async () => {
    await mount(true, [
      {
        ...base,
        id: 'failed',
        name: '失败任务',
        todayCompleted: false,
        ranToday: true,
        lastRun: {
          id: 1,
          success: false,
          status: 'failed',
          detail: '凭据已过期',
          durationMs: 50,
          createdAt: '2026-12-24T01:17:00.000Z',
        },
      },
      { ...base, id: 'paused', name: '暂停任务', enabled: false },
      { ...base, id: 'weekend', name: '周末休息', scheduledToday: false, todayCompleted: false },
    ])
    expect(root.querySelector('.task-summary')?.textContent?.replace(/\s/g, '')).toContain(
      '今日已完成1/3今日待完成2',
    )
    root.querySelector<HTMLButtonElement>('.summary-item.failed')!.click()
    await flush()
    expect(root.querySelectorAll('.task-row')).toHaveLength(1)
    expect(root.querySelector('.task-row')?.textContent).toContain('凭据已过期')
    expect(root.querySelector('.task-row')?.textContent).toContain('重试')
    api.get.mockResolvedValueOnce({ data: { total: 0, items: [] } })
    button(root, '查看失败日志').click()
    await flush()
    expect(api.get).toHaveBeenLastCalledWith(
      expect.stringContaining('result=failed'),
      expect.anything(),
    )
    button(root, '任务列表').click()
    await flush()
    expect(root.querySelectorAll('.task-row')).toHaveLength(1)
  })

  it('批量补跑可取消，确认后只提交一次并展示整轮结果', async () => {
    const candidate = { ...base, todayCompleted: false }
    await mount(true, [
      { ...candidate, id: 'new', name: '新站点' },
      { ...candidate, id: 'worker', executor: 'worker' },
      { ...candidate, id: 'stock-digest', executor: 'global', requiresCredentials: false },
      { ...candidate, id: 'busy', running: true },
      { ...candidate, id: 'paused', enabled: false },
      { ...candidate, id: 'weekend', scheduledToday: false },
    ])
    confirm.mockResolvedValueOnce(false)
    button(root, '补跑 2 项').click()
    await flush()
    expect(confirm).toHaveBeenCalledWith(
      expect.stringContaining('WorkBuddy 派猫旅行（仅检查奖励）、新站点'),
    )
    expect(api.post).not.toHaveBeenCalled()
    let finish!: () => void
    api.post.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = () =>
          resolve({
            data: {
              success: false,
              results: [
                { task: 'workbuddy-travel', status: 'failed', summary: '超时' },
                { task: 'new', status: 'success', summary: '已完成' },
              ],
            },
          })
      }),
    )
    button(root, '补跑 2 项').click()
    await flush()
    expect(api.post).toHaveBeenCalledTimes(1)
    expect(api.post).toHaveBeenCalledWith('/api/daily/admin/tasks/catch-up', {
      tasks: [{ id: 'workbuddy-travel', collectOnly: true }, { id: 'new' }],
    })
    expect(button(root, '补跑中').disabled).toBe(true)
    expect(button(root, '重新执行').disabled).toBe(true)
    finish()
    await flush()
    expect(api.post).toHaveBeenCalledTimes(1)
    expect(root.querySelector('.toast.error')?.textContent).toContain('完成 1 项，失败 1 项')
    expect(api.get).toHaveBeenCalledTimes(2)
  })

  it('批量请求失败后刷新任务状态并解除锁定，不自动重发', async () => {
    await mount()
    api.post.mockRejectedValueOnce(new Error('网络超时'))
    button(root, '补跑 1 项').click()
    await flush()
    expect(root.querySelector('.toast.error')?.textContent).toContain('网络超时')
    expect(button(root, '补跑 1 项').disabled).toBe(false)
    expect(api.post).toHaveBeenCalledTimes(1)
    expect(api.get).toHaveBeenCalledTimes(2)
  })

  it('手动重发日报和重新执行已完成任务保留确认，取消时不提交', async () => {
    const rows = await mount(true, [
      { ...base, id: 'stock-digest', executor: 'global', requiresCredentials: false },
    ])
    confirm.mockResolvedValue(false)
    button(rows[0]!, '重新执行').click()
    await flush()
    button(rows[3]!, '重新执行').click()
    await flush()
    expect(confirm).toHaveBeenCalledTimes(2)
    expect(confirm).toHaveBeenLastCalledWith(expect.stringContaining('再次发送邮件'))
    expect(api.post).not.toHaveBeenCalled()
  })
})
