import { getStorage, setStorage } from '@/lib/storage'
import { STORAGE_KEYS } from '@/config/storage-keys'
import { gameIds, type GameId } from './routes'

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

export interface GameCenterProfile {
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
  ozaki: { completed: 0, score: 0, seconds: 0 },
  launches: { racing: 0, rhythm: 0, snake: 0, 'neon-survivor': 0, ozaki: 0 },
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

export function normalizeGameProfile(value: unknown): GameCenterProfile {
  if (!value || typeof value !== 'object') return structuredClone(DEFAULT_GAME_PROFILE)
  const raw = value as Partial<GameCenterProfile>
  const results = Array.isArray(raw.results)
    ? raw.results.filter(validResult).slice(0, 200)
    : []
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
    highScores: rankScores([...results, ...(Array.isArray(raw.highScores) ? raw.highScores : [])]),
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
  const dayKey = Number(
    `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, '0')}${String(date.getDate()).padStart(2, '0')}`,
  )
  const challenges: DailyChallenge[] = [
    { gameId: 'racing', title: '计时赛', detail: '完成一场比赛并产生有效结算', route: '/racing' },
    { gameId: 'rhythm', title: '节奏练习', detail: '完成一首歌曲并生成结算成绩', route: '/rhythm' },
    { gameId: 'snake', title: '对战练习', detail: '完成一局本地或人机对战', route: '/snake' },
    {
      gameId: 'neon-survivor',
      title: '生存挑战',
      detail: '完成一局幸存者远征',
      route: '/neon-survivor',
    },
  ]
  return challenges[dayKey % challenges.length]
}
