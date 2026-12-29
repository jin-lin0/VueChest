<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, shallowRef } from 'vue'
import { recordGameResult } from '@/apps/game-center/profile'
import { STORAGE_KEYS } from '@/config/storage-keys'
import { getStorage, setStorage } from '@/lib/storage'
import BattleHud from './BattleHud.vue'
import Hangar from './Hangar.vue'
import RunOverlay from './RunOverlay.vue'
import { NeonSurvivorEngine } from './engine'
import { useSound } from './useSound'
import type { Core, Difficulty, GameHud } from './types'
import { isWeapon, resonances, starters, weapons, type Starter, type Upgrade } from './upgrades'

defineOptions({ name: 'NeonSurvivorApp' })
const canvas = ref<HTMLCanvasElement>()
const hud = shallowRef<GameHud>()
const phase = computed(() => hud.value?.phase ?? 'menu')
const starter = ref<Starter>('arc')
const core = ref<Core>('wind')
const difficulty = ref<Difficulty>('normal')
const bestScore = ref(getStorage<number>(STORAGE_KEYS.SURVIVOR_BEST_SCORE, 0) || 0)
const stored = getStorage<string[]>(STORAGE_KEYS.SURVIVOR_CODEX)
const discoveries = ref(Array.isArray(stored) ? stored : [])
const newNames = ref<string[]>([])
const { ensureAudio, playSound, soundEnabled, toggleSound } = useSound()
let engine: NeonSurvivorEngine | undefined
let observer: ResizeObserver | undefined

const sticks = ['move', 'aim'] as const
type Stick = (typeof sticks)[number]
const knobs = ref({ move: { x: 0, y: 0 }, aim: { x: 0, y: 0 } })
const pointers = new Map<Stick, number>()

function updateHud(state: GameHud) {
  const previous = hud.value
  hud.value = state
  if (state.inventory !== previous?.inventory) {
    const rewards = [
      ...state.inventory.filter((card) => ['进化', '异变', '遗物', '星铸'].includes(card.category)),
      ...state.links.map((id) => ({ id, title: resonances[id].title })),
    ]
    const fresh = rewards.filter(({ id }) => !discoveries.value.includes(id))
    if (fresh.length) {
      discoveries.value.push(...fresh.map(({ id }) => id))
      for (const card of fresh) {
        if ('category' in card && isWeapon(card.id) && !starters.includes(card.id)) {
          newNames.value.push(`解锁初始武器 · ${weapons[card.id].title}`)
        } else newNames.value.push(card.title)
      }
      setStorage(STORAGE_KEYS.SURVIVOR_CODEX, [...discoveries.value])
    }
  }
  if (previous?.phase === state.phase || state.phase === 'playing') return
  pointers.clear()
  for (const key of sticks) knobs.value[key] = { x: 0, y: 0 }
  if (state.phase !== 'victory' && state.phase !== 'gameover') return
  if (state.score > bestScore.value) {
    bestScore.value = state.score
    setStorage(STORAGE_KEYS.SURVIVOR_BEST_SCORE, state.score)
  }
  recordGameResult('neon-survivor', {
    score: state.score,
    won: state.phase === 'victory',
    duration: state.elapsed,
    metadata: {
      kills: state.kills,
      level: state.level,
      difficulty: difficulty.value,
      starter: starter.value,
      core: state.core,
      missions: state.completed,
      parries: state.parries,
    },
  })
}

function launch() {
  ensureAudio()
  newNames.value = []
  engine?.start(difficulty.value, starter.value, core.value)
  canvas.value?.focus()
}

function leave() {
  engine?.stop()
  hud.value = undefined
}

function resume() {
  engine?.resume()
  canvas.value?.focus()
}

function pause() {
  if (phase.value === 'playing') engine?.pause()
}

function choose(id: Upgrade) {
  engine?.choose(id)
  if (phase.value === 'playing') canvas.value?.focus()
}

function dash() {
  if (engine?.input) engine.input.dashQueued = true
}
function overdrive() {
  if (engine?.input) engine.input.overdriveQueued = true
}

function onKeyDown(event: KeyboardEvent) {
  if (event.metaKey || event.ctrlKey || event.altKey || event.defaultPrevented) return
  const key = event.key.toLowerCase()
  const state = phase.value
  if (state === 'playing') {
    if (
      [
        'w',
        'a',
        's',
        'd',
        'j',
        'arrowup',
        'arrowdown',
        'arrowleft',
        'arrowright',
        ' ',
        'shift',
        'e',
      ].includes(key)
    ) {
      event.preventDefault()
      engine?.input?.keys.add(key)
    }
    if (!event.repeat) {
      if (key === ' ' || key === 'shift') dash()
      if (key === 'e') overdrive()
      if (key === 'escape' || key === 'p') pause()
    }
    return
  }
  if (event.repeat) return
  if (state === 'levelup') {
    const card = hud.value?.choices[Number(key) - 1]
    if (card) choose(card.id)
    if (key === 'r') engine?.reroll()
  } else if (state === 'paused') {
    if (key === 'escape' || key === 'p') resume()
  } else if (
    key === 'enter' &&
    !(event.target instanceof Element && event.target.closest('button,[role="dialog"]'))
  ) {
    event.preventDefault()
    launch()
  }
}

function onKeyUp(event: KeyboardEvent) {
  engine?.input?.keys.delete(event.key.toLowerCase())
}

function aim(event: PointerEvent) {
  if (!canvas.value || event.pointerType !== 'mouse') return
  const rect = canvas.value.getBoundingClientRect()
  engine?.aim(event.clientX - rect.left, event.clientY - rect.top)
}

function fire(event: PointerEvent) {
  if (
    !engine?.input ||
    phase.value !== 'playing' ||
    event.pointerType !== 'mouse' ||
    event.button !== 0
  )
    return
  aim(event)
  engine.input.firing = true
  canvas.value?.setPointerCapture(event.pointerId)
}
function release() {
  if (engine?.input) engine.input.firing = false
}

function moveStick(event: PointerEvent, key: Stick) {
  if (!engine?.input || phase.value !== 'playing') return
  const target = event.currentTarget as HTMLElement
  if (event.type === 'pointerdown' && !pointers.has(key)) {
    target.setPointerCapture(event.pointerId)
    pointers.set(key, event.pointerId)
  }
  if (pointers.get(key) !== event.pointerId) return
  const rect = target.getBoundingClientRect()
  const max = rect.width * 0.3
  const x = event.clientX - rect.left - rect.width / 2,
    y = event.clientY - rect.top - rect.height / 2
  const length = Math.max(max, Math.hypot(x, y))
  const value = { x: x / length, y: y / length }
  knobs.value[key] = { x: value.x * max, y: value.y * max }
  if (key === 'move') engine.input.moveStick = value
  else engine.input.aimStick = value
}

function resetStick(event: PointerEvent, key: Stick) {
  if (!engine?.input || pointers.get(key) !== event.pointerId) return
  pointers.delete(key)
  knobs.value[key] = { x: 0, y: 0 }
  if (key === 'move') engine.input.moveStick = { x: 0, y: 0 }
  else engine.input.aimStick = { x: 0, y: 0 }
}

function visibility() {
  if (document.hidden) pause()
}

onMounted(() => {
  if (!canvas.value) return
  engine = new NeonSurvivorEngine(canvas.value, updateHud, playSound)
  observer = new ResizeObserver(() => engine?.resize())
  observer.observe(canvas.value)
  window.addEventListener('keydown', onKeyDown)
  window.addEventListener('keyup', onKeyUp)
  window.addEventListener('blur', pause)
  document.addEventListener('visibilitychange', visibility)
})
onUnmounted(() => {
  engine?.stop()
  observer?.disconnect()
  window.removeEventListener('keydown', onKeyDown)
  window.removeEventListener('keyup', onKeyUp)
  window.removeEventListener('blur', pause)
  document.removeEventListener('visibilitychange', visibility)
})
</script>

<template>
  <div class="survivor-app">
    <canvas
      ref="canvas"
      :tabindex="phase === 'playing' ? 0 : -1"
      aria-label="星渊战场"
      @pointermove="aim"
      @pointerdown="fire"
      @lostpointercapture="release"
      @contextmenu.prevent
    ></canvas>
    <Hangar
      v-if="!hud"
      v-model:starter="starter"
      v-model:core="core"
      v-model:difficulty="difficulty"
      :best="bestScore"
      :sound="soundEnabled"
      :discoveries="discoveries"
      @launch="launch"
      @sound-toggle="toggleSound"
    />
    <template v-else-if="hud.phase === 'playing'">
      <BattleHud :hud="hud" @pause="pause" @dash="dash" @overdrive="overdrive" />
      <div
        v-for="key in sticks"
        :key="key"
        class="stick"
        :class="key"
        @pointerdown.prevent="moveStick($event, key)"
        @pointermove="moveStick($event, key)"
        @lostpointercapture="resetStick($event, key)"
        @pointerup="resetStick($event, key)"
        @pointercancel="resetStick($event, key)"
      >
        <span :style="{ transform: 'translate(' + knobs[key].x + 'px,' + knobs[key].y + 'px)' }">{{
          key === 'move' ? '移动' : '瞄准'
        }}</span>
      </div>
    </template>
    <RunOverlay
      v-else
      :hud="hud"
      :sound="soundEnabled"
      :best="bestScore"
      :discoveries="newNames"
      @choose="choose"
      @resume="resume"
      @launch="launch"
      @leave="leave"
      @sound-toggle="toggleSound"
      @reroll="engine?.reroll()"
      @buy="engine?.buy($event)"
    />
  </div>
</template>

<style scoped>
.survivor-app {
  --digits: 'Avenir Next', 'Segoe UI', system-ui, sans-serif;
  --cyan: #6feaff;
  --gold: #ffbc62;
  /* 淡出时不占首页布局空间，也不随播放条恢复而缩小。 */
  position: fixed;
  inset: 0;
  overflow: hidden;
  color: #f2f8ff;
  background: #030915;
  isolation: isolate;
  user-select: none;
}
:where(.survivor-app) :deep(button) {
  cursor: pointer;
  color: inherit;
  background: none;
  border: 0;
  touch-action: manipulation;
}
.survivor-app :deep(button:focus-visible) {
  outline: 3px solid #fff;
  outline-offset: 2px;
}
.survivor-app :deep(kbd) {
  font: 700 var(--font-size-caption) var(--digits);
  line-height: 1;
  padding: 3px 5px;
  border-radius: 4px;
  border: 1px solid #acc8e859;
  background: #1725359c;
}
canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  outline: 0;
  cursor: crosshair;
  touch-action: none;
}
.stick {
  display: none;
}
@media (pointer: coarse), (max-width: 700px) {
  .stick {
    position: absolute;
    bottom: max(18px, env(safe-area-inset-bottom));
    width: clamp(88px, 27vw, 118px);
    aspect-ratio: 1;
    touch-action: none;
    border: 1px solid #89dfff65;
    background: #1020365c;
    display: grid;
    place-items: center;
    border-radius: 50%;
  }
  .move {
    left: max(12px, env(safe-area-inset-left));
  }
  .aim {
    right: max(12px, env(safe-area-inset-right));
  }
  .stick span {
    display: grid;
    place-items: center;
    color: #ceefff;
    width: 43%;
    aspect-ratio: 1;
    font-size: var(--font-size-meta);
    border-radius: 50%;
    background: #4876a477;
    border: 1px solid #9aeaff88;
    pointer-events: none;
  }
}
</style>
