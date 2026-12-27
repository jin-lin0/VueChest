import type { Vector } from './types'

export const WORLD_WIDTH = 3600
export const WORLD_HEIGHT = 2400
export const TAU = Math.PI * 2
export const BOSS_TIMES = [120, 240, 360] as const
export const RUN_DURATION = BOSS_TIMES[BOSS_TIMES.length - 1]
export const BOSS_NAMES = ['棘轮哨卫', '裂隙织者', '星渊之眼']
export const BEACON_RADIUS = 95
export const CAPTURE_TIME = 3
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
