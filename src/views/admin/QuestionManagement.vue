<template>
  <div ref="pageRoot" class="question-management admin-page">
    <div class="admin-page-header" :inert="busy">
      <div class="heading">
        <h1>题目管理</h1>
        <span v-if="hasLoadedPage" class="admin-pill accent">{{ total }} 道</span>
      </div>
      <div class="admin-actions">
        <button
          type="button"
          class="admin-button"
          aria-haspopup="dialog"
          @click="categoryDialogOpen = true"
        >
          <FolderCog :size="16" />管理分类
        </button>
        <button type="button" class="admin-button new-question" @click="goCreate">
          <Plus :size="17" />新建题目
        </button>
      </div>
    </div>
    <div class="admin-panel">
      <div class="admin-toolbar" :inert="busy">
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

        <CustomSelect
          v-model="selectedCategory"
          class="category-select"
          :options="categoryFilterOptions"
          aria-label="分类筛选"
          width="150px"
        />
        <CustomSelect
          v-model="selectedDifficulty"
          :options="difficultyFilterOptions"
          aria-label="难度筛选"
          width="112px"
        />
        <button
          type="button"
          class="admin-button"
          :class="{ primary: filterCount }"
          aria-label="更多筛选"
          aria-haspopup="dialog"
          @click="filterOpen = true"
        >
          <ListFilter :size="16" />更多筛选<span v-if="filterCount">{{ filterCount }}</span>
        </button>
        <CustomSelect v-model="sort" :options="sorts" aria-label="排序方式" width="118px" />
        <AdminIconButton v-if="hasFilters" label="清除筛选" variant="quiet" @click="clearFilters"
          ><RotateCcw :size="16"
        /></AdminIconButton>
      </div>
      <div v-if="selectedIds.length" class="batch-bar" :inert="blocked" :aria-busy="busy">
        <span role="status">{{ busy ? '处理中…' : '已选 ' + selectedIds.length + ' 道题' }}</span>
        <button
          v-if="selectedIds.length < total"
          type="button"
          class="admin-button primary small"
          @click="selectAll"
        >
          全选 {{ total }} 道
        </button>
        <div class="batch-actions" role="group" aria-label="题目批量操作">
          <button
            type="button"
            class="admin-button small"
            :disabled="!categories.length || categoriesLoading"
            @click="openBatch('category')"
          >
            移动到分类
          </button>
          <button type="button" class="admin-button small" @click="openBatch('edit')">
            批量编辑
          </button>
          <button type="button" class="admin-button small danger" @click="batchDelete">
            批量删除
          </button>
          <button type="button" class="admin-button quiet small" @click="selectedIds = []">
            取消选择
          </button>
        </div>
      </div>
      <div v-if="listFailed" class="admin-inline-state error" role="alert">
        获取题目失败<button
          type="button"
          class="admin-button small"
          @click="fetchQuestions(failedPage)"
        >
          重试
        </button>
      </div>
      <div
        v-else-if="isLoading && !hasLoadedPage"
        class="admin-inline-state loading-state"
        role="status"
      >
        加载中…
      </div>
      <EmptyState
        v-else-if="!questions.length"
        :icon="hasFilters ? SearchX : FileQuestionMark"
        :title="hasFilters ? '没有符合条件的题目' : '暂无题目'"
      >
        <button v-if="hasFilters" type="button" class="admin-button" @click="clearFilters">
          清除筛选
        </button>
        <button v-else type="button" class="admin-button primary" @click="goCreate">
          新建题目
        </button>
      </EmptyState>
      <table
        v-else
        class="question-list"
        aria-label="题目列表"
        :aria-busy="isLoading"
        :inert="blocked"
      >
        <thead>
          <tr>
            <th class="check-column">
              <input
                type="checkbox"
                aria-label="全选当前页"
                :checked="pageChecked"
                :indeterminate="someChecked && !pageChecked"
                @change="togglePage"
              />
            </th>
            <th scope="col">题目</th>
            <th scope="col" class="category-column">分类</th>
            <th scope="col" class="level-column">难度</th>
            <th scope="col" class="practice-column">手写练习</th>
            <th scope="col" class="links-column">追问</th>
            <th scope="col" class="actions-column">操作</th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="question in questions"
            :key="question.id"
            class="question-row"
            :class="{ selected: selected.has(question.id) }"
          >
            <td class="row-check">
              <input
                type="checkbox"
                :aria-label="'选中题目 ' + question.title"
                :checked="selected.has(question.id)"
                @change="toggleSelect(question.id)"
              />
            </td>
            <td class="title-cell">
              <RouterLink class="row-body" :to="editorLocation(question.id)">
                <span class="row-title">{{ question.title }}</span>
                <span
                  v-if="
                    question.tags?.length ||
                    question.options?.length ||
                    sort === 'heat' ||
                    sort === 'updated'
                  "
                  class="row-tags"
                >
                  <span v-if="question.options?.length" class="choice">选择题</span>
                  <span v-if="sort === 'heat'">热度 {{ question.heat }}</span>
                  <span v-if="sort === 'updated'">{{
                    question.updatedAt
                      ? new Date(question.updatedAt).toLocaleString()
                      : '暂无修改记录'
                  }}</span>
                  <span v-for="tag in question.tags?.slice(0, 3)" :key="tag">{{ tag }}</span>
                  <span v-if="question.tags?.length > 3" :title="question.tags.slice(3).join('、')"
                    >+{{ question.tags.length - 3 }}</span
                  >
                </span>
              </RouterLink>
            </td>
            <td class="cat-tag">{{ getCategoryName(question.categoryId) }}</td>
            <td class="level">
              <span
                class="admin-pill"
                :class="{ easy: 'success', medium: 'warning', hard: 'danger' }[question.difficulty]"
                >{{ difficultyText(question.difficulty) }}</span
              >
            </td>
            <td class="practice" :class="{ empty: !question.practice }">
              <span v-if="question.practice" class="practice-info"
                ><CodeXml :size="15" />{{
                  question.practice.tests.length
                    ? question.practice.tests.length + ' 用例'
                    : '无用例'
                }}</span
              >
              <span v-else>—</span>
            </td>
            <td class="links" :class="{ empty: !question.followUps?.length }">
              <span v-if="question.followUps?.length" class="practice-info"
                ><MessagesSquare :size="14" />{{ question.followUps.length }}</span
              >
              <span v-else>—</span>
            </td>
            <td class="row-actions">
              <div>
                <AdminIconButton
                  :label="'预览题目 ' + question.title"
                  hint="预览题目"
                  variant="quiet"
                  @click="preview = question"
                  ><Eye :size="17"
                /></AdminIconButton>
                <AdminIconButton
                  :label="'删除题目 ' + question.title"
                  hint="删除题目"
                  variant="danger"
                  @click="confirmDelete(question)"
                  ><Trash2 :size="16"
                /></AdminIconButton>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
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
      :disabled="blocked"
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

    <QuestionFilterDialog
      v-if="filterOpen"
      :filters="filters"
      @close="filterOpen = false"
      @apply="applyFilters"
    />
    <Drawer :open="!!preview" title="题目预览" side="right" :width="660" @close="preview = null">
      <template v-if="preview">
        <div class="preview-meta">
          <span class="admin-pill accent">{{ getCategoryName(preview.categoryId) }}</span>
          <span>{{ difficultyText(preview.difficulty) }}</span>
          <span v-if="preview.practice">手写练习 · {{ preview.practice.tests.length }} 用例</span>
        </div>
        <h2 class="preview-title">{{ preview.title }}</h2>
        <QuestionPreviewContent :question="preview" details />
      </template>
      <template #footer>
        <RouterLink v-if="preview" class="admin-button primary" :to="editorLocation(preview.id)"
          ><PencilLine :size="15" />编辑题目</RouterLink
        >
      </template>
    </Drawer>
    <Modal
      :open="!!batch"
      :title="batch === 'category' ? '移动到分类' : '批量编辑'"
      :close-on-overlay="!busy"
      :show-close="!busy"
      :width="420"
      @close="closeBatch"
    >
      <div class="batch-form" :inert="busy">
        <p>已选 {{ selectedIds.length }} 道题</p>
        <CustomSelect
          v-if="batch === 'category'"
          v-model="moveCategoryId"
          :options="categoryOptions"
          aria-label="目标分类"
          placeholder="请选择目标分类"
          block
        />
        <template v-else>
          <CustomSelect v-model="batchAction" :options="batchActions" aria-label="编辑内容" block />
          <CustomSelect
            v-if="batchAction === 'difficulty'"
            v-model="batchValue"
            :options="difficultyFilterOptions.slice(1)"
            aria-label="目标难度"
            placeholder="请选择难度"
            block
          />
          <input
            v-else-if="batchAction === 'addSource'"
            v-model="batchValue"
            class="admin-input"
            type="url"
            placeholder="原始面试链接"
            aria-label="原始面试链接"
          />
          <input
            v-else
            v-model="batchValue"
            class="admin-input"
            placeholder="标签"
            aria-label="标签"
          />
          <div class="tags" v-if="batchAction.endsWith('Tags') && batchTags.length">
            <span v-for="tag in batchTags" :key="tag" class="admin-pill">{{ tag }}</span>
          </div>
        </template>
        <p v-if="batchError" class="admin-field-error" role="alert">{{ batchError }}</p>
      </div>
      <template #footer>
        <AdminIconButton
          :label="batch === 'category' ? '取消移动' : '取消编辑'"
          :disabled="busy"
          @click="closeBatch"
          ><X :size="18"
        /></AdminIconButton>
        <AdminIconButton
          :label="batch === 'category' ? '确认移动' : '确认编辑'"
          variant="primary"
          :disabled="busy || !canSubmit"
          :busy="busy"
          @click="submitBatch"
          ><Check :size="19"
        /></AdminIconButton>
      </template>
    </Modal>

    <Toast ref="toastRef" />
  </div>
</template>

<script setup lang="ts">
import {
  ref,
  shallowRef,
  nextTick,
  watch,
  onMounted,
  onUnmounted,
  computed,
  useTemplateRef,
} from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import {
  Check,
  CodeXml,
  Eye,
  FileQuestionMark,
  FolderCog,
  ListFilter,
  MessagesSquare,
  PencilLine,
  Plus,
  RotateCcw,
  Search,
  SearchX,
  Trash2,
  X,
} from '@lucide/vue'
import Drawer from '@/components/common/Drawer.vue'
import QuestionFilterDialog from './QuestionFilterDialog.vue'
import QuestionPreviewContent from './QuestionPreviewContent.vue'
import { parseQuestionSourceUrl } from '@/apps/interview/question-metadata'
import {
  emptyFilters,
  sorts,
  batchActions,
  submitBatches,
  type QuestionFilters,
} from './question-list'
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
  sort: string
  filters: QuestionFilters
  scrollTop: number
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
const filterOpen = ref(false)
const filters = ref<QuestionFilters>({ ...emptyFilters(), ...savedList?.filters })
const sort = ref(sorts.find((option) => option.value === savedList?.sort)?.value ?? '')
const filterCount = computed(() => Object.values(filters.value).filter((v) => v.length > 0).length)
function applyFilters(value: QuestionFilters) {
  filterOpen.value = false
  if (JSON.stringify(filters.value) !== JSON.stringify(value)) filters.value = value
}
const hasFilters = computed(
  () =>
    !!(
      searchKeyword.value.trim() ||
      selectedCategory.value ||
      selectedDifficulty.value ||
      filterCount.value
    ),
)

const pageRoot = useTemplateRef<HTMLElement>('pageRoot')
const preview = shallowRef<Question | null>(null)
const questions = shallowRef<Question[]>([])
const listFailed = ref(false)
const failedPage = ref(1)
const pendingSearch = ref(false)
const busy = ref(false)
const blocked = computed(() => busy.value || isLoading.value || pendingSearch.value)
const scope = computed(() => ({
  categoryId: selectedCategory.value,
  difficulty: selectedDifficulty.value,
  keyword: searchKeyword.value.trim(),
  searchScope: searchKeyword.value.trim() ? searchScope.value : '',
  ...filters.value,
  tags: filters.value.tags.length ? JSON.stringify(filters.value.tags) : '',
  sort: sort.value,
}))
function editorLocation(id: number) {
  return {
    name: 'admin-question-edit',
    params: { id },
    state: { questionScope: buildQuery(scope.value) },
  }
}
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
const selected = computed(() => new Set(selectedIds.value))
const pageChecked = computed(
  () => questions.value.length > 0 && questions.value.every((q) => selected.value.has(q.id)),
)
const someChecked = computed(() => questions.value.some((q) => selected.value.has(q.id)))
const batch = ref<'category' | 'edit' | null>(null)
const batchAction = ref('difficulty')
const batchValue = ref('')
const batchError = ref('')
const batchTags = computed(() => [
  ...new Set(
    batchValue.value
      .split(/[,，\n]/)
      .map((tag) => tag.trim())
      .filter(Boolean),
  ),
])
const canSubmit = computed(() =>
  batch.value === 'category'
    ? !!moveCategory.value
    : batchAction.value.endsWith('Tags')
      ? batchTags.value.length > 0
      : !!batchValue.value.trim(),
)
watch(batchAction, () => {
  batchValue.value = ''
  batchError.value = ''
})
watch(batchValue, () => {
  batchError.value = ''
})
const moveCategoryId = ref<number | null>(null)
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
  [searchKeyword, searchScope, selectedCategory, selectedDifficulty, filters, sort],
  (values, previous) => {
    clearTimeout(searchTimer)
    selectedIds.value = []
    pendingSearch.value =
      !!values[0].trim() && values.slice(1).every((v, i) => v === previous[i + 1])
    if (!pendingSearch.value) {
      void fetchQuestions(1)
      return
    }
    listRequest?.abort()
    searchTimer = setTimeout(() => {
      pendingSearch.value = false
      void fetchQuestions(1)
    }, 350)
  },
)

async function changePage(page: number, limit = pageSize.value) {
  if (blocked.value || page < 1 || page > totalPages.value) return
  await fetchQuestions(page, limit)
  const parent = pageRoot.value?.closest('.page-content')
  if (parent) parent.scrollTop = 0
}

watch(
  () => router.currentRoute.value.name,
  (name) => {
    if (name === 'admin-question-edit' || name === 'admin-question-create') {
      rememberList(
        currentPage.value,
        pageSize.value,
        pageRoot.value?.closest('.page-content')?.scrollTop ?? 0,
      )
    }
  },
  // 路由提交时立即读取，等待父级 RouterView 更新后页面引用就已经释放了。
  { flush: 'sync' },
)
onMounted(async () => {
  await Promise.all([fetchCategories(), fetchQuestions()])
  await nextTick()
  const parent = pageRoot.value?.closest('.page-content')
  if (parent && savedList?.scrollTop) parent.scrollTop = savedList.scrollTop
})

onUnmounted(() => {
  // 离开列表前记下还在等待防抖的搜索。
  if (pendingSearch.value) rememberList(1, pageSize.value)
  clearTimeout(searchTimer)
  listRequest?.abort()
  categoriesRequest?.abort()
})

function rememberList(page: number, limit: number, scrollTop = 0) {
  const preferences: QuestionListPreferences = {
    keyword: searchKeyword.value,
    searchScope: searchScope.value,
    categoryId: selectedCategory.value,
    difficulty: selectedDifficulty.value,
    page,
    pageSize: limit,
    filters: filters.value,
    sort: sort.value,
    scrollTop,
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
  listFailed.value = false
  const query = buildQuery({ page, limit, ...scope.value })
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
  } catch {
    if (!request.signal.aborted) {
      failedPage.value = page
      listFailed.value = true
    }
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
  filters.value = emptyFilters()
  searchKeyword.value = ''
  selectedDifficulty.value = ''
  selectedCategory.value = ''
}

function viewCategory(id: number) {
  categoryDialogOpen.value = false
  clearFilters()
  selectedCategory.value = id
}

function togglePage() {
  const ids = questions.value.map((q) => q.id)
  selectedIds.value = pageChecked.value
    ? selectedIds.value.filter((id) => !ids.includes(id))
    : [...new Set([...selectedIds.value, ...ids])]
}
async function selectAll() {
  if (blocked.value) return
  if (total.value === questions.value.length) {
    selectedIds.value = questions.value.map((q) => q.id)
    return
  }
  busy.value = true
  try {
    const { ids } = await api.get<{ ids: number[] }>(
      '/api/questions/sequence?' + buildQuery(scope.value),
      { auth: false },
    )
    selectedIds.value = ids
  } catch {
    showToast('error', '全选失败')
  } finally {
    busy.value = false
  }
}

function openBatch(mode: 'category' | 'edit') {
  moveCategoryId.value = null
  batchAction.value = 'difficulty'
  batchValue.value = ''
  batchError.value = ''
  batch.value = mode
}
function closeBatch() {
  if (!busy.value) batch.value = null
}
async function submitBatch() {
  if (!canSubmit.value || busy.value) return
  if (batch.value === 'category' && moveCategory.value) {
    await runBatch('batch-category', { categoryId: moveCategory.value.id })
    return
  }
  if (batchAction.value === 'addSource' && !parseQuestionSourceUrl(batchValue.value)) {
    batchError.value = '请输入有效的面试链接'
    return
  }
  await runBatch('batch-edit', {
    action: batchAction.value,
    value: batchAction.value.endsWith('Tags') ? batchTags.value : batchValue.value.trim(),
  })
}
async function confirmDelete(question: Question) {
  if (busy.value || !(await confirm('确定删除「' + question.title + '」？'))) return
  busy.value = true
  try {
    await api.delete('/api/questions/' + question.id)
    selectedIds.value = selectedIds.value.filter((id) => id !== question.id)
    showToast('success', '已删除')
    await Promise.all([fetchQuestions(), fetchCategories()])
  } catch (error) {
    showToast('error', error instanceof Error ? error.message : '删除失败')
  } finally {
    busy.value = false
  }
}

async function batchDelete() {
  if (blocked.value || !selectedIds.value.length) return
  if (await confirm('确定删除 ' + selectedIds.value.length + ' 道题目？'))
    await runBatch('batch-delete', {})
}

async function runBatch(
  path: Parameters<typeof submitBatches>[0],
  payload: Record<string, unknown>,
) {
  const ids = [...selectedIds.value]
  if (busy.value || !ids.length) return
  busy.value = true
  try {
    const count = await submitBatches(path, ids, payload, (done) => {
      selectedIds.value = selectedIds.value.filter((id) => !done.includes(id))
    })
    const skipped = ids.length - count
    const partial = skipped > 0
    let message = '已更新 ' + count + ' 道题目' + (partial ? '，其余未变更' : '')
    if (path === 'batch-category') {
      message =
        '已将 ' +
        count +
        ' 道题目移动到「' +
        moveCategory.value?.name +
        '」' +
        (partial ? '，其余题目已在目标分类或已不存在' : '')
    } else if (path === 'batch-delete') {
      message = '已删除 ' + count + ' 道题目' + (partial ? '，另有 ' + skipped + ' 道已不存在' : '')
    }
    showToast(partial ? 'warning' : 'success', message)
  } catch (error) {
    const completed = ids.length - selectedIds.value.length
    showToast(
      'error',
      (completed ? '已处理 ' + completed + ' 道，' : '') +
        (error instanceof Error ? error.message : '批量操作失败'),
    )
  } finally {
    batch.value = null
    await Promise.all([fetchQuestions(), fetchCategories()])
    busy.value = false
  }
}
</script>

<style scoped>
.question-management {
  --admin-icon-size: 32px;
  gap: 16px;
}
.heading,
.practice-info,
.row-actions > div,
.preview-meta,
.tags,
.batch-bar,
.batch-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}
.heading {
  gap: 12px;
}
.new-question,
.new-question:hover:not(:disabled) {
  background: var(--gradient-primary);
  color: var(--accent-contrast);
  border-color: transparent;
}
.new-question:hover:not(:disabled) {
  filter: brightness(1.06);
}
.admin-toolbar {
  gap: 8px;
  padding: 16px;
}
.admin-toolbar .admin-button {
  height: 38px;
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

.batch-bar,
.batch-actions,
.tags,
.preview-meta {
  flex-wrap: wrap;
}
.batch-bar {
  position: sticky;
  top: -24px;
  z-index: 3;
  background: var(--accent-bg);
  background: color-mix(in srgb, var(--accent) 9%, var(--bg-card));
  padding: 9px 16px;
  font-size: var(--font-size-control);
  color: var(--accent-text);
  font-weight: 600;
  border-top: 1px solid var(--border-light);
}
.batch-actions {
  margin-left: auto;
  gap: 6px;
}
.batch-form {
  display: grid;
  gap: 14px;
  min-width: 0;
}
.batch-form p {
  margin: 0;
  font-size: var(--font-size-control);
}
.tags span {
  white-space: normal;
  overflow-wrap: anywhere;
}
.question-list {
  width: 100%;
  border-collapse: collapse;
  table-layout: fixed;
  text-align: left;
  color: var(--text-secondary);
  font-size: var(--font-size-control);
}
th,
td {
  border-top: 1px solid var(--border-light);
  padding: 10px 8px;
}
th {
  background: var(--bg-subtle);
  font-size: var(--font-size-small);
  font-weight: 600;
}
.check-column,
.row-check {
  width: 46px;
  text-align: center;
}
input[type='checkbox'] {
  width: 16px;
  height: 16px;
  vertical-align: middle;
  cursor: pointer;
  accent-color: var(--accent);
  margin: 0;
}
.category-column {
  width: 14%;
}
.level-column {
  width: 8%;
}
.practice-column {
  width: 10%;
}
.links-column {
  width: 7%;
}
.actions-column {
  width: 96px;
  text-align: center;
}
.title-cell {
  padding-block: 0;
}
.row-body {
  display: block;
  padding: 12px 0;
  text-decoration: none;
  color: var(--text-primary);
}
.row-title {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  overflow-wrap: anywhere;
  line-height: 1.55;
  font-weight: 550;
  font-size: var(--font-size-body);
}
.row-tags {
  display: flex;
  align-items: center;
  gap: 12px;
  color: var(--text-muted);
  font-size: var(--font-size-small);
  margin-top: 4px;
}
.row-tags span {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.row-tags .choice,
.practice-info,
.row-body:hover,
.row-body:focus-visible {
  color: var(--accent-text);
}
.practice-info {
  gap: 5px;
  font-size: var(--font-size-small);
  white-space: nowrap;
}
.links .practice-info {
  color: var(--text-secondary);
}
.cat-tag {
  overflow-wrap: anywhere;
}
.empty {
  color: var(--text-muted);
}
.row-actions > div {
  justify-content: center;
  gap: 2px;
}
.question-row:hover,
.question-row:focus-within {
  background: var(--bg-hover);
}
.question-row.selected {
  background: var(--accent-bg);
}
.preview-meta {
  font-size: var(--font-size-small);
  color: var(--text-secondary);
  gap: 12px;
  margin-top: 6px;
}
.preview-title {
  font-size: var(--font-size-heading);
  line-height: 1.55;
  overflow-wrap: anywhere;
  margin: 16px 0;
}
@container admin-page (max-width:920px) {
  .search-group {
    flex-basis: 100%;
  }
  .admin-toolbar > .category-select {
    flex: 1;
  }
  .category-column {
    width: 16%;
  }
  .level-column {
    width: 72px;
  }
  .practice-column {
    width: 86px;
  }
  .links-column {
    width: 58px;
  }
  .actions-column {
    width: 82px;
  }
  .batch-actions {
    margin-left: 0;
  }
}
@container admin-page (max-width:720px) {
  .admin-toolbar {
    padding: 10px;
  }
  .admin-toolbar > :not(.search-group, .icon-button) {
    flex: 1 1 40%;
    min-width: 0;
  }
  .heading h1 {
    font-size: var(--font-size-heading);
  }
  .admin-actions {
    gap: 6px;
  }
  .admin-actions .admin-button {
    padding-inline: 8px;
    font-size: var(--font-size-small);
  }
  .question-list,
  .question-list tbody,
  .question-list thead {
    display: block;
  }
  .question-list thead tr {
    display: flex;
    align-items: center;
    border-top: 1px solid var(--border-light);
    background: var(--bg-subtle);
  }
  th:not(:nth-child(-n + 2), .actions-column) {
    display: none;
  }
  .actions-column {
    margin-left: auto;
  }
  .question-row {
    display: grid;
    grid-template-columns: 32px minmax(0, 1fr) auto auto auto auto;
    align-items: center;
    grid-template-rows: auto auto;
    gap: 6px 8px;
    padding: 12px 6px;
    border-top: 1px solid var(--border-light);
  }
  td,
  th {
    border: none;
    padding: 0;
  }
  th {
    padding-block: 10px;
  }
  .row-check {
    align-self: start;
    padding-top: 3px;
    width: auto;
  }
  .title-cell {
    grid-column: 2/-1;
    min-width: 0;
  }
  .row-body {
    padding: 0 6px 0 0;
  }
  .row-title {
    -webkit-line-clamp: 3;
  }
  .cat-tag {
    grid-column: 2;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    font-size: var(--font-size-small);
  }
  .empty {
    display: none;
  }
  .row-actions {
    grid-column: 6;
  }
  .practice-info {
    font-size: var(--font-size-caption);
    gap: 2px;
  }
  .batch-bar {
    padding: 10px;
  }
}
@media (max-width: 520px) {
  .question-management {
    gap: 10px;
  }
  .admin-page-header {
    gap: 10px;
  }
  .admin-button.small {
    padding-inline: 5px;
  }
}
</style>
