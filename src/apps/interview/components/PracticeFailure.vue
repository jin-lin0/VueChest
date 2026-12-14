<script setup lang="ts">
import { ref, watch } from 'vue'
import QuestionCodeBlock from '@/components/common/QuestionCodeBlock.vue'
import type { PracticeTest } from '@/types/interview'
import { formatFailureCode } from '../practice-preview'

const props = defineProps<{ test: PracticeTest; actual: string }>()
const call = ref('')
watch(
  () => props.test.expression,
  async (source, _, onCleanup) => {
    let stale = false
    onCleanup(() => {
      stale = true
    })
    call.value = source
    const formatted = await formatFailureCode(source)
    if (!stale) call.value = formatted
  },
  { immediate: true },
)
</script>

<template>
  <div class="failure">
    <div class="call">
      <span>调用</span>
      <QuestionCodeBlock label="调用" :snippet="{ source: call, language: 'javascript' }" />
    </div>
    <div>
      <span>期望结果</span>
      <QuestionCodeBlock label="期望结果" :snippet="{ source: test.expected, language: 'json' }" />
    </div>
    <div>
      <span>实际结果</span>
      <QuestionCodeBlock label="实际结果" :snippet="{ source: actual, language: 'javascript' }" />
    </div>
  </div>
</template>

<style scoped>
.failure {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  margin-top: 10px;
  border-radius: var(--radius-md);
  background: #0d1117;
  gap: 1px;
  overflow: hidden;
}
.failure > div {
  padding: 12px 16px;
  box-shadow: 0 0 0 1px #30363d;
}
.call {
  grid-column: 1/-1;
}
.failure span {
  display: block;
  font-size: var(--font-size-small);
  color: #aab6c5;
  margin-bottom: 6px;
}
.failure :deep(pre) {
  border: 0;
  padding: 0;
  border-radius: 0;
  max-height: 240px;
  overflow: auto;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.failure :deep(pre code.markdown-code) {
  font-size: var(--font-size-control);
  line-height: 1.65;
}
@container (max-width: 480px) {
  .failure {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
