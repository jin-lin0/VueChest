<script setup lang="ts">
import { ref, shallowRef, useId, useTemplateRef, watch } from 'vue'
import { GripVertical } from '@lucide/vue'

const props = withDefaults(
  defineProps<{
    label: string
    mode?: 'left' | 'split' | 'right'
    min?: number
    max?: number
  }>(),
  { mode: 'split', min: 35, max: 65 },
)

const container = useTemplateRef('container')
const leftId = useId()
const ratio = ref(50)
const drag = shallowRef<{ pointerId: number; x: number; ratio: number; width: number }>()

function resize(value: number) {
  ratio.value = Math.max(props.min, Math.min(props.max, value))
}

function start(event: PointerEvent) {
  if (event.button !== 0 || !event.isPrimary || !container.value || drag.value) return
  const handle = event.currentTarget as HTMLElement
  // 固定按下时的可分配宽度，拖动中不再测量随分栏移动的手柄。
  const width = container.value.clientWidth - handle.offsetWidth
  if (width <= 0) return
  handle.setPointerCapture(event.pointerId)
  drag.value = { pointerId: event.pointerId, x: event.clientX, ratio: ratio.value, width }
}

function move(event: PointerEvent) {
  const origin = drag.value
  if (!origin || event.pointerId !== origin.pointerId) return
  resize(origin.ratio + ((event.clientX - origin.x) / origin.width) * 100)
}

function stop(event?: PointerEvent) {
  if (!event || event.pointerId === drag.value?.pointerId) drag.value = undefined
}

watch(
  () => props.mode,
  () => stop(),
)
</script>

<template>
  <div
    ref="container"
    class="split-pane"
    :class="{ dragging: drag }"
    :style="
      mode === 'split'
        ? { gridTemplateColumns: `minmax(0, ${ratio}fr) 16px minmax(0, ${100 - ratio}fr)` }
        : undefined
    "
  >
    <div v-show="mode !== 'right'" :id="leftId" class="pane"><slot name="left" /></div>
    <div
      v-if="mode === 'split'"
      class="separator"
      role="separator"
      tabindex="0"
      aria-orientation="vertical"
      :aria-label="label"
      :aria-controls="leftId"
      :aria-valuemin="min"
      :aria-valuemax="max"
      :aria-valuenow="Math.round(ratio)"
      :aria-valuetext="Math.round(ratio) + '%'"
      :title="label + '，双击等分'"
      @pointerdown="start"
      @pointermove="move"
      @pointerup="stop"
      @pointercancel="stop"
      @lostpointercapture="stop"
      @dblclick="resize(50)"
      @keydown.left.prevent="resize(ratio - 1)"
      @keydown.right.prevent="resize(ratio + 1)"
      @keydown.home.prevent="resize(min)"
      @keydown.end.prevent="resize(max)"
    >
      <GripVertical :size="16" aria-hidden="true" />
    </div>
    <div v-show="mode !== 'left'" class="pane"><slot name="right" /></div>
  </div>
</template>

<style scoped>
.split-pane,
.pane {
  display: grid;
  min-width: 0;
  min-height: 0;
  grid-template-columns: minmax(0, 1fr);
  grid-template-rows: minmax(0, 1fr);
}
.separator {
  position: relative;
  display: grid;
  place-items: center;
  cursor: col-resize;
  touch-action: none;
  user-select: none;
  outline: none;
  color: var(--text-muted);
}
.separator::before {
  position: absolute;
  inset-block: 0;
  width: 1px;
  background: var(--border-light);
  content: '';
}
.separator svg {
  position: relative;
  box-sizing: content-box;
  padding-block: 8px;
  background: var(--bg-card);
}
.separator:is(:hover, :focus-visible),
.dragging .separator {
  color: var(--accent-text);
}
.separator:is(:hover, :focus-visible)::before,
.dragging .separator::before {
  width: 2px;
  background: var(--accent);
}
.dragging {
  user-select: none;
  cursor: col-resize;
}
</style>
