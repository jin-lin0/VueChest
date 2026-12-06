// @vitest-environment happy-dom
import { afterEach, expect, it, vi } from 'vitest'
import { createApp, h, nextTick, ref, type App } from 'vue'
import CustomPagination from '../CustomPagination.vue'

let app: App
let root: HTMLElement

function mount({ compact = false, disabled = false, applySize = true } = {}) {
  const page = ref(1)
  const size = ref(10)
  const changePage = vi.fn((value: number) => (page.value = value))
  const changeSize = vi.fn((value: number) => {
    if (applySize) size.value = value
  })
  root = document.createElement('div')
  document.body.append(root)
  app = createApp({
    render: () =>
      h(CustomPagination, {
        currentPage: page.value,
        pageSize: size.value,
        pageSizes: [10, 20],
        total: 120,
        compact,
        disabled,
        'onUpdate:currentPage': changePage,
        'onUpdate:pageSize': changeSize,
      }),
  })
  app.mount(root)
  return { page, changePage, changeSize }
}

function button(label: string) {
  return root.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!
}

afterEach(() => {
  app?.unmount()
  document.body.innerHTML = ''
})

it('用有限的页码按钮保留首页、末页和当前页', async () => {
  const { page } = mount()
  expect(button('上一页').disabled).toBe(true)
  expect(button('第 1 页').getAttribute('aria-current')).toBe('page')
  expect(button('第 12 页')).not.toBeNull()
  button('向后跳页').click()
  await nextTick()
  expect(page.value).toBe(6)
  expect(button('第 6 页').getAttribute('aria-current')).toBe('page')
  expect(button('向前跳页')).not.toBeNull()
  button('第 12 页').click()
  await nextTick()
  expect(button('下一页').disabled).toBe(true)
})

it('跳页限制在页码范围内并忽略非数字输入', async () => {
  const { changePage } = mount()
  const input = root.querySelector<HTMLInputElement>('input[aria-label="跳至页码"]')!
  function jump(value: string) {
    input.value = value
    input.dispatchEvent(new Event('input', { bubbles: true }))
    input.form!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
  }
  jump('abc')
  expect(changePage).not.toHaveBeenCalled()
  jump('999')
  await nextTick()
  expect(changePage).toHaveBeenCalledExactlyOnceWith(12)
})

it('使用项目下拉框切换每页条数，页码由调用页面更新', async () => {
  const { changeSize, changePage } = mount()
  root.querySelector<HTMLElement>('[role="combobox"]')!.click()
  await nextTick()
  const option = Array.from(document.querySelectorAll<HTMLElement>('[role="option"]')).find(
    (element) => element.textContent?.includes('20 条/页'),
  )
  expect(option).toBeTruthy()
  option!.click()
  await nextTick()
  expect(changeSize).toHaveBeenCalledExactlyOnceWith(20)
  expect(changePage).not.toHaveBeenCalled()
  expect(button('第 6 页')).not.toBeNull()
})

it('每页条数只随已加载的数据更新', async () => {
  const { changeSize } = mount({ applySize: false })
  const trigger = root.querySelector<HTMLElement>('[role="combobox"]')!
  trigger.click()
  await nextTick()
  const option = Array.from(document.querySelectorAll<HTMLElement>('[role="option"]')).find(
    (element) => element.textContent?.trim() === '20 条/页',
  )
  expect(option).toBeTruthy()
  option!.click()
  await nextTick()
  expect(changeSize).toHaveBeenCalledExactlyOnceWith(20)
  expect(trigger.textContent).toContain('10 条/页')
  expect(button('第 12 页')).not.toBeNull()
})

it('加载中禁止翻页，紧凑布局保留页码', () => {
  const { changePage } = mount({ compact: true, disabled: true })
  expect(root.querySelector('input[aria-label="跳至页码"]')).toBeNull()
  expect(button('第 2 页').disabled).toBe(true)
  button('第 2 页').click()
  expect(changePage).not.toHaveBeenCalled()
})
