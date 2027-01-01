import { describe, expect, it } from 'vitest'
import { Matrix4, Vector3 } from 'three'
import type { DuelEvent } from '../duel'
import { createLeafDrift } from '../leaves'

const event = (effect: DuelEvent['effect']): DuelEvent => ({
  effect,
  enemy: false,
  move: 'cut',
  x: 0,
  y: 1.18,
  z: 0,
  yaw: 0,
  beat: 0,
  damage: 12,
})

describe('落叶战斗互动', () => {
  it('重开后首帧上传全部归位矩阵，静止时仅更新空中粒子', () => {
    const leaves=createLeafDrift()
    const attr=leaves.mesh.instanceMatrix
    attr.clearUpdateRanges()
    leaves.react(event('kill'))
    leaves.update(.1)
    attr.clearUpdateRanges()
    leaves.clear()
    leaves.update(.12)
    expect(attr.updateRanges).toEqual([{start:0,count:leaves.mesh.count*attr.itemSize}])
    attr.clearUpdateRanges()
    leaves.update(.14)
    expect(attr.updateRanges).toEqual([{start:0,count:295*attr.itemSize}])
  })

  it('相隔两处落刀分别扬起附近落叶，后续弱冲击不挪走先前的强冲击', () => {
    const leaves = createLeafDrift()
    const matrix = new Matrix4()
    function point(index:number) {
      leaves.mesh.getMatrixAt(index,matrix)
      return new Vector3().setFromMatrixPosition(matrix)
    }
    const floor = Array.from({length:240}, (_,i) => ({index:300+i, pos:point(300+i)}))
      .filter(leaf => leaf.pos.length()<8)
      .sort((a,b)=>a.pos.x-b.pos.x)
    const a=floor[0], b=floor.at(-1)!
    expect(a.pos.distanceTo(b.pos)).toBeGreaterThan(12)
    leaves.react({ ...event('break'),x:a.pos.x,z:a.pos.z })
    leaves.react({ ...event('swing'),x:b.pos.x,z:b.pos.z })
    leaves.update(1/60)
    const high = point(a.index).y-a.pos.y
    const low = point(b.index).y-b.pos.y
    expect(low).toBeGreaterThan(.01)
    expect(high).toBeGreaterThan(3*low)
    leaves.react({ ...event('hit'),x:b.pos.x,z:b.pos.z })
    leaves.update(2/60)
    expect(point(a.index).y-a.pos.y).toBeGreaterThan(high*.7)
    expect(point(b.index).y-b.pos.y).toBeGreaterThan(low)
    leaves.clear()
    expect(point(a.index)).toEqual(a.pos)
    expect(point(b.index)).toEqual(b.pos)
  })

  it('同一位置的命中与破势只保留最强冲击，帧率不改变落叶位置', () => {
    const single = createLeafDrift(), layered = createLeafDrift()
    const a = new Matrix4(), b = new Matrix4()
    single.mesh.getMatrixAt(301,a)
    const {x,z} = new Vector3().setFromMatrixPosition(a)
    single.react({...event('break'),x,z})
    layered.react({...event('hit'),x,z})
    layered.react({...event('break'),x,z})
    for (let i=1;i<=10;i++) {
      single.update(i/15)
      for (let j=0;j<8;j++) layered.update((i*8-7+j)/120)
      single.mesh.getMatrixAt(301,a)
      layered.mesh.getMatrixAt(301,b)
      expect(a.equals(b)).toBe(true)
    }
  })

  it('质量档位降低实例数量，恢复后还原完整落叶层', () => {
    const leaves = createLeafDrift()
    expect(leaves.mesh.count).toBe(550)
    leaves.setQuality(.58)
    expect(leaves.mesh.count).toBe(319)
    leaves.setQuality(1)
    expect(leaves.mesh.count).toBe(550)
  })

  it.each(['重开', '自然衰减'])('低画质期间%s，恢复画质时隐藏的落叶也已归位', mode => {
    const leaves = createLeafDrift()
    const index = leaves.mesh.count - 1
    const base = new Matrix4(), current = new Matrix4()
    leaves.mesh.getMatrixAt(index, base)
    const point = new Vector3().setFromMatrixPosition(base)
    leaves.react({ ...event('kill'), x: point.x, z: point.z })
    leaves.update(1 / 60)
    leaves.mesh.getMatrixAt(index, current)
    expect(current.equals(base)).toBe(false)

    leaves.setQuality(.58)
    expect(leaves.mesh.count).toBeLessThan(index)
    if (mode === '重开') leaves.clear()
    else for (let i = 2; i <= 80; i++) leaves.update(i / 60)
    leaves.setQuality(1)
    leaves.update(81 / 60)
    leaves.mesh.getMatrixAt(index, current)
    expect(current.equals(base)).toBe(true)
  })

  it('斩击事件推动近地叶片，未关联事件保持静止', () => {
    const leaves = createLeafDrift()
    const index = 300
    const base = new Matrix4()
    leaves.mesh.getMatrixAt(index, base)

    leaves.react(event('dodge'))
    leaves.update(1 / 60)
    const untouched = new Matrix4()
    leaves.mesh.getMatrixAt(index, untouched)
    expect(untouched.equals(base)).toBe(true)

    const point = new Vector3().setFromMatrixPosition(base)
    leaves.react({ ...event('hit'), x: point.x, z: point.z })
    leaves.update(2 / 60)
    const moved = new Matrix4()
    leaves.mesh.getMatrixAt(index, moved)
    expect(new Vector3().setFromMatrixPosition(moved).y).toBeGreaterThan(point.y)
  })

  it('冲击会衰减，重开清除残留扰动', () => {
    const leaves = createLeafDrift()
    const index = 300
    const base = new Matrix4()
    leaves.mesh.getMatrixAt(index, base)
    const point = new Vector3().setFromMatrixPosition(base)
    leaves.react({ ...event('parry'), x: point.x, z: point.z })
    leaves.update(1 / 60)
    const impacted = new Matrix4()
    leaves.mesh.getMatrixAt(index, impacted)
    expect(impacted.equals(base)).toBe(false)

    for (let i = 2; i <= 80; i++) leaves.update(i / 60)
    const settled = new Matrix4()
    leaves.mesh.getMatrixAt(index, settled)
    expect(settled.equals(base)).toBe(true)

    leaves.react({ ...event('kill'), x: point.x, z: point.z })
    leaves.update(81 / 60)
    leaves.clear()
    const cleared = new Matrix4()
    leaves.mesh.getMatrixAt(index, cleared)
    expect(cleared.equals(base)).toBe(true)
  })
})
