import { expect, it } from 'vitest'
import { DEFAULT_GAME_PROFILE, normalizeGameProfile } from '../../game-center/profile'
import { bestTime, finishChapter } from '../journey'
import { Run, stages } from '../course'
import type { Stage } from '../routes'
import { replays } from './replay'

it('逐关恢复、失败重试，全部完成才结算一次总成绩', () => {
  let profile = structuredClone(DEFAULT_GAME_PROFILE)
  profile.results.push({ id: 'river', gameId: 'ozaki', playedAt: 1, won: true, duration: 50, metadata: { stage: 1 } })
  expect(bestTime(profile)).toBe(Infinity)
  let score = 0
  let seconds = 0
  for (let i = 0; i < stages.length; i++) {
    profile = normalizeGameProfile(JSON.parse(JSON.stringify(profile)))
    expect(profile.ozaki).toEqual({ completed: i, score, seconds })
    expect(profile.results).toHaveLength(1)
    const failed = new Run(i as Stage)
    failed.fail('失手')
    expect(finishChapter(profile, failed)).toBe(profile)
    const run = new Run(i as Stage)
    run.start()
    for (const keys of replays[i]) for (let n = 0; n < 12; n++) run.step(1 / 60, keys)
    expect(run.phase).toBe('won')
    score += run.score
    seconds += run.seconds
    profile = finishChapter(profile, run)
    expect(finishChapter(profile, run)).toBe(profile)
  }
  expect(profile.ozaki).toEqual(DEFAULT_GAME_PROFILE.ozaki)
  expect(profile.results).toHaveLength(2)
  expect(profile.results[0]).toMatchObject({ gameId: 'ozaki', score, duration: seconds, metadata: { stages: 8 } })
  expect(bestTime(profile)).toBe(seconds)
})

it('舍弃非法关卡和计分，不影响其他游戏记录', () => {
  for (const bad of [{ completed: 8 }, { score: -1 }, { completed: 1.5 }, { seconds: Infinity }]) {
    const profile = normalizeGameProfile({
      launches: { racing: 1 }, ozaki: { completed: 1, score: 4500, seconds: 60, ...bad },
    })
    expect(profile.ozaki.completed).toBe(0)
    expect(profile.launches.racing).toBe(1)
  }
})
