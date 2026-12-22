<script setup lang="ts">
import type { HomeBackground } from '@/lib/workspace-appearance'

// 在底色层读取透明度，调整时无需更新应用网格和卡片内容。
defineProps<{ background: HomeBackground }>()
</script>

<template>
  <span
    class="card-surface"
    aria-hidden="true"
    :style="{ opacity: background.opacity / 100 }"
  ></span>
</template>

<style scoped>
.card-surface {
  position: absolute;
  inset: 0;
  z-index: -1;
  pointer-events: none;
  background: var(--bg-card);
  border-radius: inherit;
}
</style>
