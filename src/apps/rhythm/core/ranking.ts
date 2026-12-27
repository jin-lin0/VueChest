import { api } from '@/lib/request'
import type { RhythmScoreRecord } from './library'
import type { JudgeStats } from './judge-engine'

export interface RhythmSource {
  id: string
  title: string
  artist: string
}

export const RANKING_LIMIT = 100
export type RankingMode = 'plays' | 'score' | 'local'
export type PlayCounts = Pick<JudgeStats, 'perfect' | 'great' | 'good' | 'miss' | 'skipped'>

export interface RankingRow {
  key: string
  title: string
  artist: string
  plays: number
  bestScore: number
  source?: RhythmSource
}

export async function fetchRanking(
  sort: Exclude<RankingMode, 'local'>,
  signal: AbortSignal,
): Promise<RankingRow[]> {
  type Song = RhythmSource & { plays: number; bestScore: number }
  const { data } = await api.get<{ data: Song[] }>('/api/rhythm/ranking?sort=' + sort, {
    auth: false,
    timeoutMs: 8000,
    signal,
  })
  return data.slice(0, RANKING_LIMIT).map(({ id, title, artist, plays, bestScore }) => ({
    key: id,
    title,
    artist,
    plays,
    bestScore,
    source: { id, title, artist },
  }))
}

/** 只发送曲库 ID、结算 ID 和判定数量。自定义文本、文件信息及玩家资料不出浏览器。 */
export function submitPlay(id: string, songId: string, total: number, counts: PlayCounts) {
  const { perfect, great, good, miss, skipped } = counts
  return api.post(
    '/api/rhythm/plays',
    { id, songId, total, perfect, great, good, miss, skipped },
    { auth: false, timeoutMs: 12000 },
  )
}

/** 本机成绩保留原有的歌曲分组；旧记录没有曲库 ID，仅展示，避免误选同名曲目。 */
export function localRanking(scores: RhythmScoreRecord[]): RankingRow[] {
  const songs = new Map<string, RankingRow>()
  for (const score of scores) {
    const key = score.songId
    const row = songs.get(key)
    if (row) {
      row.plays++
      row.bestScore = Math.max(row.bestScore, score.score)
      continue
    }
    songs.set(key, {
      key,
      title: score.source?.title ?? score.title.replace(/^本地文件 /, ''),
      artist: score.source?.artist ?? '',
      source: score.source,
      plays: 1,
      bestScore: score.score,
    })
  }
  return [...songs.values()]
    .sort((a, b) => b.bestScore - a.bestScore || b.plays - a.plays)
    .slice(0, RANKING_LIMIT)
}
