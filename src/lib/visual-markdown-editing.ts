import { lift } from '@milkdown/kit/prose/commands'
import { liftListItem } from '@milkdown/kit/prose/schema-list'
import { Plugin, Selection, type Command } from '@milkdown/kit/prose/state'
import { $prose, $shortcut } from '@milkdown/kit/utils'

// Milkdown 的行内代码默认在末尾退出。仅延续用户主动开启的输入状态，
// 不改变光标移到已有代码末尾时继续输入正文的行为。
const keepInlineCode = new Plugin({
  appendTransaction(transactions, before, after) {
    const code = before.storedMarks?.find((mark) => mark.type.name === 'inlineCode')
    if (!code || after.storedMarks || !transactions.some((tr) => tr.docChanged)) return

    const { empty, $from } = after.selection
    if (
      empty &&
      $from.pos > before.selection.from &&
      $from.start() === before.selection.$from.start() &&
      $from.nodeBefore?.isText &&
      code.isInSet($from.nodeBefore.marks)
    ) {
      return after.tr.setStoredMarks([code])
    }
  },
})

const outdentListItem: Command = (state, dispatch) => {
  const { empty, $from } = state.selection
  const item = state.schema.nodes.list_item
  if (
    !empty ||
    $from.parentOffset !== 0 ||
    $from.parent.type.name !== 'paragraph' ||
    $from.node(-1).type !== item
  )
    return false

  // 列表项内的后续段落只移出当前段。
  if ($from.index(-1) > 0) return lift(state, dispatch)

  const list = $from.node(-2)
  const index = $from.index(-2)
  // 回车会把子列表或续段分给新空项。将它们接回上一项，只删除空段落。
  if (index > 0 && $from.parent.content.size === 0 && $from.node(-1).childCount > 1) {
    if (!dispatch) return true
    const tr = state.tr.join($from.before(-1))
    const { $from: $blank } = tr.selection
    tr.delete($blank.before(), $blank.after())
    const $gap = tr.doc.resolve($blank.before())
    tr.setSelection(Selection.near($gap, -1))

    // 嵌套空项退到上一级时会把子列表拆成两段，删除空项时将其接回。
    const { nodeBefore, nodeAfter } = $gap
    if (nodeBefore?.firstChild?.type === item && nodeAfter && nodeBefore.sameMarkup(nodeAfter)) {
      tr.join($gap.pos)
    }
    dispatch(tr.scrollIntoView())
    return true
  }

  const outdent = liftListItem(item)
  const splitsOrderedList =
    list.type === state.schema.nodes.ordered_list &&
    $from.node(-3).type !== item &&
    index > 0 &&
    index < list.childCount - 1
  if (!dispatch || !splitsOrderedList) return outdent(state, dispatch)

  return outdent(state, (tr) => {
    // 提升后，原列表项的内容末尾就是后半段列表的起点。
    const nextList = tr.mapping.map($from.end(-1), -1)
    tr.setNodeAttribute(nextList, 'order', list.attrs.order + index)
    dispatch(tr)
  })
}

export function visualMarkdownEditing() {
  return [
    $prose(() => keepInlineCode),
    $shortcut(() => ({
      // 先于 Milkdown 默认的向前合并处理列表行首的退格。
      Backspace: { key: 'Backspace', priority: 100, onRun: () => outdentListItem },
    })),
  ]
}
