// @vitest-environment happy-dom
import { commandsCtx, defaultValueCtx, Editor, editorViewCtx } from '@milkdown/kit/core'
import { indent } from '@milkdown/kit/plugin/indent'
import { commonmark, toggleInlineCodeCommand } from '@milkdown/kit/preset/commonmark'
import { TextSelection } from '@milkdown/kit/prose/state'
import { getMarkdown } from '@milkdown/kit/utils'
import { expect, it } from 'vitest'
import { insertVisualDocumentLink, visualMarkdownEditing } from '../visual-markdown-editing'

function createEditor(markdown = '') {
  return Editor.make()
    .config((ctx) => {
      ctx.set(defaultValueCtx, markdown)
    })
    .use(commonmark)
    .use(indent)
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

// 模拟 ProseMirror 从 DOM 接收文本，候选词更新会替换前一段拼音。
function inputText(editor: Editor, text: string, replace = 0) {
  const view = editor.ctx.get(editorViewCtx)
  const to = view.state.selection.to
  const from = to - replace
  const insert = () => {
    const tr = view.state.tr.insertText(text, from, to)
    return view.composing ? tr.setMeta('composition', 1) : tr
  }
  if (!view.someProp('handleTextInput', (handle) => handle(view, from, to, text, insert))) {
    view.dispatch(insert())
  }
}

it('行内代码输入中文时保持组词，确认后可以继续输入或显式退出', async () => {
  const editor = await createEditor()
  try {
    const view = editor.ctx.get(editorViewCtx)
    const toggle = () => editor.ctx.get(commandsCtx).call(toggleInlineCodeCommand.key)
    toggle()
    for (const [initial, rest, word] of [
      ['n', 'i', '你'],
      ['h', 'ao', '好'],
    ] as const) {
      view.dom.dispatchEvent(new Event('compositionstart'))
      inputText(editor, initial)
      expect(view.composing).toBe(true)
      inputText(editor, rest)
      inputText(editor, word, initial.length + rest.length)
      expect(view.composing).toBe(true)
      view.dom.dispatchEvent(new Event('compositionend'))
      await Promise.resolve()
    }
    inputText(editor, ' ')
    inputText(editor, 'x')
    toggle()
    inputText(editor, '后')
    expect(editor.action(getMarkdown()).trim()).toBe('`你好 x`后')
  } finally {
    await editor.destroy()
  }
})

it('退格修正和删空后重输都保持行内代码，移出后不延续', async () => {
  const editor = await createEditor()
  try {
    const view = editor.ctx.get(editorViewCtx)
    const erase = () => {
      const { from } = view.state.selection
      view.dispatch(view.state.tr.delete(from - 1, from))
    }
    inputText(editor, '前')
    editor.ctx.get(commandsCtx).call(toggleInlineCodeCommand.key)
    inputText(editor, 'ab')
    erase()
    inputText(editor, 'c')
    expect(editor.action(getMarkdown()).trim()).toBe('前`ac`')
    erase()
    erase()
    inputText(editor, '改')
    expect(editor.action(getMarkdown()).trim()).toBe('前`改`')
    erase()
    erase()
    inputText(editor, '正文')
    expect(editor.action(getMarkdown()).trim()).toBe('正文')
  } finally {
    await editor.destroy()
  }
})

it('行内代码中的空格不触发 Markdown 列表规则', async () => {
  const editor = await createEditor()
  try {
    editor.ctx.get(commandsCtx).call(toggleInlineCodeCommand.key)
    for (const char of '1. x') inputText(editor, char)
    expect(editor.action(getMarkdown()).trim()).toBe('`1. x`')
  } finally {
    await editor.destroy()
  }
})

function paragraphPosition(editor: Editor, text: string, offset = 0) {
  const view = editor.ctx.get(editorViewCtx)
  let start = -1
  view.state.doc.descendants((node, pos) => {
    if (node.type.name === 'paragraph' && node.textContent === text) start = pos + 1
  })
  expect(start).toBeGreaterThan(0)
  return start + offset
}

function placeCaret(editor: Editor, text: string, offset = 0) {
  const view = editor.ctx.get(editorViewCtx)
  const pos = paragraphPosition(editor, text, offset)
  view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, pos)))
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

it.each([
  ['1. first\n2. second', '1. first\n   - second'],
  ['1. first\n2. second\n3. third', '1. first\n   - second\n2. third'],
  ['- first\n- second', '- first\n  - second'],
  ['1. first\n   1. child\n2. second', '1. first\n   1. child\n   2. second'],
])('Tab 缩进时有序列表的新子列表变成无序列表 %s', async (markdown, expected) => {
  const editor = await createEditor(markdown)
  try {
    placeCaret(editor, 'second', 'second'.length)
    const { doc, selection } = pressKey(editor, 'Tab')
    expect(editor.action(getMarkdown()).trim()).toBe(expected)
    expect(selection.$from.parent.textContent).toBe('second')
    const sublist = doc.nodeAt(0)?.firstChild?.lastChild
    if (markdown === '1. first\n   1. child\n2. second') {
      expect(sublist?.type.name).toBe('ordered_list')
    } else {
      expect(sublist?.type.name).toBe('bullet_list')
      expect(sublist?.firstChild?.attrs.listType).toBe('bullet')
    }
  } finally {
    await editor.destroy()
  }
})

it('逐项缩进并入同一个无序子列表，继续按 Tab 可以再降一级', async () => {
  const editor = await createEditor('1. first\n2. second\n3. third')
  try {
    placeCaret(editor, 'second')
    pressKey(editor, 'Tab')
    placeCaret(editor, 'third', 'third'.length)
    const { doc } = pressKey(editor, 'Tab')
    const parent = doc.firstChild!.firstChild!
    expect(parent.childCount).toBe(2)
    expect(parent.lastChild?.childCount).toBe(2)
    expect(editor.action(getMarkdown()).trim()).toBe('1. first\n   - second\n   - third')

    const nested = pressKey(editor, 'Tab')
    expect(nested.selection.$from.parent.textContent).toBe('third')
    expect(editor.action(getMarkdown()).trim()).toBe('1. first\n   - second\n     - third')
    backspaceAtStart(editor, 'third')
    backspaceAtStart(editor, 'third')
    expect(editor.action(getMarkdown()).trim()).toBe('1. first\n   - second\n2. third')
  } finally {
    await editor.destroy()
  }
})

it.each([
  ['', '   - second\n   - third', 'bullet'],
  ['\n   * child', '   * second\n   * third', 'bullet'],
  ['\n   1. child', '   2. second\n   3. third', 'ordered'],
])('多选缩进保留选区、已有子列表样式和后续编号 %s', async (existing, moved, listType) => {
  const editor = await createEditor(`1. first${existing}\n2. second\n3. third\n4. fourth`)
  try {
    const view = editor.ctx.get(editorViewCtx)
    const anchor = paragraphPosition(editor, 'third', 3)
    const head = paragraphPosition(editor, 'second', 1)
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, anchor, head)))
    const { doc, selection } = pressKey(editor, 'Tab')
    expect(selection.anchor).toBe(paragraphPosition(editor, 'third', 3))
    expect(selection.head).toBe(paragraphPosition(editor, 'second', 1))
    const sublist = doc.firstChild!.firstChild!.lastChild!
    expect(sublist.type.name).toBe(`${listType}_list`)
    sublist.forEach((child) => expect(child.attrs.listType).toBe(listType))
    expect(editor.action(getMarkdown()).trim()).toBe(`1. first${existing}\n${moved}\n2. fourth`)
  } finally {
    await editor.destroy()
  }
})

it('选区从嵌套列表跨到外层下一项时，只转换共同层级的列表项', async () => {
  const editor = await createEditor('1. first\n2. second\n   1. inner\n3. third')
  try {
    const view = editor.ctx.get(editorViewCtx)
    const from = paragraphPosition(editor, 'inner')
    const to = paragraphPosition(editor, 'third', 3)
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, from, to)))
    pressKey(editor, 'Tab')
    expect(editor.action(getMarkdown()).trim()).toBe(
      '1. first\n   - second\n     1. inner\n   - third',
    )
  } finally {
    await editor.destroy()
  }
})

it('缩进出来的无序子项退回后重新接上有序编号', async () => {
  const editor = await createEditor('1. first\n   - second\n3. third')
  try {
    const { selection } = backspaceAtStart(editor, 'second')
    expect(editor.action(getMarkdown()).trim()).toBe('1. first\n2. second\n3. third')
    expect(selection.$from.parent.textContent).toBe('second')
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

it('文档引用使用真实链接，插入后继续输入正文，不延续链接', async () => {
  const editor = await createEditor('见：')
  try {
    const view = editor.ctx.get(editorViewCtx)
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 3)))
    await insertVisualDocumentLink(view, async () => ({
      title: '开发规范',
      href: '/docs?doc=spec',
    }))
    view.dispatch(view.state.tr.insertText('。'))
    expect(editor.action(getMarkdown()).trim()).toBe('见：[开发规范](/docs?doc=spec)。')
  } finally {
    await editor.destroy()
  }
})

it('选中文字引用时沿用选区，取消不改正文，也不把多段重写成链接', async () => {
  const editor = await createEditor('参考这篇文章。\n\n第二段')
  try {
    const view = editor.ctx.get(editorViewCtx)
    const select = (from: number, to: number) =>
      view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, from, to)))
    const pick = async () => ({ title: '目标', href: '/docs?doc=guide' })
    select(1, 10)
    expect(await insertVisualDocumentLink(view, pick)).toBe(false)
    select(3, 7)
    const original = view.state.doc
    await insertVisualDocumentLink(view, async () => undefined)
    expect(view.state.doc).toBe(original)
    await insertVisualDocumentLink(view, pick)
    expect(editor.action(getMarkdown()).trim()).toBe('参考[这篇文章](/docs?doc=guide)。\n\n第二段')
  } finally {
    await editor.destroy()
  }
})
