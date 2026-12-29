import { expect, it } from 'vitest'
import { Run, type Direction } from '../course'
import { instrument } from '../instruments'
import { barrelWidth, foamLine } from '../routes'
import { breakerProfile, surface, surfBurst, tubes, waveHeight } from '../surf'
import { tubeReplay } from './replay'

const step = 1 / 60
const coast = new Set<Direction>()
const kick = new Set<Direction>(['Space'])

function firstExit() {
  const run = new Run(3)
  run.start()
  for (const keys of tubeReplay) {
    for (let i=0; i<12; i++) {
      run.step(step, keys)
      if (run.canBurst) return run
    }
  }
  throw new Error('错过首个浪筒')
}

it('浪壁从可滑行水面相切抬起，四个浪筒内抛出的浪唇都在外侧触水', () => {
  for (let d=0; d<=540; d++) {
    const { lip, w } = breakerProfile(d)
    const base = lip(0)
    expect(base.x).toBeCloseTo(foamLine(d)+barrelWidth(d))
    expect(base.y).toBeCloseTo(waveHeight(w,d))
    const next = lip(.00001)
    expect((next.y-base.y)/(next.x-base.x)).toBeCloseTo((waveHeight(w,d)-waveHeight(w-.001,d))*1000, 2)
  }
  for (const tube of tubes) {
    for (let d=tube.start; d<=tube.end; d+=.5) {
      const { lip, center, w } = breakerProfile(d)
      const impact = lip(1)
      expect(impact.x).toBeLessThan(center-w)
      expect(impact.y).toBeLessThan(waveHeight(impact.x-center,d))
      const points = Array.from({length:51},(_,i)=>lip(i/50))
      expect(Math.max(...points.map(p=>p.y))).toBeGreaterThan(7)
      for (const p of points) {
        if (p.x < center+w-.1 && p.x > center-w+1)
          expect(p.y-waveHeight(p.x-center,d)).toBeGreaterThan(1.7)
      }
    }
  }
})

it('板底跟随长涌浪和风浪起伏，浪谷与浪峰间没有高度突跳', () => {
  const heights = Array.from({length:601},(_,i)=>surface(.3,45,i*step))
  expect(Math.max(...heights)-Math.min(...heights)).toBeGreaterThan(.55)
  for (let i=1; i<heights.length; i++) expect(Math.abs(heights[i]-heights[i-1])).toBeLessThan(.03)
})

it('穿筒后键盘与触控都能提示蹬浪，只能冲刺一次，提速和计分随模拟步进', () => {
  const run = firstExit()
  const normal = firstExit()
  expect(instrument(run)).toMatchObject({ prompt:'Space', active:true, cue:'空格 · 冲刺' })
  expect(instrument(run,true)).toMatchObject({ action:'冲刺', active:true })
  const initial = run.stylePoints
  const points = surfBurst.bonus*Math.min(4,run.streak+1)
  expect(run.step(step,kick)).toBe('skill')
  expect(run.canBurst).toBe(false)
  expect(run.bonusLabel).toBe('蹬浪冲刺')
  normal.step(step,coast)
  for (let i=0; i<36; i++) {
    normal.step(step,coast)
    run.step(step,i%2===0 ? coast : kick)
  }
  expect(run.stylePoints-initial).toBe(points)
  expect(run.speed-normal.speed).toBeGreaterThan(3)
  expect(run.speed).toBeLessThanOrEqual(22)
  expect(run.meters).toBeGreaterThan(normal.meters)
  expect(run.phase).toBe('running')
})

it('错过出浪窗口、暂停或提前长按不会触发冲刺', () => {
  const late = firstExit()
  for (let i=0; i<=surfBurst.window/step; i++) late.step(step,coast)
  const paused = firstExit()
  paused.pause()
  paused.start()
  const early = new Run(3)
  early.start()
  for (let i=0; i<500 && !early.canBurst; i++)
    early.step(step,new Set([...tubeReplay[Math.floor(i/12)],'Space' as const]))
  expect(early.canBurst).toBe(true)
  for (const run of [late,paused,early]) {
    run.step(step,kick)
    expect(run.burst).toBe(0)
  }
})
