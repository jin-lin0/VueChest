import { computed, reactive } from 'vue'
import {
  DEFAULT_RACE_CONFIG,
  MODE_LABELS,
  normalizeRaceConfig,
  type RaceConfig,
  type RaceMode,
} from '../game'

export function availableModes(players: RaceConfig['localPlayers']): RaceMode[] {
  return players === 2 ? ['quick', 'item-battle'] : (Object.keys(MODE_LABELS) as RaceMode[])
}

// 同一轮选车和比赛中，分别记住每种玩法的参数。固定圈数、固定赛程等不会覆盖原来的自由选择。
export function useRaceSelection(initial: RaceConfig) {
  const config = reactive(normalizeRaceConfig({ ...initial }))
  const drafts = new Map<string, RaceConfig>()
  const lastMode = new Map<number, RaceMode>()
  const key = (players: number, mode: RaceMode) => players + '/' + mode

  function select(patch: Partial<RaceConfig>) {
    const { localPlayers, mode } = config
    const players = patch.localPlayers ?? localPlayers
    const modes = availableModes(players)
    const nextMode =
      patch.mode ?? (players === localPlayers ? mode : (lastMode.get(players) ?? mode))
    const next = modes.includes(nextMode) ? nextMode : 'quick'
    drafts.set(key(localPlayers, mode), { ...config })
    lastMode.set(localPlayers, mode)
    const base = drafts.get(key(players, next)) ?? {
      ...DEFAULT_RACE_CONFIG,
      trackId: config.trackId,
      difficulty: config.difficulty,
    }
    Object.assign(
      config,
      normalizeRaceConfig({ ...base, ...patch, mode: next, localPlayers: players }),
    )
  }

  const gameMode = computed({
    get: () => (config.localPlayers === 2 ? ('multi' as const) : ('single' as const)),
    set: (mode: 'single' | 'multi') => select({ localPlayers: mode === 'multi' ? 2 : 1 }),
  })
  return { config, select, gameMode }
}
