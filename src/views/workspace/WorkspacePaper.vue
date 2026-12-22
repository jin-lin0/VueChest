<script setup lang="ts">
import { computed } from 'vue'
import type { HomeBackground } from '@/lib/workspace-appearance'
import { scenery } from './appearance'

const props = defineProps<{ background: HomeBackground; photo?: string }>()
const fill = computed(() => {
  const { preset, color } = props.background
  if (preset === 'photo' || preset === 'default') return 'none'
  return preset === 'solid' ? color : scenery[preset][1]
})
</script>

<template>
  <span
    class="workspace-paper"
    aria-hidden="true"
    :style="{
      '--wallpaper-intensity': background.intensity / 100,
      '--wallpaper-blur': background.blur + 'px',
    }"
  >
    <!-- 图片只在换图时更新，避免把整张图片作为 CSS 变量传给所有卡片。 -->
    <img
      v-if="background.preset === 'photo' && photo"
      class="workspace-paper-source"
      :src="photo"
      :style="{ objectPosition: 'center ' + background.position }"
      alt=""
      draggable="false"
    />
    <span v-else class="workspace-paper-source" :style="{ background: fill }"></span>
  </span>
</template>
