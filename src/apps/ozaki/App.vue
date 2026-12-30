<script setup lang="ts">
import { computed, shallowRef } from 'vue'
import { DEFAULT_GAME_PROFILE, loadGameProfile, saveGameProfile } from '@/apps/game-center/profile'
import { useGameBack } from '@/apps/game-center/useGameBack'
import Rapids from './Rapids.vue'
import type { Run } from './course'
import { bestTime, finishChapter } from './journey'

defineOptions({ name: 'OzakiApp' })

const props = defineProps<{ startSurf?: boolean; resume?: boolean }>()
const entry = computed(() => props.startSurf ? 'surf' : props.resume ? 'resume' : 'start')
const goBack = useGameBack()
const profile = shallowRef(loadGameProfile())
const best = computed(() => bestTime(profile.value))

function save(run: Run, mode: 'journey' | 'practice' | 'restart' = 'journey') {
  if (run.phase !== 'won') return
  const current = loadGameProfile()
  // 重开时只在第一项过关后替换进度，保留其他成绩和游戏记录。
  const base = mode === 'restart' ? { ...current, ozaki: DEFAULT_GAME_PROFILE.ozaki } : current
  const next = finishChapter(base, run, mode === 'practice')
  if (next !== base) profile.value = saveGameProfile(next)
}
</script>

<template>
  <Rapids :key="entry"
    :best="best" :progress="profile.ozaki" :scores="profile.highScores"
    :start-surf="entry === 'surf'" :from-start="entry !== 'resume'"
    @finish="save" @practice-finish="save($event, 'practice')" @exit="goBack" />
</template>
