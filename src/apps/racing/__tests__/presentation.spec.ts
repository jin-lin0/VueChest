import { describe, expect, it } from 'vitest'
import { RACING_CARS } from '../config'
import { carRatings, formatLap, itemLabel, liveryOptionsFor } from '../presentation'

describe('racing presentation helpers', () => {
  it('格式化圈速和道具名称', () => {
    expect(formatLap(0)).toBe('00:00.0')
    expect(formatLap(62.34)).toBe('01:02.3')
    expect(itemLabel('missile')).toBe('追踪导弹')
    expect(itemLabel(null)).toBe('等待拾取')
  })

  it('车库的五项评分按车辆实际参数换算，氮气同时计入容量和消耗率', () => {
    const car = RACING_CARS[0]
    const stats = (patch: Partial<typeof car> = {}) =>
      Object.fromEntries(carRatings({ ...car, ...patch }))
    const base = stats()
    expect(Object.keys(base)).toEqual(['极速', '加速', '操控', '漂移', '氮气'])
    expect(stats({ speed: 180 }).极速).toBe(90)
    expect(stats({ acceleration: 15 }).加速).toBe(50)
    expect(stats({ handling: 75 }).操控).toBe(75)
    expect(stats({ driftGain: 1 }).漂移).toBe(80)
    expect(stats({ nitroDrain: car.nitroDrain / 2 }).氮气).toBeGreaterThan(base.氮气)
    expect(stats({ nitroDrain: 2, nitroCapacity: car.nitroCapacity * 2 }).氮气).toBe(base.氮气)
    for (const model of RACING_CARS) {
      for (const [, rating] of carRatings(model)) {
        expect(rating).toBeGreaterThan(0)
        expect(rating).toBeLessThanOrEqual(100)
      }
    }
  })

  it('计算涂装解锁状态', () => {
    const options = liveryOptionsFor(RACING_CARS[0], ['classic', 'glacier'])
    expect(options.find((option) => option.id === 'glacier')?.unlocked).toBe(true)
    expect(options.find((option) => option.id === 'duotone')?.unlocked).toBe(false)
  })
})
