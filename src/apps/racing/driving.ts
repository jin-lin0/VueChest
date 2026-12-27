import type { Vector3 } from 'three'
import { RACING_PHYSICS as physics, RACING_DRIFT as drift, type RacingCar } from './config'
import { driftBoostMultiplier, driftLevel, perfectStart, type DriftLevel } from './rules'
import { queryTrack } from './track'
import type { PlayerData } from './types'

export interface DriveInput {
  steer: number
  throttle: number
  brake: number
  action: boolean
}

export const MINI_BOOST = {
  none: { duration: 0, color: 0x66ccff },
  good: { duration: 0.32, color: 0x38cfff },
  great: { duration: 0.55, color: 0xad6bff },
  perfect: { duration: 0.8, color: 0xff9138 },
}

export function createDriveState() {
  return {
    steering: 0,
    slip: 0,
    driftDirection: 0,
    mini: 'none' as DriftLevel,
    miniUntil: 0,
    throttleAt: null as number | null,
    burnoutUntil: 0,
  }
}

export type DriveState = ReturnType<typeof createDriveState>

export function resolveStart(
  data: PlayerData,
  car: RacingCar,
  state: DriveState,
  goAt: number,
  time: number,
) {
  const offset = state.throttleAt === null ? Infinity : (state.throttleAt - goAt) / 1000
  const result = perfectStart(offset, car.perfectStartWindow)
  if (result === 'perfect') {
    data.speed = Math.max(data.speed, 11)
    data.nitro = Math.min(car.nitroCapacity, data.nitro + 15)
  } else if (result === 'burnout') state.burnoutUntil = time + 0.65
  return result
}

// 把预测位置投影到赛道边缘，保留切向位移。碰撞强度取速度在外法线上的比例。
export function moveOnTrack(
  data: PlayerData,
  points: Vector3[],
  width: number,
  dt: number,
  heading = data.rotation,
) {
  if (width <= 2) {
    data.speed *= physics.WALL_BLOCK_KEEP
    return 1
  }
  const dx = Math.sin(heading) * data.speed * dt
  const dz = Math.cos(heading) * data.speed * dt
  const x = data.position.x + dx
  const z = data.position.z + dz
  const q = queryTrack(points, x, z)
  const limit = Math.max(0, width / 2 - 1)
  if (q.dist <= limit) {
    data.position.x = x
    data.position.z = z
    return 0
  }

  const a = points[q.segIndex]
  const b = points[(q.segIndex + 1) % points.length]
  const nx = (x - a.x - (b.x - a.x) * q.segParam) / q.dist
  const nz = (z - a.z - (b.z - a.z) * q.segParam) / q.dist
  const excess = q.dist - Math.max(0, limit - 1e-6)
  data.position.x = x - nx * excess
  data.position.z = z - nz * excess
  const impact = Math.min(1, Math.max(0, (dx * nx + dz * nz) / (Math.hypot(dx, dz) || 1)))
  const loss =
    (1 - physics.WALL_SLIDE_KEEP) * impact +
    (physics.WALL_SLIDE_KEEP - physics.WALL_BLOCK_KEEP) * impact ** 3
  data.speed *= (1 - loss) ** (dt * 60)
  if (impact > 0.65) data.driftCharge = 0
  return impact
}

/** 玩家和 AI 共用转向上限，氮气加速时仍按车辆常规极速计算衰减。 */
export function turnRate(car: RacingCar, speedRatio: number, drifting: boolean) {
  return (
    ((physics.STEER_RATE * car.handling) / 100) *
    (1 - physics.STEER_SPEED_LOSS * speedRatio) *
    (drifting ? drift.TURN_MULTIPLIER : 1)
  )
}

export function drive(
  data: PlayerData,
  state: DriveState,
  car: RacingCar,
  input: DriveInput,
  dt: number,
  time: number,
  allowNitro: boolean,
) {
  const baseMax = car.speed / 5
  const tank = allowNitro && input.action && data.speed > 1 && data.nitro > 0
  const turbo = tank || data.boostUntil > time
  const ratio = Math.min(Math.abs(data.speed) / baseMax, 1)
  const direction =
    data.speed > drift.MIN_DRIFT_SPEED && input.brake >= 0.25 && Math.abs(input.steer) > 0.1
      ? Math.sign(input.steer)
      : 0
  let released: DriftLevel = 'none'
  if (state.miniUntil <= time) state.mini = 'none'
  if (state.driftDirection && direction !== state.driftDirection) {
    if (!direction && data.speed > drift.MIN_DRIFT_SPEED) {
      released = driftLevel(data.driftCharge)
      if (released !== 'none') {
        state.mini = released
        state.miniUntil = time + MINI_BOOST[released].duration
        data.speed = Math.min(
          data.speed * driftBoostMultiplier(released, car.driftGain),
          baseMax * drift.BOOST_MAX_SPEED_MULTIPLIER,
        )
      }
    }
    data.driftCharge = 0
  }
  state.driftDirection = direction
  if (direction) {
    const amount = car.driftGain * Math.max(0.35, ratio) * dt
    data.driftCharge = Math.min(100, data.driftCharge + drift.CHARGE_RATE * amount)
    if (allowNitro)
      data.nitro = Math.min(car.nitroCapacity, data.nitro + drift.NITRO_GAIN_RATE * amount)
  }
  if (tank) data.nitro = Math.max(0, data.nitro - drift.NITRO_DRAIN_RATE * car.nitroDrain * dt)

  // 车头先转入弯心，速度方向滞后，松开漂移后轮胎重新抓地。
  const response = input.steer && input.steer * state.steering >= 0 ? 14 : 22
  state.steering += (input.steer - state.steering) * (1 - Math.exp(-response * dt))
  if (Math.abs(data.speed) > physics.MIN_STEER_SPEED) {
    const yaw = turnRate(car, ratio, Boolean(direction))
    data.rotation += state.steering * yaw * dt * Math.sign(data.speed)
  }
  const targetSlip = direction ? state.steering * (0.17 + 0.22 * ratio) : 0
  state.slip += (targetSlip - state.slip) * (1 - Math.exp(-(direction ? 8 : 13) * dt))

  const maxSpeed =
    baseMax *
    (turbo ? drift.BOOST_MAX_SPEED_MULTIPLIER : driftBoostMultiplier(state.mini, car.driftGain))
  const gas = time >= state.burnoutUntil ? input.throttle : 0
  if (data.speed > maxSpeed) data.speed = Math.max(maxSpeed, data.speed - 32 * dt)
  else if (gas > 0) {
    if (data.speed < 0) data.speed = Math.min(0, data.speed + physics.BRAKE_DECEL * gas * dt)
    else {
      const accel = car.acceleration * (1 - (0.7 * data.speed) / maxSpeed)
      data.speed = Math.min(
        maxSpeed,
        data.speed + accel * gas * dt * (turbo || state.mini !== 'none' ? 1.22 : 1),
      )
    }
  } else if (!input.brake) {
    data.speed =
      Math.sign(data.speed) * Math.max(0, Math.abs(data.speed) - physics.COAST_DECEL * dt)
  }
  if (direction) data.speed *= drift.SPEED_RETENTION ** (dt * 60)
  else if (input.brake > 0) {
    data.speed = Math.max(
      -maxSpeed * physics.REVERSE_MAX_RATIO,
      data.speed - physics.BRAKE_DECEL * input.brake * dt,
    )
  }
  return { drifting: Boolean(direction), boosting: turbo || state.mini !== 'none', released }
}
