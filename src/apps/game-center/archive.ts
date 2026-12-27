import { getStorage, setStorage } from '@/lib/storage'
import { STORAGE_KEYS } from '@/config/storage-keys'
import {
  loadGameProfile,
  normalizeGameProfile,
  saveGameProfile,
  type GameCenterProfile,
} from './profile'

export interface GameArchive {
  version: 2
  exportedAt: string
  profile: GameCenterProfile
  gameData: {
    racingSave: unknown
    racingSettings: unknown
    racingConfig: unknown
    rhythmSettings: unknown
    survivorBestScore: number
    survivorCodex: string[]
    survivorSound: boolean
  }
}

export function exportGameArchive(): GameArchive {
  return {
    version: 2,
    exportedAt: new Date().toISOString(),
    profile: loadGameProfile(),
    gameData: {
      racingSave: getStorage<unknown>(STORAGE_KEYS.RACING_SAVE),
      racingSettings: getStorage<unknown>(STORAGE_KEYS.RACING_SETTINGS),
      racingConfig: getStorage<unknown>(STORAGE_KEYS.RACING_CONFIG),
      rhythmSettings: getStorage<unknown>(STORAGE_KEYS.RHYTHM_SETTINGS),
      survivorBestScore: getStorage<number>(STORAGE_KEYS.SURVIVOR_BEST_SCORE, 0) || 0,
      survivorCodex: getStorage<string[]>(STORAGE_KEYS.SURVIVOR_CODEX, []) || [],
      survivorSound: getStorage<boolean>(STORAGE_KEYS.SURVIVOR_SOUND, true) !== false,
    },
  }
}

export function importGameArchive(value: unknown) {
  if (!value || typeof value !== 'object' || (value as GameArchive).version !== 2)
    throw new Error('游戏存档格式不正确')
  const archive = value as GameArchive
  const gameData = archive.gameData
  if (!gameData || typeof gameData !== 'object') throw new Error('游戏存档数据不完整')
  saveGameProfile(normalizeGameProfile(archive.profile))
  for (const [key, item] of [
    [STORAGE_KEYS.RACING_SAVE, gameData.racingSave],
    [STORAGE_KEYS.RACING_SETTINGS, gameData.racingSettings],
    [STORAGE_KEYS.RACING_CONFIG, gameData.racingConfig],
    [STORAGE_KEYS.RHYTHM_SETTINGS, gameData.rhythmSettings],
  ] as const) {
    if (item && typeof item === 'object') setStorage(key, item)
  }
  if (Number.isFinite(gameData.survivorBestScore)) {
    setStorage(STORAGE_KEYS.SURVIVOR_BEST_SCORE, Math.max(0, gameData.survivorBestScore))
  }
  if (Array.isArray(gameData.survivorCodex)) {
    setStorage(
      STORAGE_KEYS.SURVIVOR_CODEX,
      gameData.survivorCodex.filter((id) => typeof id === 'string'),
    )
  }
  if (typeof gameData.survivorSound === 'boolean') {
    setStorage(STORAGE_KEYS.SURVIVOR_SOUND, gameData.survivorSound)
  }
}
