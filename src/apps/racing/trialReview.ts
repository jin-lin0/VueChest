import { TIME_TRIAL_LAPS } from './game'

// 分段时间按发车时刻累计。比较单段、单圈时必须分别扣除两次比赛各自的起始时间。
export function reviewTrial(splits: number[], gates: number, previous?: number[]) {
  if (gates <= 0 || splits.length !== gates * TIME_TRIAL_LAPS) return null
  const baseline = previous?.length === splits.length ? previous : undefined
  const elapsed = (times: number[], from: number, to: number) => times[to] - (times[from - 1] ?? 0)
  const laps = Array.from({ length: TIME_TRIAL_LAPS }, (_, index) => {
    const from = index * gates
    const end = from + gates - 1
    const duration = elapsed(splits, from, end)
    return { duration, delta: baseline ? duration - elapsed(baseline, from, end) : null }
  })
  let loss: { index: number; lap: number; sector: number; delta: number } | null = null
  if (baseline) {
    for (let index = 0; index < splits.length; index++) {
      const delta = elapsed(splits, index, index) - elapsed(baseline, index, index)
      if (delta >= 0.005 && (!loss || delta > loss.delta)) {
        loss = { index, lap: Math.floor(index / gates) + 1, sector: (index % gates) + 1, delta }
      }
    }
  }
  return { laps, loss }
}
