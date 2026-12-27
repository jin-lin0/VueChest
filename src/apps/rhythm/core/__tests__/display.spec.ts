import { describe, expect, it } from 'vitest'
import { FramePacer } from '../display'

describe('画面刷新与时间平滑', () => {
  it.each([
    [60, 0, 60],
    [144, 0, 144],
    [60, 120, 60],
    [120, 60, 60],
    [144, 60, 60],
    [144, 90, 90],
    [120, 30, 30],
    [144, 120, 120],
  ] as const)('%i Hz 下限帧 %i 时每秒绘制 %i 次', (hz, limit, expected) => {
    const pacer = new FramePacer(limit)
    let count = 0
    let fps = 0
    for (let i = 0; i <= hz * 4; i++) {
      const stamp = (i * 1000) / hz
      if (!pacer.shouldDraw(stamp)) continue
      if (i < hz * 4) count++
      fps = pacer.measure(stamp) ?? fps
    }
    expect(count).toBe(expected * 4)
    expect(fps).toBe(expected)
  })

  it('音频分块更新时平滑下落，时间误差有界，不累积漂移', () => {
    const pacer = new FramePacer(0)
    let previous = 0
    let maxError = 0
    for (let i = 0; i < 7200; i++) {
      const stamp = (i * 1000) / 120
      const audio = Math.round(stamp / 10) * 0.01
      const visual = pacer.presentationTime(audio, stamp)
      expect(Math.abs(audio - visual)).toBeLessThanOrEqual(0.0121)
      if (i > 0) maxError = Math.max(maxError, Math.abs(visual - previous - 1 / 120))
      previous = visual
    }
    expect(maxError).toBeLessThan(0.001)
  })

  it('暂停恢复或主线程长卡顿后重建时间基准，不追画旧帧', () => {
    const pacer = new FramePacer(30)
    expect(pacer.shouldDraw(0)).toBe(true)
    expect(pacer.shouldDraw(10)).toBe(false)
    expect(pacer.shouldDraw(3000)).toBe(true)
    expect(pacer.shouldDraw(3010)).toBe(false)
    pacer.presentationTime(0.5, 0)
    expect(pacer.presentationTime(4, 3000)).toBe(4)
    pacer.reset(60)
    expect(pacer.shouldDraw(3011)).toBe(true)
    expect(pacer.measure(3011)).toBeUndefined()
    expect(pacer.presentationTime(2, 3011)).toBe(2)
  })
})
