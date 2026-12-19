import { onScopeDispose, ref, shallowReactive, shallowRef, watch, type Ref } from 'vue'
import { api } from '@/lib/request'
import { moveWithin } from '@/lib/reorder'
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
  const savingOrder = ref(false)
  const changes = listenForDocChanges((scope) => {
    if (scope === 'entries') pending.value = true
  })
  onScopeDispose(changes.close)
  watch([pending, () => deferRefresh?.value, savingOrder], ([requested, deferred, saving]) => {
    if (requested && !deferred && !saving) {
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
        if (!controller.signal.aborted) entries.value = shallowReactive({ ...data })
      } catch (cause) {
        if (!controller.signal.aborted)
          error.value = cause instanceof Error ? cause.message : '入口加载失败'
      }
    },
    { immediate: true },
  )
  async function reorderEntries(from: number, to: number) {
    const snapshot = entries.value
    if (!snapshot || !auth.isAdmin || savingOrder.value || from === to) return
    const original = snapshot.collections
    const next = moveWithin(original, from, to - from)
    if (!next) return
    const order = next.map((entry) => entry.id)
    savingOrder.value = true
    // 只改变列表的显示顺序，不重建正在编辑的目录和草稿。
    snapshot.collections = next
    try {
      const { data } = await api.put<{ data: string[] }>('/api/docs/admin/entries/order', {
        previous: original.map((entry) => entry.id),
        order,
      })
      if (
        !Array.isArray(data) ||
        data.length !== order.length ||
        data.some((id, i) => id !== order[i])
      ) {
        throw new Error('入口顺序已变化，请按最新顺序重试')
      }
      changes.notifyEntries()
    } catch (cause) {
      if (entries.value !== snapshot) return
      snapshot.collections = original
      pending.value = true
      throw cause
    } finally {
      savingOrder.value = false
    }
  }
  return { entries, error, reload, savingOrder, reorderEntries }
}
