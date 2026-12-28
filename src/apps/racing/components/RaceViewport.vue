<script setup lang="ts">
import { provide, ref } from 'vue'
import { raceLandscapeKey, useRaceLandscape } from '../composables/useRaceLandscape'

const root = ref<HTMLElement>()
const display = useRaceLandscape(root)
provide(raceLandscapeKey, display)
</script>

<template>
  <div ref="root" class="racing-game" :class="{ 'landscape-mode': display.enabled.value }">
    <div class="race-surface"><slot /></div>
  </div>
</template>

<style scoped>
.racing-game {
  --safe-top: env(safe-area-inset-top, 0px);
  --safe-right: env(safe-area-inset-right, 0px);
  --safe-bottom: env(safe-area-inset-bottom, 0px);
  --safe-left: env(safe-area-inset-left, 0px);
  --race-safe: var(--safe-top) var(--safe-right) var(--safe-bottom) var(--safe-left);
  position: fixed;
  inset: 0;
  height: 100dvh;
  overflow: hidden;
  overscroll-behavior: none;
  background: #070e19;
}
.race-surface {
  position: absolute;
  inset: 0;
  container: race / size;
  overflow: hidden;
}
@media (orientation: portrait) {
  .landscape-mode {
    --safe-top: env(safe-area-inset-right, 0px);
    --safe-right: env(safe-area-inset-bottom, 0px);
    --safe-bottom: env(safe-area-inset-left, 0px);
    --safe-left: env(safe-area-inset-top, 0px);
  }
  /* 模态框位于浏览器顶层，不随父级变换，需同步旋转。 */
  .landscape-mode .race-surface,
  .landscape-mode :deep(dialog) {
    inset: 0 auto auto 100%;
    width: 100dvh;
    height: 100dvw;
    transform-origin: top left;
    transform: rotate(90deg);
  }
}
</style>
