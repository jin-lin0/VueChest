import { TIME_TRIAL_LAPS, TRACKS, type FixedTrackId } from '../game'
import { GhostRecorder, type GhostLap } from '../ghost'

/** 固定 20Hz 的连续三圈采样，供回放、跨圈和个人纪录测试共用。 */
export function recordTestRace(trackId: FixedTrackId, carId: number, lapSeconds = 20): GhostLap[] {
  const gates = TRACKS[trackId].checkpoints
  const ticks = lapSeconds * 20
  const frame = (tick: number) => {
    const angle = ((tick % ticks) / ticks) * Math.PI * 2
    return {
      time: tick / 20,
      x: Math.cos(angle) * 70,
      z: Math.sin(angle) * 70,
      rotation: -angle,
      speed: (Math.PI * 140) / lapSeconds,
    }
  }
  const recorder = new GhostRecorder()
  recorder.begin(frame(0))
  return Array.from({ length: TIME_TRIAL_LAPS }, () => {
    for (let tick = 1; tick < ticks; tick++) {
      const passed = Math.floor((tick * gates) / ticks) > Math.floor(((tick - 1) * gates) / ticks)
      recorder.sample(frame(tick), passed)
    }
    const lap = recorder.finish(trackId, carId, frame(ticks))
    if (!lap) throw new Error('测试用录像未完成')
    return lap
  })
}
