import { describe, it, expect } from 'vitest'
import {
  createRng,
  generateBeatmap,
  beatmapDensity,
  difficultyLabel,
  isHold,
  noteEndTime,
  type GenerateOptions,
} from '../beatmap'
import { detectAttacks, detectHolds, percentileOf } from '../attacks'
import { extractFeatures } from '../features'

function chart(
  params: {
    songId: string
    title: string
    bpm: number
    offset: number
    duration: number
    odf: Float32Array
    frameDuration: number
  },
  options?: GenerateOptions,
) {
  return generateBeatmap(
    { ...params, attacks: detectAttacks(params.odf, params.frameDuration) },
    options,
  )
}

/**
 * 构造一条 odf 曲线：在指定时间点放置指定强度的峰，其余为低底噪。
 * frameDuration 固定 512/48000 ≈ 10.67ms。
 */
const FRAME_DUR = 512 / 48000

function makeOdf(peaks: { time: number; strength: number }[], duration: number) {
  const n = Math.ceil(duration / FRAME_DUR)
  const odf = new Float32Array(n)
  odf.fill(0.1) // 底噪
  for (const p of peaks) {
    const i = Math.round(p.time / FRAME_DUR)
    if (i >= 0 && i < n) odf[i] = p.strength
  }
  return odf
}

describe('createRng', () => {
  it('同种子产生相同序列（谱面可复现）', () => {
    const a = createRng(42)
    const b = createRng(42)
    expect(Array.from({ length: 20 }, () => a())).toEqual(Array.from({ length: 20 }, () => b()))
  })

  it('不同种子产生不同序列', () => {
    expect(createRng(1)()).not.toBe(createRng(2)())
  })

  it('输出落在 [0,1)', () => {
    const rng = createRng(7)
    for (let i = 0; i < 500; i++) {
      const v = rng()
      expect(v).toBeGreaterThanOrEqual(0)
      expect(v).toBeLessThan(1)
    }
  })
})

describe('generateBeatmap', () => {
  const base = {
    songId: 's',
    title: 't',
    bpm: 120,
    offset: 0,
    duration: 20,
    frameDuration: FRAME_DUR,
  }

  /** 每 0.25s 一个峰，强度交替，用于验证强度驱动的选择 */
  function alternatingOdf() {
    const peaks: { time: number; strength: number }[] = []
    for (let i = 0; i < 80; i++) {
      peaks.push({ time: i * 0.25, strength: i % 4 === 0 ? 20 : i % 2 === 0 ? 8 : 3 })
    }
    return makeOdf(peaks, 20)
  }

  it('切分、摇摆和变速只筛选实际起音，整拍偏好不改动时间戳', () => {
    const times = [0, 0.327, 0.512, 0.831, 1.015, 1.37, 1.58, 1.804, 2.11, 2.312]
    const attacks = times.map((time) => ({ time, strength: 2 }))
    for (const bpm of [0, 80, 120, 181]) {
      const map = generateBeatmap({ ...base, bpm, attacks }, { targetDensity: 6, chordRatio: 0 })
      expect(map.notes.map((n) => n.time)).toEqual(times)
    }
  })

  it.each([16000, 44100, 48000, 96000])(
    '从 %i Hz 波形到谱面，首拍、切分和变速误差小于 15ms',
    (sampleRate) => {
      const times = [0, 0.332, 0.5, 0.837, 1.009, 1.471, 1.907, 2.312, 2.681, 3.763]
      const samples = new Float32Array(sampleRate * 4)
      for (const t of times) {
        const start = Math.round(t * sampleRate)
        for (let i = 0; i < sampleRate * 0.03; i++)
          samples[start + i] = Math.cos(0.47 * i) * Math.exp(-i / (sampleRate * 0.005))
      }
      const { attacks } = extractFeatures({ samples, sampleRate, hopSize: sampleRate / 100 })
      const map = generateBeatmap({ ...base, attacks }, { targetDensity: 4, chordRatio: 0 })
      expect(map.notes).toHaveLength(times.length)
      map.notes.forEach((note, i) => expect(Math.abs(note.time - times[i])).toBeLessThan(0.015))
    },
  )

  it('相邻分段也会保留更强的起音，不重复打点', () => {
    const attacks = [3.96, 4.01, 4.3].map((time, i) => ({ time, strength: i + 1 }))
    const map = generateBeatmap({ ...base, attacks }, { chordRatio: 0 })
    expect(map.notes.map((n) => n.time)).toEqual([4.01, 4.3])
  })

  it('强度相同也遵守双押数量限制', () => {
    const attacks = Array.from({ length: 20 }, (_, i) => ({ time: i * 0.5, strength: 10 }))
    const map = generateBeatmap({ ...base, attacks }, { targetDensity: 4, chordRatio: 0.2 })
    expect(map.meta.chordPoints).toBe(4)
  })

  it('密集等强起音优先选择主拍，同时不给静音段造点', () => {
    const attacks = Array.from({ length: 32 }, (_, i) => ({ time: i * 0.25, strength: 1 }))
    const map = generateBeatmap({ ...base, attacks }, { targetDensity: 2, chordRatio: 0 })
    expect(map.notes.map((n) => n.time)).toEqual(Array.from({ length: 16 }, (_, i) => i * 0.5))
  })

  it('底噪和单调平坦的强度曲线不会被填满', () => {
    expect(detectAttacks(new Float32Array(400).fill(0.1), 0.01)).toEqual([])
    const curve = new Float32Array(400)
    curve[50] = 10
    curve[100] = 0.02
    curve[151] = 2
    curve[153] = 8
    expect(detectAttacks(curve, 0.01).map((p) => p.time)).toEqual([0.5, 1.53])
  })

  it('密度逼近目标值', () => {
    const map = chart({ ...base, odf: alternatingOdf() }, { targetDensity: 2 })
    // 允许 ±50% 误差：网格点数与强度分布会限制可达密度
    expect(beatmapDensity(map)).toBeGreaterThan(1)
    expect(beatmapDensity(map)).toBeLessThan(3.5)
  })

  it('产生双押：同一时刻有两个不同轨道的音符', () => {
    const map = chart({ ...base, odf: alternatingOdf() }, { chordRatio: 0.25 })
    expect(map.meta.chordPoints).toBeGreaterThan(0)

    const byTime = new Map<number, number[]>()
    for (const n of map.notes) {
      const arr = byTime.get(n.time) ?? []
      arr.push(n.lane)
      byTime.set(n.time, arr)
    }
    const chords = [...byTime.values()].filter((l) => l.length === 2)
    expect(chords.length).toBe(map.meta.chordPoints)
    // 双押的两键必须不同轨
    for (const lanes of chords) expect(new Set(lanes).size).toBe(2)
  })

  it('双押跨左右手（0/1 与 2/3 各一个）', () => {
    const map = chart({ ...base, odf: alternatingOdf() }, { chordRatio: 0.3, lanes: 4 })
    const byTime = new Map<number, number[]>()
    for (const n of map.notes) {
      const arr = byTime.get(n.time) ?? []
      arr.push(n.lane)
      byTime.set(n.time, arr)
    }
    for (const lanes of byTime.values()) {
      if (lanes.length !== 2) continue
      const left = lanes.filter((l) => l < 2).length
      const right = lanes.filter((l) => l >= 2).length
      expect(left).toBe(1)
      expect(right).toBe(1)
    }
  })

  it('chordRatio=0 时不产生任何双押', () => {
    const map = chart({ ...base, odf: alternatingOdf() }, { chordRatio: 0 })
    expect(map.meta.chordPoints).toBe(0)
    const byTime = new Map<number, number>()
    for (const n of map.notes) byTime.set(n.time, (byTime.get(n.time) ?? 0) + 1)
    for (const count of byTime.values()) expect(count).toBe(1)
  })

  it('强度高的位置优先出音符', () => {
    // 只有 1s 处有强峰，其余为底噪
    const odf = makeOdf([{ time: 1.0, strength: 50 }], 20)
    const map = chart({ ...base, odf }, { targetDensity: 0.05, chordRatio: 0 })
    expect(map.notes.length).toBeGreaterThan(0)
    expect(map.notes[0].time).toBeCloseTo(1.0, 2)
  })

  it('轨道号在合法范围内', () => {
    const map = chart({ ...base, odf: alternatingOdf() }, { lanes: 4 })
    for (const n of map.notes) {
      expect(n.lane).toBeGreaterThanOrEqual(0)
      expect(n.lane).toBeLessThan(4)
    }
  })

  it('音符按时间升序', () => {
    const map = chart({ ...base, odf: alternatingOdf() })
    for (let i = 1; i < map.notes.length; i++) {
      expect(map.notes[i].time).toBeGreaterThanOrEqual(map.notes[i - 1].time)
    }
  })

  it('相同种子生成完全相同的谱面', () => {
    const odf = alternatingOdf()
    const a = chart({ ...base, odf }, { seed: 99 })
    const b = chart({ ...base, odf }, { seed: 99 })
    expect(a.notes).toEqual(b.notes)
  })

  it('避免短间隔内连续同轨（手感要求）', () => {
    // 短间隔 + 高密度，制造大量紧邻音符
    const peaks = Array.from({ length: 300 }, (_, i) => ({
      time: i * 0.0625,
      strength: 10 + (i % 5),
    }))
    const map = chart(
      { ...base, odf: makeOdf(peaks, 20) },
      { minInterval: 0.09, targetDensity: 6, chordRatio: 0 },
    )

    let violations = 0
    for (let i = 1; i < map.notes.length; i++) {
      const dt = map.notes[i].time - map.notes[i - 1].time
      if (dt > 0 && dt < 0.15 && map.notes[i].lane === map.notes[i - 1].lane) violations++
    }
    expect(violations).toBe(0)
  })

  it('全静音 odf 不产生音符', () => {
    const odf = new Float32Array(Math.ceil(20 / FRAME_DUR)) // 全 0
    const map = chart({ ...base, odf })
    expect(map.notes.length).toBe(0)
  })

  it('meta 统计自洽', () => {
    const map = chart({ ...base, odf: alternatingOdf() }, { chordRatio: 0.2 })
    // 音符数 = 单键点 + 双押点 × 2
    const single = map.meta.activePoints - map.meta.chordPoints
    expect(map.notes.length).toBe(single + map.meta.chordPoints * 2)
    expect(map.meta.activePoints).toBe(new Set(map.notes.map((n) => n.time)).size)
  })
})

describe('节奏体验指标（用户核心诉求：音乐和按键跟得上）', () => {
  const base = {
    songId: 's',
    title: 't',
    bpm: 120,
    offset: 0,
    duration: 40,
    frameDuration: FRAME_DUR,
  }

  /** 模拟真实歌曲：安静主歌 + 密集副歌 + 一段间奏留白 */
  function songLikeOdf() {
    const peaks: { time: number; strength: number }[] = []
    for (let t = 0; t < 40; t += 0.25) {
      let s: number
      if (t < 12)
        s = 6 // 主歌：弱
      else if (t < 24)
        s = 40 // 副歌：强
      else if (t < 30)
        s = 0.05 // 间奏：几乎无声
      else s = 30 // 回到副歌
      peaks.push({ time: t, strength: s })
    }
    return makeOdf(peaks, 40)
  }

  it('段落密度均衡：主歌不再被清空', () => {
    const map = chart({ ...base, odf: songLikeOdf() }, { targetDensity: 2, chordRatio: 0 })
    const verse = map.notes.filter((n) => n.time < 12).length
    const chorus = map.notes.filter((n) => n.time >= 12 && n.time < 24).length
    expect(verse).toBeGreaterThan(0)
    // 局部配额下两段应量级相当，而非全局阈值下的 0 : 全部
    expect(verse / chorus).toBeGreaterThan(0.5)
  })

  it('整拍填充率显著高于半拍（律动骨架成型）', () => {
    const map = chart({ ...base, odf: songLikeOdf() }, { targetDensity: 1.5, chordRatio: 0 })
    const onBeat = map.notes.filter((n) => Math.abs(n.time * 2 - Math.round(n.time * 2)) < 0.02)
    expect(onBeat.length).toBeGreaterThan(map.notes.length * 0.5)
  })

  it('没有超长空档（间奏除外）', () => {
    const map = chart({ ...base, odf: songLikeOdf() }, { targetDensity: 2, maxSilence: 2 })
    // 间奏 24~30s 是真静音，允许留白；其余段落不该有大洞
    const times = [...new Set(map.notes.map((n) => n.time))].sort((a, b) => a - b)
    for (let i = 1; i < times.length; i++) {
      const gap = times[i] - times[i - 1]
      const inInterlude = times[i - 1] >= 23 && times[i] <= 31
      if (!inInterlude) expect(gap).toBeLessThanOrEqual(2 + 1e-6)
    }
  })

  it('间奏静音段不被硬填音符', () => {
    const map = chart({ ...base, odf: songLikeOdf() }, { targetDensity: 2 })
    const inInterlude = map.notes.filter((n) => n.time > 24.5 && n.time < 29.5).length
    expect(inInterlude).toBe(0)
  })

  it('meta 暴露 maxGap 供调参', () => {
    const map = chart({ ...base, odf: songLikeOdf() })
    expect(map.meta.maxGap).toBeGreaterThan(0)
  })
})

describe('beatmapDensity / difficultyLabel', () => {
  it('密度 = 音符数 / 时长', () => {
    const odf = makeOdf(
      Array.from({ length: 40 }, (_, i) => ({ time: i * 0.25, strength: 10 })),
      10,
    )
    const map = chart(
      { songId: 's', title: 't', bpm: 120, offset: 0, duration: 10, odf, frameDuration: FRAME_DUR },
      { targetDensity: 2, chordRatio: 0 },
    )
    expect(beatmapDensity(map)).toBeCloseTo(map.notes.length / 10, 5)
  })

  it('时长为 0 时不除零', () => {
    const map = chart({
      songId: 's',
      title: 't',
      bpm: 120,
      offset: 0,
      duration: 0,
      odf: new Float32Array(10),
      frameDuration: FRAME_DUR,
    })
    expect(beatmapDensity(map)).toBe(0)
  })

  it('难度分档', () => {
    expect(difficultyLabel(1.0)).toBe('Easy')
    expect(difficultyLabel(2.0)).toBe('Normal')
    expect(difficultyLabel(3.0)).toBe('Hard')
    expect(difficultyLabel(5.0)).toBe('Expert')
  })
})

describe('isHold / noteEndTime', () => {
  it('duration 缺省或 0 视为普通音符', () => {
    expect(isHold({ time: 1, lane: 0 })).toBe(false)
    expect(isHold({ time: 1, lane: 0, duration: 0 })).toBe(false)
    expect(isHold({ time: 1, lane: 0, duration: 0.5 })).toBe(true)
  })

  it('普通音符的结束时间等于起始时间', () => {
    expect(noteEndTime({ time: 1.5, lane: 0 })).toBe(1.5)
    expect(noteEndTime({ time: 1.5, lane: 0, duration: 0.8 })).toBeCloseTo(2.3, 5)
  })
})

describe('percentileOf', () => {
  it('percentileOf 取分位数', () => {
    const v = Array.from({ length: 100 }, (_, i) => i)
    expect(percentileOf(v, 0.5)).toBe(50)
    expect(percentileOf(v, 0)).toBe(0)
    expect(percentileOf(v, 1)).toBe(99)
  })

  it('percentileOf 空数组返回 0', () => {
    expect(percentileOf([], 0.5)).toBe(0)
  })
})

describe('detectHolds', () => {
  const active = [
    { time: 0.123, strength: 10 },
    { time: 0.912, strength: 10 },
  ]

  it('长按不会越过下一起音或歌曲末端', () => {
    const holds = detectHolds(active, new Float32Array(200).fill(1), 0.01, 1.5, 0.25)
    expect(holds.get(0.123)).toBeCloseTo(0.912 - 0.123 - 0.12)
    expect(holds.get(0.912)).toBeCloseTo(1.5 - 0.912)
  })

  it('延音按能量收尾，容许短暂掉音，停顿不生成长按', () => {
    const rms = new Float32Array(200)
    rms.fill(1, 12, 69)
    rms[34] = 0
    const holds = detectHolds(active, rms, 0.01, 2, 0.25)
    expect(holds.get(0.123)).toBeCloseTo(0.69 - 0.123)
    expect(holds.has(0.912)).toBe(false)
  })

  it('简单谱面略去的密集鼓点不会在高能量背景下被合并成长按', () => {
    const attacks = [active[0], { time: 0.36, strength: 9 }, active[1]]
    const holds = detectHolds(active, new Float32Array(200).fill(1), 0.01, 2, 0.25, attacks)
    expect(holds.has(0.123)).toBe(false)
    expect(holds.has(0.912)).toBe(true)
  })

  it('无声、过短延音不出长按，持续长音最多两秒', () => {
    const rms = new Float32Array(500)
    expect(detectHolds(active, rms, 0.01, 5, 0.25).size).toBe(0)
    rms.fill(1, 12, 30)
    rms.fill(1, 91)
    const holds = detectHolds(active, rms, 0.01, 5, 0.25)
    expect(holds.has(0.123)).toBe(false)
    expect(holds.get(0.912)).toBeCloseTo(2)
  })
})

describe('generateBeatmap 长按集成', () => {
  const FD = 512 / 48000
  const base = { songId: 's', title: 't', bpm: 120, offset: 0, duration: 20, frameDuration: FD }

  /** 起音稀疏（每 1 秒一个）但 RMS 全程高 → 大量延音空间 */
  function sustainedOdf() {
    const peaks: { time: number; strength: number }[] = []
    for (let t = 1; t < 20; t += 1.0) peaks.push({ time: t, strength: 20 })
    return makeOdf(peaks, 20)
  }
  const highRms = () => new Float32Array(Math.ceil(20 / FD)).fill(1)

  it('不传 rms 时不生成任何长按（长按是可选增强）', () => {
    const map = chart({ ...base, odf: sustainedOdf() }, { targetDensity: 1 })
    expect(map.meta.holdNotes).toBe(0)
    expect(map.notes.every((n) => !isHold(n))).toBe(true)
  })

  it('传 rms 且有延音空间时生成长按', () => {
    const map = chart(
      { ...base, odf: sustainedOdf() },
      { targetDensity: 1, rms: highRms(), rmsFrameDuration: FD },
    )
    expect(map.meta.holdNotes).toBeGreaterThan(0)
    expect(map.meta.holdTotalSec).toBeGreaterThan(0)
  })

  it('meta.holdNotes 与实际长按数一致', () => {
    const map = chart(
      { ...base, odf: sustainedOdf() },
      { targetDensity: 1, rms: highRms(), rmsFrameDuration: FD },
    )
    expect(map.notes.filter((n) => isHold(n)).length).toBe(map.meta.holdNotes)
  })

  it('长按期间同轨道不再出现音符（物理上无法完成）', () => {
    const map = chart(
      { ...base, odf: sustainedOdf() },
      { targetDensity: 2, rms: highRms(), rmsFrameDuration: FD },
    )
    // 按轨道分组检查区间重叠
    for (let lane = 0; lane < map.lanes; lane++) {
      const inLane = map.notes.filter((n) => n.lane === lane).sort((a, b) => a.time - b.time)
      for (let i = 1; i < inLane.length; i++) {
        const prevEnd = noteEndTime(inLane[i - 1])
        expect(inLane[i].time).toBeGreaterThanOrEqual(prevEnd - 0.002)
      }
    }
  })

  it('长按不与双押叠加（对休闲玩家太苛刻）', () => {
    const map = chart(
      { ...base, odf: sustainedOdf() },
      { targetDensity: 2, chordRatio: 0.5, rms: highRms(), rmsFrameDuration: FD },
    )
    // 同一时刻若有 2 个音符，两者都不该是长按
    const byTime = new Map<number, typeof map.notes>()
    for (const n of map.notes) {
      const arr = byTime.get(n.time) ?? []
      arr.push(n)
      byTime.set(n.time, arr)
    }
    for (const arr of byTime.values()) {
      if (arr.length >= 2) expect(arr.every((n) => !isHold(n))).toBe(true)
    }
  })

  it('holdRmsPercentile 越高长按越少', () => {
    const mk = (p: number) =>
      chart(
        { ...base, odf: sustainedOdf() },
        { targetDensity: 1, rms: highRms(), rmsFrameDuration: FD, holdRmsPercentile: p },
      ).meta.holdNotes
    // RMS 恒定时门槛提高不会减少（所有值相等），换成有变化的 rms
    const varyRms = new Float32Array(Math.ceil(20 / FD))
    for (let i = 0; i < varyRms.length; i++) varyRms[i] = (i % 100) / 100
    const low = chart(
      { ...base, odf: sustainedOdf() },
      { targetDensity: 1, rms: varyRms, rmsFrameDuration: FD, holdRmsPercentile: 0.1 },
    ).meta.holdNotes
    const high = chart(
      { ...base, odf: sustainedOdf() },
      { targetDensity: 1, rms: varyRms, rmsFrameDuration: FD, holdRmsPercentile: 0.9 },
    ).meta.holdNotes
    expect(low).toBeGreaterThanOrEqual(high)
    void mk
  })

  it('相同种子下长按谱面完全可复现', () => {
    const opts = { targetDensity: 1, rms: highRms(), rmsFrameDuration: FD, seed: 42 }
    const a = chart({ ...base, odf: sustainedOdf() }, opts)
    const b = chart({ ...base, odf: sustainedOdf() }, opts)
    expect(a.notes).toEqual(b.notes)
  })
})
