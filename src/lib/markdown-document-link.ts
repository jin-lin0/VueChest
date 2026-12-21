import type { EditorView } from '@codemirror/view'

export interface DocumentLink {
  title: string
  href: string
}

export type PickDocument = () => Promise<DocumentLink | undefined>

// 标题是纯文本。不能让标题中的括号、行内代码或表格分隔符改变 Markdown 结构。
function escapeTitle(title: string) {
  return title.replace(/[\r\n]+/g, ' ').replace(/[\\[\]*_`~<>|&]/g, '\\$&')
}

export async function insertSourceDocumentLink(view: EditorView, pick: PickDocument) {
  const { doc, selection } = view.state
  const { from, to } = selection.main
  if (selection.ranges.length !== 1 || doc.lineAt(from).number !== doc.lineAt(to).number)
    return false
  const link = await pick()
  if (!view.dom.isConnected || view.state.readOnly || view.state.doc !== doc) return true
  if (link) {
    const text = doc.sliceString(from, to)
    const insert = '[' + escapeTitle(text || link.title) + '](' + link.href + ')'
    view.dispatch({
      changes: { from, to, insert },
      selection: { anchor: from + insert.length },
      scrollIntoView: true,
      userEvent: 'input',
    })
  }
  view.focus()
  return true
}
