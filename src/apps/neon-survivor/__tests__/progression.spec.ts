import { describe, expect, it } from 'vitest'
import {
  BOSS_TIMES,
  RUN_DURATION,
  enemyDamageCurve,
  enemyHealthCurve,
  enemySpeedCurve,
} from '../arena'

describe('星渊幸存者流程配置', () => {
  it('每两分钟进入一次核心战，最终流程持续六分钟', () => {
    expect([...BOSS_TIMES]).toEqual([120, 240, 360])
    expect(RUN_DURATION).toBe(360)
  })

  it('核心阶段时间严格递增', () => {
    expect(BOSS_TIMES.every((time, index) => index === 0 || time > BOSS_TIMES[index - 1])).toBe(
      true,
    )
  })

  it('后半局压力递增并封顶，保留前期热身窗口', () => {
    expect(enemyHealthCurve(0)).toBe(1)
    expect(enemyHealthCurve(360)).toBeGreaterThan(enemyHealthCurve(180))
    expect(enemyHealthCurve(720)).toBeCloseTo(enemyHealthCurve(360))
    expect(enemyDamageCurve(360)).toBeCloseTo(1.36)
    expect(enemyDamageCurve(720)).toBeCloseTo(enemyDamageCurve(360))
    expect(enemySpeedCurve(12)).toBeGreaterThan(enemySpeedCurve(1))
  })
})
