<script setup lang="ts">
import { computed } from 'vue'
import { highlightCode } from '@/lib/markdown'
import type { QuestionCodeSnippet } from '@/types/interview'

const props = defineProps<{ snippet: QuestionCodeSnippet; label?: string }>()
const highlighted = computed(() => highlightCode(props.snippet.source, props.snippet.language))
</script>

<template>
  <div class="markdown-body">
    <pre
      tabindex="0"
      role="region"
      :aria-label="label ?? '题目代码'"
    ><code class="markdown-code" v-html="highlighted"></code></pre>
  </div>
</template>

<style scoped>
.markdown-body pre {
  margin: 0;
  white-space: pre;
  tab-size: 4;
}

.markdown-body pre code {
  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
}
</style>
