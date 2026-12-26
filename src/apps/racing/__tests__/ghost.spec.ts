import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  GhostRecorder,
  interpolateGhost,
  isGhostLap,
  saveGhostRace,
  buildGhostRace,
  ghostProgress,
  loadGhostRace,
} from '../ghost'

import { recordTestRace } from './recording'
import { TRACKS } from '../game'

describe('幽灵车', () => {
  afterEach(() => vi.unstubAllGlobals())
  it('连续三圈保留独立的 20Hz 采样、首尾帧和真实分段', () => {
    const recorder = new GhostRecorder()
    const frame = (time: number) => ({
      time,
      x: Math.sin(time * Math.PI * 2),
      z: 0,
      rotation: 0,
      speed: 10,
    })
    recorder.begin(frame(0))
    for (let lap = 0; lap < 3; lap++) {
      for (let tick = 1; tick < 60; tick++) {
        recorder.sample(frame(tick / 60), [9, 21, 42, 48].includes(tick))
      }
      const result = recorder.finish('forest', 1, frame(1))!
      expect(result.frames).toHaveLength(21)
      expect(result.frames[0].time).toBe(0)
      expect(result.frames.at(-1)?.time).toBe(1)
      expect(result.splits).toEqual([0.15, 0.35, 0.7, 0.8, 1])
    }
  })

  it('复位不留下跳跃轨迹，下一圈仍可录制', () => {
    const lap = recordTestRace('forest', 1)[0]
    const recorder = new GhostRecorder()
    recorder.begin(lap.frames[0])
    recorder.invalidate()
    expect(recorder.finish('forest', 1, { ...lap.frames[0], time: 30 })).toBeNull()
    for (const frame of lap.frames.slice(1, -1))
      recorder.sample(frame, lap.splits.includes(frame.time))
    expect(recorder.finish('forest', 1, lap.frames.at(-1)!)).not.toBeNull()
  })

  it('在相邻帧之间平滑插值', () => {
    const value = interpolateGhost(
      [
        { time: 0, x: 0, z: 10, rotation: 0, speed: 20 },
        { time: 1, x: 10, z: 20, rotation: Math.PI / 2, speed: 40 },
      ],
      0.5,
    )
    expect(value?.x).toBeCloseTo(5)
    expect(value?.z).toBeCloseTo(15)
    expect(value?.speed).toBeCloseTo(30)
  })

  it.each(Object.values(TRACKS))('$name 个人录像连续过线，冲线后停在终点', (track) => {
    const run = buildGhostRace(recordTestRace(track.id, 1))!
    expect(run.splits).toHaveLength(track.checkpoints * 3)
    expect(run.splits.at(-1)).toBe(run.duration)
    for (const lap of [1, 2]) {
      const crossing = run.splits[lap * track.checkpoints - 1]
      const before = ghostProgress(run, crossing - 0.01)
      const after = ghostProgress(run, crossing + 0.01)
      expect(before.lap).toBe(lap)
      expect(after.lap).toBe(lap + 1)
      expect(after.frame.speed).toBeGreaterThan(5)
      expect(
        Math.hypot(after.frame.x - before.frame.x, after.frame.z - before.frame.z),
      ).toBeLessThan(1.2)
    }
    const finish = ghostProgress(run, run.duration + 5)
    expect(finish.finished).toBe(true)
    expect(finish.frame).toEqual(run.frames.at(-1))
  })

  it('个人全程保留不同圈速和累计分段，拒绝复位或跨场拼接', () => {
    const recorder = new GhostRecorder()
    const frame = (tick: number, base = 0) => ({
      x: base + tick,
      z: 0,
      time: tick / 20,
      rotation: 0,
      speed: 20,
    })
    recorder.begin(frame(0))
    const laps = []
    let base = 0
    for (const ticks of [27, 23, 25]) {
      for (let i = 1; i < ticks; i++) recorder.sample(frame(i, base), i % 5 === 0 && i <= 20)
      laps.push(recorder.finish('forest', 1, frame(ticks, base))!)
      base += ticks
    }
    const run = buildGhostRace(laps)!
    expect(run.duration).toBeCloseTo(3.75)
    expect(run.splits[5]).toBeCloseTo(1.6)
    expect(ghostProgress(run, 1.6).frame.x).toBeCloseTo(32)
    expect(ghostProgress(run, 2.6).lap).toBe(3)
    expect(buildGhostRace(laps.slice(1))).toBeNull()
    expect(buildGhostRace([laps[0], laps[0], laps[0]])).toBeNull()
  })

  it('拒绝跳点、旧格式、时间倒退和分段缺失的记录', () => {
    const lap = recordTestRace('ridge', 1)[0]
    const frames = lap.frames.slice()
    frames[2] = { ...frames[2], x: frames[2].x + 100 }
    expect(isGhostLap({ ...lap, frames })).toBe(false)
    frames[2] = { ...lap.frames[2], time: 0 }
    expect(isGhostLap({ ...lap, frames })).toBe(false)
    expect(isGhostLap({ ...lap, version: 2 })).toBe(false)
    expect(isGhostLap({ ...lap, splits: [] })).toBe(false)
  })

  it('IndexedDB 不可用时安静回退', async () => {
    vi.stubGlobal('indexedDB', {
      open: () => {
        throw new Error('disabled')
      },
    })
    await expect(loadGhostRace('forest', 1)).resolves.toBeNull()
    await expect(saveGhostRace(recordTestRace('forest', 1))).resolves.toBeUndefined()
  })
})
