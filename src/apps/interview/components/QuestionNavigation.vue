<script setup lang="ts">
import { ChevronLeft, ChevronRight } from '@lucide/vue'
defineProps<{ previous: boolean; next: boolean; busy: boolean; finish: boolean }>()
defineEmits<{ move: [step: -1 | 1]; finish: [] }>()
</script>

<template>
  <nav class="question-navigation" aria-label="练习题目导航" :aria-busy="busy">
    <button type="button" :disabled="!previous || busy" @click="$emit('move', -1)">
      <ChevronLeft :size="17" aria-hidden="true" />上一题
    </button>
    <slot />
    <button v-if="finish" type="button" :disabled="busy" @click="$emit('finish')">完成练习</button>
    <button v-else type="button" :disabled="!next || busy" @click="$emit('move', 1)">
      下一题<ChevronRight :size="17" aria-hidden="true" />
    </button>
  </nav>
</template>
<style scoped>
.question-navigation {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 3px;
  border: 1px solid var(--border-light);
  border-radius: 11px;
  background: var(--bg-card);
  box-shadow: var(--shadow-xs);
}
button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 2px;
  padding: 0 8px;
  min-height: 34px;
  font-size: var(--font-size-control);
  font-weight: 600;
  background: none;
  border: 0;
  border-radius: 8px;
  color: var(--text-primary);
  cursor: pointer;
  white-space: nowrap;
}
button:hover:not(:disabled) {
  color: var(--accent-text);
  background: var(--accent-bg);
}
button:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
@media (max-width: 760px) {
  .question-navigation {
    position: sticky;
    z-index: 3;
    bottom: 0;
    justify-content: space-between;
    margin: auto -12px 0;
    padding: 10px 12px max(10px, env(safe-area-inset-bottom));
    border-radius: 0;
    border-width: 1px 0 0;
    gap: 4px;
  }
  button {
    min-height: 44px;
    padding-inline: 4px;
  }
}
</style>
