<script setup lang="ts">
import { computed, onMounted, onUnmounted } from 'vue'
import { ArrowLeft, Flag, Pause, Play, RotateCcw } from '@lucide/vue'
import LandscapeButton from './LandscapeButton.vue'
import { TRACKS, TIME_TRIAL_LAPS } from '../game'
import { getCarById } from '../utils'
import { interpolateGhost, type GhostRace } from '../ghost'

const props = defineProps<{
  run: GhostRace
  time: number
  playing: boolean
  fromResult: boolean
  comparison: boolean
}>()
const rate = defineModel<number>('rate', { required: true })
const emit = defineEmits<{ toggle: []; seek: [time: number]; exit: []; challenge: [] }>()
const frame = computed(() => interpolateGhost(props.run.frames, props.time))
const gates = computed(() => TRACKS[props.run.trackId].checkpoints)
const laps = computed(() =>
  Array.from({ length: TIME_TRIAL_LAPS }, (_, index) => {
    const offset = index * gates.value
    const start = props.run.splits[offset - 1] ?? 0
    const end = props.run.splits[offset + gates.value - 1]
    return { start, end, duration: end - start }
  }),
)
const currentLap = computed(() => {
  const index = laps.value.findIndex((lap) => props.time < lap.end)
  return index < 0 ? laps.value.length - 1 : index
})
const sectors = computed(() => {
  const offset = currentLap.value * gates.value
  return props.run.splits.slice(offset, offset + gates.value).map((end, index) => {
    const start = props.run.splits[offset + index - 1] ?? 0
    return { start, end, duration: end - start }
  })
})
const currentSector = computed(() => {
  const index = sectors.value.findIndex((segment) => props.time < segment.end)
  return index < 0 ? gates.value - 1 : index
})

function restart() {
  emit('seek', 0)
  if (!props.playing) emit('toggle')
}
function keyDown(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    event.preventDefault()
    emit('exit')
    return
  }
  if (event.target instanceof HTMLInputElement) return
  if (
    event.target instanceof HTMLButtonElement &&
    event.target.matches(':focus-visible') &&
    event.code === 'Space'
  )
    return
  if (event.code === 'Space') {
    event.preventDefault()
    if (!event.repeat) emit('toggle')
  }
  if (event.key === 'ArrowLeft') emit('seek', props.time - 2)
  if (event.key === 'ArrowRight') emit('seek', props.time + 2)
}
onMounted(() => window.addEventListener('keydown', keyDown))
onUnmounted(() => window.removeEventListener('keydown', keyDown))
</script>

<template>
  <section class="replay" aria-label="个人最佳录像">
    <header>
      <button :aria-label="fromResult ? '返回比赛结果' : '返回比赛配置'" @click="emit('exit')">
        <ArrowLeft :size="20" />
      </button>
      <div class="title">
        <strong>{{ comparison ? '赛前最佳录像' : '个人最佳录像' }}</strong>
        <span>{{ TRACKS[run.trackId].name }} · {{ getCarById(run.carId)?.name }}</span>
      </div>
      <LandscapeButton />
      <button class="challenge" @click="emit('challenge')"><Flag :size="16" />挑战幽灵</button>
    </header>
    <div v-if="frame" class="telemetry">
      <b>{{ Math.round(Math.abs(frame.speed) * 5) }} <small>KM/H</small></b>
      <span :class="{ braking: frame.braking, boost: frame.boosting, drift: frame.drifting }">
        {{ frame.drifting ? '漂移' : frame.boosting ? '氮气' : frame.braking ? '刹车' : '行驶' }}
      </span>
    </div>
    <footer>
      <div class="laps">
        <button
          v-for="(lap, index) in laps"
          :key="index"
          :class="{ active: index === currentLap }"
          :aria-label="'跳至第 ' + (index + 1) + ' 圈'"
          :aria-pressed="index === currentLap"
          @click="emit('seek', lap.start)"
        >
          第 {{ index + 1 }} 圈 <small>{{ lap.duration.toFixed(2) }}s</small>
        </button>
      </div>
      <div class="sectors">
        <button
          v-for="(segment, index) in sectors"
          :key="index"
          :class="{ active: index === currentSector }"
          :aria-label="'跳至第 ' + (index + 1) + ' 段'"
          :aria-pressed="index === currentSector"
          @click="emit('seek', segment.start)"
        >
          S{{ index + 1 }} <small>{{ segment.duration.toFixed(2) }}s</small>
        </button>
      </div>
      <input
        type="range"
        aria-label="录像进度"
        min="0"
        :max="run.duration"
        step="any"
        :value="time"
        @input="emit('seek', ($event.target as HTMLInputElement).valueAsNumber)"
      />
      <div class="transport">
        <button :aria-label="playing ? '暂停录像' : '播放录像'" @click="emit('toggle')">
          <Pause v-if="playing" :size="17" /><Play v-else :size="17" />
        </button>
        <button aria-label="从头播放" @click="restart">
          <RotateCcw :size="17" />
        </button>
        <span>{{ time.toFixed(2) }} / {{ run.duration.toFixed(2) }}s</span>
        <button
          v-for="speed in [0.5, 1, 2]"
          :key="speed"
          :class="{ active: rate === speed }"
          :aria-pressed="rate === speed"
          @click="rate = speed"
        >
          {{ speed }}×
        </button>
      </div>
    </footer>
  </section>
</template>

<style scoped>
.replay {
  position: absolute;
  inset: var(--race-safe);
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: clamp(10px, 2cqw, 24px);
  gap: 10px;
  color: #f7fbff;
  font-size: var(--font-size-body);
  font-variant-numeric: tabular-nums;
}
header,
footer,
.telemetry {
  background: var(--race-glass);
  box-shadow: 0 6px 24px #04061638;
  border: 1px solid #ffffff26;
  border-radius: 12px;
  padding: 12px;
  width: min(680px, 100%);
  backdrop-filter: blur(12px);
}
header,
.transport,
.telemetry,
.sectors,
button {
  display: flex;
  align-items: center;
  gap: 8px;
}
.title {
  margin-right: auto;
  display: grid;
  gap: 2px;
}
.title span,
small {
  color: #bbcadc;
  font-size: var(--font-size-meta);
}
button {
  justify-content: center;
  cursor: pointer;
  min-height: 36px;
  min-width: 36px;
  padding: 5px 9px;
  color: inherit;
  background: #ffffff12;
  border: 0;
  border-radius: 10px;
  font-weight: 700;
}
button:hover {
  background: #ffffff25;
}
button.active {
  background: var(--race-lime);
  color: #0a1733;
}
button.active small {
  color: inherit;
}
.challenge {
  background: var(--race-lime);
  color: var(--race-ink);
}
.challenge:hover {
  background: #e1ff7e;
}
.telemetry {
  width: auto;
  align-self: center;
  padding: 8px 16px;
  gap: 16px;
}
.telemetry b {
  font-size: var(--font-size-heading);
  font-style: italic;
}
.telemetry span {
  font-weight: 800;
  color: #bcf5e1;
}
.telemetry .braking {
  color: #ff9773;
}
.telemetry .boost {
  color: #76e4ff;
}
.telemetry .drift {
  color: #ffcf63;
}
footer {
  margin-top: auto;
}
.sectors {
  gap: 4px;
}
.sectors button {
  flex: 1;
  padding: 4px 0;
  flex-direction: column;
  gap: 1px;
  font-size: var(--font-size-small);
}
.laps {
  display: flex;
  gap: 5px;
  margin-bottom: 6px;
}
.laps button {
  flex: 1;
  padding: 4px;
  min-height: 30px;
  font-size: var(--font-size-control);
}
.laps button.active {
  color: var(--race-lime);
  background: #d2fc411c;
  box-shadow: inset 0 0 0 1px #d2fc4159;
}
input {
  width: 100%;
  margin: 12px 0;
  accent-color: var(--race-lime);
  cursor: pointer;
}
.transport span {
  flex: 1;
}
@container race (max-width: 490px) {
  .transport {
    gap: 3px;
    font-size: var(--font-size-small);
  }
  button {
    padding: 4px;
    min-width: 30px;
    font-size: var(--font-size-small);
  }
  header,
  footer {
    padding: 8px;
  }
  .laps button {
    font-size: var(--font-size-small);
    gap: 3px;
  }
  .laps small,
  .sectors small {
    font-size: var(--font-size-caption);
  }
  .sectors button {
    min-width: 0;
  }
  .transport span {
    white-space: nowrap;
    font-size: var(--font-size-caption);
  }
  .title span {
    font-size: var(--font-size-caption);
  }
  .challenge {
    gap: 4px;
  }
  .title {
    font-size: var(--font-size-small);
  }
}
@container race (orientation: landscape) and (max-height: 560px) {
  .replay {
    display: grid;
    grid-template-columns: 112px 1fr 112px;
    grid-template-rows: auto minmax(0, 1fr) auto;
    padding: 6px 10px;
    gap: 4px;
  }
  header,
  .transport {
    grid-column: 1 / -1;
    width: 100%;
    padding: 4px 8px;
  }
  header {
    grid-row: 1;
  }
  .telemetry {
    grid-area: 1 / 2;
    z-index: 1;
    justify-self: center;
    gap: 10px;
    padding: 0;
    background: transparent;
    border: none;
    backdrop-filter: none;
    box-shadow: none;
  }
  footer {
    display: contents;
  }
  .laps,
  .sectors {
    grid-row: 2;
    display: grid;
    gap: 4px;
    max-height: 100%;
    overflow-y: auto;
    scrollbar-width: thin;
  }
  .laps {
    grid-column: 1;
    justify-self: start;
    margin: 0;
  }
  .sectors {
    grid-column: 3;
    grid-template-columns: repeat(2, 1fr);
  }
  .laps button,
  .sectors button {
    background: var(--race-glass);
    min-height: clamp(32px, 12cqh, 46px);
    flex-direction: column;
    padding: 2px 6px;
    font-size: var(--font-size-meta);
    gap: 0;
    line-height: 1.2;
  }
  .laps button {
    padding-inline: 14px;
  }
  .laps button.active {
    color: var(--race-lime);
    background: var(--race-glass);
    box-shadow: inset 0 0 0 1px var(--race-lime);
  }
  .sectors button.active {
    background: var(--race-lime);
    color: var(--race-ink);
  }
  .transport {
    grid-row: 3;
    padding-top: 18px;
    background: var(--race-glass);
    border-radius: 10px;
  }
  input {
    grid-area: 3 / 1 / 4 / -1;
    z-index: 1;
    align-self: start;
    margin: 0 10px;
    height: 18px;
    width: calc(100% - 20px);
  }
}
@container race (orientation: landscape) and (max-width: 540px) {
  .title span,
  .telemetry small {
    display: none;
  }
  .telemetry b {
    font-size: var(--font-size-title);
  }
}
</style>
