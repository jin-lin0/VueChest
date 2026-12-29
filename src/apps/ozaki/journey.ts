import { applyGameResult, DEFAULT_GAME_PROFILE, type GameCenterProfile, type OzakiProgress } from '../game-center/profile'
import { stages, type Run } from './course'

export function advance(progress: OzakiProgress, run: Run): OzakiProgress {
  return { completed: progress.completed + 1, score: progress.score + run.score, seconds: progress.seconds + run.seconds }
}

// 关卡进度和最终成绩保存在同一条存档中，最后一关只写一次。
export function finishChapter(profile: GameCenterProfile, run: Run) {
  if (run.phase !== 'won' || run.stage !== profile.ozaki.completed) return profile
  const next = advance(profile.ozaki, run)
  if (next.completed < stages.length) return { ...profile, ozaki: next }
  return applyGameResult({ ...profile, ozaki: { ...DEFAULT_GAME_PROFILE.ozaki } }, 'ozaki', {
    won: true, score: next.score, duration: next.seconds, metadata: { stages: next.completed },
  })
}

export function bestTime(profile: GameCenterProfile) {
  return profile.results.reduce((time, result) =>
    result.gameId === 'ozaki' && result.won && result.metadata?.stages === stages.length &&
    result.duration && result.duration > 0 ? Math.min(time, result.duration) : time, Infinity)
}
