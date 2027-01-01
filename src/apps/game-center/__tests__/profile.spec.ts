import { beforeEach, describe, expect, it, vi } from 'vitest'
import { STORAGE_KEYS } from '@/config/storage-keys'

const mocks = vi.hoisted(() => ({ storage: new Map<string, unknown>() }))

vi.mock('@/lib/storage', () => ({
  RECOVERY_KEY: 'data-manager:recovery',
  importAllData: async (data: Record<string, unknown>) => {
    for (const [key, value] of Object.entries(data)) mocks.storage.set(key, structuredClone(value))
  },
  getStorage: (key: string, fallback?: unknown) =>
    mocks.storage.has(key) ? mocks.storage.get(key) : (fallback ?? null),
  setStorage: (key: string, value: unknown) => mocks.storage.set(key, value),
}))

import {
  applyGameResult, bestGameResults, dailyChallenge, loadGameProfile, normalizeGameProfile,
  saveGameProfile, scoreCategory,
} from '../profile'
import { exportGameArchive, importGameArchive, parseGameArchive, previewGameProfile } from '../archive'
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

  it('单项、连闯和其他游戏各留前十，最近 200 局滚动和存档往返不挤掉高分', async () => {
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
    await importGameArchive(JSON.parse(archive))
    const restored = loadGameProfile()
    expect(restored.results).toHaveLength(200)
    expect(restored.results.every(item => item.gameId === 'racing' && item.score! < 200)).toBe(true)
    expect(restored.highScores.filter(item => scoreCategory(item) === 4)).toEqual(highScores.slice(0, 10))
    expect(restored.highScores.filter(item => scoreCategory(item) === 'ozaki')).toMatchObject([{ score: 65535 }])
    expect(restored.highScores.filter(item => item.gameId === 'racing').map(item => item.score))
      .toEqual([999, 199, 198, 197, 196, 195, 194, 193, 192, 191])
  })

  it('exports and restores every game store through one IndexedDB-shaped archive', async () => {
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
    expect(archive.profile?.ozaki).toEqual({ completed: 4, seconds: 138.2, score: 23700 })
    expect(archive.gameData.racingSettings).toEqual({ quality: 'high' })
    expect(archive.gameData.survivorBestScore).toBe(50_000)

    mocks.storage.clear()
    await importGameArchive(archive)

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

it('最近 200 局和前十榜单都滚动后仍保留生涯统计与最快连闯记录', () => {
  let profile = normalizeGameProfile({})
  profile = applyGameResult(profile, 'rhythm', { rank: 'S', score: 4 })
  profile = applyGameResult(profile, 'snake', { won: true, score: 2 })
  profile = applyGameResult(profile, 'ozaki', {
    won: true, duration: 65, score: 1, metadata: { stages: 8 },
  })
  for (let i = 0; i < 70; i++) {
    profile = applyGameResult(profile, 'rhythm', { rank: 'A', score: 20 })
    profile = applyGameResult(profile, 'snake', { won: false, score: 20 })
    profile = applyGameResult(profile, 'ozaki', {
      won: true, duration: 80, score: 20, metadata: { stages: 8 },
    })
  }
  saveGameProfile(profile)
  const saved = normalizeGameProfile(loadGameProfile())
  expect(saved.results).toHaveLength(200)
  expect(saved.highScores.every((item) => item.score === 20)).toBe(true)
  expect(saved.stats.snake).toEqual({ plays: 71, wins: 1, bestScore: 20 })
  expect(saved.stats.rhythm.plays).toBe(71)
  expect(saved.rhythmMaster).toBe(true)
  expect(saved.ozakiBestSeconds).toBe(65)
  expect(saved.stats.ozaki.wins).toBe(71)
})

it('已有记录与榜单交集只记一局，单项练习不算连闯', () => {
  const game = { id: 'one', playedAt: 1, gameId: 'snake', won: true, score: 12 }
  const profile = normalizeGameProfile({
    results: [game],
    highScores: [game, { ...game, gameId: 'ozaki', id: 'two', metadata: { stage: 4 } }],
  })
  expect(profile.stats.snake.plays).toBe(1)
  expect(profile.stats.ozaki.plays).toBe(0)
  expect(normalizeGameProfile(profile)).toEqual(profile)
})

it('从音游独立成绩补回等级和最高分，局数只取可证实的下限', () => {
  const profile = applyGameResult(normalizeGameProfile({}), 'rhythm', { score: 1200, rank: 'A' })
  saveGameProfile(profile)
  const scores = [
    { songId: 'a', title: '第一首', score: 1200, rank: 'A' },
    { songId: 'b', title: '第二首', score: 2400, rank: 'SS' },
  ]
  mocks.storage.set(STORAGE_KEYS.RHYTHM_SCORES, scores)
  const recovered = loadGameProfile()
  expect(recovered.stats.rhythm).toEqual({ plays: 2, wins: 0, bestScore: 2400 })
  expect(recovered.rhythmMaster).toBe(true)
  expect(recovered.results).toHaveLength(1)
  saveGameProfile(recovered)
  expect(loadGameProfile()).toEqual(recovered)

  const archive = { ...exportGameArchive(), profile }
  mocks.storage.set(STORAGE_KEYS.RHYTHM_SCORES, [{ ...scores[0], score: 9999 }])
  const parsed = parseGameArchive(archive)
  expect(parsed.data[STORAGE_KEYS.GAME_CENTER_PROFILE]).toEqual(recovered)
})

it('每日挑战每轮覆盖全部游戏', () => {
  const ids = Array.from({ length: gameIds.length }, (_, i) => dailyChallenge(new Date(2026, 11, 30 + i)).gameId)
  expect(new Set(ids)).toEqual(new Set(gameIds))
})

it('残缺游戏存档不写入任何键，音游成绩随完整存档往返', async () => {
  const scores = [{ title: '一', songId: '1', score: 456 }]
  mocks.storage.set(STORAGE_KEYS.RHYTHM_SCORES, scores)
  const archive = exportGameArchive()
  mocks.storage.clear()
  expect(() => importGameArchive({ ...archive, gameData: {} })).toThrow('不完整')
  expect(() => importGameArchive({ ...archive, profile: {} })).toThrow('格式不正确')
  expect(mocks.storage.size).toBe(0)
  await importGameArchive(archive)
  expect(mocks.storage.get(STORAGE_KEYS.RHYTHM_SCORES)).toEqual(scores)
})

it('游戏专用导出隔离损坏条目，重新导入时保留对应本机数据', () => {
  expect(() => exportGameArchive()).toThrow('没有可用的游戏存档')
  mocks.storage.set(STORAGE_KEYS.GAME_CENTER_PROFILE, {})
  mocks.storage.set(STORAGE_KEYS.RHYTHM_SCORES, '损坏')
  expect(() => exportGameArchive()).toThrow('没有可用的游戏存档')
  mocks.storage.set(STORAGE_KEYS.SURVIVOR_BEST_SCORE, 42)
  const archive = JSON.parse(JSON.stringify(exportGameArchive()))
  const restored = parseGameArchive(archive)
  expect(restored.data).toEqual({ [STORAGE_KEYS.SURVIVOR_BEST_SCORE]: 42 })
  expect(restored.skipped).toEqual([STORAGE_KEYS.GAME_CENTER_PROFILE, STORAGE_KEYS.RHYTHM_SCORES])
  expect(() => parseGameArchive({ ...archive, skipped: ['other'] })).toThrow()
  expect(() => parseGameArchive({ ...archive, skipped: [] })).toThrow()
  expect(() => parseGameArchive({ ...archive, skipped: [...archive.skipped, STORAGE_KEYS.SURVIVOR_BEST_SCORE] })).toThrow()
})

it('预览结算局数时合并将保留的本机成绩，不把本机成绩写进导入文件', () => {
  const scores = [{ title: '一', songId: '1', score: 456 }]
  mocks.storage.set(STORAGE_KEYS.GAME_CENTER_PROFILE, {})
  mocks.storage.set(STORAGE_KEYS.RHYTHM_SCORES, scores)
  const withoutProfile = parseGameArchive(exportGameArchive())
  const local = applyGameResult(normalizeGameProfile({}), 'snake', { score: 10 })
  mocks.storage.set(STORAGE_KEYS.GAME_CENTER_PROFILE, local)
  const first = previewGameProfile(withoutProfile)
  expect(first.stats.rhythm.plays).toBe(1)
  expect(first.stats.snake.plays).toBe(1)
  expect(withoutProfile.data).not.toHaveProperty(STORAGE_KEYS.GAME_CENTER_PROFILE)

  mocks.storage.set(STORAGE_KEYS.RHYTHM_SCORES, '损坏')
  const withoutScores = parseGameArchive(exportGameArchive())
  mocks.storage.set(STORAGE_KEYS.RHYTHM_SCORES, scores)
  expect(previewGameProfile(withoutScores).stats.rhythm.plays).toBe(1)
  expect(withoutScores.data).not.toHaveProperty(STORAGE_KEYS.RHYTHM_SCORES)
})
