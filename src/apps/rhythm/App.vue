<script setup lang="ts">
import {
  computed,
  defineAsyncComponent,
  onErrorCaptured,
  onMounted,
  ref,
  shallowRef,
  watch,
  type Component,
} from 'vue'
import {
  ArrowLeft,
  ArrowRightLeft,
  AudioLines,
  ChevronRight,
  Download,
  LoaderCircle,
  Play,
  SlidersHorizontal,
  Trophy,
  Upload,
} from '@lucide/vue'
import Collapse from '@/components/common/Collapse.vue'
import { useLatestRequest } from '@/composables/useLatestRequest'
import { recordGameResult } from '@/apps/game-center/profile'
import { useGameBack } from '@/apps/game-center/useGameBack'
import { getStorage, removeStorage } from '@/lib/storage'
import { STORAGE_KEYS } from '@/config/storage-keys'
import { downloadFile } from '@/utils/common'
import { beatmapDensity, noteEndTime, type Beatmap } from './core/beatmap'
import {
  loadRhythmScores,
  saveRhythmScore,
  scoresForSong,
  sliceBeatmap,
  validateBeatmap,
  type RhythmScoreRecord,
} from './core/library'
import { DIFFICULTY_PRESETS, buildChart, useRhythmSettings } from './composables/useRhythmSettings'
import { useRhythmAudio } from './composables/useRhythmAudio'
import { useRhythmRanking } from './composables/useRhythmRanking'
import type { RhythmSource, PlayCounts } from './core/ranking'
import SongRanking from './components/SongRanking.vue'
import SongPicker from './components/SongPicker.vue'

const TrackPreview = defineAsyncComponent(() => import('./components/TrackPreview.vue'))
const Modal = defineAsyncComponent(() => import('@/components/common/Modal.vue'))
const RhythmSettings = defineAsyncComponent(() => import('./components/RhythmSettings.vue'))

const goBack = useGameBack()
const {
  track,
  error,
  stage,
  loadingTitle,
  selectedSongId,
  cancelLoad,
  getContext,
  pickSong,
  pickFile,
  pickTest,
} = useRhythmAudio()
const { settings, applyPreset, resetSettings } = useRhythmSettings()
const preview = ref<InstanceType<typeof TrackPreview>>()
const changing = ref(false)
const showSettings = ref(false)
const bpmScale = ref(1)
const imported = shallowRef<Beatmap | null>(null)
const practiceStart = ref(0)
const practiceEnd = ref(30)
type WeakSegment = { start: number; end: number; misses: number }
const weakSegment = ref<WeakSegment | null>(null)
const scores = ref(loadRhythmScores())
const { mode, rows, loading, failed, refresh, publish } = useRhythmRanking(scores)
const showRanking = ref(false)
const loadingPlay = ref(false)
const rankingProps = computed(() => ({
  rows: rows.value,
  loading: loading.value,
  failed: failed.value,
  selectedId: selectedSongId.value,
  disabled: loadingPlay.value,
}))
function selectRankedSong(source: RhythmSource) {
  showRanking.value = false
  if (loadingPlay.value || (stage.value && selectedSongId.value === source.id)) return
  if (track.value?.source?.id === source.id) {
    importRequest.cancel()
    imported.value = null
    error.value = ''
    changing.value = false
    return
  }
  void pickSong(source)
}
const playRequest = useLatestRequest()
const importRequest = useLatestRequest()
const playSession = shallowRef<{
  view: Component
  buffer: AudioBuffer
  map: Beatmap
  practice: boolean
  source?: RhythmSource
  difficulty: string
} | null>(null)

const map = computed(() => {
  const audio = track.value
  if (!audio) return null
  return imported.value ?? buildChart(audio.title, audio.analysis, bpmScale.value, settings)
})
const bestScores = computed(() => scoresForSong(scores.value, map.value?.songId ?? '').slice(0, 5))
const difficulty = computed(() =>
  imported.value
    ? '导入谱面'
    : settings.preset === 'custom'
      ? '自定义'
      : settings.preset.toUpperCase(),
)

watch(
  track,
  (audio) => {
    importRequest.cancel()
    imported.value = null
    changing.value = false
    bpmScale.value = 1
    practiceStart.value = 0
    practiceEnd.value = Math.min(30, audio?.buffer.duration ?? 30)
  },
  { flush: 'sync' },
)
watch(map, () => {
  weakSegment.value = null
  error.value = ''
  playRequest.cancel()
  loadingPlay.value = false
})

async function openPlay(chart: Beatmap, buffer: AudioBuffer, practice = false) {
  if (loadingPlay.value || !chart.notes.length) return
  const request = playRequest.start()
  loadingPlay.value = true
  error.value = ''
  preview.value?.stop()
  try {
    const context = getContext()
    importRequest.cancel()
    if (context.state === 'suspended') await context.resume()
    const { default: view } = await import('./components/PlayView.vue')
    if (!request.isCurrent()) return
    playSession.value = {
      view,
      buffer,
      map: chart,
      practice,
      difficulty: difficulty.value,
      source: imported.value ? undefined : track.value?.source,
    }
  } catch {
    if (request.isCurrent()) error.value = '游玩界面加载失败，请重试'
  } finally {
    if (request.isCurrent()) loadingPlay.value = false
    request.finish()
  }
}

function markPractice() {
  if (!track.value || !preview.value) return
  practiceStart.value = Math.floor(preview.value.position * 10) / 10
  practiceEnd.value = Math.min(track.value.buffer.duration, practiceStart.value + 20)
}

function practice(start: number, end: number) {
  if (!map.value || !track.value) return
  const source = track.value.buffer
  const rate = source.sampleRate
  if (
    !Number.isFinite(start) ||
    !Number.isFinite(end) ||
    start < 0 ||
    end <= start ||
    end > source.duration
  ) {
    error.value = '请检查练习起止时间'
    return
  }
  const first = Math.floor(start * rate)
  const last = Math.min(source.length, Math.ceil(end * rate))
  const segment = sliceBeatmap(map.value, first / rate, last / rate)
  if (!segment.notes.length) {
    error.value = '所选片段没有音符'
    return
  }
  const buffer = getContext().createBuffer(source.numberOfChannels, last - first, rate)
  for (let channel = 0; channel < source.numberOfChannels; channel++) {
    buffer.copyToChannel(source.getChannelData(channel).subarray(first, last), channel)
  }
  void openPlay(segment, buffer, true)
}

function recordResult(
  result: Omit<RhythmScoreRecord, 'id' | 'songId' | 'title' | 'playedAt' | 'source'> & {
    counts: PlayCounts
    duration: number
    weakSegment?: WeakSegment
  },
) {
  if (!playSession.value || playSession.value.practice) return
  const { songId, title } = playSession.value.map
  const { duration, weakSegment: weak, counts, ...score } = result
  recordGameResult('rhythm', {
    score: score.score,
    rank: score.rank,
    duration,
    metadata: {
      song: title,
      accuracy: Number(score.accuracy.toFixed(2)),
      maxCombo: score.maxCombo,
      miss: score.miss,
      difficulty: score.difficulty,
    },
  })
  scores.value = saveRhythmScore({ songId, title, source: playSession.value.source, ...score })
  void publish(scores.value[0], playSession.value.map.notes.length, counts)
  weakSegment.value = weak ?? null
}

function exportMap() {
  if (map.value)
    downloadFile(
      map.value.title + '-beatmap.json',
      JSON.stringify(map.value, null, 2),
      'application/json;charset=utf-8',
    )
}

function exportPack() {
  const audio = track.value
  if (!audio) return
  const maps = DIFFICULTY_PRESETS.map((p) => ({
    difficulty: p.preset,
    beatmap: buildChart(audio.title, audio.analysis, bpmScale.value, { ...settings, ...p }),
  }))
  downloadFile(
    audio.title + '-difficulty-pack.json',
    JSON.stringify({ version: 1, title: audio.title, maps }, null, 2),
    'application/json;charset=utf-8',
  )
}

async function importMap(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file || !track.value || loadingPlay.value) return
  const request = importRequest.start()
  error.value = ''
  try {
    const text = await file.text()
    if (!request.isCurrent()) return
    const chart = validateBeatmap(JSON.parse(text))
    const duration = track.value.buffer.duration
    if (chart.notes.some((n) => noteEndTime(n) > duration + 0.001))
      throw new Error('谱面超出当前音频时长')
    imported.value = { ...chart, duration }
  } catch (e) {
    if (request.isCurrent()) error.value = e instanceof Error ? e.message : '谱面导入失败'
  } finally {
    request.finish()
  }
}

function resetAll() {
  resetSettings()
  bpmScale.value = 1
}

function calibrate(delta: number) {
  settings.userOffset = Math.max(-150, Math.min(150, Math.round(settings.userOffset + delta)))
}
onErrorCaptured(() => {
  if (!playSession.value) return
  playSession.value = null
  error.value = '游玩界面运行出错，已返回选曲页'
  return false
})
onMounted(() => {
  const source = getStorage<RhythmSource>(STORAGE_KEYS.RHYTHM_SOURCE)
  if (source?.id) {
    removeStorage(STORAGE_KEYS.RHYTHM_SOURCE)
    void pickSong(source)
  }
})
</script>

<template>
  <div class="lab">
    <div v-if="playSession" class="fullscreen-play">
      <component
        :is="playSession.view"
        :audio-ctx="getContext()"
        :audio-buffer="playSession.buffer"
        :beatmap="playSession.map"
        :difficulty="playSession.difficulty"
        :user-offset="settings.userOffset"
        :approach-time="settings.noteSpeed"
        v-model:quality="settings.quality"
        v-model:frame-limit="settings.frameLimit"
        v-model:show-fps="settings.showFps"
        @exit="playSession = null"
        @result="recordResult"
        @calibrate="calibrate"
      />
    </div>
    <template v-else>
      <header class="toolbar">
        <button aria-label="返回上一页" @click="goBack"><ArrowLeft :size="18" />返回</button>
        <div class="brand"><AudioLines :size="23" />音律研究所</div>
        <button @click="showSettings = true"><SlidersHorizontal :size="17" />设置</button>
      </header>
      <div class="studio" :class="{ selected: stage || (track && !changing) }">
        <aside class="poster">
          <img src="./cover.webp" alt="" />
          <SongRanking
            class="desktop-ranking"
            v-model="mode"
            v-bind="rankingProps"
            @select="selectRankedSong"
            @refresh="refresh"
          />
          <h1>RHYTHM <em>LAB</em></h1>
          <button class="mobile-ranking" @click="showRanking = true">
            <Trophy :size="15" />曲目榜
          </button>
          <div class="keys">
            <kbd v-for="k in ['D', 'F', 'J', 'K']" :key="k">{{ k }}</kbd>
          </div>
        </aside>
        <section class="deck">
          <div v-if="stage" class="line">
            <h2 class="chosen-name">{{ loadingTitle.replace(/^本地文件 /, '') }}</h2>
            <button @click="cancelLoad">取消</button>
          </div>
          <div v-else-if="!track || changing" class="line">
            <h2>选择曲目</h2>
            <button v-if="track" @click="changing = false">取消</button>
          </div>
          <SongPicker
            v-show="!stage && (!track || changing)"
            :selected-id="selectedSongId"
            @song="pickSong"
            @file="pickFile"
            @test="pickTest"
          />
          <div v-if="stage" role="status" class="status">
            <LoaderCircle :size="20" />{{ stage }}
          </div>
          <p v-if="error" role="alert">{{ error }}</p>
          <template v-if="track && map && !changing">
            <div class="line">
              <h2 class="chosen-name">{{ map.title.replace(/^本地文件 /, '') }}</h2>
              <button :disabled="loadingPlay" @click="changing = true">
                <ArrowRightLeft :size="15" />换曲
              </button>
            </div>
            <div class="facts">
              <span v-if="map.bpm">{{ Number(map.bpm.toFixed(1)) }} BPM</span>
              <span>{{ map.notes.length }} 音符</span>
              <span>{{ map.meta.chordPoints }} 双押</span>
              <span>{{ map.meta.holdNotes }} 长按</span>
            </div>
            <TrackPreview
              ref="preview"
              :context="getContext()"
              :buffer="track.buffer"
              :analysis="track.analysis"
              :map="map"
            />
          </template>

          <div v-if="!imported || changing" class="difficulty">
            <div class="line">
              <h3>演奏难度</h3>
              <span v-if="map && !changing"
                >{{ settings.preset === 'custom' ? '自定义 · ' : ''
                }}{{ beatmapDensity(map).toFixed(1) }} 音符 / 秒</span
              >
              <span v-else-if="settings.preset === 'custom'">自定义</span>
            </div>
            <div role="group" aria-label="演奏难度" class="diffs">
              <button
                v-for="p in DIFFICULTY_PRESETS"
                :key="p.preset"
                :class="p.preset"
                :aria-pressed="settings.preset === p.preset"
                @click="applyPreset(p)"
              >
                {{ p.preset.toUpperCase() }}
              </button>
            </div>
          </div>
          <template v-if="track && map && !changing">
            <div v-if="imported" class="line">
              <h3>导入谱面</h3>
              <button @click="imported = null">恢复自动制谱</button>
            </div>
            <div class="play-actions">
              <button
                class="go"
                :disabled="loadingPlay || !map.notes.length"
                @click="openPlay(map, track.buffer)"
              >
                <Play :size="18" fill="currentColor" />
                {{
                  loadingPlay
                    ? '正在载入游玩界面…'
                    : map.notes.length
                      ? '开始演奏'
                      : '未检测到可玩音符'
                }}
              </button>
              <button
                v-if="weakSegment"
                class="weak"
                :title="`上局失误 ${weakSegment.misses} 次`"
                :disabled="loadingPlay"
                @click="practice(weakSegment.start, weakSegment.end)"
              >
                复练失误段<ChevronRight :size="15" />
              </button>
            </div>
          </template>
        </section>
      </div>
      <section v-if="track && map && !changing" class="extras">
        <Collapse title="片段练习与谱面文件">
          <div class="tools">
            <button @click="markPractice">从试听处</button>
            <input
              v-model.number="practiceStart"
              aria-label="练习起点（秒）"
              type="number"
              step="0.1"
              min="0"
              :max="map.duration"
            />
            至
            <input
              v-model.number="practiceEnd"
              aria-label="练习终点（秒）"
              type="number"
              step="0.1"
              min="0"
              :max="map.duration"
            />秒
            <button :disabled="loadingPlay" @click="practice(practiceStart, practiceEnd)">
              开始练习
            </button>
          </div>
          <div class="tools">
            <label
              ><Upload :size="14" />导入谱面<input
                aria-label="导入谱面"
                type="file"
                accept="application/json,.json"
                @change="importMap"
            /></label>
            <button @click="exportMap"><Download :size="14" />导出谱面</button>
            <button v-if="!imported" @click="exportPack"><Download :size="14" />四难度包</button>
          </div>
        </Collapse>
        <Collapse v-if="bestScores.length" title="本曲最佳">
          <div v-for="(s, i) in bestScores" :key="s.id ?? i" class="score">
            <b>{{ s.rank }}</b
            ><strong>{{ s.score.toLocaleString() }}</strong
            ><span>{{ s.difficulty }}</span
            >{{ Number.isFinite(s.accuracy) ? s.accuracy.toFixed(2) + '%' : '—' }}
          </div>
        </Collapse>
      </section>
      <Modal
        v-if="showRanking"
        v-model:open="showRanking"
        title="曲目榜"
        :icon="Trophy"
        dark
        :width="440"
      >
        <SongRanking
          class="modal-ranking"
          v-model="mode"
          v-bind="rankingProps"
          @select="selectRankedSong"
          @refresh="refresh"
        />
      </Modal>
      <RhythmSettings
        v-if="showSettings"
        :model-value="settings"
        v-model:open="showSettings"
        v-model:scale="bpmScale"
        :imported="!!imported"
        :bpm="track?.analysis.bpm"
        @reset="resetAll"
      />
    </template>
  </div>
</template>

<style scoped src="./rhythm.css"></style>
