<template>
  <section
    class="question-picker"
    :aria-label="selectedIds ? '选择追问题目' : '选择要编辑的题目'"
    :aria-busy="loading"
  >
    <form class="question-search" role="search" @submit.prevent="applySearch">
      <input
        v-model="searchInput"
        type="search"
        :autofocus="!!selectedIds"
        aria-label="搜索题目"
        :placeholder="searchScope === 'title' ? '搜索题目标题' : '搜索题目'"
      />
      <CustomSelect
        v-model="searchScope"
        :options="QUESTION_SEARCH_SCOPE_OPTIONS"
        aria-label="搜索范围"
        size="sm"
        width="94px"
        :disabled="disabled"
        @change="applySearch"
      />
    </form>

    <p v-if="loading && !hasResults" class="picker-message" role="status">正在加载题目…</p>
    <div v-if="loadError" class="picker-message" role="alert">
      <p>{{ loadError }}</p>
      <button class="picker-control" type="button" @click="retryCount++">重试</button>
    </div>
    <p v-if="hasResults && !questions.length && !loadError" class="picker-message">
      没有符合条件的题目
    </p>
    <ul v-else-if="questions.length" ref="itemsRef" class="picker-items" :inert="loading">
      <li
        v-for="question in questions"
        :key="question.id"
        :class="{ candidate: selectedIds, linked: selectedIds?.includes(question.id) }"
      >
        <button
          class="question-title"
          type="button"
          :aria-current="String(question.id) === currentQuestionId ? 'true' : undefined"
          :aria-pressed="selectedIds ? previewId === question.id : undefined"
          :disabled="disabled"
          @click="
            selectedIds
              ? emit('preview', question, $event.currentTarget as HTMLElement)
              : emit('select', question.id)
          "
        >
          {{ question.title }}
        </button>
        <template v-if="selectedIds">
          <span
            v-if="selectedIds.includes(question.id)"
            class="linked-mark"
            role="img"
            aria-label="已关联"
          >
            <Check :size="17" aria-hidden="true" />
          </span>
          <AdminIconButton
            v-else
            variant="quiet"
            :label="'添加追问 ' + question.title"
            :disabled="disabled || selectedIds.length >= 30"
            @click="emit('pick', { id: question.id, title: question.title })"
          >
            <Plus :size="17" aria-hidden="true" />
          </AdminIconButton>
        </template>
      </li>
    </ul>

    <CustomPagination
      compact
      aria-label="侧栏题目列表分页"
      :current-page="displayedPage"
      :page-count="totalPages"
      :disabled="disabled || loading"
      @update:current-page="changePage"
    />
  </section>
</template>

<script setup lang="ts">
import { nextTick, ref, watch } from 'vue'
import { Check, Plus } from '@lucide/vue'
import { QUESTION_PAGE_SIZE } from '@/apps/interview/config'
import { buildQuery, QUESTION_SEARCH_SCOPE_OPTIONS } from '@/apps/interview/utils'
import CustomPagination from '@/components/common/CustomPagination.vue'
import CustomSelect from '@/components/common/CustomSelect.vue'
import { api } from '@/lib/request'
import type { Question, QuestionLink } from '@/types/interview'
import AdminIconButton from './AdminIconButton.vue'

const props = defineProps<{
  currentQuestionId?: string
  outline?: QuestionLink[]
  active?: boolean
  selectedIds?: number[]
  previewId?: number
  excludeId?: string
  disabled: boolean
  refreshKey: number
}>()

const emit = defineEmits<{
  select: [id: number]
  pick: [item: QuestionLink]
  preview: [question: QuestionLink, trigger: HTMLElement]
}>()

const searchInput = ref('')
const keyword = ref('')
const searchScope = ref('')
const page = ref(1)
const totalPages = ref(1)
const questions = ref<QuestionLink[]>([])
const itemsRef = ref<HTMLUListElement | null>(null)
const hasResults = ref(false)
const displayedPage = ref(1)
const loading = ref(false)
const loadError = ref('')
const retryCount = ref(0)

function applySearch() {
  keyword.value = searchInput.value.trim()
  page.value = props.outline && !keyword.value ? currentPage(props.outline) : 1
}

function changePage(target: number) {
  if (page.value === target) retryCount.value++
  else page.value = target
}

watch(searchInput, (_input, _previous, onCleanup) => {
  const timer = setTimeout(applySearch, 300)
  onCleanup(() => clearTimeout(timer))
})

function currentPage(items: QuestionLink[]) {
  const index = items.findIndex((q) => String(q.id) === props.currentQuestionId)
  return Math.floor(Math.max(0, index) / QUESTION_PAGE_SIZE) + 1
}
watch(
  [() => props.currentQuestionId, () => props.outline, () => props.active],
  () => {
    if (!props.outline || !props.active) return
    if (!keyword.value) page.value = currentPage(props.outline)
  },
  { immediate: true },
)

watch(
  [page, keyword, searchScope, retryCount, () => props.refreshKey, () => props.outline],
  async ([currentPage, search, scope], _previous, onCleanup) => {
    const controller = new AbortController()
    onCleanup(() => controller.abort())
    loading.value = true
    loadError.value = ''
    try {
      // 编辑侧栏在本轮题序内检索，追问选择器仍可搜索整个题库。
      if (props.outline) {
        let items = props.outline
        if (search) {
          const query = buildQuery({ keyword: search, searchScope: scope })
          const { ids } = await api.get<{ ids: number[] }>('/api/questions/sequence?' + query, {
            auth: false,
            signal: controller.signal,
          })
          if (controller.signal.aborted) return
          const matches = new Set(ids)
          items = items.filter((item) => matches.has(item.id))
        }
        totalPages.value = Math.max(1, Math.ceil(items.length / QUESTION_PAGE_SIZE))
        if (currentPage > totalPages.value) {
          page.value = totalPages.value
          return
        }
        questions.value = items.slice(
          (currentPage - 1) * QUESTION_PAGE_SIZE,
          currentPage * QUESTION_PAGE_SIZE,
        )
        displayedPage.value = currentPage
        hasResults.value = true
        return
      }
      const query = buildQuery({
        page: currentPage,
        limit: QUESTION_PAGE_SIZE,
        keyword: search,
        searchScope: search ? scope : '',
      })
      const result = await api.get<{ questions: Question[]; totalPages: number }>(
        `/api/questions?${query}`,
        { auth: false, signal: controller.signal },
      )
      if (controller.signal.aborted) return
      const lastPage = Math.max(1, result.totalPages)
      if (currentPage > lastPage) {
        page.value = lastPage
        return
      }
      totalPages.value = lastPage
      questions.value = result.questions.filter((item) => String(item.id) !== props.excludeId)
      displayedPage.value = currentPage
      hasResults.value = true
      if (itemsRef.value) itemsRef.value.scrollTop = 0
    } catch (error) {
      if (!controller.signal.aborted) {
        loadError.value = error instanceof Error ? error.message : '题目列表加载失败'
      }
    } finally {
      if (!controller.signal.aborted) loading.value = false
    }
  },
  { immediate: true },
)

watch(
  [questions, () => props.currentQuestionId, () => props.active],
  async () => {
    if (!props.outline || !props.active) return
    await nextTick()
    const list = itemsRef.value
    if (!list) return
    const current = list.querySelector<HTMLElement>('[aria-current="true"]')
    list.scrollTop = current
      ? Math.max(
          0,
          current.getBoundingClientRect().top -
            list.getBoundingClientRect().top +
            list.scrollTop -
            (list.clientHeight - current.offsetHeight) / 2,
        )
      : 0
  },
  { immediate: true },
)
</script>

<style scoped>
.question-picker {
  display: flex;
  flex-direction: column;
  min-height: 0;
  gap: 10px;
  color: var(--text-secondary);
  font-size: var(--font-size-control);
}

.question-search {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 6px;
}

.question-search input {
  width: 100%;
  min-width: 0;
  padding: 8px 10px;
  border: 1px solid var(--border-color);
  border-radius: 7px;
  background: var(--bg-input);
  color: var(--text-primary);
  font: inherit;
}

.picker-items {
  display: flex;
  flex-direction: column;
  min-height: 0;
  gap: 4px;
  overflow-y: auto;
  margin: 0;
  padding: 2px;
  list-style: none;
}

.question-title {
  width: 100%;
  padding: 8px 10px;
  border: 1px solid transparent;
  border-radius: 7px;
  background: transparent;
  color: var(--text-primary);
  cursor: pointer;
  font: inherit;
  line-height: 1.45;
  overflow-wrap: anywhere;
  text-align: left;
}

.candidate {
  --admin-icon-size: 34px;
  display: flex;
  align-items: center;
  border: 1px solid transparent;
  border-radius: 8px;
}
.candidate .question-title {
  flex: 1;
  min-width: 0;
  border: 0;
}
.candidate:hover {
  background: var(--bg-hover);
}
.candidate.linked,
.candidate.linked .question-title {
  color: var(--accent-text);
}
.linked-mark {
  display: grid;
  width: var(--admin-icon-size);
  flex-shrink: 0;
  place-items: center;
}
.candidate:has(.question-title[aria-pressed='true']),
.question-title[aria-current='true'] {
  border-color: var(--accent-light);
  background: var(--accent-bg);
  color: var(--accent-text);
  font-weight: 650;
}

.picker-message {
  padding: 8px 2px;
  overflow-wrap: anywhere;
}

.picker-message .picker-control {
  margin-top: 6px;
  padding-inline: 8px;
}

.picker-control {
  display: inline-grid;
  min-width: 32px;
  min-height: 32px;
  place-items: center;
  border: 1px solid var(--border-light);
  border-radius: 6px;
  background: var(--bg-card);
  color: var(--text-primary);
  cursor: pointer;
  font: inherit;
}

@media (hover: hover) {
  .question-title:not([aria-current='true'], [aria-pressed='true']):hover:not(:disabled) {
    background: var(--bg-hover);
    color: var(--accent-text);
  }

  .picker-control:hover:not(:disabled) {
    border-color: var(--accent-light);
    background: var(--accent-bg);
    color: var(--accent-text);
  }

  .question-title[aria-current='true']:hover:not(:disabled) {
    border-color: var(--accent);
  }
}

.question-title:focus-visible,
.picker-control:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: -2px;
}

button:disabled {
  cursor: not-allowed;
  opacity: 0.6;
}
</style>
