import { expect, it } from 'vitest'
import { RenderQuality } from '../quality'

it('渲染分辨率忽略偶发卡顿，持续低帧率时逐档降低，稳定后自动恢复', () => {
  const q = new RenderQuality()
  function sample(frames: number, seconds: number) {
    for (let i = 0; i < frames; i++) q.sample(seconds)
  }
  sample(100, 1/60)
  sample(4, .1)
  sample(120, 1/60)
  expect(q.scale).toBe(1)
  sample(13, .05)
  expect(q.scale).toBe(.84)
  sample(110, .05)
  expect(q.scale).toBe(.58)
  sample(120, 1/60)
  expect(q.scale).toBe(.58)
  sample(900, 1/60)
  expect(q.scale).toBe(1)
})
