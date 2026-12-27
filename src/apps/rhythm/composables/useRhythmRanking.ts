import { computed, onScopeDispose, ref, shallowRef, watch, type Ref } from 'vue'
import { useLatestRequest } from '@/composables/useLatestRequest'
import { useToast } from '@/composables/useToast'
import type { RhythmScoreRecord } from '../core/library'
import {
  fetchRanking,
  localRanking,
  submitPlay,
  type PlayCounts,
  type RankingMode,
  type RankingRow,
} from '../core/ranking'

export function useRhythmRanking(scores: Ref<RhythmScoreRecord[]>) {
  const mode = ref<RankingMode>('plays')
  const online = shallowRef<RankingRow[]>([])
  const rows = computed(() => (mode.value === 'local' ? localRanking(scores.value) : online.value))
  const loading = ref(false)
  const failed = ref(false)
  const pending = useLatestRequest()
  const { addToast } = useToast()
  let disposed = false
  onScopeDispose(() => {
    disposed = true
  })

  async function refresh() {
    failed.value = false
    pending.cancel()
    if (mode.value === 'local') {
      loading.value = false
      return
    }
    const request = pending.start()
    loading.value = true
    try {
      const data = await fetchRanking(mode.value, request.signal)
      if (request.isCurrent()) online.value = data
    } catch {
      if (request.isCurrent()) failed.value = true
    } finally {
      if (request.isCurrent()) loading.value = false
      request.finish()
    }
  }
  watch(
    mode,
    () => {
      online.value = []
      void refresh()
    },
    { immediate: true },
  )

  async function publish(record: RhythmScoreRecord, total: number, counts: PlayCounts) {
    if (!record.source || !record.score) return
    try {
      await submitPlay(record.id, record.source.id, total, counts)
      if (!disposed) await refresh()
    } catch {
      if (!disposed) addToast('warning', '全站榜提交失败，成绩已保存在本机')
    }
  }
  return { mode, rows, loading, failed, refresh, publish }
}
