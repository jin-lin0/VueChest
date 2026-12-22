import { computed, reactive, ref, toRefs, watch } from 'vue'
import { STORAGE_KEYS } from '@/config/storage-keys'
import { getStorage, removeStorage, setStorage } from '@/lib/storage'
import { QUESTION_PAGE_SIZE } from './config'

const widthOptions = [
  { value: 640, label: '紧凑' },
  { value: 760, label: '标准' },
  { value: 1040, label: '宽屏' },
]
const fontOptions = [
  { value: 14, label: '小' },
  { value: 16, label: '中' },
  { value: 18, label: '大' },
]
export const questionPageSizes = [QUESTION_PAGE_SIZE, 24, 48]
export type CatalogView = 'all' | 'practice' | 'favorites' | 'interviews'
export type BoardFilters = {
  keyword: string
  company: string
  position: string
  round: string
  days: number
  ranked: boolean
}
type CatalogFilters = {
  activeView: CatalogView
  searchKeyword: string
  searchScope: string
  selectedCategory: number | ''
  selectedDifficulty: string
  selectedSort: string
  answered: string
  pageSize: number
  boardFilters: BoardFilters
}

export type CatalogSelection = Pick<
  CatalogFilters,
  'selectedCategory' | 'selectedDifficulty' | 'selectedSort' | 'searchScope' | 'answered'
>

export function useInterviewSettings() {
  const saved = getStorage<Record<string, unknown>>(STORAGE_KEYS.INTERVIEW_SETTINGS)
  const settings = reactive({
    mode: saved?.mode === 'readonly' ? 'readonly' : 'standard',
    fontSize: fontOptions.find((item) => item.value === saved?.fontSize)?.value ?? 16,
    rememberProgress: saved?.rememberProgress === true,
    rememberFilters: saved?.rememberFilters === true,
    showFollowUps: saved?.showFollowUps !== false,
    showSources: saved?.showSources !== false,
    showAnalysis: saved?.showAnalysis !== false,
    showMeta: saved?.showMeta !== false,
  })
  const readOnly = computed(() => settings.mode === 'readonly')
  const storedWidth = getStorage<unknown>(STORAGE_KEYS.INTERVIEW_CONTENT_WIDTH)
  const contentWidth = ref(widthOptions.find((item) => item.value === storedWidth)?.value ?? 760)
  const showAnswerByDefault = ref(getStorage<unknown>(STORAGE_KEYS.INTERVIEW_SHOW_ANSWER) === true)
  watch(settings, () => setStorage(STORAGE_KEYS.INTERVIEW_SETTINGS, { ...settings }))
  watch(contentWidth, (width) => setStorage(STORAGE_KEYS.INTERVIEW_CONTENT_WIDTH, width))
  watch(showAnswerByDefault, (value) => setStorage(STORAGE_KEYS.INTERVIEW_SHOW_ANSWER, value))

  return { settings, readOnly, contentWidth, showAnswerByDefault, fontOptions, widthOptions }
}

const text = (value: unknown) => (typeof value === 'string' ? value : '')

export function useCatalogFilters(settings: { rememberFilters: boolean }) {
  const saved = settings.rememberFilters
    ? getStorage<CatalogFilters>(STORAGE_KEYS.INTERVIEW_FILTERS)
    : null
  const board = saved?.boardFilters
  const filters = reactive<CatalogFilters>({
    activeView:
      saved && ['practice', 'favorites', 'interviews'].includes(saved.activeView)
        ? saved.activeView
        : 'all',
    searchKeyword: text(saved?.searchKeyword),
    searchScope: saved?.searchScope === 'title' ? 'title' : '',
    selectedCategory:
      saved &&
      typeof saved.selectedCategory === 'number' &&
      Number.isSafeInteger(saved.selectedCategory) &&
      saved.selectedCategory > 0
        ? saved.selectedCategory
        : '',
    selectedDifficulty:
      saved && ['easy', 'medium', 'hard'].includes(saved.selectedDifficulty)
        ? saved.selectedDifficulty
        : '',
    selectedSort: saved?.selectedSort === 'heat' ? 'heat' : '',
    answered: saved?.answered === 'yes' || saved?.answered === 'no' ? saved.answered : '',
    pageSize:
      saved && questionPageSizes.includes(saved.pageSize) ? saved.pageSize : QUESTION_PAGE_SIZE,
    boardFilters: {
      keyword: text(board?.keyword),
      company: text(board?.company),
      position: text(board?.position),
      round: text(board?.round),
      days: board && [30, 90].includes(board.days) ? board.days : 0,
      ranked: board?.ranked === true,
    },
  })
  watch(
    () =>
      settings.rememberFilters ? { ...filters, boardFilters: { ...filters.boardFilters } } : null,
    (snapshot) => {
      if (snapshot) setStorage(STORAGE_KEYS.INTERVIEW_FILTERS, snapshot)
      else removeStorage(STORAGE_KEYS.INTERVIEW_FILTERS)
    },
  )
  return toRefs(filters)
}
