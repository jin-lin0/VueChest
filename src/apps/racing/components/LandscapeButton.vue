<script setup lang="ts">
import { inject } from 'vue'
import { Maximize, Minimize } from '@lucide/vue'
import { raceLandscapeKey } from '../composables/useRaceLandscape'

defineProps<{ labeled?: boolean }>()
const display = inject(raceLandscapeKey, null)
</script>

<template>
  <button
    v-if="display"
    type="button"
    class="race-icon landscape-toggle"
    :class="{ labeled }"
    :aria-pressed="display.enabled.value"
    :aria-label="display.enabled.value ? '退出横屏' : '开启横屏'"
    :title="display.enabled.value ? '退出横屏' : '开启横屏'"
    @click="display.toggle"
  >
    <Minimize v-if="display.enabled.value" :size="18" />
    <Maximize v-else :size="18" />
    <span v-if="labeled">横屏</span>
  </button>
</template>

<style scoped>
.landscape-toggle.labeled {
  width: auto;
  gap: 5px;
  padding-inline: 10px;
  font-size: var(--font-size-control);
}
.landscape-toggle[aria-pressed='true'] {
  color: var(--race-lime);
  border-color: #d2fc4159;
}
@media (min-width: 900px) and (min-height: 600px) and (pointer: fine) {
  .landscape-toggle[aria-pressed='false'] {
    display: none;
  }
}
@container race (max-width: 430px) {
  .labeled svg {
    display: none;
  }
  .landscape-toggle.labeled {
    padding-inline: 6px;
    font-size: var(--font-size-meta);
  }
}
</style>
