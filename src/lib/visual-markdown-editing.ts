import { lift } from '@milkdown/kit/prose/commands'
import { isHistoryTransaction } from '@milkdown/kit/prose/history'
import type { Mark } from '@milkdown/kit/prose/model'
import { liftListItem, sinkListItem } from '@milkdown/kit/prose/schema-list'
import {
  Plugin,
  Selection,
  TextSelection,
  type Command,
  type EditorState,
} from '@milkdown/kit/prose/state'
import type { EditorView } from '@milkdown/kit/prose/view'
import type { PickDocument } from './markdown-document-link'
import { $prose, $shortcut } from '@milkdown/kit/utils'

export async function insertVisualDocumentLink(view: EditorView, pick: PickDocument) {
  const { doc, selection, schema } = view.state
  const { from, to, $from, $to } = selection
  const link = schema.marks.link
  if (
    !(selection instanceof TextSelection) ||
    !$from.sameParent($to) ||
    $from.parent.type.spec.code ||
    !$from.parent.type.allowsMarkType(link)
  )
    return false

  const target = await pick()
  if (view.isDestroyed || !view.editable || view.state.doc !== doc) return true
  if (target) {
    const mark = link.create({ href: target.href })
    const tr = view.state.tr
    if (selection.empty) {
      tr.insert(from, schema.text(target.title, mark.addToSet($from.marks())))
    } else {
      // 直接给选区加链接，保留已经存在的粗体等行内样式。
      tr.addMark(from, to, mark)
    }
    const end = selection.empty ? from + target.title.length : to
    tr.setSelection(TextSelection.create(tr.doc, end)).removeStoredMark(link)
    view.dispatch(tr.scrollIntoView())
  }
  view.focus()
  return true
}

// Milkdown 的行内代码默认在末尾退出。仅延续用户主动开启的输入状态，
// 不改变光标移到已有代码末尾时继续输入正文的行为。
function storedCode(state: EditorState) {
  return state.storedMarks?.find((mark) => mark.type.name === 'inlineCode')
}

function keepInlineCode() {
  let composingCode: Mark | undefined

  return new Plugin({
    props: {
      handleDOMEvents: {
        compositionstart(view) {
          composingCode = storedCode(view.state)
        },
        compositionend(view) {
          const code = composingCode
          composingCode = undefined
          const { state } = view
          if (!code || !state.selection.empty || state.storedMarks) return
          // ProseMirror 在 DOM 事件处理结束后才退出组词，此前设置 storedMarks 会打断输入法。
          queueMicrotask(() => {
            if (view.isDestroyed || view.composing || view.state !== state) return
            view.dispatch(state.tr.setStoredMarks([code]))
          })
        },
      },
      handleTextInput(view, from, _to, text, defaultTr) {
        const code = view.composing ? composingCode : storedCode(view.state)
        if (!code) return false
        // 保留浏览器的候选词替换与选区，跳过空格触发的 Markdown 输入规则。
        const tr = defaultTr()
        if (view.composing) tr.addMark(from, from + text.length, code)
        view.dispatch(tr)
        return true
      },
    },
    appendTransaction(transactions, before, after) {
      const code = storedCode(before)
      if (!code || composingCode || after.storedMarks) return
      if (!transactions.some((tr) => tr.docChanged) || transactions.some(isHistoryTransaction))
        return

      const { empty, $from } = after.selection
      const prev = before.selection.$from
      if (!empty || $from.start() !== prev.start()) return
      const typed =
        $from.pos > prev.pos && $from.nodeBefore?.isText && code.isInSet($from.nodeBefore.marks)
      // 退格删掉最后一个代码字符后也允许重输，但不能延续到前面的正文。
      const erased =
        $from.pos < prev.pos &&
        prev.nodeBefore?.isText &&
        code.isInSet(prev.nodeBefore.marks) &&
        $from.pos >= prev.pos - prev.nodeBefore.nodeSize
      if (typed || erased) return after.tr.setStoredMarks([code])
    },
  })
}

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

const indentOrderedItemAsBullet: Command = (state, dispatch) => {
  if (!(state.selection instanceof TextSelection)) return false
  const { $from, $to } = state.selection
  const { bullet_list: bullet, list_item: item, ordered_list: ordered } = state.schema.nodes
  if ($from.node(-1).type !== item) return false

  const range = $from.blockRange($to, (node) => node.firstChild?.type === item)
  if (!range || range.parent.type !== ordered || range.startIndex === 0) return false

  // sinkListItem 会自动并入已有的有序子列表，沿用它的编号。
  const sibling = range.parent.child(range.startIndex - 1)
  if (sibling.type !== item || sibling.lastChild?.type === ordered) return false
  if (!dispatch) return true

  return sinkListItem(item)(state, (tr) => {
    // 用整组选中项的起点定位新列表，选区端点可能在更深的子列表中。
    const $start = tr.doc.resolve(tr.mapping.map(range.start))
    const listPos = $start.before()
    tr.setNodeMarkup(listPos, bullet, { marker: '-' })
    // 只同步移入项的标记，保留各项下原有的嵌套列表。
    $start.parent.forEach((child, offset) => {
      tr.setNodeMarkup($start.pos + offset, undefined, {
        ...child.attrs,
        listType: 'bullet',
        label: '•',
      })
    })
    // 合并后沿用前一项的无序列表标记，后续 Tab 可继续缩进。
    if (sibling.lastChild?.type === bullet) tr.join(listPos)
    dispatch(tr.scrollIntoView())
  })
}

export function visualMarkdownEditing() {
  return [
    $prose(keepInlineCode),
    $shortcut(() => ({
      // 先于 Milkdown 默认的向前合并处理列表行首的退格。
      Backspace: { key: 'Backspace', priority: 100, onRun: () => outdentListItem },
      // 先于默认的缩进处理有序列表里的 Tab。
      Tab: { key: 'Tab', priority: 100, onRun: () => indentOrderedItemAsBullet },
      'Mod-]': { key: 'Mod-]', priority: 100, onRun: () => indentOrderedItemAsBullet },
    })),
  ]
}
