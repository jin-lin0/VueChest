import { computed, ref, watch } from 'vue'
import { STORAGE_KEYS } from '@/config/storage-keys'
import { getStorage, setStorage } from '@/lib/storage'

export const documentWidths = [
  { value: 'comfortable', label: '舒适', maxWidth: '760px' },
  { value: 'wide', label: '宽屏', maxWidth: '960px' },
  { value: 'full', label: '全宽', maxWidth: 'none' },
] as const

export function useDocumentWidth() {
  const saved = getStorage<string>(STORAGE_KEYS.DOCS_WIDTH)
  const width = ref(documentWidths.find((option) => option.value === saved)?.value ?? 'wide')
  const maxWidth = computed(
    () => documentWidths.find((option) => option.value === width.value)!.maxWidth,
  )
  watch(width, (value) => setStorage(STORAGE_KEYS.DOCS_WIDTH, value))
  return { width, maxWidth }
}
