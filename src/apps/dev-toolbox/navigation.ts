import { BookMarked, CodeXml, Workflow, type LucideIcon } from '@lucide/vue'
import { entries, resolveEntry, searchEntries, type Entry } from './catalog'
import {
  formatChoices,
  isCustom,
  searchOperations,
  type CustomOperation,
  type FormatDirection,
  type PipelineOperation,
} from './operations'
import type { Preset } from './textLibrary'

export interface SidebarItem {
  id: string
  name: string
  icon: LucideIcon
  detail?: string
  operation?: PipelineOperation
  direction?: FormatDirection
  preset?: string
}

export const operationKey = (value: PipelineOperation, direction?: FormatDirection) =>
  direction ? [value, direction.from, direction.to].join('-').toLowerCase() : value
export const operationId = (value: PipelineOperation, direction?: FormatDirection) =>
  'op:' + operationKey(value, direction)
export const presetId = (id: string) => 'preset:' + id
const normalize = (s: string) => s.toLowerCase().replace(/\s+/g, '')

export function toolItem({ id, name, tool }: Entry): SidebarItem {
  return { id, name, icon: tool.icon, detail: id === tool.id ? undefined : tool.name }
}

export function createNavigation(presets: Preset[], custom: CustomOperation[]) {
  const items = new Map<string, SidebarItem>()
  for (const entry of entries) items.set(entry.id, toolItem(entry))
  for (const { value, label, group, direction } of [
    ...searchOperations('', custom),
    ...formatChoices,
  ]) {
    const id = operationId(value, direction)
    items.set(id, {
      id,
      name: label,
      icon: isCustom(value) ? CodeXml : Workflow,
      detail: group,
      operation: value,
      direction,
    })
  }
  for (const preset of presets) {
    const id = presetId(preset.id)
    items.set(id, {
      id,
      name: preset.name,
      icon: BookMarked,
      detail: '预设 · ' + preset.steps.length + ' 步',
      preset: preset.id,
    })
  }

  function search(raw: string) {
    const query = raw.trim().toLowerCase()
    if (!query) return []
    const terms = query.split(/\s+/)
    const term = normalize(query)
    const matches = presets.filter((p) =>
      terms.every((t) => normalize('预设 ' + p.name).includes(t)),
    )
    const results = [
      ...searchEntries(raw).map((entry) => {
        const item = toolItem(entry)
        const primary = entry.tool.views[0]
        if (
          entry.id === primary.id &&
          normalize(primary.label) === term &&
          item.name !== primary.label
        )
          return { ...item, name: primary.label, detail: item.name }
        return item
      }),
      ...matches.map((p) => items.get(presetId(p.id))!),
      ...searchOperations(raw, custom).map((op) => items.get(operationId(op.value, op.direction))!),
    ]
    const score = (item: SidebarItem) => {
      const name = normalize(item.name)
      if (name === term || item.direction) return 3
      if (name.startsWith(term)) return 2
      if (name.includes(term)) return 1
      return 0
    }
    return results.sort((a, b) => score(b) - score(a))
  }

  function restorePins(ids: string[]) {
    return [...new Set(ids.filter((id) => items.has(id)))]
  }

  function fromRoute(tool: unknown, operation: unknown, preset: unknown) {
    if (tool === 'text-transform') {
      if (typeof preset === 'string') return items.get(presetId(preset))?.id
      if (typeof operation === 'string') return items.get('op:' + operation)?.id
    }
    return resolveEntry(tool)?.id
  }
  return { items, search, restorePins, fromRoute }
}
