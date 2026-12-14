<script setup lang="ts">
defineProps<{ label: string }>()
const checked = defineModel<boolean>()
</script>

<template>
  <div v-if="$slots.default" class="setting-row">
    <span>{{ label }}</span>
    <slot />
  </div>
  <button
    v-else
    type="button"
    class="setting-row"
    role="switch"
    :aria-label="label"
    :aria-checked="checked"
    @click="checked = !checked"
  >
    {{ label }}
    <span aria-hidden="true" class="switch-track"></span>
  </button>
</template>

<style scoped>
.setting-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 6px 10px;
  width: 100%;
  min-height: 44px;
  padding: 7px 0;
  border: 0;
  color: var(--text-primary);
  background: transparent;
  font: inherit;
  font-size: var(--font-size-body);
  font-weight: 500;
  text-align: start;
}
.setting-row + .setting-row {
  border-top: var(--setting-row-divider, 0);
}
button {
  cursor: pointer;
}
button:hover {
  color: var(--accent-text);
}
button:focus-visible {
  outline: 2px solid var(--accent-text);
  outline-offset: 2px;
  border-radius: 5px;
}
.switch-track {
  flex: none;
  width: 38px;
  padding: 3px;
  border-radius: 99px;
  background: var(--border-color);
  box-sizing: border-box;
}
.switch-track::before {
  content: '';
  display: block;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: var(--accent-contrast);
  box-shadow: 0 1px 3px rgb(0 0 0 / 16%);
}
[aria-checked='true'] .switch-track {
  background: var(--accent);
}
[aria-checked='true'] .switch-track::before {
  transform: translateX(16px);
}
@media (prefers-reduced-motion: no-preference) {
  .switch-track,
  .switch-track::before {
    transition:
      transform 150ms ease,
      background 150ms ease;
  }
}
</style>
