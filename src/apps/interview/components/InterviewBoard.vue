<script setup lang="ts">
import { computed, onMounted, ref, toRefs, watch } from 'vue'
import { ArrowDown, ArrowUp, ExternalLink, PencilLine, Play, Search } from '@lucide/vue'
import CustomSelect from '@/components/common/CustomSelect.vue'
import CustomPagination from '@/components/common/CustomPagination.vue'
import Modal from '@/components/common/Modal.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import { useAuthStore } from '@/stores/auth'
import { useToast } from '@/composables/useToast'
import { api } from '@/lib/request'
import type { InterviewSource } from '@/types/interview'
import type { BoardFilters } from '../settings'
import { rankQuestions, withinDays } from '../interviews'
import { parseQuestionSourceUrl } from '../question-metadata'

defineProps<{ busy: boolean; readOnly: boolean; showSources: boolean }>()
const filters = defineModel<BoardFilters>('filters', { required: true })
const { keyword, company, position, round, days, ranked } = toRefs(filters.value)
const emit = defineEmits<{ practice: [ids: number[], index: number, label: string] }>()
const auth = useAuthStore()
const { addToast } = useToast()
const sources = defineModel<InterviewSource[]>('sources', { required: true })
const loading = ref(false)
const loadError = ref('')
const page = ref(1)
const size = 10
const timeOptions = [
  { value: 0, label: '全部时间' },
  { value: 30, label: '近 30 天' },
  { value: 90, label: '近 90 天' },
]
function options(key: 'company' | 'round' | 'position', label: string) {
  const values = new Set(sources.value.map((s) => s[key]).filter(Boolean))
  return [{ value: '', label }, ...[...values].sort().map((value) => ({ value, label: value }))]
}
const filtered = computed(() => {
  const text = keyword.value.trim().toLowerCase()
  return sources.value
    .filter(
      (s) =>
        (!company.value || s.company === company.value) &&
        (!position.value || s.position === position.value) &&
        (!round.value || s.round === round.value) &&
        withinDays(s.date, days.value) &&
        (!text ||
          [s.company, s.position, s.round, s.url, ...s.questions.map((q) => q.title)].some((v) =>
            v.toLowerCase().includes(text),
          )),
    )
    .sort(
      (a, b) =>
        (b.date ?? '').localeCompare(a.date ?? '') || b.questions.length - a.questions.length,
    )
})
const ranking = computed(() => rankQuestions(filtered.value))
const count = computed(() => (ranked.value ? ranking.value.length : filtered.value.length))
const offset = computed(() => (page.value - 1) * size)
watch([filtered, ranked], () => (page.value = 1))
function clear() {
  keyword.value = company.value = position.value = round.value = ''
  days.value = 0
}
function heading(s: InterviewSource) {
  return (
    [s.company, s.position, s.round].filter(Boolean).join(' · ') || s.questions[0]?.title || '面经'
  )
}
function start(s: InterviewSource, index = 0) {
  emit(
    'practice',
    s.questions.map((q) => q.id),
    index,
    heading(s),
  )
}
async function load() {
  loading.value = true
  loadError.value = ''
  try {
    const rows = await api.get<InterviewSource[]>('/api/questions/interviews', { auth: false })
    sources.value = rows.filter((s) => parseQuestionSourceUrl(s.url) && s.questions.length)
    for (const key of ['company', 'position', 'round'] as const) {
      if (!sources.value.some((s) => s[key] === filters.value[key])) filters.value[key] = ''
    }
  } catch (e) {
    loadError.value = e instanceof Error ? e.message : '面经加载失败'
  } finally {
    loading.value = false
  }
}
onMounted(load)
const draft = ref<InterviewSource | null>(null)
const saving = ref(false)
const saveError = ref('')
function edit(s: InterviewSource) {
  draft.value = { ...s, questions: [...s.questions] }
  saveError.value = ''
}
function move(i: number, step: number) {
  const questions = draft.value!.questions
  questions.splice(i + step, 0, ...questions.splice(i, 1))
}
async function save() {
  if (!draft.value || saving.value) return
  const { url, company, position, round, date, questions } = draft.value
  const info = {
    url,
    company: company.trim(),
    position: position.trim(),
    round: round.trim(),
    date: date || null,
  }
  saving.value = true
  saveError.value = ''
  try {
    await api.put('/api/questions/interviews', {
      ...info,
      questionOrder: questions.map((q) => q.id),
    })
    sources.value = sources.value.map((s) => (s.url === url ? { ...info, questions } : s))
    draft.value = null
    addToast('success', '面经已保存')
  } catch (e) {
    saveError.value = e instanceof Error ? e.message : '保存失败'
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <section class="board" aria-label="真实面经">
    <div class="filters">
      <label class="search"
        ><Search :size="16" /><input
          v-model="keyword"
          type="search"
          aria-label="搜索面经"
          placeholder="搜索题目、公司或原帖"
      /></label>
      <CustomSelect
        v-model="company"
        :options="options('company', '全部公司')"
        aria-label="公司"
        searchable
        block
      />
      <CustomSelect
        v-model="position"
        :options="options('position', '全部岗位')"
        aria-label="岗位"
        block
      />
      <CustomSelect
        v-model="round"
        :options="options('round', '全部轮次')"
        aria-label="轮次"
        block
      />
      <CustomSelect v-model="days" :options="timeOptions" aria-label="时间范围" block />
    </div>
    <div class="sheet">
      <div class="bar">
        <div class="tabs">
          <button type="button" :aria-pressed="!ranked" @click="ranked = false">
            面经场次 · {{ filtered.length }}
          </button>
          <button type="button" :aria-pressed="ranked" @click="ranked = true">
            高频题 · {{ ranking.length }}
          </button>
        </div>
      </div>
      <p v-if="loading" class="state" role="status">正在加载面经…</p>
      <div v-else-if="loadError" class="state" role="alert">
        {{ loadError }} <button type="button" @click="load">重试</button>
      </div>
      <EmptyState v-else-if="!count" :title="sources.length ? '没有匹配的面经' : '暂无面经'">
        <button v-if="sources.length" type="button" @click="clear">清除筛选</button>
      </EmptyState>
      <div v-else-if="ranked" :inert="busy">
        <button
          v-for="(item, i) in ranking.slice(offset, offset + size)"
          :key="item.id"
          type="button"
          class="rank"
          :data-question-id="item.id"
          @click="
            emit(
              'practice',
              ranking.map((q) => q.id),
              offset + i,
              '面经高频题',
            )
          "
        >
          <span class="number">{{ offset + i + 1 }}</span>
          <span
            ><strong>{{ item.title }}</strong
            ><small
              >{{ [...item.companies].join('、') || '公司待补充'
              }}{{ item.latest ? ' · 最近 ' + item.latest : '' }}</small
            ></span
          >
          <b>{{ item.count }} 场</b>
        </button>
      </div>
      <div v-else :inert="busy">
        <article v-for="s in filtered.slice(offset, offset + size)" :key="s.url">
          <div class="row">
            <div class="summary">
              <h3>{{ heading(s) }}</h3>
              <div class="meta">
                <span>{{ s.questions.length }} 道题</span>
                <span>{{ s.date || '日期待补充' }}</span>
                <a
                  v-if="!readOnly && showSources"
                  :href="s.url"
                  target="_blank"
                  rel="noopener noreferrer"
                  :title="s.url"
                  >原帖 <ExternalLink :size="13"
                /></a>
              </div>
            </div>
            <button v-if="!readOnly && auth.isAdmin" type="button" class="edit" @click="edit(s)">
              <PencilLine :size="14" />编辑面经
            </button>
            <button type="button" class="start" @click="start(s)">
              <Play :size="14" />整场练习
            </button>
          </div>
          <details>
            <summary>查看全部题目</summary>
            <button
              v-for="(q, i) in s.questions"
              :key="q.id"
              class="entry"
              :data-question-id="q.id"
              type="button"
              @click="start(s, i)"
            >
              {{ i + 1 }}. {{ q.title }}
            </button>
          </details>
        </article>
      </div>
    </div>
    <CustomPagination
      v-if="count > size"
      :current-page="page"
      :page-count="Math.ceil(count / size)"
      :disabled="busy"
      @update:current-page="page = $event"
    />
    <Modal
      :open="!!draft"
      title="编辑面经"
      :width="600"
      :close-on-overlay="false"
      @close="!saving && (draft = null)"
    >
      <div v-if="draft" class="fields" :inert="saving">
        <a :href="draft.url" target="_blank" rel="noopener noreferrer">{{ draft.url }}</a>
        <label>公司<input v-model="draft.company" placeholder="公司名称" maxlength="100" /></label>
        <label
          >岗位<input v-model="draft.position" placeholder="如 前端工程师" maxlength="100"
        /></label>
        <label>轮次<input v-model="draft.round" placeholder="如 技术一面" maxlength="40" /></label>
        <label>面试日期<input v-model="draft.date" type="date" /></label>
        <b>练习顺序</b>
        <div v-for="(q, i) in draft.questions" :key="q.id" class="order">
          <span>{{ i + 1 }}. {{ q.title }}</span>
          <button type="button" aria-label="上移" :disabled="!i" @click="move(i, -1)">
            <ArrowUp :size="16" />
          </button>
          <button
            type="button"
            aria-label="下移"
            :disabled="i === draft.questions.length - 1"
            @click="move(i, 1)"
          >
            <ArrowDown :size="16" />
          </button>
        </div>
        <p v-if="saveError" role="alert">{{ saveError }}</p>
      </div>
      <template #footer
        ><button class="start" type="button" :disabled="saving" @click="save">
          {{ saving ? '保存中…' : '保存面经' }}
        </button></template
      >
    </Modal>
  </section>
</template>

<style scoped>
.board,
.fields {
  display: grid;
  gap: 16px;
  color: var(--text-primary);
  font-size: var(--font-size-control);
  grid-template-columns: minmax(0, 1fr);
}
.filters {
  display: grid;
  grid-template-columns: minmax(190px, 2fr) repeat(4, minmax(0, 1fr));
  gap: 8px;
}
.search,
.bar,
.tabs,
.row,
.meta,
.order,
button,
a {
  display: flex;
  align-items: center;
  gap: 6px;
}
.search,
.fields input {
  color: var(--text-secondary);
  padding: 0 12px;
  border: 1px solid var(--border-color);
  background: var(--bg-card);
  border-radius: 9px;
  min-height: 42px;
}
.search input {
  border: none;
  outline: none;
  min-width: 0;
  width: 100%;
  background: none;
}
.search:focus-within {
  outline: 2px solid var(--accent);
}
input {
  font: inherit;
  color: var(--text-primary);
}
.sheet {
  background: var(--bg-card);
  border: 1px solid var(--border-light);
  border-radius: 14px;
  box-shadow: var(--shadow-xs);
  overflow: hidden;
}
.bar,
.row {
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 10px;
}
.bar {
  padding: 12px 18px;
}
button,
summary {
  background: none;
  border: 0;
  font: inherit;
  color: var(--text-secondary);
  font-weight: 600;
  cursor: pointer;
  padding: 8px;
  border-radius: 7px;
}
button:hover,
summary:hover,
.tabs button[aria-pressed='true'] {
  background: var(--accent-bg);
  color: var(--accent-text);
}
button:disabled {
  cursor: not-allowed;
  opacity: 0.45;
}
small,
.meta,
.state,
summary {
  color: var(--text-secondary);
  font-size: var(--font-size-small);
}
.state {
  padding: 16px;
  text-align: center;
}
article,
.rank {
  padding: 18px 22px;
  border-top: 1px solid var(--border-light);
  overflow-wrap: anywhere;
}
.summary,
.order span {
  min-width: 0;
  flex: 1;
}
h3 {
  margin: 0 0 7px;
  line-height: 1.5;
  font-size: var(--font-size-body);
}
.meta {
  gap: 12px;
  flex-wrap: wrap;
}
a {
  display: inline-flex;
  color: var(--accent-text);
  text-decoration: none;
  overflow-wrap: anywhere;
}
.start {
  background: var(--accent-bg);
  color: var(--accent-text);
  padding: 9px 13px;
  font-weight: 650;
}
.start:hover {
  background: var(--accent);
  color: white;
}
details {
  margin-top: 6px;
}
summary {
  display: list-item;
  width: fit-content;
  padding: 5px 0;
}
.entry,
.rank strong {
  font-size: calc(var(--font-size-body) * var(--quiz-scale, 1));
}
.entry,
.rank {
  width: 100%;
  text-align: left;
  line-height: 1.6;
  color: var(--text-primary);
}
.rank {
  display: grid;
  grid-template-columns: 32px minmax(0, 1fr) auto;
  gap: 12px;
  border-radius: 0;
}
.rank small {
  display: block;
  font-weight: 400;
}
.rank b {
  color: var(--accent-text);
}
.number {
  background: var(--bg-subtle);
  padding: 4px;
  text-align: center;
  border-radius: 6px;
  font-variant-numeric: tabular-nums;
}
.fields {
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}
.fields label {
  display: grid;
  gap: 6px;
}
.fields input {
  width: 100%;
  min-width: 0;
}
.fields > :not(label) {
  grid-column: 1/-1;
}
.order {
  overflow-wrap: anywhere;
}
[role='alert'] {
  color: var(--danger-text);
}
@media (max-width: 760px) {
  .filters {
    grid-template-columns: 1fr 1fr;
  }
  .search {
    grid-column: 1/-1;
  }
  .summary {
    flex-basis: 100%;
  }
  .row {
    justify-content: flex-start;
  }
  .bar,
  article,
  .rank {
    padding: 12px;
  }
  .tabs {
    gap: 2px;
  }
  .fields {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
