import { searchEntries } from './catalog'
import { searchOperations } from './operations'
import { encodePipeline } from './pipelineLink'

export function searchToolShortcuts(query: string) {
  const text = query.trim()
  if (!text) return []
  const normalize = (s: string) => s.toLowerCase().replace(/\s+/g, '')
  const term = normalize(text)
  const tools = searchEntries(text, false).map(({ id, name, tool }) => ({
    id: 'tool-' + id,
    label: tool.views.find((view) => view.id === id && normalize(view.label) === term)?.label ?? name,
    icon: tool.icon,
    description: tool.group,
    route: '/dev-toolbox?tool=' + id,
  }))
  const operations = searchOperations(text, []).map(({ value, label, group }) => ({
    id: 'operation-' + value,
    label,
    icon: undefined,
    description: '文本转换 · ' + group,
    route: '/dev-toolbox?tool=text-transform&p=' + encodePipeline([{ id: value, operation: value }]),
  }))
  const score = (label: string) => {
    const name = normalize(label)
    return name === term ? 3 : name.startsWith(term) ? 2 : name.includes(term) ? 1 : 0
  }
  return [...tools, ...operations].sort((a, b) => score(b.label) - score(a.label))
}
