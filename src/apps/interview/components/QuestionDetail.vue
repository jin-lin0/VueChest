<script setup lang="ts">
import QuestionDifficulty from './QuestionDifficulty.vue'
import { computed, defineAsyncComponent, nextTick, ref, watch, watchPostEffect } from 'vue'
import { ArrowLeft, BookOpen, ExternalLink, Flame, PencilLine, Settings, Star } from '@lucide/vue'
import MarkdownView from '@/components/common/MarkdownViewLazy'
import { useMediaQuery } from '@/composables/useMediaQuery'
import { api } from '@/lib/request'
import type { FollowUpChat, InterviewSource, Question } from '@/types/interview'
import { practiceFor } from '../practice'
import type { useInterviewSettings } from '../settings'
import { MAX_QUESTION_HEAT, parseQuestionSourceUrl } from '../question-metadata'
import AnswerToggle from './AnswerToggle.vue'
import QuestionNavigation from './QuestionNavigation.vue'

const PracticePanel = defineAsyncComponent(() => import('./PracticePanel.vue'))
const FollowUp = defineAsyncComponent(() => import('./FollowUp.vue'))
const QuestionCodeBlock = defineAsyncComponent(
  () => import('@/components/common/QuestionCodeBlock.vue'),
)

const props = defineProps<{
  question: Question
  preferences: ReturnType<typeof useInterviewSettings>
  category: string
  label: string
  position?: string
  navigation: { previous: boolean; next: boolean; busy: boolean; finish: boolean }
  path: number[]
  favorite: boolean
  heating: boolean
  authenticated: boolean
  canEdit: boolean
}>()
const emit = defineEmits<{
  back: []
  root: []
  settings: []
  favorite: []
  heat: []
  follow: [id: number]
  move: [step: -1 | 1]
}>()
const showAnswer = defineModel<boolean>('showAnswer', { required: true })
const selectedAnswer = defineModel<string | null>('selectedAnswer', { required: true })
const chat = defineModel<FollowUpChat>('chat', { required: true })
const sources = defineModel<InterviewSource[]>('sources', { required: true })
const { settings, readOnly, contentWidth } = props.preferences
const mobile = useMediaQuery('(max-width: 760px)')
const inFollowUp = computed(() => props.path.length > 1)
const hasAnswer = computed(() => !!props.question.answer?.trim())
const answerVisible = computed(() => hasAnswer.value && (readOnly.value || showAnswer.value))
const currentPractice = computed(() => (readOnly.value ? null : practiceFor(props.question)))
const questionHeading = ref<HTMLElement | null>(null)
const reference = ref<HTMLElement | null>(null)
const editRoute = computed(() => ({
  name: 'admin-question-edit',
  params: { id: props.question.id },
}))

watchPostEffect(() => {
  // 题目切换后重置滚动位置，追问返回和直接链接使用同一套焦点处理。
  const heading = questionHeading.value
  if (!heading) return
  heading.closest('.app-main')?.scrollTo({ top: 0, behavior: 'instant' })
  heading.focus({ preventScroll: true })
})

let pendingAnswerId: number | undefined
function toggleAnswer(expanded: boolean) {
  pendingAnswerId = expanded ? props.question.id : undefined
  showAnswer.value = expanded
  if (!expanded) void nextTick(() => questionHeading.value?.scrollIntoView({ block: 'start' }))
}

// 首次加载 Markdown 时，等正文有实际高度再定位。默认展开和切题不应跳过题干。
function onAnswerMounted() {
  if (pendingAnswerId === props.question.id && mobile.value) {
    reference.value?.scrollIntoView({ block: 'start' })
  }
  pendingAnswerId = undefined
}

const showSources = computed(
  () => !readOnly.value && settings.showSources && !!props.question.sourceUrls?.length,
)
watch(
  showSources,
  async (visible, _, onCleanup) => {
    if (!visible || sources.value.length) return
    const controller = new AbortController()
    onCleanup(() => controller.abort())
    try {
      const rows = await api.get<InterviewSource[]>('/api/questions/interviews', {
        auth: false,
        signal: controller.signal,
      })
      if (!controller.signal.aborted) sources.value = rows
    } catch {
      // 面经信息不可用时，仍然可以直接访问原帖。
    }
  },
  { immediate: true },
)
const currentSources = computed(() => {
  if (!showSources.value) return []
  const related = sources.value.filter((s) => s.questions.some((q) => q.id === props.question.id))
  const links = (props.question.sourceUrls ?? []).flatMap((source) => {
    const url = parseQuestionSourceUrl(source)
    if (!url) return []
    const entry = related.find((s) => s.url === url.href || s.url === url.origin + url.pathname)
    const site =
      url.hostname === 'nowcoder.com' || url.hostname.endsWith('.nowcoder.com')
        ? '牛客原帖'
        : url.host
    const label = entry?.company
      ? [entry.company, entry.round || entry.position].filter(Boolean).join(' · ')
      : site
    return [{ href: url.href, label }]
  })
  const counts = new Map<string, number>()
  for (const { label } of links) counts.set(label, (counts.get(label) ?? 0) + 1)
  const seen = new Map<string, number>()
  return links.map(({ href, label }) => {
    if (counts.get(label) === 1) return { href, label }
    const index = (seen.get(label) ?? 0) + 1
    seen.set(label, index)
    return { href, label: label + ' ' + index }
  })
})
</script>

<template>
  <main class="detail-shell" :style="{ '--quiz-content-width': contentWidth + 'px' }">
    <header class="detail-bar">
      <div class="session-label">
        <button
          class="icon-button"
          type="button"
          :aria-label="inFollowUp ? '返回上一级' : '返回题库'"
          :title="inFollowUp ? '返回上一级' : '返回题库'"
          @click="emit('back')"
        >
          <ArrowLeft :size="18" aria-hidden="true" />
        </button>
        <span class="session-name">{{ inFollowUp ? '面试追问' : label }}</span>
        <span v-if="inFollowUp" class="position">第 {{ path.length - 1 }} 层</span>
        <span v-else-if="position && mobile" class="position">{{ position }}</span>
        <button v-if="path.length > 2" type="button" class="return-root" @click="emit('root')">
          回到原题
        </button>
      </div>
      <QuestionNavigation
        v-if="!mobile && !inFollowUp"
        v-bind="navigation"
        @move="emit('move', $event)"
        @finish="emit('back')"
      >
        <span v-if="position" class="position">{{ position }}</span>
      </QuestionNavigation>
      <div class="detail-actions">
        <button
          v-if="!readOnly"
          type="button"
          class="icon-button detail-favorite"
          :aria-pressed="favorite"
          :aria-label="favorite ? '取消收藏' : '收藏'"
          :title="favorite ? '取消收藏' : '收藏'"
          @click="emit('favorite')"
        >
          <Star :size="18" aria-hidden="true" />
        </button>
        <RouterLink
          v-if="!readOnly && canEdit && hasAnswer"
          class="icon-button detail-edit"
          :to="editRoute"
          aria-label="编辑题目"
          title="编辑题目"
        >
          <PencilLine :size="18" aria-hidden="true" />
        </RouterLink>
        <button
          class="icon-button"
          type="button"
          aria-label="题库设置"
          title="题库设置"
          aria-haspopup="dialog"
          @click="emit('settings')"
        >
          <Settings :size="18" aria-hidden="true" />
        </button>
      </div>
    </header>
    <article :key="question.id" class="detail-card">
      <div v-if="!readOnly && settings.showMeta" class="detail-meta">
        <span>{{ category }}</span>
        <QuestionDifficulty :difficulty="question.difficulty" />
        <button
          v-if="authenticated"
          type="button"
          class="question-heat"
          :aria-label="'加热度，当前热度 ' + question.heat"
          title="加热度 +1"
          :disabled="heating || question.heat >= MAX_QUESTION_HEAT"
          @click="emit('heat')"
        >
          <Flame :size="15" aria-hidden="true" /> {{ question.heat || '加热度' }}
        </button>
        <span v-else-if="question.heat" class="question-heat"
          ><Flame :size="15" aria-hidden="true" /> 热度 {{ question.heat }}</span
        >
      </div>
      <h1 ref="questionHeading" tabindex="-1">{{ question.title }}</h1>
      <QuestionCodeBlock
        v-if="question.codeSnippet && question.codeSnippet.source !== currentPractice?.starter"
        class="question-code"
        :snippet="question.codeSnippet"
      />

      <div v-if="question.options?.length" class="options-section">
        <component
          :is="readOnly ? 'div' : 'button'"
          v-for="(option, index) in question.options"
          :key="option"
          class="option-item"
          :class="{ selected: !readOnly && selectedAnswer === option }"
          :aria-pressed="readOnly ? undefined : selectedAnswer === option"
          :type="readOnly ? undefined : 'button'"
          @click="!readOnly && (selectedAnswer = option)"
        >
          <span>{{ String.fromCharCode(65 + index) }}</span>
          {{ option }}
        </component>
      </div>

      <PracticePanel
        v-if="currentPractice"
        :question-id="question.id"
        :practice="currentPractice"
      />

      <div v-if="!hasAnswer" class="empty-answer">
        <BookOpen :size="16" aria-hidden="true" />暂无答案
        <RouterLink v-if="!readOnly && canEdit" :to="editRoute">补充答案</RouterLink>
      </div>
      <div v-else id="reference-answer" ref="reference">
        <div v-if="answerVisible || !mobile || inFollowUp" class="answer-toolbar">
          <h2 v-if="answerVisible" id="reference-answer-title">
            <BookOpen :size="18" aria-hidden="true" />参考答案
          </h2>
          <AnswerToggle v-if="!readOnly && (!mobile || inFollowUp)" v-model="showAnswer" />
        </div>
        <section
          v-if="answerVisible"
          class="answer-section"
          aria-labelledby="reference-answer-title"
        >
          <MarkdownView :content="question.answer" @vue:mounted="onAnswerMounted" />
        </section>
      </div>
      <div
        v-if="
          !readOnly && settings.showAnalysis && question.analysis && (answerVisible || !hasAnswer)
        "
        class="analysis-section"
      >
        <h3>答题解析</h3>
        <p>{{ question.analysis }}</p>
      </div>
      <FollowUp
        v-if="!readOnly && settings.showFollowUps"
        v-model="chat"
        :question="question"
        :path="path"
        :busy="navigation.busy"
        @open="emit('follow', $event)"
      />
      <footer v-if="currentSources.length" class="question-sources">
        <h2>面试来源</h2>
        <a
          v-for="source in currentSources"
          :key="source.href"
          :href="source.href"
          :title="source.href"
          target="_blank"
          rel="noopener noreferrer"
        >
          {{ source.label }}
          <ExternalLink :size="13" aria-hidden="true" />
        </a>
      </footer>
    </article>
    <QuestionNavigation
      v-if="mobile && !inFollowUp"
      v-bind="navigation"
      @move="emit('move', $event)"
      @finish="emit('back')"
    >
      <AnswerToggle
        v-if="hasAnswer && !readOnly"
        :model-value="showAnswer"
        @update:model-value="toggleAnswer"
      />
    </QuestionNavigation>
  </main>
</template>
<style scoped src="./question-detail.css"></style>
