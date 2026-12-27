<script setup lang="ts">
import { RefreshCw, Trophy } from '@lucide/vue'
import SettingChoices from '@/components/common/SettingChoices.vue'
import {
  RANKING_LIMIT,
  type LocalRankingRow,
  type RankingMode,
  type RankingRow,
  type RhythmSource,
} from '../core/ranking'

defineProps<{
  rows: (RankingRow | LocalRankingRow)[]
  loading: boolean
  failed: boolean
  selectedId: string | null
  disabled: boolean
}>()
const mode = defineModel<RankingMode>({ required: true })
const emit = defineEmits<{ select: [source: RhythmSource]; refresh: [] }>()
const options = [
  { value: 'plays', label: '全站热玩' },
  { value: 'local', label: '本机' },
] as const
</script>

<template>
  <section
    class="ranking"
    :class="{ populated: rows.length }"
    aria-label="曲目排行榜"
    :aria-busy="loading"
  >
    <header>
      <Trophy :size="19" />
      <h2>曲目榜</h2>
      <strong>TOP {{ RANKING_LIMIT }}</strong>
      <button
        v-if="mode !== 'local'"
        class="refresh"
        aria-label="刷新曲目榜"
        :disabled="loading"
        @click="emit('refresh')"
      >
        <RefreshCw :size="15" :class="{ spinning: loading }" />
      </button>
    </header>
    <SettingChoices v-model="mode" :options="options" label="曲目榜排序" />
    <p v-if="failed || !rows.length" role="status" class="message">
      {{ failed ? '榜单加载失败' : loading ? '加载中…' : '暂无演奏记录' }}
    </p>
    <ol v-if="rows.length" :key="mode">
      <li v-for="(row, index) in rows" :key="row.key">
        <button
          class="song"
          :class="{ active: row.source?.id === selectedId }"
          :aria-pressed="row.source?.id === selectedId"
          :disabled="!row.source || disabled"
          :title="[row.title, row.artist].filter(Boolean).join(' · ')"
          @click="row.source && emit('select', row.source)"
        >
          <span class="number">{{ String(index + 1).padStart(2, '0') }}</span>
          <span class="track">
            <b>{{ row.title }}</b
            ><small v-if="row.artist">{{ row.artist }}</small>
          </span>
          <span class="value">{{
            'bestScore' in row ? row.bestScore.toLocaleString() : row.plays.toLocaleString() + ' 次'
          }}</span>
        </button>
      </li>
    </ol>
  </section>
</template>

<style scoped>
.ranking {
  --bg-subtle: #0e0a1ece;
  --bg-card: #24404c;
  --text-secondary: #c1bcd8;
  --accent-text: #69efe1;
  color: white;
  font-variant-numeric: tabular-nums;
  display: flex;
  flex-direction: column;
  min-height: 0;
}
header {
  display: flex;
  align-items: center;
  gap: 9px;
  height: 30px;
  margin-bottom: 10px;
}
header svg {
  color: #72efe2;
}
h2 {
  font-size: var(--font-size-heading);
  line-height: 1.2;
}
strong {
  font-size: var(--font-size-meta);
  font-weight: 750;
  letter-spacing: 0.11em;
  color: #72efe2;
}
button {
  border: 0;
  cursor: pointer;
  font: inherit;
  color: inherit;
  background: none;
}
.refresh {
  margin-left: auto;
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border-radius: 9px;
}
.refresh svg {
  color: #d2cde4;
}
button:hover:enabled {
  background: #ffffff0e;
}
button:focus-visible {
  outline: 2px solid var(--accent-text);
  outline-offset: 1px;
}
.choices :deep(button) {
  min-width: 0;
  white-space: nowrap;
  font-size: var(--font-size-small);
  padding: 0 4px;
}
.message {
  font-size: var(--font-size-small);
  color: #ddd8f4;
  margin-top: 14px;
  text-align: center;
}
ol {
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
  scrollbar-color: #675b88 transparent;
  list-style: none;
  margin: 8px 0 0;
  padding: 0;
}
.song {
  display: grid;
  align-items: center;
  width: 100%;
  height: 40px;
  grid-template-columns: 27px minmax(0, 1fr) auto;
  gap: 8px;
  text-align: left;
  border-radius: 8px;
  padding: 2px 7px;
}
.song:disabled {
  cursor: default;
}
.song.active {
  background: #62ede51c;
}
.song.active b {
  color: var(--accent-text);
}
.number {
  color: #a39bbb;
  font-size: var(--font-size-meta);
  font-weight: 700;
  font-style: italic;
}
li:first-child .number {
  color: #ffda78;
}
li:nth-child(2) .number {
  color: #cbe1ff;
}
li:nth-child(3) .number {
  color: #ffae88;
}
.track {
  min-width: 0;
  display: grid;
  gap: 1px;
  line-height: 1.25;
}
.track b,
.track small {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.track b {
  font-size: var(--font-size-body);
  font-weight: 600;
}
.track small {
  font-size: var(--font-size-meta);
  color: #b5afcb;
}
.value {
  font-size: var(--font-size-small);
  color: #85efdf;
  font-weight: 600;
}
@media (prefers-reduced-motion: no-preference) {
  .spinning {
    animation: spin 0.8s linear infinite;
  }
}
@keyframes spin {
  to {
    transform: rotate(1turn);
  }
}
</style>
