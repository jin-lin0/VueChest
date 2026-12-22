<script setup lang="ts">
import type { Difficulty } from '@/types/interview'
defineProps<{ difficulty: Difficulty }>()
const labels = { easy: '简单', medium: '中等', hard: '困难' }
</script>
<template>
  <span class="difficulty-pill" :class="difficulty">{{ labels[difficulty] ?? difficulty }}</span>
</template>
<style scoped>
.difficulty-pill {
  font-size: var(--font-size-small);
  padding: 1px 7px;
  border-radius: 6px;
  background: var(--bg-subtle);
  line-height: 1.55;
  font-weight: 650;
  white-space: nowrap;
}

.difficulty-pill.easy {
  background: var(--success-bg);
  color: var(--success-text);
}

.difficulty-pill.medium {
  background: var(--warning-bg);
  color: var(--warning-text);
}

.difficulty-pill.hard {
  background: var(--danger-bg);
  color: var(--danger-text);
}
</style>
