<template>
  <div class="question-editor">
    <div class="editor-header">
      <button class="btn-back" :disabled="saving" @click="goBack">← 返回</button>
      <div class="editor-title-field">
        <input
          ref="titleInput"
          v-model="formData.title"
          type="text"
          class="editor-title-input"
          aria-label="题目标题"
          :aria-invalid="!!errors.title"
          :aria-describedby="errors.title ? titleErrorId : undefined"
          :disabled="saving || loading || switching || !!loadError"
          placeholder="输入题目标题"
          required
        />
        <span v-if="errors.title" :id="titleErrorId" class="error-text">{{ errors.title }}</span>
      </div>
      <div class="header-actions">
        <div v-if="isEdit" class="question-stepper" role="group" aria-label="切换题目">
          <button
            class="btn-secondary"
            :disabled="!previousQuestionId || saving || switching"
            @click="switchQuestion(previousQuestionId)"
          >
            ← 上一道
          </button>
          <button
            class="btn-secondary"
            :disabled="!nextQuestionId || saving || switching"
            @click="switchQuestion(nextQuestionId)"
          >
            下一道 →
          </button>
        </div>
        <div class="save-actions">
          <button
            class="btn-secondary"
            type="button"
            title="保存（⌘S / Ctrl+S）"
            aria-keyshortcuts="Meta+S Control+S"
            :disabled="saveDisabled"
            @click="saveQuestion()"
          >
            {{ saveAction === 'save' ? '保存中…' : '保存' }}
          </button>
          <button
            class="btn-save"
            type="button"
            :disabled="saveDisabled"
            @click="saveQuestion('next')"
          >
            <span v-if="saveAction === 'next'" class="spinner-sm"></span>
            <Plus v-else :size="16" aria-hidden="true" />
            {{ saveAction === 'next' ? '保存中…' : '保存并新建' }}
          </button>
        </div>
      </div>
    </div>

    <p v-if="saveError" role="alert" class="save-error">{{ saveError }}</p>
    <div class="editor-body">
      <aside v-show="sidebarOpen" :id="sidebarId" class="editor-sidebar" aria-label="题目编辑左栏">
        <div v-if="isEdit" class="sidebar-views" role="group" aria-label="左栏内容">
          <button
            type="button"
            :aria-pressed="sidebarView === 'config'"
            @click="sidebarView = 'config'"
          >
            编辑配置
          </button>
          <button
            type="button"
            :aria-pressed="sidebarView === 'questions'"
            @click="showQuestionList"
          >
            题目列表
          </button>
        </div>
        <QuestionPicker
          v-if="isEdit && questionListOpened"
          v-show="sidebarView === 'questions'"
          :current-question-id="questionId"
          :disabled="saving || switching || loading"
          :refresh-key="questionListRevision"
          @select="switchQuestion"
        />
        <div
          v-if="formReady && !loadError"
          v-show="!isEdit || sidebarView === 'config'"
          :inert="loading || saving"
          class="sidebar-config sidebar-pane"
        >
          <div class="form-group">
            <label>题目类型 <span class="required">*</span></label>
            <div class="type-toggle">
              <button
                class="type-btn"
                :class="{ active: questionType === 'text' }"
                @click="questionType = 'text'"
              >
                📝 问答题
              </button>
              <button
                class="type-btn"
                :class="{ active: questionType === 'choice' }"
                @click="questionType = 'choice'"
              >
                🔘 选择题
              </button>
            </div>
          </div>

          <div class="form-row">
            <div class="form-group">
              <label>分类 <span class="required">*</span></label>
              <CustomSelect
                v-model="formData.categoryId"
                :options="categoryOptions"
                placeholder="请选择分类"
                default-first
              />
              <span v-if="errors.categoryId" class="error-text">{{ errors.categoryId }}</span>
            </div>
            <div class="form-group">
              <label>难度 <span class="required">*</span></label>
              <CustomSelect v-model="formData.difficulty" :options="formDifficultyOptions" />
            </div>
          </div>

          <div class="form-group">
            <label>标签</label>
            <input v-model="tagsInput" placeholder="逗号分隔，如：JavaScript, Vue" />
          </div>

          <div v-if="questionType === 'choice'" class="form-group">
            <label
              >选择题选项 <span class="required">*</span> <span class="hint">每行一个</span></label
            >
            <textarea
              v-model="formData.options"
              :class="{ 'input-error': errors.options }"
              rows="6"
              placeholder="A选项&#10;B选项&#10;C选项&#10;D选项"
            ></textarea>
            <span v-if="errors.options" class="error-text">{{ errors.options }}</span>
          </div>

          <div class="form-group">
            <label>解析</label>
            <textarea
              v-model="formData.analysis"
              rows="4"
              placeholder="题目解析（可选）"
            ></textarea>
          </div>
        </div>
      </aside>

      <div class="editor-divider">
        <button
          class="sidebar-toggle"
          type="button"
          :aria-label="sidebarOpen ? '收起左栏' : '展开左栏'"
          :title="sidebarOpen ? '收起左栏' : '展开左栏'"
          :aria-expanded="sidebarOpen"
          :aria-controls="sidebarId"
          @click="sidebarOpen = !sidebarOpen"
        >
          <ChevronLeft v-if="sidebarOpen" :size="14" aria-hidden="true" />
          <ChevronRight v-else :size="14" aria-hidden="true" />
        </button>
      </div>

      <div class="editor-main" :aria-busy="loading">
        <p v-if="loading" class="editor-loading" role="status">正在加载题目…</p>
        <p v-if="loadError" role="alert" class="error-text">{{ loadError }}</p>
        <div
          v-else-if="formReady"
          :key="loadedQuestionId ?? draftRevision"
          class="editor-content"
          :inert="loading || saving"
        >
          <div class="editor-label">
            <span>参考答案 <span class="required">*</span></span>
            <span class="editor-format">Markdown</span>
            <span v-if="errors.answer" class="error-text">{{ errors.answer }}</span>
          </div>
          <QuestionMarkdownEditor v-model="formData.answer" />
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ChevronLeft, ChevronRight, Plus } from '@lucide/vue'
import {
  computed,
  defineAsyncComponent,
  nextTick,
  onMounted,
  onUnmounted,
  ref,
  useId,
  watch,
  watchPostEffect,
} from 'vue'
import { onBeforeRouteLeave, onBeforeRouteUpdate, useRouter, useRoute } from 'vue-router'
import type { RouteLocationRaw } from 'vue-router'
import type { SelectOption } from '@/components/common/CustomSelect.vue'
import CustomSelect from '@/components/common/CustomSelect.vue'
import { useConfirm } from '@/composables/useConfirm'
import { useToast } from '@/composables/useToast'
import type { Question, Category, Difficulty } from '@/types/interview'
import { api } from '@/lib/request'
import QuestionPicker from './QuestionPicker.vue'

const router = useRouter()
const route = useRoute()
const { confirm } = useConfirm()
const { addToast } = useToast()
const QuestionMarkdownEditor = defineAsyncComponent(() => import('./QuestionMarkdownEditor.vue'))

const questionId = computed(() => route.params.id as string | undefined)
const isEdit = computed(() => !!questionId.value)
const titleInput = ref<HTMLInputElement | null>(null)
const titleErrorId = useId()
const sidebarId = useId()
const sidebarOpen = ref(true)
const sidebarView = ref<'config' | 'questions'>('config')
const questionListOpened = ref(false)
const questionListRevision = ref(0)

function showQuestionList() {
  questionListOpened.value = true
  sidebarView.value = 'questions'
}

const categories = ref<Category[]>([])
type SaveAction = 'save' | 'next'
const saveAction = ref<SaveAction | null>(null)
const saving = computed(() => saveAction.value !== null)
const loading = ref(false)
const switching = ref(false)
const loadError = ref('')
const saveError = ref('')
const saveDisabled = computed(
  () => saving.value || loading.value || switching.value || !!loadError.value,
)
const loadedQuestionId = ref<string | null>(null)
const draftRevision = ref(0)
const formReady = computed(() => !isEdit.value || loadedQuestionId.value !== null)
const previousQuestionId = ref<number | null>(null)
const nextQuestionId = ref<number | null>(null)
const questionType = ref<'text' | 'choice'>('text')

const emptyForm = {
  title: '',
  answer: '',
  analysis: '',
  options: '',
  difficulty: 'medium' as Difficulty,
  categoryId: null as number | null,
}
const formData = ref({ ...emptyForm })

const tagsInput = ref('')
const errors = ref<Record<string, string>>({})
const formSnapshot = computed(() =>
  JSON.stringify([formData.value, questionType.value, tagsInput.value]),
)
let savedSnapshot = ''
let createdQuestionId: number | null = null

type EditableQuestion = Question & {
  previousQuestionId?: number | null
  nextQuestionId?: number | null
}

const categoryOptions = computed<SelectOption[]>(() =>
  categories.value.map((c) => ({ value: c.id, label: c.name })),
)

const formDifficultyOptions: SelectOption[] = [
  { value: 'easy', label: '简单' },
  { value: 'medium', label: '中等' },
  { value: 'hard', label: '困难' },
]

onMounted(() => {
  void fetchCategories()
  window.addEventListener('keydown', onSaveShortcut, true)
})
onUnmounted(() => window.removeEventListener('keydown', onSaveShortcut, true))

watchPostEffect(() => {
  if (!isEdit.value && !switching.value) titleInput.value?.focus()
})

function onSaveShortcut(event: KeyboardEvent) {
  if (
    !(event.metaKey || event.ctrlKey) ||
    event.altKey ||
    event.shiftKey ||
    event.isComposing ||
    event.key.toLowerCase() !== 's'
  ) {
    return
  }

  event.preventDefault()
  event.stopPropagation()
  if (!event.repeat) void saveQuestion()
}

async function fetchCategories() {
  try {
    categories.value = await api.get<Category[]>('/api/questions/categories')
  } catch {
    // ignore
  }
}

type DraftDefaults = Pick<typeof emptyForm, 'categoryId' | 'difficulty'>

function resetDraft(defaults?: DraftDefaults) {
  createdQuestionId = null
  loadedQuestionId.value = null
  formData.value = { ...emptyForm, ...defaults }
  questionType.value = 'text'
  tagsInput.value = ''
  sidebarView.value = 'config'
  savedSnapshot = formSnapshot.value
  draftRevision.value++
}

watch(
  questionId,
  async (id, _previous, onCleanup) => {
    loading.value = !!id
    loadError.value = ''
    saveError.value = ''
    errors.value = {}
    previousQuestionId.value = null
    nextQuestionId.value = null
    if (!id) {
      resetDraft(window.history.state?.questionDraftDefaults)
      return
    }
    const controller = new AbortController()
    onCleanup(() => controller.abort())
    try {
      const q = await api.get<EditableQuestion>(`/api/questions/${id}?includeNeighbors=1`, {
        auth: false,
        signal: controller.signal,
      })
      if (controller.signal.aborted) return
      formData.value = {
        title: q.title,
        answer: q.answer,
        analysis: q.analysis || '',
        options: (q.options || []).join('\n'),
        difficulty: q.difficulty,
        categoryId: q.categoryId,
      }
      questionType.value = q.options?.length ? 'choice' : 'text'
      tagsInput.value = (q.tags || []).join(', ')
      previousQuestionId.value = q.previousQuestionId ?? null
      nextQuestionId.value = q.nextQuestionId ?? null
      savedSnapshot = formSnapshot.value
      loadedQuestionId.value = id
    } catch (error) {
      if (!controller.signal.aborted) {
        loadError.value = error instanceof Error ? error.message : '题目加载失败'
      }
    } finally {
      if (!controller.signal.aborted) loading.value = false
    }
  },
  { immediate: true },
)

function canSwitchQuestion() {
  if (saving.value) return false
  if (!loading.value && !loadError.value && savedSnapshot !== formSnapshot.value) {
    return confirm('当前题目有未保存的修改，确定放弃修改并切换吗？')
  }
}

onBeforeRouteUpdate((to) => {
  if (to.params.id !== questionId.value) return canSwitchQuestion()
})

onBeforeRouteLeave((to) => {
  if (isEdit.value && to.name === 'admin-question-create') return canSwitchQuestion()
})

async function navigateToQuestion(location: RouteLocationRaw) {
  if (saving.value || switching.value || loading.value) return
  switching.value = true
  try {
    return await router.push(location)
  } finally {
    switching.value = false
  }
}

function switchQuestion(id: number | null) {
  if (!id || String(id) === questionId.value) return
  return navigateToQuestion({ name: 'admin-question-edit', params: { id } })
}

function validate(): boolean {
  const errs: Record<string, string> = {}
  if (!formData.value.title.trim()) errs.title = '请输入标题'
  if (!formData.value.answer.trim()) errs.answer = '请输入答案'
  if (formData.value.categoryId === null) errs.categoryId = '请选择分类'
  if (questionType.value === 'choice' && !formData.value.options.trim()) {
    errs.options = '请填写选择题选项'
  }
  errors.value = errs
  if (errs.categoryId || errs.options) {
    sidebarOpen.value = true
    sidebarView.value = 'config'
  }
  if (errs.title) titleInput.value?.focus()
  return Object.keys(errs).length === 0
}

async function saveQuestion(action: SaveAction = 'save') {
  if (saveDisabled.value) return
  saveError.value = ''
  if (!validate()) return
  const sourcePath = route.fullPath
  const editingId = questionId.value
  const recordId = editingId ?? createdQuestionId
  const snapshot = formSnapshot.value
  const defaults = { categoryId: formData.value.categoryId, difficulty: formData.value.difficulty }
  saveAction.value = action
  const data: Record<string, unknown> = {
    title: formData.value.title,
    answer: formData.value.answer,
    analysis: formData.value.analysis,
    difficulty: formData.value.difficulty,
    categoryId: formData.value.categoryId,
  }
  if (questionType.value === 'choice') {
    data.options = formData.value.options
      .split('\n')
      .map((o) => o.trim())
      .filter(Boolean)
  } else {
    data.options = null
  }
  if (tagsInput.value) {
    data.tags = tagsInput.value
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean)
  } else {
    data.tags = []
  }
  try {
    if (recordId) {
      await api.put(`/api/questions/${recordId}`, data)
    } else {
      const created = await api.post<Pick<Question, 'id'>>('/api/questions', data)
      createdQuestionId = created.id
    }
    savedSnapshot = snapshot
    questionListRevision.value++
    addToast('success', '保存成功')
    if (router.currentRoute.value.fullPath !== sourcePath) return
    if (action === 'next') {
      saveAction.value = null
      if (editingId) {
        const failure = await navigateToQuestion({
          name: 'admin-question-create',
          state: { questionDraftDefaults: defaults },
        }).catch(() => true)
        if (failure) saveError.value = '题目已保存，打开新题失败'
      } else {
        resetDraft(defaults)
        await nextTick()
        titleInput.value?.focus()
      }
    } else if (!editingId && createdQuestionId) {
      const failure = await router
        .replace({ name: 'admin-question-edit', params: { id: createdQuestionId } })
        .catch(() => true)
      if (failure) saveError.value = '题目已保存，打开编辑页失败'
    }
  } catch (e) {
    saveError.value = e instanceof Error ? e.message : '保存失败'
  } finally {
    saveAction.value = null
  }
}

function goBack() {
  router.push('/admin/questions')
}
</script>

<style scoped>
.question-editor {
  display: flex;
  flex-direction: column;
  height: 100%;
}

.editor-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 16px;
  padding-bottom: 20px;
  border-bottom: 1px solid var(--border-light);
  margin-bottom: 20px;
}

.editor-title-field {
  flex: 1 1 240px;
  min-width: 0;
}

.editor-title-input {
  box-sizing: border-box;
  width: 100%;
  padding: 8px 10px;
  border: 1px solid var(--border-light);
  border-radius: 8px;
  background: var(--bg-card);
  color: var(--text-primary);
  font-family: inherit;
  font-size: var(--font-size-heading);
  font-weight: 650;
  line-height: 1.3;
}

.editor-title-input:not(:focus) {
  text-overflow: ellipsis;
}

.editor-title-input:focus {
  border-color: var(--accent);
  background: var(--bg-input);
  outline: 2px solid var(--accent-light);
  outline-offset: 1px;
}

.editor-title-input[aria-invalid='true']:focus {
  border-color: var(--danger);
}

.editor-title-input:disabled {
  cursor: not-allowed;
}

.btn-back {
  background: none;
  border: none;
  color: var(--text-secondary);
  font-size: var(--font-size-body-lg);
  cursor: pointer;
  padding: 8px 12px;
  border-radius: 6px;
  transition: all 0.15s;
}

.btn-back:hover:not(:disabled) {
  background: var(--bg-hover);
  color: var(--text-primary);
}

.header-actions {
  display: flex;
  flex-wrap: wrap;
  margin-left: auto;
  gap: 10px 16px;
}

.question-stepper,
.save-actions {
  display: flex;
  gap: 8px;
}

.question-stepper .btn-secondary {
  padding-inline: 12px;
}

.save-error {
  margin: 0 0 12px;
  color: var(--danger-text);
  font-size: var(--font-size-control);
}

.btn-secondary {
  padding: 8px 20px;
  border: 1px solid var(--border-color);
  background: var(--bg-card);
  border-radius: 8px;
  font-size: var(--font-size-control);
  cursor: pointer;
  color: var(--text-primary);
  transition: all 0.15s;
}

.btn-secondary:hover:not(:disabled) {
  background: var(--bg-hover);
}

.btn-save {
  padding: 8px 20px;
  border: none;
  background: var(--gradient-primary);
  color: white;
  border-radius: 8px;
  font-size: var(--font-size-control);
  font-weight: 500;
  cursor: pointer;
  transition: all 0.2s;
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.btn-save:hover:not(:disabled) {
  transform: translateY(-1px);
  box-shadow: 0 4px 14px rgba(102, 126, 234, 0.4);
}

.btn-save:disabled,
.btn-secondary:disabled,
.btn-back:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.editor-body {
  display: flex;
  flex: 1;
  min-height: 0;
}

.editor-divider {
  --divider-angle: 180deg;
  --divider-stroke: color-mix(in srgb, var(--border-color) 76%, transparent);
  display: flex;
  flex: 0 0 32px;
  flex-direction: column;
  align-items: center;
}

.editor-divider::before,
.editor-divider::after {
  flex: 1;
  inline-size: 1px;
  background: linear-gradient(var(--divider-angle), transparent 8%, var(--divider-stroke) 94%);
  content: '';
}

.editor-divider::after {
  background: linear-gradient(
    calc(var(--divider-angle) + 180deg),
    transparent 8%,
    var(--divider-stroke) 94%
  );
}

.sidebar-toggle {
  position: relative;
  display: grid;
  flex-shrink: 0;
  inline-size: 100%;
  block-size: 44px;
  place-items: center;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--text-secondary);
  cursor: pointer;
}

.sidebar-toggle::before {
  position: absolute;
  inline-size: 18px;
  block-size: 30px;
  border: 1px solid var(--border-light);
  border-radius: 999px;
  background: color-mix(in srgb, var(--bg-card) 72%, transparent);
  content: '';
}

.sidebar-toggle svg {
  position: relative;
}

.sidebar-toggle:is(:hover, :focus-visible) {
  color: var(--accent-text);
}

.sidebar-toggle:is(:hover, :focus-visible)::before {
  border-color: var(--accent-light);
  background: var(--accent-bg);
}

.sidebar-toggle:focus-visible {
  outline: none;
}

.sidebar-toggle:focus-visible::before {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

.editor-sidebar {
  display: flex;
  width: min(340px, 42%);
  flex-direction: column;
  flex-shrink: 0;
  min-height: 0;
  padding-right: 8px;
}

.sidebar-config {
  overflow-y: auto;
  padding: 4px 4px 0;
}

.sidebar-views {
  display: flex;
  flex-shrink: 0;
  gap: 4px;
  margin-bottom: 12px;
  padding: 4px;
  border-radius: 8px;
  background: var(--bg-subtle);
}

.sidebar-views button {
  flex: 1;
  min-height: 32px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--text-secondary);
  cursor: pointer;
  font-size: var(--font-size-control);
}

.sidebar-views button[aria-pressed='true'] {
  background: var(--bg-card);
  color: var(--accent-text);
  font-weight: 650;
  box-shadow: var(--shadow-xs);
}

@media (hover: hover) {
  .sidebar-views button:hover {
    background: var(--accent-bg);
    color: var(--accent-text);
  }
}

.sidebar-views button:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: -2px;
}

.editor-main {
  position: relative;
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
}

.editor-content {
  display: flex;
  flex: 1;
  flex-direction: column;
}

.editor-loading {
  position: absolute;
  top: 0;
  right: 0;
  z-index: 1;
  padding: 3px 8px;
  border-radius: 6px;
  background: var(--bg-card);
  color: var(--text-secondary);
  font-size: var(--font-size-control);
}

@media (prefers-reduced-motion: no-preference) {
  .sidebar-pane,
  .editor-content {
    animation: editor-pane-in 160ms ease-out both;
  }
}

@keyframes editor-pane-in {
  from {
    opacity: 0.78;
    transform: translateY(3px);
  }
}

.editor-label {
  display: flex;
  align-items: center;
  gap: 8px;
  font-weight: 500;
  font-size: var(--font-size-control);
  color: var(--text-primary);
  margin-bottom: 8px;
}

.editor-format {
  padding: 2px 6px;
  border-radius: 5px;
  background: var(--bg-subtle);
  color: var(--text-secondary);
  font-size: var(--font-size-meta);
}

.form-group {
  margin-bottom: 16px;
}

.form-group label {
  display: block;
  margin-bottom: 5px;
  font-weight: 500;
  font-size: var(--font-size-control);
  color: var(--text-primary);
}

.form-group input,
.form-group textarea {
  width: 100%;
  padding: 9px 12px;
  border: 1px solid var(--border-color);
  border-radius: 6px;
  font-size: var(--font-size-control);
  outline: none;
  transition: all 0.15s;
  background: var(--bg-input);
  color: var(--text-primary);
  box-sizing: border-box;
  font-family: inherit;
}

.form-group input:focus,
.form-group textarea:focus {
  border-color: var(--accent);
  box-shadow: 0 0 0 3px rgba(102, 126, 234, 0.1);
}

.form-group textarea {
  resize: vertical;
}

.form-row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}

.required {
  color: var(--danger-text);
}

.hint {
  font-weight: 400;
  font-size: var(--font-size-meta);
  color: var(--text-muted);
}

.input-error {
  border-color: var(--danger) !important;
}

.error-text {
  display: block;
  color: var(--danger-text);
  font-size: var(--font-size-meta);
  margin-top: 3px;
}

.type-toggle {
  display: flex;
  gap: 8px;
}

.type-btn {
  flex: 1;
  padding: 9px 12px;
  border: 2px solid var(--border-color);
  border-radius: 8px;
  background: var(--bg-card);
  cursor: pointer;
  font-size: var(--font-size-control);
  font-weight: 500;
  transition: all 0.2s;
  color: var(--text-secondary);
}

.type-btn:hover {
  border-color: var(--accent);
  color: var(--accent-text);
}

.type-btn.active {
  border-color: var(--accent);
  background: linear-gradient(135deg, #667eea, #764ba2);
  color: white;
}

.spinner-sm {
  display: inline-block;
  width: 14px;
  height: 14px;
  border: 2px solid rgba(255, 255, 255, 0.3);
  border-top-color: white;
  border-radius: 50%;
  animation: vc-spin 0.8s linear infinite;
}

@media (max-width: 820px) {
  .question-editor {
    height: auto;
  }

  .editor-body {
    flex-direction: column;
  }

  .editor-divider {
    --divider-angle: 90deg;
    flex-basis: 44px;
    flex-direction: row;
  }

  .editor-divider::before,
  .editor-divider::after {
    inline-size: auto;
    block-size: 1px;
  }

  .sidebar-toggle {
    inline-size: 44px;
  }

  .sidebar-toggle::before {
    inline-size: 30px;
    block-size: 18px;
  }

  .sidebar-toggle svg {
    transform: rotate(90deg);
  }

  .editor-sidebar {
    width: 100%;
    max-height: min(50dvh, 420px);
    padding: 0;
  }
}

@media (max-width: 480px) {
  .editor-header {
    gap: 12px;
  }

  .header-actions {
    justify-content: flex-end;
    gap: 8px;
  }

  .question-stepper .btn-secondary,
  .save-actions button {
    padding-inline: 10px;
  }
}
</style>
