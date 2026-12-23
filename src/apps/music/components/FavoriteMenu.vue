<script setup lang="ts">
import { Heart, FolderPlus, Check, Plus, Trash2 } from '@lucide/vue'
import { useConfirm } from '@/composables/useConfirm'
import Modal from '@/components/common/Modal.vue'
import { ref, computed } from 'vue'
import { useMusicStore, type Song } from '@/stores/music'
import { useAuthStore } from '@/stores/auth'

const props = defineProps<{ song: Song }>()

const { confirm } = useConfirm()
const music = useMusicStore()
const auth = useAuthStore()

const open = ref(false)
const newGroupName = ref('')

const liked = computed(() => music.isFavoriteSong(props.song.id))

function onHeart(e: Event) {
  e.stopPropagation()
  music.toggleFavoriteSong(props.song)
}

function toggleOpen(e: Event) {
  e.stopPropagation()
  open.value = true
  void music.ensureFavoriteGroupsLoaded()
}

async function toggleGroup(groupId: number, inGroup: boolean) {
  if (inGroup) {
    await music.removeFromGroup(props.song.id, groupId)
  } else {
    await music.addToGroup(props.song, groupId)
  }
}

async function createAndAdd() {
  const name = newGroupName.value.trim()
  if (!name) return
  const group = await music.createFavoriteGroup(name)
  newGroupName.value = ''
  if (group) {
    await music.addToGroup(props.song, group.id)
  }
}

async function removeGroup(groupId: number, e: Event) {
  e.stopPropagation()
  if (await confirm('删除这个收藏分组？')) await music.deleteFavoriteGroup(groupId)
}
</script>

<template>
  <span class="fav-menu" @click.stop>
    <button
      class="ms-icon"
      :class="{ liked }"
      :title="liked ? '取消收藏' : '收藏到我的喜欢'"
      :aria-pressed="liked"
      @click="onHeart"
    >
      <Heart :size="17" :fill="liked ? 'currentColor' : 'none'" />
    </button>
    <button class="ms-icon" v-if="auth.isAuthenticated" title="收藏到分组" @click="toggleOpen">
      <FolderPlus :size="17" />
    </button>
    <Modal v-if="open" v-model:open="open" title="收藏到分组" :width="360" :icon="FolderPlus">
      <div v-for="g in music.favoriteGroups" :key="g.id" class="group">
        <button
          class="pick"
          :aria-pressed="music.isInGroup(song.id, g.id)"
          @click="toggleGroup(g.id, music.isInGroup(song.id, g.id))"
        >
          {{ g.name }}<Check v-if="music.isInGroup(song.id, g.id)" :size="16" />
        </button>
        <button
          v-if="!g.isDefault"
          class="ms-icon"
          aria-label="删除分组"
          @click="removeGroup(g.id, $event)"
        >
          <Trash2 :size="15" />
        </button>
      </div>
      <form class="group" @submit.prevent="createAndAdd">
        <input
          v-model="newGroupName"
          maxlength="20"
          placeholder="新建分组"
          aria-label="分组名称"
        /><button class="ms-icon" aria-label="新建并收藏"><Plus :size="17" /></button>
      </form> </Modal
  ></span>
</template>
<style scoped>
.fav-menu,
.group,
.pick {
  display: flex;
  align-items: center;
}
.liked {
  color: var(--danger-text, #cf3658);
}
.pick,
input {
  background: var(--bg-subtle);
  border: 0;
  border-radius: 8px;
  color: var(--text-primary);
  padding: 10px;
  flex: 1;
  justify-content: space-between;
  cursor: pointer;
}
input {
  cursor: text;
}
.pick[aria-pressed='true'] {
  color: var(--accent-text);
  background: var(--accent-bg);
}
.group {
  gap: 10px;
  margin: 6px 0;
}
</style>
