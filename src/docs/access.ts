import { onScopeDispose, ref, shallowRef, watch, type Ref } from 'vue'
import { api } from '@/lib/request'
import { listenForDocChanges } from './changes'
import type { DocCollection } from './api'

export const visibilityLabels = {
  public: '公开',
  user: '登录用户',
  admin: '管理员',
  super_admin: '仅超管',
}
export type Visibility = keyof typeof visibilityLabels
export interface DocEntry {
  id: DocCollection
  name: string
  visibility: Visibility
  version: number
}
export interface EntryCatalog {
  collections: DocEntry[]
  levels: Visibility[]
  choices: Visibility[]
}

export function visibilityOptions(levels: Visibility[]) {
  return levels.map((value) => ({ value, label: visibilityLabels[value] }))
}

// 页面只消费服务端返回的入口与可设置级别。身份改变或权限通知到达时清空旧结果。
export function useDocEntries(
  auth: { isAuthenticated: boolean; isAdmin: boolean; isSuperAdmin: boolean },
  { enabled, deferRefresh }: { enabled?: Ref<boolean>; deferRefresh?: Ref<boolean> } = {},
) {
  const entries = shallowRef<EntryCatalog>()
  const error = ref('')
  const revision = ref(0)
  const reload = () => revision.value++
  // 其他标签页调整入口时，等当前草稿处理完再重载。保存仍需服务端校验入口版本。
  const pending = ref(false)
  onScopeDispose(
    listenForDocChanges((scope) => {
      if (scope === 'entries') pending.value = true
    }),
  )
  watch([pending, () => deferRefresh?.value], ([requested, deferred]) => {
    if (requested && !deferred) {
      pending.value = false
      reload()
    }
  })
  watch(
    [
      () => enabled?.value ?? true,
      () => auth.isAuthenticated,
      () => auth.isAdmin,
      () => auth.isSuperAdmin,
      revision,
    ],
    async ([active], _, onCleanup) => {
      entries.value = undefined
      error.value = ''
      if (!active) return
      const controller = new AbortController()
      onCleanup(() => controller.abort())
      try {
        const { data } = await api.get<{ data: EntryCatalog }>('/api/docs', {
          signal: controller.signal,
        })
        if (!controller.signal.aborted) entries.value = data
      } catch (cause) {
        if (!controller.signal.aborted)
          error.value = cause instanceof Error ? cause.message : '入口加载失败'
      }
    },
    { immediate: true },
  )
  return { entries, error, reload }
}
