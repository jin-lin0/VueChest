<script setup lang="ts">
import { computed, onMounted, onBeforeUnmount, ref } from 'vue'
import { Search, X } from '@lucide/vue'
import { useMusicStore } from '@/stores/music'
const music = useMusicStore()
const emit = defineEmits<{ search: []; clear: [] }>()
const keyword = ref('')
const root = ref<HTMLElement>()
const open = ref(false)
let timer: ReturnType<typeof setTimeout>
const sections = computed(() =>
  [
    {
      name: '歌曲',
      items: music.searchSuggestions.songs,
      select: (id: string, name: string) => submit(name),
    },
    { name: '歌手', items: music.searchSuggestions.artists, select: music.openArtist },
    { name: '专辑', items: music.searchSuggestions.albums, select: music.openAlbum },
  ].filter((x) => x.items.length),
)
function close() {
  open.value = false
  clearTimeout(timer)
  music.clearSuggestions()
}
function clear() {
  reset()
  emit('clear')
}
function choose(section: (typeof sections.value)[number], item: { id: string; name: string }) {
  close()
  section.select(item.id, item.name)
}
function reset() {
  close()
  keyword.value = ''
}
defineExpose({ reset })
function suggest() {
  clearTimeout(timer)
  music.clearSuggestions()
  open.value = true
  if (keyword.value.trim()) timer = setTimeout(() => music.fetchSearchSuggest(keyword.value), 240)
}
function submit(value: string) {
  if (!value.trim()) return
  close()
  keyword.value = value.trim()
  emit('search')
  music.searchSongs(value)
}
function outside(e: Event) {
  if (!root.value?.contains(e.target as Node)) close()
}
onMounted(() => {
  music.fetchHotSearches()
  document.addEventListener('pointerdown', outside)
})
onBeforeUnmount(() => {
  close()
  document.removeEventListener('pointerdown', outside)
})
</script>
<template>
  <div
    ref="root"
    class="search"
    @keydown.esc="close"
    @focusout="$event.relatedTarget && !root?.contains($event.relatedTarget as Node) && close()"
  >
    <form @submit.prevent="submit(keyword)">
      <button class="ms-icon" aria-label="搜索"><Search :size="18" /></button>
      <input
        v-model="keyword"
        aria-label="搜索歌曲、歌手或专辑"
        placeholder="搜索歌曲、歌手或专辑"
        @focus="suggest"
        @click="!open && suggest()"
        @input="suggest"
      />
      <button v-if="keyword" type="button" class="ms-icon" aria-label="清空搜索" @click="clear">
        <X :size="16" />
      </button>
    </form>
    <div
      v-if="
        open &&
        (keyword.trim() ? sections.length : music.searchHistory.length || music.hotSearches.length)
      "
      class="results vc-scrollbar"
    >
      <template v-if="keyword.trim()">
        <div v-for="section in sections" :key="section.name">
          <strong>{{ section.name }}</strong>
          <button
            v-for="item in section.items.slice(0, 5)"
            :key="item.id"
            class="result"
            @click="choose(section, item)"
          >
            {{ item.name }} <small>{{ item.extra }}</small>
          </button>
        </div>
      </template>
      <template v-else>
        <template v-if="music.searchHistory.length"
          ><strong>搜索历史<button @click="music.clearSearchHistory">清空</button></strong>
          <div class="chips">
            <span v-for="q in music.searchHistory" :key="q"
              ><button @click="submit(q)">{{ q }}</button
              ><button aria-label="移除搜索记录" @click="music.removeSearchHistory(q)">
                <X :size="12" /></button
            ></span></div
        ></template>
        <template v-if="music.hotSearches.length"
          ><strong>热门搜索</strong>
          <button
            v-for="(hot, index) in music.hotSearches.slice(0, 10)"
            :key="hot.searchWord"
            class="result"
            @click="submit(hot.searchWord)"
          >
            <small>{{ index + 1 }}</small> {{ hot.searchWord }}
          </button></template
        >
      </template>
    </div>
  </div>
</template>
<style scoped>
.search {
  flex: 1;
  max-width: 540px;
  min-width: 0;
  position: relative;
}
form {
  display: flex;
  align-items: center;
  background: var(--bg-subtle);
  padding: 3px 6px;
  border-radius: 14px;
}
form:focus-within {
  box-shadow: 0 0 0 2px var(--accent-light);
}
input {
  min-width: 0;
  flex: 1;
  background: none;
  border: none;
  outline: none;
  color: inherit;
  font-size: var(--font-size-body);
}
.results {
  position: absolute;
  top: calc(100% + 8px);
  left: 0;
  right: 0;
  max-height: 65dvh;
  overflow: auto;
  border: 1px solid var(--border-light);
  border-radius: 16px;
  padding: 12px;
  background: var(--bg-elevated);
  box-shadow: 0 12px 38px #0002;
}
strong {
  display: flex;
  justify-content: space-between;
  font-size: var(--font-size-small);
  align-items: center;
  padding: 9px;
}
.results button {
  background: transparent;
  color: inherit;
  border: 0;
  cursor: pointer;
  padding: 6px;
  border-radius: 8px;
  font-size: var(--font-size-small);
  overflow-wrap: anywhere;
}
.result {
  width: 100%;
  text-align: left;
}
.results button:hover {
  background: var(--bg-hover);
  color: var(--accent-text);
}
.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.chips span {
  display: inline-flex;
  align-items: center;
  background: var(--bg-subtle);
  border-radius: 10px;
}
small {
  color: var(--text-muted);
  margin: 0 4px;
}
@media (max-width: 640px) {
  .results {
    left: -40px;
    right: -68px;
  }
  input {
    font-size: var(--font-size-small);
  }
}
</style>
