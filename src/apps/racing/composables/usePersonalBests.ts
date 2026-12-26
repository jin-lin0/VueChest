import { shallowReactive } from 'vue'
import { RACING_CARS } from '../config'
import type { FixedTrackId } from '../game'
import {
  buildGhostRace,
  loadGhostRace,
  saveGhostRace,
  type GhostLap,
  type GhostRace,
} from '../ghost'

/** 同一条赛道跨车取最快全程。发车时读取一次，冲线后再更新下一场的对手。 */
export function usePersonalBests() {
  const records = shallowReactive(new Map<FixedTrackId, GhostRace | null>())
  const pending = new Map<FixedTrackId, Promise<void>>()

  function load(trackId: FixedTrackId) {
    const current = pending.get(trackId)
    if (current) return current
    if (records.has(trackId)) return Promise.resolve()
    const request = Promise.all(RACING_CARS.map((car) => loadGhostRace(trackId, car.id)))
      .then((races) => {
        let best = records.get(trackId) ?? null
        for (const race of races) {
          if (race && (!best || race.duration < best.duration)) best = race
        }
        records.set(trackId, best)
      })
      .finally(() => pending.delete(trackId))
    pending.set(trackId, request)
    return request
  }

  function recordRace(laps: GhostLap[]) {
    const race = buildGhostRace(laps)
    if (!race) return false
    const previous = records.get(race.trackId)
    if (previous && previous.duration <= race.duration) return false
    records.set(race.trackId, race)
    void saveGhostRace(laps)
    return true
  }

  return { records, load, recordRace }
}
