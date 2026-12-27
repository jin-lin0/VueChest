import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Beatmap } from '../beatmap'

const storage = vi.hoisted(() => new Map<string, unknown>())
vi.mock('@/lib/storage', () => ({
  getStorage: (key: string, fallback?: unknown) => storage.get(key) ?? fallback ?? null,
  setStorage: (key: string, value: unknown) => storage.set(key, value),
}))

import {
  loadRhythmScores,
  saveRhythmScore,
  scoresForSong,
  sliceBeatmap,
  validateBeatmap,
} from '../library'

const map: Beatmap = {
  songId: 'song',
  title: 'Song',
  lanes: 4,
  bpm: 120,
  offset: 0,
  duration: 60,
  notes: [
    { time: 10, lane: 0 },
    { time: 20, lane: 1, duration: 2 },
    { time: 40, lane: 2 },
  ],
  meta: {
    activePoints: 3,
    chordPoints: 0,
    holdNotes: 1,
    holdTotalSec: 2,
    maxGap: 20,
  },
}

beforeEach(() => storage.clear())

describe('rhythm library', () => {
  it('validates and slices imported beatmaps', () => {
    expect(validateBeatmap(map).notes).toHaveLength(3)
    const segment = sliceBeatmap(map, 15, 30)
    expect(segment.duration).toBe(15)
    expect(segment.notes).toEqual([{ time: 5, lane: 1, duration: 2 }])
  })

  it('导入排序但保留非等距落点，裁剪后重新统计双押与长按', () => {
    const chart = validateBeatmap({
      ...map,
      notes: [
        { time: 5.1, lane: 0, duration: 1.5 },
        { time: 4.123, lane: 1 },
        { time: 4.123, lane: 2 },
      ],
    })
    expect(chart.notes[0].time).toBe(4.123)
    const part = sliceBeatmap(chart, 4, 6)
    expect(part.notes[0].time).toBeCloseTo(0.123)
    expect(sliceBeatmap(chart, 1.6, 6).title).toContain('1.6–6s')
    expect(part.meta.chordPoints).toBe(1)
    expect(part.meta.holdTotalSec).toBeCloseTo(0.9)
    expect(part.meta.maxGap).toBeCloseTo(0.977)
  })

  it('拒绝越界和同轨重叠，避免生成无法结束的谱面', () => {
    for (const notes of [
      [{ time: 59, lane: 0, duration: 2 }],
      [{ time: 1, lane: 0, duration: -1 }],
      [
        { time: 1, lane: 0, duration: 2 },
        { time: 1.2, lane: 0 },
      ],
    ])
      expect(() => validateBeatmap({ ...map, notes })).toThrow()
  })

  it('stores and ranks song scores', () => {
    saveRhythmScore({
      songId: 'song',
      title: 'Song',
      difficulty: 'HARD',
      score: 900,
      accuracy: 90,
      rank: 'S',
      maxCombo: 10,
      miss: 1,
      averageError: 8,
    })
    saveRhythmScore({
      songId: 'song',
      title: 'Song',
      difficulty: 'HARD',
      score: 950,
      accuracy: 95,
      rank: 'SS',
      maxCombo: 20,
      miss: 0,
      averageError: 2,
    })
    expect(scoresForSong(loadRhythmScores(), 'song')[0].score).toBe(950)
  })
})
