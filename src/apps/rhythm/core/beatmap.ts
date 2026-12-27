import { detectHolds, selectAttacks, type Attack } from './attacks'

/** 单个音符 */
export interface Note {
  /** 击打时间（秒，歌曲时间轴） */
  time: number
  /** 轨道号，0-based */
  lane: number
  /**
   * 长按时长（秒）。缺省或 0 表示普通单击。
   *
   * 为什么用时长而非结束时间：判定与渲染都需要「还要按多久」，
   * 存 duration 可以直接用；存 endTime 每次都要减一次，且改 time 时
   * 容易忘记同步（曾经在轨道分配里踩过这类坑）。
   */
  duration?: number
}

/** 是否为长按音符 */
export function isHold(note: Note): boolean {
  return (note.duration ?? 0) > 0
}

/** 音符的结束时间：长按取尾端，单击等于起始时间 */
export function noteEndTime(note: Note): number {
  return note.time + (note.duration ?? 0)
}

export interface Beatmap {
  songId: string
  title: string
  lanes: number
  bpm: number
  offset: number
  duration: number
  notes: Note[]
  meta: ReturnType<typeof summarizeNotes>
}

/** 自动生成、导入和裁切后的统计均以实际可玩音符为准。 */
export function summarizeNotes(notes: Note[]) {
  const times = [...new Set(notes.map((n) => n.time))]
  let maxGap = 0
  for (let i = 1; i < times.length; i++) maxGap = Math.max(maxGap, times[i] - times[i - 1])
  return {
    activePoints: times.length,
    chordPoints: new Set(notes.filter((n, i) => notes[i - 1]?.time === n.time).map((n) => n.time))
      .size,
    holdNotes: notes.filter(isHold).length,
    holdTotalSec: notes.reduce((sum, n) => sum + (n.duration ?? 0), 0),
    maxGap,
  }
}

export interface GenerateOptions {
  lanes?: number
  /** 每秒的目标音符数，含双押。 */
  targetDensity?: number
  /** 不同击打之间的最短间隔（秒），不约束具体落点。 */
  minInterval?: number
  chordRatio?: number
  adaptiveWindow?: number
  beatBias?: number
  maxSilence?: number
  rms?: Float32Array | number[]
  rmsFrameDuration?: number
  holdRmsPercentile?: number
  seed?: number
}

/**
 * 确定性伪随机（mulberry32）。
 * 用固定种子而非 Math.random，保证同一首歌每次生成同样的谱面——
 * 否则玩家重开一次谱面就变了，无法练习。
 */
export function createRng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * 轨道分配。
 *
 * 手感规则（不能纯随机）：
 * 1. 避免与上一个音符同轨——同指连点难受，也容易被当成长按
 * 2. 双押的两个键必须分开，且优先选左右手各一个（0/1 与 2/3 分组），
 *    因为 4 键音游玩家通常左手 D/F、右手 J/K，跨手双押比同手舒服
 * 3. **长按期间该轨道被占用**：长按还没松手时，同一轨道不能再出音符——
 *    那在物理上无法完成（一根手指按着不动，同时又要在同一键上点击）。
 *    这是加长按后新增的硬约束，比前两条「手感偏好」严格得多。
 */
function assignLanes(
  actives: { time: number; chord: boolean; hold: number }[],
  lanes: number,
  rng: () => number,
): Note[] {
  const notes: Note[] = []
  let lastLanes: number[] = []
  let lastTime = -Infinity
  /** 每条轨道被长按占用到什么时候（秒）；-Infinity = 空闲 */
  const busyUntil = new Array<number>(lanes).fill(-Infinity)

  /**
   * 该轨道此刻可用吗？
   * 留 1ms 容差避免浮点误差把「刚好接上」误判为冲突。
   */
  const free = (lane: number, time: number) => busyUntil[lane] <= time + 0.001

  for (const { time, chord, hold } of actives) {
    const near = time - lastTime < 0.26
    // 长按不做双押：两根手指同时长按再各自松手，对休闲玩家太苛刻
    const wantChord = chord && hold <= 0
    const size = wantChord ? Math.min(2, lanes) : 1

    // 先排除被长按占用的轨道——这是硬约束，优先于所有手感偏好
    const available = Array.from({ length: lanes }, (_, l) => l).filter((l) => free(l, time))
    if (!available.length) {
      // 所有轨道都在长按中（极端情况）。丢弃这个音符而不是硬塞：
      // 塞进去会产出玩不了的谱面，漏一个音符只是可惜。
      lastTime = time
      continue
    }

    if (size === 2 && lanes >= 4) {
      // 跨手双押：左半区取一个，右半区取一个
      const mid = Math.floor(lanes / 2)
      let left = available.filter((l) => l < mid)
      let right = available.filter((l) => l >= mid)
      if (near) {
        const lf = left.filter((l) => !lastLanes.includes(l))
        const rf = right.filter((l) => !lastLanes.includes(l))
        if (lf.length) left = lf
        if (rf.length) right = rf
      }
      // 某一侧被长按占满时降级为单键，而不是在同侧硬凑两个
      if (left.length && right.length) {
        const a = left[Math.floor(rng() * left.length)]
        const b = right[Math.floor(rng() * right.length)]
        notes.push({ time, lane: a }, { time, lane: b })
        lastLanes = [a, b]
        lastTime = time
        continue
      }
    }

    // 单键（含双押降级的情况）
    let candidates = available
    if (near) {
      const filtered = candidates.filter((l) => !lastLanes.includes(l))
      if (filtered.length) candidates = filtered
    }
    const lane = candidates[Math.floor(rng() * candidates.length)]
    if (hold > 0) {
      notes.push({ time, lane, duration: hold })
      busyUntil[lane] = time + hold
    } else {
      notes.push({ time, lane })
    }
    lastLanes = [lane]
    lastTime = time
  }

  return notes
}

export function generateBeatmap(
  params: Pick<Beatmap, 'songId' | 'title' | 'bpm' | 'offset' | 'duration'> & { attacks: Attack[] },
  options: GenerateOptions = {},
): Beatmap {
  const {
    lanes = 4,
    targetDensity = 2.5,
    chordRatio = 0.15,
    minInterval = 0.16,
    adaptiveWindow = 4,
    beatBias = 2.5,
    maxSilence = 2,
    rms,
    rmsFrameDuration,
    holdRmsPercentile = 0.25,
    seed = 20260730,
  } = options
  const { bpm, offset, duration, attacks } = params
  const active = selectAttacks(
    attacks.filter((p) => p.time >= 0 && p.time < duration),
    {
      bpm,
      offset,
      duration,
      beatBias,
      minInterval,
      adaptiveWindow,
      maxSilence,
      targetDensity: targetDensity / (1 + chordRatio),
    },
  )
  const holds =
    rms && rmsFrameDuration
      ? detectHolds(active, rms, rmsFrameDuration, duration, holdRmsPercentile, attacks)
      : new Map<number, number>()

  // 按数量截断，避免等强峰全部被升级为双押。
  const chords = new Set(
    active
      .filter((p) => !holds.has(p.time))
      .sort((a, b) => b.strength - a.strength)
      .slice(0, Math.round(active.length * chordRatio)),
  )
  const notes = assignLanes(
    active.map((p) => ({ time: p.time, chord: chords.has(p), hold: holds.get(p.time) ?? 0 })),
    lanes,
    createRng(seed),
  )
  return {
    songId: params.songId,
    title: params.title,
    lanes,
    bpm,
    offset,
    duration,
    notes,
    meta: summarizeNotes(notes),
  }
}

/** 谱面密度（音符/秒），用于难度提示 */
export function beatmapDensity(map: Beatmap): number {
  return map.duration > 0 ? map.notes.length / map.duration : 0
}

/** 按密度给出难度标签 */
export function difficultyLabel(density: number): string {
  if (density < 1.5) return 'Easy'
  if (density < 2.5) return 'Normal'
  if (density < 4) return 'Hard'
  return 'Expert'
}
