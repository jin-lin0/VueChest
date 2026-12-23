<script setup lang="ts">
import { ref } from 'vue'
import { useMusicStore, type Album } from '@/stores'
import Skeleton from '@/components/common/Skeleton.vue'
import SongList from './SongList.vue'

defineOptions({ name: 'ArtistDetail' })

const music = useMusicStore()

const descExpanded = ref(false)

const albumYear = (album: Album): number => new Date(album.publishTime as number).getFullYear()
</script>

<template>
  <div class="artist-detail">
    <!-- 顶部返回栏 -->
    <div class="artist-bar">
      <button class="artist-back" @click="music.closeDetail()">←</button>
      <span class="artist-bar-title">歌手详情</span>
    </div>

    <!-- 加载中 -->
    <div v-if="music.isLoadingArtist && !music.currentArtist" class="ms-loading ms-skel">
      <Skeleton :width="200" :height="14" text />
      <Skeleton :width="160" :height="14" text />
    </div>

    <!-- 内容 -->
    <template v-else-if="music.currentArtist">
      <!-- 歌手头图区 -->
      <div class="artist-header">
        <div class="artist-avatar">
          <img
            v-if="music.currentArtist.picUrl"
            :src="music.currentArtist.picUrl + '?param=400y400'"
            :alt="music.currentArtist.name"
          />
          <div v-else class="ms-cover-ph round">♪</div>
        </div>
        <div class="artist-meta">
          <h1 class="artist-name">{{ music.currentArtist.name }}</h1>
          <div
            v-if="music.currentArtist.musicSize != null || music.currentArtist.albumSize != null"
            class="artist-stats"
          >
            <span v-if="music.currentArtist.musicSize != null"
              >{{ music.currentArtist.musicSize }} 首歌</span
            >
            <span
              v-if="music.currentArtist.musicSize != null && music.currentArtist.albumSize != null"
            >
              ·
            </span>
            <span v-if="music.currentArtist.albumSize != null"
              >{{ music.currentArtist.albumSize }} 张专辑</span
            >
          </div>
          <p
            v-if="music.currentArtist.briefDesc"
            class="artist-desc"
            :class="{ clamp: !descExpanded }"
          >
            {{ music.currentArtist.briefDesc }}
          </p>
          <button
            v-if="music.currentArtist.briefDesc"
            class="desc-toggle"
            @click="descExpanded = !descExpanded"
          >
            {{ descExpanded ? '收起' : '展开' }}
          </button>
        </div>
      </div>

      <!-- 热门歌曲 -->
      <div class="ms-section">
        <SongList
          v-if="music.artistHotSongs.length"
          :songs="music.artistHotSongs"
          title="热门歌曲"
        />
        <div v-else class="ms-empty">暂无热门歌曲</div>
      </div>

      <!-- 专辑 -->
      <div class="ms-section">
        <div class="ms-section-head">
          <div class="ms-section-title"><span class="ms-accent-bar"></span>专辑</div>
        </div>

        <div v-if="music.artistAlbums.length > 0" class="ms-card-grid">
          <button
            v-for="album in music.artistAlbums"
            :key="album.id"
            class="ms-card"
            @click="music.openAlbum(album.id)"
          >
            <div class="ms-card-cover">
              <img v-if="album.picUrl" :src="album.picUrl + '?param=300y300'" :alt="album.name" />
              <div v-else class="ms-cover-ph">♪</div>
            </div>
            <div class="ms-card-name">{{ album.name }}</div>
            <div v-if="album.publishTime" class="ms-card-sub">{{ albumYear(album) }} 年</div>
          </button>
        </div>
        <div v-else class="ms-empty">暂无专辑</div>
      </div>
    </template>

    <!-- 加载失败 / 无数据 -->
    <div v-else class="ms-empty">未找到歌手信息</div>
  </div>
</template>
