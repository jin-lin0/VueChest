import { describe, expect, it } from 'vitest'
import { Vector3 } from 'three'
import { RACING_CARS } from '../config'
import { createDriveState, drive, moveOnTrack, resolveStart } from '../driving'
import { crossedGate, isOutsideTrack } from '../track'
import { createPlayerData } from '../types'

const dt = 1 / 60
const car = RACING_CARS[0]
const gas = { throttle: 1, steer: 0, brake: 0, action: false }

describe('街机驾驶', () => {
  it('转向渐入，漂移产生侧滑，出弯只小喷一次并恢复抓地', () => {
    const d = createPlayerData()
    const state = createDriveState()
    d.speed = 32
    for (let i = 0; i < 75; i++) {
      const result = drive(d, state, car, { ...gas, steer: 1, brake: 1 }, dt, dt * i, 1, true)
      if (!i) expect(state.steering).toBeLessThan(0.5)
      expect(result.drifting).toBe(true)
    }
    expect(state.slip).toBeGreaterThan(0.25)
    expect(d.nitro).toBeGreaterThan(40)
    const before = d.speed
    expect(drive(d, state, car, gas, dt, 1.25, 1, true).released).toBe('perfect')
    expect(d.speed).toBeGreaterThan(before)
    for (let i = 76; i < 145; i++) {
      const result = drive(d, state, car, gas, dt, dt * i, 1, true)
      expect(result.released).toBe('none')
    }
    expect(state.mini).toBe('none')
    expect(state.slip).toBeCloseTo(0)
    expect(state.steering).toBeCloseTo(0)
  })

  it('手柄半油门、半刹车都按输入量计算', () => {
    const d = createPlayerData()
    const state = createDriveState()
    drive(d, state, car, { ...gas, throttle: 0.5 }, dt, 1, 1, true)
    expect(d.speed).toBeCloseTo(0.5 * car.acceleration * dt)
    d.speed = 10
    drive(d, state, car, { ...gas, throttle: 0, brake: 0.5 }, dt, 2, 1, true)
    expect(d.speed).toBeCloseTo(9.5)
  })

  it('两位玩家的完美起步与抢跑惩罚独立结算', () => {
    const first = createPlayerData(),
      second = createPlayerData()
    const early = createDriveState(),
      onTime = createDriveState()
    early.throttleAt = 1200
    onTime.throttleAt = 2980
    expect(resolveStart(first, car, early, 3000, 0.2)).toBe('burnout')
    expect(resolveStart(second, car, onTime, 3000, 0.2)).toBe('perfect')
    drive(first, early, car, gas, dt, 0.4, 1, true)
    drive(second, onTime, car, gas, dt, 0.4, 1, true)
    expect(first.speed).toBe(0)
    expect(second.speed).toBeGreaterThan(11)
    expect(second.nitro).toBe(55)
  })

  it.each([0, Math.PI / 4, Math.PI / 2])('墙面旋转 %f 仍按切线滑动，正撞损失更大', (angle) => {
    const along = new Vector3(Math.sin(angle), 0, Math.cos(angle))
    const normal = new Vector3(Math.cos(angle), 0, -Math.sin(angle))
    const points = [along.clone().multiplyScalar(-50), along.clone().multiplyScalar(50)]
    const hit = (offset: number) => {
      const d = createPlayerData()
      d.position = { x: normal.x * 9, z: normal.z * 9 }
      d.speed = 30
      d.rotation = angle + offset
      moveOnTrack(d, points, 20, dt)
      expect(isOutsideTrack(points, d.position.x, d.position.z, 20)).toBe(false)
      return d
    }
    const slide = hit(0.1)
    expect(slide.speed).toBeGreaterThan(29)
    expect(slide.position.x * along.x + slide.position.z * along.z).toBeGreaterThan(0.48)
    expect(hit(Math.PI / 2).speed).toBeLessThan(15)
  })

  it('驶近门楼和倒车过线都不算通过', () => {
    const points = [new Vector3(0, 0, 0), new Vector3(0, 0, 50)]
    expect(crossedGate(points, 0, 1, 20, 0, -1, { x: 0, z: -0.5 })).toBe(false)
    expect(crossedGate(points, 0, 1, 20, 0, 1, { x: 0, z: -0.1 })).toBe(false)
    expect(crossedGate(points, 0, 1, 20, 0, -1, { x: 0, z: 0.1 })).toBe(true)
  })
})
