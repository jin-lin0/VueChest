<script setup lang="ts">
import { ref } from 'vue'
import { Ellipsis } from '@lucide/vue'
import Popover from '@/components/common/Popover.vue'

defineProps<{ label: string }>()
const open = ref(false)
const trigger = ref<HTMLButtonElement>()
function close() {
  open.value = false
  trigger.value?.focus({ preventScroll: true })
}
function onAction(event: MouseEvent) {
  if (event.target instanceof Element && event.target.closest('button')) close()
}
</script>
<template>
  <Popover v-model:open="open">
    <template #trigger="{ toggle }">
      <button
        ref="trigger"
        type="button"
        class="trigger"
        :aria-expanded="open"
        :aria-label="label"
        :title="label"
        @click="toggle"
      >
        <slot name="icon"><Ellipsis :size="18" /></slot>
      </button>
    </template>
    <div
      class="menu"
      role="group"
      :aria-label="label"
      @click="onAction"
      @keydown.esc.prevent="close"
    >
      <slot />
    </div>
  </Popover>
</template>
<style scoped>
.trigger,
.menu :deep(button) {
  display: flex;
  gap: 9px;
  align-items: center;
  padding: 0 8px;
  min-height: 34px;
  border: 0;
  border-radius: var(--radius-sm);
  background: none;
  color: var(--text-secondary);
  font: inherit;
  white-space: nowrap;
  cursor: pointer;
}
.trigger:hover,
.trigger[aria-expanded='true'] {
  color: var(--accent-text);
  background: var(--accent-bg);
}
.menu {
  width: max-content;
  min-width: 178px;
  padding: 5px;
  background: var(--bg-elevated);
  border: 1px solid var(--border-light);
  box-shadow: var(--shadow-lg);
  border-radius: var(--radius-md);
  font-size: var(--font-size-control);
}
.menu :deep(button) {
  padding-inline: 10px;
  min-height: 36px;
  width: 100%;
}
.menu :deep(button:enabled:hover) {
  background: var(--bg-hover);
}
.menu :deep(button:disabled) {
  opacity: 0.45;
  cursor: default;
}
.menu :deep(.danger) {
  color: var(--danger-text);
}
.menu :deep(hr) {
  margin: 4px 6px;
  border: 0;
  border-top: 1px solid var(--border-light);
}
</style>
