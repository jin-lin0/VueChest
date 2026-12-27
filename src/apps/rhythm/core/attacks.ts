import { pickPeaksWithStrength, type OnsetWithStrength } from './superflux'

export type Attack = OnsetWithStrength

export function percentileOf(values: number[], p: number): number {
  if (!values.length) return 0
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.max(0, Math.min(sorted.length - 1, Math.floor(sorted.length * p)))]
}

/** 起音门槛跟随局部响度变化。用峰值的高分位排除静音段底噪。 */
export function detectAttacks(odf: Float32Array | number[], frameDuration: number): Attack[] {
  if (!(frameDuration > 0)) return []
  const radius = Math.max(2, Math.round(0.22 / frameDuration))
  const peaks = pickPeaksWithStrength(odf, frameDuration, 1.45, 0.065, radius)
  const floor =
    percentileOf(
      peaks.map((p) => p.strength),
      0.99,
    ) * 0.035
  return peaks.filter((p) => p.strength > floor)
}

interface TimingOptions {
  duration: number
  bpm: number
  offset: number
  beatBias: number
  targetDensity: number
  minInterval: number
  adaptiveWindow: number
  maxSilence: number
}

/**
 * 用邻近数拍的起音估计局部拍相。自由速度、三连音等相位分散时，
 * 向量相互抵消，弱化 BPM 偏好。偏好只用于排序，时间戳始终取原峰。
 */
function beatAffinity(points: Attack[], index: number, bpm: number, offset: number) {
  if (!(bpm > 0)) return 0
  const time = points[index].time
  const beat = 60 / bpm
  const phase = (t: number) => Math.cos((2 * Math.PI * (t - time)) / beat)
  // 相邻八分音符等强时局部基频会抵消，保留轻量的全曲相位偏好。
  let sum = 0
  let weight = 0
  for (const direction of [-1, 1]) {
    for (let j = index + direction; points[j]; j += direction) {
      const p = points[j]
      if (Math.abs(time - p.time) > 4 * beat) break
      const w = Math.min(2, p.strength / points[index].strength)
      sum += w * phase(p.time)
      weight += w
    }
  }
  const local = weight ? Math.max(0, sum / weight) : 0
  return 0.8 * local + 0.2 * Math.max(0, phase(offset)) ** 4
}

export function selectAttacks(points: Attack[], options: TimingOptions): Attack[] {
  const {
    duration,
    bpm,
    offset,
    beatBias,
    targetDensity,
    minInterval,
    adaptiveWindow,
    maxSilence,
  } = options
  if (!points.length || targetDensity <= 0 || duration <= 0) return []

  const span = adaptiveWindow > 0 ? adaptiveWindow : duration
  const ranked = points.map((point, index) => ({
    point,
    index,
    group: Math.floor(point.time / span),
    score: point.strength * (1 + (beatBias - 1) * beatAffinity(points, index, bpm, offset)),
  }))
  // 按强度全局竞争，间隔限制也跨分段生效，避免在边界出现连击。
  const chosen = new Set<Attack>()
  const blocked = new Uint8Array(points.length)
  const counts = new Map<number, number>()
  function select({ point, index }: (typeof ranked)[number]) {
    chosen.add(point)
    blocked[index] = 1
    for (const direction of [-1, 1]) {
      for (let j = index + direction; points[j]; j += direction) {
        if (Math.abs(points[j].time - point.time) + 1e-6 >= minInterval) break
        blocked[j] = 1
      }
    }
  }
  for (const item of [...ranked].sort((a, b) => b.score - a.score)) {
    if (blocked[item.index]) continue
    const { group } = item
    const seconds = Math.min(span, duration - group * span)
    const quota = Math.max(1, Math.round(seconds * targetDensity))
    const count = counts.get(group) ?? 0
    if (count >= quota) continue
    select(item)
    counts.set(group, count + 1)
  }

  // 密度配额可能被一小段强音耗尽。只从有起音的空档补选，休止段自然留白。
  if (maxSilence > 0) {
    let previous = points[0].time
    let start = 0
    for (let i = 0; i <= ranked.length; i++) {
      const gap = i > 0 && (i === ranked.length || points[i].time - points[i - 1].time > maxSilence)
      if (!gap && !chosen.has(points[i])) continue
      // 真正的留白在此截断，不让前奏、间奏或尾奏挤出额外的弱音。
      const next = gap ? points[i - 1].time : points[i].time
      while (next - previous > maxSilence && start < i) {
        let best = -1
        for (let j = start; j < i; j++) {
          if (blocked[j]) continue
          if (ranked[j].point.time - previous > maxSilence && best >= 0) break
          if (best < 0 || ranked[j].score >= ranked[best].score) best = j
        }
        if (best < 0) break
        select(ranked[best])
        previous = ranked[best].point.time
        start = best + 1
      }
      previous = points[i]?.time ?? next
      start = gap && !chosen.has(points[i]) ? i : i + 1
    }
  }
  return points.filter((p) => chosen.has(p))
}

/** 沿真实时间轴扫描延音。容忍短暂能量波动，收尾给下一个击打留出松手时间。 */
export function detectHolds(
  active: Attack[],
  rms: Float32Array | number[],
  frameDuration: number,
  duration: number,
  percentile: number,
  attacks = active,
): Map<number, number> {
  const holds = new Map<number, number>()
  if (!(frameDuration > 0) || !rms.length) return holds
  const sorted = Float32Array.from(rms).sort()
  const threshold = Math.max(
    1e-5,
    sorted[Math.min(sorted.length - 1, Math.max(0, Math.floor(sorted.length * percentile)))],
    sorted[Math.floor(sorted.length * 0.95)] * 0.08,
  )
  const grace = Math.ceil(0.055 / frameDuration)
  let cursor = 0
  const minimum = 0.42
  for (let i = 0; i < active.length; i++) {
    const start = active[i].time
    let limit = Math.min(duration, start + 2, (active[i + 1]?.time ?? Infinity) - 0.12)
    // 简单谱面省略的重音仍会中断延音，避免把一串鼓点合成长按。
    while (cursor < attacks.length && attacks[cursor].time <= start) cursor++
    for (let j = cursor; j < attacks.length && attacks[j].time < limit; j++) {
      if (attacks[j].strength >= active[i].strength * 0.6) {
        limit = attacks[j].time
        break
      }
    }
    if (limit - start < minimum) continue
    let last = Math.floor(start / frameDuration)
    for (let j = last; j < rms.length && j * frameDuration < limit; j++) {
      if (rms[j] >= threshold) last = j
      else if (j - last >= grace) break
    }
    const seconds = Math.min(limit, (last + 1) * frameDuration) - start
    if (seconds >= minimum) holds.set(start, seconds)
  }
  return holds
}
