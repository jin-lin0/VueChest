import { describe, expect, it, vi } from 'vitest'
import { DEFAULT_RACE_CONFIG } from '../game'
import { availableModes, useRaceSelection } from '../composables/useRaceSelection'
import { createRaceEffects } from '../raceEffects'
import { reviewTrial } from '../trialReview'
import { generateTrackPoints } from '../track'
import { formatLap } from '../presentation'

describe('比赛选择与重试', () => {
  it('切换固定模式、双人再返回时，恢复各自选择，双人没有 AI', () => {
    const { config, gameMode, select } = useRaceSelection({
      ...DEFAULT_RACE_CONFIG,
      trackId: 'random',
      laps: 5,
      aiCount: 2,
    })
    select({ mode: 'time-trial' })
    expect(config).toMatchObject({ laps: 3, aiCount: 0, trackId: 'forest' })
    select({ trackId: 'ridge' })
    select({ mode: 'championship' })
    expect(config.trackId).toBe('forest')
    gameMode.value = 'multi'
    expect(availableModes(2)).toEqual(['quick', 'item-battle'])
    expect(config).toMatchObject({ mode: 'quick', localPlayers: 2, aiCount: 0 })
    select({ laps: 1, trackId: 'snow' })
    gameMode.value = 'single'
    expect(config.mode).toBe('championship')
    select({ mode: 'time-trial' })
    expect(config.trackId).toBe('ridge')
    select({ mode: 'quick' })
    expect(config).toMatchObject({ trackId: 'random', laps: 5, aiCount: 2 })
    gameMode.value = 'multi'
    expect(config).toMatchObject({ trackId: 'snow', laps: 1, aiCount: 0 })
  })

  it('上次是计时挑战时，新开的快速比赛默认有对手', () => {
    const { config, select } = useRaceSelection({ ...DEFAULT_RACE_CONFIG, mode: 'time-trial' })
    select({ mode: 'quick' })
    expect(config.aiCount).toBe(DEFAULT_RACE_CONFIG.aiCount)
  })

  it('同一场无限赛道重试沿用种子，新比赛可换路线', () => {
    const route = generateTrackPoints(undefined, 0)
    expect(generateTrackPoints(undefined, 0)).toEqual(route)
    expect(generateTrackPoints(undefined, 1)).not.toEqual(route)
  })
})

describe('比赛内计时', () => {
  it('只消耗比赛帧的时间，重开时清空待生效的道具', () => {
    const effects = createRaceEffects()
    const hit = vi.fn()
    effects.after(1, () => effects.after(0.1, hit))
    effects.tick(0.75)
    expect(hit).not.toHaveBeenCalled()
    effects.tick(0.25)
    expect(hit).not.toHaveBeenCalled()
    effects.tick(0.11)
    expect(hit).toHaveBeenCalledOnce()
    effects.after(0.1, hit)
    effects.clear()
    effects.tick(2)
    expect(hit).toHaveBeenCalledOnce()
  })

  it('百分秒正确进位，分圈和最慢路段不混入上一段的差距', () => {
    expect(formatLap(59.999, 2)).toBe('01:00.00')
    const review = reviewTrial([5, 10, 16, 22, 24, 29], 2, [4, 9, 14, 16, 21, 26])
    expect(review?.laps.map((lap) => lap.delta)).toEqual([1, 5, -3])
    expect(review?.loss).toEqual({ index: 3, lap: 2, sector: 2, delta: 4 })
  })

  it('未完成不复盘，首跑和全程更快时不虚构失时', () => {
    expect(reviewTrial([4, 8], 2)).toBeNull()
    const splits = [4, 8, 12, 16, 20, 24]
    expect(reviewTrial(splits, 2)?.laps[0].delta).toBeNull()
    expect(
      reviewTrial(
        splits,
        2,
        splits.map((n) => n * 2),
      )?.loss,
    ).toBeNull()
  })
})
