<script setup lang="ts">
import { computed, watch, ref } from 'vue'
import {
  Play,
  Pause,
  Disc3,
  Shuffle,
  ChevronRight,
  Headphones,
  UserRound,
  Music2,
} from '@lucide/vue'
import { useMusicStore } from '@/stores/music'
import { useToast } from '@/composables/useToast'
import Skeleton from '@/components/common/Skeleton.vue'
import SongList from './SongList.vue'
const props = defineProps<{ mode: 'discover' | 'rank' | 'artists' | 'playlists' }>()
const emit = defineEmits<{ navigate: [page: 'artists' | 'playlists'] }>()
const music = useMusicStore()
const { addToast } = useToast()
const home = computed(() => props.mode === 'discover')
const resume = computed(() => music.activeSong || music.progress?.song || music.playHistory[0])
const position = computed(() =>
  music.activeSong ? music.currentTime : music.progress?.seconds || 0,
)
const artwork = computed(() => resume.value || music.newSongs[0] || music.personalizedPlaylists[0])
const playlists = computed(() =>
  home.value
    ? music.personalizedPlaylists.slice(0, 6)
    : props.mode === 'rank'
      ? music.topBoards
      : music.catPlaylists,
)
const busy = computed(() =>
  home.value
    ? music.isLoadingDiscover
    : props.mode === 'rank'
      ? music.isLoadingBoards
      : music.isLoadingCat,
)
const pending = ref('')
async function open(id: string) {
  pending.value = id
  if (await music.loadPlaylistTracks(id)) music.showPlaylist = true
  if (pending.value === id) pending.value = ''
}
function load() {
  if (home.value) music.fetchDiscover()
  if ((home.value || props.mode === 'artists') && !music.topArtists.length)
    music.fetchArtistList(music.activeArtistArea)
  if (props.mode === 'rank') music.fetchTopBoards()
  if (props.mode === 'playlists') {
    music.fetchPlaylistCats()
    music.fetchCatPlaylists(music.activeCat)
  }
}
watch(() => props.mode, load, { immediate: true })
async function random() {
  if (!(await music.playRandom())) addToast('warning', '暂无可播放歌曲')
}
function play() {
  if (music.activeSong || music.progress) music.togglePlay()
  else if (resume.value) music.playSong(resume.value)
  else random()
}
</script>
<template>
  <section v-if="home" class="hero">
    <div class="lead">
      <div class="eyebrow">
        <Headphones :size="16" />{{
          resume ? (music.isPlaying ? '正在播放' : '继续播放') : '发现音乐'
        }}
      </div>
      <h1>{{ resume?.name || '随心听' }}</h1>
      <div v-if="resume" class="byline">
        {{ resume.artists }}
        <span v-if="position"> · {{ music.formatDuration(position * 1000) }}</span>
      </div>
      <div class="actions">
        <button class="ms-pill primary" @click="play">
          <component :is="music.isPlaying ? Pause : Play" :size="15" fill="currentColor" />{{
            music.playbackError
              ? '重试'
              : music.isPlaying
                ? '暂停'
                : resume
                  ? '继续播放'
                  : '随机播放'
          }}
        </button>
        <button v-if="resume" class="ms-pill" @click="random"><Shuffle :size="15" />随心听</button>
      </div>
    </div>
    <div class="art">
      <div class="record"></div>
      <div class="sleeve">
        <Disc3 :size="48" /><img
          v-if="artwork?.coverUrl"
          :src="artwork.coverUrl + '?param=380y380'"
          alt=""
          @error="($event.target as HTMLImageElement).hidden = true"
        />
      </div>
    </div>
  </section>
  <template v-if="mode !== 'artists'">
    <div class="ms-head">
      <h2>{{ home ? '推荐歌单' : mode === 'rank' ? '排行榜' : '分类歌单' }}</h2>
      <button v-if="home" class="ms-pill" @click="emit('navigate', 'playlists')">
        全部分类<ChevronRight :size="14" />
      </button>
    </div>
    <div v-if="mode === 'playlists'" class="ms-head">
      <button
        v-for="cat in music.playlistCats"
        :key="cat"
        class="ms-pill"
        :class="{ active: music.activeCat === cat }"
        @click="music.fetchCatPlaylists(cat)"
      >
        {{ cat }}
      </button>
    </div>
    <div v-if="busy" class="ms-card-grid">
      <Skeleton v-for="i in 6" :key="i" width="100%" :height="126" />
    </div>
    <div v-else-if="playlists.length" class="ms-card-grid">
      <button
        v-for="pl in playlists"
        :key="pl.id"
        class="ms-card"
        :disabled="pending === pl.id"
        @click="open(pl.id)"
      >
        <div class="ms-card-cover">
          <Music2 :size="36" /><img
            v-if="pl.coverUrl"
            :src="pl.coverUrl + '?param=360y360'"
            alt=""
            loading="lazy"
            @error="($event.target as HTMLImageElement).hidden = true"
          />
          <span v-if="pl.trackCount" class="count">{{ pl.trackCount }} 首</span>
        </div>
        <div class="ms-card-name">{{ pending === pl.id ? '加载中…' : pl.name }}</div>
      </button>
    </div>
    <div v-else class="ms-empty">
      暂未获取到歌单 <button class="ms-pill" @click="load">重试</button>
    </div>
  </template>
  <SongList v-if="home && music.newSongs.length" preview title="热门歌曲" :songs="music.newSongs" />
  <template v-if="mode === 'artists' || home">
    <div class="ms-head">
      <h2>{{ home ? '推荐歌手' : '歌手' }}</h2>
      <button v-if="home" class="ms-pill" @click="emit('navigate', 'artists')">
        更多歌手<ChevronRight :size="14" />
      </button>
      <template v-else
        ><button
          v-for="c in music.artistCats"
          :key="c.key"
          class="ms-pill"
          :class="{ active: music.activeArtistArea === c.area }"
          @click="music.fetchArtistList(c.area)"
        >
          {{ c.key }}
        </button></template
      >
    </div>
    <div v-if="music.isLoadingArtists" class="ms-empty">加载中…</div>
    <div v-else-if="music.topArtists.length" class="ms-card-grid">
      <button
        v-for="a in music.topArtists.slice(0, home ? 6 : undefined)"
        :key="a.id"
        class="ms-card singer"
        @click="music.openArtist(a.id)"
      >
        <div class="ms-card-cover">
          <UserRound :size="28" /><img
            v-if="a.picUrl"
            :src="a.picUrl + '?param=300y300'"
            alt=""
            loading="lazy"
            @error="($event.target as HTMLImageElement).hidden = true"
          />
        </div>
        <div class="ms-card-name">{{ a.name }}</div>
      </button>
    </div>
    <div v-else class="ms-empty">暂无歌手 <button class="ms-pill" @click="load">重试</button></div>
  </template>
</template>
<style scoped>
.hero {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 14px;
  background: linear-gradient(
    110deg,
    var(--bg-card),
    var(--accent-bg) 56%,
    color-mix(in srgb, var(--accent) 28%, var(--bg-card))
  );
  border: 1px solid var(--border-light);
  border-radius: 22px;
  overflow: hidden;
  padding: 26px 8% 26px 4%;
}
.lead {
  min-width: 0;
  position: relative;
  z-index: 1;
}
.eyebrow,
.actions {
  display: flex;
  align-items: center;
  gap: 8px;
}
.eyebrow {
  font-size: var(--font-size-small);
  color: var(--accent-text);
  font-weight: 600;
}
.hero h1,
.byline {
  white-space: nowrap;
  text-overflow: ellipsis;
  overflow: hidden;
}
.hero h1 {
  font-size: clamp(24px, 3vw, 34px);
  margin: 12px 0 4px;
}
.byline {
  font-size: var(--font-size-body);
  color: var(--text-secondary);
}
.actions {
  margin-top: 18px;
}
.art {
  width: clamp(112px, 19vw, 222px);
  flex: none;
  position: relative;
  aspect-ratio: 1.42;
}
.sleeve,
.record {
  position: absolute;
  top: 0;
  height: 100%;
  aspect-ratio: 1;
  box-shadow: 0 9px 24px #1527592e;
}
.sleeve {
  display: grid;
  place-items: center;
  background: linear-gradient(145deg, #7484ed, #28306a);
  color: #fffb;
  overflow: hidden;
  border-radius: 10px;
  transform: rotate(-7deg);
}
.sleeve img {
  position: absolute;
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.record {
  right: 0;
  background:
    radial-gradient(circle, white 3%, #9275d3 4% 21%, transparent 22%),
    repeating-radial-gradient(#161723 0 2px, #303044 3px 4px);
  border-radius: 50%;
}
.count {
  position: absolute;
  bottom: 7px;
  right: 7px;
  background: #111827bf;
  font-size: var(--font-size-meta);
  padding: 2px 7px;
  border-radius: 8px;
  color: white;
}
.singer {
  text-align: center;
}
.singer .ms-card-cover {
  border-radius: 50%;
  margin: 0 9%;
}
@media (max-width: 560px) {
  .hero {
    padding: 18px;
  }
  .art {
    width: 28vw;
  }
  .actions {
    gap: 4px;
  }
  .actions .ms-pill {
    font-size: var(--font-size-meta);
    padding: 7px 9px;
  }
}
</style>
