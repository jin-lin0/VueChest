// @vitest-environment happy-dom
import { EditorView } from '@codemirror/view'
import { history, undo } from '@codemirror/commands'
import { afterEach, expect, it } from 'vitest'
import { insertSourceDocumentLink } from '../markdown-document-link'

let view: EditorView
afterEach(() => view.destroy())

it('Markdown 模式在原光标处插入转义后的文档标题，可一次撤销', async () => {
  view = new EditorView({
    parent: document.body,
    doc: '见。',
    selection: { anchor: 1 },
    extensions: [history()],
  })
  await insertSourceDocumentLink(view, async () => ({
    title: '[a] *b* | c',
    href: '/docs?doc=spec',
  }))
  expect(view.state.doc.toString()).toBe('见[\\[a\\] \\*b\\* \\| c](/docs?doc=spec)。')
  expect(view.state.selection.main.head).toBe(view.state.doc.length - 1)
  expect(undo(view)).toBe(true)
  expect(view.state.doc.toString()).toBe('见。')
})

it('Markdown 模式保留自定义的链接文字，取消后选区不丢失', async () => {
  view = new EditorView({
    parent: document.body,
    doc: '查看这篇文章。',
    selection: { anchor: 2, head: 6 },
  })
  await insertSourceDocumentLink(view, async () => undefined)
  expect(view.state.doc.toString()).toBe('查看这篇文章。')
  await insertSourceDocumentLink(view, async () => ({ title: '指南', href: '/docs?doc=guide' }))
  expect(view.state.doc.toString()).toBe('查看[这篇文章](/docs?doc=guide)。')
})

it('不把跨行选区合并成链接', async () => {
  view = new EditorView({ parent: document.body, doc: '甲\n乙', selection: { anchor: 0, head: 3 } })
  expect(
    await insertSourceDocumentLink(view, async () => ({ title: '指南', href: '/docs?doc=guide' })),
  ).toBe(false)
  expect(view.state.doc.toString()).toBe('甲\n乙')
})
