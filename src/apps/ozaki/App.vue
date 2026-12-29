<script setup lang="ts">
import { computed, shallowRef } from 'vue'
import { loadGameProfile, saveGameProfile } from '@/apps/game-center/profile'
import { useGameBack } from '@/apps/game-center/useGameBack'
import Rapids from './Rapids.vue'
import type { Run } from './course'
import { bestTime, finishChapter } from './journey'

defineOptions({ name: 'OzakiApp' })

const goBack = useGameBack()
const profile = shallowRef(loadGameProfile())
const best = computed(() => bestTime(profile.value))

function save(run: Run) {
  if (run.phase !== 'won') return
  const current = loadGameProfile()
  const next = finishChapter(current, run)
  if (next !== current) profile.value = saveGameProfile(next)
}
</script>

<template>
  <Rapids :best="best" :progress="profile.ozaki" @finish="save" @exit="goBack" />
</template>
