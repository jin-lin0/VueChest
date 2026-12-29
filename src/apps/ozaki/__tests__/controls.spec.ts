import { expect, it } from 'vitest'
import { center, command, InputBuffer, stickInput, type Direction } from '../controls'
import { Run, stages } from '../course'
import { instrument } from '../instruments'
import { carveReplay, rollReplays, spinReplay, twistReplays } from './replay'

const dt = 1 / 60
const none = new Set<Direction>()

it('八项的摇杆只影响移动，每个动作只占一个键位', () => {
  for (const { controls } of stages) {
    const { axes, actions } = controls
    expect(command(controls, none, { x: .42, y: 1 })).toEqual({
      side: .42, up: axes === 'xy' ? 1 : 0, primary: false, stance: false, trick: false,
    })
    const bindings = ['ArrowLeft', 'ArrowRight', ...axes === 'xy' ? ['ArrowUp', 'ArrowDown'] : [], ...actions]
    expect(new Set(bindings).size).toBe(bindings.length)
    for (const key of actions) {
      expect(controls.labels[key]).toBeTruthy()
      const state = command(controls, new Set([key]), center)
      expect(state.side).toBe(0)
      expect(state.up).toBe(0)
      expect([state.primary, state.stance, state.trick].filter(Boolean)).toHaveLength(1)
    }
  }
})

it('横向滑轨忽略纵向拖移，双轴拖出边界保留方向比例', () => {
  expect(stickInput(.1, -.15, 'xy')).toEqual(center)
  expect(stickInput(.6, 20, 'x')).toEqual(stickInput(.6, 0, 'x'))
  expect(stickInput(10, -5, 'xy')).toEqual(stickInput(1, -.5, 'xy'))
  expect(stickInput(-50, 50, 'xy')).toEqual({ x: -1, y: 1 })
})

it('圆盘沿斜线推到可见边缘就打满，继续外拖不改变输入', () => {
  const diagonal = Math.SQRT1_2
  expect(stickInput(-diagonal, diagonal, 'xy')).toEqual({ x: -1, y: 1 })
  expect(stickInput(.8, -.6, 'xy')).toEqual(stickInput(8, -6, 'xy'))
  expect(stickInput(.8, -.6, 'xy').x).toBe(1)
  expect(stickInput(.5, 0, 'xy').x).toBeCloseTo(.375)
  expect(stickInput(.19, -.19, 'xy')).toEqual(center)
})

it('分步采样轴和按键，帧间短按仅生效一步，两个来源互不松开', () => {
  const buffer = new InputBuffer()
  buffer.steer(1, { x: .36, y: 0 })
  buffer.key(2, 1, 'ArrowUp')
  buffer.key(3, 1)
  buffer.steer(10, { x: .8, y: 0 })
  buffer.key(21, 2, 'ArrowUp')
  buffer.key(22, 'ArrowUp', 'ArrowUp')
  buffer.key(31, 2)
  expect(buffer.sample(10)).toMatchObject({ keys: new Set(['ArrowUp']), stick: { x: .36 } })
  expect(buffer.sample(20)).toMatchObject({ keys: none, stick: { x: .8 } })
  expect(buffer.sample(40).keys).toEqual(new Set(['ArrowUp']))
  buffer.key(41, 'ArrowUp')
  expect(buffer.sample(45).keys).toEqual(none)
  buffer.key(47, 3, 'ArrowUp')
  buffer.clear()
  expect(buffer.sample(50)).toMatchObject({ keys: none, stick: center })
})

it('漂流轻推能微调航线，推满与键盘一致，水流独立推进', () => {
  function steer(x: number, keys = none) {
    const run = new Run()
    run.start()
    for (let i = 0; i < 30; i++) run.step(dt, keys, { x, y: 0 })
    return run
  }
  const idle = steer(0), gentle = steer(.35), full = steer(1)
  expect(idle.meters).toBeGreaterThan(0)
  expect(gentle.x).toBeGreaterThan(idle.x)
  expect(gentle.x).toBeLessThan(full.x)
  expect(gentle.effort).toBe(0)
  expect(full).toEqual(steer(0, new Set(['ArrowRight'])))
})

it('压刃时能连续调整同侧转向力度，反向才脱刃', () => {
  const run = new Run(5)
  run.start()
  for (const keys of carveReplay.slice(0, 17)) for (let i = 0; i < 12; i++) run.step(dt, keys)
  expect(instrument(run, true).action).toBe('压刃')
  const stance = new Set<Direction>(['ArrowDown'])
  for (const x of [.78, .85, 1, .91]) {
    run.step(dt, stance, { x, y: 0 })
    expect(run).toMatchObject({ carve: 'holding', carveSide: 1 })
  }
  run.step(dt, stance, { x: -.1, y: 0 })
  expect(run.carve).toBe('missed')
})

it.each([1, 2, 5, 7] as const)('关卡索引 %i 向左或向右轻推起转，均能完成整圈动作', stage => {
  const recording = stage === 7 ? twistReplays[0] : stage === 5 ? spinReplay : rollReplays[stage]
  for (const direction of [-1, 1]) {
    const run = new Run(stage)
    run.start()
    let started = false
    for (const keys of recording) {
      for (let i = 0; i < (stage === 7 ? 1 : 12); i++) {
        // 仅替换起转这一帧，保留录像里的展臂、抱板和松手时机。
        if (!started && keys.has('Space') && (stage !== 7 || instrument(run).action === '转体')) {
          run.step(dt, new Set(['Space']), { x: direction * .32, y: 0 })
          expect(run.spinTarget).toBe(direction * 360)
          started = true
        } else run.step(dt, keys)
      }
      if (started && (stage === 7 ? run.twistState === 'complete' : run.feats > 0)) break
    }
    expect(started).toBe(true)
    if (stage === 7) expect(run).toMatchObject({ twistState: 'complete', twist: direction * 360 })
    else {
      expect(Math.abs(run.rotation - direction * 360)).toBeLessThan(1)
      expect(run.bonusLabel).toContain(stage === 5 ? '转体 360°' : '侧滚穿')
    }
  }
})
