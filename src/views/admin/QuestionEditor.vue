<template>
  <div ref="editorRoot" class="question-editor">
    <Teleport :to="actionsTarget" defer>
      <div class="header-actions">
        <div v-if="isEdit" class="question-stepper" role="group" aria-label="切换题目">
          <button
            class="btn-secondary"
            type="button"
            :disabled="!previousQuestionId || saveDisabled"
            aria-label="上一道"
            title="上一道"
            @click="switchQuestion(previousQuestionId)"
          >
            <ArrowLeft :size="16" aria-hidden="true" />
            <span>上一道</span>
          </button>
          <button v-if="sequenceFailed" type="button" class="btn-secondary" @click="retrySequence">
            重试题序
          </button>
          <span v-else class="position" aria-live="polite">{{
            sequenceIndex >= 0 ? sequenceIndex + 1 + ' / ' + outline.length : '—'
          }}</span>
          <button
            class="btn-secondary"
            type="button"
            :disabled="!nextQuestionId || saveDisabled"
            aria-label="下一道"
            title="下一道"
            @click="switchQuestion(nextQuestionId)"
          >
            <span>下一道</span>
            <ArrowRight :size="16" aria-hidden="true" />
          </button>
        </div>
        <span
          v-if="!loading && !loadError && (isEdit || saving || dirty)"
          class="save-state"
          :class="{ dirty: dirty && !saving }"
          role="status"
        >
          <Check v-if="!dirty && !saving" :size="14" aria-hidden="true" />
          {{ saving ? '保存中…' : dirty ? '未保存' : '已保存' }}
        </span>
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
            <Settings :size="17" aria-hidden="true" />
          </button>
          <RouterLink
            v-if="loadedQuestionId && loadedQuestionId === questionId && !loadError"
            class="btn-secondary view-question"
            title="前台查看"
            aria-label="前台查看"
            :to="{ name: 'interview', query: { questionId: loadedQuestionId } }"
          >
            <Eye :size="17" aria-hidden="true" /><span>前台查看</span>
          </RouterLink>
          <QuestionSaveButton
            :disabled="saveDisabled"
            :has-next="isEdit && !!nextQuestionId"
            @save="saveQuestion"
          />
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
          <textarea
            :id="titleFieldId"
            ref="titleInput"
            v-model="title"
            rows="1"
            class="editor-title-input"
            @keydown.enter="onTitleEnter"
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

      <aside
        v-show="sidebarOpen"
        :id="sidebarId"
        class="editor-sidebar"
        :class="{ browsing: isEdit && sidebarView === 'questions' }"
        aria-label="题目配置"
      >
        <div v-if="isEdit" class="sidebar-views" role="group" aria-label="右栏内容">
          <button
            type="button"
            :aria-pressed="sidebarView === 'config'"
            @click="sidebarView = 'config'"
          >
            <SlidersHorizontal :size="15" aria-hidden="true" />编辑配置
          </button>
          <button
            type="button"
            :aria-pressed="sidebarView === 'questions'"
            @click="showQuestionList"
          >
            <List :size="16" aria-hidden="true" />题目列表
          </button>
        </div>
        <h2 v-else class="sidebar-heading">编辑配置</h2>
        <QuestionPicker
          v-if="isEdit && questionListOpened"
          v-show="sidebarView === 'questions'"
          :current-question-id="questionId"
          :outline="outline"
          :active="sidebarView === 'questions' && sidebarOpen"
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

          <div class="metadata-pair">
            <div class="form-group">
              <p class="field-label">分类 <span class="required">*</span></p>
              <CustomSelect
                block
                v-model="formData.categoryId"
                :options="categoryOptions"
                aria-label="分类"
                placeholder="请选择分类"
              />
              <span v-if="errors.categoryId" class="error-text">{{ errors.categoryId }}</span>
            </div>
            <div class="form-group">
              <p class="field-label">难度 <span class="required">*</span></p>
              <CustomSelect
                block
                v-model="formData.difficulty"
                :options="formDifficultyOptions"
                aria-label="难度"
              />
            </div>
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

          <QuestionTraining
            ref="training"
            :key="loadedQuestionId ?? draftRevision"
            v-model:follow-ups="formData.followUps"
            v-model:practice="formData.practice"
            :id="questionId"
          />
          <div class="form-group" role="group" :aria-labelledby="sidebarId + '-sources-label'">
            <div class="source-heading">
              <p :id="sidebarId + '-sources-label'" class="field-label">原始面试链接</p>
              <button type="button" class="source-add" @click="addSourceUrl">
                <Plus :size="14" aria-hidden="true" />添加链接
              </button>
            </div>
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
            </div>
            <span v-if="errors.sourceUrls" :id="sidebarId + '-source-error'" class="error-text">{{
              errors.sourceUrls
            }}</span>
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
  Check,
  ChevronLeft,
  ChevronRight,
  Circle,
  CodeXml,
  Eye,
  List,
  SlidersHorizontal,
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
import { handleEditorShortcut } from '@/apps/interview/editor-shortcut'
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
import { useAdminLayout } from '@/layouts/useAdminLayout'
import { STORAGE_KEYS } from '@/config/storage-keys'
import { useQuestionSequence } from './useQuestionSequence'
import type { Question, Category, Difficulty } from '@/types/interview'
import { api } from '@/lib/request'
import { getStorage, setStorage } from '@/lib/storage'
import QuestionPicker from './QuestionPicker.vue'
import QuestionSaveButton from './QuestionSaveButton.vue'
import QuestionTraining from './QuestionTraining.vue'
import type { CodePractice, QuestionLink } from '@/types/interview'

const { actionsTarget } = useAdminLayout()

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
const editorRoot = useTemplateRef<HTMLElement>('editorRoot')
const titleInput = useTemplateRef<HTMLTextAreaElement>('titleInput')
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
type SaveAction = 'save' | 'next' | 'new'
const saving = ref(false)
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
const {
  outline,
  index: sequenceIndex,
  previousQuestionId,
  nextQuestionId,
  scope,
  failed: sequenceFailed,
  retry: retrySequence,
  updateTitle,
} = useQuestionSequence(questionId)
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
const title = computed({
  get: () => formData.value.title,
  set: (text: string) => {
    formData.value.title = text.replace(/[\r\n]+/g, ' ')
  },
})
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
function snapshotOf(form: typeof formData.value, type: string, labels: string[]) {
  return JSON.stringify([form, type, labels])
}
const formSnapshot = computed(() =>
  snapshotOf(
    { ...formData.value, sourceUrls: sourceUrls.value },
    questionType.value,
    draftTags.value,
  ),
)
const savedSnapshot = ref('')
const dirty = computed(
  () =>
    !!training.value?.hasChanges ||
    (!loading.value && !loadError.value && formSnapshot.value !== savedSnapshot.value),
)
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
  window.addEventListener('beforeunload', onBeforeUnload)
})
onUnmounted(() => {
  window.removeEventListener('keydown', onSaveShortcut, true)
  window.removeEventListener('beforeunload', onBeforeUnload)
})
function onBeforeUnload(event: BeforeUnloadEvent) {
  answerEditor.value?.flush()
  if (dirty.value || saving.value) {
    event.preventDefault()
    event.returnValue = true
  }
}

watchPostEffect(() => {
  if (!isEdit.value && !switching.value) titleInput.value?.focus()
})

function onTitleEnter(event: KeyboardEvent) {
  // 标题仍是单行文本，长题目由输入框自动折行。
  if (!event.isComposing && event.keyCode !== 229) event.preventDefault()
}

function onSaveShortcut(event: KeyboardEvent) {
  handleEditorShortcut(event, () => {
    if (!settingsOpen.value && !training.value?.isOpen) void saveQuestion()
  })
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
    if (!isEdit.value && !formData.value.categoryId && categories.value.length) {
      // 分类可能在用户开始输入后才返回。仅更新空表单的默认值，保留已输入内容的修改状态。
      const categoryId = categories.value[0].id
      formData.value.categoryId = categoryId
      savedSnapshot.value = snapshotOf(
        { ...emptyForm, ...trainingDefaults(), categoryId, sourceUrls: [] },
        'text',
        [],
      )
    }
  } catch {
    // ignore
  }
}

type DraftDefaults = Pick<typeof emptyForm, 'categoryId' | 'difficulty'>

function resetDraft(defaults?: DraftDefaults) {
  createdQuestionId = null
  loadedQuestionId.value = null
  formData.value = {
    ...emptyForm,
    ...trainingDefaults(),
    categoryId: categories.value[0]?.id ?? null,
    ...defaults,
    sourceUrls: [''],
  }
  codeOpen.value = false
  codePreview.value = false
  questionType.value = 'text'
  tagsInput.value = ''
  tags.value = []
  sidebarView.value = 'config'
  savedSnapshot.value = formSnapshot.value
  draftRevision.value++
}

watch(
  questionId,
  async (id, _previous, onCleanup) => {
    loading.value = !!id
    loadError.value = ''
    saveError.value = ''
    errors.value = {}
    const parent = editorRoot.value?.closest('.page-content')
    if (parent) parent.scrollTop = 0
    if (!id) {
      resetDraft(router.options.history.state.questionDraftDefaults as DraftDefaults | undefined)
      return
    }
    const controller = new AbortController()
    onCleanup(() => controller.abort())
    try {
      const q = await api.get<Question>(`/api/questions/${id}`, {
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
      updateTitle(q.title)
      savedSnapshot.value = formSnapshot.value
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
  if (dirty.value) {
    return confirm('当前题目有未保存的修改，确定放弃并离开吗？')
  }
}

onBeforeRouteUpdate((to) => {
  if (to.params.id !== questionId.value) return canSwitchQuestion()
})

onBeforeRouteLeave(canSwitchQuestion)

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
  return navigateToQuestion({
    name: 'admin-question-edit',
    params: { id },
    state: { questionScope: scope.value },
  })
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
      void nextTick(() => {
        const field = document
          .getElementById(sidebarId)
          ?.querySelector<HTMLElement>(
            '.form-group:has(.error-text) :is([aria-invalid="true"], [role="combobox"])',
          )
        field?.focus({ preventScroll: true })
        field?.scrollIntoView({ block: 'nearest' })
      })
    }
  }
  if (errs.title) titleInput.value?.focus()
  return Object.keys(errs).length === 0
}

async function saveQuestion(action: SaveAction = 'save') {
  const nextId = nextQuestionId.value
  if (saveDisabled.value || (action === 'next' && !nextId)) return
  answerEditor.value?.flush()
  saveError.value = ''
  if (!validate()) return
  const sourcePath = route.fullPath
  const editingId = questionId.value
  const recordId = editingId ?? createdQuestionId
  const snapshot = formSnapshot.value
  const defaults = { categoryId: formData.value.categoryId, difficulty: formData.value.difficulty }
  saving.value = true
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
    savedSnapshot.value = snapshot
    updateTitle(formData.value.title)
    questionListRevision.value++
    addToast('success', '保存成功')
    if (router.currentRoute.value.fullPath !== sourcePath) return
    saving.value = false
    if (action === 'next' && nextId) {
      const failure = await switchQuestion(nextId)?.catch(() => true)
      if (failure) saveError.value = '题目已保存，打开下一道失败'
    } else if (action === 'new') {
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
      const failure = await navigateToQuestion({
        name: 'admin-question-edit',
        params: { id: createdQuestionId },
        replace: true,
      }).catch(() => true)
      if (failure) saveError.value = '题目已保存，打开编辑页失败'
    }
  } catch (e) {
    saveError.value = e instanceof Error ? e.message : '保存失败'
  } finally {
    saving.value = false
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
  gap: 14px;
}
.question-stepper {
  gap: 2px;
  padding: 2px;
  background: var(--bg-subtle);
  border-radius: var(--radius-sm);
}
.btn-secondary {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 36px;
  gap: 6px;
  padding: 0 10px;
  border: 1px solid transparent;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--text-secondary);
  font: inherit;
  font-size: var(--font-size-control);
  font-weight: 500;
  white-space: nowrap;
  cursor: pointer;
  text-decoration: none;
}
.btn-secondary:hover:not(:disabled) {
  background: var(--bg-hover);
  color: var(--accent-text);
}
.btn-secondary:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
.question-stepper button {
  min-height: 32px;
  border-radius: 6px;
  padding: 0 8px;
  font-size: var(--font-size-small);
}
.question-stepper button:hover:not(:disabled) {
  background: var(--bg-card);
  box-shadow: var(--shadow-xs);
}
.answer-settings-trigger {
  width: 36px;
  padding: 0;
}
.view-question {
  border-color: var(--border-light);
}
.save-actions {
  gap: 8px;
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
  gap: 16px;
}

.answer-editor,
.editor-title-field,
.editor-sidebar {
  background: var(--bg-card);
  border: 1px solid var(--border-light);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-xs);
}
.editor-title-field {
  padding: 10px 20px 14px;
}
.answer-editor :deep(.editor-header) {
  margin: 0;
  padding: 12px 20px;
}
.answer-editor :deep(.editor-header h2) {
  font-size: var(--font-size-title);
}
.answer-editor :deep(.editor-modes) {
  padding: 3px;
  gap: 2px;
  background: var(--bg-subtle);
  border-radius: var(--radius-sm);
}
.answer-editor :deep(.editor-modes button) {
  padding: 0 10px;
  min-height: 28px;
  border: 0;
  border-radius: 6px;
}
.answer-editor :deep(.editor-modes button[aria-pressed='true']) {
  background: var(--bg-card);
  box-shadow: var(--shadow-xs);
}
.answer-editor :deep(.source-input.md-editor:not(.md-editor-fullscreen)) {
  border: 0;
  border-radius: 0 0 var(--radius-md) var(--radius-md);
}
.answer-editor :deep(.markdown-source) {
  gap: 0;
}
.answer-editor :deep(.source-heading) {
  padding: 8px 14px 0;
}
.answer-editor :deep(.view-modes button) {
  font-size: var(--font-size-small);
  min-height: 26px;
  min-width: 52px;
  padding: 0 8px;
}
.answer-editor :deep(.editor-error),
.answer-editor :deep(.editor-status) {
  padding-inline: 16px;
}
.answer-editor {
  --visual-editor-padding-inline: clamp(14px, 2vw, 22px);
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
  min-height: 30px;
  padding: 4px 8px;
  font-size: var(--font-size-small);
  color: var(--accent-text);
  background: var(--accent-bg);
}
.editor-title-field .editor-field-heading label {
  color: var(--text-secondary);
}
.editor-title-input {
  display: block;
  field-sizing: content;
  width: 100%;
  min-width: 0;
  min-height: 1.5em;
  max-height: 26vh;
  resize: none;
  padding: 0;
  border: 0;
  outline: 0;
  background: transparent;
  color: var(--text-primary);
  font: inherit;
  font-size: clamp(18px, 1.35vw, 22px);
  font-weight: 650;
  line-height: 1.5;
  overflow-wrap: anywhere;
}
@supports not (field-sizing: content) {
  .editor-title-input {
    min-height: 3em;
    resize: vertical;
  }
}
.editor-title-input::placeholder {
  color: var(--text-muted);
  font-weight: 500;
}

.editor-title-field:has(.editor-title-input:focus),
.tag-field:focus-within,
.sidebar-input:focus,
.form-group textarea:focus {
  border-color: var(--accent);
  outline: 2px solid var(--accent-light);
  outline-offset: 1px;
}

.editor-title-field:has(.editor-title-input[aria-invalid='true']),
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
  flex: 0 0 36px;
  flex-direction: column;
  align-items: center;
}
.sidebar-toggle {
  display: grid;
  position: sticky;
  top: 14px;
  margin-top: 14px;
  place-items: center;
  width: 26px;
  height: 30px;
  padding: 0;
  border: 1px solid transparent;
  border-radius: var(--radius-sm);
  color: var(--text-muted);
  background: transparent;
  cursor: pointer;
}
.sidebar-toggle:is(:hover, :focus-visible) {
  color: var(--accent-text);
  border-color: var(--accent-light);
  background: var(--bg-card);
}
.sidebar-toggle-label {
  display: none;
}
.editor-sidebar {
  display: flex;
  position: sticky;
  top: 0;
  align-self: flex-start;
  max-height: calc(100dvh - var(--admin-header-height) - 56px);
  flex: 0 0 clamp(300px, 26%, 352px);
  min-width: 0;
  flex-direction: column;
  padding: 16px;
}
.editor-sidebar.browsing {
  gap: 14px;
}
.sidebar-config {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 16px;
  overflow-y: auto;
  margin: 12px -10px -6px;
  padding: 6px 10px;
}
.metadata-pair {
  display: grid;
  grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr);
  gap: 10px;
}
.metadata-pair :deep(.custom-select) {
  min-width: 0;
}
.sidebar-views {
  display: flex;
  padding: 4px;
  gap: 4px;
  border-radius: 10px;
  background: var(--bg-subtle);
}
.sidebar-views button {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 34px;
  padding: 4px;
  border: 1px solid transparent;
  border-radius: 7px;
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
  margin: 0;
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
  min-height: 38px;
  padding: 8px 10px;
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

.source-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 6px;
}
.source-heading .field-label {
  margin: 0;
}
.source-add {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 3px 0;
  border: 0;
  background: none;
  color: var(--accent-text);
  font: inherit;
  font-size: var(--font-size-small);
  cursor: pointer;
}
.source-add:hover {
  text-decoration: underline;
}
.source-remove {
  width: 30px;
  padding: 0;
}
.source-remove:hover:not(:disabled) {
  background: var(--danger-bg);
  color: var(--danger-text);
}

.form-group textarea {
  display: block;
  min-height: 90px;
  padding: 9px 12px;
  resize: vertical;
}

.tag-field {
  display: flex;
  min-height: 38px;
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
  min-height: 38px;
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

.position,
.save-state {
  font-size: var(--font-size-small);
  color: var(--text-secondary);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.position {
  min-width: 52px;
  text-align: center;
}
.save-state {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.save-state.dirty {
  color: var(--warning-text);
}
.save-state.dirty::before {
  content: '';
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
}
@media (max-width: 1200px) {
  .question-stepper button span {
    display: none;
  }
  .header-actions {
    gap: 8px;
  }
  .question-stepper button {
    width: 32px;
    padding: 0;
  }
  .question-stepper button:not([aria-label]) {
    width: auto;
    padding: 0 4px;
  }
  .editor-divider {
    flex-basis: 30px;
  }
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
    justify-content: center;
  }
  .sidebar-toggle {
    display: flex;
    position: static;
    width: auto;
    gap: 6px;
    padding-inline: 10px;
    margin: 0;
    background: var(--bg-card);
    border-color: var(--border-light);
  }
  .sidebar-toggle svg {
    transform: rotate(-90deg);
  }
  .sidebar-toggle-label {
    display: inline;
    font-size: var(--font-size-small);
  }
  .editor-sidebar {
    position: static;
    max-height: none;
    align-self: stretch;
    flex-basis: auto;
  }
  .editor-sidebar.browsing {
    max-height: 80dvh;
  }
  .sidebar-config {
    overflow: visible;
  }
}
@media (max-width: 940px) {
  .save-actions {
    margin-left: auto;
  }
}
@media (max-width: 560px) {
  .editor-title-field {
    padding: 10px 14px 14px;
  }
  .answer-editor :deep(.editor-header) {
    padding: 10px 14px;
  }
  .view-question span {
    display: none;
  }
  .view-question,
  .answer-settings-trigger {
    width: 30px;
    padding: 0;
    border: 0;
  }
  .header-actions,
  .save-actions {
    gap: 4px;
  }
  .save-state {
    gap: 3px;
  }
  .save-state svg {
    display: none;
  }
  .position {
    min-width: 42px;
  }
  .editor-main {
    gap: 12px;
  }
}
@media (max-width: 380px) {
  .header-actions {
    flex-wrap: wrap;
  }
  .question-stepper button[aria-label] {
    width: 26px;
  }
  .metadata-pair {
    grid-template-columns: 1fr;
  }
}
</style>
