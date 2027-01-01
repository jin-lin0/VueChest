import { getStorage, setStorage } from '@/lib/storage'
import { STORAGE_KEYS } from '@/config/storage-keys'
import { gameIds, type GameId } from './routes'
import { isRhythmScore } from './saveData'

export type { GameId } from './routes'

export interface GameResult {
  id: string
  gameId: GameId
  playedAt: number
  score?: number
  won?: boolean
  rank?: string | number
  duration?: number
  metadata?: Record<string, string | number | boolean | null>
}

export interface OzakiProgress {
  completed: number
  score: number
  seconds: number
}

interface GameStats {
  plays: number
  wins: number
  bestScore: number | null
}

function emptyStats() {
  return Object.fromEntries(gameIds.map((id) => [id, { plays: 0, wins: 0, bestScore: null }])) as Record<GameId, GameStats>
}

export interface GameCenterProfile {
  stats: Record<GameId, GameStats>
  rhythmMaster: boolean
  ozakiBestSeconds: number | null
  version: 2
  ozaki: OzakiProgress
  launches: Record<GameId, number>
  recent: Array<{ gameId: GameId; openedAt: number }>
  results: GameResult[]
  highScores: ScoredResult[]
  dailyCompletions: Record<string, { gameId: GameId; completedAt: number; resultId: string }>
  streak: { current: number; best: number; lastDate: string }
}

export interface DailyChallenge {
  gameId: GameId
  title: string
  detail: string
  route: string
}

export const DEFAULT_GAME_PROFILE: GameCenterProfile = {
  version: 2,
  stats: emptyStats(),
  rhythmMaster: false,
  ozakiBestSeconds: null,
  ozaki: { completed: 0, score: 0, seconds: 0 },
  launches: { racing: 0, rhythm: 0, snake: 0, 'neon-survivor': 0, ozaki: 0, 'ashen-moon': 0 },
  recent: [],
  results: [],
  highScores: [],
  dailyCompletions: {},
  streak: { current: 0, best: 0, lastDate: '' },
}

function dateKey(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

function previousDateKey(key: string) {
  const date = new Date(`${key}T12:00:00`)
  date.setDate(date.getDate() - 1)
  return dateKey(date)
}

export type ScoredResult = GameResult & { score: number }
export type ScoreCategory = GameId | number
export const leaderboardLimit = 10

function validResult(item: GameResult) {
  return Boolean(item && gameIds.includes(item.gameId) &&
    typeof item.id === 'string' && item.id && Number.isFinite(item.playedAt) &&
    Number.isFinite(new Date(item.playedAt).getTime()))
}

// 八项连闯和各单项分别排名，单项使用 1 至 8 的关卡编号。
export function scoreCategory(item: GameResult): ScoreCategory {
  const stage = item.metadata?.stage
  return item.gameId === 'ozaki' && typeof stage === 'number' && Number.isInteger(stage) &&
    stage >= 1 && stage <= 8 ? stage : item.gameId
}

function rankScores(entries: GameResult[]) {
  const seen = new Set<string>()
  const counts = new Map<ScoreCategory, number>()
  return entries
    .filter((item): item is ScoredResult => validResult(item) && Number.isFinite(item.score))
    .sort((a, b) => b.score - a.score || b.playedAt - a.playedAt)
    .filter((item) => {
      if (seen.has(item.id)) return false
      seen.add(item.id)
      const key = scoreCategory(item)
      const count = counts.get(key) ?? 0
      if (count >= leaderboardLimit) return false
      counts.set(key, count + 1)
      return true
    })
}

type Career = Pick<GameCenterProfile, 'stats' | 'rhythmMaster' | 'ozakiBestSeconds'>

function isMasterRank(rank: GameResult['rank']) {
  return rank === 'S' || rank === 'SS' || rank === 'SSS'
}

function countResult(career: Career, item: GameResult) {
  // 尾崎单项只参加单项排行，不算作一次连闯结算。
  if (typeof scoreCategory(item) === 'number') return
  const stats = career.stats[item.gameId]
  stats.plays++
  if (item.won === true) stats.wins++
  if (typeof item.score === 'number' && Number.isFinite(item.score)) {
    stats.bestScore = Math.max(stats.bestScore ?? item.score, item.score)
  }
  if (item.gameId === 'rhythm' && isMasterRank(item.rank)) {
    career.rhythmMaster = true
  }
  if (item.gameId === 'ozaki' && item.won && item.metadata?.stages === 8 &&
      typeof item.duration === 'number' && Number.isFinite(item.duration) && item.duration > 0) {
    career.ozakiBestSeconds = Math.min(career.ozakiBestSeconds ?? Infinity, item.duration)
  }
}

function careerFrom(
  raw: Partial<GameCenterProfile>,
  results: GameResult[],
  scores: GameResult[],
  rhythmScores: unknown,
) {
  const career: Career = { stats: emptyStats(), rhythmMaster: raw.rhythmMaster === true,
    ozakiBestSeconds: raw.ozakiBestSeconds && Number.isFinite(raw.ozakiBestSeconds) &&
      raw.ozakiBestSeconds > 0 ? raw.ozakiBestSeconds : null }
  // 现存的结算与榜单可能重叠。只取可证实的下限，反复读取不累加。
  const seen = new Set<string>()
  for (const item of [...results, ...scores]) {
    if (seen.has(item.id)) continue
    seen.add(item.id)
    countResult(career, item)
  }
  // 音游成绩与游戏中心结算分别生成 ID，不能按 ID 相加或据此重建结算。
  if (Array.isArray(rhythmScores)) {
    const rhythm = career.stats.rhythm
    let plays = 0
    for (const item of rhythmScores) {
      if (!isRhythmScore(item)) continue
      plays++
      rhythm.bestScore = Math.max(rhythm.bestScore ?? item.score, item.score)
      if (isMasterRank(item.rank)) career.rhythmMaster = true
    }
    rhythm.plays = Math.max(rhythm.plays, plays)
  }
  for (const id of gameIds) {
    const saved = raw.stats?.[id]
    if (!saved) continue
    const stats = career.stats[id]
    if (Number.isSafeInteger(saved.plays)) stats.plays = Math.max(stats.plays, saved.plays)
    if (Number.isSafeInteger(saved.wins) && saved.wins <= stats.plays)
      stats.wins = Math.max(stats.wins, saved.wins)
    if (saved.bestScore !== null && Number.isFinite(saved.bestScore))
      stats.bestScore = Math.max(stats.bestScore ?? saved.bestScore, saved.bestScore)
  }
  return career
}

export function normalizeGameProfile(value: unknown, rhythmScores?: unknown): GameCenterProfile {
  const raw: Partial<GameCenterProfile> = value && typeof value === 'object' ? value : {}
  const results = Array.isArray(raw.results)
    ? raw.results.filter(validResult).slice(0, 200)
    : []
  const highScores = rankScores([...results, ...(Array.isArray(raw.highScores) ? raw.highScores : [])])
  const dailyCompletions = Object.fromEntries(
    Object.entries(raw.dailyCompletions || {}).filter(([, item]) =>
      Boolean(
        item && gameIds.includes(item.gameId) && Number.isFinite(item.completedAt) && item.resultId,
      ),
    ),
  )
  const progress = raw.ozaki
  const valid = progress && Number.isInteger(progress.completed) && progress.completed > 0 && progress.completed < 8 &&
    Number.isSafeInteger(progress.score) && progress.score > 0 && Number.isFinite(progress.seconds) && progress.seconds > 0
  return {
    version: 2,
    ozaki: valid ? { completed: progress.completed, score: progress.score, seconds: progress.seconds }
      : { ...DEFAULT_GAME_PROFILE.ozaki },
    launches: Object.fromEntries(
      gameIds.map((id) => [id, Math.max(0, Number(raw.launches?.[id]) || 0)]),
    ) as Record<GameId, number>,
    recent: Array.isArray(raw.recent)
      ? raw.recent
          .filter((item): item is { gameId: GameId; openedAt: number } =>
            Boolean(item && gameIds.includes(item.gameId) && Number.isFinite(item.openedAt)),
          )
          .slice(0, 12)
      : [],
    results,
    highScores,
    ...careerFrom(raw, results, highScores, rhythmScores),
    dailyCompletions,
    streak: {
      current: Math.max(0, Number(raw.streak?.current) || 0),
      best: Math.max(0, Number(raw.streak?.best) || 0),
      lastDate: typeof raw.streak?.lastDate === 'string' ? raw.streak.lastDate : '',
    },
  }
}

export function loadGameProfile(): GameCenterProfile {
  return normalizeGameProfile(
    getStorage<GameCenterProfile>(STORAGE_KEYS.GAME_CENTER_PROFILE, DEFAULT_GAME_PROFILE),
    getStorage(STORAGE_KEYS.RHYTHM_SCORES),
  )
}

export function saveGameProfile(profile: GameCenterProfile) {
  setStorage(STORAGE_KEYS.GAME_CENTER_PROFILE, profile)
  return profile
}

export function recordGameLaunch(gameId: GameId): GameCenterProfile {
  const profile = loadGameProfile()
  profile.launches[gameId] += 1
  profile.recent = [
    { gameId, openedAt: Date.now() },
    ...profile.recent.filter((item) => item.gameId !== gameId),
  ].slice(0, 12)
  return saveGameProfile(profile)
}

export function recordGameResult(
  gameId: GameId,
  result: Omit<GameResult, 'id' | 'gameId' | 'playedAt'>,
): GameCenterProfile {
  return saveGameProfile(applyGameResult(loadGameProfile(), gameId, result))
}

export function bestGameResults(profile: Pick<GameCenterProfile, 'highScores'>) {
  const best = new Map<GameId, ScoredResult>()
  for (const item of profile.highScores) {
    if (!best.has(item.gameId)) best.set(item.gameId, item)
  }
  return [...best.values()]
}

export function addHighScore(profile: GameCenterProfile, result: GameResult) {
  return { ...profile, highScores: rankScores([result, ...profile.highScores]) }
}

export function applyGameResult(
  value: GameCenterProfile,
  gameId: GameId,
  result: Omit<GameResult, 'id' | 'gameId' | 'playedAt'>,
  playedAt = Date.now(),
): GameCenterProfile {
  const profile = normalizeGameProfile(structuredClone(value))
  const entry: GameResult = { ...result, id: crypto.randomUUID(), gameId, playedAt }
  countResult(profile, entry)
  profile.results = [entry, ...profile.results].slice(0, 200)
  const resultDate = new Date(playedAt)
  const today = dateKey(resultDate)
  if (dailyChallenge(resultDate).gameId === gameId && !profile.dailyCompletions[today]) {
    profile.dailyCompletions[today] = { gameId, completedAt: entry.playedAt, resultId: entry.id }
    const continued = profile.streak.lastDate === previousDateKey(today)
    profile.streak.current = continued ? profile.streak.current + 1 : 1
    profile.streak.best = Math.max(profile.streak.best, profile.streak.current)
    profile.streak.lastDate = today
  }
  return addHighScore(profile, entry)
}

export function isDailyChallengeComplete(profile: GameCenterProfile, date = new Date()) {
  return Boolean(profile.dailyCompletions[dateKey(date)])
}

export function dailyChallenge(date: Date): DailyChallenge {
  const dayKey = Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000)
  const challenges: DailyChallenge[] = [
    { gameId: 'ozaki', title: '八项连闯', detail: '完成尾崎八项连闯', route: '/ozaki' },
    { gameId: 'racing', title: '计时赛', detail: '完成一场比赛并产生有效结算', route: '/racing' },
    { gameId: 'rhythm', title: '节奏练习', detail: '完成一首歌曲并生成结算成绩', route: '/rhythm' },
    { gameId: 'snake', title: '对战练习', detail: '完成一局本地或人机对战', route: '/snake' },
    {
      gameId: 'neon-survivor',
      title: '生存挑战',
      detail: '完成一局幸存者远征',
      route: '/neon-survivor',
    },
    { gameId: 'ashen-moon', title: '月下问剑', detail: '完成一场刀剑对决', route: '/ashen-moon' },
  ]
  return challenges[dayKey % challenges.length]
}
