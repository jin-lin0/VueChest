import { addHighScore, applyGameResult, DEFAULT_GAME_PROFILE, type GameCenterProfile, type OzakiProgress } from '../game-center/profile'
import { stages, type Run } from './course'

export function advance(progress: OzakiProgress, run: Run): OzakiProgress {
  return { completed: progress.completed + 1, score: progress.score + run.score, seconds: progress.seconds + run.seconds }
}

// 单项只进对应的成绩榜。试练不改征程，连闯只在完成第八项时结算一局。
export function finishChapter(profile: GameCenterProfile, run: Run, practice = false) {
  if (run.phase !== 'won' || (!practice && run.stage !== profile.ozaki.completed)) return profile
  const ranked = addHighScore(profile, {
    id: crypto.randomUUID(), gameId: 'ozaki', playedAt: Date.now(),
    won: true, score: run.score, duration: run.seconds,
    metadata: { stage: run.stage + 1, practice, streak: run.bestStreak },
  })
  if (practice) return ranked
  const next = advance(profile.ozaki, run)
  if (next.completed < stages.length) return { ...ranked, ozaki: next }
  return applyGameResult({ ...ranked, ozaki: { ...DEFAULT_GAME_PROFILE.ozaki } }, 'ozaki', {
    won: true, score: next.score, duration: next.seconds, metadata: { stages: next.completed },
  })
}

export function bestTime(profile: GameCenterProfile) {
  return profile.results.reduce((time, result) =>
    result.gameId === 'ozaki' && result.won && result.metadata?.stages === stages.length &&
    result.duration && result.duration > 0 ? Math.min(time, result.duration) : time, Infinity)
}
