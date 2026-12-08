import { marked, Renderer } from 'marked'

function renderForComparison(markdown: string) {
  const renderer = new Renderer()
  let insideStrong = false

  // 部分相邻的加粗标记会被 marked 渲染成嵌套的 <strong>。同一范围的重复加粗不影响排版。
  renderer.strong = function ({ tokens }) {
    if (insideStrong) return this.parser.parseInline(tokens)
    insideStrong = true
    const content = this.parser.parseInline(tokens)
    insideStrong = false
    return `<strong>${content}</strong>`
  }

  return marked.parse(markdown, { renderer, async: false, gfm: true, breaks: true }).trim()
}

export function isVisualMarkdownEquivalent(source: string, converted: string) {
  return source === converted || renderForComparison(source) === renderForComparison(converted)
}
