<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { AudioLines, ListEnd, Play, Pause, ListChecks, Music2, X } from '@lucide/vue'
import { useMusicStore, type Song } from '@/stores/music'
import { useAuthStore } from '@/stores/auth'
import CustomSelect from '@/components/common/CustomSelect.vue'
import './music-shared.css'
import FavoriteMenu from './FavoriteMenu.vue'
const emit = defineEmits<{ done: [] }>()
const props = defineProps<{
  queue?: boolean
  preview?: boolean
  songs: Song[]
  history?: boolean
  groupId?: number
  title?: string
}>()
const music = useMusicStore()
const auth = useAuthStore()
const expanded = ref(false)
const selecting = ref(props.queue)
const visible = computed(() =>
  props.preview && !expanded.value && !selecting.value ? props.songs.slice(0, 8) : props.songs,
)
const checked = ref<string[]>([])
const busy = ref(false)
const target = ref<string | number | null>(
  music.favoriteGroups.find((g) => g.isDefault)?.id ?? null,
)
const options = computed(() => music.favoriteGroups.map((g) => ({ label: g.name, value: g.id })))
const chosen = computed(() => {
  const ids = new Set(checked.value)
  return props.songs.filter((s) => ids.has(s.id))
})
function toggleBatch() {
  if (props.queue) {
    emit('done')
    return
  }
  selecting.value = !selecting.value
  checked.value = []
  target.value = music.favoriteGroups.find((g) => g.isDefault)?.id ?? null
}
watch([() => auth.user?.id, () => props.groupId, () => music.searchQuery], () => {
  if (selecting.value) toggleBatch()
})
function activate(song: Song) {
  if (selecting.value) {
    if (checked.value.includes(song.id))
      checked.value = checked.value.filter((id) => id !== song.id)
    else checked.value.push(song.id)
  } else if (music.activeSong?.id === song.id) music.togglePlay()
  else music.playSong(song, props.songs)
}
async function update(action: 'queue' | 'remove' | 'save') {
  if (!chosen.value.length || busy.value) return
  busy.value = true
  try {
    if (action === 'queue') music.appendSongs(chosen.value)
    else if (action === 'remove' && props.queue)
      music.removeFromQueue(chosen.value.map((s) => s.id))
    else if (action === 'remove' && props.history)
      music.removeHistory(chosen.value.map((s) => s.id))
    else if (
      !(await music.changeSongs(
        chosen.value,
        action === 'remove',
        action === 'remove' ? props.groupId || undefined : Number(target.value) || undefined,
      ))
    )
      return
    if (selecting.value) toggleBatch()
  } finally {
    busy.value = false
  }
}
function focus(event: KeyboardEvent, direction: number) {
  const el = event.currentTarget as HTMLElement
  const neighbor = direction === 1 ? el.nextElementSibling : el.previousElementSibling
  if (neighbor instanceof HTMLElement) neighbor.focus()
}
</script>
<template>
  <section class="tracks" :class="{ compact: queue }">
    <div class="ms-head">
      <h2 v-if="title">{{ title }}</h2>
      <template v-if="!selecting">
        <button class="ms-pill" @click="music.playSong(songs[0], songs)">
          <Play :size="14" fill="currentColor" />播放全部 <span>{{ songs.length }}</span>
        </button>
        <button class="ms-pill" @click="toggleBatch"><ListChecks :size="16" />多选</button>
        <button v-if="history" class="ms-pill" @click="music.clearPlayHistory()">清空记录</button>
      </template>
      <template v-else>
        <button
          class="ms-pill"
          @click="checked = chosen.length === songs.length ? [] : songs.map((s) => s.id)"
        >
          {{ chosen.length === songs.length ? '取消全选' : '全选' }} {{ chosen.length }}
        </button>
        <CustomSelect
          v-if="options.length > 1"
          v-model="target"
          :options="options"
          aria-label="收藏分组"
          width="122px"
        />
        <button class="ms-pill" :disabled="busy || !chosen.length" @click="update('save')">
          收藏
        </button>
        <button
          class="ms-pill"
          :disabled="busy || !chosen.length"
          v-if="!queue"
          @click="update('queue')"
        >
          加入队列
        </button>
        <button
          v-if="queue || history || groupId != null"
          class="ms-pill"
          :disabled="busy || !chosen.length"
          @click="update('remove')"
        >
          移除
        </button>
        <button class="ms-pill" :disabled="busy" @click="toggleBatch">取消</button>
      </template>
    </div>
    <div class="rows">
      <div
        v-for="(s, i) in visible"
        :key="s.id"
        class="row"
        :class="{
          active: s.id === music.activeSong?.id,
          chosen: selecting && checked.includes(s.id),
        }"
        role="button"
        :aria-label="s.name + ' ' + s.artists"
        tabindex="0"
        @keydown.up.self.prevent="focus($event, -1)"
        @keydown.down.self.prevent="focus($event, 1)"
        @keydown.enter.self.prevent="activate(s)"
        @keydown.space.self.prevent="activate(s)"
        @click="activate(s)"
      >
        <input
          v-if="selecting"
          type="checkbox"
          v-model="checked"
          :value="s.id"
          :aria-label="'选择' + s.name"
          @click.stop
        />
        <span v-else class="order"
          ><AudioLines
            v-if="music.isPlaying && s.id === music.activeSong?.id"
            :size="16"
          /><template v-else>{{ String(i + 1).padStart(2, '0') }}</template></span
        >
        <div class="cover">
          <Music2 :size="18" /><img
            v-if="s.coverUrl"
            :src="s.coverUrl + '?param=100y100'"
            loading="lazy"
            alt=""
            @error="($event.target as HTMLImageElement).hidden = true"
          /><component
            class="hover"
            :is="s.id === music.activeSong?.id && music.isPlaying ? Pause : Play"
            :size="18"
            fill="currentColor"
          />
        </div>
        <div class="track">
          <div class="name">
            <strong>{{ s.name }}</strong
            ><small v-if="s.sq">SQ</small><small v-if="s.fee === 1">VIP</small
            ><small v-if="s.mvId">MV</small>
          </div>
          <button
            v-if="s.artistId && !selecting"
            class="artist"
            @click.stop="music.openArtist(s.artistId)"
          >
            {{ s.artists }}</button
          ><span v-else class="artist">{{ s.artists }}</span>
        </div>
        <button
          v-if="s.albumId && !selecting"
          class="album"
          @click.stop="music.openAlbum(s.albumId)"
        >
          {{ s.album }}</button
        ><span v-else class="album">{{ s.album }}</span>
        <span class="length">{{ s.duration ? music.formatDuration(s.duration) : '—' }}</span>
        <template v-if="!selecting">
          <button
            class="ms-icon"
            title="下一首播放"
            :disabled="music.activeSong?.id === s.id"
            @click.stop="music.queueNext(s)"
          >
            <ListEnd :size="17" />
          </button>
          <FavoriteMenu :song="s" />
          <button
            v-if="history"
            class="ms-icon"
            title="移除播放记录"
            @click.stop="music.removePlayHistoryItem(s.id)"
          >
            <X :size="16" />
          </button>
        </template>
      </div>
    </div>
    <button
      v-if="preview && !selecting && songs.length > 8"
      class="ms-pill expand"
      @click="expanded = !expanded"
    >
      {{ expanded ? '收起歌曲' : '查看全部 ' + songs.length + ' 首' }}
    </button>
  </section>
</template>
<style scoped>
.expand {
  display: flex;
  margin: 12px auto 0;
}
.compact .album,
.compact .length {
  display: none;
}
.compact .ms-head {
  margin: 8px;
}
.compact .rows {
  border: none;
  padding: 0;
}
.rows {
  padding: 5px;
  background: var(--bg-card);
  border: 1px solid var(--border-light);
  border-radius: 16px;
}
.row,
.name {
  display: flex;
  align-items: center;
  gap: 9px;
  min-width: 0;
}
.row {
  padding: 9px 10px;
  border-radius: 11px;
  cursor: pointer;
  font-size: var(--font-size-body);
}
.row:hover {
  background: var(--bg-hover);
}
.row.active,
.row.chosen {
  background: var(--accent-bg);
  color: var(--accent-text);
}
.row input,
.order {
  width: 24px;
  text-align: center;
  accent-color: var(--accent);
  margin: 0;
  font-size: var(--font-size-meta);
}
.cover {
  display: grid;
  place-items: center;
  width: 41px;
  height: 41px;
  position: relative;
  overflow: hidden;
  flex: none;
  border-radius: 8px;
  background: var(--bg-subtle);
}
.cover img,
.hover {
  position: absolute;
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.hover {
  display: none;
  padding: 11px;
  background: #0006;
  color: white;
  box-sizing: border-box;
}
.row:hover .hover,
.row:focus-visible .hover {
  display: block;
}
.track {
  min-width: 0;
  flex: 1;
}
strong,
.artist,
.album {
  white-space: nowrap;
  text-overflow: ellipsis;
  overflow: hidden;
  display: block;
  max-width: 100%;
}
.artist,
.album,
.length,
.order {
  color: var(--text-muted);
  font-size: var(--font-size-meta);
}
.album {
  flex: 0.7;
  text-align: left;
  font-size: var(--font-size-small);
}
button.artist,
button.album {
  background: none;
  border: 0;
  padding: 0;
  cursor: pointer;
}
button.artist:hover,
button.album:hover {
  color: var(--accent-text);
  text-decoration: underline;
}
.artist {
  margin-top: 4px;
}
small {
  font-size: var(--font-size-caption);
  border-radius: 4px;
  border: 1px solid var(--accent-light);
  padding: 0 3px;
  color: var(--accent-text);
}
.length {
  width: 48px;
  font-variant-numeric: tabular-nums;
}
@media (max-width: 800px) {
  .album,
  .length,
  .order {
    display: none;
  }
  .row {
    gap: 4px;
    padding: 9px 4px;
  }
  .cover {
    margin-right: 5px;
  }
  .name {
    gap: 4px;
  }
  small:not(:last-child) {
    display: none;
  }
}
</style>
