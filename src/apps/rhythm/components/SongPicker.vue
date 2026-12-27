<script setup lang="ts">
import { ref } from 'vue'
import { AudioLines, ChevronRight, CloudUpload, Search, X } from '@lucide/vue'
import { musicApi } from '@/lib/musicApi'
import { useLatestRequest } from '@/composables/useLatestRequest'
import type { RhythmSource } from '../core/ranking'

defineProps<{ selectedId: string | null }>()
const emit = defineEmits<{ song: [song: RhythmSource]; file: [file: File]; test: [] }>()
const keyword = ref('')
const results = ref<RhythmSource[]>([])
const busy = ref(false)
const dragging = ref(false)
const message = ref('')
const request = useLatestRequest()

function clear() {
  request.cancel()
  keyword.value = ''
  busy.value = false
  results.value = []
  message.value = ''
}
async function search() {
  const term = keyword.value.trim()
  if (!term) return clear()
  const current = request.start()
  busy.value = true
  results.value = []
  message.value = ''
  try {
    const raw = (await musicApi.search(term, 10)) as {
      result?: { songs?: { id: number; name: string; ar?: { name: string }[] }[] }
    }
    if (!current.isCurrent()) return
    results.value = (raw.result?.songs ?? []).map((s) => ({
      id: String(s.id),
      title: s.name,
      artist: (s.ar ?? []).map((a) => a.name).join(' / '),
    }))
    if (!results.value.length) message.value = '未找到匹配的歌曲'
  } catch {
    if (current.isCurrent()) message.value = '搜索失败，请重试'
  } finally {
    if (current.isCurrent()) busy.value = false
    current.finish()
  }
}
function pick(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (file) emit('file', file)
  input.value = ''
}
function drop(event: DragEvent) {
  dragging.value = false
  const file = event.dataTransfer?.files[0]
  if (file) emit('file', file)
}
</script>

<template>
  <div class="picker">
    <div class="search-row">
      <Search :size="18" />
      <input
        v-model="keyword"
        class="search-input"
        aria-label="歌名或歌手"
        placeholder="歌名 / 歌手"
        @keyup.enter="search"
      />
      <button v-if="keyword || results.length" aria-label="清空搜索" class="clear" @click="clear">
        <X :size="16" />
      </button>
      <button class="search-btn" :disabled="busy || !keyword.trim()" @click="search">
        {{ busy ? '搜索中' : '搜索' }}
      </button>
    </div>
    <div v-if="message" role="status">{{ message }}</div>
    <ul v-if="results.length" class="songs">
      <li v-for="(song, i) in results" :key="song.id" :class="{ active: selectedId === song.id }">
        <button :aria-pressed="selectedId === song.id" @click="emit('song', song)">
          <small>{{ String(i + 1).padStart(2, '0') }}</small>
          <b>{{ song.title }}</b>
          <span>{{ song.artist }}</span>
        </button>
      </li>
    </ul>
    <label
      class="drop"
      :class="{ dragging, compact: results.length }"
      @dragover.prevent="dragging = true"
      @dragleave="dragging = false"
      @drop.prevent="drop"
    >
      <CloudUpload :size="28" />
      <b>选择本地音频</b>
      <small>或拖入文件</small>
      <input type="file" aria-label="上传本地音频" accept="audio/*" @change="pick" />
    </label>
    <button class="test" @click="emit('test')">
      <AudioLines :size="20" /><b>节奏试打</b><span>00:16</span><ChevronRight :size="16" />
    </button>
  </div>
</template>

<style scoped>
.picker {
  display: grid;
  gap: 14px;
  color: var(--muted);
  font-size: var(--font-size-body);
  grid-template-columns: minmax(0, 1fr);
}
button {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12px;
  cursor: pointer;
  background: none;
  border: 0;
  font: inherit;
  color: inherit;
}
.search-row,
.test {
  display: flex;
  align-items: center;
  border: 1px solid var(--edge);
  border-radius: 13px;
  background: #ffffff05;
  min-height: 52px;
  padding: 6px 6px 6px 16px;
  gap: 10px;
}
.search-row:focus-within {
  border-color: var(--aqua);
}
.search-input {
  flex: 1;
  min-width: 0;
  color: white;
  outline: none;
  border: none;
  background: none;
  font: inherit;
  font-size: var(--font-size-body-lg);
}
.search-input::placeholder {
  color: #908ca6;
}
.search-btn {
  align-self: stretch;
  font-weight: 650;
  background: #363250;
  color: #f5f2ff;
  min-width: 72px;
  border-radius: 9px;
}
.search-btn:enabled {
  color: #08191a;
  background: var(--aqua);
}
.search-btn:disabled {
  cursor: default;
}
.drop {
  position: relative;
  display: flex;
  align-items: center;
  flex-direction: column;
  justify-content: center;
  gap: 4px;
  min-height: 142px;
  border: 1px dashed #8273b6;
  border-radius: 13px;
  background: linear-gradient(110deg, #7665ff0f, #ac88ff0d);
  cursor: pointer;
}
.drop b {
  font-size: var(--font-size-title);
  color: #f5f2ff;
}
.drop small {
  font-size: var(--font-size-meta);
}
.drop svg {
  color: #bfadff;
  margin-bottom: 5px;
}
.drop input {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  opacity: 0;
  cursor: pointer;
}
.drop.compact {
  flex-direction: row;
  gap: 10px;
  min-height: 56px;
}
.drop.compact svg {
  margin: 0;
  width: 20px;
}
.drop:hover,
.drop:focus-within,
.drop.dragging,
.test:hover {
  border-color: var(--aqua);
  background: #65fff609;
}
.test {
  justify-content: start;
  padding-right: 16px;
  font-variant-numeric: tabular-nums;
}
.test b {
  color: #f4f3ff;
  margin-right: auto;
  font-size: var(--font-size-body-lg);
}
.test svg:first-child {
  color: var(--aqua);
}
.songs {
  list-style: none;
  max-height: 232px;
  overflow: auto;
  scrollbar-width: thin;
}
.songs button {
  width: 100%;
  padding: 11px 10px;
  border-radius: 9px;
  text-align: left;
}
.songs b {
  color: white;
  flex: 1;
}
.songs span {
  max-width: 40%;
  font-size: var(--font-size-meta);
}
.songs b,
.songs span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.songs button:hover,
.songs .active button {
  color: var(--aqua);
  background: #58ffe711;
}
@media (max-width: 700px) {
  .drop {
    min-height: 98px;
    gap: 1px;
  }
  .drop svg {
    width: 24px;
    margin: 0;
  }
}
</style>
