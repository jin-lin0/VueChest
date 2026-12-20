import { computed, onScopeDispose, ref, shallowRef, watch, type Ref } from 'vue'
import { useRoute } from 'vue-router'
import type { EntryCatalog } from './access'
import { docSections, fetchDocCatalog, isDocCollection, locateDoc } from './api'
import { listenForDocChanges } from './changes'
import { flattenDocs } from './tree'
import type { DocSection } from './types'

interface ReaderCatalog {
  sections: DocSection[]
  ids: Set<string>
}

export function useReaderCatalog(entries: Ref<EntryCatalog | undefined>, entryError: Ref<string>) {
  const route = useRoute()
  const docId = computed(() => {
    const value = route.query.doc
    if (value === undefined) return undefined
    return typeof value === 'string' &&
      value.length <= 120 &&
      /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value)
      ? value
      : ''
  })
  const requestedTab = computed(() =>
    docId.value === undefined && isDocCollection(route.query.tab) ? route.query.tab : undefined,
  )
  const cache = new Map<string, ReaderCatalog>()
  const activeTab = ref('')
  const currentSections = shallowRef<DocSection[]>([])
  const catalogLoading = ref(true)
  const catalogError = ref('')
  const retry = ref(0)
  let recoveredId: string | undefined
  const activeDoc = computed(() => {
    const docs = flattenDocs(currentSections.value.flatMap((section) => section.items))
    return docs.find(
      (doc) => !!doc.loadContent && (docId.value === undefined || doc.id === docId.value),
    )
  })

  function invalidateCatalog(tab: string) {
    cache.delete(tab)
    if (activeTab.value === tab) retry.value++
  }
  // 其他设备移动文档时，本页可能仍保留旧目录。正文返回 404 后按 ID 重新定位一次。
  function recoverMissingDoc(id: string) {
    if (id !== docId.value || recoveredId === id) return false
    recoveredId = id
    cache.delete(activeTab.value)
    currentSections.value = []
    retry.value++
    return true
  }
  watch([docId, entries], () => {
    recoveredId = undefined
  })
  const changes = listenForDocChanges((tab) => {
    if (tab !== 'entries') invalidateCatalog(tab)
  })
  onScopeDispose(changes.close)

  // 目录和正文受当前身份约束。切换身份时先清空，避免复用上一位读者的记录。
  watch(
    entries,
    () => {
      cache.clear()
      activeTab.value = ''
      currentSections.value = []
    },
    { flush: 'sync' },
  )

  async function load(tab: string, signal: AbortSignal) {
    activeTab.value = tab
    const cached = cache.get(tab)
    if (cached) return cached
    const catalog = await fetchDocCatalog(tab, signal)
    if (signal.aborted) return
    const result = {
      sections: docSections(tab, catalog),
      ids: new Set(catalog.documents.map((doc) => doc.id)),
    }
    cache.set(tab, result)
    return result
  }

  watch(
    [entries, entryError, requestedTab, docId, retry],
    async ([list, error, tab, id], _, onCleanup) => {
      const controller = new AbortController()
      const { signal } = controller
      onCleanup(() => controller.abort())
      catalogError.value = error
      const available = list?.collections ?? []
      if (!available.length) {
        catalogLoading.value = !list && !error
        if (list) catalogError.value = '入口不存在或无权访问'
        return
      }
      // 列表内切换复用已加载的目录。刷新当前文档时，先核实它是否还在原位置。
      let entry = tab ?? available[0].id
      if (id !== undefined) {
        const refreshing = !!id && activeDoc.value?.id === id && !cache.has(activeTab.value)
        entry = refreshing
          ? activeTab.value
          : (available.find((item) => cache.get(item.id)?.ids.has(id))?.id ?? '')
      }
      if (entry !== activeTab.value) {
        currentSections.value = []
        activeTab.value = ''
      }
      catalogLoading.value = !currentSections.value.length
      try {
        if (entry && !available.some((item) => item.id === entry)) {
          catalogError.value = '入口不存在或无权访问'
          return
        }
        let result = entry ? await load(entry, signal) : undefined
        if (signal.aborted) return
        if (id && !result?.ids.has(id)) {
          // 冷启动和跨入口移动都按 ID 查实际位置，不猜测入口或遍历下载其他目录。
          currentSections.value = []
          activeTab.value = ''
          catalogLoading.value = true
          const target = await locateDoc(id, signal)
          if (signal.aborted || !target || !available.some((item) => item.id === target)) return
          cache.delete(target)
          result = await load(target, signal)
        }
        if (!signal.aborted) currentSections.value = result?.sections ?? []
      } catch (cause) {
        if (!signal.aborted)
          catalogError.value = cause instanceof Error ? cause.message : '文档目录加载失败'
      } finally {
        if (!signal.aborted) catalogLoading.value = false
      }
    },
    { immediate: true },
  )

  return {
    activeTab,
    activeDoc,
    currentSections,
    catalogLoading,
    catalogError,
    recoverMissingDoc,
    retryCatalog: () => retry.value++,
  }
}
