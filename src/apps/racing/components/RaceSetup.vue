<script setup lang="ts">
import { computed } from 'vue'
import {
  Check,
  ChevronsRight,
  Flag,
  Gauge,
  Play,
  Settings,
  Shuffle,
  Timer,
  Trophy,
  UserRoundMinus,
  Zap,
} from '@lucide/vue'
import type { GhostRace } from '../ghost'
import { getCarById } from '../utils'
import { generateTrackPoints } from '../track'
import { CHAMPIONSHIP_TRACKS, MODE_LABELS, TRACKS, type RaceConfig } from '../game'
import { availableModes } from '../composables/useRaceSelection'
import RacePanel from './RacePanel.vue'

const props = defineProps<{ config: RaceConfig; recording?: GhostRace | null }>()
const emit = defineEmits<{
  select: [value: Partial<RaceConfig>]
  start: []
  replay: []
  back: []
  settings: []
}>()

const modeIcons = {
  quick: Gauge,
  'time-trial': Timer,
  knockout: UserRoundMinus,
  'item-battle': Zap,
  championship: Trophy,
}
const modes = computed(() => availableModes(props.config.localPlayers))
const difficulties = { casual: '休闲', standard: '标准', expert: '专家' }
const trial = computed(() => props.config.mode === 'time-trial')
const series = computed(() => props.config.mode === 'championship')
const multi = computed(() => props.config.localPlayers === 2)

const tracks = Object.values(TRACKS).map((track) => {
  const points = generateTrackPoints(track)
  return {
    ...track,
    path: points.map((p) => p.x.toFixed(1) + ',' + p.z.toFixed(1)).join(' '),
    start: points[0],
  }
})
const visibleTracks = computed(() =>
  series.value ? CHAMPIONSHIP_TRACKS.map((id) => tracks.find((t) => t.id === id)!) : tracks,
)
const selected = computed(() =>
  props.config.trackId === 'random' ? null : TRACKS[props.config.trackId],
)

function patch(patch: Partial<RaceConfig>) {
  emit('select', patch)
}
</script>

<template>
  <RacePanel title="配置比赛" close-label="返回车库" @close="emit('back')">
    <template #tools>
      <button class="race-icon" aria-label="打开赛车设置" @click="emit('settings')">
        <Settings :size="20" />
      </button>
    </template>

    <div class="mode-grid" role="group" aria-label="比赛模式">
      <button
        v-for="mode in modes"
        :key="mode"
        :aria-pressed="config.mode === mode"
        @click="patch({ mode })"
      >
        <component :is="modeIcons[mode]" :size="20" />
        {{ MODE_LABELS[mode].label }}
      </button>
    </div>

    <div class="track-heading">
      <b>{{ series ? '锦标赛赛程' : '赛道' }}</b>
      <span v-if="!series">{{ selected?.subtitle || '随机生成路线' }}</span>
    </div>
    <div class="tracks" role="group" aria-label="赛道">
      <component
        :is="series ? 'div' : 'button'"
        v-for="(track, index) in visibleTracks"
        :key="track.id"
        class="track"
        :style="{ '--track': track.accent }"
        :aria-label="track.name"
        :aria-pressed="series ? undefined : config.trackId === track.id"
        @click="!series && patch({ trackId: track.id })"
      >
        <Check
          v-if="!series && config.trackId === track.id"
          class="tick"
          :size="15"
          :stroke-width="3"
        />
        <svg class="map" viewBox="-112 -112 224 224" aria-hidden="true">
          <polygon
            :points="track.path"
            fill="none"
            stroke="currentColor"
            stroke-width="10"
            stroke-linejoin="round"
          />
          <circle
            :cx="track.start.x"
            :cy="track.start.z"
            r="14"
            fill="white"
            stroke="#0d1422"
            stroke-width="5"
          />
        </svg>
        <strong>{{ track.name }}</strong>
        <small>{{ series ? '第 ' + (index + 1) + ' 站' : track.difficulty }}</small>
      </component>
      <button
        v-if="!series && !trial"
        class="track"
        aria-label="无限赛道"
        :aria-pressed="config.trackId === 'random'"
        @click="patch({ trackId: 'random' })"
      >
        <Check v-if="!selected" class="tick" :size="15" :stroke-width="3" />
        <div class="map"><Shuffle :size="36" /></div>
        <strong>无限赛道</strong><small>随机</small>
      </button>
    </div>

    <button v-if="trial" class="replay-btn" :disabled="!recording" @click="emit('replay')">
      <Play :size="16" fill="currentColor" />
      个人最佳录像
      <strong v-if="recording"
        >{{ getCarById(recording.carId)?.name }} · {{ recording.duration.toFixed(2) }}s</strong
      >
      <span v-else>{{ recording === null ? '暂无纪录' : '读取中' }}</span>
    </button>
    <div v-else class="rules">
      <div v-if="config.mode === 'quick'" class="field" role="group" aria-label="圈数">
        <b>圈数</b>
        <div class="race-segments">
          <button
            v-for="n in [1, 3, 5] as const"
            :key="n"
            :aria-pressed="config.laps === n"
            @click="patch({ laps: n })"
          >
            {{ n }} 圈
          </button>
        </div>
      </div>
      <div v-if="!multi && config.mode === 'quick'" class="field" role="group" aria-label="AI 对手">
        <b>AI 对手</b>
        <div class="race-segments">
          <button
            v-for="n in [0, 1, 2, 3] as const"
            :key="n"
            :aria-pressed="config.aiCount === n"
            @click="patch({ aiCount: n })"
          >
            {{ n }}
          </button>
        </div>
      </div>
      <div v-if="!multi && config.aiCount" class="field" role="group" aria-label="AI 难度">
        <b>AI 难度</b>
        <div class="race-segments">
          <button
            v-for="(label, value) in difficulties"
            :key="value"
            :aria-pressed="config.difficulty === value"
            @click="patch({ difficulty: value })"
          >
            {{ label }}
          </button>
        </div>
      </div>
    </div>

    <template #footer>
      <div class="overview">
        <Flag :size="17" />
        <span
          >{{ multi ? '双人分屏' : trial ? '单人计时' : config.aiCount + ' 名 AI' }} ·
          {{ config.laps }} 圈</span
        >
      </div>
      <button
        class="race-primary"
        autofocus
        :disabled="trial && recording === undefined"
        @click="emit('start')"
      >
        {{ trial && recording ? '挑战幽灵' : '进入赛道' }}
        <ChevronsRight :size="21" :stroke-width="3" />
      </button>
    </template>
  </RacePanel>
</template>

<style scoped>
.mode-grid,
.tracks,
.rules {
  display: grid;
  grid-auto-flow: column;
  grid-auto-columns: 1fr;
  gap: 10px;
}
.mode-grid button,
.track,
.replay-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  background: var(--race-surface);
  border: 1px solid var(--race-line);
  border-radius: 9px;
  color: var(--race-muted);
  font-weight: 700;
  min-width: 0;
}
.mode-grid button {
  min-height: 54px;
}
.mode-grid button[aria-pressed='true'] {
  background: var(--race-lime);
  color: var(--race-ink);
  border-color: transparent;
}
.track-heading,
.overview {
  display: flex;
  align-items: center;
  gap: 12px;
}
.track-heading {
  margin: 23px 0 10px;
}
.track-heading span,
.track small {
  font-size: var(--font-size-small);
  font-weight: 500;
  color: var(--race-muted);
}
.track-heading span {
  margin-left: auto;
  text-align: right;
}
.track {
  --track: #c0cce1;
  flex-direction: column;
  position: relative;
  gap: 3px;
  color: var(--race-text);
  padding: 12px 0;
  background:
    radial-gradient(
      ellipse at top,
      color-mix(in srgb, var(--track) 12%, transparent),
      transparent 80%
    ),
    #080e1980;
}
.map {
  display: grid;
  place-items: center;
  width: 100%;
  height: 78px;
  color: var(--track);
  margin-bottom: 5px;
  filter: drop-shadow(0 0 10px color-mix(in srgb, var(--track) 25%, transparent));
}
.tick {
  position: absolute;
  right: 8px;
  top: 8px;
  color: var(--race-lime);
}
.track[aria-pressed='true'] {
  border-color: var(--race-lime);
  box-shadow: inset 0 0 0 1px var(--race-lime);
  background-color: #d2fc4109;
}
.rules:not(:empty),
.replay-btn {
  margin-top: 22px;
}
.rules {
  gap: 16px;
}
.field {
  display: grid;
  gap: 8px;
}
.replay-btn {
  padding: 0 16px;
  width: 100%;
  min-height: 52px;
  color: var(--race-blue);
  background: #67cfff0d;
  border-color: #67cfff55;
}
.replay-btn:disabled {
  color: var(--race-muted);
  background: var(--race-surface);
  border-color: var(--race-line);
}
.replay-btn :last-child {
  margin-left: auto;
  font-size: var(--font-size-small);
}
.overview {
  margin-right: auto;
  color: var(--race-muted);
  font-weight: 700;
}
@media (hover: hover) {
  .mode-grid button[aria-pressed='false']:hover,
  .track[aria-pressed='false']:hover,
  .replay-btn:enabled:hover {
    border-color: #ffffff70;
    color: white;
    background-color: #ffffff10;
  }
}
@container race (max-width: 735px) {
  .mode-grid button {
    flex-direction: column;
    font-size: var(--font-size-small);
    gap: 4px;
    min-height: 64px;
  }
  .rules {
    grid-auto-flow: row;
    gap: 9px;
  }
  .field {
    grid-template-columns: 74px auto;
    align-items: center;
  }
  .map {
    height: 60px;
  }
  .tracks,
  .mode-grid {
    gap: 6px;
  }
}
@container race (max-width: 540px) {
  .track-heading {
    margin: 16px 0 8px;
  }
  .track-heading span {
    font-size: var(--font-size-small);
  }
  .tracks {
    grid-auto-flow: row;
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .track {
    display: grid;
    grid-template-columns: 42px 1fr;
    gap: 0 6px;
    text-align: left;
    padding: 10px 8px;
  }
  .track:nth-child(odd):last-child {
    grid-column: 1/-1;
  }
  .map {
    height: 42px;
    grid-row: 1/3;
    margin: 0;
  }
  .track strong {
    font-size: var(--font-size-small);
  }
  .tick {
    top: auto;
    right: 6px;
    bottom: 6px;
  }
  .mode-grid {
    display: flex;
    flex-wrap: wrap;
  }
  .mode-grid button {
    flex: 1 0 29%;
    min-height: 44px;
    flex-direction: row;
  }
  .rules:not(:empty),
  .replay-btn {
    margin-top: 16px;
  }
  .overview,
  .replay-btn {
    gap: 5px;
    font-size: var(--font-size-small);
  }
  .replay-btn {
    padding: 0 10px;
  }
}
@container race (max-height: 600px) and (min-width: 541px) {
  .map {
    height: 42px;
    margin: 0;
  }
  .mode-grid button {
    min-height: 40px;
  }
  .track {
    padding: 6px 0;
  }
  .track-heading,
  .rules:not(:empty),
  .replay-btn {
    margin-top: 10px;
  }
}
@container race (max-height: 440px) and (min-width: 541px) {
  .mode-grid button {
    min-height: 36px;
    flex-direction: row;
    gap: 4px;
    font-size: var(--font-size-small);
  }
  .track {
    display: grid;
    grid-template-columns: 38px auto;
    gap: 0 6px;
    justify-content: center;
    text-align: left;
  }
  .map {
    height: 38px;
    grid-row: 1/3;
  }
  .track strong {
    font-size: var(--font-size-small);
  }
  .track .tick {
    right: 3px;
    top: 3px;
    width: 12px;
  }
  .rules {
    grid-auto-flow: column;
    gap: 10px;
  }
  .field {
    grid-template-columns: 1fr;
    gap: 3px;
    font-size: var(--font-size-small);
  }
  .track-heading {
    margin-block: 6px;
  }
  .rules:not(:empty),
  .replay-btn {
    margin-top: 8px;
  }
  .field button {
    min-height: 30px;
  }
}
@container race (max-width: 540px) and (max-height: 620px) {
  .mode-grid button {
    min-height: 36px;
  }
  .track-heading {
    margin: 8px 0;
  }
  .track {
    padding: 5px 6px;
  }
  .track .map {
    height: 34px;
  }
  .track .tick {
    width: 12px;
  }
  .rules:not(:empty),
  .replay-btn {
    margin-top: 10px;
  }
  .rules {
    gap: 6px;
  }
  .field button {
    min-height: 30px;
  }
}
@container race (max-height: 440px) and (min-width: 541px) and (max-width: 680px) {
  .tick {
    display: none;
  }
  .field button {
    min-height: 28px;
  }
}
</style>
