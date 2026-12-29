import { STORAGE_KEYS as keys } from '@/config/storage-keys'

export const gameDataKeys = {
  racingSave: keys.RACING_SAVE,
  racingSettings: keys.RACING_SETTINGS,
  racingConfig: keys.RACING_CONFIG,
  rhythmSettings: keys.RHYTHM_SETTINGS,
  rhythmScores: keys.RHYTHM_SCORES,
  survivorBestScore: keys.SURVIVOR_BEST_SCORE,
  survivorCodex: keys.SURVIVOR_CODEX,
  survivorSound: keys.SURVIVOR_SOUND,
}

// 音游一次性的选曲跳转信息不属于存档。
export const gameSaveKeys = [keys.GAME_CENTER_PROFILE, ...Object.values(gameDataKeys)]

export function isObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

export function isRhythmScore(value: unknown): value is {
  title: string
  songId: string
  score: number
  rank?: string
} {
  return isObject(value) && typeof value.title === 'string' && typeof value.songId === 'string' &&
    Number.isFinite(value.score) && (value.rank === undefined || typeof value.rank === 'string')
}

export function validGameEntry(key: string, value: unknown) {
  if (value === null) return gameSaveKeys.some((id) => key === id)
  switch (key) {
    case keys.GAME_CENTER_PROFILE:
      return isObject(value) && value.version === 2 && Array.isArray(value.results) &&
        Array.isArray(value.highScores) && isObject(value.launches) && isObject(value.dailyCompletions) &&
        isObject(value.streak) && isObject(value.ozaki) && Array.isArray(value.recent)
    case keys.SURVIVOR_BEST_SCORE:
      return typeof value === 'number' && Number.isFinite(value) && value >= 0
    case keys.SURVIVOR_CODEX:
      return Array.isArray(value) && value.every((id) => typeof id === 'string')
    case keys.SURVIVOR_SOUND:
      return typeof value === 'boolean'
    case keys.RHYTHM_SCORES:
      return Array.isArray(value) && value.every(isRhythmScore)
    default:
      return Object.values<string>(gameDataKeys).includes(key) && isObject(value)
  }
}

export function validGameData(values: unknown) {
  return isObject(values) && Object.entries(values).every(([key, value]) => validGameEntry(key, value))
}
