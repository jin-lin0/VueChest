<template>
  <div class="interview-workbench" :style="{ '--quiz-scale': settings.fontSize / 16 }">
    <header v-if="!currentVisit" class="workbench-bar">
      <button
        class="icon-button"
        type="button"
        :aria-label="showingQuestion ? '返回题库' : '返回工作台'"
        :title="showingQuestion ? '返回题库' : '返回工作台'"
        @click="goBack"
      >
        <ArrowLeft :size="18" aria-hidden="true" />
      </button>
      <div class="catalog-brand">
        <h1>面试题库</h1>
        <span
          v-if="!showingQuestion && activeView !== 'interviews' && catalogResults"
          class="catalog-count"
          role="status"
          >{{ loading ? '正在更新…' : filteredTotal + ' 道题' }}</span
        >
      </div>
      <div class="bar-actions">
        <DocEntryButton
          v-if="!showingQuestion"
          collection="kb"
          preferred-document="niuke"
          class="text-button"
          type="button"
          aria-label="知识文档"
          title="知识文档"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
            <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2Z" />
          </svg>
          <span>知识文档</span>
        </DocEntryButton>
        <button
          class="icon-button settings-button"
          type="button"
          aria-label="题库设置"
          aria-haspopup="dialog"
          title="题库设置"
          @click="settingsOpen = true"
        >
          <Settings aria-hidden="true" />
        </button>
      </div>
    </header>

    <InterviewSettings v-if="settingsOpen" v-model:open="settingsOpen" :preferences="preferences" />

    <main v-show="!showingQuestion" ref="catalogRef" class="catalog-shell">
      <div class="catalog-heading">
        <div class="catalog-views" role="group" aria-label="题目范围">
          <button
            v-for="view in views"
            :key="view.id"
            type="button"
            :aria-pressed="activeView === view.id"
            :disabled="openingQuestion"
            @click="activeView = view.id"
          >
            <component :is="view.icon" aria-hidden="true" />{{ view.name }}
          </button>
        </div>
      </div>
      <button
        v-if="lastProgress"
        type="button"
        class="resume-question"
        :disabled="openingQuestion"
        @click="resumeQuestion"
      >
        <History :size="16" aria-hidden="true" />
        继续上次
        <span>{{ lastProgress.title }}</span>
        <ChevronRight :size="16" aria-hidden="true" />
      </button>
      <InterviewBoard
        v-model:filters="boardFilters"
        v-model:sources="sources"
        :read-only="readOnly"
        :show-sources="settings.showSources"
        v-if="activeView === 'interviews'"
        :busy="openingQuestion"
        @practice="startInterview"
      />
      <template v-else>
        <div class="catalog-toolbar">
          <label class="search-field">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-4-4" />
            </svg>
            <input
              v-model="searchKeyword"
              type="search"
              aria-label="搜索题目"
              :placeholder="searchScope === 'title' ? '搜索题目标题' : '搜索题目、答案或标签'"
              @input="handleSearch"
              @keydown.enter="applySearch"
            />
          </label>
          <div class="filter-row">
            <CustomSelect
              v-model="selectedCategory"
              :options="categoryOptions"
              aria-label="分类"
              placeholder="全部分类"
              block
            />
            <CustomSelect
              v-model="selectedDifficulty"
              :options="difficultyOptions"
              aria-label="难度"
              placeholder="全部难度"
              block
            />
          </div>
          <button
            class="filter-button"
            :class="{ active: appliedFilters.length }"
            type="button"
            aria-haspopup="dialog"
            aria-label="筛选题目"
            @click="filterOpen = true"
          >
            <SlidersHorizontal :size="16" aria-hidden="true" />筛选
            <span v-if="appliedFilters.length">{{ appliedFilters.length }}</span>
          </button>
          <CatalogFilters
            v-if="filterOpen"
            v-model:open="filterOpen"
            :selection="{
              selectedCategory,
              selectedDifficulty,
              selectedSort,
              answered,
              searchScope,
            }"
            :categories="categoryOptions"
            :difficulties="difficultyOptions"
            @apply="applyFilters"
          />
        </div>
        <div v-if="appliedFilters.length" class="filter-tags">
          <button
            v-for="filter in appliedFilters"
            :key="filter.label"
            type="button"
            :aria-label="'清除筛选 ' + filter.label"
            @click="filter.clear()"
          >
            {{ filter.label }}<X :size="13" aria-hidden="true" />
          </button>
        </div>

        <section
          class="catalog-panel"
          aria-label="题目列表"
          :aria-busy="loading || openingQuestion"
        >
          <div v-if="loadError" class="catalog-state error-state" role="alert">
            <strong>题目加载失败</strong>
            <p>{{ loadError }}</p>
            <button
              class="reset-button"
              type="button"
              @click="fetchQuestions(requestedPage, requestedPageSize)"
            >
              重新加载
            </button>
          </div>

          <div
            v-if="loading && !catalogResults"
            class="loading-list"
            role="status"
            aria-label="题目加载中"
          >
            <div v-for="item in 4" :key="item" class="skeleton-row">
              <Skeleton :width="340" :height="16" text />
              <Skeleton :width="120" :height="13" text />
            </div>
          </div>

          <EmptyState
            v-else-if="catalogResults && !questions.length && !loadError"
            icon=""
            :title="
              catalogResults.favorites && !favoriteIds.size ? '暂无收藏题目' : '没有符合条件的题目'
            "
            class="catalog-state"
          >
            <button v-if="hasFilters" class="reset-button" type="button" @click="resetFilters">
              清除筛选
            </button>
          </EmptyState>

          <ul
            v-else-if="questions.length"
            class="question-list"
            :inert="loading || updatingHeatOrder || openingQuestion"
          >
            <li v-for="(question, index) in questions" :key="question.id" class="question-row">
              <button
                class="question-link"
                type="button"
                :data-question-id="question.id"
                @click="openQuestion(question, index)"
              >
                <span class="question-main">
                  <strong class="question-title"
                    ><SearchMatch :text="question.title" :keyword="catalogResults?.filters.keyword"
                  /></strong>
                  <span v-if="!readOnly && settings.showMeta" class="question-meta">
                    <QuestionDifficulty :difficulty="question.difficulty" />
                    <span>{{ getCategoryName(question.categoryId) }}</span>
                    <span v-if="practiceFor(question)" class="mode-tag"
                      ><CodeXml :size="14" aria-hidden="true" />{{
                        modeNames[question.practice?.mode ?? 'implement']
                      }}</span
                    >
                    <span
                      v-if="settings.showFollowUps && question.followUps?.length"
                      class="mode-tag"
                      >{{ question.followUps.length }} 道追问</span
                    >
                    <span v-for="tag in visibleTags(question)" :key="tag" class="question-tag"
                      ><SearchMatch :text="tag" :keyword="tagKeyword"
                    /></span>
                    <span v-if="!question.answer?.trim()" class="missing">暂无答案</span>
                  </span>
                </span>
              </button>
              <template v-if="!readOnly">
                <button
                  v-if="settings.showMeta && authStore.isAuthenticated"
                  class="question-heat heat-button"
                  type="button"
                  :aria-label="`加热度，当前热度 ${question.heat}`"
                  title="加热度 +1"
                  :disabled="heatingIds.has(question.id) || question.heat >= MAX_QUESTION_HEAT"
                  @click="addQuestionHeat(question)"
                >
                  <Flame aria-hidden="true" />
                  <template v-if="question.heat">{{ question.heat }}</template>
                </button>
                <span v-else-if="settings.showMeta && question.heat" class="question-heat">
                  <Flame aria-hidden="true" />
                  热度 {{ question.heat }}
                </span>
                <button
                  class="favorite-button"
                  type="button"
                  :class="{ active: favoriteIds.has(question.id) }"
                  :aria-label="
                    (favoriteIds.has(question.id) ? '取消收藏 ' : '收藏题目 ') + question.title
                  "
                  :title="favoriteIds.has(question.id) ? '取消收藏' : '收藏题目'"
                  :aria-pressed="favoriteIds.has(question.id)"
                  @click="toggleQuestionFavorite(question.id)"
                >
                  <Star aria-hidden="true" />
                </button>
                <RouterLink
                  v-if="canEditQuestions"
                  class="question-edit"
                  :to="{ name: 'admin-question-edit', params: { id: question.id } }"
                  :aria-label="`编辑题目 ${question.title}`"
                  title="编辑题目"
                >
                  <PencilLine aria-hidden="true" />
                </RouterLink>
              </template>
            </li>
          </ul>
        </section>

        <CustomPagination
          class="catalog-pagination"
          v-if="totalPages > 1"
          aria-label="题库分页"
          item-label="题"
          :current-page="currentPage"
          :page-size="pageSize"
          :page-sizes="questionPageSizes"
          :total="filteredTotal"
          :disabled="loading || openingQuestion || updatingHeatOrder"
          @update:current-page="changePage"
          @update:page-size="changePage(1, $event)"
        />
      </template>
    </main>

    <QuestionDetail
      v-if="currentVisit"
      :question="currentVisit.question"
      :preferences="preferences"
      :category="getCategoryName(currentVisit.question.categoryId)"
      :label="session?.label || views.find((view) => view.id === session?.view)?.name || '题目详情'"
      :position="session ? session.index + 1 + ' / ' + session.total : undefined"
      :navigation="{
        previous: canGoPrevious,
        next: canGoNext,
        busy: navigationLoading,
        finish: !!session?.label && !canGoNext,
      }"
      :path="followPath"
      :favorite="favoriteIds.has(currentVisit.question.id)"
      :heating="heatingIds.has(currentVisit.question.id)"
      :authenticated="authStore.isAuthenticated"
      :can-edit="canEditQuestions"
      v-model:sources="sources"
      v-model:show-answer="currentVisit.showAnswer"
      v-model:selected-answer="currentVisit.selectedAnswer"
      v-model:chat="currentVisit.chat"
      @back="goBack"
      @root="returnToRoot"
      @settings="settingsOpen = true"
      @favorite="toggleQuestionFavorite(currentVisit.question.id)"
      @heat="addQuestionHeat(currentVisit.question)"
      @follow="openFollowUp"
      @move="moveQuestion"
    />
    <main v-else-if="showingQuestion" class="catalog-shell">
      <div v-if="linkedQuestionError" class="catalog-panel catalog-state error-state" role="alert">
        <strong>题目加载失败</strong>
        <p>{{ linkedQuestionError }}</p>
        <button
          v-if="linkedQuestionId"
          class="reset-button"
          type="button"
          @click="linkedQuestionRetry++"
        >
          重新加载
        </button>
      </div>
      <div v-else class="catalog-panel catalog-state" role="status">正在加载题目…</div>
    </main>
  </div>
</template>

<script setup lang="ts">
import QuestionDifficulty from './components/QuestionDifficulty.vue'
import {
  ArrowLeft,
  BookOpen,
  ChevronRight,
  History,
  CodeXml,
  SlidersHorizontal,
  X,
  Flame,
  Layers,
  PencilLine,
  Settings,
  Star,
} from '@lucide/vue'
import { computed, defineAsyncComponent, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import type { SelectOption } from '@/components/common/CustomSelect.vue'
import CustomPagination from '@/components/common/CustomPagination.vue'
import CustomSelect from '@/components/common/CustomSelect.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import SearchMatch from './components/SearchMatch.vue'
import Skeleton from '@/components/common/Skeleton.vue'
import { useToast } from '@/composables/useToast'
import { STORAGE_KEYS } from '@/config/storage-keys'
import { api } from '@/lib/request'
import { getStorage, removeStorage, setStorage } from '@/lib/storage'
import { useAuthStore } from '@/stores/auth'
import type {
  Category,
  Question,
  QuestionWithNeighbors,
  FollowUpChat,
  InterviewSource,
} from '@/types/interview'
import { debounce } from '@/utils/common'
import { modeNames, practiceFor } from './practice'
import {
  questionPageSizes,
  useCatalogFilters,
  useInterviewSettings,
  type CatalogView,
  type CatalogSelection,
} from './settings'
import { MAX_QUESTION_HEAT } from './question-metadata'
import { buildQuery, readInterviewFavoriteIds } from './utils'

const InterviewSettings = defineAsyncComponent(() => import('./components/InterviewSettings.vue'))
const QuestionDetail = defineAsyncComponent(() => import('./components/QuestionDetail.vue'))
const CatalogFilters = defineAsyncComponent(() => import('./components/CatalogFilters.vue'))
const InterviewBoard = defineAsyncComponent(() => import('./components/InterviewBoard.vue'))

type QuestionFilters = {
  categoryId: string | number
  difficulty: string | number
  keyword: string
  searchScope: string
  answered: string
  sort: string
  practice: string
}

type QuestionListResponse = { questions: Question[]; total: number; totalPages: number }

type CatalogResults = {
  favorites: boolean
  filters: QuestionFilters
  questions: Question[]
  total: number
}

type QuestionVisit = {
  question: Question
  showAnswer: boolean
  selectedAnswer: string | null
  chat: FollowUpChat
}

type QuestionProgress = {
  id: number
  title: string
  view: CatalogView
  order?: number[]
  label?: string
}

type QuestionSession = {
  view: CatalogView
  index: number
  total: number
  pageSize: number
  filters: QuestionFilters
  order?: number[]
  label?: string
  pages: Partial<Record<number, Question[]>>
  visits: Partial<Record<number, QuestionVisit>>
}

const difficultyOptions = [
  { value: '', label: '全部难度' },
  { value: 'easy', label: '简单' },
  { value: 'medium', label: '中等' },
  { value: 'hard', label: '困难' },
]
const router = useRouter()
const route = useRoute()
const authStore = useAuthStore()
const DocEntryButton = defineAsyncComponent(() => import('@/components/DocEntryButton.vue'))
const canEditQuestions = computed(() => authStore.isAuthenticated && authStore.isAdmin)
const { addToast } = useToast()
const settingsOpen = ref(false)
const preferences = useInterviewSettings()
const { settings, readOnly, showAnswerByDefault } = preferences
const {
  activeView,
  pageSize,
  searchKeyword,
  searchScope,
  selectedCategory,
  selectedDifficulty,
  selectedSort,
  answered,
  boardFilters,
} = useCatalogFilters(settings)
const sources = ref<InterviewSource[]>([])
const filterOpen = ref(false)
const categories = ref<Category[]>([])
const categoryOptions = computed<SelectOption[]>(() => [
  { value: '', label: '全部分类' },
  ...categories.value.map((category) => ({ value: category.id, label: category.name })),
])

const catalogRef = ref<HTMLElement | null>(null)
const catalogResults = ref<CatalogResults | null>(null)
const favoriteIds = ref(loadFavoriteIds())
const views = [
  { id: 'all', name: '全部题目', icon: BookOpen },
  { id: 'favorites', name: '我的收藏', icon: Star },
  { id: 'practice', name: '手写练习', icon: CodeXml },
  { id: 'interviews', name: '真实面经', icon: Layers },
] as const
const showFavorites = computed(() => activeView.value === 'favorites')
const appliedKeyword = ref(searchKeyword.value.trim())
const filters = computed<QuestionFilters>(() => ({
  categoryId: selectedCategory.value,
  difficulty: selectedDifficulty.value,
  keyword: appliedKeyword.value,
  searchScope: appliedKeyword.value ? searchScope.value : '',
  sort: selectedSort.value,
  answered: answered.value,
  practice: activeView.value === 'practice' ? '1' : '',
}))
const appliedFilters = computed(() =>
  [
    { label: getCategoryName(Number(selectedCategory.value)), field: selectedCategory },
    { label: getDifficultyLabel(selectedDifficulty.value), field: selectedDifficulty },
    { label: answered.value === 'yes' ? '已有答案' : '暂无答案', field: answered },
    { label: '仅搜题目', field: searchScope },
    { label: '按热度', field: selectedSort },
  ]
    .filter(({ field }) => field.value)
    .map(({ label, field }) => ({
      label,
      clear: () => {
        field.value = ''
      },
    })),
)
const hasFilters = computed(() => !!appliedFilters.value.length || !!searchKeyword.value.trim())
const tagKeyword = computed(() => {
  const scope = catalogResults.value?.filters
  return scope?.searchScope === 'title' ? '' : (scope?.keyword ?? '')
})
function visibleTags(question: Question) {
  const tags = question.tags ?? []
  const term = tagKeyword.value.toLowerCase()
  if (!term) return tags.slice(0, 2)
  return tags.filter((tag, i) => i < 2 || tag.toLowerCase().includes(term))
}
function applyFilters(values: CatalogSelection) {
  selectedCategory.value = values.selectedCategory
  selectedDifficulty.value = values.selectedDifficulty
  answered.value = values.answered
  searchScope.value = values.searchScope
  selectedSort.value = values.selectedSort
  applySearch()
}
const currentPage = ref(1)
const requestedPage = ref(1)
const requestedPageSize = ref(pageSize.value)
const loading = ref(true)
const openingQuestion = ref(false)
const loadError = ref('')
const heatingIds = ref(new Set<number>())
const updatingHeatOrder = computed(() => selectedSort.value === 'heat' && heatingIds.value.size > 0)
const matchingFavorites = computed(() =>
  (catalogResults.value?.questions ?? []).filter((question) => favoriteIds.value.has(question.id)),
)
const filteredTotal = computed(() =>
  catalogResults.value?.favorites
    ? matchingFavorites.value.length
    : (catalogResults.value?.total ?? 0),
)
const totalPages = computed(() => Math.max(1, Math.ceil(filteredTotal.value / pageSize.value)))
const questions = computed(() => {
  const offset = (currentPage.value - 1) * pageSize.value
  return catalogResults.value?.favorites
    ? matchingFavorites.value.slice(offset, offset + pageSize.value)
    : (catalogResults.value?.questions ?? [])
})

const session = ref<QuestionSession | null>(null)
const navigationLoading = ref(false)
const linkedQuestionParam = computed(() => route.query.questionId)
const linkedQuestionId = computed(() => {
  const id = linkedQuestionParam.value
  if (typeof id === 'string' && /^[1-9]\d*$/.test(id) && Number.isSafeInteger(Number(id))) return id
  return undefined
})
const isLinkedQuestion = computed(() => linkedQuestionParam.value !== undefined)
const linkedVisit = ref<(QuestionVisit & { question: QuestionWithNeighbors }) | null>(null)
const linkedQuestionError = ref('')
const linkedQuestionRetry = ref(0)
const baseVisit = computed(() =>
  isLinkedQuestion.value ? linkedVisit.value : session.value?.visits[session.value.index],
)
const trail = ref<QuestionVisit[]>([])
const currentVisit = computed(() => trail.value.at(-1) ?? baseVisit.value)
const followPath = computed(() =>
  [baseVisit.value, ...trail.value].flatMap((v) => (v ? [v.question.id] : [])),
)
const showingQuestion = computed(() => isLinkedQuestion.value || !!currentVisit.value)
const canGoPrevious = computed(() =>
  isLinkedQuestion.value
    ? !!linkedVisit.value?.question.previousQuestionId
    : (session.value?.index ?? 0) > 0,
)
const canGoNext = computed(() =>
  isLinkedQuestion.value
    ? !!linkedVisit.value?.question.nextQuestionId
    : !!session.value && session.value.index + 1 < session.value.total,
)
let catalogScrollTop = 0
let openedQuestionId: number | null = null

function loadFavoriteIds() {
  return new Set(readInterviewFavoriteIds(getStorage(STORAGE_KEYS.INTERVIEW_FAVORITES)) ?? [])
}

function toggleQuestionFavorite(questionId: number) {
  const next = loadFavoriteIds()
  if (!next.delete(questionId)) next.add(questionId)
  favoriteIds.value = next
  setStorage(STORAGE_KEYS.INTERVIEW_FAVORITES, [...next])
  if (catalogResults.value?.favorites)
    currentPage.value = Math.min(currentPage.value, totalPages.value)
  addToast('info', next.has(questionId) ? '已收藏' : '已取消收藏')
}

async function addQuestionHeat(question: Question) {
  if (heatingIds.value.has(question.id)) return
  heatingIds.value.add(question.id)
  try {
    const { heat } = await api.post<Pick<Question, 'heat'>>(`/api/questions/${question.id}/heat`)
    question.heat = heat
    const catalogQuestion = catalogResults.value?.questions.find((item) => item.id === question.id)
    if (catalogQuestion) catalogQuestion.heat = heat
    if (filters.value.sort === 'heat') void fetchQuestions(currentPage.value)
  } catch (error) {
    addToast('error', error instanceof Error ? error.message : '加热度失败，请稍后重试')
  } finally {
    heatingIds.value.delete(question.id)
  }
}

async function fetchCategories() {
  try {
    categories.value = await api.get<Category[]>('/api/questions/categories', { auth: false })
    if (selectedCategory.value && !categories.value.some((c) => c.id === selectedCategory.value)) {
      selectedCategory.value = ''
    }
  } catch (error) {
    console.error('获取分类失败:', error)
  }
}

function fetchQuestionPage(page: number, scope: QuestionFilters, limit: number) {
  return api.get<QuestionListResponse>(`/api/questions?${buildQuery({ ...scope, page, limit })}`, {
    auth: false,
  })
}

async function fetchFavoriteQuestions(scope: QuestionFilters) {
  const ids = favoriteIds.value
  if (!ids.size) return []
  const limit = 100
  const first = await fetchQuestionPage(1, scope, limit)
  const found = first.questions.filter((question) => ids.has(question.id))
  if (found.length === ids.size) return found
  const remaining = await Promise.all(
    Array.from({ length: Math.max(0, first.totalPages - 1) }, (_, index) =>
      fetchQuestionPage(index + 2, scope, limit),
    ),
  )
  return [
    ...found,
    ...remaining.flatMap(({ questions }) => questions.filter((question) => ids.has(question.id))),
  ]
}

let listRequestId = 0
async function fetchQuestions(page = 1, limit = pageSize.value) {
  const requestId = ++listRequestId
  const favorites = showFavorites.value
  const scope = filters.value
  requestedPage.value = page
  requestedPageSize.value = limit
  loading.value = true
  loadError.value = ''
  try {
    if (favorites) {
      const questions = await fetchFavoriteQuestions(scope)
      if (requestId !== listRequestId) return
      catalogResults.value = {
        favorites,
        filters: scope,
        questions,
        total: questions.length,
      }
      pageSize.value = limit
      currentPage.value = Math.min(page, totalPages.value)
      return
    }
    const data = await fetchQuestionPage(page, scope, limit)
    if (requestId !== listRequestId) return
    const lastPage = Math.max(1, data.totalPages)
    if (page > lastPage) return fetchQuestions(lastPage, limit)
    catalogResults.value = { ...data, favorites, filters: scope }
    pageSize.value = limit
    currentPage.value = page
  } catch (error) {
    if (requestId !== listRequestId) return
    console.error('获取题目失败:', error)
    loadError.value = '请检查网络连接后重试。'
  } finally {
    if (requestId === listRequestId) loading.value = false
  }
}

function applySearch() {
  appliedKeyword.value = searchKeyword.value.trim()
}
const handleSearch = debounce(applySearch, 300)
function resetFilters() {
  answered.value = ''
  selectedCategory.value = ''
  selectedDifficulty.value = ''
  selectedSort.value = ''
  searchScope.value = ''
  searchKeyword.value = ''
  applySearch()
}

async function changePage(page: number, limit = pageSize.value) {
  if (
    loading.value ||
    openingQuestion.value ||
    updatingHeatOrder.value ||
    page < 1 ||
    page > totalPages.value
  )
    return
  if (catalogResults.value?.favorites && showFavorites.value && !loadError.value) {
    currentPage.value = page
    pageSize.value = limit
    requestedPage.value = page
    requestedPageSize.value = limit
  } else {
    await fetchQuestions(page, limit)
    if (loading.value || loadError.value) return
  }
  catalogRef.value?.scrollIntoView({ behavior: 'instant', block: 'start' })
}

function createVisit(question: Question): QuestionVisit {
  return {
    question,
    showAnswer: showAnswerByDefault.value,
    selectedAnswer: null,
    chat: { conversationId: '', open: false, draft: '', messages: [] },
  }
}

async function openFollowUp(id: number) {
  if (navigationLoading.value || followPath.value.includes(id)) return
  const parent = currentVisit.value
  navigationLoading.value = true
  try {
    const question = await api.get<Question>(`/api/questions/${id}`, { auth: false })
    if (currentVisit.value !== parent || readOnly.value || !settings.showFollowUps) return
    trail.value.push(createVisit(question))
  } catch {
    if (currentVisit.value === parent) addToast('error', '追问加载失败，请重试')
  } finally {
    navigationLoading.value = false
  }
}

function returnToRoot() {
  trail.value = []
}

function returnToParent() {
  trail.value.pop()
}

const lastProgress = ref<QuestionProgress | null>(loadProgress())

function loadProgress() {
  if (!settings.rememberProgress) return null
  const saved = getStorage<QuestionProgress>(STORAGE_KEYS.INTERVIEW_PROGRESS)
  if (
    !saved ||
    !Number.isSafeInteger(saved.id) ||
    saved.id <= 0 ||
    typeof saved.title !== 'string' ||
    !views.some((view) => view.id === saved.view)
  )
    return null
  if (saved.view === 'interviews') {
    const order = readInterviewFavoriteIds(saved.order)
    if (!order?.includes(saved.id) || typeof saved.label !== 'string') return null
    return { ...saved, order }
  }
  return { id: saved.id, title: saved.title, view: saved.view }
}

function clearProgress() {
  lastProgress.value = null
  removeStorage(STORAGE_KEYS.INTERVIEW_PROGRESS)
}

// 追问只是临时展开的分支，继续练习时仍回到原题。
watch([() => settings.rememberProgress, baseVisit], ([enabled, visit]) => {
  if (!enabled) {
    if (lastProgress.value) clearProgress()
    return
  }
  if (!visit) return
  const { id, title } = visit.question
  const active = session.value
  const progress: QuestionProgress = { id, title: title.slice(0, 100), view: active?.view ?? 'all' }
  if (active?.view === 'interviews' && active.order) {
    progress.order = [...active.order]
    progress.label = active.label
  }
  lastProgress.value = progress
  setStorage(STORAGE_KEYS.INTERVIEW_PROGRESS, progress)
})

function fetchSequence(scope: Partial<QuestionFilters>) {
  return api.get<{ ids: number[] }>(`/api/questions/sequence?${buildQuery(scope)}`, { auth: false })
}

async function openOrderedQuestion(
  order: number[],
  index: number,
  view: CatalogView,
  label?: string,
) {
  const question = await api.get<Question>(`/api/questions/${order[index]}`, { auth: false })
  if (isLinkedQuestion.value) return
  catalogScrollTop = document.querySelector('.app-main')?.scrollTop ?? 0
  openedQuestionId = question.id
  session.value = {
    view,
    index,
    order,
    label,
    total: order.length,
    pageSize: pageSize.value,
    filters: filters.value,
    pages: {},
    visits: { [index]: createVisit(question) },
  }
}

function isMissingQuestion(error: unknown) {
  return error && typeof error === 'object' && 'status' in error && error.status === 404
}

async function resumeQuestion() {
  const progress = lastProgress.value
  if (!progress || openingQuestion.value) return
  openingQuestion.value = true
  try {
    const { view, id } = progress
    let order = progress.order
    if (!order) {
      const scope = settings.rememberFilters ? filters.value : {}
      const query = { ...scope, practice: view === 'practice' ? '1' : '' }
      if (view !== 'all' || buildQuery(query)) {
        const { ids } = await fetchSequence(query)
        if (!settings.rememberProgress || isLinkedQuestion.value) return
        order = view === 'favorites' ? ids.filter((item) => favoriteIds.value.has(item)) : ids
      }
      // 全部题目和已移出筛选范围的题目直接使用相邻题目导航。
      if (!order?.includes(id)) {
        await router.replace({ name: 'interview', query: { questionId: String(id) } })
        return
      }
    }
    await openOrderedQuestion(
      order,
      order.indexOf(id),
      view,
      view === 'practice' ? '手写练习' : progress.label,
    )
  } catch (error) {
    if (isMissingQuestion(error)) {
      clearProgress()
      addToast('error', '上次的题目已删除')
    } else addToast('error', '题目加载失败，请重试')
  } finally {
    openingQuestion.value = false
  }
}

async function startInterview(order: number[], index: number, label: string) {
  if (openingQuestion.value || !order[index]) return
  openingQuestion.value = true
  try {
    await openOrderedQuestion(order, index, 'interviews', label)
  } catch {
    addToast('error', '面经题目加载失败，请重试')
  } finally {
    openingQuestion.value = false
  }
}

async function openQuestion(question: Question, listIndex: number) {
  const results = catalogResults.value
  if (loading.value || updatingHeatOrder.value || openingQuestion.value || !results) return
  const size = pageSize.value
  let index = (currentPage.value - 1) * size + listIndex
  let order: number[] | undefined
  if (results.filters.sort === 'heat' && !results.favorites && results.total > size) {
    const requestId = listRequestId
    openingQuestion.value = true
    try {
      const { ids } = await fetchSequence(results.filters)
      if (requestId !== listRequestId) return
      index = ids.indexOf(question.id)
      if (index === -1) {
        addToast('error', '这道题已移出当前列表')
        void fetchQuestions(currentPage.value)
        return
      }
      order = ids
    } catch (error) {
      if (requestId === listRequestId) {
        addToast('error', error instanceof Error ? error.message : '题目打开失败，请稍后重试')
      }
      return
    } finally {
      openingQuestion.value = false
    }
  }
  catalogScrollTop = document.querySelector('.app-main')?.scrollTop ?? 0
  openedQuestionId = question.id
  const pages = results.favorites
    ? Object.fromEntries(
        Array.from({ length: totalPages.value }, (_, page) => [
          page + 1,
          matchingFavorites.value.slice(page * size, (page + 1) * size),
        ]),
      )
    : { [currentPage.value]: questions.value }
  session.value = {
    view: activeView.value,
    index,
    total: order?.length ?? filteredTotal.value,
    label: activeView.value === 'practice' ? '手写练习' : undefined,
    pageSize: size,
    filters: results.filters,
    order,
    pages,
    visits: { [index]: createVisit(question) },
  }
}

async function loadSessionQuestion(activeSession: QuestionSession, index: number) {
  if (activeSession.order) {
    const id = activeSession.order[index]
    return (
      Object.values(activeSession.pages)
        .flat()
        .find((question) => question?.id === id) ??
      api.get<Question>(`/api/questions/${id}`, { auth: false })
    )
  }
  const { pageSize } = activeSession
  const page = Math.floor(index / pageSize) + 1
  if (!activeSession.pages[page]) {
    const data = await fetchQuestionPage(page, activeSession.filters, pageSize)
    activeSession.pages[page] = data.questions
    activeSession.total = data.total
  }
  return activeSession.pages[page]?.[index % pageSize]
}

async function moveQuestion(step: -1 | 1) {
  if (isLinkedQuestion.value) {
    const question = linkedVisit.value?.question
    const id = step < 0 ? question?.previousQuestionId : question?.nextQuestionId
    if (id) await router.replace({ name: 'interview', query: { questionId: String(id) } })
    return
  }
  const activeSession = session.value
  if (!activeSession || navigationLoading.value) return
  const index = activeSession.index + step
  if (index < 0 || index >= activeSession.total) return

  if (!activeSession.visits[index]) {
    navigationLoading.value = true
    try {
      const question = await loadSessionQuestion(activeSession, index)
      if (session.value !== activeSession || !question) return
      activeSession.visits[index] = createVisit(question)
    } catch (error) {
      if (session.value === activeSession) {
        console.error('获取相邻题目失败:', error)
        addToast('error', '题目加载失败，请稍后重试')
      }
      return
    } finally {
      if (session.value === activeSession) navigationLoading.value = false
    }
  }
  activeSession.index = index
}

async function goBack() {
  if (trail.value.length) return returnToParent()
  if (isLinkedQuestion.value) {
    await router.replace({ name: 'interview' })
    document.querySelector('.app-main')?.scrollTo({ top: 0, behavior: 'instant' })
    return
  }
  if (!currentVisit.value) {
    void router.push('/')
    return
  }
  session.value = null
  navigationLoading.value = false
  nextTick(() => {
    document.querySelector('.app-main')?.scrollTo({ top: catalogScrollTop, behavior: 'instant' })
    catalogRef.value
      ?.querySelector<HTMLElement>(`[data-question-id="${openedQuestionId}"]`)
      ?.focus({ preventScroll: true })
  })
}

const getDifficultyLabel = (difficulty: string) =>
  difficultyOptions.find((option) => option.value === difficulty)?.label ?? difficulty
const getCategoryName = (categoryId: number) =>
  categories.value.find((category) => category.id === categoryId)?.name ?? '未分类'

watch(activeView, () => {
  listRequestId++
  catalogResults.value = null
  loadError.value = ''
})
watch([filters, showFavorites], () => {
  if (activeView.value !== 'interviews') void fetchQuestions(1, requestedPageSize.value)
})
watch(showAnswerByDefault, (value) => {
  if (currentVisit.value) currentVisit.value.showAnswer = value
})

watch(
  [linkedQuestionParam, linkedQuestionRetry],
  async ([param], _previous, onCleanup) => {
    if (route.name !== 'interview') return
    trail.value = []
    session.value = null
    navigationLoading.value = false
    linkedVisit.value = null
    linkedQuestionError.value = ''
    if (param === undefined) {
      if (activeView.value !== 'interviews' && !catalogResults.value) void fetchQuestions()
      return
    }
    const id = linkedQuestionId.value
    if (!id) {
      linkedQuestionError.value = '题目链接无效'
      return
    }
    const controller = new AbortController()
    onCleanup(() => controller.abort())
    try {
      const question = await api.get<QuestionWithNeighbors>(
        `/api/questions/${id}?includeNeighbors=1`,
        { auth: false, signal: controller.signal },
      )
      if (controller.signal.aborted) return
      linkedVisit.value = { ...createVisit(question), question }
    } catch (error) {
      if (!controller.signal.aborted) {
        if (lastProgress.value?.id === Number(id) && isMissingQuestion(error)) clearProgress()
        linkedQuestionError.value = error instanceof Error ? error.message : '请稍后重试'
      }
    }
  },
  { immediate: true },
)

onMounted(() => {
  void fetchCategories()
})
onUnmounted(() => {
  listRequestId += 1
})
</script>

<style scoped src="./interview.css"></style>
