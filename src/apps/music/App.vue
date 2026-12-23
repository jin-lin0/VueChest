<script setup lang="ts">
import { ref, computed, watch, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { useMusicStore, type FavoriteGroup } from '@/stores'
import { useAuthStore } from '@/stores/auth'
import DiscoverPanel from './components/DiscoverPanel.vue'
import SearchPanel from './components/SearchPanel.vue'
import ArtistDetail from './components/ArtistDetail.vue'
import AlbumDetail from './components/AlbumDetail.vue'
import SongList from './components/SongList.vue'
import {
  ArrowLeft,
  Compass,
  ChartNoAxesColumn,
  MicVocal,
  Heart,
  History,
  ListMusic,
  Library,
  Headphones,
} from '@lucide/vue'

defineOptions({ name: 'MusicView' })

const router = useRouter()
const music = useMusicStore()
const auth = useAuthStore()

const goBack = () => router.push('/')

const tabs = [
  { key: 'discover', label: '发现音乐', icon: Compass },
  { key: 'rank', label: '排行榜', icon: ChartNoAxesColumn },
  { key: 'artists', label: '歌手', icon: MicVocal },
  { key: 'playlists', label: '分类歌单', icon: Library },
  { key: 'favorites', label: '我的收藏', icon: Heart },
  { key: 'history', label: '最近播放', icon: History },
] as const
type Tab = (typeof tabs)[number]['key'] | 'search'
const activeTab = ref<Tab>('discover')
const content = ref<HTMLElement>()
const search = ref<InstanceType<typeof SearchPanel>>()
function open(tab: Tab) {
  music.closeDetail()
  if (tab !== 'search') search.value?.reset()
  if (tab === 'favorites') void openFavoritesTab()
  else activeTab.value = tab
}
watch([activeTab, () => music.detailView, () => music.searchQuery], () => {
  if (content.value) content.value.scrollTop = 0
})

// ===== 收藏分组展示 =====
const activeGroupId = ref<number | null>(null)

// 未登录时退化为本地“我的喜欢”；登录后展示服务端分组
const displayGroups = computed<FavoriteGroup[]>(() => {
  if (auth.isAuthenticated && music.groupsLoaded) {
    return music.favoriteGroups
  }
  return [{ id: 0, name: '我的喜欢', isDefault: true, songs: music.favorites }]
})

const currentGroup = computed<FavoriteGroup | null>(() => {
  const list = displayGroups.value
  return list.find((g) => g.id === activeGroupId.value) || list[0] || null
})

// 进入收藏页时重试此前失败的分组加载。
const openFavoritesTab = async () => {
  activeTab.value = 'favorites'
  if (auth.isAuthenticated) await music.ensureFavoriteGroupsLoaded()
}

// 登录态变化时重新水合收藏分组
watch([() => auth.token, () => auth.user?.id], async () => {
  activeGroupId.value = null
  if (auth.isAuthenticated) await music.loadFavoriteGroups()
})

onMounted(async () => {
  if (auth.isAuthenticated) await music.loadFavoriteGroups()
})
</script>
<template>
  <div class="music-page">
    <header class="top">
      <div class="brand">
        <button class="ms-icon" aria-label="返回首页" @click="goBack">
          <ArrowLeft :size="19" /></button
        ><Headphones class="mark" :size="21" /><strong>音乐播放</strong>
      </div>
      <SearchPanel
        ref="search"
        @search="open('search')"
        @clear="activeTab === 'search' && open('discover')"
      />
      <button class="ms-pill queue" aria-label="播放队列" @click="music.showPlaylist = true">
        <ListMusic :size="18" /><span>播放队列</span>{{ music.playlist.length }}
      </button>
    </header>
    <div class="layout">
      <nav aria-label="音乐导航">
        <button
          v-for="tab in tabs"
          :key="tab.key"
          :class="{ active: activeTab === tab.key && music.detailView === 'none' }"
          @click="open(tab.key)"
        >
          <component :is="tab.icon" :size="18" />{{ tab.label
          }}<small v-if="tab.key === 'favorites'">{{ music.favorites.length }}</small>
        </button>
      </nav>
      <main ref="content" class="vc-scrollbar">
        <div class="inner">
          <div v-show="music.detailView === 'none'">
            <template v-if="activeTab === 'search'">
              <h1>
                搜索结果 <span>{{ music.searchQuery }}</span>
              </h1>
              <div v-if="music.isSearching" class="ms-empty">搜索中…</div>
              <div v-else-if="music.searchFailed" class="ms-empty">
                搜索失败
                <button class="ms-pill" @click="music.searchSongs(music.searchQuery)">重试</button>
              </div>
              <SongList v-else-if="music.searchResults.length" :songs="music.searchResults" />
              <div v-else class="ms-empty">未找到歌曲</div>
            </template>
            <template v-else-if="activeTab === 'favorites'">
              <h1>我的收藏</h1>
              <div v-if="displayGroups.length > 1" class="ms-head">
                <button
                  v-for="g in displayGroups"
                  :key="g.id"
                  class="ms-pill"
                  :class="{ active: currentGroup?.id === g.id }"
                  @click="activeGroupId = g.id"
                >
                  {{ g.name }} {{ g.songs.length }}
                </button>
              </div>
              <SongList
                v-if="currentGroup?.songs.length"
                :key="currentGroup.id"
                :songs="currentGroup.songs"
                :group-id="currentGroup.id"
              />
              <div v-else class="ms-empty">
                {{ music.isSyncingFavorites ? '同步中…' : '还没有收藏的歌曲' }}
              </div>
            </template>
            <template v-else-if="activeTab === 'history'">
              <h1>最近播放</h1>
              <SongList v-if="music.playHistory.length" :songs="music.playHistory" history />
              <div v-else class="ms-empty">暂无播放记录</div>
            </template>
            <DiscoverPanel v-else :mode="activeTab" @navigate="open" />
          </div>
          <ArtistDetail v-if="music.detailView === 'artist'" :key="music.currentArtist?.id" />
          <AlbumDetail v-if="music.detailView === 'album'" :key="music.currentAlbum?.id" />
        </div>
      </main>
    </div>
  </div>
</template>
<style scoped>
.music-page {
  display: flex;
  flex-direction: column;
  height: 100%;
  background: var(--bg-page);
  color: var(--text-primary);
  --rail: 202px;
}
.top,
.brand,
.layout,
nav,
nav button {
  display: flex;
  align-items: center;
}
.top {
  gap: 20px;
  background: var(--bg-card);
  padding: 14px 24px 14px 0;
  border-bottom: 1px solid var(--border-light);
  z-index: 4;
}
.brand {
  width: var(--rail);
  box-sizing: border-box;
  gap: 9px;
  padding-left: 16px;
  font-size: var(--font-size-title);
}
.mark {
  color: var(--accent-text);
}
.queue {
  margin-left: auto;
}
.layout {
  min-height: 0;
  flex: 1;
  align-items: stretch;
}
nav {
  background: var(--bg-card);
  border-right: 1px solid var(--border-light);
  width: var(--rail);
  box-sizing: border-box;
  align-items: stretch;
  flex-direction: column;
  gap: 5px;
  padding: 24px 14px;
  overflow: auto;
}
nav button {
  cursor: pointer;
  color: var(--text-secondary);
  background: none;
  border: 0;
  padding: 13px 16px;
  gap: 12px;
  border-radius: 12px;
  font-size: var(--font-size-body);
  white-space: nowrap;
}
nav button:nth-child(5) {
  margin-top: 22px;
}
nav button:hover {
  background: var(--bg-hover);
}
nav button.active {
  font-weight: 650;
  background: var(--accent-bg);
  color: var(--accent-text);
}
nav small {
  margin-left: auto;
}
main {
  min-width: 0;
  flex: 1;
  overflow: auto;
  overscroll-behavior: contain;
}
.inner {
  max-width: 1160px;
  margin: 0 auto;
  padding: 26px clamp(20px, 3vw, 54px) 60px;
}
h1 span {
  font-size: var(--font-size-title);
  font-weight: 400;
  color: var(--text-muted);
  overflow-wrap: anywhere;
}
@media (max-width: 820px) {
  .layout,
  nav {
    flex-direction: column;
  }
  nav {
    flex: none;
    flex-direction: row;
    width: auto;
    padding: 6px 12px 10px;
    gap: 3px;
    scrollbar-width: none;
    border: 0;
  }
  nav button {
    padding: 9px 11px;
    gap: 6px;
    font-size: var(--font-size-small);
  }
  nav button:nth-child(5) {
    margin: 0;
  }
  .top {
    gap: 9px;
    padding: 12px;
    border: none;
  }
  .brand {
    padding: 0;
    width: auto;
  }
  .brand strong,
  .mark,
  nav small,
  .queue span {
    display: none;
  }
  .inner {
    padding: 16px 14px 36px;
  }
}
@media (max-width: 580px) {
  nav {
    justify-content: space-between;
    padding: 6px 8px 10px;
    gap: 1px;
  }
  nav button {
    font-size: var(--font-size-small);
    padding: 9px 7px;
  }
  nav button svg {
    display: none;
  }
}
</style>
