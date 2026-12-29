import { getStorage } from '@/lib/storage'
import { makeBackup, parseBackup, replaceFromBackup, type Backup } from '@/lib/data-backup'
import { STORAGE_KEYS } from '@/config/storage-keys'
import { loadGameProfile, normalizeGameProfile, type GameCenterProfile } from './profile'
import { gameDataKeys, isObject, validGameEntry } from './saveData'

const profileKey = STORAGE_KEYS.GAME_CENTER_PROFILE

export interface GameArchive {
  version: 2
  exportedAt: string
  profile: GameCenterProfile | null
  gameData: Record<keyof typeof gameDataKeys, unknown>
  skipped?: string[]
}

export function exportGameArchive(): GameArchive {
  const skipped: string[] = []
  function read(key: string) {
    const value = getStorage(key)
    if (validGameEntry(key, value)) return value
    skipped.push(key)
    return null
  }
  const raw = read(profileKey)
  const gameData = Object.fromEntries(
    Object.entries(gameDataKeys).map(([name, key]) => [name, read(key)]),
  ) as GameArchive['gameData']
  if (!raw && Object.values(gameData).every((value) => value === null))
    throw new Error('没有可用的游戏存档')
  return {
    version: 2,
    exportedAt: new Date().toISOString(),
    profile: skipped.includes(profileKey) ? null : loadGameProfile(),
    gameData,
    skipped: skipped.length ? skipped : undefined,
  }
}

export function parseGameArchive(value: unknown) {
  if (!isObject(value) || value.version !== 2 || (value.profile !== null && !isObject(value.profile)) ||
      typeof value.exportedAt !== 'string' || !Number.isFinite(Date.parse(value.exportedAt)) ||
      !isObject(value.gameData)) throw new Error('游戏存档格式不正确')
  const data: Record<string, unknown> = {}
  if (value.profile !== null) data[profileKey] = value.profile
  for (const [name, key] of Object.entries(gameDataKeys)) {
    const item = value.gameData[name]
    if (item === undefined) throw new Error('游戏存档数据不完整')
    if (item !== null) data[key] = item
  }
  const backup = parseBackup({ ...makeBackup('games', data), skipped: value.skipped })
  if (value.profile !== null) {
    backup.data[profileKey] = normalizeGameProfile(value.profile, value.gameData.rhythmScores)
  } else if (!backup.skipped?.includes(profileKey)) {
    throw new Error('游戏存档数据不完整')
  }
  return backup
}

export function previewGameProfile({ skipped, data }: Backup) {
  const after = (key: string) => skipped?.includes(key) ? getStorage(key) : data[key]
  return normalizeGameProfile(after(profileKey), after(gameDataKeys.rhythmScores))
}

export function importGameArchive(value: unknown) {
  return replaceFromBackup(parseGameArchive(value))
}
