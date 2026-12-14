<script setup lang="ts" generic="T extends string | number">
import type { Component } from 'vue'

defineProps<{
  label: string
  options: readonly { value: T; label: string; icon?: Component }[]
  prominent?: boolean
}>()
const value = defineModel<T>({ required: true })
</script>

<template>
  <div class="choices" :class="{ prominent }" role="group" :aria-label="label">
    <button
      v-for="option in options"
      :key="option.value"
      type="button"
      :aria-pressed="value === option.value"
      @click="value = option.value"
    >
      <component :is="option.icon" v-if="option.icon" :size="18" aria-hidden="true" />
      {{ option.label }}
    </button>
  </div>
</template>

<style scoped>
.choices {
  display: grid;
  grid-auto-columns: 1fr;
  grid-auto-flow: column;
  gap: 2px;
  padding: 3px;
  border-radius: 9px;
  background: var(--bg-subtle);
}
button {
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 8px;
  padding: 0 8px;
  min-width: 52px;
  min-height: 28px;
  border: 1px solid transparent;
  border-radius: 6px;
  background: transparent;
  color: var(--text-secondary);
  cursor: pointer;
  font: inherit;
  font-size: var(--font-size-small);
  font-weight: 550;
}
button:hover {
  color: var(--accent-text);
}
button[aria-pressed='true'] {
  background: var(--bg-card);
  color: var(--accent-text);
  box-shadow: var(--shadow-sm);
}
button:focus-visible {
  outline: 2px solid var(--accent-text);
}
.prominent {
  background: transparent;
  padding: 0;
  gap: 12px;
}
.prominent button {
  min-height: 46px;
  font-size: var(--font-size-body);
  border-radius: 10px;
  border-color: var(--border-color);
}
.prominent button[aria-pressed='true'] {
  background: var(--accent-bg);
  border-color: var(--accent);
  box-shadow: var(--shadow-brand-sm);
}
@media (max-width: 360px) {
  .choices:not(.prominent) button {
    min-width: 42px;
    padding-inline: 4px;
  }
}
</style>
