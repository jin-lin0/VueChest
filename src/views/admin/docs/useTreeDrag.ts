import { onScopeDispose, shallowRef, watch, type ComputedRef } from 'vue'
import { adjacentIndex, dropHint, type DropHint, type TreeMove, type TreeRow } from './treeOrder'
import type { DocCatalog } from '@/docs/api'

interface TreeDragOptions {
  rows: ComputedRef<TreeRow[]>
  catalog: () => DocCatalog
  enabled: ComputedRef<boolean>
  expand: (id: string) => void
  submit: (move: TreeMove) => void
}

export function useTreeDrag({ rows, catalog, enabled, expand, submit }: TreeDragOptions) {
  const drag = shallowRef<{ source: TreeRow; x: number; y: number; hint?: DropHint }>()
  let cancel: (() => void) | undefined
  watch([catalog, enabled], () => cancel?.())
  onScopeDispose(() => cancel?.())

  function step(index: number, direction: 1 | -1) {
    if (!enabled.value) return
    const target = adjacentIndex(rows.value, index, direction)
    const hint = dropHint(catalog().entry.id, rows.value, index, target, direction === 1)
    if (hint) submit(hint.move)
  }

  function start(event: PointerEvent, index: number) {
    if (!enabled.value || event.button !== 0 || !event.isPrimary || cancel) return
    const element = event.currentTarget
    if (!(element instanceof Element)) return
    const list = element.closest('ul')
    const scroller = list?.parentElement
    if (!list || !scroller) return
    const source = rows.value[index]
    const controller = new AbortController()
    const options = { signal: controller.signal }
    let frame = 0
    let pressTimer: number | undefined
    let timer: number | undefined
    let hovering: string | undefined

    function hover(folder?: string) {
      if (hovering === folder) return
      window.clearTimeout(timer)
      hovering = folder
      if (folder) timer = window.setTimeout(() => expand(folder), 550)
    }

    function update(x: number, y: number) {
      const el = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-tree-row]')
      const to = el && el.parentElement === list ? Number(el.dataset.treeRow) : -1
      const target = rows.value[to]
      hover(
        source.kind === 'document' && target?.kind === 'folder' && target.expandable && !target.open
          ? target.item.id
          : undefined,
      )
      const box = el?.getBoundingClientRect()
      const from = rows.value.findIndex(
        (row) => row.kind === source.kind && row.item.id === source.item.id,
      )
      // 指向行中部时按拖动方向插入，让相邻两行能直接互换。
      const after = !!box && y > box.top + box.height * (from < to ? 0.4 : 0.6)
      drag.value = { source, x, y, hint: dropHint(catalog().entry.id, rows.value, from, to, after) }
    }

    function scroll() {
      frame = 0
      if (!drag.value || !scroller) return
      const { x, y } = drag.value
      const box = scroller.getBoundingClientRect()
      if (x < box.left || x > box.right || y < box.top || y > box.bottom) return
      const distance = y - box.top < 32 ? -7 : box.bottom - y < 32 ? 7 : 0
      if (!distance) return
      const before = scroller.scrollTop
      scroller.scrollTop += distance
      if (before !== scroller.scrollTop) {
        update(x, y)
        frame = requestAnimationFrame(scroll)
      }
    }

    const stop = () => {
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
        const move = drag.value?.hint?.move
        stop()
        if (move) submit(move)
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
  return { drag, start, step }
}
