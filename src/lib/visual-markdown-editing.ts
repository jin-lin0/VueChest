import { lift } from '@milkdown/kit/prose/commands'
import { liftListItem } from '@milkdown/kit/prose/schema-list'
import { Plugin, type Command } from '@milkdown/kit/prose/state'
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

  // 首段连同子列表一起提升；已并入前一项的后续段落只移出当前段落。
  const outdent = $from.index(-1) === 0 ? liftListItem(item) : lift
  return outdent(state, dispatch)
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
