<script setup lang="ts">
import { computed, inject, ref } from 'vue'
import {
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  ChevronsRight,
  Gauge,
  Keyboard,
  Lock,
  Settings,
  UserRound,
  UsersRound,
} from '@lucide/vue'
import LandscapeButton from './LandscapeButton.vue'
import { raceLandscapeKey } from '../composables/useRaceLandscape'
import { RACING_CARS, type RacingCar } from '../config'
import { carRatings, liveryOptionsFor } from '../presentation'
import type { LiveryId } from '../game'

const props = defineProps<{
  first: RacingCar
  second: RacingCar
  mode: 'single' | 'multi'
  livery: LiveryId
  unlocked: LiveryId[]
  loading: boolean
}>()
const emit = defineEmits<{
  back: []
  settings: [keys: boolean]
  setup: []
  mode: [mode: 'single' | 'multi']
  choose: [player: number, id: number]
  cycle: [player: number, direction: 1 | -1]
  paint: [id: LiveryId]
}>()
const paints = computed(() => liveryOptionsFor(props.first, props.unlocked))
const multi = computed(() => props.mode === 'multi')
const slots = computed(() => (multi.value ? [props.first, props.second] : [props.first]))
const lockHint = ref('')
const landscape = inject(raceLandscapeKey, null)
let swipeAxis: 'clientX' | 'clientY' = 'clientX'
let swipeStart = 0
let swipePlayer = 1

function startSwipe(event: TouchEvent) {
  const rotated = landscape?.enabled.value && window.matchMedia('(orientation: portrait)').matches
  swipeAxis = rotated ? 'clientY' : 'clientX'
  const box = (event.currentTarget as HTMLElement).getBoundingClientRect()
  const middle = rotated ? box.top + box.height / 2 : box.left + box.width / 2
  swipeStart = event.touches[0][swipeAxis]
  swipePlayer = multi.value && swipeStart > middle ? 2 : 1
}

function finishSwipe(event: TouchEvent) {
  const distance = event.changedTouches[0][swipeAxis] - swipeStart
  if (Math.abs(distance) > 40) emit('cycle', swipePlayer, distance > 0 ? -1 : 1)
}

function choosePaint(paint: (typeof paints.value)[number]) {
  lockHint.value = paint.unlocked ? '' : paint.unlockHint
  if (paint.unlocked) emit('paint', paint.id)
}
</script>

<template>
  <div class="garage" :class="{ multi }" :style="{ '--car': first.color }" @click="lockHint = ''">
    <header>
      <button class="race-icon" aria-label="返回上一页" @click="emit('back')">
        <ArrowLeft :size="20" />
      </button>
      <h1><i class="race-mark"></i>极速狂飙</h1>
      <div class="race-segments" role="group" aria-label="玩家人数">
        <button :aria-pressed="!multi" @click="emit('mode', 'single')">
          <UserRound :size="16" />单人
        </button>
        <button :aria-pressed="multi" @click="emit('mode', 'multi')">
          <UsersRound :size="16" />双人
        </button>
      </div>
      <button
        class="race-icon keys"
        aria-label="按键设置"
        title="按键设置"
        @click="emit('settings', true)"
      >
        <Keyboard :size="21" />
      </button>
      <LandscapeButton labeled />
      <button
        class="race-icon"
        aria-label="车库设置"
        title="赛车设置"
        @click="emit('settings', false)"
      >
        <Settings :size="20" />
      </button>
    </header>
    <div class="stage" @touchstart.passive="startSwipe" @touchend.passive="finishSwipe">
      <slot />
      <div v-if="loading" class="showroom-loading" role="status">赛车进场中</div>
      <div v-if="!multi" class="arrows">
        <button aria-label="上一辆车" @click="emit('cycle', 1, -1)">
          <ChevronLeft :size="30" />
        </button>
        <button aria-label="下一辆车" @click="emit('cycle', 1, 1)">
          <ChevronRight :size="30" />
        </button>
      </div>
    </div>
    <div class="dock">
      <div class="deck">
        <section
          v-for="(car, index) in slots"
          :key="index"
          class="driver"
          :style="{ '--car': car.color }"
        >
          <div class="identity">
            <h2>
              <i v-if="multi">P{{ index + 1 }}</i
              >{{ car.name }}<small>{{ car.trait }}</small>
            </h2>
            <div class="top-speed" :aria-label="`常规极速 ${car.speed} km/h`">
              <Gauge :size="15" />{{ car.speed }} km/h
            </div>
            <span>{{ car.perk }}</span>
          </div>
          <div class="stats" role="group" :aria-label="car.name + '性能评分'">
            <div
              v-for="[name, value] in carRatings(car)"
              :key="name"
              role="meter"
              :aria-label="name"
              :aria-valuenow="value"
              aria-valuemin="0"
              aria-valuemax="100"
            >
              <span>{{ name }}</span>
              <strong>{{ value }}</strong>
              <i><b :style="{ width: value + '%' }"></b></i>
            </div>
          </div>
          <div class="cars" role="group" :aria-label="'玩家' + (index + 1) + '选车'">
            <button
              v-for="choice in RACING_CARS"
              :key="choice.id"
              :style="{ '--paint': choice.color }"
              :aria-pressed="choice.id === car.id"
              :aria-label="'玩家' + (index + 1) + '选择' + choice.name"
              @click="emit('choose', index + 1, choice.id)"
            >
              <i>0{{ choice.id }}</i
              >{{ choice.name }}
            </button>
          </div>
        </section>
        <div class="paints" role="group" aria-label="车漆选择" @click.stop>
          <span v-if="lockHint" class="hint" role="status">{{ lockHint }}</span>
          <button
            v-for="paint in paints"
            :key="paint.id"
            :aria-pressed="livery === paint.id"
            :aria-label="
              paint.unlocked ? '使用' + paint.label : paint.label + '未解锁，' + paint.unlockHint
            "
            :title="paint.unlocked ? paint.label : paint.unlockHint"
            @click="choosePaint(paint)"
          >
            <i :style="{ background: paint.paint }">
              <Lock v-if="!paint.unlocked" :size="13" />
              <Check v-else-if="livery === paint.id" :size="15" :stroke-width="3" />
            </i>
            {{ paint.label }}
          </button>
        </div>
        <button class="race-primary launch" @click="emit('setup')">
          配置比赛<ChevronsRight :size="24" :stroke-width="3" />
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.garage {
  --edge: clamp(20px, 5cqw, 84px);
  position: absolute;
  inset: var(--race-safe);
  display: grid;
  grid-template-rows: auto minmax(0, 1fr) auto;
  background: radial-gradient(ellipse at 50% 40%, #2b3b59 0%, #101824 55%, #080d17 85%);
  overflow: auto;
}
header,
.deck,
.arrows {
  width: min(calc(100% - 2 * var(--edge)), 1220px);
  margin-inline: auto;
}
header {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: clamp(14px, 3cqh, 32px) 0;
  z-index: 1;
}
h1,
h2 {
  display: flex;
  align-items: center;
  font-weight: 950;
  line-height: 1.2;
  letter-spacing: 0.04em;
  transform: skewX(-8deg);
  margin: 0;
}
h1 {
  margin: 0 auto 0 10px;
  font-size: var(--font-size-5xl);
}
header .race-segments button {
  padding-inline: 18px;
}
.stage {
  min-height: 0;
  position: relative;
  touch-action: none;
}
.stage::before,
.stage::after {
  content: '';
  position: absolute;
  inset: 0;
  pointer-events: none;
}
.stage::before {
  background:
    radial-gradient(
      ellipse at center,
      color-mix(in srgb, var(--car) 14%, transparent),
      transparent 65%
    ),
    linear-gradient(
      110deg,
      transparent 22%,
      #b5d2ff06 22% 24%,
      transparent 24% 25%,
      #b5d2ff06 25% 31%,
      transparent 31%
    );
}
.stage::after {
  background:
    radial-gradient(ellipse 74% 83% at 50% 48%, transparent 45%, #080e1a99),
    linear-gradient(transparent 78%, #0d131f);
}
.stage :slotted(canvas) {
  position: absolute;
  width: 100%;
  height: 100%;
  inset: 0;
}
.arrows {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  pointer-events: none;
  z-index: 1;
}
.arrows button {
  display: grid;
  place-items: center;
  width: 50px;
  height: 64px;
  background: #10172480;
  border: 1px solid var(--race-line);
  border-radius: 10px;
  pointer-events: auto;
}
.showroom-loading,
.hint {
  position: absolute;
  left: 50%;
  transform: translateX(-50%);
  z-index: 2;
  background: #101725ef;
  border: 1px solid var(--race-line);
  padding: 10px 14px;
  border-radius: 8px;
  white-space: nowrap;
}
.showroom-loading {
  top: 45%;
}
.dock {
  background: linear-gradient(#101722, #080d16);
  border-top: 1px solid var(--race-line);
  padding: clamp(18px, 3.7cqh, 40px) 0 24px;
}
.deck,
.driver {
  display: grid;
  grid-template-columns: minmax(0, 1.7fr) minmax(300px, 1fr);
  align-items: center;
  gap: 22px clamp(22px, 4cqw, 64px);
}
.driver {
  grid-template-columns: 0.85fr 1.15fr;
  grid-row: 1/3;
}
.identity {
  min-width: 0;
}
.top-speed {
  display: flex;
  align-items: center;
  gap: 6px;
  color: var(--race-text);
  font-size: var(--font-size-control);
  font-weight: 800;
  font-style: italic;
  margin-top: 6px;
  white-space: nowrap;
}
.top-speed svg {
  color: var(--car);
}
h2 {
  font-size: var(--font-size-6xl);
  gap: 12px;
  white-space: nowrap;
}
h2 small,
h2 i {
  font-size: var(--font-size-small);
  color: var(--car);
  background: color-mix(in srgb, var(--car) 12%, transparent);
  border: 1px solid color-mix(in srgb, var(--car) 32%, transparent);
  padding: 4px 8px;
  border-radius: 5px;
}
h2 i {
  background: var(--car);
  color: #090f16;
}
.identity span {
  display: block;
  color: var(--race-muted);
  font-size: var(--font-size-meta);
  margin-top: 4px;
}
.stats {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: clamp(5px, 1cqw, 14px);
}
.stats div {
  display: grid;
  gap: 5px;
  color: var(--race-muted);
  font-size: var(--font-size-meta);
  text-align: center;
  white-space: nowrap;
}
.stats i {
  height: 6px;
  background: #ffffff24;
  transform: skewX(-18deg);
}
.stats b {
  display: block;
  height: 100%;
  background: var(--car);
  transition: width 0.25s;
}
.stats strong {
  color: white;
  font-style: italic;
  font-weight: 900;
  font-size: var(--font-size-heading);
}
.cars,
.paints {
  display: grid;
  grid-auto-flow: column;
  grid-auto-columns: 1fr;
  gap: 10px;
  position: relative;
}
.cars {
  grid-column: 1/-1;
}
.cars button {
  position: relative;
  overflow: hidden;
  min-height: 54px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12px;
  border: 1px solid var(--race-line);
  border-radius: 8px;
  background: linear-gradient(115deg, color-mix(in srgb, var(--paint) 13%, transparent), #ffffff03);
  font-weight: 800;
  font-size: var(--font-size-title);
}
.cars button::before {
  content: '';
  position: absolute;
  left: 0;
  width: 4px;
  height: 100%;
  background: var(--paint);
}
.cars i {
  font-size: var(--font-size-heading);
  color: var(--paint);
  font-weight: 950;
}
.cars [aria-pressed='true'] {
  border-color: var(--paint);
  background-color: color-mix(in srgb, var(--paint) 15%, transparent);
}
.paints {
  gap: 6px;
}
.paints button {
  font-size: var(--font-size-small);
  color: var(--race-muted);
  display: grid;
  place-items: center;
  gap: 6px;
}
.paints i {
  display: grid;
  place-items: center;
  width: 100%;
  max-width: 56px;
  height: 30px;
  border-radius: 5px;
  box-shadow: inset 0 0 0 1px #ffffff3d;
}
.paints svg {
  color: white;
  filter: drop-shadow(0 1px 3px #000);
}
.paints [aria-pressed='true'] {
  color: var(--race-lime);
}
.paints [aria-pressed='true'] i {
  outline: 2px solid currentColor;
  outline-offset: 2px;
}
.hint {
  bottom: calc(100% + 10px);
  font-size: var(--font-size-small);
}
.launch {
  min-height: 54px;
  gap: 14px;
}
.multi .deck {
  grid-template-columns: 1fr 1fr;
}
.multi .driver {
  grid-row: auto;
  gap: 12px;
}
.multi .cars button {
  min-height: 40px;
}
.multi .paints {
  grid-template-columns: repeat(6, 1fr);
}
@media (hover: hover) {
  .cars button:hover,
  .arrows button:hover {
    background-color: #ffffff17;
    border-color: #ffffff80;
  }
  .paints button:hover {
    color: white;
  }
}
@container race (min-width: 921px) and (max-width: 1100px) {
  .multi h2 {
    gap: 6px;
    font-size: var(--font-size-heading);
  }
}
@container race (max-width: 920px) {
  .garage {
    --edge: 20px;
  }
  .deck {
    grid-template-columns: 1fr 240px;
    gap: 14px 24px;
  }
  .driver {
    gap: 16px;
  }
  .cars button {
    gap: 6px;
  }
  .multi .driver {
    grid-template-columns: 1fr;
  }
  .multi .identity span {
    display: none;
  }
}
@container race (max-width: 740px) {
  .garage {
    --edge: 16px;
  }
  header {
    gap: 7px;
  }
  h1 {
    font-size: var(--font-size-heading);
    margin-left: 0;
  }
  header .race-segments button {
    padding: 0 8px;
  }
  .deck {
    grid-template-columns: 1fr;
  }
  .driver {
    grid-row: auto;
  }
  .cars button,
  .launch {
    min-height: 46px;
  }
  .cars {
    gap: 6px;
  }
  .multi .deck {
    gap: 12px;
  }
  .multi .paints,
  .multi .launch {
    grid-column: 1/-1;
  }
  .multi .cars i,
  .keys {
    display: none;
  }
  .multi h2 {
    font-size: var(--font-size-heading);
    gap: 6px;
  }
  .multi h2 small,
  .multi h2 i {
    padding: 3px 4px;
  }
  .multi .cars {
    grid-template-columns: 1fr 1fr;
    grid-auto-flow: row;
  }
  .multi .cars button {
    font-size: var(--font-size-control);
  }
  .arrows button {
    width: 36px;
    height: 46px;
  }
  .dock {
    padding-block: 16px 16px;
  }
}
@container race (max-width: 480px) {
  .garage:not(.multi) .driver {
    grid-template-columns: 1fr;
    gap: 12px;
  }
  .garage:not(.multi) .identity {
    display: grid;
    grid-template-columns: 1fr auto;
    align-items: center;
  }
  .identity span {
    grid-column: 1 / -1;
  }
  .multi .stats {
    gap: 3px;
  }
  .multi .stats strong {
    font-size: var(--font-size-control);
  }
  header .race-segments svg {
    display: none;
  }
  .cars i {
    font-size: var(--font-size-control);
  }
  .cars button {
    font-size: var(--font-size-control);
  }
  .identity span {
    line-height: 1.3;
  }
  h2 {
    font-size: var(--font-size-4xl);
  }
}
@container race (max-height: 600px) {
  .garage {
    --edge: 14px;
    grid-template-rows: auto minmax(120px, 1fr) auto;
  }
  header {
    padding: 6px 0;
  }
  h1,
  h2 {
    font-size: var(--font-size-heading);
  }
  .dock {
    padding: 10px 0;
  }
  .deck,
  .driver,
  .multi .driver {
    gap: 8px 14px;
  }
  .identity span {
    display: none;
  }
  .stats div {
    gap: 2px;
  }
  .stats strong {
    font-size: var(--font-size-title);
  }
  .stats i {
    height: 4px;
  }
  .cars button,
  .launch,
  .multi .cars button {
    min-height: 36px;
    font-size: var(--font-size-control);
  }
  .cars i {
    font-size: var(--font-size-control);
  }
  .paints i {
    height: 20px;
  }
  .paints button {
    gap: 2px;
  }
}
@container race (max-height: 600px) and (min-width: 440px) and (orientation: landscape) {
  .multi {
    grid-template-rows: auto minmax(72px, 1fr) auto;
  }
  .deck {
    grid-template-columns: 1fr 32%;
  }
  .driver {
    grid-row: 1/3;
  }
  .multi .paints,
  .multi .launch {
    grid-column: auto;
  }
  .multi .driver {
    grid-template-columns: 1fr;
  }
  .multi .identity {
    display: flex;
    justify-content: space-between;
    align-items: center;
  }
  .multi .top-speed {
    margin-top: 0;
  }
  .multi .stats {
    gap: 4px;
  }
  .multi .stats div {
    grid-template-columns: auto auto;
    align-items: center;
  }
  .multi .stats i {
    grid-column: 1/-1;
  }
  .multi .stats strong {
    font-size: var(--font-size-meta);
  }
  .multi .cars {
    grid-auto-flow: column;
    grid-template-columns: repeat(4, 1fr);
  }
  .multi .cars i,
  .multi h2 small {
    display: none;
  }
}
@container race (max-width: 390px) {
  header {
    gap: 5px;
  }
  h1 {
    font-size: var(--font-size-title);
    white-space: nowrap;
  }
  header .race-segments button {
    padding: 0 6px;
  }
  .multi h2 {
    gap: 4px;
    font-size: var(--font-size-title);
  }
}
@container race (max-width: 340px) {
  h1 .race-mark {
    display: none;
  }
}
@container race (max-width: 640px) and (max-height: 600px) and (min-width: 440px) and (orientation: landscape) {
  .garage {
    --edge: 10px;
  }
  .deck {
    grid-template-columns: 1fr 36%;
  }
  .paints {
    gap: 5px;
  }
  .paints button {
    white-space: nowrap;
  }
  .cars i {
    display: none;
  }
}
@container race (orientation: landscape) and (max-width: 539px) {
  .garage {
    grid-template-rows: auto minmax(72px, 1fr) auto;
  }
  .garage:not(.multi) .driver {
    grid-template-columns: 0.85fr 1.15fr;
    gap: 6px;
  }
  .garage:not(.multi) .identity {
    display: block;
  }
  .driver h2 {
    font-size: var(--font-size-title);
    gap: 4px;
  }
  .driver h2 small {
    display: none;
  }
  .top-speed {
    font-size: var(--font-size-meta);
  }
  .multi .stats div {
    grid-template-columns: 1fr;
  }
  .deck,
  .multi .deck {
    gap: 6px;
  }
  .paints {
    gap: 3px;
  }
}
</style>
