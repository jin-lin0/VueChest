<script setup lang="ts">
import { defineAsyncComponent, onBeforeUnmount, ref, shallowRef } from 'vue'
import { ArrowLeft, Check, Plus } from '@lucide/vue'
import MarkdownView from '@/components/common/MarkdownViewLazy'
import { api } from '@/lib/request'
import type { Question, QuestionLink } from '@/types/interview'
import AdminIconButton from './AdminIconButton.vue'

const QuestionCodeBlock = defineAsyncComponent(
  () => import('@/components/common/QuestionCodeBlock.vue'),
)
const props = defineProps<{
  item: QuestionLink | Question
  linked: boolean
  full: boolean
}>()
const emit = defineEmits<{ back: []; add: [item: QuestionLink] }>()
const backButton = ref<HTMLButtonElement>()
const question = shallowRef('answer' in props.item ? props.item : null)
const failed = ref(false)
const controller = new AbortController()

async function load() {
  failed.value = false
  try {
    question.value = await api.get<Question>(`/api/questions/${props.item.id}`, {
      auth: false,
      signal: controller.signal,
    })
  } catch {
    if (!controller.signal.aborted) failed.value = true
  }
}

if (!question.value) void load()
onBeforeUnmount(() => controller.abort())
defineExpose({ focus: () => backButton.value?.focus({ preventScroll: true }) })
</script>

<template>
  <section class="preview" aria-label="追问题目预览">
    <header>
      <button ref="backButton" type="button" @click="emit('back')">
        <ArrowLeft :size="16" />返回列表
      </button>
      <span v-if="linked" class="linked"><Check :size="15" />已关联</span>
      <AdminIconButton
        v-else
        variant="primary"
        label="添加当前追问"
        :disabled="full || !question"
        @click="emit('add', { id: item.id, title: item.title })"
      >
        <Plus :size="17" />
      </AdminIconButton>
    </header>
    <article tabindex="0" :aria-label="item.title">
      <h3>{{ item.title }}</h3>
      <template v-if="question">
        <QuestionCodeBlock v-if="question.codeSnippet" :snippet="question.codeSnippet" />
        <QuestionCodeBlock
          v-if="
            question.practice?.starter && question.practice.starter !== question.codeSnippet?.source
          "
          label="初始代码"
          :snippet="{ source: question.practice.starter, language: 'javascript' }"
        />
        <ol v-if="question.options?.length" type="A">
          <li v-for="(option, index) in question.options" :key="index">{{ option }}</li>
        </ol>
        <h4>参考答案</h4>
        <MarkdownView :content="question.answer" />
        <template v-if="question.analysis">
          <h4>解析</h4>
          <p>{{ question.analysis }}</p>
        </template>
      </template>
      <p v-else-if="failed" role="alert">
        题目加载失败 <button type="button" @click="load">重试</button>
      </p>
      <p v-else role="status">加载中…</p>
    </article>
  </section>
</template>

<style scoped>
.preview {
  --admin-icon-size: 32px;
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  border-left: 1px solid var(--border-light);
}
header,
button,
.linked {
  display: flex;
  align-items: center;
  gap: 6px;
}
header {
  justify-content: space-between;
  padding: 14px 20px 0;
}
button {
  color: var(--text-secondary);
  border: none;
  background: none;
  font: inherit;
  padding: 0;
  min-height: 32px;
  cursor: pointer;
}
button:hover,
.linked {
  color: var(--accent-text);
}
.linked {
  font-size: var(--font-size-small);
}
article {
  padding: 12px 20px 20px;
  overflow: auto;
  line-height: 1.65;
  overflow-wrap: anywhere;
}
button:focus-visible,
article:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: -2px;
}
h3 {
  font-size: var(--font-size-body-lg);
  line-height: 1.5;
  margin: 0 0 12px;
}
h4 {
  font-size: var(--font-size-control);
  margin: 16px 0 8px;
  border-top: 1px solid var(--border-light);
  padding-top: 14px;
}
ol {
  padding-left: 22px;
}
p {
  margin: 0;
  white-space: pre-wrap;
}
[role='alert'] {
  display: flex;
  align-items: center;
  gap: 12px;
}
article :deep(.markdown-body) {
  font-size: var(--font-size-control);
}
article :deep(.markdown-body + .markdown-body) {
  margin-top: 10px;
}
article :deep(.markdown-body > :first-child) {
  margin-top: 0;
}
article :deep(pre) {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
@media (max-width: 700px) {
  .preview {
    border: 0;
  }
  header {
    padding: 10px 14px 0;
  }
  article {
    padding: 10px 14px 16px;
  }
}
</style>
