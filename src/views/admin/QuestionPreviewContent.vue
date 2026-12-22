<script setup lang="ts">
import { defineAsyncComponent } from 'vue'
import MarkdownView from '@/components/common/MarkdownViewLazy'
import type { Question } from '@/types/interview'
import { parseQuestionSourceUrl } from '@/apps/interview/question-metadata'
const QuestionCodeBlock = defineAsyncComponent(
  () => import('@/components/common/QuestionCodeBlock.vue'),
)
defineProps<{ question: Question; details?: boolean }>()
</script>
<template>
  <div class="content">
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

    <template v-if="details">
      <template v-if="question.followUps?.length">
        <h4>面试追问</h4>
        <ol>
          <li v-for="item in question.followUps" :key="item.id">{{ item.title }}</li>
        </ol>
      </template>
      <template v-if="question.sourceUrls?.length">
        <h4>原始面试链接</h4>
        <div v-for="url in question.sourceUrls" :key="url">
          <a
            v-if="parseQuestionSourceUrl(url)"
            :href="url"
            target="_blank"
            rel="noopener noreferrer"
            >{{ url }}</a
          >
          <span v-else>{{ url }}</span>
        </div>
      </template>
    </template>
  </div>
</template>
<style scoped>
.content {
  min-width: 0;
  line-height: 1.7;
  overflow-wrap: anywhere;
}
a {
  color: var(--accent-text);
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
.content :deep(.markdown-body) {
  font-size: var(--font-size-control);
}
.content :deep(.markdown-body + .markdown-body) {
  margin-top: 10px;
}
.content :deep(.markdown-body > :first-child) {
  margin-top: 0;
}
.content :deep(pre) {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
</style>
