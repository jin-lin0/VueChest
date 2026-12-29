import { computed, shallowRef, watch, type Ref } from 'vue'
import type { searchToolShortcuts } from '@/apps/dev-toolbox/shortcuts'

export function useToolShortcuts(query: Ref<string>) {
  const search = shallowRef<typeof searchToolShortcuts>()
  let loading: Promise<void> | undefined
  function loadShortcuts() {
    if (search.value || !query.value.trim()) return
    loading ??= import('@/apps/dev-toolbox/shortcuts')
      .then((module) => {
        search.value = module.searchToolShortcuts
      })
      .catch(() => {
        // 工具目录加载失败时仍保留普通搜索，下次输入会重试。
        loading = undefined
      })
    return loading
  }
  watch(query, loadShortcuts, { immediate: true })
  const shortcuts = computed(() => search.value?.(query.value) ?? [])
  return { shortcuts, loadShortcuts }
}
