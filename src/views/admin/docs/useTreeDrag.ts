import type { ComputedRef } from 'vue'
import { useListDrag } from '@/composables/useListDrag'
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
  const { drag, start } = useListDrag<TreeRow, DropHint>({
    rows,
    enabled,
    scope: catalog,
    key: (row) => row.item,
    scrollContainer: (list) => list.parentElement,
    hint: (from, to, after) => dropHint(catalog().entry.id, rows.value, from, to, after),
    submit: (hint) => submit(hint.move),
    onHover(source, target) {
      if (
        source.kind === 'document' &&
        target.kind === 'folder' &&
        target.expandable &&
        !target.open
      )
        expand(target.item.id)
    },
  })

  function step(index: number, direction: 1 | -1) {
    if (!enabled.value) return
    const target = adjacentIndex(rows.value, index, direction)
    const hint = dropHint(catalog().entry.id, rows.value, index, target, direction === 1)
    if (hint) submit(hint.move)
  }

  return { drag, start, step }
}
