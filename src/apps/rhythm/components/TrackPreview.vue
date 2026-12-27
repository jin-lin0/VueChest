<script setup lang="ts">
import { computed, toRef } from 'vue'
import { Pause, Play, RotateCcw } from '@lucide/vue'
import SettingChoices from '@/components/common/SettingChoices.vue'
import { formatClock } from '@/utils/common'
import type { AnalyzeResult } from '../core/analyze'
import type { Beatmap } from '../core/beatmap'
import { useTrackPreview } from '../composables/useTrackPreview'
import { LANE_COLORS } from '../core/theme'

const props = defineProps<{
  context: AudioContext
  buffer: AudioBuffer
  analysis: AnalyzeResult
  map: Beatmap
}>()

const { playing, position, mode, play, stop, seek } = useTrackPreview(
  props.context,
  props.buffer,
  props.analysis,
  toRef(props, 'map'),
)
const modes = [
  { value: 'off', label: '原声' },
  { value: 'notes', label: '谱面' },
  { value: 'attacks', label: '起音' },
  { value: 'beats', label: '节拍器' },
] as const
const percent = computed(() => (position.value / props.buffer.duration) * 100)

// 全曲 RMS 和四轨谱面是静态的，播放时只移动游标。
const waveform = computed(() => {
  const { rms } = props.analysis
  const size = 160
  const peaks = Array.from({ length: size }, () => 0)
  for (let i = 0; i < rms.length; i++) {
    const col = Math.floor((i * size) / rms.length)
    peaks[col] = Math.max(peaks[col], rms[i])
  }
  const max = Math.max(0.001, ...peaks)
  return peaks
    .map((v, i) => {
      const h = 22 * Math.sqrt(v / max)
      return `M${i * 4 + 2} ${25 - h} v${h * 2}`
    })
    .join(' ')
})
const lanes = computed(() => {
  const { notes, lanes } = props.map
  const paths = Array.from({ length: lanes }, () => [] as string[])
  const scale = 640 / props.buffer.duration
  for (const n of notes) {
    paths[n.lane].push(
      `M${(n.time * scale).toFixed(2)} 0 h${Math.max(3, (n.duration ?? 0) * scale).toFixed(2)}`,
    )
  }
  return paths.map((p) => p.join(' '))
})
defineExpose({ stop, position })
</script>

<template>
  <div class="preview">
    <div class="transport">
      <button
        class="play"
        :aria-label="playing ? '暂停试听' : '试听'"
        @click="playing ? stop() : play()"
      >
        <Pause v-if="playing" :size="17" fill="currentColor" /><Play
          v-else
          :size="17"
          fill="currentColor"
        />
      </button>
      <button aria-label="回到开头" @click="seek(0)"><RotateCcw :size="16" /></button>
      <time
        >{{ formatClock(position) }} <span>/ {{ formatClock(buffer.duration) }}</span></time
      >
      <SettingChoices
        v-model="mode"
        :options="map.bpm > 0 ? modes : modes.slice(0, 3)"
        label="试听打点"
      />
    </div>
    <div class="timeline">
      <svg viewBox="0 0 640 92" preserveAspectRatio="none" aria-hidden="true">
        <path :d="waveform" stroke="#a799dc" stroke-width="2.5" stroke-linecap="round" />
        <g
          v-for="(d, i) in lanes"
          :key="i"
          :transform="`translate(0 ${52 + ((i + 0.5) * 40) / lanes.length})`"
        >
          <path d="M0 0 H640" stroke="#ffffff15" />
          <path :d="d" :stroke="LANE_COLORS[i % 4]" :stroke-width="20 / lanes.length" />
        </g>
      </svg>
      <i :style="{ width: percent + '%' }" />
      <input
        type="range"
        min="0"
        step="0.01"
        :max="buffer.duration"
        :value="position"
        aria-label="试听位置"
        :aria-valuetext="formatClock(position)"
        @input="seek(($event.target as HTMLInputElement).valueAsNumber)"
      />
    </div>
  </div>
</template>

<style scoped>
.preview {
  padding: 14px 16px 12px;
  border-radius: 15px;
  background: #0c0b19;
  border: 1px solid var(--edge);
}
.transport {
  display: flex;
  gap: 7px;
  align-items: center;
  flex-wrap: wrap;
}
button {
  background: none;
  display: grid;
  place-items: center;
  color: var(--muted);
  border: 0;
  cursor: pointer;
  width: 28px;
  height: 32px;
}
button:hover {
  color: white;
}
.play {
  border-radius: 50%;
  width: 34px;
  height: 34px;
  background: var(--aqua);
  color: #071519;
}
.play:hover {
  color: #071519;
  filter: brightness(1.12);
}
time {
  font-size: var(--font-size-meta);
  font-weight: 650;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}
time span {
  color: var(--muted);
}
.choices {
  margin-left: auto;
}
.choices :deep(button) {
  font-size: var(--font-size-small);
  min-width: 40px;
  padding: 0 7px;
}
.timeline {
  margin-top: 12px;
  position: relative;
  height: 90px;
}
.timeline > * {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}
i {
  background: #75f9f819;
  border-right: 2px solid white;
}
input {
  margin: 0;
  opacity: 0;
  cursor: ew-resize;
}
.timeline:focus-within {
  outline: 2px solid var(--aqua);
  outline-offset: 4px;
}
@media (max-width: 530px) {
  .choices {
    width: 100%;
  }
  .timeline {
    height: 70px;
  }
}
</style>
