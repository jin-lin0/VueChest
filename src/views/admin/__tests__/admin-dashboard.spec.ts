// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, nextTick, type App } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import AdminDashboard from '../AdminDashboard.vue'

const get = vi.hoisted(() => vi.fn())
vi.mock('@/lib/request', () => ({ api: { get } }))

const snapshot = {
  totalApps: 35,
  todayNewApps: 2,
  totalQuestions: 280,
  todayNewQuestions: 4,
  totalCategories: 8,
  pendingVersions: 3,
  openReports: 1,
  todayVisits: 30,
  totalVisits: 4012,
  visitTrend: Array.from({ length: 30 }, (_, index) => ({
    date: new Date(Date.UTC(2026, 10, index + 2)).toISOString().slice(0, 10),
    count: index + 1,
  })),
  geo: {
    countries: [{ name: '中国', total: 100 }],
    cities: [{ name: '上海', total: 70 }],
  },
}

let app: App
let root: HTMLElement

async function flush() {
  for (let tick = 0; tick < 6; tick++) await nextTick()
}

async function mount() {
  const placeholder = { render: () => null }
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/admin', component: placeholder },
      { path: '/admin/apps', name: 'admin-apps', component: placeholder },
    ],
  })
  await router.push('/admin')
  root = document.createElement('div')
  document.body.append(root)
  app = createApp(AdminDashboard).use(router)
  app.mount(root)
  await flush()
}

function button(label: string) {
  const match = Array.from(root.querySelectorAll('button')).find(
    (item) => item.textContent?.trim() === label,
  )
  if (!match) throw new Error(`找不到按钮「${label}」`)
  return match
}

beforeEach(() => {
  get.mockReset().mockResolvedValue({ data: snapshot })
})
afterEach(() => {
  app?.unmount()
  root?.remove()
})

describe('后台仪表盘', () => {
  it('展示核心数据和待办，并在本地切换趋势和地域维度', async () => {
    await mount()
    expect(root.textContent).not.toContain('快捷操作')
    expect(root.querySelector('.metrics')?.textContent).toContain('今日新增 4 题 · 8 个分类')
    expect(root.querySelector('.pending-panel')?.textContent).toContain('待处理举报')
    expect(root.querySelector('a.task-link')?.getAttribute('href')).toBe('/admin/apps?view=reviews')
    expect(root.querySelector('.trend-total strong')?.textContent).toBe('189')
    expect(root.querySelectorAll('.daily-table tbody tr')).toHaveLength(7)

    root.querySelector('summary')!.click()
    expect(root.querySelector('details')?.open).toBe(true)
    button('近 30 天').click()
    button('城市').click()
    await flush()

    expect(button('近 30 天').getAttribute('aria-pressed')).toBe('true')
    expect(root.querySelector('.trend-total strong')?.textContent).toBe('465')
    expect(root.querySelectorAll('.daily-table tbody tr')).toHaveLength(30)
    expect(root.querySelector('.region-name')?.textContent).toBe('上海')
    expect(get).toHaveBeenCalledTimes(1)
  })

  it('首次加载失败时允许重试，刷新失败时保留最近成功的数据', async () => {
    get.mockRejectedValueOnce(new Error('暂时无法连接'))
    await mount()
    expect(root.querySelector('[role="alert"]')?.textContent).toContain('仪表盘加载失败')
    expect(root.querySelector('.metrics')).toBeNull()

    button('重试').click()
    await flush()
    expect(root.querySelector('[role="alert"]')).toBeNull()
    expect(root.querySelector('.metric-value')?.textContent?.trim()).toBe('30')

    get.mockRejectedValueOnce(new Error('暂时无法连接'))
    button('刷新').click()
    await flush()
    expect(root.querySelector('[role="alert"]')?.textContent).toContain('数据刷新失败')
    expect(root.querySelector('.metric-value')?.textContent?.trim()).toBe('30')
  })

  it('没有待办时显示空状态，访问地域和趋势也正确处理空数据', async () => {
    get.mockResolvedValueOnce({
      data: {
        ...snapshot,
        pendingVersions: 0,
        openReports: 0,
        todayVisits: 0,
        visitTrend: snapshot.visitTrend.map(({ date }) => ({ date, count: 0 })),
        geo: { countries: [], cities: [] },
      },
    })
    await mount()
    expect(root.textContent).toContain('暂无待处理事项')
    expect(root.textContent).toContain('暂无访问地域数据')
    expect(root.textContent).toContain('所选区间内暂无数据')
    expect(root.querySelector('a.task-link')).toBeNull()
    expect(root.querySelector('.trend-total strong')?.textContent).toBe('0')
  })
})
