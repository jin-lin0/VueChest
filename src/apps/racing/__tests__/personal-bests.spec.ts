import { beforeEach, describe, expect, it, vi } from 'vitest'
import { usePersonalBests } from '../composables/usePersonalBests'
import { RACING_CARS } from '../config'
import { buildGhostRace, loadGhostRace, saveGhostRace } from '../ghost'
import { recordTestRace } from './recording'

vi.mock('../ghost', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../ghost')>()),
  loadGhostRace: vi.fn(),
  saveGhostRace: vi.fn(),
}))

describe('个人最佳全程录像', () => {
  const laps = recordTestRace('forest', RACING_CARS[0].id, 21)
  const fast = recordTestRace('forest', RACING_CARS[2].id, 19)

  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(loadGhostRace).mockResolvedValue(null)
  })

  it('未完赛、平局和更慢的成绩都不写入，只有完整三圈的新纪录替换对手', async () => {
    const bests = usePersonalBests()
    await bests.load('forest')
    expect(bests.records.get('forest')).toBeNull()
    expect(bests.recordRace(laps.slice(0, 1))).toBe(false)
    expect(bests.recordRace(laps.slice(0, 2))).toBe(false)
    expect(saveGhostRace).not.toHaveBeenCalled()
    expect(bests.recordRace(laps)).toBe(true)
    const previous = bests.records.get('forest')!
    expect(bests.recordRace(laps)).toBe(false)
    expect(bests.recordRace(fast)).toBe(true)
    expect(bests.recordRace(laps)).toBe(false)
    expect(saveGhostRace).toHaveBeenCalledTimes(2)
    expect(saveGhostRace).toHaveBeenLastCalledWith(fast)
    expect(bests.records.get('forest')!.duration).toBeLessThan(previous.duration)
    expect(bests.records.get('forest')!.carId).toBe(RACING_CARS[2].id)
  })

  it('重新打开时跨车辆选取同赛道的最快完整录像，其他赛道保持独立', async () => {
    const bests = usePersonalBests()
    const runs = [buildGhostRace(laps)!, buildGhostRace(fast)!]
    vi.mocked(loadGhostRace).mockImplementation(
      async (trackId, carId) =>
        runs.find((run) => run.carId === carId && run.trackId === trackId) ?? null,
    )
    await Promise.all([bests.load('forest'), bests.load('forest'), bests.load('snow')])
    expect(loadGhostRace).toHaveBeenCalledTimes(RACING_CARS.length * 2)
    expect(bests.records.get('forest')).toBe(runs[1])
    expect(bests.records.get('snow')).toBeNull()
    expect(saveGhostRace).not.toHaveBeenCalled()
  })
})
