<template>
  <RaceViewport
    :class="{
      'large-text': racingSettings.largeText,
      'color-assist': racingSettings.colorAssist,
      jammed: player1Data.jammedUntil > gameTime,
    }"
  >
    <canvas ref="gameCanvas"></canvas>
    <RaceGarage
      v-if="gameState === 'menu'"
      :inert="menuCovered"
      :first="currentCar"
      :second="currentCar2"
      :mode="gameMode"
      :livery="racingSave.selectedLivery"
      :unlocked="racingSave.unlockedLiveries"
      :loading="showroomLoading"
      @back="goBack"
      @mode="gameMode = $event"
      @settings="openSettings"
      @setup="openRaceSetup"
      @choose="chooseCar"
      @cycle="changeCar"
      @paint="selectLivery"
    >
      <canvas ref="showroomCanvas" class="showroom-canvas"></canvas>
    </RaceGarage>
    <RaceSetup
      v-if="showRaceSetup"
      :config="raceConfig"
      :recording="personal"
      @select="selectRace"
      @start="startConfiguredRace"
      @replay="openReplay()"
      @back="showRaceSetup = false"
      @settings="openSettings(false)"
    />

    <div v-if="assetLoading" class="asset-loading" role="status" aria-live="polite">
      <div class="loading-card">
        <span>TRACK LOADER</span>
        <strong>{{ assetLoadingLabel }}</strong>
        <div><i :style="{ width: `${assetLoadingProgress}%` }"></i></div>
        <b>{{ assetLoadingProgress }}%</b>
      </div>
    </div>

    <ReplayControls
      v-if="gameState === 'replay' && replay"
      :run="replay"
      :from-result="replayFromResult"
      :comparison="replay !== personal"
      :time="replayTime"
      :playing="replayPlaying"
      v-model:rate="replayRate"
      @seek="seekReplay"
      @toggle="toggleReplay"
      @exit="exitReplay"
      @challenge="challengeGhost"
    />

    <RacePanel
      v-if="gameState === 'paused'"
      title="比赛暂停"
      close-label="返回比赛"
      class="pause-menu"
      @close="resumeGame"
    >
      <div class="race-info">{{ raceLabel }}</div>
      <div class="pause-buttons">
        <button class="race-primary" autofocus @click="resumeGame">
          <Play :size="18" fill="currentColor" />继续游戏
        </button>
        <button class="race-btn" @click="startGame"><RotateCcw :size="17" />重新开始</button>
        <button class="race-btn" @click="openSettings(false)">
          <Settings :size="17" />赛车设置
        </button>
        <button class="race-btn" @click="quitGame"><Warehouse :size="17" />返回车库</button>
        <button class="race-btn" @click="goBack"><LogOut :size="17" />返回上一页</button>
      </div>
    </RacePanel>

    <div
      v-if="gameState === 'playing' || gameState === 'countdown'"
      class="game-hud"
      :class="{ split: gameMode === 'multi', touch: showTouchControls }"
    >
      <button class="pause-btn race-icon" title="暂停比赛" aria-label="暂停比赛" @click="pauseGame">
        <Pause :size="18" fill="currentColor" />
      </button>
      <template v-if="gameMode === 'single' && gameState === 'playing'">
        <div class="hud-top">
          <div v-if="raceConfig.mode === 'time-trial'" class="rank-display ghost-label">
            {{ ghostLap ? '个人最佳' : '计时挑战' }}
            <span v-if="ghostLap" class="ghost-progress">{{
              ghostFinished ? '已完赛' : ghostLap + '/' + totalLaps
            }}</span>
          </div>
          <div v-else class="rank-display">
            <b>{{ rank }}</b> / {{ totalRacers }} 名
          </div>
          <div class="lap-info">
            <b>{{ currentLap }}</b> / {{ totalLaps }} 圈
          </div>
          <div class="time-info">
            <strong>{{ formatLap(gameTime + player1Data.penaltyTime, 2) }}</strong>
            <small>本圈 {{ formatLap(lapTime) }}</small>
          </div>
          <div v-if="raceConfig.mode !== 'time-trial'" class="score-display">
            {{ score }} 分 <i v-if="combo > 1">×{{ combo }}</i>
          </div>
        </div>
        <div v-if="player1Data.lastLapTime > 0" class="last-lap">
          上圈 {{ formatLap(player1Data.lastLapTime, 2) }}
        </div>

        <div class="race-tech-bar">
          <div class="speed-display" :class="{ boosting }">
            <b>{{ Math.floor(speed * 5) }}</b> KM/H
          </div>
          <div
            v-if="raceConfig.mode !== 'item-battle'"
            class="tech-meter nitro-meter"
            aria-label="氮气能量"
          >
            <span>氮气</span>
            <div><i :style="{ width: `${nitroPercent}%` }"></i></div>
            <b>{{ Math.round(player1Data.nitro) }}</b>
          </div>
          <div v-if="driftLevelName !== 'none'" :class="['drift-callout', `is-${driftLevelName}`]">
            {{ driftLevelLabel }} DRIFT
          </div>
          <button
            v-if="raceConfig.mode === 'item-battle'"
            type="button"
            class="item-slot"
            :disabled="!player1Data.heldItem"
            :aria-label="player1Data.heldItem ? `使用${heldItemLabel}` : '暂无道具'"
            @click="useHeldItem(1)"
          >
            <PackageOpen :size="22" />
            <span>{{ heldItemLabel }}</span>
            <kbd v-if="!showTouchControls">{{
              displayKey(racingSettings.keyBindings.p1Action)
            }}</kbd>
          </button>
        </div>
        <div
          v-if="checkpointDelta !== null"
          :class="['checkpoint-delta', { faster: checkpointDelta < 0 }]"
        >
          {{ checkpointDelta < 0 ? '领先' : checkpointDelta > 0 ? '落后' : '持平' }}
          {{ formatDelta(checkpointDelta) }}
        </div>
        <div v-if="incomingWarningUntil > gameTime" class="danger-warning">导弹锁定 · 准备护盾</div>
        <div v-if="player1Data.jammedUntil > gameTime" class="jammer-warning">干扰器生效中</div>
      </template>

      <template v-else-if="gameMode === 'multi' && gameState === 'playing'">
        <div class="split-hud">
          <div v-for="(data, index) in [player1Data, player2Data]" :key="index" class="player-hud">
            <div>
              <b>P{{ index + 1 }}</b> ·
              {{ data.finished ? '已完赛' : data.currentLap + ' / ' + totalLaps + ' 圈' }}
            </div>
            <div class="speed-display">
              <b>{{ Math.floor(Math.abs(data.speed) * 5) }}</b> KM/H
            </div>
            <div v-if="raceConfig.mode !== 'item-battle'" class="split-meter">
              <i :style="{ width: playerNitroPercent(data, index + 1) + '%' }"></i>
            </div>
            <button
              v-else
              class="item-slot"
              :disabled="!data.heldItem"
              :aria-label="'玩家' + (index + 1) + '使用道具'"
              @click="useHeldItem(index + 1)"
            >
              <PackageOpen :size="16" />{{ itemLabel(data.heldItem) }}
            </button>
          </div>
        </div>
        <div v-if="multiFinishDeadline > 0" class="finish-grace">
          另一位玩家还有 {{ Math.max(0, Math.ceil(multiFinishDeadline - gameTime)) }} 秒完赛
        </div>
      </template>

      <div
        v-if="gameState === 'playing' && countdownValue !== 0 && startFeedback"
        class="start-feedback"
        role="status"
      >
        {{ startFeedback }}
      </div>
      <div v-if="gameState === 'playing'" class="minimap">
        <canvas ref="minimapCanvas" width="150" height="150"></canvas>
      </div>
    </div>

    <!-- 倒计时 / GO 覆盖层 -->
    <div
      v-if="gameState === 'countdown' || (gameState === 'playing' && countdownValue === 0)"
      class="countdown-overlay"
    >
      <div class="countdown-lights">
        <span
          v-for="i in 3"
          :key="i"
          :class="[
            'cd-light',
            { on: countdownValue > 0 && countdownValue <= 4 - i, go: countdownValue === 0 },
          ]"
        ></span>
      </div>
      <div :class="['countdown-number', { go: countdownValue === 0 }]">
        {{ countdownValue > 0 ? countdownValue : 'GO!' }}
      </div>
      <div v-if="startFeedback" class="start-feedback">{{ startFeedback }}</div>
    </div>

    <div
      v-if="
        gameMode === 'single' &&
        showTouchControls &&
        (gameState === 'playing' || gameState === 'countdown')
      "
      class="mobile-controls"
    >
      <div class="control-left">
        <button
          class="control-btn left-btn"
          title="左转"
          aria-label="左转"
          @touchstart.prevent="setMobileControl('left', true)"
          @touchend.prevent="setMobileControl('left', false)"
          @touchcancel.prevent="setMobileControl('left', false)"
          @mousedown="setMobileControl('left', true)"
          @mouseup="setMobileControl('left', false)"
          @mouseleave="setMobileControl('left', false)"
        >
          <ArrowLeft :size="24" />
          <span>左转</span>
        </button>
      </div>
      <div class="control-right">
        <button
          class="control-btn right-btn"
          title="右转"
          aria-label="右转"
          @touchstart.prevent="setMobileControl('right', true)"
          @touchend.prevent="setMobileControl('right', false)"
          @touchcancel.prevent="setMobileControl('right', false)"
          @mousedown="setMobileControl('right', true)"
          @mouseup="setMobileControl('right', false)"
          @mouseleave="setMobileControl('right', false)"
        >
          <ArrowRight :size="24" />
          <span>右转</span>
        </button>
      </div>
      <div class="control-gas">
        <button
          class="control-btn gas-btn"
          title="油门"
          aria-label="油门"
          @touchstart.prevent="setMobileControl('gas', true)"
          @touchend.prevent="setMobileControl('gas', false)"
          @touchcancel.prevent="setMobileControl('gas', false)"
          @mousedown="setMobileControl('gas', true)"
          @mouseup="setMobileControl('gas', false)"
          @mouseleave="setMobileControl('gas', false)"
        >
          <Gauge :size="24" />
          <span>油门</span>
        </button>
      </div>
      <div class="control-brake">
        <button
          class="control-btn brake-btn"
          title="刹车与漂移"
          aria-label="刹车与漂移"
          @touchstart.prevent="setMobileControl('brake', true)"
          @touchend.prevent="setMobileControl('brake', false)"
          @touchcancel.prevent="setMobileControl('brake', false)"
          @mousedown="setMobileControl('brake', true)"
          @mouseup="setMobileControl('brake', false)"
          @mouseleave="setMobileControl('brake', false)"
        >
          <Octagon :size="23" />
          <span>刹车</span>
        </button>
      </div>
      <div class="control-action">
        <button
          class="control-btn action-btn"
          aria-label="使用氮气或道具"
          title="使用氮气或道具"
          @touchstart.prevent="startMobileAction"
          @touchend.prevent="stopMobileAction"
          @touchcancel.prevent="stopMobileAction"
          @mousedown="startMobileAction"
          @mouseup="stopMobileAction"
          @mouseleave="stopMobileAction"
        >
          <Zap :size="25" />
          <span>{{ raceConfig.mode === 'item-battle' ? '道具' : '氮气' }}</span>
        </button>
      </div>
    </div>

    <RacePanel
      v-if="gameState === 'result' && !assetLoading"
      title="比赛结束"
      class="game-result"
      close-label="返回车库"
      @close="quitGame"
    >
      <template #tools>
        <button class="race-icon" aria-label="返回上一页" title="返回上一页" @click="goBack">
          <LogOut :size="18" />
        </button>
      </template>
      <div class="race-info">{{ raceLabel }}</div>
      <template v-if="gameMode === 'single'">
        <div class="finish">
          <div>
            <span>总用时</span
            ><strong>{{ formatLap(gameTime + player1Data.penaltyTime, 2) }}</strong>
          </div>
          <div v-if="review">
            <span>{{ ghostLap && checkpointDelta !== null ? '全程差距' : '奖牌' }}</span>
            <strong
              v-if="ghostLap && checkpointDelta !== null"
              :class="{ slower: checkpointDelta > 0 }"
              >{{ signedDelta(checkpointDelta) }}</strong
            >
            <strong v-else>{{ medalLabel }}</strong>
          </div>
          <div v-else>
            <span>{{ player1Data.eliminated ? '已淘汰' : '名次' }}</span
            ><strong>{{ rank }} / {{ totalRacers }}</strong>
          </div>
        </div>
        <div v-if="review" class="review">
          <div v-if="player1Data.penaltyTime > 0" class="warning">重置后本场不更新最佳录像</div>
          <div v-else-if="bestReplayImproved" class="record-banner">
            <Trophy :size="17" />刷新个人最佳全程
          </div>
          <div v-else-if="recordImproved" class="record-banner">刷新本车纪录</div>
          <div class="review-row review-head">
            <span>圈次</span><span>本次用时</span><span>较赛前最佳</span>
          </div>
          <div v-for="(lap, index) in review.laps" :key="index" class="review-row">
            <b>第 {{ index + 1 }} 圈</b>
            <span>{{ formatLap(lap.duration, 2) }}</span>
            <span
              :class="{
                slower: lap.delta !== null && lap.delta > 0,
                faster: lap.delta !== null && lap.delta < 0,
              }"
            >
              {{ lap.delta === null ? '—' : signedDelta(lap.delta) }}
            </span>
          </div>
          <button
            v-if="review.loss && !player1Data.penaltyTime"
            class="loss"
            @click="openComparison(review.loss.index)"
          >
            <span
              >失时最多 · 第 {{ review.loss.lap }} 圈 S{{ review.loss.sector }}
              <b>+{{ formatDelta(review.loss.delta) }}</b></span
            >
            <span><Play :size="14" fill="currentColor" />看赛前走线</span>
          </button>
        </div>
        <div v-if="newUnlocks.length" class="record-banner unlock">
          新外观 · {{ newUnlocks.join('、') }}
        </div>
        <div class="result-stats">
          <div>
            最佳圈速<b>{{
              player1Data.bestLapTime > 0 ? formatLap(player1Data.bestLapTime, 2) : '—'
            }}</b>
          </div>
          <div>
            最高时速<b>{{ Math.floor(maxSpeed * 5) }} km/h</b>
          </div>
          <div>
            技能使用<b>{{ skillsUsed }} 次</b>
          </div>
          <div>
            总分<b>{{ score }}</b>
          </div>
          <div v-if="player1Data.penaltyTime > 0">
            重置罚时<b>+{{ player1Data.penaltyTime.toFixed(1) }} 秒</b>
          </div>
          <div v-if="review && ghostLap">
            奖牌<b>{{ medalLabel }}</b>
          </div>
        </div>
        <div v-if="raceConfig.mode === 'championship'" class="championship-board">
          <div
            v-for="(standing, index) in championshipStandings"
            :key="standing.racerId"
            :class="{ faster: standing.racerId === 'player' }"
          >
            <b>{{ index + 1 }}</b>
            <span>{{
              standing.racerId === 'player' ? currentCar.name : 'AI ' + standing.racerId.slice(-1)
            }}</span>
            <strong>{{ standing.points }} 分</strong>
          </div>
        </div>
      </template>
      <div v-else class="finish">
        <div v-for="(data, index) in [player1Data, player2Data]" :key="index">
          <span>玩家 {{ index + 1 }} {{ winner === index + 1 ? ' · 获胜' : '' }}</span>
          <strong :class="{ faster: winner === index + 1 }">{{
            data.finished ? formatLap(data.finishTime, 2) : '未完赛'
          }}</strong>
        </div>
      </div>

      <template #footer>
        <div class="result-buttons">
          <button class="race-icon" aria-label="回到车库" title="返回车库" @click="quitGame">
            <Warehouse :size="18" />
          </button>
          <button class="race-btn" @click="openRaceSetup">配置比赛</button>
          <button v-if="review && personal" class="race-btn" @click="openReplay()">
            <Play :size="15" />个人最佳录像
          </button>
          <button
            v-if="
              raceConfig.mode === 'championship' &&
              championshipRound < CHAMPIONSHIP_TRACKS.length - 1
            "
            autofocus
            class="race-primary"
            @click="advanceChampionship"
          >
            下一站<ChevronsRight :size="20" />
          </button>
          <button
            v-else-if="raceConfig.mode === 'championship'"
            autofocus
            class="race-primary"
            @click="restartChampionship"
          >
            重跑锦标赛
          </button>
          <button v-else autofocus class="race-primary" @click="startGame">
            <RotateCcw :size="17" />{{ review && personal ? '挑战幽灵' : '同赛道重试' }}
          </button>
        </div>
      </template>
    </RacePanel>

    <RacingSettingsPanel
      v-if="settingsOpen"
      :show-keys="showKeys"
      :settings="racingSettings"
      @close="settingsOpen = false"
      @save="applySettings"
    />
  </RaceViewport>
</template>

<script setup lang="ts">
import { shallowRef, ref, onMounted, onUnmounted, reactive, computed, watch } from 'vue'
import * as THREE from 'three'
import {
  ArrowLeft,
  ArrowRight,
  Gauge,
  Octagon,
  PackageOpen,
  Pause,
  Zap,
  ChevronsRight,
  LogOut,
  Play,
  RotateCcw,
  Settings,
  Trophy,
  Warehouse,
} from '@lucide/vue'
import { reviewTrial } from './trialReview'
import { createRaceEffects } from './raceEffects'
import { useRaceSelection } from './composables/useRaceSelection'
import { useGameBack } from '@/apps/game-center/useGameBack'
import {
  RACING_CARS,
  RACING_DRIFT,
  RACING_TRACK,
  RACING_SCORE,
  RACING_PHYSICS,
  RACING_CAMERA,
  type RacingCar,
} from './config'
import { getCarById, cycleCar, renderSplitScreenView } from './utils'
import {
  buildTrack,
  buildEnvironment,
  disposeObject,
  crossedGate,
  queryTrack,
  trackFrameAt,
  type Collectible,
  type CheckpointGate,
} from './track'
import {
  buildCarMesh,
  buildLoadedCarMesh,
  hasCarModelFailed,
  preloadCarModels,
  type CarMeshes,
} from './car'
import { CarShowroom } from './showroom'
import { ParticleSystem } from './particles'
import { racingAudio } from './audio'
import { updateAI, raceProgress, type AICarState } from './ai'
import { createPlayerData, isRacerActive, resetPlayerData, type PlayerData } from './types'
import {
  createDriveState,
  drive,
  moveOnTrack,
  resolveStart,
  MINI_BOOST,
  type DriveInput,
} from './driving'
import { usePersonalBests } from './composables/usePersonalBests'
import ReplayControls from './components/ReplayControls.vue'
import './racing-ui.css'
import RacePanel from './components/RacePanel.vue'
import RaceViewport from './components/RaceViewport.vue'
import RaceGarage from './components/RaceGarage.vue'
import RaceSetup from './components/RaceSetup.vue'
import RacingSettingsPanel from './components/RacingSettingsPanel.vue'
import {
  TRACKS,
  getMedal,
  CHAMPIONSHIP_TRACKS,
  TIME_TRIAL_LAPS,
  MODE_LABELS,
  type FixedTrackId,
  type LiveryId,
  type Medal,
  type RacingSettings,
} from './game'
import {
  addCombo,
  championshipPoints,
  driftLevel,
  driftScore,
  pickItem,
  resolveHit,
  sortChampionship,
  tickCombo,
  type ChampionshipEntry,
  type DriftLevel,
} from './rules'
import {
  loadRacingSave,
  loadRacingSettings,
  loadRaceConfig,
  applyUnlocks,
  saveRacingSave,
  saveRacingSettings,
  saveRaceConfig,
  updateRecord,
} from './storage'
import {
  GhostRecorder,
  interpolateGhost,
  ghostProgress,
  type GhostLap,
  type GhostRace,
} from './ghost'
import { loadTrackEnvironment, loadTrackProps, preloadRaceAssets } from './assets'
import { recordGameResult } from '@/apps/game-center/profile'
import { useRacingGamepads } from './composables/useRacingGamepads'
import { createRacingKeyboardControls, createRacingKeyboardHandlers } from './keyboard'
import {
  DRIFT_LEVEL_LABELS,
  ITEM_LABELS,
  LIVERY_LABELS,
  MEDAL_LABELS,
  formatLap,
  displayKey,
  formatRaceDelta as formatDelta,
  itemLabel,
} from './presentation'

const goBack = useGameBack()
const gameCanvas = ref<HTMLCanvasElement>()
let canvasObserver: ResizeObserver
let renderWidth = 0
let renderHeight = 0
const minimapCanvas = ref<HTMLCanvasElement>()

const showRaceSetup = ref(false)
const settingsOpen = ref(false)
const showKeys = ref(false)
function openSettings(keys: boolean) {
  showKeys.value = keys
  settingsOpen.value = true
}

function signedDelta(time: number) {
  return (time >= 0.005 ? '+' : time <= -0.005 ? '−' : '') + formatDelta(time)
}

const assetLoading = ref(false)
const assetLoadingProgress = ref(0)
const assetLoadingLabel = ref('准备赛车资源')
const showroomLoading = ref(true)
const { config: raceConfig, select: selectRace, gameMode } = useRaceSelection(loadRaceConfig())
let randomTrackSeed: number | undefined
const racingSettings = reactive<RacingSettings>(loadRacingSettings())
const racingSave = ref(loadRacingSave())
const championshipRound = ref(0)
const championshipStandings = ref<ChampionshipEntry[]>([])
const recordImproved = ref(false)
const bestReplayImproved = ref(false)
const bests = usePersonalBests()
const replay = shallowRef<GhostRace | null>(null)
const replayFromResult = ref(false)
const earnedMedal = ref<Medal>('none')
const checkpointDelta = ref<number | null>(null)
const incomingWarningUntil = ref(0)
const startFeedback = ref('')
const newUnlocks = ref<string[]>([])
const activeTrackId = computed<FixedTrackId | 'random'>(() => {
  if (raceConfig.mode === 'championship') return CHAMPIONSHIP_TRACKS[championshipRound.value]
  return raceConfig.trackId
})
const personal = computed(() =>
  activeTrackId.value === 'random' ? undefined : bests.records.get(activeTrackId.value),
)
watch([showRaceSetup, () => raceConfig.mode, activeTrackId], ([open, mode, track]) => {
  if (open && mode === 'time-trial' && track !== 'random') void bests.load(track)
})
const activeTrack = computed(() =>
  activeTrackId.value === 'random' ? undefined : TRACKS[activeTrackId.value],
)
const raceLabel = computed(() =>
  [
    MODE_LABELS[raceConfig.mode].label,
    activeTrack.value?.name ?? '无限赛道',
    totalLaps.value + ' 圈',
  ].join(' · '),
)
const activeTrackWidth = computed(() => activeTrack.value?.width ?? RACING_TRACK.WIDTH)
const activeCheckpointCount = computed(
  () => activeTrack.value?.checkpoints ?? RACING_TRACK.CHECKPOINTS,
)

// 游戏状态
const gameState = ref<'menu' | 'countdown' | 'playing' | 'paused' | 'result' | 'replay'>('menu')
const selectedCar = ref(1)
const selectedCar2 = ref(2)
const speed = ref(0)
const maxSpeed = ref(0)
const gameTime = ref(0)
const currentLap = ref(1)
const totalLaps = ref(3)
const skillsUsed = ref(0)
const winner = ref(1)
const multiFinishDeadline = ref(0)
const score = ref(0)
const combo = ref(0)
const comboIdle = ref(0)
// 竞速新增：倒计时 / 名次 / 圈速 / 氮气状态
const countdownValue = ref(-1) // 3/2/1 → 0=GO → -1 隐藏
const rank = ref(1)
const previousRank = ref(1)
const totalRacers = ref(1)
const lapTime = ref(0)
const boosting = ref(false)
const nitroPercent = computed(() => {
  const capacity = currentCar.value?.nitroCapacity || 100
  return Math.min(100, (player1Data.nitro / capacity) * 100)
})
const driftLevelName = computed<DriftLevel>(() => driftLevel(player1Data.driftCharge))
const driftLevelLabel = computed(() => DRIFT_LEVEL_LABELS[driftLevelName.value])
const medalLabel = computed(() => MEDAL_LABELS[earnedMedal.value])
const heldItemLabel = computed(() =>
  player1Data.heldItem ? ITEM_LABELS[player1Data.heldItem] : '等待拾取',
)
const coarsePointer =
  typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches
const showTouchControls = computed(
  () =>
    racingSettings.touchControls === true ||
    (racingSettings.touchControls === 'auto' && coarsePointer),
)

const cars = RACING_CARS

// 计算当前选择的车辆
const currentCar = computed(() => getCarById(selectedCar.value) || cars[0])
const currentCar2 = computed(() => getCarById(selectedCar2.value) || cars[1])

function openRaceSetup() {
  if (gameState.value !== 'menu') quitGame()
  showRaceSetup.value = true
}

async function startConfiguredRace() {
  if (assetLoading.value) return
  randomTrackSeed =
    raceConfig.trackId === 'random' ? Math.floor(Math.random() * 2 ** 32) : undefined
  saveRaceConfig(raceConfig)
  totalLaps.value = raceConfig.laps
  if (raceConfig.mode === 'championship') {
    championshipRound.value = 0
    championshipStandings.value = [
      { racerId: 'player', points: 0, wins: 0, totalTime: 0 },
      { racerId: 'ai-1', points: 0, wins: 0, totalTime: 0 },
      { racerId: 'ai-2', points: 0, wins: 0, totalTime: 0 },
      { racerId: 'ai-3', points: 0, wins: 0, totalTime: 0 },
    ]
  } else {
    championshipStandings.value = []
  }
  const track = activeTrackId.value
  const [loaded] = await Promise.all([
    prepareAssets(),
    raceConfig.mode === 'time-trial' && track !== 'random' ? bests.load(track) : undefined,
  ])
  if (loaded && !racingDisposed) startGame()
}

async function prepareAssets() {
  showRaceSetup.value = false
  assetLoading.value = true
  assetLoadingProgress.value = 0
  try {
    await preloadRaceAssets(activeTrackId.value, (progress, label) => {
      assetLoadingProgress.value = Math.round(progress * 0.72)
      assetLoadingLabel.value = label
    })
    assetLoadingLabel.value = '装配真实赛车'
    await preloadCarModels(
      RACING_CARS.map((car) => car.id),
      (completed, total) => {
        assetLoadingProgress.value = 72 + Math.round((completed / Math.max(total, 1)) * 28)
      },
    )
    assetLoadingLabel.value = '资源就绪'
    assetLoadingProgress.value = 100
  } finally {
    assetLoading.value = false
  }
  return !racingDisposed
}

function applySettings(value: RacingSettings) {
  Object.assign(racingSettings, value)
  saveRacingSettings(racingSettings)
  applyRendererQuality()
  racingAudio.setVolumes(
    racingSettings.masterVolume,
    racingSettings.engineVolume,
    racingSettings.effectsVolume,
  )
}

function racerRankFor(data: PlayerData): number {
  if (gameMode.value === 'single') return data === player1Data ? rank.value : 2
  const ownProgress = raceProgress(trackPoints, data)
  const other = data === player1Data ? player2Data : player1Data
  return raceProgress(trackPoints, other) > ownProgress ? 2 : 1
}

function selectLivery(livery: LiveryId) {
  if (!racingSave.value.unlockedLiveries.includes(livery)) return
  racingSave.value.selectedLivery = livery
  saveRacingSave(racingSave.value)
  showroom?.setLivery(livery)
}

function playerNitroPercent(data: PlayerData, player: number): number {
  const capacity = getSelectedCarData(player)?.nitroCapacity || 100
  return Math.min(100, (data.nitro / capacity) * 100)
}

function applyRendererQuality() {
  if (!renderer) return
  const ratio =
    racingSettings.quality === 'high' ? 1.5 : racingSettings.quality === 'medium' ? 1.15 : 1
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, ratio))
  renderer.shadowMap.enabled = racingSettings.quality !== 'low'
}

function particleCount(base: number): number {
  return Math.round(base * (racingSettings.particles / 100))
}

function createRaceCar(config: RacingCar, livery: LiveryId): CarMeshes {
  const loaded = buildLoadedCarMesh(config, livery)
  if (loaded) return loaded
  if (hasCarModelFailed(config.id)) return buildCarMesh(config)
  throw new Error(`赛车 ${config.name} 的真实模型尚未完成装载`)
}

// 选车 3D 展厅（仅菜单界面渲染，独立 renderer/场景，详见 ./showroom）
// 注意：RaceGarage 是 v-if，离开菜单时 showroomCanvas DOM 元素会被销毁，旧的
// renderer 还绑在那个已被卸载的 canvas 上，导致返回菜单后新 canvas 空白。
// 所以 showroom 的生命周期跟 gameState==='menu' 绑定：进 menu 用当前 canvas 新建，
// 离开 menu 立即 dispose 释放 WebGL 上下文（顺带也避免比赛期间双上下文共存）。
const showroomCanvas = ref<HTMLCanvasElement>()
let showroom: CarShowroom | null = null

const menuCovered = computed(() => showRaceSetup.value || settingsOpen.value || assetLoading.value)
watch(menuCovered, (covered) => {
  if (covered) showroom?.stop()
  else showroom?.start()
})

function ensureShowroom(): void {
  if (showroom || !showroomCanvas.value) return
  showroomLoading.value = true
  showroom = new CarShowroom(showroomCanvas.value)
  showroom.setLivery(racingSave.value.selectedLivery)
  showroom.setSlots(gameMode.value === 'multi' ? 2 : 1)
  showroom.setCar(0, currentCar.value)
  showroom.setCar(1, currentCar2.value)
  if (!menuCovered.value) showroom.start()
  void preloadCarModels(RACING_CARS.map((car) => car.id)).finally(() => {
    if (!racingDisposed && gameState.value === 'menu') showroomLoading.value = false
  })
}

function disposeShowroom(): void {
  showroom?.dispose()
  showroom = null
}

// 选中变化 → 展厅换车 + 切换音效。flush: 'sync' 让 AudioContext 的创建/恢复
// 保持在点击/按键手势的同步调用栈内，避免被浏览器挂起导致首次无声
watch(
  currentCar,
  (car) => {
    showroom?.setCar(0, car)
    racingAudio.init()
    racingAudio.uiSwitch()
  },
  { flush: 'sync' },
)
watch(
  currentCar2,
  (car) => {
    showroom?.setCar(1, car)
    racingAudio.init()
    racingAudio.uiSwitch()
  },
  { flush: 'sync' },
)
watch(gameMode, (mode) => {
  showroom?.setSlots(mode === 'multi' ? 2 : 1)
})
// 展厅只在菜单渲染：进 menu 用新 canvas 重建，离开 menu 释放。
// flush: 'post' 让 watcher 在 Vue DOM 更新（v-if 挂载新 showroomCanvas）之后跑，
// 否则 ensureShowroom 时 showroomCanvas.value 还是 null，绑不到新 canvas。
watch(
  gameState,
  (state) => {
    if (state === 'menu') {
      ensureShowroom()
    } else {
      disposeShowroom()
    }
  },
  { flush: 'post' },
)

function chooseCar(player: number, id: number) {
  if (player === 1) selectedCar.value = id
  else selectedCar2.value = id
}

function changeCar(player: number, direction: 1 | -1) {
  cycleCar(player === 1 ? selectedCar : selectedCar2, direction)
}

// 玩家数据（PlayerData 类型与工厂已抽到 ./types）
const player1Data = reactive<PlayerData>(createPlayerData())
const player2Data = reactive<PlayerData>(createPlayerData())

// 控制状态
const mobileControls = reactive({
  left: false,
  right: false,
  gas: false,
  brake: false,
  action: false,
})

const keyboardControls = reactive(createRacingKeyboardControls())

type MobileControl = keyof typeof mobileControls

function setMobileControl(control: MobileControl, value: boolean) {
  mobileControls[control] = value
  if (control === 'gas' && value) captureThrottle(1)
}

function startMobileAction() {
  mobileControls.action = true
  onActionPress(1)
}

function stopMobileAction() {
  mobileControls.action = false
}

function captureThrottle(player: number) {
  if (gameState.value !== 'countdown' && gameState.value !== 'playing') return
  const state = drives[player - 1]
  if (state.throttleAt === null && gameTime.value < 0.2) state.throttleAt = performance.now()
}

const { gamepadControls, pollGamepads } = useRacingGamepads({
  onAction: onActionPress,
  onReset(player) {
    if (gameState.value !== 'playing') return
    resetRacer(player === 1 ? player1Data : player2Data, player === 1 ? car1 : car2)
  },
  onPauseToggle() {
    if (settingsOpen.value || document.hidden) return
    if (gameState.value === 'paused') resumeGame()
    else pauseGame()
  },
  onGasStart: captureThrottle,
})

// Three.js 变量
let scene: THREE.Scene
let camera: THREE.PerspectiveCamera
let camera2: THREE.PerspectiveCamera
let renderer: THREE.WebGLRenderer
let environmentTexture: THREE.DataTexture | null = null
let racingDisposed = false
let car1: THREE.Group
let car2: THREE.Group
let nitroFlame1: THREE.Mesh | null = null
let wheels1: THREE.Mesh[] = []
let animationId: number
let ghostMesh: THREE.Group | null = null
let activeGhost: GhostRace | null = null
let raceLaps: GhostLap[] = []
const trialSplits: number[] = []
const review = shallowRef<ReturnType<typeof reviewTrial>>(null)
const ghostLap = ref(0)
const ghostFinished = ref(false)
const ghostRecorder = new GhostRecorder()
let raceGoAt = 0
const drives = [createDriveState(), createDriveState()]
let ghostFlame: THREE.Mesh | null = null
const ghostMaterials: THREE.Material[] = []
let splitUntil = 0
const replayTime = ref(0)
const replayPlaying = ref(false)
const replayRate = ref(1)
let replayLastTime = 0
let nitroFlame2: THREE.Mesh | null = null
let wheels2: THREE.Mesh[] = []
const deployedObstacles: {
  mesh: THREE.Mesh
  type: 'oil' | 'roadblock'
  owner: PlayerData
  expiresAt: number
}[] = []

// 游戏数据（几何搭建已抽到 ./track）
let trackPoints: THREE.Vector3[] = []
let checkpoints: THREE.Vector3[] = []
let collectibles: Collectible[] = []
let gates: CheckpointGate[] = []
let aiCars: AICarState[] = []
let particles: ParticleSystem | null = null

// 相机状态（平滑跟随 + 碰撞震动）
const camPos = new THREE.Vector3()
let camInitialized = false
let cameraShake = 0
// 撞车音效冷却（秒，gameTime 基准），防止每帧连响
let lastCrashSoundAt = -10
let cleanSegment = true
const nearMissCooldown = new WeakMap<PlayerData, number>()

const effects = createRaceEffects()
const shields = new Map<PlayerData, THREE.Mesh<THREE.SphereGeometry, THREE.MeshStandardMaterial>>()
const magnets = new Map<PlayerData, number>()
let pausedAt = 0
// 漂移相关常量见 RACING_DRIFT（config.ts）
// 漂移痕迹
const tireMarks: { mesh: THREE.Mesh; opacity: number; createdAt: number }[] = []
let lastTireMarkTime = 0

function clearInputs() {
  Object.assign(keyboardControls, createRacingKeyboardControls())
  for (const key of Object.keys(mobileControls) as MobileControl[]) mobileControls[key] = false
}

function pauseGame() {
  if (gameState.value !== 'playing' && gameState.value !== 'countdown') return
  pausedAt = performance.now()
  clearInputs()
  gameState.value = 'paused'
  racingAudio.stopEngine()
}

function resumeGame() {
  if (gameState.value !== 'paused' || settingsOpen.value || document.hidden) return
  const now = performance.now()
  const pausedFor = now - pausedAt
  raceGoAt += pausedFor
  for (const state of drives) {
    if (state.throttleAt !== null) state.throttleAt += pausedFor
  }
  gameState.value = countdownValue.value > 0 ? 'countdown' : 'playing'
  if (gameState.value === 'playing' && gameMode.value === 'single') racingAudio.startEngine()
  lastTime = now
}

function onVisibilityChange() {
  if (!document.hidden) return
  if (gameState.value === 'replay') replayPlaying.value = false
  else pauseGame()
}

// 退出游戏
function quitGame() {
  effects.clear()
  activeGhost = null
  raceLaps = []
  gameState.value = 'menu'
  countdownValue.value = -1
  racingAudio.stopEngine()
  if (animationId) {
    cancelAnimationFrame(animationId)
  }
}

// 初始化Three.js场景
function initScene() {
  if (!gameCanvas.value) return

  // 重开比赛前先释放旧场景的 GPU 资源（几何体/材质/贴图），避免内存泄漏
  if (scene) {
    environmentTexture?.dispose()
    environmentTexture = null
    disposeObject(scene)
    while (scene.children.length > 0) {
      scene.remove(scene.children[0])
    }
  }

  scene = new THREE.Scene()
  const initializedScene = scene
  const trackTheme = activeTrack.value
  scene.background = new THREE.Color(trackTheme?.sky ?? 0x7fc8f8)
  scene.fog = new THREE.Fog(trackTheme?.fog ?? 0x7fc8f8, 120, 420)

  camera = new THREE.PerspectiveCamera(RACING_CAMERA.FOV_BASE, 1, 0.1, 1000)
  camInitialized = false
  if (gameMode.value === 'multi') camera2 = camera.clone()

  // 复用同一个 WebGLRenderer，避免每次开始/重开游戏都 new 一个上下文导致泄漏
  // （反复创建且不 dispose 旧上下文会让浏览器累计超限并封禁该页面，报
  // "Error creating WebGL context / context loss and was blocked"）
  if (!renderer) {
    renderer = new THREE.WebGLRenderer({
      canvas: gameCanvas.value,
      antialias: true,
      powerPreference: 'high-performance',
    })
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFShadowMap
    // 上下文丢失时阻止默认行为，浏览器才会触发后续的 restored 事件让 three 自动重建
    gameCanvas.value.addEventListener('webglcontextlost', (e) => e.preventDefault())
  }
  resizeCanvas()
  // 上限 1.5 足够清晰；2x + MSAA + 阴影的填充率压力是集成显卡掉上下文的高发原因
  applyRendererQuality()

  // 光照：半球光 + 环境光打底，平行光投影。
  // 显式配置阴影相机范围——DirectionalLight 默认阴影相机只有 ±5，大场景下几乎看不到影子
  const hemisphereLight = new THREE.HemisphereLight(0xcfe8ff, 0x4a7c3f, 0.55)
  scene.add(hemisphereLight)
  const ambientLight = new THREE.AmbientLight(0xffffff, 0.25)
  scene.add(ambientLight)
  const directionalLight = new THREE.DirectionalLight(0xfff5e0, 1.1)
  directionalLight.position.set(80, 120, 60)
  directionalLight.castShadow = true
  directionalLight.shadow.mapSize.set(1024, 1024)
  directionalLight.shadow.camera.left = -160
  directionalLight.shadow.camera.right = 160
  directionalLight.shadow.camera.top = 160
  directionalLight.shadow.camera.bottom = -160
  directionalLight.shadow.camera.far = 400
  directionalLight.shadow.bias = -0.0005
  scene.add(directionalLight)

  // 赛道 + 环境（路面 ribbon / 路缘石 / 门楼 / 收集物 / 装饰，见 ./track）
  const trackBuild = buildTrack(scene, trackTheme, {
    itemMode: raceConfig.mode === 'item-battle',
    randomSeed: randomTrackSeed,
  })
  trackPoints = trackBuild.trackPoints
  checkpoints = trackBuild.checkpoints
  gates = trackBuild.gates
  collectibles = trackBuild.collectibles
  buildEnvironment(scene, trackTheme, racingSettings.quality)
  void loadTrackProps(
    initializedScene,
    activeTrackId.value,
    trackPoints,
    activeTrackWidth.value,
    racingSettings.quality,
    () => racingDisposed || scene !== initializedScene,
  )
  void loadTrackEnvironment(activeTrackId.value).then((texture) => {
    if (!texture) return
    if (racingDisposed || scene !== initializedScene) {
      texture.dispose()
      return
    }
    environmentTexture = texture
    initializedScene.environment = texture
    initializedScene.environmentIntensity =
      activeTrackId.value === 'ridge' ? 0.4 : racingSettings.quality === 'low' ? 0.55 : 0.85
  })
  particles?.dispose() // 上一局的粒子系统共享几何体
  particles = new ParticleSystem(scene)

  // 玩家赛车（造型见 ./car）
  const c1 = replay.value
    ? createRaceCar(getCarById(replay.value.carId)!, 'classic')
    : createRaceCar(currentCar.value, racingSave.value.selectedLivery)
  car1 = c1.group
  nitroFlame1 = c1.nitroFlame
  wheels1 = c1.wheels
  scene.add(car1)
  ghostMesh = null
  ghostFlame = null
  ghostMaterials.length = 0
  if (replay.value) {
    aiCars = []
    for (const item of collectibles) item.mesh.visible = false
    return
  }

  if (gameMode.value === 'multi') {
    const c2 = createRaceCar(currentCar2.value, racingSave.value.selectedLivery)
    car2 = c2.group
    nitroFlame2 = c2.nitroFlame
    wheels2 = c2.wheels
    scene.add(car2)
    aiCars = []
  } else {
    // AI 对手：用玩家未选的赛车，性格各异（走线偏移 + 配速差异），见 ./ai
    aiCars = []
    const aiConfigs = RACING_CARS.filter((c) => c.id !== selectedCar.value).slice(
      0,
      raceConfig.aiCount,
    )
    const personalities = ['aggressive', 'steady', 'drifter', 'sprinter'] as const
    aiConfigs.forEach((config, i) => {
      const meshes = createRaceCar(config, 'classic')
      scene.add(meshes.group)
      aiCars.push({
        data: createPlayerData(),
        mesh: meshes.group,
        nitroFlame: meshes.nitroFlame,
        car: config,
        laneOffset: (i - (aiConfigs.length - 1) / 2) * 2.5,
        paceFactor: 0.96 + i * 0.025,
        personality: personalities[i % personalities.length],
        isDrifting: false,
        mistakeTimer: 0,
        itemCooldown: 4 + i * 1.5,
        stuckTimer: 0,
        lastProgress: -Infinity,
        resetCooldown: 0,
      })
    })
  }
}

/** 发车格摆位：玩家在起步线旁（杆位），AI/玩家2 错落排布。 */
function placeRacersOnGrid() {
  const p0 = trackPoints[0]
  const { dir, perp } = trackFrameAt(trackPoints, 0)
  const startAngle = Math.atan2(dir.x, dir.z)

  resetPlayerData(
    player1Data,
    p0.x - perp.x * 3,
    p0.z - perp.z * 3,
    startAngle,
    activeCheckpointCount.value,
  )
  car1.position.set(player1Data.position.x, 0, player1Data.position.z)
  car1.rotation.y = startAngle

  if (gameMode.value === 'multi') {
    resetPlayerData(
      player2Data,
      p0.x + perp.x * 3,
      p0.z + perp.z * 3,
      startAngle,
      activeCheckpointCount.value,
    )
    car2.position.set(player2Data.position.x, 0, player2Data.position.z)
    car2.rotation.y = startAngle
  } else {
    aiCars.forEach((ai, i) => {
      const back = 6 + Math.floor(i / 2) * 6
      const side = i % 2 === 0 ? 3.2 : -3.2
      const x = p0.x - dir.x * back + perp.x * side
      const z = p0.z - dir.z * back + perp.z * side
      resetPlayerData(ai.data, x, z, startAngle, activeCheckpointCount.value)
      ai.mesh.position.set(x, 0, z)
      ai.mesh.rotation.y = startAngle
    })
  }
}

/** 将赛车放回当前中心线附近；用于玩家主动脱困，统一附加时间惩罚并清空连击。 */
function resetRacer(data: PlayerData, mesh?: THREE.Group) {
  if (!mesh || trackPoints.length === 0 || data.finished || data.eliminated) return
  const nearest = queryTrack(trackPoints, data.position.x, data.position.z)
  const safeIndex = Math.max(0, nearest.segIndex - 2)
  const frame = trackFrameAt(trackPoints, safeIndex)
  const point = trackPoints[safeIndex]
  data.position = { x: point.x, z: point.z }
  data.rotation = Math.atan2(frame.dir.x, frame.dir.z)
  data.speed = 0
  data.driftCharge = 0
  data.penaltyTime += 2.5
  const index = data === player1Data ? 0 : 1
  drives[index] = createDriveState()
  if (!index && raceConfig.mode === 'time-trial') ghostRecorder.invalidate()
  mesh.position.set(point.x, 0, point.z)
  mesh.rotation.y = data.rotation
  combo.value = 0
  comboIdle.value = 0
  if (data === player1Data)
    startFeedback.value =
      raceConfig.mode === 'time-trial' ? '已重置 · +2.5 秒 · 本场不更新录像' : '已重置 · +2.5 秒'
  effects.after(1.8, () => {
    if (startFeedback.value.startsWith('已重置')) startFeedback.value = ''
  })
}

function prepareGhost() {
  if (raceConfig.mode !== 'time-trial' || !personal.value) return
  // 整场使用发车时的个人最佳，冲线后更新的纪录留给下一场。
  const race = personal.value
  activeGhost = race
  const ghostCar = createRaceCar(getCarById(race.carId)!, 'classic')
  ghostMesh = ghostCar.group
  ghostFlame = ghostCar.nitroFlame
  ghostMesh.visible = false
  ghostMesh.traverse((object) => {
    const mesh = object as THREE.Mesh
    if (!mesh.material) return
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
    const transparentMaterials = materials.map((material) => {
      const clone = material.clone()
      clone.transparent = true
      clone.opacity = racingSettings.ghostOpacity
      ghostMaterials.push(clone)
      clone.depthWrite = false
      return clone
    })
    mesh.material = Array.isArray(mesh.material) ? transparentMaterials : transparentMaterials[0]
    mesh.castShadow = false
  })
  scene.add(ghostMesh)
  updateGhostPlayback()
}

function updateGhostPlayback() {
  if (!ghostMesh || !activeGhost) return
  const elapsed = gameTime.value
  const { frame, lap, finished } = ghostProgress(activeGhost, elapsed)
  ghostLap.value = lap
  ghostFinished.value = finished
  const fade = THREE.MathUtils.clamp(Math.min(elapsed, activeGhost.duration - elapsed) / 0.35, 0, 1)
  ghostMesh.visible = fade > 0
  for (const material of ghostMaterials) material.opacity = racingSettings.ghostOpacity * fade
  if (ghostFlame) ghostFlame.visible = Boolean(frame.boosting)
  ghostMesh.position.set(frame.x, 0.03, frame.z)
  ghostMesh.rotation.y = frame.rotation
}

function checkCarCollision(
  car1Pos: { x: number; z: number },
  car2Pos: { x: number; z: number },
): boolean {
  const distance = Math.sqrt(
    Math.pow(car1Pos.x - car2Pos.x, 2) + Math.pow(car1Pos.z - car2Pos.z, 2),
  )
  return distance < 3
}

function collectReward(playerData: PlayerData, playerNum: number) {
  const carData = getSelectedCarData(playerNum) || RACING_CARS[0]
  const nextCombo = addCombo({ value: combo.value, idle: comboIdle.value })
  if (playerNum === 1) {
    combo.value = nextCombo.value
    comboIdle.value = nextCombo.idle
    score.value += RACING_SCORE.COLLECTIBLE_BASE * Math.max(1, nextCombo.value)
    racingAudio.collect(nextCombo.value)
  }
  playerData.nitro = Math.min(carData.nitroCapacity, playerData.nitro + 7)
  playerData.speed = Math.min(
    playerData.speed + RACING_SCORE.DRIFT_BOOST_SPEED,
    getCarMaxSpeed(playerNum),
  )
}

function collectTrackItem(
  item: Collectible,
  data: PlayerData,
  playerNum: number,
  racerRank: number,
): boolean {
  if (item.collected || (item.kind === 'item' && data.heldItem)) return false
  item.collected = true
  item.mesh.visible = false
  item.respawnAt = item.kind === 'item' ? gameTime.value + 8 : Infinity
  if (item.kind === 'item') {
    data.heldItem = pickItem(racerRank, totalRacers.value)
    if (playerNum === 1) racingAudio.collect(3)
  } else {
    collectReward(data, playerNum)
  }
  return true
}

function awardTechnique(points: number, nitro = 6) {
  const nextCombo = addCombo({ value: combo.value, idle: comboIdle.value })
  combo.value = nextCombo.value
  comboIdle.value = nextCombo.idle
  score.value += points * Math.max(1, nextCombo.value)
  player1Data.nitro = Math.min(currentCar.value.nitroCapacity, player1Data.nitro + nitro)
}

function applyHit(target: PlayerData, multiplier: number): boolean {
  const result = resolveHit(target.speed, target.shieldHits, multiplier)
  target.speed = result.speed
  target.shieldHits = result.shieldHits
  if (result.blocked) {
    deactivateShield(target)
    racingAudio.collect(4)
    return false
  }
  target.driftCharge = 0
  if (target === player1Data) cleanSegment = false
  return true
}

function onActionPress(player: number) {
  if (raceConfig.mode === 'item-battle' && gameState.value === 'playing') useHeldItem(player)
}

function useHeldItem(player: number) {
  const data = player === 1 ? player1Data : player2Data
  const item = data.heldItem
  if (!item) return
  data.heldItem = null
  if (item === 'nitro') {
    data.boostUntil = Math.max(data.boostUntil, gameTime.value) + RACING_DRIFT.ITEM_BOOST_DURATION
    data.speed = Math.min(
      data.speed + 12,
      getCarMaxSpeed(player) * RACING_DRIFT.BOOST_MAX_SPEED_MULTIPLIER,
    )
    racingAudio.nitro()
  } else if (item === 'shield') {
    activateShield(data, 8)
  } else if (item === 'missile') {
    launchMissile(player)
  } else if (item === 'magnet') {
    activateMagnet(data, 6)
  } else if (item === 'oil' || item === 'roadblock') {
    deployObstacle(data, item)
  } else if (item === 'jammer') {
    const target =
      player === 1 && gameMode.value === 'single'
        ? aiCars.find((ai) => !ai.data.finished && !ai.data.eliminated)?.data
        : player === 1
          ? player2Data
          : player1Data
    if (target) {
      target.jammedUntil = gameTime.value + 4
      target.speed *= 0.86
    }
  }
  skillsUsed.value++
}

function deployObstacle(owner: PlayerData, type: 'oil' | 'roadblock') {
  const size = type === 'oil' ? [3.6, 0.08, 2.8] : [5, 1.2, 1.2]
  const material = new THREE.MeshStandardMaterial({
    color: type === 'oil' ? 0x171522 : 0xff6b45,
    roughness: type === 'oil' ? 0.18 : 0.8,
    metalness: type === 'oil' ? 0.35 : 0.05,
  })
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(size[0], size[1], size[2]), material)
  mesh.position.set(
    owner.position.x - Math.sin(owner.rotation) * 5,
    size[1] / 2,
    owner.position.z - Math.cos(owner.rotation) * 5,
  )
  mesh.rotation.y = owner.rotation
  scene.add(mesh)
  deployedObstacles.push({ mesh, type, owner, expiresAt: gameTime.value + 16 })
}

function updateObstacles() {
  const racers: PlayerData[] = [player1Data]
  if (gameMode.value === 'multi') racers.push(player2Data)
  else racers.push(...aiCars.map((ai) => ai.data))
  for (let i = deployedObstacles.length - 1; i >= 0; i--) {
    const obstacle = deployedObstacles[i]
    if (gameTime.value >= obstacle.expiresAt) {
      scene.remove(obstacle.mesh)
      obstacle.mesh.geometry.dispose()
      ;(obstacle.mesh.material as THREE.Material).dispose()
      deployedObstacles.splice(i, 1)
      continue
    }
    for (const racer of racers) {
      if (racer === obstacle.owner || racer.eliminated) continue
      const distance = Math.hypot(
        racer.position.x - obstacle.mesh.position.x,
        racer.position.z - obstacle.mesh.position.z,
      )
      if (distance < (obstacle.type === 'oil' ? 2.6 : 3.3)) {
        if (applyHit(racer, obstacle.type === 'oil' ? 0.58 : 0.35)) {
          if (obstacle.type === 'oil') racer.rotation += 0.65
          particles?.spawnSparks(racer.position.x, 0.5, racer.position.z, particleCount(7))
        }
        if (obstacle.owner === player1Data && racer !== player1Data) awardTechnique(180, 8)
        obstacle.expiresAt = 0
        break
      }
    }
  }
}

function updateAIItems(delta: number) {
  aiCars.forEach((ai) => {
    ai.itemCooldown -= delta
    if (ai.data.eliminated || ai.data.finished) return
    const aiProgress = raceProgress(trackPoints, ai.data)
    const aiRank =
      1 +
      [player1Data, ...aiCars.map((entry) => entry.data)].filter(
        (data) => data !== ai.data && raceProgress(trackPoints, data) > aiProgress,
      ).length
    if (!ai.data.heldItem) {
      const box = collectibles.find(
        (item) =>
          !item.collected &&
          item.kind === 'item' &&
          Math.hypot(
            ai.data.position.x - item.mesh.position.x,
            ai.data.position.z - item.mesh.position.z,
          ) < 5.5,
      )
      if (box) collectTrackItem(box, ai.data, 0, aiRank)
    }
    if (ai.itemCooldown > 0 || !ai.data.heldItem) return
    ai.itemCooldown = 5 + Math.random() * 4
    if (ai.data.heldItem === 'missile') {
      incomingWarningUntil.value = Math.max(incomingWarningUntil.value, gameTime.value + 1.35)
      effects.after(1.2, () => {
        if (!isRacerActive(ai.data)) return
        launchMissileFrom(ai.mesh, player1Data)
      })
    } else if (ai.data.heldItem === 'jammer') {
      player1Data.jammedUntil = gameTime.value + 4
      player1Data.speed *= 0.86
    } else if (ai.data.heldItem === 'nitro') {
      ai.data.boostUntil = gameTime.value + RACING_DRIFT.ITEM_BOOST_DURATION
      ai.data.speed = Math.min(
        ai.data.speed + 12,
        (ai.car.speed / 5) * RACING_DRIFT.BOOST_MAX_SPEED_MULTIPLIER,
      )
    } else if (ai.data.heldItem === 'oil' || ai.data.heldItem === 'roadblock') {
      deployObstacle(ai.data, ai.data.heldItem)
    } else if (ai.data.heldItem === 'shield') {
      ai.data.shieldHits = 1
      ai.data.shieldUntil = gameTime.value + 8
    } else if (ai.data.heldItem === 'magnet') {
      const box = collectibles.find((item) => !item.collected && item.kind === 'item')
      if (box) {
        box.mesh.position.x += (ai.data.position.x - box.mesh.position.x) * 0.8
        box.mesh.position.z += (ai.data.position.z - box.mesh.position.z) * 0.8
      }
    }
    ai.data.heldItem = null
  })
}

function launchMissile(player: number) {
  const playerCar = player === 1 ? car1 : car2
  if (!playerCar) return

  // 锁定目标：双人=对方玩家；单人=最近的未完赛 AI（没有目标就直射）
  let targetData: PlayerData | null = null
  if (gameMode.value === 'multi') {
    targetData = player === 1 ? player2Data : player1Data
  } else {
    let best = Infinity
    for (const ai of aiCars) {
      if (!isRacerActive(ai.data)) continue
      const dist = Math.hypot(
        ai.data.position.x - playerCar.position.x,
        ai.data.position.z - playerCar.position.z,
      )
      if (dist < best) {
        best = dist
        targetData = ai.data
      }
    }
  }

  launchMissileFrom(playerCar, targetData, (hit) => {
    if (player === 1 && hit) {
      score.value += RACING_SCORE.MISSILE_HIT_SCORE
      awardTechnique(180, 8)
    }
  })
}

/** 玩家和 AI 共用同一个可见、可躲避、可被护盾抵挡的追踪导弹。 */
function launchMissileFrom(
  sourceCar: THREE.Object3D,
  targetData: PlayerData | null,
  onResolved?: (hit: boolean) => void,
) {
  const missileGeometry = new THREE.ConeGeometry(0.3, 1.5)
  const missileMaterial = new THREE.MeshStandardMaterial({
    color: 0xff0000,
    emissive: 0xff4400,
    emissiveIntensity: 0.8,
  })
  const missile = new THREE.Mesh(missileGeometry, missileMaterial)
  missile.position.copy(sourceCar.position)
  missile.position.y += 1
  missile.rotation.x = Math.PI / 2
  scene.add(missile)
  racingAudio.missile()

  const direction = new THREE.Vector3(0, 0, 1).applyQuaternion(sourceCar.quaternion)
  const missileSpeed = 96 // 赛道单位/秒，比赛车快
  let traveled = 0
  effects.add((missileDelta) => {
    if (targetData && !isRacerActive(targetData)) targetData = null
    // 轻微追踪：每帧把方向朝目标修正 8%
    if (targetData) {
      const toTarget = new THREE.Vector3(
        targetData.position.x - missile.position.x,
        0,
        targetData.position.z - missile.position.z,
      ).normalize()
      direction.lerp(toTarget, 0.08).normalize()
      missile.rotation.y = Math.atan2(direction.x, direction.z)
    }
    const step = missileSpeed * missileDelta
    missile.position.add(direction.clone().multiplyScalar(step))
    traveled += step

    if (targetData) {
      const distance = Math.hypot(
        missile.position.x - targetData.position.x,
        missile.position.z - targetData.position.z,
      )
      if (distance < 3) {
        const hit = applyHit(targetData, RACING_SCORE.MISSILE_HIT_SPEED_MULTIPLIER)
        particles?.spawnSparks(targetData.position.x, 1, targetData.position.z, particleCount(14))
        if (hit) racingAudio.crash(0.8)
        if (targetData === player1Data && hit) {
          cameraShake = racingSettings.cameraShake ? RACING_CAMERA.SHAKE_MAX : 0
        }
        scene.remove(missile)
        missileGeometry.dispose()
        missileMaterial.dispose()
        onResolved?.(hit)
        return true
      }
    }
    if (traveled < 120) return false
    scene.remove(missile)
    missileGeometry.dispose()
    missileMaterial.dispose()
    onResolved?.(false)
    return true
  })
}

function activateMagnet(playerData: PlayerData, duration: number) {
  magnets.set(playerData, gameTime.value + duration)
}

function updatePowerups(delta: number) {
  for (const [data, shield] of shields) {
    if (gameTime.value >= data.shieldUntil) {
      deactivateShield(data)
      continue
    }
    shield.position.set(data.position.x, 1.5, data.position.z)
    shield.rotation.y += delta
  }
  for (const [data, until] of magnets) {
    if (gameTime.value >= until || !isRacerActive(data)) {
      magnets.delete(data)
      continue
    }
    for (const item of collectibles) {
      if (item.collected) continue
      const dx = data.position.x - item.mesh.position.x
      const dz = data.position.z - item.mesh.position.z
      const distance = Math.hypot(dx, dz)
      if (distance >= 20) continue
      if (distance < 3) {
        collectTrackItem(item, data, data === player1Data ? 1 : 2, racerRankFor(data))
      } else {
        item.mesh.position.x += (dx / distance) * 10 * delta
        item.mesh.position.z += (dz / distance) * 10 * delta
      }
    }
  }
}

function activateShield(playerData: PlayerData, duration: number) {
  deactivateShield(playerData)
  playerData.shieldHits = 1
  playerData.shieldUntil = gameTime.value + duration

  const shieldGeometry = new THREE.SphereGeometry(3, 16, 16)
  const shieldMaterial = new THREE.MeshStandardMaterial({
    color: 0x00ffff,
    transparent: true,
    opacity: 0.3,
    emissive: 0x00ffff,
    emissiveIntensity: 0.5,
    side: THREE.DoubleSide,
  })
  const shield = new THREE.Mesh(shieldGeometry, shieldMaterial)
  shield.position.set(playerData.position.x, 1.5, playerData.position.z)
  shields.set(playerData, shield)
  scene.add(shield)
}

function deactivateShield(data: PlayerData) {
  data.shieldHits = 0
  data.shieldUntil = 0
  const shield = shields.get(data)
  if (!shield) return
  shield.removeFromParent()
  shield.geometry.dispose()
  shield.material.dispose()
  shields.delete(data)
}

function getSelectedCarData(player: number): RacingCar | undefined {
  const carId = player === 1 ? selectedCar.value : selectedCar2.value
  return getCarById(carId)
}

function getCarMaxSpeed(player: number): number {
  return (getSelectedCarData(player)?.speed || 80) / 5
}

function updateMinimap() {
  if (!minimapCanvas.value) return
  const ctx = minimapCanvas.value.getContext('2d')
  if (!ctx) return

  ctx.clearRect(0, 0, 150, 150)
  ctx.strokeStyle = '#b6c4d9'
  ctx.lineWidth = 4
  ctx.beginPath()
  trackPoints.forEach((point, index) => {
    const x = (point.x / 200) * 150 + 75
    const y = (point.z / 200) * 150 + 75
    if (index === 0) {
      ctx.moveTo(x, y)
    } else {
      ctx.lineTo(x, y)
    }
  })
  ctx.closePath()
  ctx.stroke()

  const p1X = (player1Data.position.x / 200) * 150 + 75
  const p1Y = (player1Data.position.z / 200) * 150 + 75
  if (activeGhost && ghostMesh) {
    // 两车重叠时箭头尖端与红点都可见。对手完赛后红点留在终点。
    ctx.save()
    ctx.translate(p1X, p1Y)
    ctx.rotate(-player1Data.rotation)
    ctx.beginPath()
    ctx.moveTo(0, 10)
    ctx.lineTo(-6, -6)
    ctx.lineTo(0, -4)
    ctx.lineTo(6, -6)
    ctx.closePath()
    ctx.fillStyle = '#72ecff'
    ctx.strokeStyle = '#071829'
    ctx.lineWidth = 2
    ctx.stroke()
    ctx.fill()
    ctx.restore()

    const { x, z } = ghostMesh.position
    ctx.beginPath()
    ctx.arc((x / 200) * 150 + 75, (z / 200) * 150 + 75, 4.5, 0, Math.PI * 2)
    ctx.fillStyle = '#ff334d'
    ctx.strokeStyle = '#fff'
    ctx.lineWidth = 1.5
    ctx.fill()
    ctx.stroke()
    return
  }
  ctx.fillStyle = currentCar.value.color
  ctx.beginPath()
  ctx.arc(p1X, p1Y, 4, 0, Math.PI * 2)
  ctx.fill()

  if (gameMode.value === 'multi') {
    const p2X = (player2Data.position.x / 200) * 150 + 75
    const p2Y = (player2Data.position.z / 200) * 150 + 75
    ctx.fillStyle = currentCar2.value.color
    ctx.beginPath()
    ctx.arc(p2X, p2Y, 4, 0, Math.PI * 2)
    ctx.fill()
  } else {
    // AI 对手（灰点）
    ctx.fillStyle = '#aaaaaa'
    for (const ai of aiCars) {
      if (ai.data.eliminated) continue
      const ax = (ai.data.position.x / 200) * 150 + 75
      const ay = (ai.data.position.z / 200) * 150 + 75
      ctx.beginPath()
      ctx.arc(ax, ay, 3, 0, Math.PI * 2)
      ctx.fill()
    }
  }
}

// 创建漂移痕迹（几何体全局共享；材质每条独立——淡出需要各自 opacity，移除时必须 dispose）
let tireMarkGeometry: THREE.PlaneGeometry | null = null
function createTireMark(x: number, z: number, rotation: number) {
  const now = gameTime.value
  if (now - lastTireMarkTime < RACING_DRIFT.TIRE_MARK_INTERVAL) return
  lastTireMarkTime = now

  // 控制最大痕迹数量
  if (tireMarks.length >= RACING_DRIFT.MAX_TIRE_MARKS) {
    const oldest = tireMarks.shift()
    if (oldest) {
      scene.remove(oldest.mesh)
      ;(oldest.mesh.material as THREE.Material).dispose()
    }
  }

  if (!tireMarkGeometry) tireMarkGeometry = new THREE.PlaneGeometry(1.5, 0.4)
  const material = new THREE.MeshBasicMaterial({
    color: 0x1a1a1a,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
  })
  const mark = new THREE.Mesh(tireMarkGeometry, material)
  mark.rotation.x = -Math.PI / 2
  mark.rotation.z = rotation
  mark.position.set(x, 0.02, z)
  scene.add(mark)
  tireMarks.push({ mesh: mark, opacity: 0.55, createdAt: now })
}

// 移除单条轮胎痕并释放其材质
function removeTireMark(index: number) {
  const mark = tireMarks[index]
  scene.remove(mark.mesh)
  ;(mark.mesh.material as THREE.Material).dispose()
  tireMarks.splice(index, 1)
}

// 更新漂移痕迹（淡出效果）
function updateTireMarks() {
  const now = gameTime.value
  for (let i = tireMarks.length - 1; i >= 0; i--) {
    const mark = tireMarks[i]
    const age = now - mark.createdAt
    // 5秒后开始淡出
    if (age > 5) {
      mark.opacity -= 0.01
      if (mark.opacity <= 0) {
        removeTireMark(i)
      } else {
        ;(mark.mesh.material as THREE.MeshBasicMaterial).opacity = mark.opacity
      }
    }
  }
}

/** 蹭墙反馈：火花 + 闷响 + 相机震动（带冷却，防止每帧连发）。 */
function onWallScrape(
  playerData: PlayerData,
  playerNum: number,
  speedBefore: number,
  impact: number,
) {
  if (playerNum !== 1) return
  if (gameTime.value - lastCrashSoundAt < 0.4) return
  if (speedBefore < RACING_PHYSICS.CRASH_SPEED_THRESHOLD) return
  lastCrashSoundAt = gameTime.value
  racingAudio.crash(0.35 + 0.65 * impact)
  cameraShake = RACING_CAMERA.SHAKE_MAX * (0.15 + 0.85 * impact)
  const noseX = playerData.position.x + Math.sin(playerData.rotation) * 2
  const noseZ = playerData.position.z + Math.cos(playerData.rotation) * 2
  particles?.spawnSparks(noseX, 0.8, noseZ, particleCount(8))
}

function updatePlayer(
  playerData: PlayerData,
  carMesh: THREE.Group,
  controls: DriveInput,
  playerNum: number,
  delta: number,
) {
  if (playerData.eliminated || playerData.finished) return
  const carData = getSelectedCarData(playerNum) || RACING_CARS[0]
  const state = drives[playerNum - 1]
  const {
    drifting: isDrifting,
    boosting: isBoosting,
    released,
  } = drive(
    playerData,
    state,
    carData,
    controls,
    delta,
    gameTime.value,
    raceConfig.mode !== 'item-battle',
  )
  if (released !== 'none' && playerNum === 1) {
    const nextCombo = addCombo({ value: combo.value, idle: comboIdle.value })
    combo.value = nextCombo.value
    comboIdle.value = nextCombo.idle
    score.value += driftScore(released)
  }
  if (playerNum === 1) boosting.value = isBoosting
  const flame = playerNum === 1 ? nitroFlame1 : nitroFlame2
  if (flame) {
    flame.visible = isBoosting
    ;(flame.material as THREE.MeshBasicMaterial).color.setHex(MINI_BOOST[state.mini].color)
    flame.scale.z = 1
    flame.scale.y = 1 + MINI_BOOST[state.mini].duration
  }
  const oldX = playerData.position.x
  const oldZ = playerData.position.z
  const beforeImpact = Math.abs(playerData.speed)
  const impact = moveOnTrack(
    playerData,
    trackPoints,
    activeTrackWidth.value,
    delta,
    playerData.rotation - state.slip,
  )
  if (impact > 0) {
    if (playerNum === 1) cleanSegment = false
    onWallScrape(playerData, playerNum, beforeImpact, impact)
  }

  // 漂移表现：轮胎痕迹 + 烟雾 + 车身视觉侧滑
  if (isDrifting) {
    createTireMark(playerData.position.x, playerData.position.z, playerData.rotation)
    if (particles && Math.random() < 0.6 * (racingSettings.particles / 100)) {
      const rearX = playerData.position.x - Math.sin(playerData.rotation) * 1.6
      const rearZ = playerData.position.z - Math.cos(playerData.rotation) * 1.6
      particles.spawnSmoke(rearX, 0.4, rearZ)
    }
  }
  carMesh.position.set(playerData.position.x, 0, playerData.position.z)
  carMesh.rotation.y = playerData.rotation
  const wheelSpin = (playerData.speed * delta) / 0.38
  for (const wheel of playerNum === 1 ? wheels1 : wheels2) wheel.rotation.x += wheelSpin

  if (playerNum === 1) {
    speed.value = Math.abs(playerData.speed)
    maxSpeed.value = Math.max(maxSpeed.value, speed.value)
    currentLap.value = Math.min(playerData.currentLap, totalLaps.value)
  }

  const checkpointIndex = playerData.checkpointIndex
  const passed = crossedGate(
    trackPoints,
    checkpointIndex,
    checkpoints.length,
    activeTrackWidth.value,
    oldX,
    oldZ,
    playerData.position,
  )
  const timed = playerNum === 1 && raceConfig.mode === 'time-trial'
  if (passed) {
    playerData.checkpointsPassed[checkpointIndex] = true
    playerData.checkpointIndex++
    if (playerNum === 1) {
      if (cleanSegment && checkpointIndex > 0) awardTechnique(120, 5)
      cleanSegment = true
    }
    if (timed) trialSplits.push(gameTime.value + playerData.penaltyTime)
    if (timed && activeGhost) {
      const split = (playerData.currentLap - 1) * checkpoints.length + checkpointIndex
      checkpointDelta.value = gameTime.value + playerData.penaltyTime - activeGhost.splits[split]
      splitUntil = gameTime.value + 2.2
    }
  }

  const trackId = activeTrackId.value
  const lapComplete = playerData.checkpointIndex >= checkpoints.length
  let completedGhost: GhostLap | null = null
  if (timed && trackId !== 'random') {
    const frame = {
      time: lapTime.value,
      ...playerData.position,
      rotation: playerData.rotation,
      speed: playerData.speed,
      boosting: isBoosting,
      drifting: isDrifting,
      braking: controls.brake > 0 && !isDrifting,
    }
    if (lapComplete) completedGhost = ghostRecorder.finish(trackId, selectedCar.value, frame)
    else ghostRecorder.sample(frame, passed)
  }

  if (playerData.checkpointIndex >= checkpoints.length) {
    playerData.checkpointsPassed = new Array(checkpoints.length).fill(false)
    playerData.checkpointIndex = 0
    playerData.currentLap++

    // 圈速统计
    const lapDuration = gameTime.value - playerData.lapStartTime
    playerData.lastLapTime = lapDuration
    if (
      (!timed || completedGhost) &&
      (!playerData.bestLapTime || lapDuration < playerData.bestLapTime)
    ) {
      playerData.bestLapTime = lapDuration
    }
    playerData.lapStartTime = gameTime.value

    if (timed) {
      lapTime.value = 0
      if (completedGhost) {
        raceLaps.push(completedGhost)
        if (raceLaps.length === totalLaps.value)
          bestReplayImproved.value = bests.recordRace(raceLaps)
      }
      playerData.nitro = 40
    }

    if (
      playerNum === 1 &&
      raceConfig.mode === 'knockout' &&
      playerData.currentLap <= totalLaps.value
    ) {
      eliminateLastRacer()
    }

    if (playerData.currentLap > totalLaps.value) {
      playerData.finished = true
      playerData.finishTime = gameTime.value + playerData.penaltyTime
      if (gameMode.value === 'multi') {
        if (multiFinishDeadline.value === 0) {
          winner.value = playerNum
          multiFinishDeadline.value = gameTime.value + 10
        }
      } else {
        finishSingleRace()
      }
    }
  }

  collectibles.forEach((item) => {
    if (!item.collected) {
      const distance = Math.hypot(
        playerData.position.x - item.mesh.position.x,
        playerData.position.z - item.mesh.position.z,
      )
      if (distance < 3) {
        const playerRank = racerRankFor(playerData)
        collectTrackItem(item, playerData, playerNum, playerRank)
      }
    }
  })
}

function eliminateLastRacer() {
  const racers = [
    { id: 'player', data: player1Data, mesh: car1 },
    ...aiCars.map((ai, index) => ({ id: `ai-${index + 1}`, data: ai.data, mesh: ai.mesh })),
  ].filter((racer) => !racer.data.eliminated && !racer.data.finished)
  if (racers.length <= 1) return
  racers.sort((a, b) => raceProgress(trackPoints, a.data) - raceProgress(trackPoints, b.data))
  const eliminated = racers[0]
  eliminated.data.eliminated = true
  eliminated.data.speed = 0
  eliminated.mesh.visible = false
  if (eliminated.data === player1Data) {
    rank.value = racers.length
    finishSingleRace()
  }
}

/** 单人冲线：算名次、奏乐、进结算。 */
function finishSingleRace() {
  if (!player1Data.eliminated) {
    rank.value =
      1 +
      aiCars.filter(
        (a) => !a.data.eliminated && a.data.finished && a.data.finishTime < player1Data.finishTime,
      ).length
  }
  if (raceConfig.mode === 'time-trial') {
    review.value = reviewTrial(trialSplits, checkpoints.length, activeGhost?.splits)
  }
  finalizeProgress()
  racingAudio.stopEngine()
  racingAudio.finish(rank.value === 1)
  gameState.value = 'result'
}

function finalizeProgress() {
  recordImproved.value = false
  earnedMedal.value = 'none'
  const unlocksBefore = new Set(racingSave.value.unlockedLiveries)
  if (
    activeTrackId.value !== 'random' &&
    raceConfig.mode === 'time-trial' &&
    player1Data.bestLapTime > 0
  ) {
    const track = TRACKS[activeTrackId.value]
    earnedMedal.value = getMedal(track, player1Data.bestLapTime)
    const result = updateRecord(racingSave.value, {
      trackId: activeTrackId.value,
      carId: selectedCar.value,
      bestLap: player1Data.bestLapTime,
      bestTotal: raceLaps.length === TIME_TRIAL_LAPS ? gameTime.value : 0,
      medal: earnedMedal.value,
    })
    racingSave.value = result.save
    recordImproved.value = result.improved
  }

  if (raceConfig.mode === 'championship') {
    const ordered = [
      { id: 'player', time: player1Data.finishTime, rank: rank.value },
      ...aiCars.map((ai, index) => ({
        id: `ai-${index + 1}`,
        time: ai.data.finishTime || gameTime.value + 15 + index,
        rank: 0,
      })),
    ].sort((a, b) => a.time - b.time)
    ordered.forEach((entry, index) => {
      const standing = championshipStandings.value.find((item) => item.racerId === entry.id)
      if (!standing) return
      standing.points += championshipPoints(index + 1)
      standing.totalTime += entry.time
      if (index === 0) standing.wins++
    })
    championshipStandings.value = sortChampionship(championshipStandings.value)
    if (
      championshipRound.value === CHAMPIONSHIP_TRACKS.length - 1 &&
      championshipStandings.value[0]?.racerId === 'player'
    ) {
      racingSave.value.championshipWins++
      racingSave.value = applyUnlocks(racingSave.value)
    }
  }
  saveRacingSave(racingSave.value)
  recordGameResult('racing', {
    score: score.value,
    won: rank.value === 1,
    rank: rank.value,
    duration: gameTime.value + player1Data.penaltyTime,
    metadata: {
      mode: raceConfig.mode,
      track: activeTrackId.value,
      difficulty: raceConfig.difficulty,
      medal: earnedMedal.value,
    },
  })
  newUnlocks.value = racingSave.value.unlockedLiveries
    .filter((livery) => !unlocksBefore.has(livery))
    .map((livery) => LIVERY_LABELS[livery] || livery)
}

function advanceChampionship() {
  championshipRound.value++
  startGame()
}

function restartChampionship() {
  championshipRound.value = 0
  championshipStandings.value = [
    { racerId: 'player', points: 0, wins: 0, totalTime: 0 },
    { racerId: 'ai-1', points: 0, wins: 0, totalTime: 0 },
    { racerId: 'ai-2', points: 0, wins: 0, totalTime: 0 },
    { racerId: 'ai-3', points: 0, wins: 0, totalTime: 0 },
  ]
  startGame()
}

function openComparison(index: number) {
  if (activeGhost) void openReplay(activeGhost, activeGhost.splits[index - 1] ?? 0)
}

async function openReplay(run = personal.value, at = 0) {
  if (raceConfig.mode !== 'time-trial' || !run || assetLoading.value) return
  replayFromResult.value = gameState.value === 'result'
  replay.value = run
  if (!(await prepareAssets())) return
  effects.clear()
  cancelAnimationFrame(animationId)
  cameraShake = 0
  boosting.value = false
  initScene()
  gameState.value = 'replay'
  replayRate.value = 1
  replayPlaying.value = true
  seekReplay(at)
  animationId = requestAnimationFrame(replayLoop)
}

function seekReplay(time: number) {
  const run = replay.value
  if (!run) return
  replayTime.value = THREE.MathUtils.clamp(time, 0, run.duration)
  replayLastTime = performance.now()
  camInitialized = false
}

function toggleReplay() {
  if (!replay.value) return
  if (replayTime.value >= replay.value.duration) seekReplay(0)
  replayPlaying.value = !replayPlaying.value
  replayLastTime = performance.now()
}

function exitReplay() {
  replayPlaying.value = false
  replay.value = null
  if (replayFromResult.value) {
    cancelAnimationFrame(animationId)
    gameState.value = 'result'
  } else {
    openRaceSetup()
  }
}

function replayLoop(now: number) {
  const run = replay.value
  if (!run || gameState.value !== 'replay') return
  const delta = THREE.MathUtils.clamp((now - replayLastTime) / 1000, 0, 0.1)
  replayLastTime = now
  const previous = replayTime.value
  if (replayPlaying.value) {
    replayTime.value = Math.min(run.duration, previous + delta * replayRate.value)
    if (replayTime.value >= run.duration) replayPlaying.value = false
  }
  const frame = interpolateGhost(run.frames, replayTime.value)!
  car1.position.set(frame.x, 0, frame.z)
  car1.rotation.y = frame.rotation
  if (nitroFlame1) nitroFlame1.visible = Boolean(frame.boosting)
  for (const wheel of wheels1)
    wheel.rotation.x += (frame.speed * (replayTime.value - previous)) / 0.38
  const sector = run.splits.findIndex((t) => t > frame.time) % gates.length
  gates.forEach((gate, i) => {
    gate.barMaterial.emissiveIntensity = i === sector ? 1 : 0.2
    gate.pillarMaterial.emissiveIntensity = i === sector ? 1 : 0.2
  })
  updateCameraSingle(delta * replayRate.value, {
    position: frame,
    rotation: frame.rotation,
    speed: frame.speed,
  })
  renderer.render(scene, camera)
  animationId = requestAnimationFrame(replayLoop)
}

function challengeGhost() {
  if (raceConfig.mode !== 'time-trial' || !personal.value || assetLoading.value) return
  if (replay.value) {
    cancelAnimationFrame(animationId)
    replayPlaying.value = false
    replay.value = null
  }
  void startConfiguredRace()
}

function finishMultiRace() {
  if (gameState.value !== 'playing') return
  multiFinishDeadline.value = 0
  winner.value =
    player1Data.finished &&
    (!player2Data.finished || player1Data.finishTime <= player2Data.finishTime)
      ? 1
      : 2
  racingAudio.finish(true)
  gameState.value = 'result'
  recordGameResult('racing', {
    score: score.value,
    won:
      player1Data.finished &&
      (!player2Data.finished || player1Data.finishTime <= player2Data.finishTime),
    duration: gameTime.value,
    metadata: { mode: raceConfig.mode, track: activeTrackId.value, localPlayers: 2 },
  })
}

/** 平滑跟随相机：滞后跟随 + FOV 随速度拉伸 + 碰撞震动。 */
function updateCameraSingle(
  delta: number,
  p: Pick<PlayerData, 'position' | 'rotation' | 'speed'> = player1Data,
) {
  const desired = new THREE.Vector3(
    p.position.x - Math.sin(p.rotation) * RACING_CAMERA.OFFSET_BACK,
    RACING_CAMERA.OFFSET_Y,
    p.position.z - Math.cos(p.rotation) * RACING_CAMERA.OFFSET_BACK,
  )
  if (!camInitialized) {
    camPos.copy(desired)
    camInitialized = true
  }
  const k = 1 - Math.exp(-RACING_CAMERA.LERP_RATE * delta)
  camPos.lerp(desired, k)
  camera.position.copy(camPos)

  if (racingSettings.cameraShake && cameraShake > 0.003) {
    camera.position.x += (Math.random() - 0.5) * cameraShake
    camera.position.y += (Math.random() - 0.5) * cameraShake * 0.6
    cameraShake *= Math.exp(-RACING_CAMERA.SHAKE_DECAY * delta)
  }

  camera.lookAt(
    p.position.x + Math.sin(p.rotation) * RACING_CAMERA.LOOK_AHEAD,
    1.5,
    p.position.z + Math.cos(p.rotation) * RACING_CAMERA.LOOK_AHEAD,
  )

  // FOV 随速度拉伸，增强速度感
  const topSpeed = replay.value ? getCarById(replay.value.carId)!.speed / 5 : getCarMaxSpeed(1)
  const ratio = Math.abs(p.speed) / topSpeed
  const targetFov = racingSettings.speedFov
    ? RACING_CAMERA.FOV_BASE + RACING_CAMERA.FOV_BOOST * Math.min(ratio, 1.3)
    : RACING_CAMERA.FOV_BASE
  camera.fov += (targetFov - camera.fov) * Math.min(k * 1.5, 1)
  camera.updateProjectionMatrix()
}

/** 场景表现层动画：金币旋转浮动、下一个检查点门楼高亮、氮气火焰脉动。 */
function animateScene(t: number) {
  collectibles.forEach((item, i) => {
    if (item.collected && gameTime.value >= item.respawnAt) {
      item.collected = false
      item.mesh.visible = true
    }
    if (item.collected) return
    item.mesh.rotation.y = t * 2 + i
    item.mesh.position.y = item.baseY + Math.sin(t * 2 + i) * 0.25
  })

  const nextIndex = player1Data.checkpointsPassed.findIndex((p) => !p)
  gates.forEach((gate, i) => {
    const isNext = i === (nextIndex === -1 ? 0 : nextIndex)
    const intensity = isNext ? 0.75 + Math.sin(t * 5) * 0.25 : 0.2
    gate.barMaterial.emissiveIntensity = intensity
    gate.pillarMaterial.emissiveIntensity = intensity
  })

  if (boosting.value && nitroFlame1 && nitroFlame1.visible) {
    nitroFlame1.scale.y = 0.9 + Math.random() * 0.5 + MINI_BOOST[drives[0].mini].duration
  }
}

/** 玩家 vs AI 碰撞：位置分离始终生效，减速/音效带 0.5s 冷却。 */
let carCollisionCooldown = 0
function handleAICollisions(delta: number) {
  carCollisionCooldown = Math.max(0, carCollisionCooldown - delta)
  for (const ai of aiCars) {
    if (!isRacerActive(ai.data)) continue
    const distance = Math.hypot(
      player1Data.position.x - ai.data.position.x,
      player1Data.position.z - ai.data.position.z,
    )
    if (!checkCarCollision(player1Data.position, ai.data.position)) {
      const nextAllowed = nearMissCooldown.get(ai.data) ?? 0
      if (
        distance < 5.2 &&
        distance > 3.2 &&
        player1Data.speed > 13 &&
        gameTime.value >= nextAllowed
      ) {
        nearMissCooldown.set(ai.data, gameTime.value + 2.5)
        awardTechnique(140, 7)
      }
      continue
    }
    const angle = Math.atan2(
      ai.data.position.x - player1Data.position.x,
      ai.data.position.z - player1Data.position.z,
    )
    player1Data.position.x -= Math.sin(angle) * 0.4
    player1Data.position.z -= Math.cos(angle) * 0.4
    ai.data.position.x += Math.sin(angle) * 0.4
    ai.data.position.z += Math.cos(angle) * 0.4

    if (carCollisionCooldown <= 0) {
      carCollisionCooldown = 0.5
      applyHit(player1Data, RACING_SCORE.CAR_COLLISION_SPEED_MULTIPLIER)
      applyHit(ai.data, RACING_SCORE.CAR_COLLISION_SPEED_MULTIPLIER)
      racingAudio.crash(1)
      cameraShake = RACING_CAMERA.SHAKE_MAX
      const midX = (player1Data.position.x + ai.data.position.x) / 2
      const midZ = (player1Data.position.z + ai.data.position.z) / 2
      particles?.spawnSparks(midX, 0.8, midZ, particleCount(12))
    }
  }
}

function startGame() {
  // 防重入：先停掉可能仍在运行的渲染循环（否则两个 rAF 循环同时渲染，GPU 翻倍）
  if (animationId) {
    cancelAnimationFrame(animationId)
    animationId = 0
  }

  activeGhost = null
  ghostLap.value = 0
  ghostFinished.value = false
  raceLaps = []
  trialSplits.length = 0
  review.value = null
  gameTime.value = 0
  speed.value = 0
  multiFinishDeadline.value = 0
  totalLaps.value = raceConfig.laps
  currentLap.value = 1
  skillsUsed.value = 0
  maxSpeed.value = 0
  score.value = 0
  combo.value = 0
  comboIdle.value = 0
  lapTime.value = 0
  rank.value = 1
  previousRank.value = 1
  boosting.value = false
  magnets.clear()
  shields.clear()
  clearInputs()
  carCollisionCooldown = 0
  cameraShake = 0
  lastCrashSoundAt = -10
  cleanSegment = true
  checkpointDelta.value = null
  incomingWarningUntil.value = 0
  recordImproved.value = false
  bestReplayImproved.value = false
  earnedMedal.value = 'none'
  newUnlocks.value = []
  startFeedback.value = ''
  drives[0] = createDriveState()
  drives[1] = createDriveState()
  splitUntil = 0
  for (const obstacle of deployedObstacles) {
    obstacle.mesh.removeFromParent()
    obstacle.mesh.geometry.dispose()
    ;(obstacle.mesh.material as THREE.Material).dispose()
  }
  deployedObstacles.length = 0

  // 清理上一局的漂移痕迹：逐条移除并 dispose 材质（共享几何体保留复用，
  // 不能让它被 initScene 的 disposeObject 释放掉）
  if (scene) {
    for (let i = tireMarks.length - 1; i >= 0; i--) {
      removeTireMark(i)
    }
  }
  tireMarks.length = 0
  lastTireMarkTime = 0
  effects.clear()

  initScene()
  placeRacersOnGrid()
  ghostRecorder.begin({
    time: 0,
    ...player1Data.position,
    rotation: player1Data.rotation,
    speed: 0,
  })
  prepareGhost()
  totalRacers.value = gameMode.value === 'multi' ? 2 : 1 + aiCars.length

  // 进入倒计时：先渲染发车格，3-2-1-GO 后才放开操控
  countdownValue.value = 3
  gameState.value = 'countdown'
  racingAudio.init()
  racingAudio.setVolumes(
    racingSettings.masterVolume,
    racingSettings.engineVolume,
    racingSettings.effectsVolume,
  )
  racingAudio.countBeep(false)
  // 首次编译着色器可能很耗时，首帧完成后再计满三秒。
  raceGoAt = 0
  lastTime = performance.now()
  gameLoop()
  raceGoAt = performance.now() + 3000
}

function updateCountdown(now: number) {
  const count = Math.max(0, Math.ceil((raceGoAt - now) / 1000))
  if (count === countdownValue.value) return
  countdownValue.value = count
  racingAudio.countBeep(count === 0)
  if (count > 0) return
  gameState.value = 'playing'
  if (gameMode.value === 'single') racingAudio.startEngine()
  const labels = ['', '']
  const cars =
    gameMode.value === 'multi' ? [currentCar.value, currentCar2.value] : [currentCar.value]
  cars.forEach((car, index) => {
    effects.after(car.perfectStartWindow, () => {
      const result = resolveStart(
        index ? player2Data : player1Data,
        car,
        drives[index],
        raceGoAt,
        gameTime.value,
      )
      if (result === 'normal') return
      labels[index] =
        (cars.length === 2 ? 'P' + (index + 1) + ' ' : '') +
        (result === 'perfect' ? '完美起步' : '起步过早')
      startFeedback.value = labels.filter(Boolean).join(' · ')
    })
  })
  effects.after(0.9, () => {
    countdownValue.value = -1
    if (!startFeedback.value.startsWith('已重置')) startFeedback.value = ''
  })
}

let lastTime = 0
function readControls(player: 1 | 2): DriveInput {
  const pad = gamepadControls[player - 1]
  const touch = gameMode.value === 'single' && player === 1 ? mobileControls : null
  const left = keyboardControls[`p${player}Left`] || touch?.left
  const right = keyboardControls[`p${player}Right`] || touch?.right
  const brake = keyboardControls[`p${player}Brake`] || touch?.brake ? 1 : pad.brake
  const gas = keyboardControls[`p${player}Gas`] || touch?.gas
  return {
    steer: left || right ? Number(Boolean(left)) - Number(Boolean(right)) : pad.steer,
    throttle: gas || (racingSettings.autoAccelerate && !brake) ? 1 : pad.throttle,
    brake,
    action: Boolean(keyboardControls[`p${player}Action`] || touch?.action || pad.action),
  }
}

function gameLoop() {
  if (!['playing', 'countdown', 'paused'].includes(gameState.value)) return
  animationId = requestAnimationFrame(gameLoop)
  // 暂停时只轮询手柄的继续操作，场景、道具和比赛时间都冻结。
  pollGamepads()
  if (gameState.value === 'paused') return
  const now = performance.now()
  const delta = Math.min((now - lastTime) / 1000, 0.05)
  lastTime = now
  const running = gameState.value === 'playing'
  if (!running && raceGoAt) updateCountdown(now)

  if (running) {
    gameTime.value += delta
    effects.tick(delta)
    if (raceConfig.mode === 'item-battle') updatePowerups(delta)
    lapTime.value = gameTime.value - player1Data.lapStartTime

    const comboState = tickCombo({ value: combo.value, idle: comboIdle.value }, delta)
    combo.value = comboState.value
    comboIdle.value = comboState.idle

    // 更新漂移痕迹
    updateTireMarks()
  }

  if (gameMode.value === 'single') {
    if (running) {
      updatePlayer(player1Data, car1, readControls(1), 1, delta)
      if (gameState.value !== 'playing') return
      if (gameTime.value > splitUntil) checkpointDelta.value = null

      // AI 对手
      const playerProgress = raceProgress(trackPoints, player1Data)
      for (const ai of aiCars) {
        updateAI(ai, {
          points: trackPoints,
          checkpoints,
          delta,
          totalLaps: totalLaps.value,
          gameTime: gameTime.value,
          trackWidth: activeTrackWidth.value,
          allowTankNitro: raceConfig.mode !== 'item-battle',
          playerProgress,
          difficulty: raceConfig.difficulty,
        })
      }
      if (raceConfig.mode === 'item-battle') updateAIItems(delta)
      handleAICollisions(delta)
      updateObstacles()

      // 实时名次
      rank.value =
        1 +
        aiCars.filter(
          (a) => !a.data.eliminated && raceProgress(trackPoints, a.data) > playerProgress,
        ).length
      if (rank.value < previousRank.value) awardTechnique(200, 10)
      previousRank.value = rank.value

      // 引擎音调跟随速度
      racingAudio.setEngine(Math.abs(player1Data.speed) / getCarMaxSpeed(1), boosting.value)

      if (raceConfig.mode === 'time-trial' && activeTrackId.value !== 'random') {
        updateGhostPlayback()
      }
    }
    updateCameraSingle(delta)
  } else {
    if (running) {
      updatePlayer(player1Data, car1, readControls(1), 1, delta)
      updatePlayer(player2Data, car2, readControls(2), 2, delta)
      if (
        multiFinishDeadline.value > 0 &&
        ((player1Data.finished && player2Data.finished) ||
          gameTime.value >= multiFinishDeadline.value)
      ) {
        finishMultiRace()
      }
      if (raceConfig.mode === 'item-battle') updateObstacles()

      carCollisionCooldown = Math.max(0, carCollisionCooldown - delta)
      if (
        isRacerActive(player1Data) &&
        isRacerActive(player2Data) &&
        checkCarCollision(player1Data.position, player2Data.position)
      ) {
        if (carCollisionCooldown <= 0) {
          carCollisionCooldown = 0.5
          applyHit(player1Data, RACING_SCORE.CAR_COLLISION_SPEED_MULTIPLIER)
          applyHit(player2Data, RACING_SCORE.CAR_COLLISION_SPEED_MULTIPLIER)
        }
        const angle = Math.atan2(
          player2Data.position.x - player1Data.position.x,
          player2Data.position.z - player1Data.position.z,
        )
        player1Data.position.x -= Math.sin(angle) * 0.5
        player1Data.position.z -= Math.cos(angle) * 0.5
        player2Data.position.x += Math.sin(angle) * 0.5
        player2Data.position.z += Math.cos(angle) * 0.5
      }
    }
  }
  renderRace()

  // 表现层动画倒计时期间也运行（金币旋转、门楼呼吸灯）
  animateScene(now / 1000)
  particles?.update(delta)
  updateMinimap()
}

const { onKeyDown: handleKeyDown, onKeyUp: handleKeyUp } = createRacingKeyboardHandlers({
  settings: racingSettings,
  controls: keyboardControls,
  getGameState: () => gameState.value,
  isPanelOpen: () => menuCovered.value,
  getGameMode: () => gameMode.value,
  onMenuPreviousCar: () => changeCar(1, -1),
  onMenuNextCar: () => changeCar(1, 1),
  onGasStart: captureThrottle,
  onAction: onActionPress,
  onReset(player) {
    resetRacer(player === 1 ? player1Data : player2Data, player === 1 ? car1 : car2)
  },
  onPause: pauseGame,
})

function renderRace() {
  if (gameMode.value === 'single') {
    renderer.render(scene, camera)
    return
  }

  const halfWidth = renderWidth / 2
  renderer.setScissorTest(true)
  renderer.setViewport(0, 0, halfWidth, renderHeight)
  renderer.setScissor(0, 0, halfWidth, renderHeight)
  renderSplitScreenView(camera, player1Data)
  renderer.render(scene, camera)
  renderer.setViewport(halfWidth, 0, halfWidth, renderHeight)
  renderer.setScissor(halfWidth, 0, halfWidth, renderHeight)
  renderSplitScreenView(camera2, player2Data)
  renderer.render(scene, camera2)
  renderer.setScissorTest(false)
}

// 仅使用画布的布局尺寸。竖屏浏览器内旋转 90° 时，窗口宽高与渲染宽高正好相反。
function resizeCanvas() {
  const canvas = gameCanvas.value
  if (!canvas || !renderer) return
  const { clientWidth: width, clientHeight: height } = canvas
  if (!width || !height) return
  if (width > height !== renderWidth > renderHeight) clearInputs()
  renderWidth = width
  renderHeight = height
  const split = gameMode.value === 'multi'
  camera.aspect = (split ? width / 2 : width) / height
  camera.updateProjectionMatrix()
  if (split && camera2) {
    camera2.aspect = camera.aspect
    camera2.updateProjectionMatrix()
  }
  renderer.setSize(width, height, false)
}

onMounted(() => {
  racingDisposed = false
  window.addEventListener('keydown', handleKeyDown)
  window.addEventListener('keyup', handleKeyUp)
  document.addEventListener('visibilitychange', onVisibilityChange)
  window.addEventListener('blur', clearInputs)
  canvasObserver = new ResizeObserver(() => {
    if (!renderer || gameState.value === 'menu') return
    resizeCanvas()
    if (gameState.value === 'paused' || gameState.value === 'result') renderRace()
  })
  if (gameCanvas.value) canvasObserver.observe(gameCanvas.value)
  // 初始就是菜单界面，直接搭建展厅并开始渲染
  ensureShowroom()
})

onUnmounted(() => {
  racingDisposed = true
  window.removeEventListener('keydown', handleKeyDown)
  window.removeEventListener('keyup', handleKeyUp)
  document.removeEventListener('visibilitychange', onVisibilityChange)
  window.removeEventListener('blur', clearInputs)
  canvasObserver.disconnect()
  disposeShowroom()
  if (animationId) {
    cancelAnimationFrame(animationId)
  }
  // 清理所有被跟踪的定时器 / 动画帧（磁铁、护盾、氮气、连击、导弹、倒计时等）
  effects.clear()
  racingAudio.dispose()
  particles?.dispose()
  if (scene) {
    environmentTexture?.dispose()
    environmentTexture = null
    disposeObject(scene)
  }
  if (tireMarkGeometry) {
    tireMarkGeometry.dispose()
    tireMarkGeometry = null
  }
  if (renderer) {
    renderer.dispose()
  }
})
</script>

<style scoped>
canvas {
  display: block;
  width: 100%;
  height: 100%;
}
.pause-menu {
  --panel-width: 406px;
}
.game-result {
  --panel-width: 680px;
}
.race-info {
  color: var(--race-muted);
  font-weight: 600;
  font-size: var(--font-size-control);
  text-align: center;
}
.pause-buttons {
  display: grid;
  gap: 9px;
  margin-top: 20px;
}
.pause-buttons button {
  min-height: 46px;
}
.finish {
  display: flex;
  align-items: center;
  justify-content: space-evenly;
  text-align: center;
  margin: 18px 0;
  gap: 12px;
}
.finish span,
.result-stats {
  font-size: var(--font-size-small);
  color: var(--race-muted);
}
.finish strong {
  display: block;
  font-style: italic;
  font-size: clamp(var(--font-size-heading), 5cqw, var(--font-size-6xl));
  font-weight: 900;
}
.finish strong:not(.slower),
.faster,
.record-banner {
  color: var(--race-lime);
}
.slower,
.warning,
.loss b {
  color: #ff997c;
}
.warning,
.record-banner {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 8px 0;
  background: var(--race-surface);
  border-radius: 7px;
  margin-bottom: 12px;
  font-weight: 700;
}
.review-row,
.championship-board > div {
  display: grid;
  grid-template-columns: 1fr 1fr 1fr;
  padding: 7px 12px;
  text-align: right;
  border-bottom: 1px solid var(--race-line);
}
.review-row > :first-child,
.championship-board > div {
  text-align: left;
}
.championship-board > div {
  grid-template-columns: 36px 1fr auto;
}
.review-head {
  font-size: var(--font-size-small);
  color: var(--race-muted);
}
.loss {
  display: flex;
  width: 100%;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  background: #83ddff0e;
  color: var(--race-blue);
  padding: 12px;
  border-radius: 8px;
  font-weight: 700;
  margin-top: 12px;
}
.loss span:last-child {
  display: flex;
  align-items: center;
  gap: 5px;
}
.loss:hover {
  background: #83ddff20;
}
.unlock {
  margin: 12px 0 0;
}
.result-stats {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 10px;
  padding: 14px 0 0;
  text-align: center;
}
.result-stats:has(> div:nth-child(5)) {
  grid-template-columns: repeat(3, 1fr);
}
.result-stats b {
  display: block;
  color: white;
  font-size: var(--font-size-control);
}
.result-buttons {
  display: flex;
  gap: 8px;
  align-items: center;
  width: 100%;
}
.result-buttons .race-primary {
  margin-left: auto;
}
@container race (max-width: 620px) {
  .result-buttons {
    display: grid;
    grid-template-columns: auto 1fr 1.4fr;
  }
  .result-buttons .race-primary {
    grid-column: 1/-1;
    width: 100%;
  }
  .result-buttons .race-btn:nth-last-child(2):nth-child(2) {
    grid-column: 2/-1;
  }
  .result-buttons .race-btn,
  .loss,
  .review-row {
    font-size: var(--font-size-small);
    padding-inline: 5px;
  }
  .result-stats {
    grid-template-columns: repeat(2, 1fr);
  }
  .result-stats b {
    font-size: var(--font-size-small);
  }
}
@container race (max-height: 500px) {
  .pause-menu {
    --panel-width: 500px;
  }
  .pause-buttons {
    grid-template-columns: 1fr 1fr;
    gap: 6px;
    margin-top: 10px;
  }
  .pause-buttons button {
    min-height: 40px;
  }
  .pause-buttons .race-primary {
    grid-column: 1/-1;
  }
  .finish {
    margin-block: 8px;
  }
}

.game-hud {
  --pad: clamp(12px, 2cqw, 28px);
  position: absolute;
  inset: var(--race-safe);
  pointer-events: none;
  z-index: 5;
  color: var(--race-text);
  font-size: var(--font-size-body);
  font-weight: 700;
}
.large-text .game-hud {
  font-size: var(--font-size-title);
}
.pause-btn,
.hud-top,
.race-tech-bar,
.player-hud,
.minimap,
.last-lap {
  background: var(--race-glass);
  border: 1px solid #ffffff33;
  border-radius: 10px;
  box-shadow: 0 4px 14px #0002;
}
.pause-btn {
  position: absolute;
  left: var(--pad);
  top: var(--pad);
  pointer-events: auto;
  min-height: 50px;
  width: 46px;
}
.pause-btn:hover {
  background: #18232e;
  color: var(--race-lime);
}
.hud-top,
.last-lap {
  position: absolute;
  left: calc(var(--pad) + 56px);
  top: var(--pad);
}
.hud-top {
  display: flex;
  align-items: center;
  min-height: 50px;
}
.hud-top > div {
  padding-inline: 15px;
  white-space: nowrap;
}
.hud-top > div + div {
  border-left: 1px solid var(--race-line);
}
.rank-display b,
.lap-info b,
.speed-display b {
  font-size: 1.7em;
  font-weight: 950;
  font-style: italic;
  margin-right: 2px;
}
.rank-display b,
.score-display i,
.player-hud:first-child > div:first-child b {
  color: var(--race-lime);
}
.ghost-label,
.time-info {
  display: grid;
}
.ghost-label {
  color: var(--race-blue);
  text-align: center;
}
.ghost-progress {
  color: white;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  font-size: 0.85em;
}
.ghost-progress::before {
  content: '';
  width: 8px;
  height: 8px;
  border-radius: 100%;
  background: #ff334d;
  border: 1px solid white;
}
.time-info strong {
  line-height: 1.15;
  font-size: 1.3em;
}
.time-info small,
.last-lap {
  color: var(--race-muted);
  font-size: 0.85em;
}
.score-display {
  color: #ffda78;
}
.last-lap {
  top: calc(var(--pad) + 56px);
  padding: 6px 9px;
}
.minimap {
  width: clamp(105px, 13cqw, 170px);
  aspect-ratio: 1;
  position: absolute;
  right: var(--pad);
  top: var(--pad);
  padding: 7px;
  background: #0a1224c9;
  border-radius: 18px;
}
.race-tech-bar {
  position: absolute;
  bottom: var(--pad);
  right: var(--pad);
  padding: 12px 18px;
}
.speed-display {
  display: flex;
  align-items: baseline;
  justify-content: flex-end;
  gap: 6px;
  font-style: italic;
  color: var(--race-muted);
  line-height: 1.1;
}
.speed-display b {
  font-size: 3em;
  color: var(--race-lime);
}
.speed-display.boosting b {
  color: var(--race-blue);
  text-shadow: 0 0 12px #83ddff80;
}
.tech-meter,
.item-slot {
  margin-top: 7px;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  font-size: 0.9em;
}
.tech-meter > div,
.split-meter {
  width: 115px;
  height: 7px;
  overflow: hidden;
  background: #ffffff29;
  transform: skewX(-15deg);
}
.tech-meter i,
.split-meter i {
  display: block;
  height: 100%;
  background: var(--race-blue);
}
.tech-meter b {
  min-width: 2em;
  text-align: right;
}
.item-slot {
  pointer-events: auto;
  padding: 5px 9px;
  background: #ffffff17;
  border-radius: 6px;
}
.item-slot:disabled {
  color: var(--race-muted);
}
.item-slot kbd {
  color: var(--race-blue);
}
.drift-callout {
  position: absolute;
  bottom: calc(100% + 6px);
  right: 0;
  white-space: nowrap;
  font-weight: 900;
  font-style: italic;
  background: var(--race-glass);
  padding: 6px 12px;
  border-radius: 6px;
  color: var(--race-blue);
}
.drift-callout.is-great {
  color: #d8acff;
}
.drift-callout.is-perfect {
  color: #ffda78;
}
.finish-grace,
.danger-warning,
.jammer-warning,
.checkpoint-delta,
.start-feedback {
  position: absolute;
  top: calc(var(--pad, 16px) + 62px);
  left: 50%;
  transform: translateX(-50%);
  padding: 7px 12px;
  border: 1px solid var(--race-line);
  border-radius: 8px;
  background: var(--race-glass);
  white-space: nowrap;
  font-weight: 800;
}
.checkpoint-delta,
.danger-warning {
  color: #ffad8f;
}
.checkpoint-delta.faster {
  color: #65ffb8;
}
.jammer-warning {
  color: #d8acff;
  top: 140px;
}
.start-feedback {
  top: 28%;
}
.split .pause-btn,
.split .minimap {
  left: 50%;
  margin-left: -23px;
}
.split .minimap {
  inset: auto auto var(--pad) 50%;
  transform: translateX(-50%);
  margin: 0;
}
.split-hud {
  display: flex;
  justify-content: space-between;
  padding: var(--pad);
}
.player-hud {
  padding: 12px;
}
.player-hud:last-child > div:first-child b {
  color: var(--race-blue);
}
.player-hud .speed-display b {
  font-size: 1.8em;
}
.player-hud .speed-display {
  justify-content: start;
  margin: 6px 0;
}
.touch .race-tech-bar {
  right: 50%;
  transform: translateX(50%);
}

.mobile-controls {
  position: absolute;
  inset: var(--race-safe);
  pointer-events: none;
  z-index: 5;
  --key-width: 65px;
  --key-height: 65px;
  --key-gap: 15px;
  --key-edge: 25px;
  --key-bottom: 25px;
}
.mobile-controls > div {
  position: absolute;
  bottom: var(--key-bottom);
}
.control-left {
  left: var(--key-edge);
}
.control-right {
  left: calc(var(--key-edge) + var(--key-width) + var(--key-gap));
}
.control-gas {
  right: calc(var(--key-edge) + var(--key-width) + var(--key-gap));
}
.control-brake {
  right: var(--key-edge);
}
.mobile-controls .control-action {
  right: calc(var(--key-edge) + (var(--key-width) + var(--key-gap)) / 2);
  bottom: calc(var(--key-bottom) + var(--key-height) + var(--key-gap));
}

.control-btn {
  width: var(--key-width);
  height: var(--key-height);
  border-radius: 50%;
  border: 2px solid rgba(255, 255, 255, 0.3);
  pointer-events: auto;
  cursor: pointer;
  transition: transform 0.1s;
  touch-action: none;
  -webkit-touch-callout: none;
  display: flex;
  align-items: center;
  justify-content: center;
  position: relative;
}

.control-btn span {
  position: absolute;
  bottom: -17px;
  color: #fff;
  font-size: var(--font-size-caption);
  font-weight: 800;
  text-shadow: 0 1px 4px #000;
}
.control-btn:active {
  transform: scale(0.93);
}
.left-btn,
.right-btn {
  background: #122138bf;
  color: var(--race-text);
}
.gas-btn {
  background: rgba(76, 175, 80, 0.6);
}
.brake-btn {
  background: rgba(244, 67, 54, 0.6);
}
.action-btn {
  background: linear-gradient(145deg, rgba(77, 211, 255, 0.78), rgba(126, 90, 255, 0.72));
  color: #fff;
}

.asset-loading {
  position: absolute;
  inset: 0;
  z-index: 30;
  display: grid;
  place-items: center;
  background: rgba(5, 7, 13, 0.9);
  backdrop-filter: blur(18px);
}

.loading-card {
  width: min(420px, calc(100% - 40px));
  display: grid;
  gap: 12px;
  padding: 28px;
  border: 1px solid rgba(255, 255, 255, 0.14);
  border-radius: 22px;
  color: #f6f8ff;
  background: rgba(17, 21, 36, 0.94);
  box-shadow: 0 24px 80px rgba(0, 0, 0, 0.45);
}
.loading-card > span {
  color: var(--race-lime);
  font-size: var(--font-size-meta);
  font-weight: 900;
  letter-spacing: 0.18em;
}
.loading-card > strong {
  font-size: var(--font-size-heading);
}
.loading-card > div {
  height: 9px;
  overflow: hidden;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.12);
}
.loading-card i {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--race-lime);
  transition: width 0.2s ease;
}
.loading-card > b {
  justify-self: end;
  color: #b7bfd2;
  font-size: var(--font-size-small);
}

@container race (max-width: 760px) or (max-height: 500px) {
  .game-hud {
    --pad: 10px;
    font-size: var(--font-size-small);
  }
  .large-text .game-hud {
    font-size: var(--font-size-body);
  }
  .hud-top > div {
    padding-inline: 9px;
  }
  .race-tech-bar {
    padding: 8px 10px;
  }
  .speed-display b {
    font-size: 2em;
  }
  .minimap {
    width: 95px;
    padding: 3px;
  }
  .split-meter {
    width: 90px;
  }
  .player-hud {
    padding: 7px;
  }
  .mobile-controls {
    --key-width: 54px;
    --key-height: 54px;
    --key-gap: 12px;
    --key-edge: 12px;
  }
  .tech-meter > div {
    width: 72px;
  }
}
@container race (max-width: 620px) and (orientation: portrait) {
  .hud-top {
    left: 56px;
    right: 10px;
    justify-content: space-evenly;
  }
  .hud-top > div {
    padding-inline: 6px;
  }
  .pause-btn {
    width: 38px;
  }
  .score-display {
    display: none;
  }
  .minimap {
    top: 68px;
  }
  .last-lap {
    left: 10px;
    top: 68px;
    padding: 4px;
  }
  .checkpoint-delta,
  .danger-warning,
  .jammer-warning {
    top: 110px;
    left: 10px;
    transform: none;
  }
  .jammer-warning {
    top: 148px;
  }
  .touch .race-tech-bar {
    bottom: 100px;
    right: auto;
    left: 12px;
    transform: none;
  }
  .touch .speed-display {
    justify-content: start;
  }
  .touch .tech-meter {
    margin-top: 3px;
  }
}
@container race (max-height: 500px) {
  .minimap {
    width: 78px;
  }
  .last-lap {
    display: none;
  }
}
@container race (orientation: landscape) and (max-height: 600px) {
  .mobile-controls {
    --key-width: clamp(52px, 9.5cqw, 90px);
    --key-height: clamp(48px, 16cqh, 76px);
    --key-gap: clamp(8px, 1.5cqw, 16px);
    --key-edge: clamp(12px, 3cqw, 40px);
    --key-bottom: clamp(10px, 4cqh, 24px);
  }
  .control-btn {
    flex-direction: column;
    gap: 3px;
    border: 1px solid #ffffff55;
    border-radius: 18px;
    box-shadow:
      inset 0 1px 2px #ffffff30,
      0 3px 8px #050c202e;
    background: #091222bf;
  }
  .control-btn span {
    position: static;
    font-size: var(--font-size-meta);
    color: inherit;
  }
  .control-btn:active {
    box-shadow: inset 0 0 0 2px currentColor;
  }
  .gas-btn {
    color: var(--race-lime);
    background: #17250dd6;
    border-color: #ccff5577;
  }
  .brake-btn {
    color: #ffb598;
    background: #371814ce;
    border-color: #ff967977;
  }
  .action-btn {
    color: var(--race-blue);
    background: #062743ce;
    border-color: #72deff88;
  }
  .touch .race-tech-bar {
    display: flex;
    align-items: center;
    gap: 10px;
    bottom: 4cqh;
    padding: 7px 12px;
  }
  .touch .tech-meter,
  .touch .item-slot {
    margin-top: 0;
  }
  .touch .tech-meter > div {
    width: clamp(42px, 8cqw, 88px);
  }
  .touch .speed-display b {
    font-size: var(--font-size-4xl);
  }
  .touch .speed-display {
    font-size: var(--font-size-caption);
  }
  .touch .tech-meter {
    gap: 5px;
  }
  .touch .item-slot {
    padding: 3px 6px;
  }
  .touch .item-slot svg {
    width: 16px;
    height: 16px;
  }
}
@container race (orientation: landscape) and (max-width: 640px) {
  .touch .tech-meter > span,
  .score-display {
    display: none;
  }
  .touch .race-tech-bar {
    padding: 5px 7px;
    gap: 6px;
  }
  .hud-top > div {
    padding-inline: 6px;
  }
}
.racing-game.color-assist .drift-callout::before,
.racing-game.color-assist .checkpoint-delta::before {
  content: '◆';
  margin-right: 6px;
}

.racing-game.jammed .minimap canvas {
  opacity: 0.18;
  filter: saturate(0) contrast(1.8);
}

.racing-game.jammed .hud-top > :nth-child(2n) {
  opacity: 0.38;
  filter: blur(1px);
}

/* 倒计时覆盖层 */
.countdown-overlay {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 30px;
  pointer-events: none;
  z-index: 8;
}

.countdown-lights {
  display: flex;
  gap: 18px;
  padding: 16px 24px;
  background: rgba(0, 0, 0, 0.75);
  border-radius: 40px;
  border: 2px solid rgba(255, 255, 255, 0.15);
}

.cd-light {
  width: 34px;
  height: 34px;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.12);
  transition:
    background 0.15s,
    box-shadow 0.15s;
}

.cd-light.on {
  background: #ff3b30;
  box-shadow: 0 0 18px rgba(255, 59, 48, 0.9);
}

.cd-light.go {
  background: #34c759;
  box-shadow: 0 0 18px rgba(52, 199, 89, 0.9);
}

.countdown-number {
  font-size: var(--font-size-display-lg);
  font-weight: 900;
  color: var(--race-text);
  text-shadow: 0 4px 20px #0009;
  animation: countPop 0.9s ease-out;
}

.countdown-number.go {
  color: #34c759;
  text-shadow: 0 0 40px rgba(52, 199, 89, 0.9);
}

@keyframes countPop {
  0% {
    transform: scale(1.6);
    opacity: 0;
  }
  30% {
    transform: scale(1);
    opacity: 1;
  }
  100% {
    transform: scale(0.95);
    opacity: 1;
  }
}
</style>
