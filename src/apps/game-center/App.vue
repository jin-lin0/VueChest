<script setup lang="ts">
import { computed, ref, onMounted, onUnmounted } from 'vue'
import { useRouter } from 'vue-router'
import {
  ArrowRight, CarFront, Check, ChevronLeft, Crosshair, Download, Flame, Gamepad2,
  Medal, MountainSnow, Music2, Play, RefreshCw, Sparkles, Target, Trophy, Upload, Waves,
} from '@lucide/vue'
import { getStorage } from '@/lib/storage'
import { STORAGE_KEYS } from '@/config/storage-keys'
import { loadRacingSave } from '@/apps/racing/storage'
import { stages } from '@/apps/ozaki/routes'
import Toast from '@/components/common/Toast.vue'
import Leaderboard from './Leaderboard.vue'
import { games, gameFor } from './catalog'
import {
  dailyChallenge,
  scoreCategory,
  isDailyChallengeComplete,
  loadGameProfile,
  type GameCenterProfile,
  type GameResult,
} from './profile'
import { exportGameArchive, parseGameArchive, previewGameProfile } from './archive'
import { readRecovery, replaceFromBackup } from '@/lib/data-backup'
import { useConfirm } from '@/composables/useConfirm'
import { downloadFile } from '@/utils/common'

defineOptions({ name: 'GameCenterView' })

const toast = ref<InstanceType<typeof Toast>>()
const today = ref(new Date())
const covers = games.map(game => ({
  ...game, src: new URL(`./art/${game.id}.svg`, import.meta.url).href,
}))
const router = useRouter()
const profile = ref<GameCenterProfile>(loadGameProfile())
const racing = ref(loadRacingSave())
const survivorBest = ref(getStorage<number>(STORAGE_KEYS.SURVIVOR_BEST_SCORE, 0) || 0)
const todayChallenge = computed(() => dailyChallenge(today.value))
const archiveInput = ref<HTMLInputElement | null>(null)
const challengeCompleted = computed(() => isDailyChallengeComplete(profile.value, today.value))
const firstChapter = stages[0]
const firstBest = computed(() => profile.value.highScores.find(item => scoreCategory(item) === 1))
const resumeStage = computed(() => profile.value.ozaki.completed ? profile.value.ozaki.completed + 1 : 0)
const racingRecords = computed(() => Object.values(racing.value.records))
const racingGolds = computed(
  () => racingRecords.value.filter((item) => item.medal === 'gold').length,
)
const totalPlays = (saved: GameCenterProfile) =>
  Object.values(saved.stats).reduce((total, game) => total + game.plays, 0)
const completedRuns = computed(() => totalPlays(profile.value))
const { confirm } = useConfirm()
const importing = ref(false)
let dayTimer: ReturnType<typeof setTimeout>
function updateDay() {
  clearTimeout(dayTimer)
  const now = new Date()
  today.value = now
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
  dayTimer = setTimeout(updateDay, midnight.getTime() - now.getTime())
}
onMounted(updateDay)
onUnmounted(() => clearTimeout(dayTimer))
const recentResults = computed(() => profile.value.results.slice(0,12))
const recentGames = computed(() => profile.value.recent.slice(0,4))
const achievements = computed(() => [
  {
    id: 'explorer',
    name: '游戏探索者',
    detail: '体验全部游戏',
    unlocked: Object.values(profile.value.launches).every((count) => count > 0),
    icon: Gamepad2,
  },
  {
    id: 'racing-medal',
    name: '登上领奖台',
    detail: '在赛车固定赛道获得奖牌',
    unlocked: racingRecords.value.some((item) => item.medal !== 'none'),
    icon: Medal,
  },
  {
    id: 'racing-gold',
    name: '金牌车手',
    detail: '在任意赛车赛道获得金牌',
    unlocked: racingGolds.value > 0,
    icon: Trophy,
  },
  {
    id: 'champion',
    name: '锦标赛冠军',
    detail: '赢得一次三站锦标赛',
    unlocked: racing.value.championshipWins > 0,
    icon: Flame,
  },
  {
    id: 'rhythm-rank',
    name: '节奏高手',
    detail: '音游结算达到 S 或更高评级',
    unlocked: profile.value.rhythmMaster,
    icon: Music2,
  },
  {
    id: 'snake-win',
    name: '对战胜利',
    detail: '在贪吃蛇对战中获得胜利',
    unlocked: profile.value.stats.snake.wins > 0,
    icon: Gamepad2,
  },
  {
    id: 'survivor',
    name: '高分生存',
    detail: '星渊幸存者最高分达到 50,000',
    unlocked:
      survivorBest.value >= 50_000 ||
      (profile.value.stats['neon-survivor'].bestScore ?? 0) >= 50_000,
    icon: Crosshair,
  },
  {
    id: 'regular',
    name: '常驻玩家',
    detail: '完成并结算 20 局游戏',
    unlocked: completedRuns.value >= 20,
    icon: Sparkles,
  },
])

const unlockedCount = computed(() => achievements.value.filter((item) => item.unlocked).length)

function reloadProfile() {
  profile.value = loadGameProfile()
  racing.value = loadRacingSave()
  today.value = new Date()
  survivorBest.value = getStorage<number>(STORAGE_KEYS.SURVIVOR_BEST_SCORE, 0) || 0
}

function refresh() {
  reloadProfile()
  toast.value?.addToast('success','记录已刷新')
}

function relativeTime(value: number) {
  const minutes = Math.floor((Date.now() - value) / 60_000)
  if (minutes < 1) return '刚刚'
  if (minutes < 60) return `${minutes} 分钟前`
  if (minutes < 1440) return `${Math.floor(minutes / 60)} 小时前`
  return `${Math.floor(minutes / 1440)} 天前`
}

function exportArchive() {
  try {
    const archive = exportGameArchive()
    downloadFile(
      `vuechest-games-${new Date().toISOString().slice(0, 10)}.json`,
      JSON.stringify(archive, null, 2), 'application/json',
    )
    if (archive.skipped?.length) toast.value?.addToast('info', `已跳过 ${archive.skipped.length} 项损坏的游戏数据`)
  } catch (error) {
    toast.value?.addToast('error', error instanceof Error ? error.message : '导出失败')
  }
}

async function importArchive(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file || importing.value) return
  importing.value = true
  try {
    const backup = parseGameArchive(JSON.parse(await file.text()))
    const plays = totalPlays(previewGameProfile(backup))
    const notice = backup.skipped?.length ? `${backup.skipped.length} 项损坏，将保留本机对应数据。` : ''
    const expected = await readRecovery()
    if (!(await confirm(`游戏结算 ${completedRuns.value} 局 → ${plays} 局。${notice}确定替换游戏存档并更新本机恢复点吗？`))) return
    await replaceFromBackup(backup, expected)
    reloadProfile()
    toast.value?.addToast('success','存档已导入')
  } catch (error) {
    toast.value?.addToast('error', error instanceof SyntaxError ? '存档格式不正确' :
      error instanceof Error ? error.message : '存档导入失败')
  } finally {
    importing.value = false
  }
}

function resultSummary(result: GameResult) {
  const score = Number.isFinite(result.score) ? result.score!.toLocaleString('zh-CN')+' 分' : '—'
  if (result.gameId === 'rhythm' && result.rank) return `${result.rank} · ${score}`
  if (result.gameId === 'racing' && result.rank) return `第 ${result.rank} 名 · ${score}`
  if (result.gameId === 'snake' && result.won) return '胜利 · '+score
  return score
}
</script>

<template>
  <div class="game-center">
    <Toast ref="toast" />
    <header class="center-header">
      <button class="back" type="button" aria-label="返回工作台" @click="router.push('/')"><ChevronLeft :size="20" /></button>
      <h1><Gamepad2 :size="28" />游戏中心</h1>
      <div class="header-tools">
        <button type="button" title="导出存档" aria-label="导出存档" @click="exportArchive"><Download :size="17" /><span>导出存档</span></button>
        <button type="button" title="导入存档" aria-label="导入存档" :disabled="importing" @click="archiveInput?.click()"><Upload :size="17" /><span>导入存档</span></button>
        <button type="button" aria-label="刷新记录" title="刷新记录" @click="refresh"><RefreshCw :size="16" /></button>
        <input ref="archiveInput" type="file" accept="application/json,.json" hidden @change="importArchive" />
      </div>
    </header>

    <main class="center-shell">
      <div class="spotlight">
        <section class="feature" :aria-label="firstChapter.title">
          <div class="series"><MountainSnow :size="19" />尾崎八项 <i /> 01 / 0{{ stages.length }}</div>
          <h2>{{ firstChapter.title }}</h2>
          <p>
            {{ firstChapter.sport }} <i /> {{ firstChapter.length }} m
            <template v-if="firstBest"><i /> 最高 {{ firstBest.score.toLocaleString('zh-CN') }} 分</template>
          </p>
          <div class="feature-actions">
            <button class="journey-play" @click="router.push('/ozaki')">
              <Play :size="16" fill="currentColor" />{{ resumeStage ? '从头开始' : '八项连闯' }}
            </button>
            <button v-if="resumeStage" class="resume" @click="router.push('/ozaki?resume=1')">
              继续第 {{ resumeStage }} 项<ArrowRight :size="16" />
            </button>
            <button @click="router.push('/ozaki?practice=surf')"><Waves :size="16" />冲浪试练</button>
          </div>
        </section>
        <Leaderboard class="panel" :scores="profile.highScores" />
      </div>

      <section class="library">
        <div class="section-head">
          <h2>游戏库</h2>
          <div class="stats">
            <span><Play :size="14" />结算 {{ completedRuns }} 局</span>
            <span><Flame :size="16" />连续 {{ profile.streak.current }} 天</span>
            <span><Medal :size="16" />成就 {{ unlockedCount }}/{{ achievements.length }}</span>
          </div>
        </div>
        <div class="game-cards">
          <button v-for="game in covers" :key="game.id" class="game-card" :style="{ '--tone':game.color }"
            :aria-label="'开始游戏 · '+game.name" @click="router.push('/'+game.id)">
            <img :src="game.src" alt="" />
            <span class="game-info">
              <span>
                <strong>{{ game.name }}</strong>
                <small>{{ game.genre }}<template v-if="profile.launches[game.id]"> · {{ profile.launches[game.id] }} 次</template></small>
              </span>
              <span class="play"><Play :size="14" fill="currentColor" /></span>
            </span>
          </button>
        </div>
        <div v-if="recentGames.length" class="recent">
          <span>最近游戏</span>
          <button v-for="item in recentGames" :key="item.gameId" @click="router.push('/'+item.gameId)">
            <component :is="gameFor(item.gameId).icon" :size="15" :color="gameFor(item.gameId).color" />
            {{ gameFor(item.gameId).name }}<small>{{ relativeTime(item.openedAt) }}</small>
          </button>
        </div>
      </section>

      <div class="highlights">
        <section class="panel daily">
          <div class="section-head">
            <h2><Target :size="20" />每日挑战</h2>
            <small>{{ gameFor(todayChallenge.gameId).name }} · {{ today.toLocaleDateString('zh-CN') }}</small>
          </div>
          <div class="daily-body">
            <div>
              <strong>{{ todayChallenge.title }}</strong>
              <small v-if="challengeCompleted">最佳连续 {{ profile.streak.best }} 天</small>
              <small v-else>{{ todayChallenge.detail }}</small>
            </div>
            <span v-if="challengeCompleted" class="done"><Check :size="17" />已完成</span>
            <button v-else @click="router.push(todayChallenge.route)">去挑战<ArrowRight :size="15" /></button>
          </div>
        </section>
        <section class="panel garage">
          <div class="section-head">
            <h2><CarFront :size="20" />赛车档案</h2>
            <button @click="router.push('/racing')">查看赛车<ArrowRight :size="15" /></button>
          </div>
          <div class="record-grid">
            <span><strong>{{ racingGolds }}</strong><small>金牌</small></span>
            <span><strong>{{ racing.championshipWins }}</strong><small>锦标赛冠军</small></span>
            <span><strong>{{ racing.unlockedLiveries.length }}</strong><small>已解锁涂装</small></span>
            <span><strong>{{ racingRecords.length }}</strong><small>最佳记录</small></span>
          </div>
        </section>
      </div>

      <section v-if="completedRuns" class="career">
        <div class="section-head">
          <h2>个人战绩</h2>
          <small>累计 {{ completedRuns.toLocaleString('zh-CN') }} 局</small>
        </div>
        <div class="career-grid">
          <article v-for="game in games" :key="game.id">
            <component :is="game.icon" :size="19" :color="game.color" />
            <div>
              <strong>{{ game.name }}</strong>
              <small>{{ profile.stats[game.id].plays }} 局<template v-if="profile.stats[game.id].wins"> · {{ profile.stats[game.id].wins }} 胜</template></small>
              <small v-if="profile.stats[game.id].bestScore !== null">最高 {{ profile.stats[game.id].bestScore?.toLocaleString('zh-CN') }} 分</small>
              <small v-if="game.id === 'ozaki' && profile.ozakiBestSeconds">最快 {{ profile.ozakiBestSeconds.toFixed(1) }} 秒</small>
            </div>
          </article>
        </div>
      </section>

      <section class="achievements">
        <div class="section-head"><h2>本机成就</h2><small>已解锁 {{ unlockedCount }} / {{ achievements.length }}</small></div>
        <div class="achievement-grid">
          <article v-for="item in achievements" :key="item.id" :class="{ unlocked: item.unlocked }">
            <span><component :is="item.icon" :size="21" /></span>
            <div><strong>{{ item.name }}</strong><small>{{ item.detail }}</small></div>
            <Check v-if="item.unlocked" aria-label="已解锁" :size="16" />
          </article>
        </div>
      </section>

      <section class="history">
        <div class="section-head"><h2>最近结算</h2><small>幸存者最高分 {{ survivorBest.toLocaleString('zh-CN') }}</small></div>
        <div v-if="recentResults.length" class="history-grid">
          <article v-for="result in recentResults" :key="result.id">
            <component :is="gameFor(result.gameId).icon" :size="18" :color="gameFor(result.gameId).color" />
            <div><strong>{{ gameFor(result.gameId).name }}</strong><small>{{ relativeTime(result.playedAt) }}</small></div>
            <b :class="{ win: result.won }">{{ resultSummary(result) }}</b>
          </article>
        </div>
        <div v-else class="empty">暂无结算</div>
      </section>
    </main>
  </div>
</template>

<style scoped>
.game-center {
  --mint: #79f3db;
  --sub: #a1b1c3;
  --line: #aacbeb22;
  --surface: #101e2c;
  --gap: clamp(14px, 1.6vw, 24px);
  --gutter: clamp(16px, 4vw, 72px);
  min-height: 100%;
  color: #f5f9fc;
  background: radial-gradient(ellipse 76% 600px at 28% 4%, #0b3740aa, transparent),
    linear-gradient(155deg, #091420, #080f1a 76%);
  font-size: var(--font-size-body);
  font-variant-numeric: tabular-nums;
}
.game-center * { box-sizing: border-box; }
.center-header, .center-shell {
  width: min(1280px, 100% - 2 * var(--gutter));
  margin: auto;
}
.center-shell { display: grid; gap: clamp(22px, 2.3vw, 36px); padding-bottom: 54px; }
.center-shell > * { min-width: 0; }
.center-header, h1, h2, button, .header-tools, .feature-actions, .series, .feature p, .game-info,
.section-head, .stats, .stats span, .recent, .daily-body, .done, article, .play {
  display: flex;
  align-items: center;
  gap: 9px;
}
h1, h2, p { margin: 0; color: inherit; }
h1, h2 { font-weight: 800; font-size: var(--font-size-heading); letter-spacing: .035em; }
h1 svg, .series, .done, .daily h2 svg { color: var(--mint); }
small { display: block; color: var(--sub); font-size: var(--font-size-meta); font-weight: 500; }
button {
  border: 0;
  padding: 0;
  font-size: var(--font-size-control);
  background: transparent;
  color: inherit;
  cursor: pointer;
  justify-content: center;
  white-space: nowrap;
}
button:focus-visible { outline: 3px solid var(--mint); outline-offset: 4px; }
.center-header { min-height: 84px; gap: 18px; }
.back, .header-tools button, .daily button {
  padding: 0 13px;
  height: 38px;
  border: 1px solid var(--line);
  border-radius: 11px;
  color: #deebf2;
  background: #e8f5ff06;
}
.back, .header-tools button:last-of-type { width: 38px; padding: 0; }
.header-tools { margin-left: auto; }
.spotlight, .highlights, .game-cards, .achievement-grid, .history-grid {
  display: grid;
  gap: var(--gap);
}
.spotlight { grid-template-columns: minmax(0, 1fr) clamp(330px, 29vw, 396px); }
.panel, .feature { border-radius: 22px; border: 1px solid var(--line); }
.panel { background: linear-gradient(118deg, #162738, var(--surface)); padding: 18px 22px; }
.feature {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  justify-content: center;
  padding: clamp(25px, 3.6vw, 56px);
  min-height: 340px;
  isolation: isolate;
  background: #064357 url('./art/ozaki.svg') 66% 60% / cover;
  text-shadow: 0 3px 14px #011a2d80;
  overflow: hidden;
}
.feature::before {
  content: '';
  position: absolute;
  inset: 0;
  z-index: -1;
  background: linear-gradient(95deg, #04162df2, #061d31ce 35%, transparent 62%),
    linear-gradient(0deg, #021525a6, transparent 35%);
}
.series { font-weight: 750; letter-spacing: .09em; }
.feature i { width: 3px; height: 3px; border-radius: 50%; background: currentColor; opacity: .7; }
.feature h2 {
  font-size: clamp(42px, 4.65vw, 74px);
  font-weight: 1000;
  line-height: 1.12;
  transform: skewX(-7deg);
  margin: 14px 0 12px;
  letter-spacing: .055em;
  text-shadow: 0 4px #053c5488, 0 6px 22px #06192970;
}
.feature p { color: #dbf2f7; font-weight: 600; }
.feature-actions { margin-top: 36px; gap: 12px; flex-wrap: wrap; max-width: 100%; }
.feature-actions button {
  height: 48px;
  padding: 0 22px;
  color: #fcffff;
  border-radius: 13px;
  font-weight: 750;
  border: 1px solid #dafcfe66;
  background: #051e30b8;
}
.feature-actions .journey-play { background: var(--mint); color: #062a30; border-color: transparent; box-shadow: 0 4px 24px #0cf4d324; }
.section-head, .game-info, .daily-body { justify-content: space-between; }
.section-head { margin: 0 0 16px; }
.stats, .recent { color: var(--sub); font-size: var(--font-size-meta); }
.stats { gap: 21px; }
.stats span { gap: 5px; }
.stats svg { color: #c0cedd; }
.career-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 178px), 1fr)); gap: 10px; }
.career-grid article { align-items: flex-start; }
.game-cards { grid-template-columns: repeat(5,minmax(0,1fr)); gap: clamp(12px,1.3vw,20px); }
.game-card {
  position: relative;
  display: block;
  text-align: left;
  min-width: 0;
  background: linear-gradient(125deg, color-mix(in srgb,var(--tone) 10%, var(--surface)), #0d1926);
  border-radius: 17px;
  overflow: hidden;
  border: 1px solid var(--line);
}
.game-card img { width: 100%; aspect-ratio: 5/3; object-fit: cover; display: block; }
.game-info { position: relative; padding: 13px 15px 15px; }
.game-info strong { font-size: var(--font-size-title); font-weight: 750; }
.game-info small { margin-top: 4px; }
.play {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  background: color-mix(in srgb,var(--tone) 12%,transparent);
  color: var(--tone);
  justify-content: center;
}
.recent { flex-wrap: wrap; margin-top: 14px; gap: 6px 18px; }
.recent button { gap: 6px; padding: 6px 0; color: #dae6ec; }
.highlights { grid-template-columns: 1fr 1.2fr; }
.panel h2 { font-size: var(--font-size-title); }
.daily { background: linear-gradient(110deg, #12373d, #102531); }
.daily button { background-color: #74ffe214; color: var(--mint); font-weight: 700; }
.daily-body strong, .record-grid strong { font-size: var(--font-size-heading); }
.garage h2 svg { color: #ffbd86; }
.garage button { color: #c3d6e6; }
.record-grid { display: grid; grid-template-columns: repeat(4,1fr); text-align: center; }
.record-grid span + span { border-left: 1px solid var(--line); }
.achievement-grid { grid-template-columns: repeat(4,minmax(0,1fr)); gap: 12px; }
article { gap: 12px; border-radius: 14px; padding: 16px; background: #101e2caa; }
.achievement-grid article { color: #c0cbd6; }
.achievement-grid span {
  border-radius: 50%;
  flex-shrink: 0;
  width: 38px;
  height: 38px;
  background: #ffffff09;
  color: #91a4b7;
  display: grid;
  place-items: center;
}
.achievement-grid .unlocked { color: #fcdf99; background: #352c21; }
.unlocked span { background: #fbcd7226; color: #ffce7a; }
.unlocked > svg, .history b { margin-left: auto; }
.history-grid { grid-template-columns: repeat(3, minmax(0,1fr)); gap: 10px; }
.history b { text-align: right; }
.win { color: var(--mint); }
.empty { text-align: center; color: var(--sub); padding: 24px; background: #101e2caa; border-radius: 14px; }
@media (prefers-reduced-motion: no-preference) {
  button, .play, .game-card img { transition: transform .2s ease, background-color .2s, border-color .2s, color .2s; }
  button:active { transform: scale(.97); }
}
@media (hover: hover) {
  button:hover { border-color: #c4efff6b; color: white; background-color: #ffffff1c; }
  .feature-actions .journey-play:hover { color: #001a20; background-color: #acffef; }
  .game-card:hover { transform: translateY(-4px); border-color: var(--tone); }
  .game-card:hover img { transform: scale(1.045); }
  .game-card:hover .play { color: #0b1520; background: var(--tone); }
}
@media (max-width: 1050px) {
  .game-center { --gutter: 22px; }
  .game-info { padding: 12px; }
  .achievement-grid, .history-grid { grid-template-columns: repeat(2, minmax(0,1fr)); }
  .panel { padding: 16px; }
}
@media (max-width: 900px) {
  .game-center { --gutter: 16px; }
  .spotlight { grid-template-columns: 1fr; }
  .feature { min-height: 296px; }
  .game-info { padding: 10px; }
  .play { display: none; }
}
@media (max-width: 760px) {
  .center-header { gap: 10px; min-height: 70px; }
  h1, h2 { font-size: var(--font-size-title); gap: 7px; }
  .header-tools { gap: 6px; }
  .header-tools button { padding: 0; width: 38px; }
  .header-tools span { display: none; }
  .panel, .feature { border-radius: 17px; }
  .game-cards { grid-template-columns: repeat(3, minmax(0,1fr)); }
  .highlights { display: contents; }
  .daily { order: -2; }
  .library { order: -1; }
  .daily-body small { margin-top: 3px; }
  .daily button { min-height: 42px; }
  .daily-body button, .done { flex-shrink: 0; }
  .stats { flex-wrap: wrap; justify-content: flex-end; }
  .stats { gap: 10px; }
}
@media (max-width: 560px) {
  .game-center { --gutter: 13px; }
  .center-shell { gap: 16px; padding-bottom: 30px; }
  .feature { padding: 22px 18px; min-height: 265px; background-position: 56% center; }
  .feature::before { background: linear-gradient(90deg,#05162cea, #042335bc 44%, transparent 72%), linear-gradient(0deg,#031526ab,transparent 49%); }
  .feature h2 { font-size: clamp(32px, 9.3vw, 50px); margin: 12px 0 10px; }
  .feature-actions { margin-top: 38px; gap: 9px; }
  .feature-actions:has(.resume) { display: grid; grid-template-columns: 1fr 1fr; margin-top: 22px; }
  .feature-actions:has(.resume) .journey-play { grid-column: 1 / -1; }
  .feature-actions button { height: 43px; padding-inline: 14px; gap: 6px; }
  .feature p, .series { font-size: var(--font-size-meta); gap: 6px; }
  .section-head { margin-bottom: 12px; }
  .game-cards, .achievement-grid { grid-template-columns: repeat(2,minmax(0,1fr)); gap: 10px; }
  .daily { padding: 13px 14px; }
  .daily .section-head { margin-bottom: 8px; }
  .daily .section-head small { text-align: right; }
  .game-card { border-radius: 14px; }
  .game-card img { height: clamp(68px, 20vw, 103px); }
  .game-info { padding: 9px 10px; white-space: normal; }
  .game-info strong { font-size: var(--font-size-body); }
  .game-info small { margin-top: 1px; }
  .career-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .career-grid article { padding: 12px 9px; gap: 6px; }
  .library h2 { flex-shrink: 0; }
  .play { display: flex; width: 27px; height: 27px; }
  .game-card:first-child { grid-column: 1/-1; display: flex; justify-content: flex-start; gap: 0; }
  .game-card:first-child img { width: calc(50% - 5px); }
  .game-card:first-child .game-info { flex: 1; }
  .history-grid { grid-template-columns: 1fr; }
  .achievement-grid article { flex-direction: column; padding: 14px 9px; text-align: center; gap: 6px; position: relative; }
  .unlocked > svg { position: absolute; right: 12px; }
  .recent { gap: 2px 12px; }
  .recent small { display: none; }
}
@media (max-width: 389px) {
  h1 svg, .stats svg, .play { display: none; }
  .game-center { --gutter: 10px; }
  .panel, .feature { padding-inline: 13px; }
  .feature-actions button { padding-inline: 12px; }
}
</style>
