<script setup lang="ts">
import { computed } from 'vue'
import { RotateCcw } from '@lucide/vue'
import { visibilityLabels, type Visibility } from '@/docs/access'
import {
  defaultVisibilityColors,
  titlePalette,
  type VisibilityColors,
} from '@/docs/visibilityColors'

const props = defineProps<{ levels: Visibility[] }>()
const colors = defineModel<VisibilityColors>({ required: true })
const canReset = computed(() =>
  props.levels.some((level) => colors.value[level] !== defaultVisibilityColors[level]),
)

function reset() {
  const next = { ...colors.value }
  for (const level of props.levels) next[level] = defaultVisibilityColors[level]
  colors.value = next
}
</script>

<template>
  <section class="color-settings" aria-label="目录权限配色">
    <div
      v-for="level in levels"
      :key="level"
      class="color-row"
      role="group"
      :aria-label="visibilityLabels[level]"
    >
      <span class="preview" :style="{ color: titlePalette[colors[level]].color }">{{
        visibilityLabels[level]
      }}</span>
      <div class="swatches">
        <button
          v-for="(option, key) in titlePalette"
          :key="key"
          type="button"
          :style="{ color: option.color }"
          :aria-label="visibilityLabels[level] + ' · ' + option.label"
          :title="option.label"
          :aria-pressed="colors[level] === key"
          @click="colors = { ...colors, [level]: key }"
        />
      </div>
    </div>
    <button class="reset-colors" type="button" :disabled="!canReset" @click="reset">
      <RotateCcw :size="13" aria-hidden="true" />恢复默认配色
    </button>
  </section>
</template>

<style scoped>
.color-settings {
  display: grid;
  gap: 4px;
  margin-bottom: 8px;
  padding: 10px 12px;
  border-radius: 10px;
  background: var(--bg-subtle);
  font-size: var(--font-size-small);
}
.color-row,
.swatches,
.reset-colors {
  display: flex;
  align-items: center;
}
.color-row {
  justify-content: space-between;
  gap: 4px;
  flex-wrap: wrap;
}
.preview {
  font-weight: 600;
}
.swatches {
  justify-content: space-between;
  width: min(220px, 100%);
}
button {
  border: 0;
  background: transparent;
  padding: 0;
  cursor: pointer;
  font: inherit;
}
.swatches button {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border-radius: 50%;
}
.swatches button::before {
  content: '';
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: currentColor;
}
.swatches button[aria-pressed='true']::before {
  outline: 2px solid currentColor;
  outline-offset: 2px;
}
.swatches button:hover {
  background: var(--bg-card);
}
button:focus-visible {
  outline: 2px solid var(--accent-text);
  outline-offset: 1px;
}
.reset-colors {
  justify-self: end;
  gap: 5px;
  min-height: 28px;
  color: var(--accent-text);
}
.reset-colors:disabled {
  color: var(--text-muted);
  cursor: default;
}
</style>
