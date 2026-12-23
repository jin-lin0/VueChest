<script setup lang="ts">
import { ref } from 'vue'
import { useMusicStore } from '@/stores'
import Skeleton from '@/components/common/Skeleton.vue'
import SongList from './SongList.vue'

defineOptions({ name: 'AlbumDetail' })

const music = useMusicStore()

// 简介展开 / 收起
const descExpanded = ref(false)

// 返回：从歌手页进入则回到歌手页，否则关闭详情
const goBack = () => {
  if (music.currentArtist) {
    music.detailView = 'artist'
  } else {
    music.closeDetail()
  }
}

const onArtistClick = () => {
  const id = music.albumSongs[0]?.artistId || ''
  if (id) music.openArtist(id)
}

const formatPublishDate = (ms?: number): string => {
  if (!ms) return ''
  return new Date(ms).toLocaleDateString('zh-CN')
}
</script>

<template>
  <div class="album-detail">
    <!-- 顶部返回栏 -->
    <div class="ad-topbar">
      <button class="ad-back" @click="goBack">←</button>
      <span class="ad-topbar-title">{{ music.currentAlbum?.name }}</span>
    </div>

    <!-- 整页加载（loading 且无数据） -->
    <div v-if="music.isLoadingAlbum && !music.currentAlbum" class="ms-loading ms-skel">
      <Skeleton :width="200" :height="14" text />
      <Skeleton :width="160" :height="14" text />
    </div>

    <template v-else-if="music.currentAlbum">
      <!-- 专辑头部 -->
      <div class="ad-header">
        <img
          v-if="music.currentAlbum.picUrl"
          :src="music.currentAlbum.picUrl + '?param=400y400'"
          class="ad-cover"
          alt=""
        />
        <div v-else class="ad-cover ad-cover-ph">♪</div>

        <div class="ad-meta">
          <div class="ad-type">专辑</div>
          <h1 class="ad-name">{{ music.currentAlbum.name }}</h1>

          <div class="ad-artist-row">
            <span
              v-if="music.albumSongs[0]?.artistId"
              class="ms-link ad-artist"
              @click="onArtistClick"
              >{{ music.currentAlbum.artist || music.albumSongs[0]?.artists }}</span
            >
            <span v-else class="ad-artist">{{ music.currentAlbum.artist || '未知歌手' }}</span>
          </div>

          <div class="ad-info">
            <span v-if="music.currentAlbum.publishTime"
              >发行：{{ formatPublishDate(music.currentAlbum.publishTime) }}</span
            >
            <span v-if="music.currentAlbum.size != null"> · {{ music.currentAlbum.size }} 首</span>
            <span v-if="music.currentAlbum.company"> · {{ music.currentAlbum.company }}</span>
          </div>

          <!-- 简介 -->
          <div v-if="music.currentAlbum.description" class="ad-desc">
            <p class="ad-desc-text" :class="{ collapsed: !descExpanded }">
              {{ music.currentAlbum.description }}
            </p>
            <button class="ad-desc-toggle" @click="descExpanded = !descExpanded">
              {{ descExpanded ? '收起' : '展开' }}
            </button>
          </div>
        </div>
      </div>

      <!-- 曲目列表 -->
      <div class="ms-section">
        <SongList v-if="music.albumSongs.length" :songs="music.albumSongs" title="曲目" />
        <div v-else class="ms-empty">暂无曲目</div>
      </div>
    </template>

    <div v-else class="ms-empty">未找到专辑信息</div>
  </div>
</template>
