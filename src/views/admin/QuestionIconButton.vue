<template>
  <button
    class="icon-button"
    :class="variant"
    :type="type"
    :aria-label="label"
    :aria-busy="busy || undefined"
    :title="hint || label"
  >
    <LoaderCircle v-if="busy" class="icon-spinner" :size="18" aria-hidden="true" />
    <slot v-else />
  </button>
</template>

<script setup lang="ts">
import { LoaderCircle } from '@lucide/vue'

withDefaults(
  defineProps<{
    label: string
    hint?: string
    type?: 'button' | 'submit'
    variant?: 'neutral' | 'primary' | 'quiet' | 'danger'
    busy?: boolean
  }>(),
  { type: 'button', variant: 'neutral' },
)
</script>

<style scoped>
.icon-button {
  display: inline-grid;
  place-items: center;
  flex: none;
  width: var(--question-icon-size, 38px);
  height: var(--question-icon-size, 38px);
  padding: 0;
  border: 1px solid var(--border-color);
  border-radius: var(--radius-sm);
  background: var(--bg-card);
  color: var(--text-secondary);
  cursor: pointer;
  transition:
    background-color var(--transition-fast),
    border-color var(--transition-fast),
    color var(--transition-fast);
}

.icon-button:not(:disabled):hover {
  border-color: color-mix(in srgb, var(--border-color) 55%, var(--text-muted));
  background: var(--bg-hover);
  color: var(--text-primary);
}

.icon-button.primary {
  border-color: transparent;
  background: var(--accent-bg);
  color: var(--accent-text);
}

.icon-button.primary:not(:disabled):hover {
  border-color: var(--accent);
  background: var(--accent-bg);
  color: var(--accent-text);
}

.icon-button.quiet,
.icon-button.danger {
  border-color: transparent;
  background: transparent;
}

.icon-button.danger:not(:disabled):hover {
  border-color: transparent;
  background: var(--danger-bg);
  color: var(--danger-text);
}

.icon-button:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

.icon-button:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.icon-button[aria-busy='true'] {
  opacity: 0.8;
}

.icon-spinner {
  animation: vc-spin 0.75s linear infinite;
}

@media (prefers-reduced-motion: reduce) {
  .icon-spinner {
    animation: none;
  }
}
</style>
