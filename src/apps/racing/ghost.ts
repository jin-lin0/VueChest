import { openDB, type IDBPDatabase } from 'idb'
import { TIME_TRIAL_LAPS, TRACKS, type FixedTrackId } from './game'

export interface GhostFrame {
  time: number
  x: number
  z: number
  rotation: number
  speed: number
  drifting?: boolean
  boosting?: boolean
  braking?: boolean
}

export interface GhostLap {
  version: 3
  trackId: FixedTrackId
  carId: number
  lapTime: number
  splits: number[]
  frames: GhostFrame[]
}

export interface GhostRace {
  trackId: FixedTrackId
  carId: number
  duration: number
  frames: GhostFrame[]
  splits: number[]
}

/** 只拼接同一场连续穿线的记录。分段和轨迹统一换算成从发车起算的时间。 */
export function buildGhostRace(laps: GhostLap[]): GhostRace | null {
  if (laps.length !== TIME_TRIAL_LAPS || !laps.every(isGhostLap)) return null
  const { trackId, carId } = laps[0]
  const frames: GhostFrame[] = []
  const splits: number[] = []
  let duration = 0
  for (const lap of laps) {
    if (lap.trackId !== trackId || lap.carId !== carId) return null
    const previous = frames.at(-1)
    const start = lap.frames[0]
    if (
      previous &&
      (previous.x !== start.x || previous.z !== start.z || previous.rotation !== start.rotation)
    )
      return null
    for (let i = previous ? 1 : 0; i < lap.frames.length; i++) {
      const frame = lap.frames[i]
      frames.push({ ...frame, time: duration + frame.time })
    }
    for (const time of lap.splits) splits.push(duration + time)
    duration += lap.lapTime
  }
  return { trackId, carId, duration, frames, splits }
}

export function ghostProgress(race: GhostRace, elapsed: number) {
  const frame = interpolateGhost(race.frames, elapsed)!
  const count = TRACKS[race.trackId].checkpoints
  let lap = 1
  while (lap < TIME_TRIAL_LAPS && elapsed >= race.splits[lap * count - 1]) lap++
  return { frame, lap, finished: elapsed >= race.duration }
}

const DB_NAME = 'vue-chest-racing'
const STORE_NAME = 'ghosts'
const DB_VERSION = 1
let dbPromise: Promise<IDBPDatabase> | null = null

function getDb(): Promise<IDBPDatabase> {
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME)
      },
    })
  }
  return dbPromise
}

function raceKey(trackId: FixedTrackId, carId: number) {
  return `race:${trackId}:${carId}:v3`
}

export async function loadGhostRace(trackId: FixedTrackId, carId: number) {
  try {
    const laps = await (await getDb()).get(STORE_NAME, raceKey(trackId, carId))
    const race = Array.isArray(laps) ? buildGhostRace(laps) : null
    return race?.trackId === trackId && race.carId === carId ? race : null
  } catch {
    return null
  }
}

export async function saveGhostRace(laps: GhostLap[]) {
  const race = buildGhostRace(laps)
  if (!race) return
  try {
    const tx = (await getDb()).transaction(STORE_NAME, 'readwrite')
    const key = raceKey(race.trackId, race.carId)
    const stored = await tx.store.get(key)
    const previous = Array.isArray(stored) ? buildGhostRace(stored) : null
    if (!previous || race.duration < previous.duration) await tx.store.put(laps, key)
    await tx.done
  } catch {
    // 持久化失败时仍可在本次游戏中回看和挑战。
  }
}

export function isGhostLap(value: unknown): value is GhostLap {
  if (!value || typeof value !== 'object') return false
  const { version, trackId, carId, lapTime, frames, splits } = value as GhostLap
  if (
    version !== 3 ||
    !Object.keys(TRACKS).includes(trackId) ||
    !Number.isInteger(carId) ||
    !Number.isFinite(lapTime) ||
    lapTime <= 0 ||
    !Array.isArray(splits) ||
    splits.length !== TRACKS[trackId].checkpoints ||
    splits.at(-1) !== lapTime ||
    !splits.every((t, i) => Number.isFinite(t) && t > (splits[i - 1] ?? 0)) ||
    !Array.isArray(frames) ||
    frames.length < 2 ||
    frames[0]?.time !== 0 ||
    frames.at(-1)?.time !== lapTime
  )
    return false
  return frames.every((frame, i) => {
    if (
      !frame ||
      ![frame.time, frame.x, frame.z, frame.rotation, frame.speed].every(Number.isFinite)
    )
      return false
    if (!i) return true
    const prev = frames[i - 1]
    const dt = frame.time - prev.time
    return dt > 0 && dt <= 0.15 && Math.hypot(frame.x - prev.x, frame.z - prev.z) <= 56 * dt + 0.01
  })
}

export class GhostRecorder {
  private frames: GhostFrame[] = []
  private splits: number[] = []
  private invalid = false
  constructor(private readonly sampleInterval = 0.05) {}

  begin(frame: GhostFrame) {
    this.frames = [{ ...frame, time: 0 }]
    this.splits = []
    this.invalid = false
  }

  invalidate() {
    this.invalid = true
  }

  sample(frame: GhostFrame, gate = false) {
    if (this.invalid) return
    const dt = frame.time - (this.frames.at(-1)?.time ?? -Infinity)
    if (dt <= 0 || (!gate && dt + 1e-8 < this.sampleInterval)) return
    if (gate) this.splits.push(frame.time)
    this.frames.push({ ...frame })
  }

  // 冲线帧是上一圈的终点，也是下一圈的零时刻，两个时间轴不能混用。
  finish(trackId: FixedTrackId, carId: number, frame: GhostFrame): GhostLap | null {
    this.sample(frame, true)
    const lap = {
      version: 3 as const,
      trackId,
      carId,
      lapTime: frame.time,
      frames: this.frames,
      splits: this.splits,
    }
    const valid = !this.invalid && isGhostLap(lap)
    this.begin(frame)
    return valid ? lap : null
  }
}

export function interpolateGhost(frames: GhostFrame[], time: number): GhostFrame | null {
  if (!frames.length) return null
  if (time <= frames[0].time) return { ...frames[0] }
  const last = frames[frames.length - 1]
  if (time >= last.time) return { ...last }
  let low = 0
  let high = frames.length - 1
  while (low + 1 < high) {
    const mid = Math.floor((low + high) / 2)
    if (frames[mid].time <= time) low = mid
    else high = mid
  }
  const a = frames[low]
  const b = frames[high]
  const ratio = (time - a.time) / Math.max(0.0001, b.time - a.time)
  let rotationDelta = ((b.rotation - a.rotation + Math.PI) % (Math.PI * 2)) - Math.PI
  if (rotationDelta < -Math.PI) rotationDelta += Math.PI * 2
  return {
    ...a,
    time,
    x: a.x + (b.x - a.x) * ratio,
    z: a.z + (b.z - a.z) * ratio,
    rotation: a.rotation + rotationDelta * ratio,
    speed: a.speed + (b.speed - a.speed) * ratio,
  }
}
