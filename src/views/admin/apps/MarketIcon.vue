<script setup lang="ts">
import { LayoutGrid } from '@lucide/vue'
defineProps<{ icon?: string | null }>()
</script>
<template>
  <span class="admin-entity-icon market-icon" aria-hidden="true">
    <template v-if="icon && !/^https?:\/\//i.test(icon)">{{ icon }}</template>
    <template v-else>
      <LayoutGrid :size="18" />
      <img
        v-if="icon"
        :key="icon"
        :src="icon"
        alt=""
        loading="lazy"
        referrerpolicy="no-referrer"
        @error="($event.target as HTMLImageElement).hidden = true"
      />
    </template>
  </span>
</template>
<style scoped>
.market-icon {
  position: relative;
  width: 40px;
  height: 40px;
  border: 1px solid var(--border-light);
  border-radius: 10px;
  background: var(--bg-subtle);
  font-size: var(--font-size-4xl);
  line-height: 1;
}
img {
  position: absolute;
  inset: 0;
  background: var(--bg-card);
}
img[hidden] {
  display: none;
}
</style>
