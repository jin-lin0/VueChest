import { beforeEach, describe, expect, it, vi } from 'vitest'
import { STORAGE_KEYS } from '@/config/storage-keys'

const mocks = vi.hoisted(() => ({ storage: new Map<string, unknown>() }))

vi.mock('@/lib/storage', () => ({
  getStorage: (key: string, fallback?: unknown) =>
    mocks.storage.has(key) ? mocks.storage.get(key) : (fallback ?? null),
  setStorage: (key: string, value: unknown) => mocks.storage.set(key, value),
}))

import {
  applyGameResult, bestGameResults, dailyChallenge, loadGameProfile, normalizeGameProfile,
  saveGameProfile, scoreCategory,
} from '../profile'
import { exportGameArchive, importGameArchive } from '../archive'
import { gameForPath, gameIds } from '../routes'

beforeEach(() => mocks.storage.clear())

describe('game center profile', () => {
  it('matches game routes and their children without matching similar paths', () => {
    for (const id of gameIds) {
      expect(gameForPath('/' + id)).toBe(id)
      expect(gameForPath('/' + id + '/play')).toBe(id)
      expect(gameForPath('/' + id + '-other')).toBeUndefined()
    }
    expect(gameForPath('/games')).toBeUndefined()
  })

  it('normalizes damaged local data', () => {
    const result = normalizeGameProfile({ launches: { racing: -2, rhythm: 3 }, recent: [] })
    expect(result.launches.racing).toBe(0)
    expect(result.launches.rhythm).toBe(3)
    expect(result.launches.snake).toBe(0)
  })

  it('creates a deterministic daily challenge', () => {
    const date = new Date('2026-08-24T00:00:00+08:00')
    expect(dailyChallenge(date)).toEqual(dailyChallenge(date))
  })

  it('records real results and completes the matching daily challenge', () => {
    const date = new Date('2026-08-24T12:00:00+08:00')
    const challenge = dailyChallenge(date)
    const initial = normalizeGameProfile({})
    const result = applyGameResult(
      initial,
      challenge.gameId,
      { score: 1234, won: true },
      date.getTime(),
    )
    expect(result.results[0].score).toBe(1234)
    expect(Object.keys(result.dailyCompletions)).toContain('2026-08-24')
    expect(result.streak.current).toBe(1)
  })

  it('builds a highest-score leaderboard per game and uses the latest tie', () => {
    const profile = normalizeGameProfile({
      results: [
        { id: 'old', gameId: 'rhythm', score: 900, playedAt: 10 },
        { id: 'best', gameId: 'rhythm', score: 1200, playedAt: 20 },
        { id: 'tie', gameId: 'racing', score: 800, playedAt: 30 },
        { id: 'tie-new', gameId: 'racing', score: 800, playedAt: 40 },
        { id: 'empty', gameId: 'snake', playedAt: 50 },
      ],
    })
    expect(bestGameResults(profile).map(item => [item.gameId, item.id])).toEqual([
      ['rhythm', 'best'], ['racing', 'tie-new'],
    ])
  })

  it('单项、连闯和其他游戏各留前十，最近 200 局滚动和存档往返不挤掉高分', () => {
    const highScores = Array.from({ length: 13 }, (_, index) => ({
      id: 'surf-' + index, gameId: 'ozaki', playedAt: index, score: 1300 - index,
      metadata: { stage: 4, practice: index % 2 === 0 },
    }))
    let profile = normalizeGameProfile({ highScores })
    profile = applyGameResult(profile, 'ozaki', { score: 65535, metadata: { stages: 8 } })
    profile = applyGameResult(profile, 'racing', { score: 999 })
    for (let i = 0; i < 200; i++) {
      profile = applyGameResult(profile, 'racing', { score: i })
    }
    saveGameProfile(profile)
    const archive = JSON.stringify(exportGameArchive())
    mocks.storage.clear()
    importGameArchive(JSON.parse(archive))
    const restored = loadGameProfile()
    expect(restored.results).toHaveLength(200)
    expect(restored.results.every(item => item.gameId === 'racing' && item.score! < 200)).toBe(true)
    expect(restored.highScores.filter(item => scoreCategory(item) === 4)).toEqual(highScores.slice(0, 10))
    expect(restored.highScores.filter(item => scoreCategory(item) === 'ozaki')).toMatchObject([{ score: 65535 }])
    expect(restored.highScores.filter(item => item.gameId === 'racing').map(item => item.score))
      .toEqual([999, 199, 198, 197, 196, 195, 194, 193, 192, 191])
  })

  it('exports and restores every game store through one IndexedDB-shaped archive', () => {
    const profile = normalizeGameProfile({
      launches: { racing: 2, ozaki: 3 },
      ozaki: { completed: 4, seconds: 138.2, score: 23700 },
    })
    mocks.storage.set(STORAGE_KEYS.GAME_CENTER_PROFILE, profile)
    mocks.storage.set(STORAGE_KEYS.RACING_SAVE, { version: 1, championshipWins: 2 })
    mocks.storage.set(STORAGE_KEYS.RACING_SETTINGS, { quality: 'high' })
    mocks.storage.set(STORAGE_KEYS.RACING_CONFIG, { mode: 'time-trial' })
    mocks.storage.set(STORAGE_KEYS.RHYTHM_SETTINGS, { noteSpeed: 1.2 })
    mocks.storage.set(STORAGE_KEYS.SURVIVOR_BEST_SCORE, 50_000)
    mocks.storage.set(STORAGE_KEYS.SURVIVOR_SOUND, false)
    mocks.storage.set(STORAGE_KEYS.SURVIVOR_CODEX, ['arc', 'shock'])

    const archive = exportGameArchive()
    expect(archive.version).toBe(2)
    expect(archive.profile.ozaki).toEqual({ completed: 4, seconds: 138.2, score: 23700 })
    expect(archive.gameData.racingSettings).toEqual({ quality: 'high' })
    expect(archive.gameData.survivorBestScore).toBe(50_000)

    mocks.storage.clear()
    importGameArchive(archive)

    expect(mocks.storage.get(STORAGE_KEYS.GAME_CENTER_PROFILE)).toEqual(profile)
    expect(mocks.storage.get(STORAGE_KEYS.RACING_SAVE)).toEqual({
      version: 1,
      championshipWins: 2,
    })
    expect(mocks.storage.get(STORAGE_KEYS.RHYTHM_SETTINGS)).toEqual({ noteSpeed: 1.2 })
    expect(mocks.storage.get(STORAGE_KEYS.SURVIVOR_SOUND)).toBe(false)
    expect(mocks.storage.get(STORAGE_KEYS.SURVIVOR_CODEX)).toEqual(['arc', 'shock'])
  })

  it('rejects the removed mixed-storage archive format', () => {
    expect(() => importGameArchive({ version: 1, profile: {} })).toThrow('格式不正确')
    expect(mocks.storage.size).toBe(0)
  })
})
