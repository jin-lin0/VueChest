// @vitest-environment happy-dom
import { history, undo } from '@codemirror/commands'
import { languages } from '@codemirror/language-data'
import { StateEffect } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { afterEach, expect, it, vi } from 'vitest'
import { handleEditorShortcut } from '../editor-shortcut'

const save = vi.fn()
let view: EditorView
function mount(doc: string, name = 'javascript') {
  const parent = document.createElement('div')
  document.body.appendChild(parent)
  parent.dataset.codeLanguage = name
  parent.addEventListener('keydown', (event) => handleEditorShortcut(event, save), true)
  view = new EditorView({ parent, doc, extensions: [history()] })
  view.focus()
  return parent
}

function press(target: HTMLElement, options: KeyboardEventInit = { metaKey: true }) {
  const event = new KeyboardEvent('keydown', {
    key: 's',
    bubbles: true,
    cancelable: true,
    ...options,
  })
  target.dispatchEvent(event)
  return event.defaultPrevented
}

afterEach(() => {
  view.destroy()
  document.body.replaceChildren()
  save.mockClear()
})

it('代码框内只格式化，支持单次撤销，框外保留保存快捷键', async () => {
  const source = 'function fn(x){return x+1}'
  const parent = mount(source)
  expect(press(view.contentDOM)).toBe(true)
  await vi.waitFor(() =>
    expect(view.state.doc.toString()).toBe('function fn(x) {\n  return x + 1\n}'),
  )
  expect(save).not.toHaveBeenCalled()
  undo(view)
  expect(view.state.doc.toString()).toBe(source)
  expect(press(parent)).toBe(true)
  expect(save).toHaveBeenCalledTimes(1)
})

it('Ctrl+S 按表达式格式化调用用例，保留对象字面量', async () => {
  const parent = mount('{x:1,y:2}')
  parent.dataset.codeExpression = ''
  expect(press(view.contentDOM, { ctrlKey: true })).toBe(true)
  await vi.waitFor(() => expect(view.state.doc.toString()).toBe('{ x: 1, y: 2 }'))
  expect(save).not.toHaveBeenCalled()
})

it('Markdown 只格式化光标所在的代码块，正文仍然保存', async () => {
  const markdown = await languages.find((item) => item.name === 'Markdown')!.load()
  const source = '正文\n\n```ts\nconst n:number=1\n```\n\n```js\nlet x=1\n```'
  const parent = mount(source, 'markdown')
  parent.className = 'markdown-source'
  view.dispatch({
    effects: StateEffect.appendConfig.of(markdown),
    selection: { anchor: source.indexOf('n:') },
  })
  press(view.contentDOM)
  await vi.waitFor(() =>
    expect(view.state.doc.toString()).toBe(source.replace('n:number=1', 'n: number = 1')),
  )
  expect(save).not.toHaveBeenCalled()
  view.dispatch({ selection: { anchor: 1 } })
  press(view.contentDOM)
  expect(save).toHaveBeenCalledTimes(1)
})

it('不覆盖格式化期间的新输入，也不把组合输入、重复按键或其他快捷键当作保存', async () => {
  mount('const a=1')
  expect(press(view.contentDOM, { metaKey: true, isComposing: true })).toBe(false)
  expect(press(view.contentDOM, { metaKey: true, shiftKey: true })).toBe(false)
  expect(press(view.contentDOM, { metaKey: true, repeat: true })).toBe(true)
  press(view.contentDOM)
  view.dispatch({ changes: { from: view.state.doc.length, insert: '2' } })
  await vi.dynamicImportSettled()
  expect(view.state.doc.toString()).toBe('const a=12')
  expect(save).not.toHaveBeenCalled()
})
