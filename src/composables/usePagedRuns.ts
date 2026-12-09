import { onScopeDispose, ref, type Ref } from 'vue'
import { api } from '@/lib/request'
import type { PagedData } from '@/views/admin/daily/types'

interface PagedRunsOptions {
  errorMessage: string
  pageSize?: number
}

/**
 * 执行日志与操作记录共用分页逻辑：筛选条件、页码、总数、错误提示一套实现，
 * 页面只负责传 endpoint 和拼装筛选参数。
 */
export function usePagedRuns<T extends { id: number }>(
  endpoint: string,
  options: PagedRunsOptions,
) {
  const pageSize = ref(options.pageSize ?? 20)
  const items = ref([]) as Ref<T[]>
  const total = ref(0)
  const page = ref(1)
  const loading = ref(true)
  const error = ref('')
  // 翻页沿用上一次的筛选条件，避免页码切换时丢掉筛选。
  let filters: Record<string, string> = {}
  let activeRequest: AbortController | undefined
  onScopeDispose(() => activeRequest?.abort())

  async function load(
    target: number,
    nextFilters?: Record<string, string>,
    limit = pageSize.value,
  ) {
    activeRequest?.abort()
    const request = new AbortController()
    activeRequest = request
    if (nextFilters) filters = nextFilters
    loading.value = true
    error.value = ''
    try {
      const params = new URLSearchParams({
        limit: String(limit),
        offset: String((target - 1) * limit),
      })
      for (const [key, value] of Object.entries(filters)) if (value) params.set(key, value)
      const { data } = await api.get<{ data: PagedData<T> }>(`${endpoint}?${params}`, {
        signal: request.signal,
      })
      if (request.signal.aborted) return
      const lastPage = Math.max(1, Math.ceil(data.total / limit))
      if (target > lastPage) return load(lastPage, undefined, limit)
      items.value = data.items
      total.value = data.total
      page.value = target
      pageSize.value = limit
    } catch (cause) {
      if (!request.signal.aborted)
        error.value = cause instanceof Error ? cause.message : options.errorMessage
    } finally {
      if (!request.signal.aborted) loading.value = false
    }
  }

  return { items, total, page, pageSize, loading, error, load }
}
