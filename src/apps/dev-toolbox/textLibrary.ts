import { ref } from 'vue'
import type { PipelineStep } from './operations'
import type { ScriptRule } from './scriptRules'
import { readRules, executeRule } from './scriptRules'
export interface Preset {
  id: string
  name: string
  steps: PipelineStep[]
}

export interface HistoryItem {
  id: string
  createdAt: number
  input: string
  output: string
  steps: PipelineStep[]
}

export const STORAGE = {
  presets: 'dev-toolbox:pipeline:presets',
  history: 'dev-toolbox:pipeline:history',
  input: 'dev-toolbox:pipeline:input',
  privacy: 'dev-toolbox:pipeline:privacy',
}

function read<T>(key: string): T[] {
  try {
    const entries = JSON.parse(localStorage.getItem(key) || '[]')
    return Array.isArray(entries) ? entries.filter((e) => e && Array.isArray(e.steps)) : []
  } catch {
    return []
  }
}
export const presets = ref<Preset[]>([])
export const history = ref<HistoryItem[]>([])
export const rules = ref<ScriptRule[]>([])
export const privacy = ref(false)
export function loadLibrary() {
  privacy.value = localStorage.getItem(STORAGE.privacy) === '1'
  presets.value = read<Preset>(STORAGE.presets)
  history.value = read<HistoryItem>(STORAGE.history)
  rules.value = readRules()
}
export function runRule(input: string, id: string) {
  const rule = rules.value.find((r) => r.id === id)
  if (!rule) throw Error('JS 规则已删除，请重新选择')
  return executeRule(input, rule.code)
}
export function persistHistory() {
  // 历史有上限，配额不足时优先保留新记录，不影响当前转换结果。
  let keep = history.value.slice(0, 20)
  while (keep.length) {
    try {
      localStorage.setItem(STORAGE.history, JSON.stringify(keep))
      history.value = keep
      return true
    } catch {
      keep = keep.slice(0, -1)
    }
  }
  if (!history.value.length) localStorage.removeItem(STORAGE.history)
  return false
}
