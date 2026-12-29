<script setup lang="ts">
import { computed, shallowRef } from 'vue'
import { loadGameProfile, saveGameProfile } from '@/apps/game-center/profile'
import { useGameBack } from '@/apps/game-center/useGameBack'
import Rapids from './Rapids.vue'
import type { Run } from './course'
import { bestTime, finishChapter } from './journey'

defineOptions({ name: 'OzakiApp' })

defineProps<{ startSurf?: boolean }>()
const goBack = useGameBack()
const profile = shallowRef(loadGameProfile())
const best = computed(() => bestTime(profile.value))

function save(run: Run, practice = false) {
  if (run.phase !== 'won') return
  const current = loadGameProfile()
  const next = finishChapter(current, run, practice)
  if (next !== current) profile.value = saveGameProfile(next)
}
</script>

<template>
  <Rapids :best="best" :progress="profile.ozaki" :scores="profile.highScores" :start-surf="startSurf"
    @finish="save" @practice-finish="save($event, true)" @exit="goBack" />
</template>
