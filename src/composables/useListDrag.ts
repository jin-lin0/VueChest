import { onScopeDispose, shallowRef, watch, type ComputedRef } from 'vue'

interface ListDragOptions<Row, Hint> {
  rows: ComputedRef<Row[]>
  enabled: ComputedRef<boolean>
  scope: () => unknown
  key: (row: Row) => unknown
  hint: (from: number, to: number, after: boolean) => Hint | undefined
  submit: (hint: Hint) => void
  onHover?: (source: Row, target: Row) => void
  scrollContainer?: (list: HTMLElement) => HTMLElement | null
}

// 点击保留原行为，超过移动阈值或长按后才接管指针。调用方决定哪些位置允许放置。
export function useListDrag<Row, Hint>(config: ListDragOptions<Row, Hint>) {
  const { rows, enabled } = config
  const drag = shallowRef<{ source: Row; x: number; y: number; hint?: Hint }>()
  let cancel: (() => void) | undefined
  onScopeDispose(() => cancel?.())

  function start(event: PointerEvent, index: number) {
    if (!enabled.value || event.button !== 0 || !event.isPrimary || cancel) return
    const element = event.currentTarget
    if (!(element instanceof Element)) return
    const list = element.closest('[data-drag-index]')?.parentElement
    if (!list) return
    const scroller = config.scrollContainer ? config.scrollContainer(list) : list
    if (!scroller) return
    const source = rows.value[index]
    const controller = new AbortController()
    const options = { signal: controller.signal }
    let frame = 0
    let scrollDirection = 0
    let pressTimer: number | undefined
    let timer: number | undefined
    let hovering: unknown

    function hover(target?: Row) {
      if (!config.onHover) return
      const key = target && config.key(target)
      if (hovering === key) return
      window.clearTimeout(timer)
      hovering = key
      if (target) timer = window.setTimeout(() => config.onHover?.(source, target), 550)
    }

    function update(x: number, y: number) {
      const el = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-drag-index]')
      const to = el && el.parentElement === list ? Number(el.dataset.dragIndex) : -1
      hover(rows.value[to])
      const box = el?.getBoundingClientRect()
      const from = rows.value.findIndex((row) => config.key(row) === config.key(source))
      // 指向行中部时按拖动方向插入，让相邻两行能直接互换。
      const after = !!box && y > box.top + box.height * (from < to ? 0.4 : 0.6)
      drag.value = {
        source,
        x,
        y,
        hint: from < 0 || to < 0 ? undefined : config.hint(from, to, after),
      }
    }

    function scroll() {
      frame = 0
      if (!drag.value || !scroller) return
      const { x, y } = drag.value
      const box = scroller.getBoundingClientRect()
      if (x < box.left || x > box.right || y < box.top || y > box.bottom) return
      const distance = y - box.top < 32 ? -7 : box.bottom - y < 32 ? 7 : 0
      // 从边缘向列表内拖动时，避免反向滚动让落点偏移。
      if (!distance || Math.sign(distance) !== scrollDirection) return
      const before = scroller.scrollTop
      scroller.scrollTop += distance
      if (before !== scroller.scrollTop) {
        update(x, y)
        frame = requestAnimationFrame(scroll)
      }
    }

    const unwatch = watch([config.scope, enabled], () => stop())
    const stop = () => {
      unwatch()
      controller.abort()
      cancelAnimationFrame(frame)
      window.clearTimeout(pressTimer)
      window.clearTimeout(timer)
      if (list.hasPointerCapture(event.pointerId)) list.releasePointerCapture(event.pointerId)
      drag.value = undefined
      cancel = undefined
    }
    cancel = stop
    if (event.pointerType === 'touch') {
      // 短按照常打开，直接滑动滚动目录。长按后才接管触摸移动。
      pressTimer = window.setTimeout(() => {
        list.setPointerCapture(event.pointerId)
        update(event.clientX, event.clientY)
      }, 350)
      list.addEventListener(
        'touchmove',
        (e) => {
          if (e.touches.length !== 1) return stop()
          if (drag.value && e.cancelable) e.preventDefault()
        },
        { ...options, passive: false },
      )
      list.addEventListener('contextmenu', (e) => e.preventDefault(), options)
    }
    window.addEventListener(
      'pointermove',
      (e) => {
        if (e.pointerId !== event.pointerId) return
        if (!drag.value) {
          if (Math.hypot(e.clientX - event.clientX, e.clientY - event.clientY) < 5) return
          if (event.pointerType === 'touch') return stop()
          // 超出点击阈值后再捕获指针，拖动标题不会顺带打开文档。
          list.setPointerCapture(e.pointerId)
        }
        const deltaY = e.clientY - (drag.value?.y ?? event.clientY)
        if (deltaY) scrollDirection = Math.sign(deltaY)
        update(e.clientX, e.clientY)
        if (!frame) frame = requestAnimationFrame(scroll)
      },
      options,
    )
    window.addEventListener(
      'pointerup',
      (e) => {
        if (e.pointerId !== event.pointerId) return
        if (drag.value) update(e.clientX, e.clientY)
        const hint = drag.value?.hint
        stop()
        if (hint !== undefined) config.submit(hint)
      },
      options,
    )
    window.addEventListener('pointercancel', stop, options)
    window.addEventListener('blur', stop, options)
    window.addEventListener(
      'keydown',
      (e) => {
        if (e.key === 'Escape') stop()
      },
      options,
    )
  }
  return { drag, start, cancel: () => cancel?.() }
}
