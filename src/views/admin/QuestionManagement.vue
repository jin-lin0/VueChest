<template>
  <div class="question-management">
    <div class="page-header">
      <div>
        <h1>📚 题目管理</h1>
        <p class="page-desc">共 {{ total }} 道题目</p>
      </div>
      <button class="btn-primary" @click="goCreate">
        <span class="btn-icon">+</span> 新建题目
      </button>
    </div>

    <div class="search-bar">
      <div class="search-input-wrapper">
        <span class="search-icon">🔍</span>
        <input v-model="searchKeyword" placeholder="搜索题目..." class="search-input" />
        <button v-if="searchKeyword" class="search-clear" @click="searchKeyword = ''">
          &times;
        </button>
      </div>
      <CustomSelect
        v-model="selectedCategory"
        :options="categoryFilterOptions"
        placeholder="全部类别"
      />
      <CustomSelect
        v-model="selectedDifficulty"
        :options="difficultyFilterOptions"
        placeholder="全部难度"
      />
    </div>

    <!-- 批量操作 -->
    <div v-if="selectedIds.length > 0" class="batch-bar" :inert="isLoading">
      <span class="batch-info">已选 {{ selectedIds.length }} 项</span>
      <button class="btn-danger btn-sm" @click="batchDelete">🗑️ 批量删除</button>
      <button class="btn-secondary btn-sm" @click="selectedIds = []">取消选择</button>
    </div>

    <!-- 加载态 -->
    <div v-if="isLoading && !hasLoadedPage" class="loading-state" role="status">
      <div class="loading-spinner"></div>
      <span>加载中...</span>
    </div>

    <!-- 空状态 -->
    <EmptyState v-else-if="questions.length === 0" icon="📭" title="暂无题目">
      <button class="btn-primary" @click="goCreate">创建第一道题目</button>
    </EmptyState>

    <!-- 题目列表（紧凑） -->
    <div v-else class="question-list" :aria-busy="isLoading" :inert="isLoading">
      <div
        v-for="question in questions"
        :key="question.id"
        class="question-row"
        @click="toggleExpand(question.id)"
      >
        <div class="row-check" @click.stop>
          <input
            type="checkbox"
            :checked="selectedIds.includes(question.id)"
            @change="toggleSelect(question.id)"
          />
        </div>
        <div class="row-body">
          <div class="row-title-row">
            <span class="row-title">{{ question.title }}</span>
            <div class="row-meta">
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
            </div>
          </div>
          <div v-if="expandedIds.includes(question.id)" class="row-detail" @click.stop>
            <div v-if="question.analysis" class="detail-section">
              <strong>解析：</strong>
              <p>{{ question.analysis }}</p>
            </div>
            <div class="detail-section detail-answer">
              <strong>📝 答案：</strong>
              <div class="answer-body" v-html="renderMarkdown(question.answer)"></div>
            </div>
          </div>
        </div>
        <div class="row-actions" @click.stop>
          <button class="btn-text" @click="goEdit(question)">✏️</button>
          <button class="btn-text-danger" @click="confirmDelete(question)">🗑️</button>
        </div>
      </div>
    </div>

    <!-- 分页 -->
    <div v-if="totalPages > 1" class="pagination">
      <button
        class="page-btn"
        :disabled="isLoading || currentPage <= 1"
        @click="changePage(currentPage - 1)"
      >
        ← 上一页
      </button>
      <div class="page-numbers">
        <button
          v-for="p in visiblePages"
          :key="p"
          class="page-num"
          :class="{ active: p === currentPage }"
          :aria-current="p === currentPage ? 'page' : undefined"
          :disabled="isLoading"
          @click="changePage(p)"
        >
          {{ p }}
        </button>
      </div>
      <button
        class="page-btn"
        :disabled="isLoading || currentPage >= totalPages"
        @click="changePage(currentPage + 1)"
      >
        下一页 →
      </button>
      <span class="page-info">{{ totalPages }} 页 / {{ total }} 题</span>
    </div>

    <Toast ref="toastRef" />
  </div>
</template>

<script setup lang="ts">
import { ref, watch, onMounted, onUnmounted, computed } from 'vue'
import { useRouter } from 'vue-router'
import { renderMarkdown } from '@/lib/markdown'
import Toast from '@/components/common/Toast.vue'
import type { SelectOption } from '@/components/common/CustomSelect.vue'
import CustomSelect from '@/components/common/CustomSelect.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import type { Question, Category } from '@/types/interview'
import { api } from '@/lib/request'
import { useConfirm } from '@/composables/useConfirm'
import { buildQuery } from '@/apps/interview/utils'

const { confirm } = useConfirm()

const router = useRouter()
const toastRef = ref<InstanceType<typeof Toast> | null>(null)
function showToast(type: 'success' | 'error' | 'warning' | 'info', message: string) {
  toastRef.value?.addToast(type, message)
}

const searchKeyword = ref('')
const selectedCategory = ref<number | ''>('')
const selectedDifficulty = ref<string>('')

const questions = ref<Question[]>([])
const categories = ref<Category[]>([])
const currentPage = ref(1)
const total = ref(0)
const totalPages = ref(1)
const isLoading = ref(true)
const hasLoadedPage = ref(false)

const expandedIds = ref<number[]>([])
const selectedIds = ref<number[]>([])

const categoryFilterOptions = computed<SelectOption[]>(() => [
  { value: '', label: '全部类别' },
  ...categories.value.map((c) => ({ value: c.id, label: c.name })),
])

const difficultyFilterOptions: SelectOption[] = [
  { value: '', label: '全部难度' },
  { value: 'easy', label: '简单' },
  { value: 'medium', label: '中等' },
  { value: 'hard', label: '困难' },
]

const visiblePages = computed(() => {
  const pages: number[] = []
  const start = Math.max(1, currentPage.value - 2)
  const end = Math.min(totalPages.value, currentPage.value + 2)
  for (let i = start; i <= end; i++) pages.push(i)
  return pages
})

let searchTimer: ReturnType<typeof setTimeout> | undefined
let listRequest: AbortController | undefined

watch([searchKeyword, selectedCategory, selectedDifficulty], () => {
  clearTimeout(searchTimer)
  searchTimer = setTimeout(() => {
    searchTimer = undefined
    void fetchQuestions(1)
  }, 400)
})

function changePage(page: number) {
  if (isLoading.value || page === currentPage.value || page < 1 || page > totalPages.value) return
  if (searchTimer !== undefined) {
    clearTimeout(searchTimer)
    searchTimer = undefined
    void fetchQuestions(1)
    return
  }
  void fetchQuestions(page)
}

onMounted(async () => {
  await Promise.all([fetchCategories(), fetchQuestions()])
})

onUnmounted(() => {
  clearTimeout(searchTimer)
  listRequest?.abort()
})

async function fetchCategories() {
  try {
    categories.value = await api.get<Category[]>('/api/questions/categories')
  } catch {
    showToast('error', '获取分类失败')
  }
}

async function fetchQuestions(page = currentPage.value) {
  listRequest?.abort()
  const request = new AbortController()
  listRequest = request
  isLoading.value = true
  const query = buildQuery({
    page,
    limit: 10,
    categoryId: selectedCategory.value,
    difficulty: selectedDifficulty.value,
    keyword: searchKeyword.value.trim(),
  })
  try {
    const data = await api.get<{ questions: Question[]; total: number; totalPages: number }>(
      `/api/questions?${query}`,
      { auth: false, signal: request.signal },
    )
    if (request.signal.aborted) return
    const lastPage = Math.max(1, data.totalPages)
    if (page > lastPage) return fetchQuestions(lastPage)
    questions.value = data.questions
    total.value = data.total
    totalPages.value = lastPage
    currentPage.value = page
    hasLoadedPage.value = true
    selectedIds.value = []
  } catch {
    if (!request.signal.aborted) showToast('error', '获取题目失败')
  } finally {
    if (!request.signal.aborted) isLoading.value = false
  }
}

function toggleExpand(id: number) {
  const idx = expandedIds.value.indexOf(id)
  if (idx > -1) expandedIds.value.splice(idx, 1)
  else expandedIds.value.push(id)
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

function goEdit(question: Question) {
  router.push(`/admin/questions/${question.id}/edit`)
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
    await fetchQuestions()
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
    await fetchQuestions()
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
  align-items: flex-end;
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

.btn-icon {
  font-size: var(--font-size-title-lg);
  font-weight: 300;
}

.search-bar {
  display: flex;
  gap: 10px;
  margin-bottom: 16px;
  flex-wrap: wrap;
}

.search-input-wrapper {
  flex: 1;
  min-width: 200px;
  position: relative;
  display: flex;
  align-items: center;
}

.search-icon {
  position: absolute;
  left: 12px;
  font-size: var(--font-size-body);
  opacity: 0.4;
}

.search-input {
  width: 100%;
  padding: 9px 34px 9px 34px;
  border: 1px solid var(--border-color);
  border-radius: 8px;
  font-size: var(--font-size-control);
  outline: none;
  transition: all 0.2s;
  background: var(--bg-input);
  color: var(--text-primary);
}

.search-input:focus {
  border-color: var(--accent);
  box-shadow: 0 0 0 3px rgba(102, 126, 234, 0.1);
}

.search-clear {
  position: absolute;
  right: 8px;
  background: none;
  border: none;
  font-size: var(--font-size-title-lg);
  cursor: pointer;
  color: var(--text-muted);
  line-height: 1;
}

.batch-bar {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 16px;
  background: var(--accent-bg);
  border: 1px solid var(--border-light);
  border-radius: 8px;
  margin-bottom: 12px;
}

.batch-info {
  font-size: var(--font-size-control);
  font-weight: 500;
  color: var(--accent-text);
  flex: 1;
}

.btn-primary {
  background: linear-gradient(135deg, #667eea, #764ba2);
  color: white;
  border: none;
  padding: 10px 22px;
  border-radius: 8px;
  font-size: var(--font-size-control);
  font-weight: 500;
  cursor: pointer;
  transition: all 0.2s;
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.btn-primary:hover:not(:disabled) {
  transform: translateY(-1px);
  box-shadow: 0 4px 14px rgba(102, 126, 234, 0.4);
}

.btn-primary:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.btn-danger {
  background: var(--danger-bg);
  color: var(--danger-text);
  border: 1px solid var(--danger-bg);
  padding: 8px 16px;
  border-radius: 6px;
  font-size: var(--font-size-control);
  cursor: pointer;
  transition: all 0.2s;
}

.btn-danger:hover {
  background: var(--danger-bg);
  filter: brightness(0.9);
}

.btn-sm {
  padding: 6px 12px;
  font-size: var(--font-size-small);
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
  padding: 10px 14px;
  background: var(--bg-card);
  border-radius: 8px;
  box-shadow: var(--shadow-sm);
  border: 1px solid transparent;
  transition: all 0.15s;
  cursor: pointer;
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
}

.row-title-row {
  display: flex;
  align-items: center;
  gap: 10px;
}

.row-title {
  font-size: var(--font-size-body);
  font-weight: 500;
  color: var(--text-primary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.row-meta {
  display: flex;
  gap: 4px;
  align-items: center;
  flex-shrink: 0;
}

.diff-badge {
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
  padding: 1px 7px;
  border-radius: 10px;
  background: var(--accent-bg);
  color: var(--accent-text);
  font-size: var(--font-size-meta);
}

.row-tags {
  display: flex;
  gap: 3px;
}
.row-tag {
  padding: 1px 6px;
  border-radius: 8px;
  background: var(--tag-bg);
  color: var(--text-secondary);
  font-size: var(--font-size-caption);
}
.row-tag-more {
  font-size: var(--font-size-caption);
  color: var(--text-muted);
}

.row-actions {
  display: flex;
  gap: 2px;
  flex-shrink: 0;
}

.btn-text {
  background: none;
  border: none;
  font-size: var(--font-size-body-lg);
  cursor: pointer;
  padding: 4px 6px;
  border-radius: 4px;
  opacity: 0.5;
  transition: all 0.15s;
}

.btn-text:hover {
  opacity: 1;
  background: var(--bg-hover);
}

.btn-text-danger {
  background: none;
  border: none;
  font-size: var(--font-size-body-lg);
  cursor: pointer;
  padding: 4px 6px;
  border-radius: 4px;
  opacity: 0.5;
  transition: all 0.15s;
}

.btn-text-danger:hover {
  opacity: 1;
  background: var(--danger-bg);
}

.row-detail {
  margin-top: 10px;
  padding-top: 10px;
  border-top: 1px solid var(--border-light);
  font-size: var(--font-size-control);
  color: var(--text-secondary);
}

.detail-section {
  margin-bottom: 10px;
}
.detail-section strong {
  font-size: var(--font-size-small);
  color: var(--text-muted);
}
.detail-section p {
  margin: 4px 0 0;
  line-height: 1.6;
}

.detail-answer {
  background: var(--bg-hover);
  padding: 12px;
  border-radius: 8px;
  border: 1px solid var(--border-light);
}

.answer-body {
  line-height: 1.7;
  font-size: var(--font-size-control);
}
.answer-body :deep(pre) {
  background: #1f2937;
  padding: 10px;
  border-radius: 6px;
  overflow-x: auto;
  margin: 6px 0;
}
.answer-body :deep(code) {
  font-family: Monaco, Consolas, monospace;
  font-size: var(--font-size-small);
}
.answer-body :deep(p) {
  margin: 6px 0;
}

.pagination {
  display: flex;
  justify-content: center;
  gap: 8px;
  align-items: center;
  margin-top: 20px;
  flex-wrap: wrap;
}

.page-btn {
  padding: 6px 14px;
  border: 1px solid var(--border-color);
  background: var(--bg-card);
  border-radius: 6px;
  cursor: pointer;
  transition: all 0.15s;
  font-size: var(--font-size-control);
  color: var(--text-primary);
}

.page-btn:hover:not(:disabled) {
  border-color: var(--accent);
  color: var(--accent-text);
}
.page-btn:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}

.page-numbers {
  display: flex;
  gap: 3px;
}

.page-num {
  width: 32px;
  height: 32px;
  border: 1px solid var(--border-color);
  background: var(--bg-card);
  border-radius: 6px;
  cursor: pointer;
  font-size: var(--font-size-control);
  transition: all 0.15s;
  color: var(--text-primary);
}

.page-num:hover:not(:disabled) {
  border-color: var(--accent);
  color: var(--accent-text);
}

.page-num:disabled {
  cursor: default;
}

.page-num.active {
  background: linear-gradient(135deg, #667eea, #764ba2);
  color: white;
  border-color: transparent;
}
</style>
