<template>
  <div class="question-management">
    <div class="page-header">
      <div>
        <h1>题目管理</h1>
        <p class="page-desc">共 {{ total }} 道题目</p>
      </div>
      <button type="button" class="list-action primary" @click="goCreate">新建题目</button>
    </div>

    <div class="search-bar">
      <div class="search-group">
        <div class="search-input-wrapper">
          <Search class="search-icon" :size="16" aria-hidden="true" />
          <input
            ref="searchInput"
            v-model="searchKeyword"
            aria-label="搜索题目"
            :placeholder="searchScope === 'title' ? '搜索题目标题…' : '搜索题目…'"
            class="search-input"
          />
          <AdminIconButton
            v-if="searchKeyword"
            class="search-clear"
            variant="quiet"
            label="清除搜索"
            @click="clearSearch"
          >
            <X :size="16" aria-hidden="true" />
          </AdminIconButton>
        </div>
        <CustomSelect
          v-model="searchScope"
          :options="QUESTION_SEARCH_SCOPE_OPTIONS"
          aria-label="搜索范围"
          width="104px"
        />
      </div>
      <div class="filter-controls">
        <div class="category-filter">
          <CustomSelect
            v-model="selectedCategory"
            class="category-select"
            :options="categoryFilterOptions"
            aria-label="分类筛选"
            placeholder="全部分类"
          />
          <button
            type="button"
            class="list-action"
            aria-haspopup="dialog"
            @click="categoryDialogOpen = true"
          >
            管理分类
          </button>
        </div>
        <CustomSelect
          v-model="selectedDifficulty"
          class="difficulty-select"
          :options="difficultyFilterOptions"
          aria-label="难度筛选"
          placeholder="全部难度"
        />
      </div>
    </div>

    <!-- 批量操作 -->
    <div v-if="selectedIds.length > 0" class="batch-bar" :inert="isLoading || isMoving">
      <span class="batch-info">已选 {{ selectedIds.length }} 道题</span>
      <div class="batch-actions" role="group" aria-label="题目批量操作">
        <button
          type="button"
          class="list-action primary"
          :disabled="categoriesLoading || !categories.length"
          aria-haspopup="dialog"
          @click="openMoveDialog"
        >
          移动到分类
        </button>
        <button type="button" class="list-action danger" @click="batchDelete">批量删除</button>
        <button type="button" class="list-action quiet" @click="selectedIds = []">取消选择</button>
      </div>
    </div>

    <!-- 加载态 -->
    <div v-if="isLoading && !hasLoadedPage" class="loading-state" role="status">
      <div class="loading-spinner"></div>
      <span>加载中...</span>
    </div>

    <!-- 空状态 -->
    <EmptyState
      v-else-if="questions.length === 0"
      :icon="hasFilters ? SearchX : FileQuestionMark"
      :title="hasFilters ? '没有符合条件的题目' : '暂无题目'"
    >
      <button v-if="hasFilters" type="button" class="list-action" @click="clearFilters">
        清除筛选
      </button>
      <button v-else type="button" class="list-action primary" @click="goCreate">新建题目</button>
    </EmptyState>

    <!-- 题目列表（紧凑） -->
    <div v-else class="question-list" :aria-busy="isLoading" :inert="isLoading || isMoving">
      <div v-for="question in questions" :key="question.id" class="question-row">
        <div class="row-check">
          <input
            type="checkbox"
            :aria-label="`选中题目 ${question.title}`"
            :checked="selectedIds.includes(question.id)"
            @change="toggleSelect(question.id)"
          />
        </div>
        <RouterLink
          class="row-body"
          :to="{ name: 'admin-question-edit', params: { id: question.id } }"
        >
          <span class="row-title-row">
            <span class="row-title">{{ question.title }}</span>
            <span class="row-meta">
              <span class="diff-badge" :class="question.difficulty">{{
                difficultyText(question.difficulty)
              }}</span>
              <span class="cat-tag">{{ getCategoryName(question.categoryId) }}</span>
              <span v-if="question.tags?.length" class="row-tags">
                <span v-for="tag in question.tags.slice(0, 2)" :key="tag" class="row-tag">{{
                  tag
                }}</span>
                <span v-if="question.tags.length > 2" class="row-tag-more"
                  >+{{ question.tags.length - 2 }}</span
                >
              </span>
            </span>
          </span>
        </RouterLink>
        <AdminIconButton
          class="row-delete"
          :label="`删除题目 ${question.title}`"
          hint="删除题目"
          variant="danger"
          @click="confirmDelete(question)"
        >
          <Trash2 :size="16" aria-hidden="true" />
        </AdminIconButton>
      </div>
    </div>

    <CustomPagination
      class="question-pagination"
      aria-label="题目管理分页"
      item-label="题"
      :current-page="currentPage"
      :page-count="totalPages"
      :page-size="pageSize"
      :page-sizes="pageSizes"
      :total="total"
      :disabled="isLoading || isMoving"
      @update:current-page="changePage"
      @update:page-size="changePage(1, $event)"
    />

    <QuestionCategoryDialog
      v-model:open="categoryDialogOpen"
      :categories="categories"
      :loading="categoriesLoading"
      :load-failed="categoriesLoadFailed"
      @refresh="fetchCategories"
      @view="viewCategory"
      @notice="showToast"
    />

    <Modal
      :open="moveIds.length > 0"
      title="移动到分类"
      :close-on-overlay="!isMoving"
      :show-close="!isMoving"
      :width="420"
      @close="closeMoveDialog"
    >
      <p class="move-summary">已选 {{ moveIds.length }} 道题</p>
      <CustomSelect
        v-model="moveCategoryId"
        :options="categoryOptions"
        :disabled="isMoving"
        aria-label="目标分类"
        placeholder="请选择目标分类"
        block
      />
      <template #footer>
        <AdminIconButton label="取消移动" :disabled="isMoving" @click="closeMoveDialog">
          <X :size="18" aria-hidden="true" />
        </AdminIconButton>
        <AdminIconButton
          :label="isMoving ? '正在移动题目' : '确认移动'"
          variant="primary"
          :disabled="isMoving || !moveCategory"
          :busy="isMoving"
          @click="moveQuestions"
        >
          <Check :size="19" aria-hidden="true" />
        </AdminIconButton>
      </template>
    </Modal>

    <Toast ref="toastRef" />
  </div>
</template>

<script setup lang="ts">
import { ref, watch, onMounted, onUnmounted, computed, useTemplateRef } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import { Check, FileQuestionMark, Search, SearchX, Trash2, X } from '@lucide/vue'
import Toast from '@/components/common/Toast.vue'
import CustomPagination from '@/components/common/CustomPagination.vue'
import type { SelectOption } from '@/components/common/CustomSelect.vue'
import CustomSelect from '@/components/common/CustomSelect.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import Modal from '@/components/common/Modal.vue'
import QuestionCategoryDialog from './QuestionCategoryDialog.vue'
import AdminIconButton from './AdminIconButton.vue'
import type { Question, Category } from '@/types/interview'
import { STORAGE_KEYS } from '@/config/storage-keys'
import { api } from '@/lib/request'
import { getStorage, setStorage } from '@/lib/storage'
import { useConfirm } from '@/composables/useConfirm'
import { buildQuery, QUESTION_SEARCH_SCOPE_OPTIONS } from '@/apps/interview/utils'

const { confirm } = useConfirm()

const router = useRouter()
const toastRef = ref<InstanceType<typeof Toast> | null>(null)
function showToast(type: 'success' | 'error' | 'warning' | 'info', message: string) {
  toastRef.value?.addToast(type, message)
}

interface QuestionListPreferences {
  keyword: string
  searchScope: string
  categoryId: number | ''
  difficulty: string
  page: number
  pageSize: number
}

const defaultPageSize = 10
const pageSizes = [defaultPageSize, 20, 50, 100]
const difficultyFilterOptions: SelectOption[] = [
  { value: '', label: '全部难度' },
  { value: 'easy', label: '简单' },
  { value: 'medium', label: '中等' },
  { value: 'hard', label: '困难' },
]
const savedList = getStorage<Partial<QuestionListPreferences>>(
  STORAGE_KEYS.QUESTION_LIST_PREFERENCES,
)
const savedCategory = savedList?.categoryId
const savedDifficulty = savedList?.difficulty ?? ''
const savedPage = savedList?.page ?? 1
const savedPageSize = savedList?.pageSize ?? defaultPageSize
const searchInput = useTemplateRef<HTMLInputElement>('searchInput')
const searchKeyword = ref(typeof savedList?.keyword === 'string' ? savedList.keyword : '')
const searchScope = ref(savedList?.searchScope === 'title' ? 'title' : '')
const selectedCategory = ref<number | ''>(
  typeof savedCategory === 'number' && Number.isSafeInteger(savedCategory) && savedCategory > 0
    ? savedCategory
    : '',
)
const selectedDifficulty = ref(
  difficultyFilterOptions.some(({ value }) => value === savedDifficulty) ? savedDifficulty : '',
)
const hasFilters = computed(
  () => !!(searchKeyword.value.trim() || selectedCategory.value || selectedDifficulty.value),
)

const questions = ref<Question[]>([])
const categories = ref<Category[]>([])
const categoriesLoading = ref(true)
const categoriesLoadFailed = ref(false)
const categoryDialogOpen = ref(false)
const currentPage = ref(Number.isSafeInteger(savedPage) && savedPage > 0 ? savedPage : 1)
const pageSize = ref(pageSizes.includes(savedPageSize) ? savedPageSize : defaultPageSize)
const total = ref(0)
const totalPages = ref(1)
const isLoading = ref(true)
const hasLoadedPage = ref(false)

const selectedIds = ref<number[]>([])
const moveIds = ref<number[]>([])
const moveCategoryId = ref<number | null>(null)
const isMoving = ref(false)
const moveCategory = computed(() => categories.value.find(({ id }) => id === moveCategoryId.value))

const categoryOptions = computed<SelectOption[]>(() =>
  categories.value.map(({ id, name }) => ({ value: id, label: name })),
)
const categoryFilterOptions = computed<SelectOption[]>(() => [
  { value: '', label: '全部分类' },
  ...categoryOptions.value,
])

let searchTimer: ReturnType<typeof setTimeout> | undefined
let listRequest: AbortController | undefined
let categoriesRequest: AbortController | undefined

watch(
  [searchKeyword, searchScope, selectedCategory, selectedDifficulty],
  (
    [keyword, scope, category, difficulty],
    [, previousScope, previousCategory, previousDifficulty],
  ) => {
    clearTimeout(searchTimer)
    searchTimer = undefined
    if (
      !keyword.trim() ||
      scope !== previousScope ||
      category !== previousCategory ||
      difficulty !== previousDifficulty
    ) {
      void fetchQuestions(1)
      return
    }
    searchTimer = setTimeout(() => {
      searchTimer = undefined
      void fetchQuestions(1)
    }, 400)
  },
)

function changePage(page: number, limit = pageSize.value) {
  if (isLoading.value || page < 1 || page > totalPages.value) return
  if (searchTimer !== undefined) {
    clearTimeout(searchTimer)
    searchTimer = undefined
    void fetchQuestions(1, limit)
    return
  }
  void fetchQuestions(page, limit)
}

onMounted(async () => {
  await Promise.all([fetchCategories(), fetchQuestions()])
})

onUnmounted(() => {
  // 离开列表前记下还在等待防抖的搜索。
  if (searchTimer !== undefined) rememberList(1, pageSize.value)
  clearTimeout(searchTimer)
  listRequest?.abort()
  categoriesRequest?.abort()
})

function rememberList(page: number, limit: number) {
  const preferences: QuestionListPreferences = {
    keyword: searchKeyword.value,
    searchScope: searchScope.value,
    categoryId: selectedCategory.value,
    difficulty: selectedDifficulty.value,
    page,
    pageSize: limit,
  }
  setStorage(STORAGE_KEYS.QUESTION_LIST_PREFERENCES, preferences)
}

async function fetchCategories() {
  categoriesRequest?.abort()
  const request = new AbortController()
  categoriesRequest = request
  categoriesLoading.value = true
  categoriesLoadFailed.value = false
  try {
    const data = await api.get<Category[]>('/api/questions/categories', { signal: request.signal })
    if (request.signal.aborted) return
    categories.value = data
    if (selectedCategory.value && !data.some(({ id }) => id === selectedCategory.value)) {
      selectedCategory.value = ''
    }
  } catch {
    if (request.signal.aborted) return
    categoriesLoadFailed.value = true
    showToast('error', '获取分类失败')
  } finally {
    if (!request.signal.aborted) categoriesLoading.value = false
  }
}

async function fetchQuestions(page = currentPage.value, limit = pageSize.value) {
  rememberList(page, limit)
  listRequest?.abort()
  const request = new AbortController()
  listRequest = request
  isLoading.value = true
  const keyword = searchKeyword.value.trim()
  const query = buildQuery({
    page,
    limit,
    categoryId: selectedCategory.value,
    difficulty: selectedDifficulty.value,
    keyword,
    searchScope: keyword ? searchScope.value : '',
  })
  try {
    const data = await api.get<{ questions: Question[]; total: number; totalPages: number }>(
      `/api/questions?${query}`,
      { auth: false, signal: request.signal },
    )
    if (request.signal.aborted) return
    const lastPage = Math.max(1, data.totalPages)
    if (page > lastPage) return fetchQuestions(lastPage, limit)
    questions.value = data.questions
    total.value = data.total
    totalPages.value = lastPage
    currentPage.value = page
    pageSize.value = limit
    hasLoadedPage.value = true
    selectedIds.value = []
  } catch {
    if (!request.signal.aborted) showToast('error', '获取题目失败')
  } finally {
    if (!request.signal.aborted) isLoading.value = false
  }
}

function toggleSelect(id: number) {
  const idx = selectedIds.value.indexOf(id)
  if (idx > -1) selectedIds.value.splice(idx, 1)
  else selectedIds.value.push(id)
}

function getCategoryName(categoryId: number) {
  const cat = categories.value.find((c) => c.id === categoryId)
  return cat?.name || '未分类'
}

function difficultyText(difficulty: string) {
  const map = { easy: '简单', medium: '中等', hard: '困难' }
  return map[difficulty as keyof typeof map] || difficulty
}

function goCreate() {
  router.push('/admin/questions/create')
}

function clearSearch() {
  searchKeyword.value = ''
  searchInput.value?.focus()
}

function clearFilters() {
  searchKeyword.value = ''
  selectedDifficulty.value = ''
  selectedCategory.value = ''
}

function viewCategory(id: number) {
  categoryDialogOpen.value = false
  if (selectedCategory.value === id && !selectedDifficulty.value && !searchKeyword.value) {
    void fetchQuestions(1)
    return
  }
  searchKeyword.value = ''
  selectedDifficulty.value = ''
  selectedCategory.value = id
}

function openMoveDialog() {
  moveCategoryId.value = null
  moveIds.value = [...selectedIds.value]
}

function closeMoveDialog() {
  if (!isMoving.value) moveIds.value = []
}

async function moveQuestions() {
  const category = moveCategory.value
  if (!category || !moveIds.value.length || isMoving.value) return

  isMoving.value = true
  try {
    const { data } = await api.post<{ data: { requested: number; moved: number } }>(
      '/api/questions/batch-category',
      { ids: moveIds.value, categoryId: category.id },
    )
    moveIds.value = []
    selectedIds.value = []
    const message = `已将 ${data.moved} 道题目移动到「${category.name}」`
    if (data.moved === data.requested) showToast('success', message)
    else showToast('warning', `${message}，其余题目已在目标分类或已不存在`)
  } catch (error) {
    showToast('error', error instanceof Error ? error.message : '移动题目失败')
  } finally {
    await Promise.all([fetchQuestions(), fetchCategories()])
    isMoving.value = false
  }
}

async function confirmDelete(question: Question) {
  const ok = await confirm(`确定删除「${question.title}」？`)
  if (!ok) return
  deleteQuestion(question.id)
}

async function deleteQuestion(id: number) {
  try {
    await api.delete(`/api/questions/${id}`)
    showToast('success', '已删除')
    await Promise.all([fetchQuestions(), fetchCategories()])
  } catch (e) {
    showToast('error', e instanceof Error ? e.message : '删除失败')
  }
}

async function batchDelete() {
  const ok = await confirm(`确定删除 ${selectedIds.value.length} 道题目？`)
  if (!ok) return
  const requested = selectedIds.value.length
  try {
    // 使用服务端实际删除数量反馈结果。
    const res = await api.post<{ data: { requested: number; deleted: number } }>(
      '/api/questions/batch-delete',
      { ids: selectedIds.value },
    )
    const deleted = res.data?.deleted ?? requested
    if (deleted === requested) showToast('success', `已删除 ${deleted} 道题目`)
    else showToast('warning', `已删除 ${deleted} 道题目，另有 ${requested - deleted} 道已不存在`)
    selectedIds.value = []
  } catch (e) {
    // 失败也要刷新：服务端可能已经删掉了一部分，界面必须回到真实状态
    showToast('error', e instanceof Error ? e.message : '批量删除失败')
  } finally {
    await Promise.all([fetchQuestions(), fetchCategories()])
  }
}
</script>

<style scoped>
.question-management {
  max-width: 1200px;
  margin: 0 auto;
}

.page-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  margin-bottom: 20px;
}

.page-header h1 {
  margin: 0;
  font-size: var(--font-size-4xl);
  color: var(--text-primary);
}

.page-desc {
  margin: 4px 0 0;
  color: var(--text-secondary);
  font-size: var(--font-size-control);
}

.list-action {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  min-height: 38px;
  padding: 0 11px;
  border: 1px solid var(--border-color);
  border-radius: var(--radius-sm);
  background: var(--bg-card);
  color: var(--text-primary);
  font: inherit;
  font-size: var(--font-size-control);
  font-weight: 500;
  white-space: nowrap;
  cursor: pointer;
}

.list-action:hover:not(:disabled) {
  background: var(--bg-hover);
}

.list-action.primary {
  border-color: transparent;
  background: var(--accent-bg);
  color: var(--accent-text);
  font-weight: 600;
}

.list-action.primary:hover:not(:disabled) {
  border-color: var(--accent);
  background: var(--accent-bg);
}

.list-action.quiet {
  border-color: transparent;
  background: transparent;
}

.list-action.danger {
  color: var(--danger-text);
}

.list-action.danger:hover:not(:disabled) {
  background: var(--danger-bg);
}

.list-action:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

.list-action:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.search-bar {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 16px;
}

.search-group {
  display: flex;
  flex: 1 1 310px;
  gap: 8px;
  min-width: 0;
}

.search-input-wrapper {
  flex: 1;
  min-width: 0;
  position: relative;
  display: flex;
  align-items: center;
}

.search-icon {
  position: absolute;
  left: 12px;
  color: var(--text-muted);
  pointer-events: none;
}

.search-input {
  width: 100%;
  height: 38px;
  padding: 0 38px 0 36px;
  border: 1px solid var(--border-color);
  border-radius: var(--radius-sm);
  font-size: var(--font-size-body);
  outline: none;
  background: var(--bg-input);
  color: var(--text-primary);
}

.search-input:focus {
  border-color: var(--accent);
  box-shadow: 0 0 0 3px rgba(var(--accent-rgb), 0.14);
}

.search-clear {
  --admin-icon-size: 30px;
  position: absolute;
  right: 4px;
}

.filter-controls,
.category-filter {
  display: flex;
  align-items: center;
  min-width: 0;
}

.filter-controls {
  flex-wrap: wrap;
  gap: 8px;
}

.category-filter {
  gap: 4px;
}

.filter-controls .category-select {
  width: 148px;
  min-width: 0;
}

.filter-controls .difficulty-select {
  width: 116px;
  min-width: 0;
}

.batch-bar {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  padding: 5px 8px 5px 12px;
  background: var(--bg-subtle);
  border: 1px solid var(--border-light);
  border-radius: var(--radius-sm);
  margin-bottom: 12px;
}

.batch-info {
  font-size: var(--font-size-control);
  font-weight: 600;
  color: var(--text-secondary);
}

.batch-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.batch-actions .list-action {
  min-height: 34px;
  padding-inline: 9px;
}

.move-summary {
  margin: 0 0 12px;
  color: var(--text-secondary);
}

.loading-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  padding: 48px 0;
  color: var(--text-secondary);
}

.loading-spinner {
  width: 30px;
  height: 30px;
  border: 3px solid var(--border-light);
  border-top-color: var(--accent);
  border-radius: 50%;
  animation: vc-spin 0.8s linear infinite;
}

.question-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.question-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 7px 10px 7px 14px;
  background: var(--bg-card);
  border-radius: 8px;
  box-shadow: var(--shadow-sm);
  border: 1px solid transparent;
  transition: all 0.15s;
}

.question-row:hover {
  border-color: var(--border-light);
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.05);
}

.row-check input {
  width: 16px;
  height: 16px;
  cursor: pointer;
  accent-color: var(--accent);
  display: block;
}

.row-body {
  flex: 1;
  min-width: 0;
  padding-block: 4px;
  text-decoration: none;
}

.row-title-row {
  display: flex;
  align-items: center;
  gap: 10px;
}

.row-title {
  min-width: 0;
  font-size: var(--font-size-body);
  font-weight: 500;
  color: var(--text-primary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.row-body:hover .row-title,
.row-body:focus-visible .row-title {
  color: var(--accent-text);
}

.row-meta {
  display: flex;
  gap: 4px;
  align-items: center;
  flex-shrink: 0;
  min-width: 0;
  max-width: 55%;
}

.diff-badge {
  flex: none;
  padding: 1px 7px;
  border-radius: 10px;
  font-size: var(--font-size-meta);
  font-weight: 500;
}
.diff-badge.easy {
  background: var(--success-bg);
  color: var(--success-text);
}
.diff-badge.medium {
  background: var(--warning-bg);
  color: var(--warning-text);
}
.diff-badge.hard {
  background: var(--danger-bg);
  color: var(--danger-text);
}

.cat-tag {
  flex: none;
  max-width: min(140px, 55%);
  padding: 1px 7px;
  border-radius: 10px;
  background: var(--accent-bg);
  color: var(--accent-text);
  font-size: var(--font-size-meta);
}

.row-tags {
  display: flex;
  gap: 3px;
  min-width: 0;
}
.row-tag {
  padding: 1px 6px;
  border-radius: 8px;
  background: var(--tag-bg);
  color: var(--text-secondary);
  font-size: var(--font-size-caption);
}
.row-tag-more {
  flex: none;
  font-size: var(--font-size-caption);
  color: var(--text-muted);
}

.cat-tag,
.row-tag {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.row-delete {
  --admin-icon-size: 34px;
}

@media (hover: hover) and (pointer: fine) {
  .row-delete {
    opacity: 0;
    pointer-events: none;
  }

  .question-row:is(:hover, :focus-within) .row-delete {
    opacity: 1;
    pointer-events: auto;
  }
}

.question-pagination {
  margin-top: 20px;
}

@media (max-width: 640px) {
  .search-group,
  .filter-controls {
    flex-basis: 100%;
  }

  .category-filter {
    flex: 1 1 155px;
  }

  .filter-controls .category-select {
    flex: 1;
    width: auto;
  }

  .filter-controls .difficulty-select {
    flex: 1 1 90px;
    width: auto;
  }

  .row-title-row {
    display: grid;
    gap: 4px;
  }

  .row-meta {
    max-width: 100%;
  }
}

@media (max-width: 380px) {
  .filter-controls .difficulty-select {
    flex-basis: 84px;
  }

  .filter-controls :deep(.select-trigger) {
    padding-inline: 6px;
  }
}
</style>
