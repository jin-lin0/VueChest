<script setup lang="ts">
import { BookOpen, ChevronRight } from '@lucide/vue'
const expanded = defineModel<boolean>({ required: true })
</script>
<template>
  <button
    class="reveal-button"
    type="button"
    :aria-expanded="expanded"
    aria-controls="reference-answer"
    @click="expanded = !expanded"
  >
    <ChevronRight v-if="expanded" :size="16" aria-hidden="true" />
    <BookOpen v-else :size="16" aria-hidden="true" />
    {{ expanded ? '收起答案' : '查看参考答案' }}
  </button>
</template>
<style scoped>
.reveal-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  padding: 0 17px;
  min-height: 42px;
  border: 0;
  border-radius: 9px;
  background: var(--gradient-primary);
  color: var(--accent-contrast);
  cursor: pointer;
  font-size: var(--font-size-body);
  font-weight: 600;
}
.reveal-button[aria-expanded='true'] svg {
  transform: rotate(-90deg);
}
.reveal-button:hover {
  filter: brightness(0.94);
}
.reveal-button[aria-expanded='true'] {
  background: var(--bg-subtle);
  color: var(--text-secondary);
  min-height: 34px;
  font-size: var(--font-size-control);
  padding: 0 10px;
}
@media (max-width: 760px) {
  .reveal-button,
  .reveal-button[aria-expanded='true'] {
    min-height: 44px;
    padding: 0 12px;
  }
}
@media (max-width: 360px) {
  .reveal-button svg {
    display: none;
  }
  .reveal-button {
    padding: 0 6px;
  }
}
</style>
