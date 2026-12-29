import type { Vector } from './types'

export const WORLD_WIDTH = 3600
export const WORLD_HEIGHT = 2400
export const TAU = Math.PI * 2
export const BOSS_TIMES = [120, 240, 360] as const
export const RUN_DURATION = BOSS_TIMES[BOSS_TIMES.length - 1]
export const BOSS_NAMES = ['棘轮哨卫', '裂隙织者', '星渊之眼']
export const BEACON_RADIUS = 95
export const CAPTURE_TIME = 3
export const GATE_RADIUS = 57
export const GATE_COUNT = 3
export const BOUNTY = 8
export const SHIELD = 20
export const ENEMY_CAP = 96
export const COMBO_WINDOW = 2.5

// 三分钟后额外提高生命成长，终局战的援军沿用第十二波的强度。
export function enemyHealthCurve(elapsed: number) {
  const time = Math.min(elapsed, RUN_DURATION)
  return 1 + time * 0.0105 + Math.max(0, time - 180) * 0.0012
}
export const enemyDamageCurve = (elapsed: number) => 1 + Math.min(elapsed, RUN_DURATION) * 0.001
export const enemySpeedCurve = (wave: number) => 1 + 0.036 * wave
export const cores = {
  wind: { title: '逐风', effect: '移速 +12% · 冲刺冷却 −25%', color: '#6feaff' },
  aegis: { title: '铁壁', effect: `连续 8 秒未受击，回满 ${SHIELD} 护盾`, color: '#7fface' },
  blaze: { title: '赤焰', effect: '连击达到 10 时，攻速 +35%', color: '#ff975d' },
} as const
export const STEP = 1 / 60
export const clamp = (value: number, min: number, max: number) =>
  Math.max(min, Math.min(max, value))
export const distanceSquared = (a: Vector, b: Vector) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2
export const pointAt = (a: Vector, angle: number, length: number) => ({
  x: a.x + Math.cos(angle) * length,
  y: a.y + Math.sin(angle) * length,
})
export const angleTo = (a: Vector, b: Vector) => Math.atan2(b.y - a.y, b.x - a.x)

export function compactInPlace<T>(items: T[], keep: (item: T) => boolean) {
  let write = 0
  for (const item of items) if (keep(item)) items[write++] = item
  items.length = write
}
