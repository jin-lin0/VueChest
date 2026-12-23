<script setup lang="ts">
import { computed, ref, watch, onMounted } from 'vue'
import { Copy, Search, Disc3, SkipBack, SkipForward, Play, Pause, Heart, Piano } from '@lucide/vue'
import Modal from '@/components/common/Modal.vue'
import { useMusicStore } from '@/stores/music'
import { useToast } from '@/composables/useToast'
import { copyToClipboard } from '@/utils/clipboard'

const music = useMusicStore()
const emit = defineEmits<{ seek: [seconds: number]; rhythm: [] }>()
const { addToast } = useToast()
const query = ref('')
const list = ref<HTMLElement>()
const lines = computed(() =>
  music.lyrics
    .map((line, index) => ({ ...line, index }))
    .filter((line) => line.text.toLowerCase().includes(query.value.trim().toLowerCase())),
)
function follow() {
  const el = list.value
  if (!el) return
  if (query.value) {
    el.scrollTop = 0
    return
  }
  const current = el.querySelector<HTMLElement>('.current')
  if (current)
    el.scrollTo({
      top: current.offsetTop - el.clientHeight / 2 + current.offsetHeight / 2,
      behavior: 'smooth',
    })
}
watch(
  () => music.playbackId,
  () => {
    query.value = ''
    if (list.value) list.value.scrollTop = 0
  },
)
watch(
  [() => music.currentLyricIndex, query],
  ([, q], [, prev]) => {
    if (!q || prev !== q) follow()
  },
  { flush: 'post' },
)
onMounted(follow)
function rhythm() {
  music.showLyrics = false
  emit('rhythm')
}
function jump(time: number) {
  emit('seek', time)
  query.value = ''
}
async function copy(text: string) {
  if (await copyToClipboard(text)) addToast('success', '歌词已复制')
  else addToast('error', '复制失败')
}
</script>
<template>
  <Modal
    v-model:open="music.showLyrics"
    dark
    title="正在播放"
    :icon="Disc3"
    width="min(94vw, 940px)"
    style="--vc-modal-body-pad: 0"
  >
    <div v-if="music.activeSong" class="stage">
      <img v-if="music.activeSong.coverUrl" class="aura" :src="music.activeSong.coverUrl" alt="" />
      <section class="album">
        <img
          v-if="music.activeSong.coverUrl"
          class="cover"
          :src="music.activeSong.coverUrl"
          alt=""
        /><Disc3 v-else class="cover" />
        <div class="meta">
          <strong>{{ music.activeSong.name }}</strong
          ><small>{{ music.playbackError || music.activeSong.artists }}</small>
          <input
            aria-label="播放进度"
            type="range"
            min="0"
            step=".1"
            :disabled="!music.duration"
            :value="music.currentTime"
            :max="music.duration"
            @input="emit('seek', ($event.target as HTMLInputElement).valueAsNumber)"
          />
          <div class="buttons">
            <button
              aria-label="收藏"
              :aria-pressed="music.isFavorite"
              @click="music.toggleFavorite()"
            >
              <Heart :fill="music.isFavorite ? 'currentColor' : 'none'" :size="17" />
            </button>
            <button aria-label="上一首" @click="music.playPrev()"><SkipBack :size="20" /></button>
            <button
              class="play"
              :aria-label="music.isPlaying ? '暂停' : '播放'"
              @click="music.togglePlay()"
            >
              <component :is="music.isPlaying ? Pause : Play" fill="currentColor" :size="20" />
            </button>
            <button aria-label="下一首" @click="music.playNext()">
              <SkipForward :size="20" />
            </button>
            <button title="发送到音游制谱" @click="rhythm">
              <Piano :size="17" />
            </button>
          </div>
        </div>
      </section>
      <section class="words">
        <div class="search">
          <Search :size="16" /><input
            v-model="query"
            type="search"
            aria-label="搜索歌词"
            placeholder="搜索歌词"
            @keydown.enter="lines[0] && jump(lines[0].time)"
          /><button
            title="复制全部歌词"
            :disabled="!music.lyrics.length"
            @click="copy(music.lyrics.map((l) => l.text).join('\n'))"
          >
            <Copy :size="16" />
          </button>
        </div>
        <div ref="list" class="lines vc-scrollbar">
          <div v-if="!lines.length" class="blank">{{ query ? '没有匹配的歌词' : '暂无歌词' }}</div>
          <div
            v-for="l in lines"
            :key="l.index"
            :class="{ current: l.index === music.currentLyricIndex }"
            class="line"
          >
            <button class="text" :disabled="!music.duration" @click="jump(l.time)">
              {{ l.text }}
            </button>
            <button class="copy" title="复制这句" @click="copy(l.text)"><Copy :size="14" /></button>
          </div>
        </div>
      </section>
    </div>
  </Modal>
</template>
<style scoped>
.stage {
  position: relative;
  overflow: hidden;
  isolation: isolate;
  background: linear-gradient(145deg, #29304e, #10101f);
  color: white;
  display: grid;
  grid-template-columns: 44% 1fr;
  gap: 6%;
  padding: 4%;
  height: min(65dvh, 610px);
  min-height: 320px;
}
.aura {
  position: absolute;
  inset: -20%;
  width: 140%;
  height: 140%;
  object-fit: cover;
  filter: blur(54px);
  opacity: 0.3;
  z-index: -1;
}
.album,
.words {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
}
.album {
  align-items: center;
  justify-content: center;
  gap: 24px;
}
.cover {
  width: min(31vw, 33dvh, 320px);
  height: auto;
  aspect-ratio: 1;
  object-fit: cover;
  border-radius: 18px;
  box-shadow: 0 18px 42px #0004;
  min-height: 0;
}
.meta {
  width: 92%;
  text-align: center;
  min-width: 0;
}
strong,
small {
  display: block;
  white-space: nowrap;
  text-overflow: ellipsis;
  overflow: hidden;
}
strong {
  font-size: var(--font-size-heading);
}
small {
  opacity: 0.8;
  margin: 6px 0 10px;
}
input {
  background: none;
  color: white;
  min-width: 0;
  border: 0;
  accent-color: white;
  width: 100%;
}
input::placeholder {
  color: #fffc;
}
.buttons,
.search,
.line {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
}
button {
  display: grid;
  place-items: center;
  color: inherit;
  background: none;
  border: 0;
  padding: 8px;
  cursor: pointer;
  border-radius: 20px;
}
button:hover {
  background: #ffffff18;
  color: white;
}
.play {
  background: white;
  color: #141426;
}
.play:hover {
  background: #eee;
  color: black;
}
.buttons {
  margin-top: 10px;
}
.search {
  padding: 2px 8px 2px 14px;
  background: #ffffff18;
  border-radius: 24px;
}
.lines {
  overflow: auto;
  position: relative;
  margin-top: 14px;
  flex: 1;
  overscroll-behavior: contain;
}
.line {
  color: #fffb;
}
.text {
  flex: 1;
  text-align: left;
  display: block;
  line-height: 1.65;
  font-size: var(--font-size-title);
  border-radius: 8px;
  overflow-wrap: anywhere;
}
.current .text {
  color: white;
  font-weight: 700;
  font-size: var(--font-size-heading);
}
.copy {
  opacity: 0.4;
}
.line:hover .copy,
.copy:focus-visible {
  opacity: 1;
}
.blank {
  padding: 50px 0;
  text-align: center;
}
@media (max-width: 650px) {
  .stage {
    height: 70dvh;
    display: flex;
    flex-direction: column;
    gap: 14px;
  }
  .album {
    flex-direction: row;
    gap: 14px;
    flex: none;
  }
  .cover {
    width: 22vw;
  }
  .meta {
    flex: 1;
  }
  .words {
    flex: 1;
  }
  .buttons {
    margin: 0;
    gap: 2px;
  }
  .buttons button {
    padding: 6px;
  }
  strong {
    font-size: var(--font-size-title);
  }
}
</style>
