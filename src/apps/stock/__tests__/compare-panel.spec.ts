// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest'
import { createApp, nextTick, type App } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { useStockStore } from '@/stores/stock'
import { STORAGE_KEYS } from '@/config/storage-keys'
import { resolveInstrument } from '../model'
import ComparePanel from '../components/ComparePanel.vue'

const storage = vi.hoisted(() => new Map<string, unknown>())
vi.mock('@/lib/storage', () => ({
  getStorage: (key: string, fallback: unknown) => storage.get(key) ?? fallback,
  setStorage: (key: string, value: unknown) => storage.set(key, value),
}))
vi.mock('../components/ResearchLineChart.vue', () => ({ default: { render: () => null } }))
let app: App
afterEach(() => {
  app?.unmount()
  storage.clear()
})

it('恢复上次对比组合并取最后 20 个共同日期，剔除单边缺失的交易日', async () => {
  const pinia = createPinia()
  setActivePinia(pinia)
  const stock = useStockStore(pinia)
  const items = ['sh000001', 'sz000001'].map(resolveInstrument)
  storage.set(STORAGE_KEYS.STOCK_COMPARE, { base: '', items, days: 20 })
  const bars = Array.from({ length: 25 }, (_, index) => ({
    date: '2026-01-' + String(index + 1).padStart(2, '0'),
    open: 100,
    close: 100 + index,
    high: 130,
    low: 90,
    volume: 1000,
  }))
  vi.spyOn(stock, 'fetchCompletedDailyData').mockImplementation(async (code) =>
    code === 'sh000001' ? bars : bars.filter((row) => row.date !== '2026-01-23'),
  )
  const root = document.createElement('div')
  app = createApp(ComparePanel, { addition: null })
  app.use(pinia)
  app.mount(root)
  const selected = root.querySelectorAll<HTMLButtonElement>(
    '.compare-picker button[aria-pressed="true"]',
  )
  expect(selected).toHaveLength(2)
  root.querySelector<HTMLButtonElement>('.panel-heading button')!.click()
  for (let i = 0; i < 12; i++) await nextTick()
  expect(root.textContent).toContain('2026-01-05 至 2026-01-25 · 20 个共同交易日')
  selected[0].click()
  await nextTick()
  expect(root.textContent).not.toContain('共同交易日')
  expect(storage.get(STORAGE_KEYS.STOCK_COMPARE)).toMatchObject({ days: 20, items: [items[1]] })
})
