<template>
  <div class="question-editor">
    <Teleport :to="'#' + actionsId" defer>
      <div class="header-actions">
        <div v-if="isEdit" class="question-stepper" role="group" aria-label="切换题目">
          <button
            class="btn-secondary"
            type="button"
            :disabled="!previousQuestionId || saveDisabled"
            @click="switchQuestion(previousQuestionId)"
          >
            <ArrowLeft :size="16" aria-hidden="true" />
            上一道
          </button>
          <button
            class="btn-secondary"
            type="button"
            :disabled="!nextQuestionId || saveDisabled"
            @click="switchQuestion(nextQuestionId)"
          >
            下一道
            <ArrowRight :size="16" aria-hidden="true" />
          </button>
        </div>
        <div class="save-actions">
          <button
            ref="settingsTrigger"
            class="btn-secondary answer-settings-trigger"
            type="button"
            title="答案编辑设置"
            aria-label="答案编辑设置"
            aria-haspopup="dialog"
            :disabled="saving"
            @click="openSettings"
          >
            <Settings :size="16" aria-hidden="true" /><span>设置</span>
          </button>
          <RouterLink
            v-if="loadedQuestionId && loadedQuestionId === questionId && !loadError"
            class="btn-secondary view-question"
            :to="{ name: 'interview', query: { questionId: loadedQuestionId } }"
          >
            前台查看
          </RouterLink>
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
            <span v-if="saveAction === 'next'" class="spinner-sm" aria-hidden="true"></span>
            <Plus v-else :size="16" aria-hidden="true" />
            {{ saveAction === 'next' ? '保存中…' : '保存并新建' }}
          </button>
        </div>
      </div>
    </Teleport>

    <MarkdownEditorSettings
      v-if="settingsVisited"
      v-model="answerPreferences"
      v-model:open="settingsOpen"
      title="答案编辑设置"
      :return-focus="settingsTrigger"
    />

    <p v-if="saveError" role="alert" class="save-error">{{ saveError }}</p>
    <div class="editor-body">
      <section class="editor-main" aria-label="题目内容" :aria-busy="loading">
        <div class="editor-title-field">
          <div class="editor-field-heading">
            <label :for="titleFieldId">题目标题</label>
            <button
              v-if="formReady && !loadError"
              class="btn-secondary code-action"
              type="button"
              :aria-expanded="codeOpen"
              :aria-controls="codePanelId"
              :disabled="saveDisabled"
              @click="toggleCodeEditor"
            >
              <CodeXml :size="16" aria-hidden="true" />
              {{ codeOpen ? '收起代码' : hasCode ? '展开代码' : '添加题目代码' }}
            </button>
          </div>
          <input
            :id="titleFieldId"
            ref="titleInput"
            v-model="formData.title"
            type="text"
            class="editor-title-input"
            :aria-invalid="!!errors.title"
            :aria-describedby="errors.title ? titleErrorId : undefined"
            :disabled="saveDisabled"
            placeholder="输入题目标题"
            required
          />
          <span v-if="errors.title" :id="titleErrorId" class="error-text">{{ errors.title }}</span>
        </div>
        <p v-if="loading" class="editor-loading" role="status">正在加载题目…</p>
        <p v-if="loadError" role="alert" class="error-text">{{ loadError }}</p>
        <div
          v-if="!loading && !loadError && formReady"
          v-show="codeOpen"
          :id="codePanelId"
          class="editor-code-field"
          :inert="saving"
        >
          <div class="editor-field-heading">
            <button
              type="button"
              class="code-field-label"
              :aria-controls="codeFieldId"
              @click="focusCodeEditor"
            >
              题目代码
            </button>
            <div class="code-controls">
              <CustomSelect
                v-model="formData.codeLanguage"
                :options="codeLanguageOptions"
                aria-label="代码语言"
                size="sm"
              />
              <button
                class="btn-secondary code-action"
                type="button"
                :disabled="!hasCode"
                @click="codePreview = !codePreview"
              >
                {{ codePreview ? '编辑代码' : '预览代码' }}
              </button>
            </div>
          </div>
          <QuestionCodeBlock
            v-if="codeOpen && codePreview"
            :snippet="{ source: formData.codeSource, language: formData.codeLanguage }"
          />
          <CodeEditor
            v-show="!codePreview"
            :key="loadedQuestionId ?? draftRevision"
            :id="codeFieldId"
            ref="codeInput"
            v-model="formData.codeSource"
            :language="formData.codeLanguage"
            label="题目代码"
            placeholder="粘贴题目中的代码"
            :disabled="saving"
          />
        </div>
        <!-- 保存期间由 inert 锁定交互，避免只读模式隐藏可视化工具栏。 -->
        <MarkdownEditor
          v-if="!loading && !loadError && formReady"
          :key="loadedQuestionId ?? draftRevision"
          ref="answerEditor"
          v-model="formData.answer"
          class="answer-editor"
          heading="参考答案"
          label="参考答案正文"
          placeholder="输入参考答案"
          :preferred-mode="answerPreferences.defaultMode"
          :hide-mode-switcher="answerPreferences.hideModeSwitcher"
          :error="errors.answer"
          :inert="saving"
        />
      </section>

      <div class="editor-divider">
        <button
          class="sidebar-toggle"
          type="button"
          :aria-label="sidebarOpen ? '收起右栏' : '展开右栏'"
          :title="sidebarOpen ? '收起右栏' : '展开右栏'"
          :aria-expanded="sidebarOpen"
          :aria-controls="sidebarId"
          @click="sidebarOpen = !sidebarOpen"
        >
          <ChevronRight v-if="sidebarOpen" :size="16" aria-hidden="true" />
          <ChevronLeft v-else :size="16" aria-hidden="true" />
          <span class="sidebar-toggle-label">{{ sidebarOpen ? '收起配置' : '展开配置' }}</span>
        </button>
      </div>

      <aside v-show="sidebarOpen" :id="sidebarId" class="editor-sidebar" aria-label="题目配置">
        <div v-if="isEdit" class="sidebar-views" role="group" aria-label="右栏内容">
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
        <h2 v-else class="sidebar-heading">编辑配置</h2>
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
          class="sidebar-config"
        >
          <div class="form-group">
            <p class="field-label">题目类型 <span class="required">*</span></p>
            <div class="type-toggle" role="group" aria-label="题目类型">
              <button
                class="type-btn"
                type="button"
                :aria-pressed="questionType === 'text'"
                @click="questionType = 'text'"
              >
                <PencilLine :size="17" aria-hidden="true" />
                问答题
              </button>
              <button
                class="type-btn"
                type="button"
                :aria-pressed="questionType === 'choice'"
                @click="questionType = 'choice'"
              >
                <Circle :size="16" aria-hidden="true" />
                选择题
              </button>
            </div>
          </div>
          <div class="form-group">
            <p class="field-label">分类 <span class="required">*</span></p>
            <CustomSelect
              v-model="formData.categoryId"
              :options="categoryOptions"
              aria-label="分类"
              placeholder="请选择分类"
              default-first
            />
            <span v-if="errors.categoryId" class="error-text">{{ errors.categoryId }}</span>
          </div>
          <div class="form-group">
            <p class="field-label">难度 <span class="required">*</span></p>
            <CustomSelect
              v-model="formData.difficulty"
              :options="formDifficultyOptions"
              aria-label="难度"
            />
          </div>

          <QuestionTraining
            ref="training"
            :key="loadedQuestionId ?? draftRevision"
            v-model:follow-ups="formData.followUps"
            v-model:practice="formData.practice"
            :id="questionId"
          />
          <div class="form-group" role="group" :aria-labelledby="sidebarId + '-sources-label'">
            <p :id="sidebarId + '-sources-label'" class="field-label">原始面试链接</p>
            <div class="source-fields">
              <div
                v-for="(sourceUrl, index) in formData.sourceUrls"
                :key="index"
                class="source-row"
              >
                <input
                  :id="sidebarId + '-source-' + index"
                  v-model="formData.sourceUrls[index]"
                  class="sidebar-input"
                  type="url"
                  :maxlength="MAX_QUESTION_SOURCE_LENGTH"
                  placeholder="牛客原帖或其他面经链接"
                  :aria-label="`第 ${index + 1} 条原始面试链接`"
                  :aria-invalid="
                    !!errors.sourceUrls && !!sourceUrl.trim() && !parseQuestionSourceUrl(sourceUrl)
                  "
                  :aria-describedby="errors.sourceUrls ? sidebarId + '-source-error' : undefined"
                  @input="delete errors.sourceUrls"
                />
                <button
                  class="btn-secondary source-remove"
                  type="button"
                  :aria-label="`删除第 ${index + 1} 条链接`"
                  @click="removeSourceUrl(index)"
                >
                  <X :size="16" aria-hidden="true" />
                </button>
              </div>
              <button class="btn-secondary source-add" type="button" @click="addSourceUrl">
                <Plus :size="15" aria-hidden="true" />
                添加链接
              </button>
            </div>
            <span v-if="errors.sourceUrls" :id="sidebarId + '-source-error'" class="error-text">{{
              errors.sourceUrls
            }}</span>
          </div>

          <div class="form-group">
            <label class="field-label" :for="sidebarId + '-tags'">标签</label>
            <div class="tag-field">
              <span v-for="(tag, index) in tags" :key="index" class="tag-chip">
                <span>{{ tag }}</span>
                <button
                  type="button"
                  :aria-label="'移除标签 ' + tag"
                  @click="tags.splice(index, 1)"
                >
                  <X :size="13" aria-hidden="true" />
                </button>
              </span>
              <input
                :id="sidebarId + '-tags'"
                v-model="tagsInput"
                type="text"
                :placeholder="tags.length ? '' : '输入标签，按回车添加'"
                @keydown="onTagKeydown"
                @blur="commitTags"
              />
            </div>
          </div>

          <div v-if="questionType === 'choice'" class="form-group">
            <label class="field-label" :for="sidebarId + '-options'">
              选择题选项 <span class="required">*</span> <span class="hint">每行一个</span>
            </label>
            <textarea
              :id="sidebarId + '-options'"
              v-model="formData.options"
              :aria-invalid="!!errors.options"
              rows="5"
              placeholder="A选项&#10;B选项&#10;C选项&#10;D选项"
            ></textarea>
            <span v-if="errors.options" class="error-text">{{ errors.options }}</span>
          </div>

          <div class="form-group">
            <label class="field-label" :for="sidebarId + '-analysis'">解析</label>
            <textarea
              :id="sidebarId + '-analysis'"
              v-model="formData.analysis"
              rows="4"
              placeholder="题目解析（可选）"
            ></textarea>
          </div>
        </div>
      </aside>
    </div>
  </div>
</template>

<script setup lang="ts">
import {
  ArrowLeft,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Circle,
  CodeXml,
  PencilLine,
  Plus,
  Settings,
  X,
} from '@lucide/vue'
import {
  computed,
  defineAsyncComponent,
  nextTick,
  onMounted,
  onUnmounted,
  ref,
  shallowRef,
  useId,
  useTemplateRef,
  watch,
  watchPostEffect,
} from 'vue'
import { onBeforeRouteLeave, onBeforeRouteUpdate, useRouter, useRoute } from 'vue-router'
import type { RouteLocationRaw } from 'vue-router'
import {
  MAX_QUESTION_SOURCE_LENGTH,
  parseQuestionSourceUrl,
} from '@/apps/interview/question-metadata'
import type { SelectOption } from '@/components/common/CustomSelect.vue'
import CustomSelect from '@/components/common/CustomSelect.vue'
import CodeEditor from '@/components/common/CodeEditor.vue'
import MarkdownEditor, {
  type MarkdownEditorPreferences,
} from '@/components/common/MarkdownEditor.vue'
import { useConfirm } from '@/composables/useConfirm'
import { useToast } from '@/composables/useToast'
import { STORAGE_KEYS } from '@/config/storage-keys'
import type { Question, Category, Difficulty, QuestionWithNeighbors } from '@/types/interview'
import { api } from '@/lib/request'
import { getStorage, setStorage } from '@/lib/storage'
import QuestionPicker from './QuestionPicker.vue'
import QuestionTraining from './QuestionTraining.vue'
import type { CodePractice, QuestionLink } from '@/types/interview'

defineProps<{ actionsId: string }>()

const router = useRouter()
const route = useRoute()
const { confirm } = useConfirm()
const { addToast } = useToast()
const MarkdownEditorSettings = defineAsyncComponent(
  () => import('@/components/common/MarkdownEditorSettings.vue'),
)
const QuestionCodeBlock = defineAsyncComponent(
  () => import('@/components/common/QuestionCodeBlock.vue'),
)

const questionId = computed(() => route.params.id as string | undefined)
const isEdit = computed(() => !!questionId.value)
const titleInput = ref<HTMLInputElement | null>(null)
const answerEditor = useTemplateRef<InstanceType<typeof MarkdownEditor>>('answerEditor')
const settingsTrigger = useTemplateRef<HTMLButtonElement>('settingsTrigger')
const training = useTemplateRef<InstanceType<typeof QuestionTraining>>('training')
const settingsOpen = ref(false)
const settingsVisited = ref(false)
const savedPreferences = getStorage<Partial<MarkdownEditorPreferences>>(
  STORAGE_KEYS.QUESTION_ANSWER_EDITOR_PREFERENCES,
)
const answerPreferences = shallowRef<MarkdownEditorPreferences>({
  defaultMode: savedPreferences?.defaultMode === 'visual' ? 'visual' : 'source',
  hideModeSwitcher: savedPreferences?.hideModeSwitcher === true,
})
watch(answerPreferences, (value) =>
  setStorage(STORAGE_KEYS.QUESTION_ANSWER_EDITOR_PREFERENCES, value),
)
const titleFieldId = useId()
const titleErrorId = useId()
const codeInput = useTemplateRef<InstanceType<typeof CodeEditor>>('codeInput')
const codeFieldId = useId()
const codePanelId = useId()
const codeOpen = ref(false)
const codePreview = ref(false)
const sidebarId = useId()
const sidebarOpen = ref(true)
const sidebarView = ref<'config' | 'questions'>('config')
const questionListOpened = ref(false)
const questionListRevision = ref(0)

function openSettings() {
  settingsVisited.value = true
  settingsOpen.value = true
}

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
  codeSource: '',
  codeLanguage: 'javascript',
  answer: '',
  analysis: '',
  options: '',
  difficulty: 'medium' as Difficulty,
  categoryId: null as number | null,
}
const trainingDefaults = () => ({
  followUps: [] as QuestionLink[],
  practice: null as CodePractice | null,
})
const formData = ref({ ...emptyForm, ...trainingDefaults(), sourceUrls: [''] })
const hasCode = computed(() => !!formData.value.codeSource.trim())

const availableCodeLanguages: SelectOption[] = [
  { value: 'javascript', label: 'JavaScript' },
  { value: 'typescript', label: 'TypeScript' },
  { value: 'vue', label: 'Vue' },
  { value: 'html', label: 'HTML' },
  { value: 'css', label: 'CSS' },
  { value: 'json', label: 'JSON' },
  { value: 'python', label: 'Python' },
  { value: 'sql', label: 'SQL' },
  { value: 'bash', label: 'Shell' },
  { value: 'plaintext', label: '纯文本' },
]
const codeLanguageOptions = computed(() => {
  const language = formData.value.codeLanguage
  return availableCodeLanguages.some((option) => option.value === language)
    ? availableCodeLanguages
    : [...availableCodeLanguages, { value: language, label: language }]
})

function toggleCodeEditor() {
  codeOpen.value = !codeOpen.value
  if (codeOpen.value) void focusCodeEditor()
}

async function focusCodeEditor() {
  codePreview.value = false
  await nextTick()
  codeInput.value?.focus()
}

const tagsInput = ref('')
const tags = ref<string[]>([])
const enteredTags = computed(() =>
  tagsInput.value
    .split(/[,，]/)
    .map((tag) => tag.trim())
    .filter(Boolean),
)
const draftTags = computed(() => [...tags.value, ...enteredTags.value])
const errors = ref<Record<string, string>>({})
const sourceUrls = computed(() =>
  formData.value.sourceUrls.map((source) => source.trim()).filter(Boolean),
)
const formSnapshot = computed(() =>
  JSON.stringify([
    { ...formData.value, sourceUrls: sourceUrls.value },
    questionType.value,
    draftTags.value,
  ]),
)
let savedSnapshot = ''
let createdQuestionId: number | null = null

async function addSourceUrl() {
  const index = formData.value.sourceUrls.length
  formData.value.sourceUrls.push('')
  await nextTick()
  document.getElementById(`${sidebarId}-source-${index}`)?.focus()
}

function removeSourceUrl(index: number) {
  formData.value.sourceUrls.splice(index, 1)
  delete errors.value.sourceUrls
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
  if (!event.repeat && !settingsOpen.value && !training.value?.isOpen) void saveQuestion()
}

function commitTags() {
  tags.value = draftTags.value
  tagsInput.value = ''
}

function onTagKeydown(event: KeyboardEvent) {
  if (event.isComposing || !['Enter', ',', '，'].includes(event.key)) return
  event.preventDefault()
  commitTags()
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
  formData.value = { ...emptyForm, ...trainingDefaults(), ...defaults, sourceUrls: [''] }
  codeOpen.value = false
  codePreview.value = false
  questionType.value = 'text'
  tagsInput.value = ''
  tags.value = []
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
      const q = await api.get<QuestionWithNeighbors>(`/api/questions/${id}?includeNeighbors=1`, {
        auth: false,
        signal: controller.signal,
      })
      if (controller.signal.aborted) return
      formData.value = {
        title: q.title,
        followUps: q.followUps ?? [],
        practice: q.practice ?? null,
        codeSource: q.codeSnippet?.source ?? '',
        codeLanguage: q.codeSnippet?.language ?? emptyForm.codeLanguage,
        answer: q.answer,
        analysis: q.analysis || '',
        options: (q.options || []).join('\n'),
        difficulty: q.difficulty,
        categoryId: q.categoryId,
        sourceUrls: q.sourceUrls?.length ? [...q.sourceUrls] : [''],
      }
      codeOpen.value = hasCode.value
      codePreview.value = false
      questionType.value = q.options?.length ? 'choice' : 'text'
      tagsInput.value = ''
      tags.value = q.tags || []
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
  answerEditor.value?.flush()
  if (!loading.value && !loadError.value && savedSnapshot !== formSnapshot.value) {
    return confirm('当前题目有未保存的修改，确定放弃修改并切换吗？')
  }
}

onBeforeRouteUpdate((to) => {
  if (to.params.id !== questionId.value) return canSwitchQuestion()
})

onBeforeRouteLeave((to) => {
  if (saving.value && to.name !== 'admin-question-edit') return false
  if (isEdit.value && (to.name === 'admin-question-create' || to.name === 'interview')) {
    return canSwitchQuestion()
  }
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
  const invalidSourceIndex = formData.value.sourceUrls.findIndex(
    (source) => source.trim() && !parseQuestionSourceUrl(source),
  )
  if (invalidSourceIndex !== -1) {
    errs.sourceUrls = `第 ${invalidSourceIndex + 1} 条链接必须是有效的 HTTP 或 HTTPS 链接`
  }
  errors.value = errs
  if (errs.categoryId || errs.options || errs.sourceUrls) {
    sidebarOpen.value = true
    sidebarView.value = 'config'
    if (!errs.title && !errs.answer) {
      void nextTick(() => document.getElementById(sidebarId)?.scrollIntoView({ block: 'nearest' }))
    }
  }
  if (errs.title) titleInput.value?.focus()
  return Object.keys(errs).length === 0
}

async function saveQuestion(action: SaveAction = 'save') {
  if (saveDisabled.value) return
  answerEditor.value?.flush()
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
    practice: formData.value.practice,
    followUpIds: formData.value.followUps.map((q) => q.id),
    codeSnippet: hasCode.value
      ? { source: formData.value.codeSource, language: formData.value.codeLanguage }
      : null,
    answer: formData.value.answer,
    analysis: formData.value.analysis,
    difficulty: formData.value.difficulty,
    categoryId: formData.value.categoryId,
    tags: draftTags.value,
    sourceUrls: sourceUrls.value,
  }
  if (questionType.value === 'choice') {
    data.options = formData.value.options
      .split('\n')
      .map((o) => o.trim())
      .filter(Boolean)
  } else {
    data.options = null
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
</script>

<style scoped>
.question-editor {
  display: flex;
  min-block-size: 100%;
  flex-direction: column;
  color: var(--text-primary);
}

.header-actions,
.question-stepper,
.save-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.header-actions {
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: 8px 16px;
}

.btn-secondary,
.btn-save {
  display: inline-flex;
  min-height: 38px;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 7px 13px;
  border: 1px solid var(--border-color);
  border-radius: 8px;
  background: var(--bg-card);
  color: var(--text-primary);
  font: inherit;
  font-size: var(--font-size-control);
  font-weight: 500;
  white-space: nowrap;
  cursor: pointer;
}

.btn-secondary:hover:not(:disabled) {
  background: var(--bg-hover);
}

.view-question {
  text-decoration: none;
}

.btn-save {
  border-color: transparent;
  background: var(--gradient-primary);
  color: var(--accent-contrast);
  font-weight: 600;
}

.btn-save:hover:not(:disabled) {
  filter: brightness(1.05);
}

.btn-save:disabled,
.btn-secondary:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.save-error,
.error-text {
  color: var(--danger-text);
  font-size: var(--font-size-small);
}

.save-error {
  margin: 0 0 12px;
}

.error-text {
  margin-block-start: 4px;
}

.editor-body {
  display: flex;
  flex: 1;
  min-height: 0;
}

.editor-main {
  display: flex;
  flex: 1;
  min-width: 0;
  flex-direction: column;
  gap: 32px;
}

.answer-editor {
  --visual-editor-padding-inline: clamp(16px, 2.25vw, 28px);
  --visual-editor-toolbar-padding-inline: clamp(4px, 1vw, 12px);
}

/* 将 Markdown 预览的悬浮代码工具栏限制在预览区内。 */
.answer-editor :deep(.md-editor-preview-wrapper) {
  isolation: isolate;
}

.editor-title-field,
.editor-code-field {
  display: grid;
  min-width: 0;
  gap: 8px;
}

.editor-code-field {
  grid-template-columns: minmax(0, 1fr);
}

.editor-code-field :deep(.markdown-body pre) {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.editor-field-heading,
.code-controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.editor-field-heading {
  justify-content: space-between;
}

.editor-field-heading label,
.code-field-label,
.field-label {
  color: var(--text-primary);
  font-size: var(--font-size-control);
  font-weight: 600;
}

.code-field-label {
  padding: 0;
  border: 0;
  background: transparent;
  cursor: pointer;
}

.code-field-label:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 3px;
}

.code-action {
  min-height: 34px;
  padding: 4px 9px;
  font-size: var(--font-size-small);
}

.editor-title-input {
  width: 100%;
  min-width: 0;
  padding: 10px 12px;
  border: 1px solid var(--border-color);
  border-radius: 9px;
  background: var(--bg-card);
  color: var(--text-primary);
  font: inherit;
  font-size: var(--font-size-4xl);
  font-weight: 700;
  line-height: 1.3;
}

.editor-title-input:not(:focus) {
  text-overflow: ellipsis;
}

.editor-title-input::placeholder {
  color: var(--text-muted);
  font-weight: 500;
}

.editor-title-input:focus,
.tag-field:focus-within,
.sidebar-input:focus,
.form-group textarea:focus {
  border-color: var(--accent);
  outline: 2px solid var(--accent-light);
  outline-offset: 1px;
}

.editor-title-input[aria-invalid='true'],
.sidebar-input[aria-invalid='true'],
.form-group textarea[aria-invalid='true'] {
  border-color: var(--danger);
}

.editor-loading {
  color: var(--text-secondary);
  font-size: var(--font-size-control);
}

.editor-divider {
  display: flex;
  flex: 0 0 46px;
  flex-direction: column;
  align-items: center;
}

.editor-divider::before,
.editor-divider::after {
  flex: 1;
  inline-size: 1px;
  background: var(--border-light);
  content: '';
}

.sidebar-toggle {
  display: grid;
  flex: 0 0 30px;
  inline-size: 30px;
  place-items: center;
  padding: 0;
  border: 1px solid var(--border-color);
  border-radius: 999px;
  background: var(--bg-card);
  color: var(--text-secondary);
  cursor: pointer;
}

.sidebar-toggle:is(:hover, :focus-visible) {
  border-color: var(--accent-light);
  background: var(--accent-bg);
  color: var(--accent-text);
}

.sidebar-toggle-label {
  display: none;
}

.editor-sidebar {
  display: flex;
  flex: 0 0 clamp(218px, 26%, 305px);
  min-inline-size: 0;
  flex-direction: column;
}

.sidebar-config {
  display: grid;
  gap: 20px;
}

.sidebar-views {
  display: flex;
  gap: 6px;
  margin-bottom: 18px;
}

.sidebar-views button {
  flex: 1;
  min-height: 40px;
  padding: 6px;
  border: 1px solid transparent;
  border-radius: 9px;
  background: transparent;
  color: var(--text-secondary);
  font: inherit;
  font-size: var(--font-size-control);
  cursor: pointer;
}

.sidebar-views button:hover {
  color: var(--accent-text);
}

.sidebar-views button[aria-pressed='true'] {
  border-color: var(--border-light);
  background: var(--bg-card);
  color: var(--accent-text);
  font-weight: 650;
  box-shadow: var(--shadow-xs);
}

.sidebar-heading {
  margin: 0 0 16px;
  font-size: var(--font-size-title);
}

.field-label {
  display: block;
  margin: 0 0 7px;
}

.sidebar-input,
.form-group textarea,
.tag-field {
  width: 100%;
  border: 1px solid var(--border-color);
  border-radius: 8px;
  background: var(--bg-card);
  color: var(--text-primary);
  font: inherit;
  font-size: var(--font-size-control);
}

.sidebar-input {
  min-width: 0;
  min-height: 43px;
  padding: 9px 12px;
}

.source-fields {
  display: grid;
  gap: 8px;
}

.source-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 6px;
}

.source-remove {
  width: 36px;
  padding-inline: 0;
}

.source-add {
  justify-self: start;
}

.form-group textarea {
  display: block;
  min-height: 90px;
  padding: 9px 12px;
  resize: vertical;
}

.tag-field {
  display: flex;
  min-height: 43px;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
  padding: 5px 8px;
}

.tag-field input {
  flex: 1 1 62px;
  min-width: 0;
  padding: 4px;
  border: 0;
  outline: none;
  background: transparent;
  color: inherit;
  font: inherit;
}

.sidebar-input::placeholder,
.form-group textarea::placeholder,
.tag-field input::placeholder {
  color: var(--text-muted);
}

.tag-chip {
  display: inline-flex;
  max-width: 100%;
  align-items: center;
  gap: 3px;
  padding: 2px 3px 2px 8px;
  border-radius: 5px;
  background: var(--accent-bg);
  color: var(--accent-text);
}

.tag-chip span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tag-chip button {
  display: grid;
  width: 22px;
  height: 22px;
  flex-shrink: 0;
  place-items: center;
  padding: 0;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: inherit;
  cursor: pointer;
}

.tag-chip button:hover {
  background: var(--accent-light);
}

.required {
  color: var(--danger-text);
}

.hint {
  color: var(--text-muted);
  font-size: var(--font-size-meta);
  font-weight: 400;
}

.type-toggle {
  display: flex;
  gap: 8px;
}

.type-btn {
  display: flex;
  min-height: 44px;
  flex: 1;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 6px;
  border: 1px solid var(--border-color);
  border-radius: 8px;
  background: var(--bg-card);
  color: var(--text-primary);
  font: inherit;
  font-size: var(--font-size-control);
  white-space: nowrap;
  cursor: pointer;
}

.type-btn:hover,
.type-btn[aria-pressed='true'] {
  border-color: var(--accent-light);
  background: var(--accent-bg);
  color: var(--accent-text);
}

.type-btn[aria-pressed='true'] {
  font-weight: 600;
}

.spinner-sm {
  display: inline-block;
  width: 14px;
  height: 14px;
  border: 2px solid rgb(255 255 255 / 30%);
  border-top-color: white;
  border-radius: 50%;
  animation: vc-spin 0.8s linear infinite;
}

@media (max-width: 1020px) {
  .question-editor {
    min-block-size: auto;
  }

  .editor-body {
    flex-direction: column;
  }

  .editor-divider {
    flex: 0 0 54px;
    flex-direction: row;
  }

  .editor-divider::before,
  .editor-divider::after {
    inline-size: auto;
    block-size: 1px;
  }

  .sidebar-toggle {
    display: flex;
    flex: 0 0 auto;
    inline-size: auto;
    min-height: 34px;
    align-items: center;
    gap: 5px;
    padding-inline: 10px;
  }

  .sidebar-toggle svg {
    transform: rotate(-90deg);
  }

  .sidebar-toggle-label {
    display: inline;
    font-size: var(--font-size-small);
  }

  .editor-sidebar {
    flex-basis: auto;
  }
}

@media (max-width: 480px) {
  .editor-main {
    gap: 18px;
  }

  .editor-title-input {
    font-size: var(--font-size-heading);
  }

  .header-actions {
    gap: 8px;
  }

  .answer-settings-trigger span {
    display: none;
  }

  .btn-secondary,
  .btn-save {
    padding-inline: 8px;
    font-size: var(--font-size-small);
  }
}
</style>
