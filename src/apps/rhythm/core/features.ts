import { superFlux } from './superflux'
import { detectAttacks } from './attacks'

/**
 * 计算能量包络：按 hopSize 分帧，每帧取 RMS。
 * 返回的数组下标 i 对应时间 i * hopSize / sampleRate。
 */
export function energyEnvelope(samples: Float32Array, hopSize: number): Float32Array {
  const frames = Math.floor(samples.length / hopSize)
  const env = new Float32Array(frames)
  for (let f = 0; f < frames; f++) {
    const start = f * hopSize
    let sum = 0
    for (let i = 0; i < hopSize; i++) {
      const s = samples[start + i]
      sum += s * s
    }
    env[f] = Math.sqrt(sum / hopSize)
  }
  return env
}

export interface FeatureInput {
  samples: Float32Array
  sampleRate: number
  hopSize: number
}

/** 每首曲子只算一次频谱。难度切换只筛选起音，无需重复 FFT。 */
export function extractFeatures({ samples, sampleRate, hopSize }: FeatureInput) {
  const frameDuration = hopSize / sampleRate
  const fftSize = 2 ** Math.round(Math.log2(sampleRate * 0.044))
  const rms = energyEnvelope(samples, hopSize)
  const flux = superFlux(samples, sampleRate, { hopSize, fftSize, centered: true })
  const attacks = detectAttacks(flux, frameDuration)

  // 频谱窗会把尖锐的瞬态提前。仅在附近有明显能量跃升时用波形前沿细化时间。
  for (const attack of attacks) {
    const frame = Math.round(attack.time / frameDuration)
    let best = -1
    let delta = 0
    for (let j = Math.max(0, frame - 2); j <= Math.min(rms.length - 1, frame + 2); j++) {
      const rise = rms[j] - (rms[j - 1] ?? 0)
      if (rise > delta && rise > 0.4 * rms[j]) {
        best = j
        delta = rise
      }
    }
    if (best < 0) continue
    const floor = Math.max(rms[best] * 0.35, (rms[best - 1] ?? 0) * 2)
    const start = best * hopSize
    for (let j = start; j < start + hopSize; j++) {
      if (Math.abs(samples[j]) < floor) continue
      attack.time = j / sampleRate
      break
    }
  }
  return { attacks, rms, frameDuration }
}
