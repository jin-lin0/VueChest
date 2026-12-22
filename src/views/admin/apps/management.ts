import { addedPermissions, permissionLabels } from '@/lib/sandbox-permissions'
import { onBeforeUnmount, ref } from 'vue'
import { api } from '@/lib/request'
import { addedNetworkPermissions, fetchVerifiedBundle } from '@/lib/bundle-integrity'
import { downloadFile } from '@/utils/common'
import { useConfirm } from '@/composables/useConfirm'
import { useToast } from '@/composables/useToast'
import type { MarketAppItem } from '@/stores/market'

export type AppItem = Omit<MarketAppItem, 'status'> & {
  status: 'pending' | 'approved' | 'rejected'
  isListed: boolean
}
export type ReviewStatus = AppItem['status'] | 'withdrawn'
export interface Version {
  id: number
  appId: number
  app: AppItem
  version: string
  releaseNotes: string
  createdAt: string
  updatedAt: string
  reviewedAt?: string
  submissionCount: number
  size: number
  reviewStatus: ReviewStatus
  reviewNote?: string
  status: 'active' | 'yanked'
  permissions: string[]
  allowNetwork: string[]
  reviews?: {
    id: number
    action: 'submitted' | 'approved' | 'rejected' | 'withdrawn' | 'resubmitted'
    createdAt: string
    message?: string
    category?: string
    actorId: number
  }[]
}
export interface Page<T> {
  items: T[]
  total: number
  page: number
  totalPages: number
}
export const statusLabels = {
  pending: '待审核',
  approved: '已通过',
  rejected: '已拒绝',
  withdrawn: '已撤回',
}
export const formatCount = new Intl.NumberFormat('zh-CN').format
export const messageOf = (e: unknown) => (e instanceof Error ? e.message : '操作失败，请重试')

export function useListRequest() {
  const loading = ref(false)
  const error = ref('')
  let current: AbortController | undefined
  onBeforeUnmount(() => current?.abort())

  async function load<T>(path: string, apply: (data: T) => void) {
    current?.abort()
    const request = new AbortController()
    current = request
    loading.value = true
    error.value = ''
    try {
      const { data } = await api.get<{ data: T }>(path, { signal: request.signal })
      if (!request.signal.aborted) apply(data)
    } catch (e) {
      if (!request.signal.aborted) error.value = messageOf(e)
    } finally {
      if (!request.signal.aborted) loading.value = false
    }
  }
  return { loading, error, load }
}

export function useAppActions() {
  const { confirm } = useConfirm()
  const { addToast } = useToast()
  const busy = ref(false)
  async function run(task: () => Promise<unknown>, success: string) {
    if (busy.value) return false
    busy.value = true
    try {
      await task()
      addToast('success', success)
      return true
    } catch (e) {
      addToast('error', messageOf(e))
      return false
    } finally {
      busy.value = false
    }
  }
  async function toggleListing(app: Pick<AppItem, 'id' | 'name' | 'isListed'>) {
    const action = app.isListed ? '下架' : '上架'
    if (busy.value || !(await confirm(`确定${action}应用「${app.name}」吗？`))) return false
    return run(
      () => api.put(`/api/market/admin/apps/${app.id}/listing`, { isListed: !app.isListed }),
      `应用已${action}`,
    )
  }
  function download(appId: number, versionId?: number) {
    return run(async () => {
      const { data } = await api.get<{
        data: { name: string; version: string; fileUrl: string; sha256?: string }
      }>(`/api/market/admin/apps/${appId}/download${versionId ? '?versionId=' + versionId : ''}`)
      const { code } = await fetchVerifiedBundle(data.fileUrl, data.sha256)
      downloadFile(`${data.name}-v${data.version}.js`, code, 'application/javascript')
    }, 'JS 文件已下载')
  }
  return { busy, run, download, toggleListing }
}

export function permissionChanges(version: Version) {
  const current = version.app.status === 'approved' ? version.app : null
  const permissions = version.permissions
  const network = version.allowNetwork
  const added = addedPermissions(current?.permissions, permissions)
  const addedDomains = addedNetworkPermissions(current?.allowNetwork, network)
  return {
    permissions: {
      added: permissionLabels(added),
      removed: permissionLabels(addedPermissions(permissions, current?.permissions)),
      kept: permissionLabels(addedPermissions(added, permissions)),
    },
    network: {
      added: addedDomains,
      removed: addedNetworkPermissions(network, current?.allowNetwork),
      kept: addedNetworkPermissions(addedDomains, network),
    },
  }
}
