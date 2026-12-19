// @vitest-environment happy-dom
import { computed, effectScope } from 'vue'
import { expect, it, vi } from 'vitest'
import { useListDrag } from '../useListDrag'

it.each([
  { start: 208, inward: 192 },
  { start: 12, inward: 28 },
])('从列表边缘 $start 往内拖不滚动，往回拖时才滚动', ({ start, inward }) => {
  const scope = effectScope()
  const list = document.createElement('div')
  const item = document.createElement('div')
  item.dataset.dragIndex = '0'
  list.append(item)
  list.scrollTop = 50
  list.getBoundingClientRect = () => new DOMRect(0, 0, 200, 220)
  list.setPointerCapture = vi.fn()
  list.hasPointerCapture = () => false
  const { start: begin } = scope.run(() =>
    useListDrag({
      rows: computed(() => ['entry']),
      enabled: computed(() => true),
      scope: () => list,
      key: (row) => row,
      hint: () => undefined,
      submit: vi.fn(),
    }),
  )!
  item.onpointerdown = (event) => begin(event, 0)
  const pointer = (type: string, clientY: number) =>
    new PointerEvent(type, { clientX: 60, clientY, pointerId: 1, isPrimary: true })
  vi.useFakeTimers()
  try {
    item.dispatchEvent(pointer('pointerdown', start))
    window.dispatchEvent(pointer('pointermove', inward))
    vi.advanceTimersToNextFrame()
    expect(list.scrollTop).toBe(50)
    window.dispatchEvent(pointer('pointermove', start))
    vi.advanceTimersToNextFrame()
    expect(Math.sign(list.scrollTop - 50)).toBe(Math.sign(start - inward))
  } finally {
    scope.stop()
    vi.useRealTimers()
  }
})
