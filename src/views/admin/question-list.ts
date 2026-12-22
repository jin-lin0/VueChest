import { api } from '@/lib/request'

export function emptyFilters() {
  return { kind: '', training: '', followUps: '', sources: '', tags: [] as string[] }
}
export type QuestionFilters = ReturnType<typeof emptyFilters>
export const sorts = [
  { value: '', label: '最新创建' },
  { value: 'updated', label: '最近修改' },
  { value: 'heat', label: '热度优先' },
  { value: 'title', label: '标题顺序' },
]
export const batchActions = [
  { value: 'difficulty', label: '修改难度' },
  { value: 'addTags', label: '添加标签' },
  { value: 'removeTags', label: '移除标签' },
  { value: 'addSource', label: '添加面试来源' },
]

// 与服务端 MAX_BATCH_IDS 一致。失败时保留未完成的 ID，避免重做已成功的批次。
export async function submitBatches(
  path: 'batch-edit' | 'batch-category' | 'batch-delete',
  ids: number[],
  payload: Record<string, unknown>,
  onCompleted: (ids: number[]) => void,
) {
  let changed = 0
  for (let start = 0; start < ids.length; start += 100) {
    const batch = ids.slice(start, start + 100)
    const { data } = await api.post<{
      data: { moved?: number; deleted?: number; updated?: number }
    }>('/api/questions/' + path, { ids: batch, ...payload })
    changed += data.moved ?? data.deleted ?? data.updated ?? 0
    onCompleted(batch)
  }
  return changed
}
