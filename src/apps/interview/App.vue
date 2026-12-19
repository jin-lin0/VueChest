<template>
  <div class="interview-workbench" :style="{ '--quiz-scale': settings.fontSize / 16 }">
    <header class="workbench-bar" :class="{ 'catalog-bar': !showingQuestion }">
      <button
        class="icon-button"
        type="button"
        :aria-label="trail.length ? '返回上一级' : showingQuestion ? '返回题库' : '返回工作台'"
        :title="trail.length ? '返回上一级' : showingQuestion ? '返回题库' : '返回工作台'"
        @click="goBack"
      >
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 18-6-6 6-6" /></svg>
      </button>

      <div v-if="!showingQuestion" class="catalog-brand">
        <span class="brand-mark" aria-hidden="true">Q</span>
        <h1>面试题库</h1>
      </div>

      <div v-else-if="session?.label" class="session-label">
        <span>{{ session.label }}</span> {{ session.index + 1 }} / {{ session.total }}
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
        <span
          v-if="activeView !== 'interviews' && catalogResults"
          class="catalog-count"
          role="status"
          >{{ loading ? '正在更新…' : filteredTotal + ' 道题' }}</span
        >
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
        :read-only="readOnly"
        :show-sources="settings.showSources"
        v-if="activeView === 'interviews'"
        :busy="openingQuestion"
        @practice="startInterview"
      />
      <template v-else>
        <div class="catalog-toolbar">
          <div class="catalog-search">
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
            <CustomSelect
              v-model="searchScope"
              :options="QUESTION_SEARCH_SCOPE_OPTIONS"
              aria-label="搜索范围"
              block
              @change="applySearch"
            />
          </div>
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
            <CustomSelect v-model="selectedSort" :options="sortOptions" aria-label="排序" block />
          </div>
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
                  <strong class="question-title">{{ question.title }}</strong>
                  <span v-if="!readOnly && settings.showMeta" class="question-meta">
                    <span v-if="activeView === 'practice'" class="mode-tag">{{
                      modeNames[question.practice?.mode ?? 'implement']
                    }}</span>
                    <span>{{ getCategoryName(question.categoryId) }}</span>
                    <span v-if="settings.showFollowUps && question.followUps?.length"
                      >{{ question.followUps.length }} 道追问</span
                    >
                    <span class="difficulty-pill" :class="question.difficulty">{{
                      getDifficultyLabel(question.difficulty)
                    }}</span>
                    <span
                      v-for="tag in question.tags?.slice(0, 2)"
                      :key="tag"
                      class="question-tag"
                      >{{ tag }}</span
                    >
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
                  {{ question.heat }}
                </button>
                <span v-else-if="settings.showMeta" class="question-heat">
                  <Flame aria-hidden="true" />
                  热度 {{ question.heat }}
                </span>
                <button
                  class="favorite-button"
                  type="button"
                  :class="{ active: favoriteIds.has(question.id) }"
                  :aria-label="favoriteIds.has(question.id) ? '取消收藏' : '收藏题目'"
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

    <main v-if="currentVisit" class="detail-shell">
      <article
        :key="currentVisit.question.id"
        class="detail-card"
        :style="{ '--quiz-content-width': `${contentWidth}px` }"
      >
        <div v-if="trail.length && !readOnly && settings.showFollowUps" class="trail">
          <button type="button" class="reset-button" @click="returnToParent">← 返回上一级</button>
          <span>第 {{ trail.length }} 层追问</span>
          <button v-if="trail.length > 1" type="button" class="reset-button" @click="returnToRoot">
            回到原题
          </button>
        </div>
        <div v-if="!readOnly" class="detail-meta">
          <template v-if="settings.showMeta">
            <span>{{ getCategoryName(currentVisit.question.categoryId) }}</span>
            <span class="difficulty-pill" :class="currentVisit.question.difficulty">{{
              getDifficultyLabel(currentVisit.question.difficulty)
            }}</span>
          </template>
          <div class="detail-actions">
            <button
              v-if="settings.showMeta && authStore.isAuthenticated"
              class="question-heat heat-button"
              type="button"
              :aria-label="`加热度，当前热度 ${currentVisit.question.heat}`"
              title="加热度 +1"
              :disabled="
                heatingIds.has(currentVisit.question.id) ||
                currentVisit.question.heat >= MAX_QUESTION_HEAT
              "
              @click="addQuestionHeat(currentVisit.question)"
            >
              <Flame aria-hidden="true" />
              加热度 {{ currentVisit.question.heat }}
            </button>
            <span v-else-if="settings.showMeta" class="question-heat">
              <Flame aria-hidden="true" />
              热度 {{ currentVisit.question.heat }}
            </span>
            <button
              class="detail-favorite"
              type="button"
              :class="{ active: favoriteIds.has(currentVisit.question.id) }"
              :aria-pressed="favoriteIds.has(currentVisit.question.id)"
              @click="toggleQuestionFavorite(currentVisit.question.id)"
            >
              <Star aria-hidden="true" />
              {{ favoriteIds.has(currentVisit.question.id) ? '已收藏' : '收藏' }}
            </button>
            <RouterLink
              v-if="canEditQuestions"
              class="detail-edit"
              :to="{ name: 'admin-question-edit', params: { id: currentVisit.question.id } }"
            >
              编辑题目
            </RouterLink>
          </div>
        </div>
        <h1 ref="questionHeading" tabindex="-1">{{ currentVisit.question.title }}</h1>
        <QuestionCodeBlock
          v-if="
            currentVisit.question.codeSnippet &&
            currentVisit.question.codeSnippet.source !== currentPractice?.starter
          "
          class="question-code"
          :snippet="currentVisit.question.codeSnippet"
        />

        <div v-if="currentVisit.question.options?.length" class="options-section">
          <component
            :is="readOnly ? 'div' : 'button'"
            v-for="(option, index) in currentVisit.question.options"
            :key="option"
            class="option-item"
            :class="{ selected: !readOnly && currentVisit.selectedAnswer === option }"
            :aria-pressed="readOnly ? undefined : currentVisit.selectedAnswer === option"
            :type="readOnly ? undefined : 'button'"
            @click="!readOnly && (currentVisit.selectedAnswer = option)"
          >
            <span>{{ String.fromCharCode(65 + index) }}</span>
            {{ option }}
          </component>
        </div>

        <PracticePanel
          v-if="currentPractice"
          :question-id="currentVisit.question.id"
          :practice="currentPractice"
        />
        <div class="answer-toolbar">
          <h2 v-if="answerVisible" id="reference-answer-title">参考答案</h2>
          <button
            v-if="!readOnly"
            class="reveal-button"
            type="button"
            :aria-expanded="currentVisit.showAnswer"
            aria-controls="reference-answer"
            @click="currentVisit.showAnswer = !currentVisit.showAnswer"
          >
            {{ currentVisit.showAnswer ? '收起答案' : '查看参考答案' }}
          </button>
        </div>
        <div id="reference-answer">
          <section
            v-if="answerVisible"
            class="answer-section"
            aria-labelledby="reference-answer-title"
          >
            <MarkdownView :content="currentVisit.question.answer" />
            <div
              v-if="!readOnly && settings.showAnalysis && currentVisit.question.analysis"
              class="analysis-section"
            >
              <h3>答题解析</h3>
              <p>{{ currentVisit.question.analysis }}</p>
            </div>
          </section>
        </div>
        <FollowUp
          v-if="!readOnly && settings.showFollowUps"
          v-model="currentVisit.chat"
          :question="currentVisit.question"
          :path="followPath"
          :busy="navigationLoading"
          @open="openFollowUp"
        />
        <footer
          v-if="!readOnly && settings.showSources && currentSources.length"
          class="question-sources"
        >
          <h2>原始面试链接</h2>
          <ul>
            <li v-for="source in currentSources" :key="source.href">
              <a :href="source.href" target="_blank" rel="noopener noreferrer">
                <ExternalLink aria-hidden="true" />
                <span
                  >{{ source.label }} <small>{{ source.address }}</small></span
                >
              </a>
            </li>
          </ul>
        </footer>
      </article>

      <nav
        v-if="!trail.length"
        class="question-navigation"
        aria-label="练习题目导航"
        :aria-busy="navigationLoading"
      >
        <button
          type="button"
          :disabled="!canGoPrevious || navigationLoading"
          @click="moveQuestion(-1)"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 15 6-6 6 6" /></svg>
          上一题
        </button>
        <button v-if="session?.label && !canGoNext" type="button" @click="goBack">完成练习</button>
        <button
          v-else
          type="button"
          :disabled="!canGoNext || navigationLoading"
          @click="moveQuestion(1)"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
          下一题
        </button>
      </nav>
    </main>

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
import {
  BookOpen,
  ChevronRight,
  History,
  CodeXml,
  ExternalLink,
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
import MarkdownView from '@/components/common/MarkdownViewLazy'
import Skeleton from '@/components/common/Skeleton.vue'
import { useToast } from '@/composables/useToast'
import { STORAGE_KEYS } from '@/config/storage-keys'
import { api } from '@/lib/request'
import { getStorage, removeStorage, setStorage } from '@/lib/storage'
import { useAuthStore } from '@/stores/auth'
import type { Category, Question, QuestionWithNeighbors, FollowUpChat } from '@/types/interview'
import { debounce } from '@/utils/common'
import { modeNames, practiceFor } from './practice'
import {
  questionPageSizes,
  useCatalogFilters,
  useInterviewSettings,
  type CatalogView,
} from './settings'
import { MAX_QUESTION_HEAT, parseQuestionSourceUrl } from './question-metadata'
import { buildQuery, QUESTION_SEARCH_SCOPE_OPTIONS, readInterviewFavoriteIds } from './utils'

const InterviewSettings = defineAsyncComponent(() => import('./components/InterviewSettings.vue'))
const PracticePanel = defineAsyncComponent(() => import('./components/PracticePanel.vue'))
const FollowUp = defineAsyncComponent(() => import('./components/FollowUp.vue'))
const InterviewBoard = defineAsyncComponent(() => import('./components/InterviewBoard.vue'))
const QuestionCodeBlock = defineAsyncComponent(
  () => import('@/components/common/QuestionCodeBlock.vue'),
)

type QuestionFilters = {
  categoryId: string | number
  difficulty: string | number
  keyword: string
  searchScope: string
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

const difficultyOptions: SelectOption[] = [
  { value: '', label: '全部难度' },
  { value: 'easy', label: '简单' },
  { value: 'medium', label: '中等' },
  { value: 'hard', label: '困难' },
]
const sortOptions: SelectOption[] = [
  { value: '', label: '无排序' },
  { value: 'heat', label: '按热度排序' },
]

const router = useRouter()
const route = useRoute()
const authStore = useAuthStore()
const DocEntryButton = defineAsyncComponent(() => import('@/components/DocEntryButton.vue'))
const canEditQuestions = computed(() => authStore.isAuthenticated && authStore.isAdmin)
const { addToast } = useToast()
const settingsOpen = ref(false)
const preferences = useInterviewSettings()
const { settings, readOnly, contentWidth, showAnswerByDefault } = preferences
const {
  activeView,
  pageSize,
  searchKeyword,
  searchScope,
  selectedCategory,
  selectedDifficulty,
  selectedSort,
  boardFilters,
} = useCatalogFilters(settings)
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
  practice: activeView.value === 'practice' ? '1' : '',
}))
const hasFilters = computed(() =>
  Boolean(
    selectedCategory.value ||
      selectedDifficulty.value ||
      selectedSort.value ||
      searchScope.value ||
      searchKeyword.value.trim(),
  ),
)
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

const questionHeading = ref<HTMLElement | null>(null)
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
const answerVisible = computed(() => readOnly.value || currentVisit.value?.showAnswer)
const currentPractice = computed(() =>
  !readOnly.value && currentVisit.value ? practiceFor(currentVisit.value.question) : null,
)
const followPath = computed(() =>
  [baseVisit.value, ...trail.value].flatMap((v) => (v ? [v.question.id] : [])),
)
const showingQuestion = computed(() => isLinkedQuestion.value || !!currentVisit.value)
const currentSources = computed(() =>
  (currentVisit.value?.question.sourceUrls ?? []).flatMap((source) => {
    const url = parseQuestionSourceUrl(source)
    if (!url) return []
    const isNowcoder = url.hostname === 'nowcoder.com' || url.hostname.endsWith('.nowcoder.com')
    return [
      {
        href: url.href,
        label: isNowcoder ? '牛客原帖' : '面试原帖',
        address: url.host + url.pathname,
      },
    ]
  }),
)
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

function focusQuestion() {
  nextTick(() => {
    document.querySelector('.app-main')?.scrollTo({ top: 0, behavior: 'instant' })
    questionHeading.value?.focus({ preventScroll: true })
  })
}

async function openFollowUp(id: number) {
  if (navigationLoading.value || followPath.value.includes(id)) return
  const parent = currentVisit.value
  navigationLoading.value = true
  try {
    const question = await api.get<Question>(`/api/questions/${id}`, { auth: false })
    if (currentVisit.value !== parent || readOnly.value || !settings.showFollowUps) return
    trail.value.push(createVisit(question))
    focusQuestion()
  } catch {
    if (currentVisit.value === parent) addToast('error', '追问加载失败，请重试')
  } finally {
    navigationLoading.value = false
  }
}

function returnToRoot() {
  trail.value = []
  focusQuestion()
}

function returnToParent() {
  trail.value.pop()
  focusQuestion()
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
  focusQuestion()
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
  focusQuestion()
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
  focusQuestion()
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
  ({ easy: '简单', medium: '中等', hard: '困难' })[difficulty] ?? difficulty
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
      focusQuestion()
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
