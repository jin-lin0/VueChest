import { ref } from 'vue'
import type { PipelineStep, CustomOperation } from './operations'
import { STORAGE } from './storage'
export { STORAGE } from './storage'
import { readOperations, executeScript } from './customOperations'
export interface PipelinePlan {
  steps: PipelineStep[]
  stepwise?: boolean
}
export interface Preset extends PipelinePlan {
  id: string
  name: string
}

export interface HistoryItem extends PipelinePlan {
  id: string
  createdAt: number
  input: string
  output: string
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
export const customOperations = ref<CustomOperation[]>([])
export const privacy = ref(false)
export function loadLibrary() {
  privacy.value = localStorage.getItem(STORAGE.privacy) === '1'
  presets.value = read<Preset>(STORAGE.presets)
  history.value = read<HistoryItem>(STORAGE.history)
  customOperations.value = readOperations()
}
export function runCustom(input: string, id: string) {
  const operation = customOperations.value.find((r) => r.id === id)
  if (!operation) throw Error('自定义操作已删除，请替换此步骤')
  return executeScript(input, operation.code)
}
export function saveOperations(next: CustomOperation[]) {
  localStorage.setItem(STORAGE.operations, JSON.stringify(next))
  customOperations.value = next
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
