<script setup lang="ts">
import { ChevronLeft, ChevronRight } from '@lucide/vue'

defineProps<{ collapsed: boolean; controls: string; label: string }>()
const emit = defineEmits<{ toggle: [] }>()
</script>

<template>
  <button
    class="sidebar-edge-toggle"
    type="button"
    :aria-label="label"
    :title="label"
    :aria-expanded="!collapsed"
    :aria-controls="controls"
    @click="emit('toggle')"
  >
    <ChevronRight v-if="collapsed" :size="14" aria-hidden="true" />
    <ChevronLeft v-else :size="14" aria-hidden="true" />
  </button>
</template>

<style scoped>
.sidebar-edge-toggle {
  position: absolute;
  inset-block-start: 50%;
  inset-inline-start: calc(100% - 18px);
  display: grid;
  inline-size: 36px;
  block-size: 44px;
  place-items: center;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--text-secondary);
  cursor: pointer;
  transform: translateY(-50%);
}

.sidebar-edge-toggle::before {
  position: absolute;
  inline-size: 20px;
  block-size: 32px;
  border: 1px solid var(--border-color);
  border-radius: 999px;
  background: var(--bg-card);
  box-shadow: var(--shadow-xs);
  content: '';
}

.sidebar-edge-toggle svg {
  position: relative;
}
.sidebar-edge-toggle:is(:hover, :focus-visible) {
  color: var(--accent-text);
}
.sidebar-edge-toggle:is(:hover, :focus-visible)::before {
  border-color: var(--accent-light);
  background: var(--accent-bg);
}
.sidebar-edge-toggle:focus-visible {
  outline: none;
}
.sidebar-edge-toggle:focus-visible::before {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}
</style>
