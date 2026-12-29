<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowReactive, shallowRef, triggerRef } from 'vue'
import {
  ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ChevronLeft, Flag, MountainSnow, Pause,
  Play, RotateCcw, Shield, Timer, Trophy, Volume2, VolumeX, Waves, Wind, Snowflake, Mountain, Cloud, Sunrise, Anchor, X, Compass,
} from '@lucide/vue'
import { RiverAudio } from './audio'
import {
  formatTime, maxHull, rapids, Run, stages, type Direction,
} from './course'
import { actions, instrument, units } from './instruments'
import { advance } from './journey'
import type { OzakiProgress } from '../game-center/profile'
import { approach, feats, mantleTime, riskLines, type Stage } from './routes'
import { BoatMotion } from './motion'
import { River3DRenderer } from './river3d'

defineOptions({ name: 'OzakiRapids' })

const props = defineProps<{ best: number; progress: OzakiProgress }>()
const emit = defineEmits<{ finish: [run: Run]; exit: [] }>()
const canvas = ref<HTMLCanvasElement>()
const checkpoint = shallowRef(props.progress)
const run = shallowRef(new Run(checkpoint.value.completed as Stage))
const practice = ref(false)
const choosing = ref(false)
const chapter = computed(() => run.value.chapter)
const won = computed(() => run.value.phase === 'won')
const last = computed(() => run.value.stage === stages.length - 1)
const totals = computed(() => advance(checkpoint.value, run.value))
const hud = computed(() => instrument(run.value))
const icons = [Waves, Cloud, Mountain, Waves, Wind, Snowflake, Mountain, Sunrise]
const distance = computed(() => run.value.stage === 6 ? '24 点' : chapter.value.length + ' m')
const title = computed(() => {
  if (ready.value) return chapter.value.title
  if (paused.value) return '已暂停'
  if (!won.value) return run.value.failure
  if (practice.value) return '试练成功'
  return last.value ? '八项完成' : '挑战成功'
})
const launchText = computed(() => {
  if (ready.value || paused.value) return (paused.value ? '继续' : '开始') + actions[run.value.stage]
  if (!won.value) return '重试本关'
  if (practice.value) return '再练一次'
  return last.value ? '重新挑战' : '下一项'
})
const muted = ref(false)
const unavailable = ref(false)
const loading = ref(false)
const playing = computed(() => run.value.phase === 'running')
const ready = computed(() => run.value.phase === 'ready')
const paused = computed(() => run.value.phase === 'paused')
const buttons = [
  ['ArrowLeft', '←', ArrowLeft], ['ArrowRight', '→', ArrowRight], ['ArrowUp', '↑', ArrowUp],
  ['ArrowDown', '↓', ArrowDown], ['Space', '空格', Anchor],
] as const
const directions = computed(() => buttons.filter(([key]) => chapter.value.buttons[key]))
function controlLabel(key: Direction) {
  return key === hud.value.prompt && hud.value.action ? hud.value.action : chapter.value.buttons[key]
}
const held = shallowReactive(new Map<string | number, Direction>())
const keys = computed(() => new Set(held.values()))
const changes: { at: number; keys: ReadonlySet<Direction> }[] = []
let stepKeys: ReadonlySet<Direction> = keys.value
const audio = new RiverAudio()
const motion = new BoatMotion()
const step = 1 / 60
const epsilon = 1e-9
let renderer: River3DRenderer | null = null
let observer: ResizeObserver
let motionPreference: MediaQueryList
let animation = 0
let previous: number | undefined
let lastHud = 0
let remainder = 0
let elapsed = 0
let endingUntil = 0
let reducedMotion = false

function input(event: KeyboardEvent | PointerEvent, direction?: Direction) {
  const id = 'pointerId' in event ? event.pointerId : event.key
  if (!playing.value || held.get(id) === direction) return
  if (direction) held.set(id, direction)
  else held.delete(id)
  // 按钮立即亮起。每次变化留下当时的组合，保留两帧之间的短按。
  changes.push({ at: event.timeStamp, keys: keys.value })
}

function clearInput() {
  held.clear()
  changes.length = 0
  stepKeys = keys.value
}

function draw(delta = 0) {
  if (!renderer || unavailable.value || loading.value) return
  const pose = motion.sample(run.value, remainder / step)
  const intro = ready.value ? 1 : reducedMotion ? 0 : Math.max(0, 1 - pose.seconds / 0.8) ** 2
  renderer.render(pose, elapsed, intro, reducedMotion, delta)
}

function refreshIdle() {
  if (playing.value) return
  cancelAnimationFrame(animation)
  previous = undefined
  if (!renderer || document.hidden || unavailable.value || loading.value) return
  if ((ready.value || elapsed < endingUntil) && !reducedMotion) animation = requestAnimationFrame(frame)
  else draw()
}

function motionChanged() {
  reducedMotion = motionPreference.matches
  if (reducedMotion) endingUntil = 0
  refreshIdle()
}

function resize() {
  if (!renderer || unavailable.value) return
  renderer.resize()
  refreshIdle()
}

function frame(now: number) {
  if (ready.value && previous !== undefined && now - previous < 32) {
    animation = requestAnimationFrame(frame)
    return
  }
  const delta = previous === undefined ? 0 : Math.min((now - previous) / 1000, 0.1)
  previous = now
  elapsed += delta
  const current = run.value
  if (current.phase === 'running') {
    remainder += delta
    while (remainder >= step - epsilon && current.phase === 'running') {
      // 按每一步结束的时刻取输入。落在边界上的变化从下一步生效。
      const end = now - (remainder - step) * 1000
      let taps: Set<Direction> | undefined
      while (changes.length && changes[0].at < end - epsilon * 1000) {
        const next = changes.shift()!.keys
        // 按下和松开可能落在同一个物理步。短按至少生效一步，下一步仍按真实松开状态处理。
        for (const key of next) {
          if (!stepKeys.has(key)) (taps ??= new Set()).add(key)
        }
        stepKeys = next
      }
      motion.capture(current)
      const effect = current.step(step, taps ? new Set([...stepKeys, ...taps]) : stepKeys)
      if (effect) audio.effect(effect)
      remainder = Math.max(0, remainder - step)
    }
    if (now - lastHud >= 1000 / 30 || current.phase !== 'running') {
      triggerRef(run)
      lastHud = now
    }
    if (current.phase === 'running') {
      audio.current(current.speed, current.stage === 0 ? rapids(current.meters)
        : current.stage === 3 ? 1 - current.charge : Math.abs(current.lean) * 0.44)
    } else {
      clearInput()
      audio.current(0, 0)
      if (current.phase === 'won' && !reducedMotion) {
        if (current.stage === 7) endingUntil = elapsed + 2.25
        if (current.stage === 6) endingUntil = elapsed + mantleTime
        if (current.stage === 1 || current.stage === 2) endingUntil = elapsed + approach.settle
      }
      if (!practice.value) emit('finish', current)
    }
  }
  draw(delta)
  if (playing.value || (!reducedMotion && (ready.value || elapsed < endingUntil))) {
    animation = requestAnimationFrame(frame)
  }
}

async function prepare() {
  const current = renderer
  if (!current) return
  cancelAnimationFrame(animation)
  loading.value = true
  try {
    await current.prepareStage(run.value.stage,reducedMotion)
    if (current !== renderer) return
    loading.value = false
    refreshIdle()
  } catch {
    if (current !== renderer) return
    loading.value = false
    unavailable.value = true
  }
}

function back() {
  if (unavailable.value || loading.value) emit('exit')
  else if (choosing.value) choosing.value = false
  else if (practice.value) select(props.progress.completed, false)
  else emit('exit')
}

function select(index: number, training: boolean) {
  if (playing.value || unavailable.value || loading.value) return
  choosing.value = false
  practice.value = training
  checkpoint.value = props.progress
  run.value = new Run(index as Stage)
  clearInput()
  elapsed = remainder = endingUntil = 0
  void prepare()
}

function start() {
  if (document.hidden || unavailable.value || loading.value || playing.value || choosing.value) return
  if (won.value && !practice.value) {
    select(last.value ? 0 : run.value.stage + 1, false)
    return
  }
  cancelAnimationFrame(animation)
  const resuming = paused.value
  if (!ready.value && !resuming) run.value = new Run(run.value.stage)
  run.value.start()
  if (!resuming) {
    endingUntil = 0
    remainder = 0
    motion.capture(run.value)
  }
  triggerRef(run)
  if (!muted.value) enableSound()
  previous = undefined
  animation = requestAnimationFrame(frame)
}

function pause() {
  if (!playing.value) return
  cancelAnimationFrame(animation)
  clearInput()
  run.value.pause()
  triggerRef(run)
  audio.current(0, 0)
}

function enableSound() {
  try {
    audio.enable()
  } catch {
    audio.dispose()
    muted.value = true
  }
}

function toggleSound() {
  muted.value = !muted.value
  if (muted.value) audio.dispose()
  else if (playing.value) enableSound()
}

function keyDown(event: KeyboardEvent) {
  if (event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return
  if (event.target instanceof HTMLElement && event.target.closest('input, textarea, select, [contenteditable]')) return
  if (choosing.value) {
    if (event.key === 'Escape') choosing.value = false
    return
  }
  const code = event.key === ' ' ? 'Space' : event.key
  const direction = directions.value.find(([key]) => key === code)?.[0]
  if (direction && playing.value) {
    event.preventDefault()
    input(event, direction)
    return
  }
  if (event.repeat) return
  if (event.key === 'Escape') {
    if (playing.value) pause()
    else if (paused.value) start()
    return
  }
  if (event.target instanceof HTMLButtonElement) return
  if (event.key === ' ' || (event.key === 'Enter' && !playing.value)) {
    event.preventDefault()
    if (playing.value) pause()
    else start()
  }
}

function keyUp(event: KeyboardEvent) {
  input(event)
}

function press(event: PointerEvent, direction: Direction) {
  if (event.button !== 0) return
  const control = event.currentTarget as HTMLButtonElement
  control.setPointerCapture(event.pointerId)
  input(event, direction)
}

function visibilityChanged() {
  if (document.hidden) pause()
  refreshIdle()
}

function contextLost(event: Event) {
  event.preventDefault()
  cancelAnimationFrame(animation)
  pause()
  unavailable.value = true
  renderer?.dispose()
  renderer = null
}

function initializeRenderer() {
  if (renderer || !canvas.value) return
  try {
    renderer = new River3DRenderer(canvas.value)
  } catch {
    unavailable.value = true
    return
  }
  // 恢复后的上下文没有任何纹理或程序。保留当前物理进度，准备好后仍须手动继续。
  unavailable.value = false
  void prepare()
}

onMounted(() => {
  const surface = canvas.value!
  motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)')
  reducedMotion = motionPreference.matches
  motionPreference.addEventListener('change', motionChanged)
  observer = new ResizeObserver(resize)
  observer.observe(surface)
  surface.addEventListener('webglcontextlost', contextLost)
  surface.addEventListener('webglcontextrestored', initializeRenderer)
  initializeRenderer()
  window.addEventListener('keydown', keyDown)
  window.addEventListener('keyup', keyUp)
  window.addEventListener('blur', pause)
  document.addEventListener('visibilitychange', visibilityChanged)
})

onBeforeUnmount(() => {
  cancelAnimationFrame(animation)
  observer?.disconnect()
  motionPreference?.removeEventListener('change', motionChanged)
  canvas.value?.removeEventListener('webglcontextlost', contextLost)
  canvas.value?.removeEventListener('webglcontextrestored', initializeRenderer)
  renderer?.dispose()
  renderer = null
  audio.dispose()
  window.removeEventListener('keydown', keyDown)
  window.removeEventListener('keyup', keyUp)
  window.removeEventListener('blur', pause)
  document.removeEventListener('visibilitychange', visibilityChanged)
})
</script>

<template>
  <div class="rapids" :class="[run.phase, { choosing, finale: (last || run.stage === 6) && won, landing: won && (run.stage === 1 || run.stage === 2) }]">
    <canvas ref="canvas" :aria-label="chapter.sport + '赛道'" />
    <header>
      <template v-if="!playing">
        <button aria-label="返回" @click="back">
          <ChevronLeft />
        </button>
        <strong class="brand"><MountainSnow />尾崎八项</strong>
      </template>
      <template v-else>
        <div v-if="run.stage === 0 || run.stage === 5" class="hull" :aria-label="(run.stage ? '防护' : '艇身耐久') + ' ' + run.hull + ' / ' + maxHull" role="img">
          <Shield :size="18" />
          <i v-for="part in maxHull" :key="part" :class="{ intact: part <= run.hull }" />
        </div>
        <span v-else>0{{ run.stage + 1 }} / 08</span>
        <span v-if="chapter.quota"><Flag :size="17" />{{ run.passed }}/{{ chapter.quota }}</span>
        <span><Timer :size="17" />{{ formatTime(run.seconds) }}</span>
      </template>
      <button class="sound" :aria-label="muted ? '开启声音' : '静音'" @pointerdown.prevent @click="toggleSound">
        <VolumeX v-if="muted" :size="20" /><Volume2 v-else :size="20" />
      </button>
      <button v-if="playing" aria-label="暂停" title="暂停 (Esc)" @click="pause"><Pause :size="20" /></button>
    </header>

    <p v-if="unavailable" role="alert">无法加载赛道</p>
    <template v-else-if="playing">
      <div class="progress">
        <span>{{ hud.distance }}</span>
        <div class="track">
          <div :style="{ transform: 'scaleX(' + hud.progress + ')' }" />
          <i v-for="gate in chapter.marks" :key="gate.at" :style="{ left: gate.at / chapter.length * 100 + '%' }" />
        </div>
        <span>{{ hud.speed }}</span>
      </div>
      <div v-if="run.immunity > 1.25" class="impact" />
      <strong v-if="run.bonusTime > 0" class="bonus">
        <Flag v-if="!run.bonusLabel" /><span v-else>{{ run.bonusLabel }}</span> +{{ run.bonusValue }}
        <small v-if="run.bonusLabel && run.streak > 1">{{ run.streak }} 连</small>
      </strong>
      <div class="instruments" :class="{ urgent: hud.alert, now: hud.active }">
        <template v-if="hud.dial">
          <div class="dial" :class="{ aligned: hud.dial.aligned }">
            <i :style="{ transform: 'translate(' + hud.dial.dx + 'px,' + hud.dial.dy + 'px)' }" />
          </div>
          <span>{{ hud.dial.label }} {{ hud.dial.distance }}</span>
        </template>
        <span v-if="hud.meter">{{ hud.meter }} {{ Math.round(hud.fill * 100) }}%</span>
        <div v-if="hud.meter" class="track"><div :style="{ transform: 'scaleX(' + hud.fill + ')' }" /></div>
        <strong v-if="hud.cue">{{ hud.cue }}</strong>
        <span v-if="hud.line && !hud.alert" class="feat">{{ hud.line }}</span>
      </div>
      <div class="controls">
        <button
          v-for="[direction, , icon] in directions" :key="direction"
          :aria-label="controlLabel(direction)"
          :class="{ active: keys.has(direction), prompt: hud.active && direction === hud.prompt }"
          @pointerdown.prevent="press($event, direction)"
          @pointerup="input($event)"
          @pointercancel="input($event)"
          @lostpointercapture="input($event)"
          @contextmenu.prevent
        >
          <component :is="icon" v-if="direction !== 'Space'" />
          <span v-if="!direction.endsWith('Left') && !direction.endsWith('Right')">{{ controlLabel(direction) }}</span>
        </button>
      </div>
    </template>

    <section v-else-if="choosing" class="itinerary" aria-label="单项试练">
      <div class="roster-title">
        <h2>单项试练</h2>
        <button aria-label="关闭" @click="choosing = false"><X /></button>
      </div>
      <div class="roster">
        <button v-for="(item, index) in stages" :key="item.title" @click="select(index, true)">
          <b>0{{ index + 1 }}</b>
          <span>{{ item.title }}<small>{{ item.sport }}</small></span>
          <component :is="icons[index]" :size="22" />
        </button>
      </div>
      <button class="secondary" @click="select(progress.completed, false)">返回八项挑战</button>
    </section>

    <section v-else>
      <div class="chapter">
        <b>0{{ run.stage + 1 }}</b> / 0{{ stages.length }}
        <i v-for="(item, index) in stages" :key="item.title" :class="{ current: index === run.stage, done: !practice && index < progress.completed }" />
        <span v-if="practice">试练</span>
      </div>
      <h1>{{ title }}</h1>
      <div v-if="ready" class="course">
        <component :is="icons[run.stage]" :size="20" /> {{ chapter.sport }} <span>{{ distance }}</span> {{ chapter.goal }}
      </div>
      <dl v-else>
        <div><dt>{{ chapter.sport }}</dt><dd>{{ run.stage === 6 ? run.passed + ' 点' : Math.floor(run.meters) + ' m' }}</dd></div>
        <div><dt>{{ units[run.stage] }}</dt><dd>{{ run.stage === 7 ? Math.round(run.rotation) + '°' : run.passed + '/' + chapter.marks.length }}</dd></div>
        <div><dt>用时</dt><dd>{{ formatTime(run.seconds) }}</dd></div>
        <div><dt>得分</dt><dd>{{ run.score }}</dd></div>
      </dl>
      <p v-if="won && run.bonusTime > 0 && run.bonusLabel" class="record feat">
        {{ run.bonusLabel }} +{{ run.bonusValue }}
      </p>
      <p v-if="ready || run.stylePoints" class="record feat">
        <Trophy :size="16" /><template v-if="ready">{{ feats[run.stage] }} · +300</template>
        <template v-else>技巧 +{{ run.stylePoints }} · {{ run.bestStreak }} 连</template>
        <template v-if="ready && riskLines[run.stage].length"> · 险线 +450</template>
        <template v-if="!ready && run.risks"> · 险线 {{ run.risks }}/{{ riskLines[run.stage].length }}</template>
        <template v-if="!ready && run.links"> · 连招 {{ run.links }}</template>
      </p>
      <p v-if="!practice && (won || ready && progress.completed)" class="record">
        八项累计 {{ formatTime(won ? totals.seconds : progress.seconds) }} · {{ won ? totals.score : progress.score }} 分
      </p>
      <p v-if="!practice && Number.isFinite(best)" class="record"><Trophy :size="16" />八项最佳 {{ formatTime(best) }}</p>
      <div class="options">
        <button class="launch" :disabled="loading" :aria-busy="loading" @click="start">
          <Play v-if="ready || paused || won" :size="18" fill="currentColor" /><RotateCcw v-else :size="18" />
          {{ loading ? '准备中' : launchText }} <ArrowRight :size="20" />
        </button>
        <button v-if="!paused" class="secondary practice" :disabled="loading" @click="choosing = true"><Compass :size="18" />单项试练</button>
        <button v-else class="secondary" @click="select(run.stage, practice)"><RotateCcw :size="17" />重试本关</button>
      </div>
      <div v-if="ready || paused" class="bindings">
        <kbd>←</kbd><kbd>→</kbd> {{ run.stage === 6 ? '横移' : '转向' }}
        <template v-for="[direction, label] in directions.slice(2)" :key="direction">
          <kbd>{{ label }}</kbd> {{ chapter.buttons[direction] }}
        </template>
        <kbd>Esc</kbd> 暂停
      </div>
    </section>
  </div>
</template>

<style scoped>
.rapids {
  --gold: #ffca62;
  --edge: clamp(16px, 3.5vmin, 40px);
  position: fixed;
  inset: 0;
  isolation: isolate;
  overflow: hidden;
  color: #fffbea;
  background: #123846;
  font-size: var(--font-size-body);
  font-variant-numeric: tabular-nums;
  user-select: none;
}
canvas, .rapids::before, .impact {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
}
canvas { z-index: -2; }
.rapids::before {
  content: '';
  z-index: -1;
  background: #061f2dd6;
}
.ready::before {
  background: linear-gradient(90deg, #061d29ed, #082533a3 32%, transparent 63%),
    linear-gradient(0deg, #03273580, transparent 25%);
}
.running::before { background: linear-gradient(#032331dc, #04263491 80px, transparent 155px); }
@media (prefers-reduced-motion: no-preference) {
  :is(.finale,.landing):not(.choosing)::before, :is(.finale,.landing):not(.choosing) section {
    animation: surface 2.14s ease-out both;
  }
  .landing:not(.choosing)::before, .landing:not(.choosing) section { animation-duration: 1.65s; }
  @keyframes surface {
    0%, 66% { opacity: 0; visibility: hidden; }
    100% { opacity: 1; visibility: visible; }
  }
}
header, header span, .brand, .hull, .progress, button, .chapter, .course, .record, .bindings, dl, .bonus {
  display: flex;
  align-items: center;
  gap: 8px;
}
header {
  position: relative;
  z-index: 1;
  margin: max(var(--edge), env(safe-area-inset-top)) max(var(--edge), env(safe-area-inset-right)) 0
    max(var(--edge), env(safe-area-inset-left));
  gap: clamp(10px, 2vw, 28px);
  font-size: var(--font-size-title);
  font-weight: 800;
}
.brand { letter-spacing: 0.16em; }
.brand svg, .record, header span svg, .hull svg, .course svg { color: var(--gold); }
button {
  justify-content: center;
  width: 44px;
  height: 44px;
  border: 1px solid #fff6df4a;
  border-radius: 50%;
  background: #082534ad;
  color: inherit;
  font-size: var(--font-size-control);
  cursor: pointer;
  touch-action: manipulation;
}
button:focus-visible { outline: 3px solid white; outline-offset: 4px; }
button:active { transform: scale(0.96); }
@media (hover: hover) {
  button:hover { border-color: var(--gold); filter: brightness(1.13); }
}
.sound { margin-left: auto; }
section, [role='alert'] {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  justify-content: safe center;
  align-items: center;
  padding: max(86px, env(safe-area-inset-top)) 16px max(28px, env(safe-area-inset-bottom));
  overflow-y: auto;
}
.ready section {
  align-items: flex-start;
  padding-left: max(8vw, env(safe-area-inset-left));
}
.chapter {
  gap: 5px;
  font-weight: 700;
  letter-spacing: 0.07em;
}
.chapter b { color: var(--gold); font-size: var(--font-size-heading); }
.chapter i, .hull i {
  width: 14px;
  height: 7px;
  background: #e7faf549;
  transform: skewX(-18deg);
}
.chapter i:first-of-type { margin-left: 10px; }
.chapter i.current { background: var(--gold); }
.chapter i.done { background: #84ecd3; }
h1 {
  margin: 1.5vh 0 2.2vh;
  font-size: clamp(36px, min(7.5vw, 12vh), 108px);
  font-weight: 1000;
  letter-spacing: 0.035em;
  line-height: 1.16;
  transform: skewX(-9deg);
  text-shadow: 0 4px #082c39, 0 8px 26px #07253570;
}
.course { font-weight: 700; font-size: var(--font-size-title); }
.course span { padding: 0 14px; margin: 0 6px; border-inline: 1px solid #ffffff63; line-height: 1; }
dl { gap: clamp(12px, 4vw, 44px); text-align: center; }
dt { color: #bfd8d9; font-size: var(--font-size-meta); }
dd { font-size: var(--font-size-heading); font-weight: 800; }
.record { margin-top: 1.8vh; font-weight: 700; flex-wrap: wrap; justify-content: center; }
.options {
  display: flex;
  align-items: center;
  gap: 18px;
  margin-top: clamp(20px, 5vh, 50px);
}
.launch {
  flex-shrink: 0;
  width: clamp(212px, 19vw, 276px);
  height: clamp(48px, 7vh, 66px);
  padding: 0 24px;
  gap: 14px;
  border: 0;
  border-radius: 10px;
  color: #122c34;
  background: linear-gradient(115deg, #ffdc7b, #ffab3f);
  box-shadow: 0 4px #ce621c, 0 10px 30px #061e2a70;
  font-weight: 900;
  letter-spacing: 0.12em;
}
.launch svg:last-child { margin-left: auto; }
.bindings { margin-top: 30px; gap: 5px; font-size: var(--font-size-meta); }
kbd {
  border: 1px solid #e0fff95c;
  border-bottom-width: 2px;
  padding: 0 5px;
  border-radius: 5px;
  background: #042031a3;
  font: 700 var(--font-size-control) var(--font-sans);
  line-height: 1.5;
}
kbd:nth-child(n+3) { margin-left: 10px; }
.hull { gap: 4px; }
.hull i { height: 14px; width: clamp(10px, 1.4vw, 20px); }
.hull .intact { background: var(--gold); }
.progress {
  margin: 10px max(var(--edge), env(safe-area-inset-right)) 0 max(var(--edge), env(safe-area-inset-left));
  gap: 16px;
  font-weight: 700;
  text-shadow: 0 1px 4px #072c37;
}
.track { position: relative; height: 5px; background: #061f2e99; flex: 1; }
.track div { height: 100%; background: var(--gold); transform-origin: left; }
.track i { position: absolute; top: -2px; width: 2px; height: 9px; background: #fffbea; }
.impact { box-shadow: inset 0 0 12vmin #f0451dcc; }
.bonus {
  position: absolute;
  top: max(102px, 18%);
  left: 50%;
  transform: translateX(-50%);
  padding: 5px 16px;
  border-radius: 24px;
  background: #083345db;
  color: var(--gold);
  font-size: var(--font-size-heading);
}
.bonus { white-space: nowrap; pointer-events: none; }
.bonus small { font-size: var(--font-size-meta); color: #9af6ce; }
.feat { color: var(--gold); }
button:disabled { cursor: wait; opacity: .7; }
.controls { display: none; }
@media (any-pointer: coarse), (max-width: 760px) {
  .bindings { display: none; }
  .controls {
    position: absolute;
    display: flex;
    gap: 10px;
    left: max(var(--edge), env(safe-area-inset-left));
    right: max(var(--edge), env(safe-area-inset-right));
    bottom: max(var(--edge), env(safe-area-inset-bottom));
    touch-action: none;
  }
  .controls button {
    width: clamp(44px, 14vmin, 78px);
    height: auto;
    aspect-ratio: 1;
    touch-action: none;
  }
  .controls button:nth-child(3) { margin-left: auto; }
  .controls button:nth-child(n+3) { flex-direction: column; gap: 0; font-size: var(--font-size-meta); }
  .controls .active { background: var(--gold); color: #153744; }
}
@media (orientation: portrait) {
  .ready::before { background: linear-gradient(#061e2ec2, #05263675 46%, transparent 66%); }
  .ready section { padding: max(14vh, 86px) 12px 20px; justify-content: flex-start; align-items: center; }
  h1 { font-size: clamp(40px, 12vw, 90px); }
  .options { margin-top: 3vh; }
}
@media (max-width: 520px) {
  header { gap: 8px; font-size: var(--font-size-control); }
  header span { gap: 3px; }
  .progress { gap: 8px; font-size: var(--font-size-meta); }
  dd { font-size: var(--font-size-title); }
  .course { flex-wrap: wrap; justify-content: center; font-size: var(--font-size-body); }
}
@media (max-width: 380px) {
  header span svg, .hull svg { display: none; }
}
@media (max-height: 520px) {
  section { padding-block: 66px 16px; }
  .bindings { display: none; }
  .options { margin-top: 14px; }
  .record { margin-top: 4px; }
  .progress { margin-top: 0; }
}
.rapids { touch-action: none; }
.rapids :is(button, section, div) { box-sizing: border-box; }
.rapids :is(dd, p, h2) { margin-inline: 0; }
.secondary, .roster button {
  padding: 0 18px;
  width: auto;
  border-radius: 10px;
  font-weight: 700;
  background: #082534b8;
}
.choosing::before { background: #041825cf; }
.rapids .itinerary {
  align-items: center;
  justify-content: safe center;
  padding: 82px 14px max(24px, env(safe-area-inset-bottom));
  gap: 18px;
  touch-action: pan-y;
}
.roster, .roster-title { width: min(100%, 650px); }
.roster-title { display: flex; align-items: center; justify-content: space-between; }
h2 { margin: 0; font-size: var(--font-size-heading); letter-spacing: .1em; }
.roster { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.roster button { height: clamp(62px, 10vh, 94px); gap: 20px; text-align: left; font-size: var(--font-size-title); }
.roster b { color: var(--gold); font-size: var(--font-size-heading); }
.roster small { display: block; color: #abd1dc; font-size: var(--font-size-meta); margin-top: 3px; }
.roster svg { margin-left: auto; }
.instruments {
  position: absolute;
  right: max(var(--edge), env(safe-area-inset-right));
  top: max(110px, 16%);
  display: grid;
  justify-items: center;
  gap: 6px;
  font-size: var(--font-size-control);
  font-weight: 700;
  text-shadow: 0 1px 5px #00182f;
}
.instruments :is(span, strong) {
  padding: 5px 10px;
  border-radius: 6px;
  background: #061e30cc;
}
.instruments .track { width: 100%; }
.instruments.now strong { color: #082534; background: var(--gold); text-shadow: none; }
.instruments.urgent strong, .instruments.urgent .track div { background: #cc401a; color: white; }
.dial {
  display: grid;
  place-items: center;
  width: 86px;
  height: 86px;
  border: 1px solid #ffffff80;
  border-radius: 50%;
  background: linear-gradient(transparent 49%, #ffffff45 50%, transparent 51%),
    linear-gradient(90deg, transparent 49%, #ffffff45 50%, transparent 51%), #052437a8;
}
.dial::before, .dial i { grid-area: 1 / 1; display: block; border-radius: 50%; }
.dial::before { content: ''; width: 26px; height: 26px; border: 1px solid white; }
.dial i { width: 10px; height: 10px; background: var(--gold); box-shadow: 0 0 6px #070e1a; }
.dial.aligned::before { background: #41c89a94; }
.dial.aligned i { background: white; }
.controls .prompt { border: 2px solid var(--gold); }
@media (max-width: 560px) {
  .options { gap: 12px; }
  .launch { width: min(51vw, 208px); padding-inline: 14px; letter-spacing: .02em; gap: 6px; }
  .secondary { padding-inline: 12px; gap: 4px; }
  .roster { gap: 8px; }
  .roster button { font-size: var(--font-size-control); padding: 0 6px; gap: 10px; }
  .roster svg { display: none; }
  .course span { padding: 0 6px; margin: 0; }
  .course { gap: 6px; max-width: 300px; }
  .controls { gap: 5px; }
  .bonus { left: var(--edge); transform: none; font-size: var(--font-size-control); padding: 5px 10px; }
  .instruments { font-size: var(--font-size-meta); }
  .chapter { gap: 4px; }
  .chapter i { width: 11px; }
  dl { gap: 10px; }
  dt { max-width: 6em; }
}
@media (max-height: 460px) {
  .instruments { top: 84px; font-size: var(--font-size-meta); gap: 2px; }
  .instruments :is(span, strong) { padding: 2px 6px; }
  .dial { transform: scale(.8); margin-block: -8px; }
  header { margin-top: 8px; }
  .rapids .itinerary { justify-content: flex-start; padding-top: 60px; }
  .roster button { height: 52px; }
  h1 { margin-block: 6px; }
}
</style>
