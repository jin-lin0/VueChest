<script setup lang="ts">
import { computed } from 'vue'
import { Pin } from '@lucide/vue'
import { usePins } from '../composables/usePins'

const props = defineProps<{ itemId: string; name: string }>()
const pins = usePins()
const pinned = computed(() => pins.has(props.itemId))
const label = computed(() => (pinned.value ? '取消置顶' : '置顶到侧栏'))
</script>

<template>
  <button
    type="button"
    :aria-label="label + ' ' + name"
    :title="label"
    :aria-pressed="pinned"
    @click.stop="pins.toggle(itemId)"
  >
    <Pin :size="15" :fill="pinned ? 'currentColor' : 'none'" />
  </button>
</template>

<style scoped>
button[aria-pressed='true'] {
  color: var(--accent-text);
}
</style>
