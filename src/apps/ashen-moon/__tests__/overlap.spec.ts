import { InstancedMesh, Mesh, Texture, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { bladeTrace } from '../bladeTrace'
import { attacks, Duel, STEP, type DuelEvent } from '../duel'
import { fighterView } from '../fighterView'
import { effects } from '../effects'
import { lightRig } from '../geometry'
import { impact } from '../impact'

function trade() {
  const d = new Duel()
  d.player.z = 1
  d.rival.z = -1
  d.player.enter('cleave')
  d.rival.enter('crush')
  for (const f of [d.player,d.rival]) {
    f.time = attacks[f.enemy ? 'crush' : 'cleave'].beats[0] - STEP/2
  }
  d.tick()
  return d
}

const hit: DuelEvent = {
  effect: 'hit', move: 'dash', enemy: false, x: 1, y: 1.18, z: 0, beat: 1, damage: 26, yaw: 0,
}

describe('技能交叠与中断', () => {
  it('双方同一拍落刀时，两处受击光源分别留在命中点，重开清空', () => {
    const d = trade()
    const hits = d.events.filter(e => e.effect === 'hit')
    expect(hits.map(e => e.move)).toEqual(['cleave','crush'])
    const rig = lightRig(new Texture())
    const fx = effects(rig, fighterView(false,rig), fighterView(true,rig))
    for (const e of d.events) fx.play(e)
    fx.update(d.player,d.rival,.001)
    const u = rig.uniforms
    expect(u.impactCount.value).toBe(2)
    for (const [i,e] of hits.entries()) {
      expect(u.impactPoint.value[i]).toEqual(new Vector3(e.x,1.18,e.z))
      expect(u.impactColor.value[i].length()).toBeGreaterThan(.7)
    }
    fx.clear(d.player,d.rival)
    expect(u.impactCount.value).toBe(0)
    expect(u.flash.value).toBe(0)
    expect(fx.group.children.some(m => m.visible)).toBe(false)
  })

  it.each(['break','kill'] as const)('同一位置的命中和 %s 不重复叠白，另一处闪光独立衰减', effect => {
    const light = impact()
    light.play(hit,0x43deff)
    light.play({ ...hit, effect, damage: 0 },0xffb03b)
    light.update(.12)
    expect(light.mesh.count).toBe(1)
    light.play({ ...hit,x:-2 },0x43deff)
    light.update(.02)
    expect(light.mesh.count).toBe(2)
    expect(light.uniforms.impactColor.value[0].length()).toBeLessThan(light.uniforms.impactColor.value[1].length())
    light.update(.13)
    expect(light.mesh.count).toBe(1)
    expect(light.uniforms.impactPoint.value[0].x).toBe(-2)
    light.update(.1)
    expect(light.mesh.visible).toBe(false)
    expect(light.uniforms.impactCount.value).toBe(0)
  })

  it('普通斩接突进时，刀光不从上一招末端拉出跨场亮带', () => {
    const weapon = new Mesh()
    const trace = bladeTrace(weapon,false)
    const { player } = new Duel()
    player.enter('cut')
    player.time = .3
    trace.update(player,1/60,false)
    weapon.position.x = 2
    player.enter('dash')
    player.time = .025
    trace.update(player,1/60,false)
    const a = trace.mesh.geometry.attributes.position
    expect(a.getX(0)).toBe(2)
    expect(a.getX(a.count-1)).toBe(2)
  })

  it('连续爆发后仅绘制存活的火星，清场后下一击不占用整个池', () => {
    const d = new Duel()
    const rig = lightRig(new Texture())
    const fx = effects(rig, fighterView(false,rig), fighterView(true,rig))
    for (let i=0;i<20;i++) fx.play(hit)
    fx.update(d.player,d.rival,1/60)
    const pool = fx.group.children.find(m => m instanceof InstancedMesh && m.visible && m.count > 100) as InstancedMesh
    expect(pool.count).toBe(360)
    fx.update(d.player,d.rival,.7)
    expect(pool.count).toBe(0)
    expect(pool.visible).toBe(false)
    fx.play(hit)
    fx.update(d.player,d.rival,1/60)
    expect(pool.count).toBe(43)
    fx.clear(d.player,d.rival)
    expect(pool.count).toBe(0)
  })
})
