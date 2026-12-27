// 音频分析：解码 → BPM 检测 → 起音点(onset)检测。
//
// 这一层刻意只依赖 Web Audio 的标准类型（AudioBuffer），不碰 DOM、不碰 Vue，
// 便于在 Vitest 里用构造好的 AudioBuffer-like 对象直接测。

import { spectralFlux, pickPeaks } from './spectral'
import { energyEnvelope, extractFeatures, type FeatureInput } from './features'
export { energyEnvelope } from './features'

export interface AnalyzeResult extends ReturnType<typeof extractFeatures> {
  duration: number
  sampleRate: number
  bpm: number
  rawBpm: number
  offset: number
  rawOffset: number
}

/**
 * 把多声道混为单声道（求均值）。
 * 分析只关心能量包络，立体声信息无用且翻倍开销。
 */
export function toMono(
  buffer: Pick<AudioBuffer, 'numberOfChannels' | 'length' | 'getChannelData'>,
) {
  const { numberOfChannels, length } = buffer
  if (numberOfChannels === 1) return buffer.getChannelData(0)

  const out = new Float32Array(length)
  for (let ch = 0; ch < numberOfChannels; ch++) {
    const data = buffer.getChannelData(ch)
    for (let i = 0; i < length; i++) out[i] += data[i]
  }
  for (let i = 0; i < length; i++) out[i] /= numberOfChannels
  return out
}

export interface OnsetOptions {
  /** 分帧步长（样本数），默认 512 ≈ 10.7ms @48kHz */
  hopSize?: number
  /** 局部均值的窗口半径（帧数） */
  windowRadius?: number
  /** 阈值系数：超过局部均值的多少倍才算起音 */
  threshold?: number
  /** 两次起音的最小间隔（秒），去抖 */
  minInterval?: number
  /** FFT 窗长 */
  fftSize?: number
  /** 谱通量统计的频率范围（Hz） */
  minHz?: number
  maxHz?: number
  /**
   * 检测方式。默认 spectral（谱通量），落点质量明显更好；
   * energy（能量差分）快约 40 倍，仅在需要粗略估算时使用。
   */
  method?: 'spectral' | 'energy'
}

/** 独立谱通量检测参数。自动制谱使用 features.ts 的 SuperFlux。 */
const DEFAULT_ONSET_OPTIONS: Required<OnsetOptions> = {
  hopSize: 512,
  windowRadius: 20,
  threshold: 1.8,
  minInterval: 0.2,
  fftSize: 1024,
  minHz: 20,
  maxHz: 8000,
  method: 'spectral',
}

/** 能量包络的正向差分：便宜但对打击起音不敏感 */
function energyFlux(samples: Float32Array, hopSize: number): Float32Array {
  const env = energyEnvelope(samples, hopSize)
  const flux = new Float32Array(env.length)
  for (let i = 1; i < env.length; i++) flux[i] = Math.max(0, env[i] - env[i - 1])
  return flux
}

/**
 * 起音点检测：谱通量（或能量差分）+ 局部自适应阈值 + 峰值挑选。
 */
export function detectOnsets(
  buffer: Pick<AudioBuffer, 'numberOfChannels' | 'length' | 'getChannelData' | 'sampleRate'>,
  options: OnsetOptions = {},
): number[] {
  const opts = { ...DEFAULT_ONSET_OPTIONS, ...options }
  const { hopSize, windowRadius, threshold, minInterval, method } = opts

  const mono = toMono(buffer)
  const flux =
    method === 'energy'
      ? energyFlux(mono, hopSize)
      : spectralFlux(mono, buffer.sampleRate, {
          hopSize,
          fftSize: opts.fftSize,
          minHz: opts.minHz,
          maxHz: opts.maxHz,
        })

  if (flux.length < 3) return []

  const frameDuration = hopSize / buffer.sampleRate
  return pickPeaks(flux, frameDuration, threshold, minInterval, windowRadius)
}

/** 起点强度函数：倍频消歧用能量差分即可（只看周期性，不需要精确落点） */
function fluxOf(
  buffer: Pick<AudioBuffer, 'numberOfChannels' | 'length' | 'getChannelData' | 'sampleRate'>,
  hopSize: number,
) {
  return energyFlux(toMono(buffer), hopSize)
}

/**
 * 自相关打分：flux 与自身延迟 lag 帧的相关度。
 * 拍周期上会出现峰值，用来判断某个候选 BPM 的可信度。
 */
function autocorrelationScore(flux: Float32Array, bpm: number, frameDur: number): number {
  const lag = Math.round(60 / bpm / frameDur)
  if (lag < 2 || lag >= flux.length / 2) return 0

  // 只取中段，避开前奏/尾奏的安静片段
  const start = flux.length * frameDur > 60 ? Math.round(30 / frameDur) : 0
  const end = Math.min(flux.length - lag - 1, Math.round(150 / frameDur))
  if (end <= start) return 0

  let sum = 0
  for (let i = start; i < end; i++) sum += flux[i] * flux[i + lag]
  return sum / (end - start)
}

/**
 * 倍频消歧：BPM 检测常把慢歌判成 2 倍速（如 75 判成 150）。
 *
 * 判据不能是「半速得分接近原速」——等间隔脉冲隔一拍取样天然也对齐，
 * 实测合成信号里 60/120 的得分比可达 0.96，用「接近」会把正确的 120 误降到 60。
 *
 * 真正的信号是：若原速里存在「强拍-弱拍」交替（即真实拍是慢的那层），
 * 半速只命中强拍，得分会**超过**原速。所以要求半速得分严格更高才降。
 *
 * 实测《起风了》：检测值 150 得分 4.53e-4，半速 75 得分 4.36e-4 —— 未超过，
 * 因此代码不会自动降；这类模糊情况交给 UI 上的「½ 速」按钮由人耳裁决。
 */
export function resolveOctave(
  buffer: Pick<AudioBuffer, 'numberOfChannels' | 'length' | 'getChannelData' | 'sampleRate'>,
  bpm: number,
  hopSize = 512,
  /** 半速得分需达到原速的这个倍数才降（>1 表示必须更优） */
  ratio = 1.05,
): number {
  if (bpm <= 0) return bpm

  return octaveFromFlux(fluxOf(buffer, hopSize), bpm, hopSize / buffer.sampleRate, ratio)
}

function octaveFromFlux(flux: Float32Array, bpm: number, frameDur: number, ratio: number) {
  let best = bpm
  let bestScore = autocorrelationScore(flux, bpm, frameDur)

  // 逐层往下试半速（150 → 75 → 37.5），不低于 60 BPM
  for (let candidate = bpm / 2; candidate >= 60; candidate /= 2) {
    const score = autocorrelationScore(flux, candidate, frameDur)
    if (bestScore > 0 && score >= bestScore * ratio) {
      best = candidate
      bestScore = score
    } else break
  }
  return Math.round(best * 10) / 10
}

/** 仅衡量起音与固定速度的吻合程度，切分与变速同样会使该值降低。 */
export function gridAlignment(onsets: number[], bpm: number, offset = 0, tolerance = 0.04): number {
  if (!onsets.length || bpm <= 0) return 0
  const beat = 60 / bpm
  let hit = 0
  for (const o of onsets) {
    const rel = o - offset
    const phase = ((rel % beat) + beat) % beat
    if (Math.min(phase, beat - phase) <= tolerance) hit++
  }
  return (hit / onsets.length) * 100
}

/**
 * 用 onset 自身反推首拍相位。
 *
 * 为什么需要：web-audio-beat-detector 给出的 offset 常有小误差，
 * 实测《起风了》它给 0.0347s，但 onset 的真实相位接近 0——
 * 这 35ms 的偏差正好卡在 40ms 判定容差边缘，导致对齐率从 61.3% 崩到 21.5%。
 * 谱面全体偏移 35ms 玩家是能感觉到的（Perfect 窗口才 ±40ms）。
 *
 * 做法：把每个 onset 折叠到一个拍周期内，用圆均值求主相位。
 * 用圆均值而非算术均值，是因为相位是环形量——0.01s 和 0.39s
 * （拍长 0.4s）实际上很接近，算术平均会得出错误的 0.2s。
 */
export function refineOffset(onsets: number[], bpm: number, fallback = 0): number {
  if (onsets.length < 8 || bpm <= 0) return fallback
  const beat = 60 / bpm

  let sinSum = 0
  let cosSum = 0
  for (const o of onsets) {
    const angle = (2 * Math.PI * (((o % beat) + beat) % beat)) / beat
    sinSum += Math.sin(angle)
    cosSum += Math.cos(angle)
  }
  // 向量长度过短说明相位分散、无明确拍点，此时不覆盖原值
  const strength = Math.hypot(sinSum, cosSum) / onsets.length
  if (strength < 0.1) return fallback

  let mean = Math.atan2(sinSum, cosSum)
  if (mean < 0) mean += 2 * Math.PI
  return (mean / (2 * Math.PI)) * beat
}

/** 发送的是单声道副本，不能转移播放用 AudioBuffer 的底层存储。 */
async function analyzeFeatures(buffer: AudioBuffer, signal?: AbortSignal) {
  signal?.throwIfAborted()
  const sampleRate = buffer.sampleRate
  const mono = toMono(buffer)
  const input: FeatureInput = {
    samples: buffer.numberOfChannels === 1 ? mono.slice() : mono,
    sampleRate,
    hopSize: Math.round(sampleRate * 0.01),
  }
  if (typeof Worker === 'undefined') return extractFeatures(input)
  const worker = new Worker(new URL('./analysis.worker.ts', import.meta.url), { type: 'module' })
  let abort: () => void
  try {
    return await new Promise<ReturnType<typeof extractFeatures>>((resolve, reject) => {
      worker.onmessage = (event) => resolve(event.data)
      worker.onerror = (event) => reject(new Error(event.message || '音频分析失败'))
      abort = () => reject(signal?.reason)
      signal?.addEventListener('abort', abort, { once: true })
      worker.postMessage(input, [input.samples.buffer])
    })
  } finally {
    signal?.removeEventListener('abort', abort!)
    worker.terminate()
  }
}

async function guessTempo(buffer: AudioBuffer) {
  try {
    const { guess } = await import('web-audio-beat-detector')
    const { bpm, offset } = await guess(buffer)
    if (Number.isFinite(bpm) && bpm > 0 && Number.isFinite(offset)) return { bpm, offset }
  } catch {
    // 短音频和自由速度可能无法估速，仍可根据真实起音制谱。
  }
}

export async function analyze(buffer: AudioBuffer, signal?: AbortSignal): Promise<AnalyzeResult> {
  const [features, tempo] = await Promise.all([analyzeFeatures(buffer, signal), guessTempo(buffer)])
  signal?.throwIfAborted()
  const times = features.attacks.map((p) => p.time)
  const rawBpm = tempo?.bpm ?? estimateBpmFromOnsets(times)
  const rawOffset = tempo?.offset ?? times[0] ?? 0
  const flux = features.rms.map((v, i, rms) => Math.max(0, v - (rms[i - 1] ?? 0)))
  const bpm = rawBpm > 0 ? octaveFromFlux(flux, rawBpm, features.frameDuration, 1.05) : 0
  return {
    ...features,
    duration: buffer.duration,
    sampleRate: buffer.sampleRate,
    bpm,
    rawBpm,
    offset: refineOffset(times, bpm, rawOffset),
    rawOffset,
  }
}

/** 用 onset 间隔的中位数粗估 BPM，并折叠到 90-180 区间 */
export function estimateBpmFromOnsets(onsets: number[]): number {
  if (onsets.length < 4) return 0
  const gaps: number[] = []
  for (let i = 1; i < onsets.length; i++) gaps.push(onsets[i] - onsets[i - 1])
  gaps.sort((a, b) => a - b)
  const median = gaps[Math.floor(gaps.length / 2)]
  if (median <= 0) return 0

  let bpm = 60 / median
  while (bpm < 90) bpm *= 2
  while (bpm > 180) bpm /= 2
  return Math.round(bpm * 10) / 10
}
