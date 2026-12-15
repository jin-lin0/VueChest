import { isolateHistory } from '@codemirror/commands'
import { ensureSyntaxTree, language } from '@codemirror/language'
import type { EditorState } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import type { Plugin } from 'prettier'
import { useToast } from '@/composables/useToast'

const parsers = new Map([
  ['javascript', 'babel'],
  ['js', 'babel'],
  ['jsx', 'babel'],
  ['typescript', 'babel-ts'],
  ['ts', 'babel-ts'],
  ['tsx', 'babel-ts'],
  ['json', 'json'],
  ['css', 'css'],
  ['html', 'html'],
  ['vue', 'vue'],
])

interface CodeRange {
  parts: readonly { from: number; to: number }[]
  parser?: string
}

// Markdown 源码的正文和代码共用一个 CodeMirror，只改光标所在的围栏代码块。
function fencedCode(state: EditorState): CodeRange | null {
  const { doc, selection } = state
  const head = selection.main.head
  const tree = ensureSyntaxTree(state, head, 50)
  if (!tree) return { parts: [] }
  let node = tree.resolve(head, 1)
  if (node.name === 'Document') node = tree.resolve(head, -1)
  while (node.parent && node.name !== 'FencedCode') node = node.parent
  if (node.name !== 'FencedCode') return null

  const info = node.getChild('CodeInfo')
  const name = info ? doc.sliceString(info.from, info.to).split(/\s/)[0] : ''
  return { parts: node.getChildren('CodeText'), parser: parsers.get(name.toLowerCase()) }
}

function activeCode(view: EditorView): CodeRange | null {
  const field = view.dom.closest<HTMLElement>('[data-code-language]')
  const name = field?.dataset.codeLanguage ?? view.state.facet(language)?.name ?? ''
  if (name === 'markdown' && view.dom.closest('.markdown-source')) return fencedCode(view.state)
  // 调用表达式可以是对象字面量，不能按语句解析或补分号。
  const parser = field?.hasAttribute('data-code-expression')
    ? '__js_expression'
    : parsers.get(name.toLowerCase())
  return { parts: [{ from: 0, to: view.state.doc.length }], parser }
}

async function formatCode(view: EditorView, { parts, parser }: CodeRange) {
  if (!parts.length || view.state.readOnly) return
  const { doc, selection } = view.state
  const from = parts[0].from
  const to = parts[parts.length - 1].to
  // 列表和引用里的代码会被 Markdown 前缀分隔，格式化后再补回前缀。
  const indent = doc.sliceString(doc.lineAt(from).from, from)
  const source = parts.map((part) => doc.sliceString(part.from, part.to)).join('')
  if (!source.trim()) return
  const { addToast } = useToast()
  if (!parser) {
    addToast('info', '暂不支持该语言的格式化')
    return
  }

  try {
    const html = parser === 'html' || parser === 'vue'
    const [prettier, plugins] = await Promise.all([
      import('prettier/standalone'),
      Promise.all([
        import('prettier/plugins/babel'),
        import('prettier/plugins/estree'),
        ...(html ? [import('prettier/plugins/html')] : []),
        ...(html || parser === 'css' ? [import('prettier/plugins/postcss')] : []),
      ]),
    ])
    const { formatted, cursorOffset } = await prettier.formatWithCursor(source, {
      parser,
      plugins: plugins as Plugin[],
      cursorOffset: parts.reduce(
        (offset, part) => offset + Math.max(0, Math.min(selection.main.head, part.to) - part.from),
        0,
      ),
      semi: false,
      singleQuote: true,
      printWidth: 100,
    })
    if (
      !view.hasFocus ||
      view.state.readOnly ||
      view.state.doc !== doc ||
      !view.state.selection.eq(selection)
    )
      return
    const text = formatted.trimEnd()
    const insert = text.replace(/\n/g, '\n' + indent)
    if (insert === source) return
    const cursor = text.slice(0, cursorOffset).replace(/\n/g, '\n' + indent).length
    view.dispatch({
      changes: { from, to, insert },
      selection: { anchor: from + cursor },
      annotations: isolateHistory.of('full'),
      scrollIntoView: true,
    })
  } catch {
    if (view.hasFocus && view.state.doc === doc) addToast('warning', '代码格式化失败')
  }
}

export function handleEditorShortcut(event: KeyboardEvent, save?: () => void) {
  if (
    !(event.metaKey || event.ctrlKey) ||
    event.altKey ||
    event.shiftKey ||
    event.isComposing ||
    event.key.toLowerCase() !== 's'
  )
    return

  event.preventDefault()
  event.stopPropagation()
  if (event.repeat) return
  const content =
    event.target instanceof HTMLElement && event.target.closest<HTMLElement>('.cm-content')
  if (!content) return save?.()
  const view = EditorView.findFromDOM(content)
  if (!view) return
  const code = activeCode(view)
  if (code) void formatCode(view, code)
  else save?.()
}
