<script lang="ts">
import { computed, ref } from 'vue'
import {
  BookOpenText,
  Braces,
  Captions,
  CarFront,
  ChartNoAxesCombined,
  CodeXml,
  Gamepad2,
  LayoutGrid,
  Music,
  Piano,
  Rocket,
  Sparkles,
  Worm,
  type LucideIcon,
} from '@lucide/vue'

// 按应用标识配色，切换工作区或重新排序时图标不变。市场应用沿用作者提供的图标。
const tiles: Record<string, [LucideIcon, string, string]> = {
  'builtin:18': [Gamepad2, '#a18aff', '#6846e6'],
  'builtin:17': [Rocket, '#818cf8', '#4f46be'],
  'builtin:16': [Piano, '#e18ed2', '#ad3ada'],
  'builtin:14': [Captions, '#ff97b5', '#f14d87'],
  'builtin:13': [Worm, '#a0d74b', '#1e9e68'],
  'builtin:15': [CodeXml, '#5bb9ff', '#3065ec'],
  'builtin:12': [BookOpenText, '#ffbf62', '#f47a2b'],
  'builtin:11': [CarFront, '#ff9181', '#dc3657'],
  'builtin:9': [ChartNoAxesCombined, '#38d4ac', '#039779'],
  'builtin:10': [Music, '#ff858a', '#e63656'],
  'builtin:8': [Sparkles, '#76a1ff', '#8b45eb'],
  'builtin:1': [Braces, '#4bd5e7', '#0787bc'],
}
</script>

<script setup lang="ts">
const props = defineProps<{ appKey?: string; icon?: string | null; size?: number }>()
const failed = ref('')
const tile = computed(() => (props.appKey ? tiles[props.appKey] : undefined))
const image = computed(() => props.icon && /^https?:\/\//i.test(props.icon))
const hue = computed(() => {
  const seed = props.appKey || props.icon || ''
  let value = 0
  for (const char of seed) value = (value * 31 + char.charCodeAt(0)) % 360
  return (value * 137) % 360
})
</script>

<template>
  <span
    class="vc-app-icon"
    :class="{ illustrated: tile }"
    :style="{
      '--icon-size': size ? size + 'px' : undefined,
      '--start': tile?.[1],
      '--end': tile?.[2],
      '--hue': hue,
    }"
    aria-hidden="true"
  >
    <component v-if="tile" :is="tile[0]" :stroke-width="2.1" />
    <img
      v-else-if="image && icon && failed !== icon"
      :src="icon"
      loading="lazy"
      alt=""
      referrerpolicy="no-referrer"
      @error="failed = icon"
    />
    <LayoutGrid v-else-if="image || !icon" :size="20" />
    <template v-else>{{ icon }}</template>
  </span>
</template>

<style scoped>
.vc-app-icon {
  display: inline-grid;
  vertical-align: middle;
  place-items: center;
  flex: none;
  width: var(--icon-size, 56px);
  height: var(--icon-size, 56px);
  overflow: hidden;
  border-radius: 28%;
  background:
    linear-gradient(145deg, hsla(var(--hue), 85%, 68%, 0.09), hsla(var(--hue), 85%, 68%, 0.24)),
    var(--bg-card);
  color: var(--text-muted);
  font-size: calc(var(--icon-size, var(--font-size-9xl)) * 0.58);
  line-height: 1;
}
img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.illustrated {
  color: var(--text-inverse);
  background:
    radial-gradient(ellipse at 5% 0%, #ffffff32, transparent 62%),
    linear-gradient(145deg, var(--start), var(--end) 90%);
  box-shadow:
    inset 0 1px 1px #ffffff57,
    inset 0 -1px 2px #17204d12,
    0 5px 10px -4px color-mix(in srgb, var(--end) 44%, transparent);
}
.illustrated svg {
  width: 56%;
  height: 56%;
  filter: drop-shadow(0 1px 1px #17204d14);
}
</style>
