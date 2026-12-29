import { describe, expect, it } from 'vitest'
import { distance, gateBonus, gateRadius, gates, maxHull, rocks, Run, type Direction } from '../course'

const step = 1 / 60
const neutral = new Set<Direction>()

describe('力之涌现 · 激流漂流', () => {
  it('划桨改变速度与艏向，松桨后继续侧滑，向下键不能减速', () => {
    const run = new Run()
    run.step(step, neutral)
    expect(run.meters).toBe(0)
    run.start()
    const accelerateLeft = new Set<Direction>(['ArrowLeft', 'ArrowUp'])
    for (let frame = 0; frame < 30; frame++) run.step(step, accelerateLeft)
    expect(run.x).toBeLessThan(0)
    expect(run.speed).toBeGreaterThan(14)
    const { seconds, meters, speed, x } = run
    expect(x).toBeGreaterThan(-1.2)
    run.pause()
    run.step(step, neutral)
    expect(run).toMatchObject({ phase: 'paused', seconds, meters, speed })
    run.start()
    const coast = Object.assign(new Run(), run)
    coast.step(step, neutral)
    run.step(step, new Set(['ArrowDown']))
    expect(run.speed).toBeCloseTo(coast.speed, 8)
    expect(run.x).toBeLessThan(x)
    expect(run.meters).toBeGreaterThan(meters)
  })

  it('在旗门边界通过只加一次分，错过后不能补领', () => {
    const run = new Run()
    run.start()
    run.meters = gates[0].at - 0.05
    run.x = gates[0].x - gateRadius + 0.001
    expect(run.step(step, neutral)).toBe('gate')
    expect(run.step(step, neutral)).toBeUndefined()
    expect(run.score).toBe(gates[0].at + gateBonus)
    run.meters = gates[1].at - 0.05
    run.x = gates[1].x - gateRadius - 0.1
    run.step(step, neutral)
    run.x = gates[1].x
    run.step(step, neutral)
    expect(run.passed).toBe(1)
  })

  it('过线时触礁，移回门内也不再计分', () => {
    const run = new Run()
    run.start()
    run.meters = gates[0].at - 0.05
    run.x = rocks[1].x
    expect(run.step(step, neutral)).toBe('hit')
    run.x = gates[0].x
    expect(run.step(step, neutral)).toBeUndefined()
    expect(run.passed).toBe(0)
  })

  it('连续触礁有保护时间，艇身损坏后本局结束', () => {
    const run = new Run()
    run.start()
    run.meters = rocks[0].at - 1
    run.x = rocks[0].x
    expect(run.step(step, neutral)).toBe('hit')
    expect(run.step(step, neutral)).toBeUndefined()
    expect(run.hull).toBe(maxHull - 1)
    const left = new Set<Direction>(['ArrowLeft'])
    for (let frame = 0; frame < 600; frame++) run.step(step, left)
    expect(run.phase).toBe('lost')
    expect(run.hull).toBe(0)
    run.start()
    expect(run.phase).toBe('lost')
  })

  it('冲线时加上艇身和时间奖励，只结算一次', () => {
    const run = new Run()
    run.start()
    run.meters = distance - 0.05
    run.seconds = 80 - step
    run.passed = run.chapter.quota
    expect(run.step(step, neutral)).toBe('finish')
    expect(run.phase).toBe('won')
    expect(run.score).toBe(distance + run.passed * gateBonus + maxHull * 300 + 400)
    expect(run.step(step, neutral)).toBeUndefined()
    expect(run.meters).toBe(distance)
  })
})
