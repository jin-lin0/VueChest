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
  it('同样全油门时各车达到标称极速，常规极速差距不超过 12 km/h', () => {
    const speeds = RACING_CARS.map((model) => {
      const data = createPlayerData()
      const state = createDriveState()
      for (let frame = 0; frame < 300; frame++) {
        drive(data, state, model, gas, dt, dt * frame, true)
      }
      expect(data.speed * 5).toBeCloseTo(model.speed)
      return data.speed * 5
    })
    expect(Math.max(...speeds) - Math.min(...speeds)).toBeLessThanOrEqual(12)
    expect(speeds[2]).toBeGreaterThan(Math.max(speeds[0], speeds[1], speeds[3]))
  })

  it('同速满舵时风暴转向最快，烈焰最慢，同一辆车高速时转向衰减', () => {
    const turn = (model: typeof car, speed: number) => {
      const data = createPlayerData()
      const state = createDriveState()
      data.speed = speed
      drive(data, state, model, { ...gas, steer: 1 }, dt, 0, true)
      return data.rotation
    }
    const [balanced, drift, fast, nitro] = RACING_CARS.map((model) => turn(model, 20))
    expect(drift).toBeGreaterThan(Math.max(balanced, nitro))
    expect(fast).toBeLessThan(Math.min(balanced, nitro))
    expect(turn(car, 35)).toBeLessThan(turn(car, 20))
    expect(turn(car, 54)).toBeCloseTo(turn(car, car.speed / 5), 8)
  })

  it('相同油门下闪电起步最快，满罐持续加速时幻影最持久', () => {
    const runs = RACING_CARS.map((model) => {
      const data = createPlayerData()
      const state = createDriveState()
      data.nitro = model.nitroCapacity
      for (let i = 0; i < 30; i++) drive(data, state, model, gas, dt, dt * i, true)
      const start = data.speed
      let frames = 0
      while (data.nitro > 0 && frames < 600) {
        drive(data, state, model, { ...gas, action: true }, dt, 0.5 + frames * dt, true)
        frames++
      }
      expect(data.nitro).toBe(0)
      return { start, frames }
    })
    expect(runs[0].start).toBeGreaterThan(Math.max(...runs.slice(1).map((run) => run.start)))
    expect(runs[3].frames).toBeGreaterThan(Math.max(...runs.slice(0, 3).map((run) => run.frames)))
  })

  it('漂移能力同时影响蓄力和同等级小喷的提速', () => {
    const run = (driftGain: number) => {
      const model = { ...car, driftGain }
      const data = createPlayerData()
      const state = createDriveState()
      data.speed = 25
      for (let frame = 0; frame < 30; frame++) {
        drive(data, state, model, { ...gas, brake: 1, steer: 1 }, dt, dt * frame, true)
      }
      const charge = data.driftCharge
      const result = drive(data, state, model, gas, dt, 0.5, true)
      return { charge, level: result.released, speed: data.speed }
    }
    const normal = run(1)
    const specialist = run(1.24)
    expect(specialist.level).toBe('good')
    expect(specialist.level).toBe(normal.level)
    expect(specialist.charge).toBeGreaterThan(normal.charge)
    expect(specialist.speed).toBeGreaterThan(normal.speed)
  })

  it('转向渐入，漂移产生侧滑，出弯只小喷一次并恢复抓地', () => {
    const d = createPlayerData()
    const state = createDriveState()
    d.speed = 32
    for (let i = 0; i < 75; i++) {
      const result = drive(d, state, car, { ...gas, steer: 1, brake: 1 }, dt, dt * i, true)
      if (!i) expect(state.steering).toBeLessThan(0.5)
      expect(result.drifting).toBe(true)
    }
    expect(state.slip).toBeGreaterThan(0.25)
    expect(d.nitro).toBeGreaterThan(40)
    const before = d.speed
    expect(drive(d, state, car, gas, dt, 1.25, true).released).toBe('perfect')
    expect(d.speed).toBeGreaterThan(before)
    for (let i = 76; i < 145; i++) {
      const result = drive(d, state, car, gas, dt, dt * i, true)
      expect(result.released).toBe('none')
    }
    expect(state.mini).toBe('none')
    expect(state.slip).toBeCloseTo(0)
    expect(state.steering).toBeCloseTo(0)
  })

  it('手柄半油门、半刹车都按输入量计算', () => {
    const d = createPlayerData()
    const state = createDriveState()
    drive(d, state, car, { ...gas, throttle: 0.5 }, dt, 1, true)
    expect(d.speed).toBeCloseTo(0.5 * car.acceleration * dt)
    d.speed = 10
    drive(d, state, car, { ...gas, throttle: 0, brake: 0.5 }, dt, 2, true)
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
    drive(first, early, car, gas, dt, 0.4, true)
    drive(second, onTime, car, gas, dt, 0.4, true)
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
