<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{ text: string; keyword?: string }>()
const parts = computed(() => {
  if (!props.keyword) return [props.text]
  const term = props.keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return props.text.split(new RegExp('(' + term + ')', 'ig'))
})
</script>
<template>
  <template v-for="(part, i) in parts" :key="i">
    <mark v-if="i % 2">{{ part }}</mark>
    <template v-else>{{ part }}</template>
  </template>
</template>
<style scoped>
mark {
  color: var(--accent-text);
  background: var(--accent-bg);
  border-radius: 3px;
}
</style>
