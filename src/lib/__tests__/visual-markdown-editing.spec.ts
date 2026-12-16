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

function placeCaret(editor: Editor, text: string, offset = 0) {
  const view = editor.ctx.get(editorViewCtx)
  let start = -1
  view.state.doc.descendants((node, pos) => {
    if (node.type.name === 'paragraph' && node.textContent === text) start = pos + 1
  })
  expect(start).toBeGreaterThan(0)
  view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, start + offset)))
}

function pressKey(editor: Editor, key: string) {
  const view = editor.ctx.get(editorViewCtx)
  const event = new KeyboardEvent('keydown', {
    key,
    bubbles: true,
    cancelable: true,
  })
  view.dom.dispatchEvent(event)
  expect(event.defaultPrevented).toBe(true)
  return view.state
}

function backspaceAtStart(editor: Editor, text: string) {
  placeCaret(editor, text)
  return pressKey(editor, 'Backspace')
}

it.each([
  ['- parent\n  - child\n  - sibling\n- after', 1],
  ['3. parent\n   1. child\n   2. sibling\n4. after', 1],
  ['- outer\n  - parent\n    - child\n  - sibling\n- after', 1],
  ['- parent\n\n  continuation\n- after', 1],
  ['- outer\n  - parent\n  - sibling\n- after', 2],
  ['3. outer\n   1. parent\n   2. sibling\n4. after', 2],
])('回车新增空项后退格，保留下一行原来的缩进 %s', async (markdown, presses) => {
  const editor = await createEditor(markdown)
  try {
    placeCaret(editor, 'parent', 'parent'.length)
    const before = editor.ctx.get(editorViewCtx).state
    const split = pressKey(editor, 'Enter')
    expect(split.selection.$from.parent.content.size).toBe(0)
    if (presses === 2) {
      const lifted = pressKey(editor, 'Backspace')
      expect(lifted.selection.$from.depth).toBe(split.selection.$from.depth - 2)
    }
    const after = pressKey(editor, 'Backspace')
    expect(after.doc.toJSON()).toEqual(before.doc.toJSON())
    expect(after.selection.from).toBe(before.selection.from)
    expect(editor.action(getMarkdown()).trim()).toBe(markdown)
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
    const { doc, selection } = backspaceAtStart(editor, 'second')
    expect(doc.content.content.map((node) => node.type.name)).toEqual(expected)
    expect(doc.textContent).toBe('firstsecondthird')
    expect(selection.$from.parent.textContent).toBe('second')
    expect(selection.$from.parentOffset).toBe(0)
    if (expected.length === 1) expect(doc.firstChild?.childCount).toBe(3)
  } finally {
    await editor.destroy()
  }
})

it.each([
  ['1. a\n2. b\n3. c', '1. a\n\nb\n\n2. c'],
  ['3. a\n4. b\n5. c', '3. a\n\nb\n\n4. c'],
  ['3) a\n4) x\n5) b\n6) c\n7) d', '3) a\n4) x\n\nb\n\n5) c\n6) d'],
  ['1. a\n2. b\n   - child\n3. c', '1. a\n\nb\n\n- child\n\n2. c'],
])('有序列表中间项退出后，后半段接着编号 %s', async (markdown, expected) => {
  const editor = await createEditor(markdown)
  try {
    backspaceAtStart(editor, 'b')
    expect(editor.action(getMarkdown()).trim()).toBe(expected)
  } finally {
    await editor.destroy()
  }
})

it('空列表项也能退格退出列表，光标留在空段落', async () => {
  const editor = await createEditor('1. a\n2.\n3. c')
  try {
    const { doc, selection } = backspaceAtStart(editor, '')
    expect(doc.child(1).type.name).toBe('paragraph')
    expect(selection.$from.parent).toBe(doc.child(1))
    expect(doc.child(2).attrs.order).toBe(2)
    expect(doc.child(2).firstChild?.attrs.label).toBe('2.')
  } finally {
    await editor.destroy()
  }
})
