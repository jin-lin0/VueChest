// @vitest-environment happy-dom
import { commandsCtx, defaultValueCtx, Editor, editorViewCtx } from '@milkdown/kit/core'
import { commonmark, toggleInlineCodeCommand } from '@milkdown/kit/preset/commonmark'
import { TextSelection } from '@milkdown/kit/prose/state'
import { getMarkdown } from '@milkdown/kit/utils'
import { expect, it } from 'vitest'
import { visualMarkdownEditing } from '../visual-markdown-editing'

function createEditor(markdown = '') {
  return Editor.make()
    .config((ctx) => {
      ctx.set(defaultValueCtx, markdown)
    })
    .use(commonmark)
    .use(visualMarkdownEditing())
    .create()
}

it('显式开启行内代码后连续输入，再次切换或移走光标后继续输入正文', async () => {
  const editor = await createEditor()
  try {
    const view = editor.ctx.get(editorViewCtx)
    const toggle = () => editor.ctx.get(commandsCtx).call(toggleInlineCodeCommand.key)
    const type = (text: string) => {
      for (const char of text) view.dispatch(view.state.tr.insertText(char))
    }
    const select = (from: number, to = from) =>
      view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, from, to)))

    type('前')
    toggle()
    type('abc')
    toggle()
    type('后')
    expect(editor.action(getMarkdown()).trim()).toBe('前`abc`后')

    toggle()
    type('xy')
    select(1)
    select(view.state.doc.content.size - 1)
    type('尾')
    expect(editor.action(getMarkdown()).trim()).toBe('前`abc`后`xy`尾')

    select(2, 5)
    toggle()
    expect(editor.action(getMarkdown()).trim()).toBe('前abc后`xy`尾')
  } finally {
    await editor.destroy()
  }
})

it.each([
  ['- first\n- second\n- third', ['bullet_list', 'paragraph', 'bullet_list']],
  ['1. first\n2. second\n3. third', ['ordered_list', 'paragraph', 'ordered_list']],
  ['- first\n\n  second\n- third', ['bullet_list', 'paragraph', 'bullet_list']],
  ['- first\n  - second\n- third', ['bullet_list']],
])('列表行首退格只减少当前项的一级缩进 %s', async (markdown, expected) => {
  const editor = await createEditor(markdown)
  try {
    const view = editor.ctx.get(editorViewCtx)
    let start = -1
    view.state.doc.descendants((node, pos) => {
      if (node.text === 'second') start = pos
    })
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, start)))
    const event = new KeyboardEvent('keydown', {
      key: 'Backspace',
      bubbles: true,
      cancelable: true,
    })
    view.dom.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(true)
    const { doc, selection } = view.state
    expect(doc.content.content.map((node) => node.type.name)).toEqual(expected)
    expect(doc.textContent).toBe('firstsecondthird')
    expect(selection.$from.parent.textContent).toBe('second')
    expect(selection.$from.parentOffset).toBe(0)
    if (expected.length === 1) expect(doc.firstChild?.childCount).toBe(3)
  } finally {
    await editor.destroy()
  }
})
