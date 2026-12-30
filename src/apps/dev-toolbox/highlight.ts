import hljs from 'highlight.js/lib/core'
import json from 'highlight.js/lib/languages/json'
import javascript from 'highlight.js/lib/languages/javascript'

const highlighter = hljs.newInstance()
highlighter.registerLanguage('json', json)
highlighter.registerLanguage('javascript', javascript)

export function highlight(source: string, language: 'json' | 'javascript') {
  return highlighter.highlight(source, { language }).value
}
