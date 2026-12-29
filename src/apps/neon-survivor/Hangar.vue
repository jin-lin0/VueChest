<script setup lang="ts">
import { computed, ref } from 'vue'
import {
  ArrowLeft,
  Trophy,
  Volume2,
  VolumeX,
  BookOpen,
  Mouse,
  Keyboard,
  ChevronsRight,
  Check,
  Flame,
  Shield,
  Crosshair,
  CornerDownLeft,
  Cpu,
  Wind,
  ShieldCheck,
  FlameKindling,
} from '@lucide/vue'
import SettingChoices from '@/components/common/SettingChoices.vue'
import { useGameBack } from '@/apps/game-center/useGameBack'
import Codex from './Codex.vue'
import { cores } from './arena'
import { icons } from './display'
import { starters, unlockedStarters, weapons, type Starter } from './upgrades'
import type { Core, Difficulty } from './types'

defineOptions({ name: 'SurvivorHangar' })

const starter = defineModel<Starter>('starter', { required: true })
const core = defineModel<Core>('core', { required: true })
const difficulty = defineModel<Difficulty>('difficulty', { required: true })
const props = defineProps<{ best: number; sound: boolean; discoveries: string[] }>()
defineEmits<{ launch: []; soundToggle: [] }>()
const codex = ref(false)
const goBack = useGameBack()
const modes = [
  { value: 'normal', label: '标准', icon: Shield },
  { value: 'surge', label: '狂潮', icon: Flame },
] as const
const roles = {
  arc: '弹射清群',
  blade: '近身切割',
  missile: '远程爆破',
  frost: '近身冻结',
  laser: '直线贯穿',
  wing: '精英猎手',
  vortex: '聚怪控场',
}
const shortNames = {
  arc: '闪电',
  blade: '飞刃',
  missile: '导弹',
  frost: '冰霜',
  laser: '光束',
  wing: '僚机',
  vortex: '引力',
}
const available = computed(() => unlockedStarters(props.discoveries))
const expanded = computed(() => available.value.length > starters.length)
const coreOptions = [
  { value: 'wind', label: cores.wind.title, icon: Wind },
  { value: 'aegis', label: cores.aegis.title, icon: ShieldCheck },
  { value: 'blaze', label: cores.blaze.title, icon: FlameKindling },
] as const
</script>

<template>
  <section class="hangar">
    <div class="art"></div>
    <header>
      <button class="back" @click="goBack"><ArrowLeft :size="18" />返回</button>
      <div class="best">
        <Trophy :size="17" /><span>最高分</span><b>{{ best.toLocaleString() }}</b>
      </div>
      <button class="book" @click="codex = true"><BookOpen :size="18" />远征图鉴</button>
      <button
        class="sound"
        :aria-label="sound ? '关闭音效' : '开启音效'"
        @click="$emit('soundToggle')"
      >
        <Volume2 v-if="sound" :size="19" /><VolumeX v-else :size="19" />
      </button>
    </header>
    <main>
      <div class="logo">
        <h1>星渊<span>幸存者</span></h1>
        <div class="sub"><i></i>STELLAR SURVIVOR<i></i></div>
      </div>
      <div class="setup">
        <h2>
          <Crosshair :size="16" />初始武器
          <span v-if="expanded" :style="{ color: weapons[starter].color }"
            >{{ weapons[starter].title }} · {{ roles[starter] }}</span
          >
        </h2>
        <div class="starters" :class="{ expanded }">
          <button
            v-for="id in available"
            :key="id"
            :aria-pressed="starter === id"
            :aria-label="weapons[id].title"
            :title="weapons[id].title"
            :style="{ '--ink': weapons[id].color }"
            @click="starter = id"
          >
            <component :is="icons[id]" :size="34" :stroke-width="1.7" class="weapon" />
            <b v-if="!expanded">{{ weapons[id].title }}</b>
            <small>{{ expanded ? shortNames[id] : roles[id] }}</small>
            <Check v-if="starter === id" class="check" :size="14" :stroke-width="3" />
          </button>
        </div>
        <div class="modes cores vc-dark" :style="{ '--core': cores[core].color }">
          <h2>
            <Cpu :size="16" />战机核心 <span>{{ cores[core].effect }}</span>
          </h2>
          <SettingChoices v-model="core" prominent :options="coreOptions" label="战机核心" />
        </div>
        <div class="modes vc-dark">
          <h2>作战难度</h2>
          <SettingChoices v-model="difficulty" prominent :options="modes" label="作战难度" />
        </div>
        <button class="launch" @click="$emit('launch')">
          <ChevronsRight :size="28" :stroke-width="2.7" /> 开始远征
          <CornerDownLeft class="enter" :size="19" />
        </button>
      </div>
    </main>
    <footer>
      <span><Keyboard :size="18" /> WASD 移动</span>
      <span><Mouse :size="16" /> 按住瞄准</span>
      <span><kbd>SPACE</kbd> 冲刺反弹</span>
      <span><kbd>E</kbd> 过载</span>
      <span><kbd>ESC</kbd> 暂停</span>
    </footer>
    <Codex v-model="codex" :discoveries="discoveries" />
  </section>
</template>

<style scoped>
.hangar {
  position: absolute;
  inset: 0;
  isolation: isolate;
  overflow: auto;
  display: grid;
  grid-template-rows: auto 1fr auto;
  padding: clamp(18px, 3.6vh, 42px) clamp(22px, 4vw, 80px);
  background: #040a15;
  --edge: clamp(12px, 3.5vw, 90px);
  --panel-width: clamp(390px, 34vw, 550px);
}
.art {
  position: fixed;
  inset: 0;
  z-index: -1;
  background:
    linear-gradient(0deg, #030a16e8, transparent 22%, transparent 83%, #0309167a),
    linear-gradient(90deg, #0209159e 0%, #030a1663 28%, transparent 67%),
    url('./sortie.webp') 64% 46% / cover no-repeat;
}
header,
header button,
.best,
footer,
footer span,
h2,
.modes,
.launch,
.sub {
  display: flex;
  align-items: center;
}
header {
  gap: 12px;
}
header button,
.best {
  gap: 9px;
  font-size: var(--font-size-control);
  font-weight: 600;
}
header button {
  border: 1px solid #aed8ff3b;
  border-radius: 7px;
  height: 40px;
  padding: 0 15px;
  background: #07182bbb;
  backdrop-filter: blur(12px);
}
header button:hover {
  color: var(--cyan);
  border-color: var(--cyan);
}
.sound {
  width: 40px;
  justify-content: center;
  padding: 0;
}
.best {
  margin-left: auto;
  margin-right: 14px;
  text-shadow: 0 2px 8px #000;
  color: #d9e6f4;
}
.best svg {
  color: var(--gold);
}
.best b {
  color: white;
  font: italic 800 var(--font-size-heading) / 1 var(--digits);
}
main {
  margin-left: var(--edge);
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: flex-start;
  padding: 22px 0 28px;
  gap: clamp(24px, 4vh, 58px);
}
.logo {
  width: max-content;
  transform: skewX(-10deg);
  filter: drop-shadow(0 5px 0 #123662) drop-shadow(0 0 22px #0089ff3a);
}
h1 {
  font-size: clamp(78px, 6.6vw, 124px);
  font-weight: 1000;
  letter-spacing: -0.055em;
  line-height: 1.16;
  color: var(--cyan);
  -webkit-text-stroke: 0.035em currentColor;
}
h1 span {
  color: #f6fbff;
  margin-left: 0.04em;
}
.sub {
  gap: 13px;
  justify-content: space-between;
  color: #80d9ff;
  font-weight: 900;
  font-size: clamp(12px, 1vw, 18px);
  line-height: 1;
  font-family: var(--digits);
  margin: 14px 0 0 0.35em;
  letter-spacing: 0.4em;
}
.sub i {
  height: 2px;
  flex: 1;
  background: currentColor;
  opacity: 0.8;
}
.sub i:first-child {
  flex: 0 0 36px;
  height: 10px;
  background: repeating-linear-gradient(90deg, currentColor 0 7px, transparent 7px 12px);
}
.setup {
  width: var(--panel-width);
}
h2 {
  gap: 9px;
  margin: 0;
  letter-spacing: 0.09em;
  font-size: var(--font-size-control);
  font-weight: 650;
  color: #e2ecfa;
}
h2 svg {
  color: var(--cyan);
}
.starters {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 12px;
  margin-top: 13px;
}
.starters button {
  position: relative;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: clamp(108px, 14vh, 148px);
  border: 1px solid #8ab1d24d;
  background: linear-gradient(150deg, #13273ec9, #071122e0);
  border-radius: 9px;
  backdrop-filter: blur(10px);
  transition:
    transform 0.18s,
    border-color 0.18s;
}
.starters button:hover {
  border-color: var(--ink);
  transform: translateY(-3px);
}
.starters button[aria-pressed='true'] {
  border-color: var(--ink);
  background: linear-gradient(150deg, color-mix(in srgb, var(--ink) 24%, #051225), #071729ec);
  box-shadow:
    inset 0 0 0 1px var(--ink),
    0 0 18px color-mix(in srgb, var(--ink) 13%, transparent);
}
.starters button[aria-pressed='true']::after {
  content: '';
  position: absolute;
  inset: 0 0 auto auto;
  width: 30px;
  height: 30px;
  clip-path: polygon(0 0, 100% 0, 100% 100%);
  background: var(--ink);
}
.check {
  position: absolute;
  top: 3px;
  right: 2px;
  color: #061523;
  z-index: 1;
}
.weapon {
  color: var(--ink);
  filter: drop-shadow(0 0 10px color-mix(in srgb, var(--ink) 55%, transparent));
  margin-bottom: 8px;
}
.starters b {
  font-size: var(--font-size-title);
  letter-spacing: 0.04em;
}
.starters small {
  color: #9eb5cc;
  font-size: var(--font-size-meta);
  letter-spacing: 0.04em;
  margin-top: 2px;
}
.modes {
  margin: clamp(16px, 2.8vh, 32px) 0;
  justify-content: space-between;
}
.modes :deep(.choices) {
  width: 69%;
  gap: 8px;
  --text: #f2f8ff;
  --accent: #67eaff;
  --accent-text: #81eaff;
  --accent-bg: #12405a;
  --shadow-brand-sm: none;
}
.modes :deep(.choices button) {
  background: #09182be0;
  color: #abc0d9;
  border: 1px solid #8ab1d24d;
  min-height: 42px;
  border-radius: 6px;
  font-size: var(--font-size-control);
}
.modes :deep(.choices button:hover) {
  border-color: #98ddff;
}
.modes :deep(.choices button[aria-pressed='true']) {
  background: var(--accent-bg);
  border-color: var(--accent);
  color: var(--accent-text);
}
.modes:not(.cores) :deep(.choices button:nth-child(2)) {
  --text: #f2f8ff;
  --accent: #ff9659;
  --accent-text: #ffb980;
  --accent-bg: #46271c;
}
.cores {
  display: grid;
  grid-template-columns: 1fr;
  gap: 10px;
  margin-bottom: 0;
}
h2 span {
  color: var(--core);
  margin-left: auto;
  font-size: var(--font-size-meta);
  letter-spacing: 0;
  text-shadow: 0 1px 5px #020814;
}
.cores :deep(.choices) {
  width: 100%;
  --accent: var(--core);
  --accent-text: var(--core);
  --accent-bg: color-mix(in srgb, var(--core) 16%, #061526);
}
.starters.expanded {
  grid-template-columns: none;
  grid-auto-flow: column;
  grid-auto-columns: minmax(0, 1fr);
  gap: 5px;
}
.expanded button {
  padding-inline: 0;
  min-height: 86px;
}
.expanded .weapon {
  width: min(68%, 32px);
  margin: 0;
}
.expanded button[aria-pressed='true']::after,
.expanded .check {
  display: none;
}
.expanded button[aria-pressed='true'] small {
  color: var(--ink);
}
.launch {
  position: relative;
  justify-content: center;
  gap: 10px;
  width: 100%;
  height: clamp(56px, 7.3vh, 76px);
  border-radius: 7px;
  clip-path: polygon(0 0, 100% 0, 100% calc(100% - 14px), calc(100% - 14px) 100%, 0 100%);
  background: linear-gradient(105deg, #ffce72, #ff993c);
  box-shadow:
    inset 0 2px 0 #ffdc95,
    inset 0 -4px 0 #ef7521;
  color: #241609;
  font-size: var(--font-size-4xl);
  font-weight: 900;
  letter-spacing: 0.13em;
  transition:
    filter 0.15s,
    transform 0.15s;
}
.launch:before {
  content: '';
  position: absolute;
  left: 8px;
  width: 27px;
  height: 62%;
  background: repeating-linear-gradient(112deg, #90400040 0 4px, transparent 4px 8px);
  mask-image: linear-gradient(90deg, black, transparent);
}
.launch:hover {
  filter: brightness(1.12);
  transform: translateY(-2px);
}
.launch:active {
  transform: scale(0.985);
}
.enter {
  position: absolute;
  right: 24px;
  opacity: 0.65;
}
footer {
  margin-left: var(--edge);
  gap: clamp(14px, 2vw, 34px);
  color: #b9cde1;
  font-size: var(--font-size-meta);
  text-shadow: 0 1px 6px #030913;
}
footer span {
  gap: 7px;
  white-space: nowrap;
}
@media (max-width: 1040px) {
  .hangar {
    --edge: 1vw;
  }
  .art {
    background-position: 55% center;
  }
}
@media (max-height: 760px) and (min-width: 701px) {
  .hangar {
    padding-block: 15px;
  }
  main {
    gap: 24px;
    padding: 18px 0;
  }
  h1 {
    font-size: var(--font-size-display-md);
  }
  .sub {
    margin-top: 8px;
  }
  .starters button {
    min-height: 96px;
  }
  .modes {
    margin: 14px 0;
  }
  .weapon {
    height: 28px;
  }
}
@media (pointer: coarse) {
  footer,
  .enter {
    display: none;
  }
}
@media (max-width: 700px) {
  .hangar {
    padding: 16px 18px max(24px, env(safe-area-inset-bottom));
    --panel-width: min(100%, 440px);
  }
  .art {
    background:
      linear-gradient(to top, #040b18 46%, transparent 68%, #0008),
      url('./sortie.webp') 94% 0 / auto 54% no-repeat;
  }
  main {
    margin: 0;
    align-items: center;
    justify-content: flex-end;
    gap: clamp(18px, 3.6vh, 36px);
    padding: clamp(76px, 16vh, 160px) 0 0;
  }
  h1 {
    font-size: clamp(52px, 15.8vw, 80px);
  }
  .sub {
    font-size: var(--font-size-caption);
    margin-top: 8px;
  }
  header {
    gap: 7px;
  }
  header button {
    font-size: var(--font-size-meta);
    height: 36px;
    gap: 5px;
    padding: 0 9px;
  }
  .sound {
    width: 36px;
  }
  .best {
    font-size: var(--font-size-meta);
    gap: 6px;
    margin-right: 3px;
  }
  .best b {
    font-size: var(--font-size-title);
  }
  .best span,
  footer,
  .enter {
    display: none;
  }
  .starters {
    gap: 8px;
    margin-top: 10px;
  }
  .starters button {
    min-height: 100px;
  }
  .weapon {
    height: 28px;
  }
  .starters b,
  h2 {
    font-size: var(--font-size-control);
  }
  .modes {
    margin: 16px 0;
  }
  .cores h2 {
    gap: 4px;
  }
  .cores :deep(.choices button) {
    padding: 0 4px;
    gap: 4px;
  }
  .launch {
    font-size: var(--font-size-heading);
  }
}
@media (max-height: 540px) and (orientation: landscape) {
  .hangar {
    padding: 10px 20px;
    --panel-width: 342px;
  }
  main {
    gap: 10px;
    padding: 0;
    margin: 0;
    align-items: flex-start;
  }
  header button {
    height: 32px;
  }
  .art {
    background:
      linear-gradient(90deg, #030b18c9, transparent),
      url('./sortie.webp') center/cover;
  }
  h1 {
    font-size: var(--font-size-8xl);
  }
  .sub,
  .setup > h2,
  .starters small,
  footer {
    display: none;
  }
  .starters {
    margin-top: 0;
  }
  .starters button {
    min-height: 68px;
  }
  .starters b {
    font-size: var(--font-size-meta);
  }
  .weapon {
    height: 24px;
    margin-bottom: 4px;
  }
  .modes {
    margin: 10px 0;
  }
  .cores {
    gap: 5px;
  }
  .modes :deep(.choices button) {
    min-height: 32px;
  }
  .launch {
    height: 42px;
    font-size: var(--font-size-title);
  }
}
</style>
