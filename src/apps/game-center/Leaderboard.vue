<script setup lang="ts">
import { computed, ref } from 'vue'
import { Trophy } from '@lucide/vue'
import CustomSelect from '@/components/common/CustomSelect.vue'
import { stages } from '../ozaki/routes'
import { gameFor, games } from './catalog'
import { bestGameResults, scoreCategory, type ScoredResult, type ScoreCategory } from './profile'

defineOptions({ name: 'GameLeaderboard' })

const props = defineProps<{ scores: ScoredResult[]; initial?: ScoreCategory }>()
const category = ref<ScoreCategory | 'all'>(props.initial ?? 'all')
const options = [
  ...(!props.initial ? [{ label: '综合榜', value: 'all' }] : []),
  { label: '八项连闯', value: 'ozaki' },
  ...stages.map((item,index) => ({label: item.title, value: index + 1})),
  ...(!props.initial ? games.slice(1).map(game=>({label: game.name, value: game.id})) : []),
]
const date = new Intl.DateTimeFormat('zh-CN', {
  month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', hour12:false,
})
function row(result: ScoredResult) {
  const key = scoreCategory(result)
  const game = gameFor(result.gameId)
  const label = typeof key === 'number' ? stages[key-1].title : key === 'ozaki' ? '八项连闯' : game.name
  const time = date.format(result.playedAt)
  const duration = typeof result.duration === 'number' && Number.isFinite(result.duration) && result.duration > 0 ? result.duration.toFixed(1)+' 秒' : ''
  return { id: result.id, game, label: category.value === 'all' ? label : time,
    detail: category.value === 'all' ? time : duration, score: result.score }
}
const rows = computed(() => {
  if (category.value !== 'all') {
    return props.scores.filter(item => scoreCategory(item) === category.value).map(row)
  }
  const best = bestGameResults({ highScores: props.scores })
  const unplayed = games.filter(game => !best.some(item => item.gameId === game.id))
  return [...best.map(row), ...unplayed.map(game => ({
    id:game.id, game, label:game.name, detail:'', score:undefined,
  }))]
})
</script>

<template>
  <section class="rank-board" aria-label="本机排行榜">
    <div class="rank-head">
      <h2 v-if="!initial"><Trophy :size="20" />本机排行榜</h2>
      <CustomSelect v-model="category" :options="options" aria-label="排行榜项目" size="sm" width="128px" />
    </div>
    <ol v-if="rows.length" :key="category" class="rank-list" aria-live="polite">
      <li v-for="(item,index) in rows" :key="item.id">
        <b class="place" :class="{ medal: item.score !== undefined }">{{ item.score === undefined ? '·' : String(index+1).padStart(2,'0') }}</b>
        <span class="rank-icon" :style="{ color:item.game.color }"><component :is="item.game.icon" :size="19" /></span>
        <div class="rank-caption"><strong>{{ item.label }}</strong><small v-if="item.detail">{{ item.detail }}</small></div>
        <strong v-if="item.score !== undefined" class="rank-score">{{ item.score.toLocaleString('zh-CN') }}<small>分</small></strong>
        <span v-else aria-label="暂未上榜">—</span>
      </li>
    </ol>
    <div v-else class="rank-empty" role="status"><Trophy :size="32" />暂无成绩</div>
  </section>
</template>

<style scoped>
.rank-board {
  --line: #ffffff14;
  --sub: #a5b4c4;
  --text-body: #edfbff;
  --bg-input: #ffffff09;
  --border-color: #ffffff24;
  --text-muted: #adc0ce;
  color: var(--text-body);
  font-size: var(--font-size-body);
  font-variant-numeric: tabular-nums;
  min-width: 0;
}
.rank-head, h2, li, .rank-icon, .rank-empty { display:flex; align-items:center; }
.rank-head { justify-content: space-between; gap: 8px; }
h2 { color: inherit; gap: 9px; margin: 0; font-size: var(--font-size-title); }
h2 svg, li:first-child .medal { color: #ffcb75; }
.rank-list { margin: 10px 0 0; padding: 0; max-height: min(55dvh, 265px); overflow-y: auto; scrollbar-width: thin; }
li { gap: 11px; min-height: 53px; box-sizing: border-box; }
li + li { border-top: 1px solid var(--line); }
.place { min-width: 1.6em; color: #879caf; font-style: italic; text-align: center; }
li:nth-child(2) .medal { color: #dae9f4; }
li:nth-child(3) .medal { color: #e39b73; }
.rank-icon { width: 34px; height: 34px; justify-content: center; background: color-mix(in srgb,currentColor 11%,transparent); border-radius: 10px; }
.rank-caption { margin-right: auto; }
.rank-caption small { display: block; }
small, li > span:last-child, .rank-empty { color: var(--sub); font-size: var(--font-size-meta); }
.rank-score { font-size: var(--font-size-title); letter-spacing: .02em; overflow-wrap: anywhere; }
.rank-score small { margin-left: 4px; }
.rank-empty { justify-content: center; flex-direction: column; gap: 14px; padding: 62px 0; }
@media (max-width: 400px) {
  li, h2 { gap: 6px; }
  .rank-icon { width: 26px; }
}
@media (max-width: 355px) {
  h2 svg, .rank-icon { display: none; }
}
</style>
