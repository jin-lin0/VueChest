import { Group, Matrix4, Mesh, Texture, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { Duel, LIMIT, type DuelEvent } from '../duel'
import { groundCue, rupture } from '../rupture'
import { techniques } from '../techniques'
import { TERRACE_RADIUS } from '../terrace'

const slam: DuelEvent = {
  effect: 'swing', enemy: false, move: 'cleave', x: 1, z: 2, yaw: 0, beat: 1, damage: 0,
}

describe('焚山斩与重砸', () => {
  it('场边挥空保留台内落点，受击位置和普通斩击不偏移', () => {
    const weapon = new Mesh()
    weapon.position.set(0, 0, LIMIT)
    weapon.rotation.y = .18
    const cue = groundCue(slam, weapon)
    expect(Math.hypot(cue.x, cue.z)).toBeLessThan(TERRACE_RADIUS)
    expect(cue.z).toBeGreaterThan(LIMIT)
    expect(cue.x).toBeGreaterThan(0)
    for (const event of [{ ...slam, effect: 'hit' }, { ...slam, move: 'cut' }] as const) {
      expect(groundCue(event, weapon)).toBe(event)
    }
  })

  it('两次落斩各自保留原点、单独衰减，重开后全部消散', () => {
    const group = new Group()
    const fx = techniques(group, new Texture())
    const { player, rival } = new Duel()
    const visibleAt = (x: number) => group.children.filter(m => m.visible && m.position.x === x)
    fx.play(slam)
    fx.update(player, rival, .35, false)
    const first = visibleAt(1)
    expect(first).toHaveLength(3)
    fx.play({ ...slam, move: 'crush', x: -1, enemy: true })
    fx.update(player, rival, .08, false)
    expect(visibleAt(1)).toEqual(first)
    expect(visibleAt(-1)).toHaveLength(3)
    fx.update(player, rival, .72, false)
    expect(visibleAt(1)).toHaveLength(0)
    expect(visibleAt(-1)).toHaveLength(3)
    fx.update(player, rival, 2, true)
    expect(group.children.some(m => m.visible)).toBe(false)
  })

  it('碎石按经过时间回落，静止裂纹不随冲击波平移', () => {
    const m = new Matrix4(), point = new Vector3()
    const run = (fps: number) => {
      const fx = rupture(false, new Texture())
      fx.land(slam)
      const initial = fx.veins.position.clone()
      const points = []
      for (let i = 1; i <= fps; i++) {
        fx.update(1 / fps)
        if (i % (fps / 6)) continue
        expect(fx.veins.position.equals(initial)).toBe(true)
        for (let j = 0; j < fx.debris.count; j++) {
          fx.debris.getMatrixAt(j, m)
          point.setFromMatrixPosition(m)
          expect(point.y).toBeGreaterThanOrEqual(0)
          points.push(point.clone())
        }
      }
      return points
    }
    const slow = run(30), fast = run(144)
    expect(Math.max(...slow.map((p, i) => p.distanceTo(fast[i])))).toBeLessThan(.0001)
  })
})
