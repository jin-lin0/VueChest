<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, triggerRef, useId, watch } from 'vue'
import {
  ArrowRight, Check, ChevronLeft, Crosshair, Flag, Kayak, MountainSnow, Pause,
  Play, RotateCcw, Shield, Timer, Trophy, Volume2, VolumeX, Waves, Wind, Snowflake, Mountain, Cloud, Sunrise, X, Compass,
} from '@lucide/vue'
import { useMediaQuery } from '@/composables/useMediaQuery'
import Modal from '@/components/common/Modal.vue'
import Leaderboard from '../game-center/Leaderboard.vue'
import TouchControls from './TouchControls.vue'
import { InputBuffer, type Stick } from './controls'
import { RiverAudio } from './audio'
import {
  formatTime, maxHull, Run, stages, type Direction,
} from './course'
import { actions, instrument, units } from './instruments'
import { drills } from './drills'
import { advance } from './journey'
import { DEFAULT_GAME_PROFILE, type OzakiProgress, type ScoredResult } from '../game-center/profile'
import { approach, feats, mantleTime, riskLines, type Stage } from './routes'
import { BoatMotion } from './motion'
import { River3DRenderer } from './river3d'

defineOptions({ name: 'OzakiRapids' })

const props = defineProps<{ best: number; progress: OzakiProgress; scores?: ScoredResult[]; startSurf?: boolean; fromStart?: boolean }>()
const emit = defineEmits<{ finish: [run: Run, mode?: 'restart']; practiceFinish: [run: Run]; exit: [] }>()
const canvas = ref<HTMLCanvasElement>()
const startingOver = ref(props.fromStart && props.progress.completed > 0)
const confirmingRestart = ref(false)
const restartMessage = useId()
const progress = computed(() => startingOver.value ? DEFAULT_GAME_PROFILE.ozaki : props.progress)
const checkpoint = shallowRef(progress.value)
const run = shallowRef(new Run(props.startSurf ? 3 : checkpoint.value.completed as Stage))
type Mode = 'journey' | 'practice' | 'drill'
const mode = ref<Mode>(props.startSurf ? 'practice' : 'journey')
let fromSurfShortcut = props.startSurf
const practice = computed(() => mode.value !== 'journey')
const drill = computed(() => run.value.drill && drills[run.value.stage])
const cleared = ref(new Set<number>())
const slow = ref(false)
const resumeIn = ref(0)
const rankings = ref(false)
const choosing = ref<Exclude<Mode, 'journey'>>()
const chapter = computed(() => run.value.chapter)
const won = computed(() => run.value.phase === 'won')
const finishedCourse = computed(() => won.value && run.value.remaining <= 0)
const last = computed(() => run.value.stage === stages.length - 1)
const touchControls = useMediaQuery('(any-pointer: coarse), (max-width: 760px)')
const portrait = useMediaQuery('(orientation: portrait)')
const hud = computed(() => instrument(run.value, touchControls.value))
const icons = [Kayak, Cloud, Mountain, Waves, Wind, Snowflake, Mountain, Sunrise]
const title = computed(() => {
  if (ready.value) return drill.value?.title ?? chapter.value.title
  if (paused.value) return '已暂停'
  if (!won.value) return run.value.failure
  if (drill.value) return '技巧达成'
  if (practice.value) return '试练成功'
  return last.value ? '八项完成' : '挑战成功'
})
const launchText = computed(() => {
  if (drill.value) {
    if (ready.value) return '开始挑战'
    if (paused.value) return '继续挑战'
    return won.value ? '再练一次' : '重试技巧'
  }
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
const cumulative = computed(() => {
  if (practice.value) return null
  if (won.value) return advance(checkpoint.value, run.value)
  return ready.value && progress.value.completed ? progress.value : null
})
const buttons = [
  ['ArrowLeft', '←'], ['ArrowRight', '→'], ['ArrowUp', '↑'], ['ArrowDown', '↓'], ['Space', '空格'],
] as const
const directions = computed(() => buttons.filter(([key]) => chapter.value.controls.labels[key]))
const inputs = new InputBuffer()
const keys = shallowRef(inputs.keys)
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
let startTime: number | undefined
let endingUntil = 0
let reducedMotion = false

function input(event: KeyboardEvent | PointerEvent, direction?: Direction) {
  if (!playing.value) return
  const id = 'pointerId' in event ? event.pointerId : event.key
  inputs.key(event.timeStamp, id, direction)
  keys.value = inputs.keys
}

function steer(event: PointerEvent, stick: Stick) {
  if (playing.value) inputs.steer(event.timeStamp, stick)
}

function clearInput() {
  inputs.clear()
  keys.value = inputs.keys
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
  const current = run.value
  // 慢练只拉长真实时间，物理仍以 60 Hz 步进。输入边界换算回事件使用的墙钟时间。
  const rate = current.drill && slow.value && current.phase === 'running' ? .5 : 1
  if (resumeIn.value > 0) {
    resumeIn.value = Math.max(0, resumeIn.value - delta)
    // 丢弃倒数期间已松开的短按，只保留仍按住的动作。
    inputs.sample(now)
    animation = requestAnimationFrame(frame)
    return
  }
  elapsed += delta * rate
  if (current.phase === 'running') {
    remainder += delta * rate
    while (remainder >= step - epsilon && current.phase === 'running') {
      // 按每一步结束的时刻取输入。落在边界上的变化从下一步生效。
      const end = now - (remainder - step) * 1000 / rate
      const sample = inputs.sample(end - epsilon * 1000)
      motion.capture(current)
      const before = current.drill?.completed ?? 0
      const effect = current.step(step, sample.keys, sample.stick)
      const advanced = (current.drill?.completed ?? 0)>before
      if (effect || advanced || current.landingTime===current.seconds) audio.effect(current,effect,advanced)
      remainder = Math.max(0, remainder - step)
    }
    if (now - lastHud >= 1000 / 30 || current.phase !== 'running') {
      triggerRef(run)
      lastHud = now
    }
    if (current.phase === 'running') {
      audio.current(current)
    } else {
      clearInput()
      audio.quiet()
      if (current.phase === 'won' && !current.remaining && !reducedMotion) {
        if (current.stage === 7) endingUntil = elapsed + 2.25
        if (current.stage === 6) endingUntil = elapsed + mantleTime
        if (current.stage === 1 || current.stage === 2) endingUntil = elapsed + approach.settle
      }
      if (current.drill) {
        if (current.phase === 'won') cleared.value.add(current.stage)
      } else if (practice.value) {
        if (current.phase === 'won') emit('practiceFinish', current)
      } else if (startingOver.value && current.phase === 'won') {
        emit('finish', current, 'restart')
        startingOver.value = false
      } else emit('finish', current)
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
    await current.prepareStage(run.value.stage,reducedMotion,run.value)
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
  else if (choosing.value) choosing.value = undefined
  else if (drill.value && fromSurfShortcut) select(3, 'practice')
  else if (practice.value && !fromSurfShortcut) select(progress.value.completed, 'journey')
  else emit('exit')
}

function select(index: number, next: Mode) {
  if (playing.value || unavailable.value || loading.value) return
  choosing.value = undefined
  if (next === 'journey') fromSurfShortcut = false
  mode.value = next
  checkpoint.value = progress.value
  run.value = new Run(index as Stage, next === 'drill' ? 'drill' : 'course')
  clearInput()
  resumeIn.value = 0
  elapsed = remainder = endingUntil = 0
  startTime = undefined
  void prepare()
}

function resumeJourney() {
  if (loading.value || unavailable.value || playing.value) return
  startingOver.value = false
  select(props.progress.completed, 'journey')
}

function retry() {
  if (!drill.value) return select(run.value.stage, mode.value)
  if (unavailable.value || loading.value || document.hidden) return
  run.value = new Run(run.value.stage, 'drill')
  start()
}

function start(confirmed = false) {
  if (document.hidden || unavailable.value || loading.value || playing.value || choosing.value) return
  if (startingOver.value && ready.value && !practice.value && !confirmed) {
    confirmingRestart.value = true
    return
  }
  confirmingRestart.value = false
  if (won.value && !practice.value) {
    select(last.value ? 0 : run.value.stage + 1, 'journey')
    return
  }
  cancelAnimationFrame(animation)
  const resuming = paused.value
  if (!ready.value && !resuming) run.value = new Run(run.value.stage, drill.value ? 'drill' : 'course')
  resumeIn.value = resuming && drill.value ? 1 : 0
  run.value.start()
  if (!resuming) {
    // 首次出发衔接准备画面的风浪，同关直接重试时回到相同的环境时间。
    startTime ??= elapsed
    elapsed = startTime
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
  audio.quiet(true)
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
  if (rankings.value || confirmingRestart.value || event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return
  if (event.target instanceof HTMLElement && event.target.closest('input, textarea, select, [contenteditable]')) return
  if (choosing.value) {
    if (event.key === 'Escape') choosing.value = undefined
    return
  }
  const code = event.key === ' ' ? 'Space' : event.key
  // 暂停和结算时先拦住空格，避免连按或按钮的原生点击直接继续。
  if (code === 'Space' && !ready.value && !playing.value) {
    event.preventDefault()
    return
  }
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

watch([touchControls, portrait], (_current, [wasTouch]) => {
  if (wasTouch) pause()
})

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
  <div class="rapids" :class="[run.phase, { choosing, drilling: drill, finale: (last || run.stage === 6) && finishedCourse, landing: finishedCourse && (run.stage === 1 || run.stage === 2) }]">
    <canvas ref="canvas" :aria-label="chapter.sport + '赛道'" />
    <header>
      <template v-if="!playing">
        <button aria-label="返回" @click="back">
          <ChevronLeft />
        </button>
        <strong class="brand"><MountainSnow />尾崎八项</strong>
        <button v-if="!choosing && !drill" class="rank-button" @click="rankings = true"><Trophy :size="17" />排行榜</button>
      </template>
      <div v-else-if="drill && run.drill" class="status">
        <span role="status"><Crosshair :size="17" />{{ run.drill.completed + 1 }}/{{ drill.steps.length }} {{ drill.steps[run.drill.completed] }}</span>
        <span v-if="slow">½×</span>
        <span v-else>{{ formatTime(run.seconds) }}</span>
      </div>
      <div v-else class="status">
        <div v-if="run.stage === 0 || run.stage === 5" class="hull" :aria-label="(run.stage ? '防护' : '艇身耐久') + ' ' + run.hull + ' / ' + maxHull" role="img">
          <Shield :size="18" />
          <i v-for="part in maxHull" :key="part" :class="{ intact: part <= run.hull }" />
        </div>
        <span v-else-if="run.stage === 3" class="live-score"><Trophy :size="17" />{{ run.score.toLocaleString('zh-CN') }} 分</span>
        <span v-else>0{{ run.stage + 1 }} / 08</span>
        <span v-if="run.stage === 3" :class="{ met: run.passed >= chapter.quota }"
          :aria-label="`浮标 ${run.passed} / ${chapter.marks.length}，${chapter.quota} 组达标`">
          <template v-if="run.passed >= chapter.quota">✓</template><Flag v-else :size="17" />
          {{ run.passed }}/{{ chapter.marks.length }}
        </span>
        <span v-else-if="chapter.quota && run.stage !== 6" :class="{ met: run.passed >= chapter.quota }"><Flag :size="17" />{{ run.passed }}/{{ chapter.quota }}</span>
        <span><Timer :size="17" />{{ formatTime(run.seconds) }}</span>
      </div>
      <button class="sound" :aria-label="muted ? '开启声音' : '静音'" @pointerdown.prevent @click="toggleSound">
        <VolumeX v-if="muted" :size="20" /><Volume2 v-else :size="20" />
      </button>
      <button v-if="playing" aria-label="暂停" title="暂停 (Esc)" @click="pause"><Pause :size="20" /></button>
    </header>

    <Modal v-model:open="rankings" dark title="本机排行榜" :icon="Trophy">
      <Leaderboard :scores="scores ?? []" :initial="!practice && last && won ? 'ozaki' : run.stage+1" />
    </Modal>
    <Modal v-model:open="confirmingRestart" dark title="重新连闯？" :icon="RotateCcw"
      role="alertdialog" :described-by="restartMessage" :width="400">
      <p :id="restartMessage">通过第一项后，将替换当前第 {{ props.progress.completed + 1 }} 项的进度。</p>
      <template #footer>
        <button class="vc-modal-action" autofocus @click="confirmingRestart = false">取消</button>
        <button class="vc-modal-action danger" @click="start(true)">开始漂流</button>
      </template>
    </Modal>
    <p v-if="unavailable" role="alert">无法加载赛道</p>
    <template v-else-if="playing">
      <div class="progress">
        <span>{{ hud.distance }}</span>
        <div v-if="drill && run.drill" class="step-track" role="progressbar" aria-label="已完成动作"
          :aria-valuenow="run.drill.completed" :aria-valuemax="drill.steps.length">
          <i v-for="(item, i) in drill.steps" :key="item" :class="{ done: i < run.drill.completed, current: i === run.drill.completed }" />
        </div>
        <div v-else class="track" role="progressbar" aria-label="赛程" :aria-valuenow="Math.round(hud.progress * 100)">
          <div :style="{ transform: 'scaleX(' + hud.progress + ')' }" />
          <i v-for="gate in chapter.marks" :key="gate.at" :class="{ behind: gate.at <= run.meters }"
            :style="{ left: gate.at / chapter.length * 100 + '%' }" />
          <b :style="{ left: hud.progress * 100 + '%' }" />
        </div>
        <span>{{ hud.speed }}</span>
      </div>
      <div v-if="run.immunity > 1.25" class="impact" />
      <strong v-if="resumeIn > 0" class="bonus">{{ resumeIn.toFixed(1) }} s</strong>
      <strong v-else-if="!drill && run.bonusTime > 0" class="bonus">
        <Flag v-if="!run.bonusLabel" /><span v-else>{{ run.bonusLabel }}</span>
        <span class="points">
          +{{ run.bonusValue }}
          <small v-if="run.bonusLabel && run.streak > 1">{{ run.streak }} 连</small>
        </span>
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
      <TouchControls
        v-if="touchControls" :stage="run.stage" :pressed="keys"
        :prompt="hud.prompt" :action="hud.action" :active="hud.active"
        @steer="steer" @action="input"
      />
    </template>

    <section v-else-if="choosing" class="itinerary" :aria-label="choosing === 'drill' ? '技巧挑战' : '单项试练'">
      <div class="roster-title">
        <h2>{{ choosing === 'drill' ? '技巧挑战' : '单项试练' }}</h2>
        <span v-if="choosing === 'drill'" class="met">{{ cleared.size }} / {{ drills.length }}</span>
        <button aria-label="关闭" @click="choosing = undefined"><X /></button>
      </div>
      <div class="roster">
        <button v-for="(item, index) in stages" :key="item.title" :aria-current="index === run.stage ? 'step' : undefined" @click="select(index, choosing)">
          <b>0{{ index + 1 }}</b>
          <span>{{ choosing === 'drill' ? drills[index].title : item.title }}<small>{{ item.sport }}</small></span>
          <Check v-if="choosing === 'drill' && cleared.has(index)" :size="22" aria-label="已达成" class="cleared" />
          <component :is="icons[index]" v-else :size="22" />
        </button>
      </div>
      <button class="secondary" @click="select(progress.completed, 'journey')">返回八项挑战</button>
    </section>

    <section v-else class="briefing">
      <div v-if="drill" class="chapter">
        <b>0{{ run.stage + 1 }}</b> {{ chapter.sport }}
        <span class="training">{{ ready ? '技巧挑战' : drill.title }}</span>
      </div>
      <div v-else class="chapter">
        <b>0{{ run.stage + 1 }}</b> / 0{{ stages.length }}
        <i v-for="(item, index) in stages" :key="item.title"
          :class="{ current: index === run.stage, done: !practice && index < (cumulative?.completed ?? progress.completed) }" />
        <span v-if="!ready">{{ chapter.title }}</span>
        <span v-if="practice" class="training">试练</span>
      </div>
      <h1><Pause v-if="paused" fill="currentColor" />{{ title }}</h1>
      <ol v-if="drill && run.drill" class="steps" aria-label="挑战动作">
        <li v-for="(item, i) in drill.steps" :key="item" :aria-current="i === run.drill.completed ? 'step' : undefined"
          :class="{ met: i < run.drill.completed }">
          <Check v-if="i < run.drill.completed" :size="16" aria-label="完成" /><b v-else>{{ i + 1 }}</b>{{ item }}
        </li>
      </ol>
      <div v-else-if="ready" class="course">
        <span>
          <component :is="icons[run.stage]" :size="20" />{{ chapter.sport }}
          <b v-if="run.stage !== 6">{{ chapter.length }} m</b>
        </span>
        <span>{{ chapter.goal }}</span>
      </div>
      <dl v-else>
        <div><dt>{{ chapter.sport }}</dt><dd>{{ run.stage === 6 ? run.passed + ' 点' : Math.floor(run.meters) + ' m' }}</dd></div>
        <div><dt>{{ units[run.stage] }}</dt><dd>{{ run.stage === 7 ? Math.round(run.rotation) + '°' : run.passed + '/' + chapter.marks.length }}</dd></div>
        <div><dt>用时</dt><dd>{{ formatTime(run.seconds) }}</dd></div>
        <div><dt>得分</dt><dd>{{ run.score }}</dd></div>
      </dl>
      <p v-if="!drill && won && run.bonusTime > 0 && run.bonusLabel" class="record feat">
        {{ run.bonusLabel }} +{{ run.bonusValue }}
      </p>
      <p v-if="!drill && (ready || run.stylePoints)" class="record feat">
        <Trophy :size="16" /><template v-if="ready">{{ feats[run.stage] }} · +300</template>
        <template v-else>技巧 +{{ run.stylePoints }} · {{ run.bestStreak }} 连</template>
        <template v-if="ready && riskLines[run.stage].length"> · 险线 +450</template>
        <template v-if="!ready && run.risks"> · 险线 {{ run.risks }}/{{ riskLines[run.stage].length }}</template>
        <template v-if="!ready && run.links"> · 连招 {{ run.links }}</template>
      </p>
      <div class="commands">
        <button v-if="drill" class="slow" :aria-pressed="slow" @click="slow = !slow">
          <Timer :size="16" />半速练习<i />
        </button>
        <div v-if="cumulative || !practice && Number.isFinite(best)" class="scores">
          <p v-if="cumulative" class="record">
            八项累计 {{ formatTime(cumulative.seconds) }} · {{ cumulative.score }} 分
          </p>
          <p v-if="Number.isFinite(best)" class="record"><Trophy :size="16" />八项最佳 {{ formatTime(best) }}</p>
        </div>
        <div class="options">
          <button class="launch" :disabled="loading" :aria-busy="loading" @click="start()">
            <Play v-if="ready || paused || won" :size="18" fill="currentColor" /><RotateCcw v-else :size="18" />
            {{ loading ? '准备中' : launchText }} <ArrowRight :size="20" />
          </button>
          <button v-if="startingOver && !practice && !paused" class="secondary resume" :disabled="loading" @click="resumeJourney">
            继续第 {{ props.progress.completed + 1 }} 项<ArrowRight :size="16" />
          </button>
          <button v-if="paused" class="secondary retry" :disabled="loading" @click="retry"><RotateCcw :size="17" />{{ drill ? '重试技巧' : '重试本关' }}</button>
          <button v-if="!paused && !drill" class="secondary practice" :disabled="loading" @click="choosing = 'practice'"><Compass :size="18" />单项试练</button>
          <button v-if="!paused || drill" class="secondary drills" :disabled="loading" @click="choosing = 'drill'"><Crosshair :size="18" />{{ drill ? '技巧列表' : '技巧挑战' }}</button>
        </div>
        <div v-if="!touchControls && (ready || paused)" class="bindings">
          <span><kbd>←</kbd><kbd>→</kbd> {{ run.stage === 6 ? '横移' : '转向' }}</span>
          <span v-for="[direction, label] in directions.slice(2)" :key="direction">
            <kbd>{{ label }}</kbd> {{ drill?.keys[direction] ?? chapter.controls.labels[direction] }}
          </span>
          <span><kbd>Esc</kbd> {{ paused ? '继续' : '暂停' }}</span>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.rapids {
  --gold: #ffce67;
  --mint: #88f3d1;
  --glass: #071e2bdd;
  --rim: #dff6ff42;
  --edge: clamp(16px, 3.5vmin, 40px);
  --left: max(var(--edge), env(safe-area-inset-left));
  --right: max(var(--edge), env(safe-area-inset-right));
  --top: max(var(--edge), env(safe-area-inset-top));
  position: fixed;
  inset: 0;
  isolation: isolate;
  overflow: hidden;
  color: #fffdf5;
  background: radial-gradient(ellipse at 78% 30%, #275466, #091d29 85%);
  font-size: var(--font-size-body);
  font-variant-numeric: tabular-nums;
  touch-action: none;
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
  background: linear-gradient(90deg, #03121cf7, #041925e8 25%, #04162285 49%, #03152129 74%),
    linear-gradient(0deg, #02121c70, transparent 33%);
}
.ready::before {
  background: linear-gradient(90deg, #031521ee, #061e2bba 26%, #061e2b70 42%, transparent 62%),
    linear-gradient(0deg, #03162080, transparent 25%);
}
.running::before { background: linear-gradient(#041724db, #041d2cb3 83px, transparent 150px); }
@media (prefers-reduced-motion: no-preference) {
  :is(.finale,.landing):not(.choosing)::before, :is(.finale,.landing):not(.choosing) section {
    animation: surface 2.14s ease-out both;
  }
  .landing:not(.choosing)::before, .landing:not(.choosing) section { animation-duration: 1.65s; }
  @keyframes surface {
    0%, 66% { opacity: 0; visibility: hidden; }
    100% { opacity: 1; visibility: visible; }
  }
  button, .launch svg:last-child { transition: transform .16s ease, border-color .16s ease, background-color .16s ease; }
  .bonus { animation: award .18s ease-out; }
  @keyframes award { from { translate: 0 6px; opacity: .4; } }
}
.rapids :is(button, section, div) { box-sizing: border-box; }
.rapids :is(dd, p, h2) { margin-inline: 0; }
header, .status, header span, .brand, .hull, .progress, button, .chapter, .course, .course span,
.scores, .record, .options, .bindings, .bindings span, dl, .bonus, .points {
  display: flex;
  align-items: center;
  gap: 8px;
}
header {
  position: relative;
  z-index: 1;
  margin: var(--top) var(--right) 0 var(--left);
  gap: 14px;
  font-size: var(--font-size-title);
  font-weight: 800;
}
.brand { letter-spacing: .16em; text-shadow: 0 2px 6px #041724ae; }
.brand svg, .scores svg, .status svg, .course svg, .chapter b, .feat, h1 svg { color: var(--gold); }
button:where(:not(.vc-modal-action)) {
  justify-content: center;
  width: 44px;
  height: 44px;
  border: 1px solid var(--rim);
  border-radius: 50%;
  background: #061d2ac7;
  color: inherit;
  font-size: var(--font-size-control);
  cursor: pointer;
  touch-action: manipulation;
}
button:focus-visible { outline: 3px solid white; outline-offset: 4px; }
button:active { transform: scale(.96); }
button:disabled { cursor: wait; opacity: .7; }
@media (hover: hover) {
  button:where(:not(.vc-modal-action)):enabled:hover { border-color: var(--gold); background-color: #143a4c; }
  .launch:enabled:hover svg:last-child { transform: translateX(4px); }
}
.sound { margin-left: auto; }
.rank-button { border-radius: 24px; width: auto; gap: 6px; padding: 0 14px; font-weight: 700; }
.rank-button svg, .live-score { color: var(--gold); }
section:where(.briefing, .itinerary), [role='alert'] {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  justify-content: safe center;
  align-items: center;
  padding: calc(var(--top) + 56px) var(--right) max(28px, env(safe-area-inset-bottom)) var(--left);
  overflow-y: auto;
  touch-action: pan-y;
}
.rapids > section > * { flex-shrink: 0; }
.briefing {
  align-items: flex-start;
  padding-left: max(7vw, var(--left));
  text-shadow: 0 2px 8px #03141fbd;
}
.chapter {
  gap: 5px;
  font-weight: 750;
  letter-spacing: .06em;
  color: #d4e4eb;
  white-space: nowrap;
}
.chapter b { font-size: var(--font-size-heading); font-style: italic; }
.chapter span { margin-left: 8px; }
.training {
  padding: 1px 7px;
  font-size: var(--font-size-meta);
  border: 1px solid var(--rim);
  border-radius: 4px;
}
.chapter i, .hull i {
  width: 15px;
  height: 6px;
  border-radius: 1px;
  background: #e7faf549;
  transform: skewX(-18deg);
}
.chapter i:first-of-type { margin-left: 10px; }
.chapter i.current { width: 28px; background: var(--gold); box-shadow: 0 0 14px #ffbd4340; }
.chapter i.done { background: var(--mint); }
h1 {
  display: flex;
  align-items: center;
  margin: clamp(8px, 1.6vh, 18px) 0 clamp(14px, 2.8vh, 32px);
  font-size: clamp(36px, min(7.5vw, 12vh), 108px);
  font-weight: 1000;
  letter-spacing: .04em;
  line-height: 1.12;
  transform: skewX(-8deg);
  text-shadow: 0 4px #06253888, 0 8px 28px #03152175;
}
h1 svg { width: .78em; height: .78em; margin-right: .14em; }
.lost h1 { font-size: clamp(32px, min(5.8vw, 10vh), 84px); }
.course {
  flex-wrap: wrap;
  column-gap: 16px;
  row-gap: 4px;
  font-weight: 700;
  font-size: var(--font-size-title);
}
.course b { color: #d0e4ec; font-size: var(--font-size-body); }
.course span + span { padding-left: 16px; border-left: 1px solid #ffffff5e; }
.record { font-weight: 700; }
.briefing .feat { margin-top: clamp(6px, 1.4vh, 16px); }
dl {
  gap: 0;
  padding-block: 12px;
  border-block: 1px solid var(--rim);
  text-align: left;
}
dl div + div { border-left: 1px solid var(--rim); padding-left: clamp(10px, 1.5vw, 24px); }
dl div:not(:last-child) { padding-right: clamp(10px, 1.5vw, 24px); }
dt { color: #c9dfe7; font-size: var(--font-size-meta); }
dd { font-size: var(--font-size-heading); font-weight: 800; white-space: nowrap; }
dl div:last-child dd { color: var(--gold); }
.commands { margin-top: clamp(24px, 5vh, 54px); }
.scores {
  gap: 6px 18px;
  flex-wrap: wrap;
  margin-bottom: 14px;
  color: #e4f3fa;
  font-size: var(--font-size-meta);
}
.options { gap: 14px; }
.step-track, .steps, .steps li { display: flex; align-items: center; gap: 6px; }
.step-track { flex: 1; }
.step-track i { height: 5px; flex: 1; border-radius: 3px; background: var(--rim); }
.step-track .current { background: var(--gold); }
.step-track .done { background: var(--mint); }
.steps {
  padding: 0;
  margin: 0;
  flex-wrap: wrap;
  gap: clamp(8px, 2vw, 22px);
  font-weight: 700;
  color: #cadae5;
}
.steps [aria-current] { color: var(--gold); }
.lost .steps [aria-current] { color: #ff9978; }
.steps b {
  display: grid;
  place-items: center;
  border-radius: 50%;
  border: 1px solid;
  width: 1.55em;
  height: 1.55em;
  font-size: var(--font-size-meta);
}
.slow {
  border-radius: 20px;
  padding: 0 12px;
  margin-bottom: 12px;
  width: auto;
  height: 40px;
  font-weight: 700;
}
.slow i { width: 27px; padding: 2px; background: var(--rim); border-radius: 10px; }
.slow i::before { content: ''; display: block; width: 12px; height: 12px; background: currentColor; border-radius: 50%; }
.slow[aria-pressed=true] { color: var(--mint); border-color: currentColor; }
.slow[aria-pressed=true] i::before { margin-left: auto; }
.launch {
  width: clamp(212px, 19vw, 276px);
  height: clamp(48px, 7vh, 64px);
  padding: 0 22px;
  gap: 12px;
  border: 1px solid #ffe5a0;
  border-radius: 10px;
  color: #112937;
  background: linear-gradient(110deg, #ffe08a, #ffb044);
  box-shadow: 0 3px #b96522, 0 9px 24px #020f1c66;
  font-weight: 900;
  letter-spacing: .09em;
}
.launch svg:last-child { margin-left: auto; }
.secondary, .roster button {
  padding: 0 18px;
  width: auto;
  border-radius: 10px;
  font-weight: 700;
  background: var(--glass);
}
.options .secondary { height: clamp(48px, 7vh, 64px); }
.bindings {
  margin-top: clamp(18px, 3.8vh, 36px);
  flex-wrap: wrap;
  gap: 8px 14px;
  color: #e0edf2;
  font-size: var(--font-size-meta);
}
.bindings span { gap: 5px; }
kbd {
  border: 1px solid #e0fff95c;
  border-bottom-width: 2px;
  padding: 0 5px;
  border-radius: 5px;
  background: #041b28b5;
  font: 700 var(--font-size-control) var(--font-sans);
  line-height: 1.5;
}
.status {
  gap: 0;
  height: 40px;
  padding-inline: 14px;
  border: 1px solid var(--rim);
  border-radius: 12px;
  background: #041926ad;
  line-height: 1.1;
  white-space: nowrap;
}
.status > * + * {
  padding-left: 14px;
  margin-left: 14px;
  border-left: 1px solid var(--rim);
}
.met, .met svg { color: var(--mint); }
.hull { gap: 4px; }
.hull i { height: 14px; width: clamp(10px, 1.4vw, 20px); }
.hull .intact { background: var(--gold); }
.progress {
  margin: 8px var(--right) 0 var(--left);
  gap: 16px;
  font-weight: 700;
  text-shadow: 0 1px 4px #02131d;
  pointer-events: none;
}
.progress span { min-width: 8em; }
.progress span:last-child { min-width: 5em; text-align: right; }
.track {
  position: relative;
  height: 5px;
  background: #02172391;
  box-shadow: 0 0 0 1px #d8f3ff38;
  border-radius: 4px;
  flex: 1;
}
.track div {
  height: 100%;
  background: linear-gradient(90deg, #ff9c40, var(--gold));
  border-radius: inherit;
  transform-origin: left;
}
.track i, .track b {
  position: absolute;
  top: 50%;
  transform: translate(-50%, -50%);
  width: 2px;
  height: 9px;
  border-radius: 2px;
  background: #fffbea;
}
.track i.behind { background: #593216a6; height: 5px; }
.track b {
  width: 10px;
  height: 10px;
  border: 2px solid var(--gold);
  border-radius: 50%;
  box-shadow: 0 0 0 2px #4828158f, 0 0 10px #ffd47399;
}
.impact { box-shadow: inset 0 0 12vmin #f0451dcc; }
.bonus {
  position: absolute;
  top: max(110px, 18%);
  left: 50%;
  transform: translateX(-50%);
  padding: 5px 16px;
  border-radius: 9px;
  background: var(--glass);
  border: 1px solid #ffce6770;
  font-size: var(--font-size-heading);
  pointer-events: none;
}
.points { white-space: nowrap; color: var(--gold); }
.bonus small { font-size: var(--font-size-meta); color: var(--mint); }
.instruments {
  position: absolute;
  right: var(--right);
  top: max(calc(var(--top) + 88px), 16%);
  display: grid;
  justify-items: center;
  gap: 6px;
  font-size: var(--font-size-control);
  font-weight: 700;
  text-shadow: 0 1px 5px #00182f;
  pointer-events: none;
}
.instruments :is(span, strong) {
  padding: 5px 10px;
  border-radius: 6px;
  background: var(--glass);
}
.instruments .track { width: 100%; }
.instruments.now strong { color: #082534; background: var(--gold); text-shadow: none; }
.instruments.urgent strong, .instruments.urgent .track div { background: #bb3814; color: white; }
.dial {
  display: grid;
  place-items: center;
  width: 86px;
  height: 86px;
  border: 1px solid #ffffff90;
  border-radius: 50%;
  background: linear-gradient(transparent 49%, #ffffff45 50%, transparent 51%),
    linear-gradient(90deg, transparent 49%, #ffffff45 50%, transparent 51%),
    radial-gradient(circle, #0524378a 42%, #061f30df 72%);
  box-shadow: 0 3px 12px #0416224a;
}
.dial::before, .dial::after, .dial i { grid-area: 1 / 1; display: block; border-radius: 50%; }
.dial::before { content: ''; width: 26px; height: 26px; border: 1px solid white; }
.dial::after {
  content: '';
  width: 100%;
  height: 100%;
  background: repeating-conic-gradient(#fff9 0 2deg, transparent 2deg 30deg);
  mask-image: radial-gradient(transparent 60%, #000 62%);
}
.dial i { z-index: 1; width: 10px; height: 10px; background: var(--gold); box-shadow: 0 0 6px #070e1a; }
.dial.aligned { border-color: var(--mint); }
.dial.aligned::before { background: #41c89a94; border-color: var(--mint); }
.dial.aligned i { background: white; }
.choosing::before { background: #041825cf; }
.itinerary { gap: 18px; }
.roster, .roster-title { width: min(100%, 650px); }
.roster-title { display: flex; align-items: center; justify-content: space-between; }
.roster-title .met { margin: 0 auto 0 12px; font-weight: 750; }
h2 { margin: 0; font-size: var(--font-size-heading); letter-spacing: .1em; }
.roster { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.roster button {
  height: clamp(62px, 10vh, 94px);
  gap: 20px;
  text-align: left;
  font-size: var(--font-size-title);
  background-image: linear-gradient(115deg, #7497ad1c, transparent 70%);
}
.roster button[aria-current] { border-color: var(--gold); box-shadow: inset 3px 0 var(--gold); }
.roster b { color: var(--gold); font-size: var(--font-size-heading); font-style: italic; }
.roster small { display: block; color: #abd1dc; font-size: var(--font-size-meta); margin-top: 3px; }
.roster svg { margin-left: auto; color: #d2edf5; }
.roster svg.cleared { display: block; color: var(--mint); }
@media (max-width: 960px), (orientation: portrait) {
  .options:has(.resume) { display: grid; grid-template-columns: 1fr 1fr; }
  .options:has(.resume) .launch { grid-column: auto; width: 100%; }
  .course { flex-direction: column; align-items: inherit; font-size: var(--font-size-body); }
  .course span + span { padding: 0; border: 0; }
  .bindings { gap: 8px; }
  .briefing { padding-left: max(5vw, var(--left)); }
}
@media (orientation: portrait) {
  .rapids:is(.ready, .paused, .won, .lost):not(.choosing)::before {
    background: linear-gradient(#041420e8, #061d2abb 28%, transparent 47%, transparent 66%, #031826cb 86%, #02111bf2);
  }
  .briefing {
    align-items: center;
    justify-content: flex-start;
    padding: max(11vh, calc(var(--top) + 56px)) var(--right) max(5vh, env(safe-area-inset-bottom)) var(--left);
    text-align: center;
  }
  h1 { font-size: clamp(38px, min(12.6vw, 8.5vh), 88px); }
  .lost h1 { font-size: clamp(32px, 10vw, 76px); }
  .commands { margin-top: auto; padding-top: 16px; }
  .slow { margin-inline: auto; }
  .options, .scores, .bindings, .steps { justify-content: center; }
  .briefing .feat { justify-content: center; }
}
@media (max-width: 600px) {
  .rapids { --edge: 14px; }
  header { gap: 8px; font-size: var(--font-size-control); }
  .status { padding-inline: 9px; }
  .status > * + * { padding-left: 8px; margin-left: 8px; }
  header span { gap: 4px; }
  .progress { gap: 9px; font-size: var(--font-size-meta); }
  .progress span { min-width: auto; }
  .progress span:last-child { min-width: 4.6em; }
  .commands { width: 100%; }
  .options { gap: 10px; }
  .options:has(> :nth-child(3)) { display: grid; grid-template-columns: 1fr 1fr; }
  .options:has(> :nth-child(3):last-child) .launch { grid-column: 1 / -1; width: 100%; }
  .steps { font-size: var(--font-size-control); }
  .launch { width: min(56vw, 222px); padding-inline: 12px; letter-spacing: .02em; gap: 6px; }
  .secondary { padding-inline: 12px; gap: 4px; white-space: nowrap; }
  .roster { gap: 8px; }
  .roster button { font-size: var(--font-size-control); padding: 0 6px; gap: 10px; }
  .roster svg { display: none; }
  .instruments { font-size: var(--font-size-meta); }
  .chapter { gap: 4px; }
  .chapter i { width: 10px; }
  .chapter i.current { width: 18px; }
  .chapter span { margin-left: 4px; }
  .briefing .feat { font-size: var(--font-size-meta); }
  dd { font-size: var(--font-size-title); }
  dl { padding-block: 8px; }
  dl div + div { padding-left: 8px; }
  dl div:not(:last-child) { padding-right: 8px; }
}
@media (max-width: 400px) {
  .status svg, .brand svg { display: none; }
  .rank-button { padding: 0 10px; }
  .scores { gap: 4px 10px; }
  h1 { margin-block: 6px 10px; }
}
@media (max-width: 350px) {
  .steps { font-size: var(--font-size-meta); }
  .steps li { gap: 3px; }
  .rank-button svg { display: none; }
  .status { padding-inline: 6px; font-size: var(--font-size-meta); }
  .status > * + * { margin-left: 6px; padding-left: 6px; }
  .chapter .training { display: none; }
  .launch { padding-inline: 8px; }
  .launch svg:last-child { display: none; }
  .roster button { gap: 6px; }
  dl div + div { padding-left: 6px; }
  dl div:not(:last-child) { padding-right: 6px; }
}
@media (max-width: 560px), (max-height: 380px) {
  .bonus {
    left: var(--left);
    transform: none;
    font-size: var(--font-size-control);
    padding: 5px 10px;
    max-width: 46%;
    flex-wrap: wrap;
    justify-content: center;
    row-gap: 0;
    text-align: center;
  }
}
@media (max-height: 520px) {
  .rapids { --top: max(8px, env(safe-area-inset-top)); }
  section:where(.briefing, .itinerary) { padding-block: calc(var(--top) + 52px) max(12px, env(safe-area-inset-bottom)); }
  h1 { margin-block: 6px 10px; }
  .bindings { display: none; }
  .briefing .feat { margin-top: 4px; }
  .commands { margin-top: 14px; }
  .slow { height: 34px; margin-bottom: 8px; }
  .scores { margin-bottom: 8px; }
  .progress { margin-top: 0; }
  .instruments { top: calc(var(--top) + 80px); gap: 2px; }
  .instruments :is(span, strong) { padding: 2px 6px; }
  .itinerary { gap: 8px; }
  .roster button { height: 52px; }
}
@media (max-height: 460px) {
  .instruments { top: calc(var(--top) + 76px); font-size: var(--font-size-meta); }
  .dial { transform: scale(.8); margin-block: -8px; }
  dl { padding-block: 6px; }
}
@media (min-width: 540px) and (max-height: 520px) {
  .roster { grid-template-columns: repeat(4, 1fr); gap: 8px; }
  .roster button { gap: 5px; padding: 0 4px; font-size: var(--font-size-control); }
  .roster b { font-size: var(--font-size-title); }
  .roster svg { display: none; }
}
@media (max-height: 380px) {
  .instruments:has(.dial) { grid-template-columns: auto auto; align-items: center; }
  .instruments .dial { grid-row: 1 / span 5; margin: -8px; }
}
@media (max-height: 360px) {
  .instruments:has(.track):not(:has(.dial)) {
    grid-template-columns: auto auto;
    column-gap: 6px;
    align-items: center;
  }
  .instruments:not(:has(.dial)) .track { grid-column: 1; grid-row: 2; }
  .instruments:has(.track):not(:has(.dial)) :is(strong, .feat) { grid-column: 2; }
}
</style>
