// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApp, h, nextTick, ref, type App } from 'vue'
import SplitPane from '../SplitPane.vue'

let app: App
afterEach(() => app.unmount())

function mountSplit() {
  const root = document.createElement('div')
  const mode = ref<'left' | 'split' | 'right'>('split')
  app = createApp({
    render: () =>
      h(
        SplitPane,
        { label: '调整字幕区宽度', mode: mode.value, min: 35, max: 63 },
        { left: () => h('input'), right: () => h('textarea') },
      ),
  })
  app.mount(root)
  const separator = () => root.querySelector<HTMLElement>('[role="separator"]')
  const handle = separator()!
  const container = handle.parentElement!
  Object.defineProperty(container, 'clientWidth', { value: 1016, configurable: true })
  Object.defineProperty(handle, 'offsetWidth', { value: 16 })
  handle.setPointerCapture = vi.fn()
  const pointer = async (type: string, clientX: number, pointerId = 1) => {
    handle.dispatchEvent(new PointerEvent(type, { pointerId, clientX, isPrimary: true, button: 0 }))
    await nextTick()
  }
  const key = async (key: string) => {
    handle.dispatchEvent(new KeyboardEvent('keydown', { key }))
    await nextTick()
  }
  const value = () => Number(separator()?.getAttribute('aria-valuenow'))
  return { root, mode, handle, container, separator, pointer, key, value }
}

describe('SplitPane', () => {
  it('从按下位置计算位移，不受拖动中布局变化影响，越界时保持在上下限', async () => {
    const { handle, container, pointer, value } = mountSplit()
    await pointer('pointerdown', 610)
    expect(handle.setPointerCapture).toHaveBeenCalledWith(1)
    await pointer('pointermove', 660)
    expect(value()).toBe(55)
    Object.defineProperty(container, 'clientWidth', { value: 800 })
    await pointer('pointermove', 710)
    expect(value()).toBe(60)
    await pointer('pointermove', 1000)
    expect(value()).toBe(63)
    await pointer('pointermove', 0)
    expect(value()).toBe(35)
    await pointer('pointermove', 610)
    expect(value()).toBe(50)
  })

  it.each(['pointerup', 'pointercancel', 'lostpointercapture'])(
    '忽略其他指针并在 %s 时结束拖动',
    async (event) => {
      const { pointer, value } = mountSplit()
      await pointer('pointerdown', 500)
      await pointer('pointermove', 350, 2)
      expect(value()).toBe(50)
      await pointer('pointermove', 520)
      await pointer(event, 520)
      await pointer('pointermove', 590)
      expect(value()).toBe(52)
    },
  )

  it('支持键盘调宽和双击等分，切换单栏时保留比例与两侧内容', async () => {
    const { root, mode, handle, separator, key, value } = mountSplit()
    await key('Home')
    expect(value()).toBe(35)
    await key('ArrowRight')
    expect(value()).toBe(36)
    await key('End')
    await key('ArrowLeft')
    expect(value()).toBe(62)
    const input = root.querySelector('input')!
    const textarea = root.querySelector('textarea')!
    mode.value = 'left'
    await nextTick()
    expect(separator()).toBeNull()
    expect(textarea.parentElement!.style.display).toBe('none')
    mode.value = 'right'
    await nextTick()
    expect(input.parentElement!.style.display).toBe('none')
    mode.value = 'split'
    await nextTick()
    expect(root.querySelector('input')).toBe(input)
    expect(root.querySelector('textarea')).toBe(textarea)
    expect(value()).toBe(62)
    expect(separator()).not.toBe(handle)
    separator()!.dispatchEvent(new MouseEvent('dblclick'))
    await nextTick()
    expect(value()).toBe(50)
  })
})
