import { describe, expect, it } from 'vitest'
import { Group, InstancedMesh, Matrix4, Object3D, PerspectiveCamera, Texture, Vector3 } from 'three'
import { attacks, Duel, STEP, stormMark } from '../duel'
import { battleCamera } from '../framing'
import { spiritSwords, stormVeil, swordFlight } from '../storm'
import { techniques } from '../techniques'

function summon(gap: number) {
  const d = new Duel(1, () => .99)
  d.player.z = gap/2
  d.rival.z = -gap/2
  d.mind.update = () => {}
  d.energy = 100
  d.command('storm')
  return d
}

describe('千刃归月', () => {
  it('每个刃面到剑尖只收成一个三角形，法线不为零', () => {
    const blades = spiritSwords()
    const { index, attributes: {position,normal} } = blades.geometry
    const a = new Vector3(), b = new Vector3(), c = new Vector3()
    let smallest = Infinity, shortest = Infinity
    for (let i=0;i<index!.count;i+=3) {
      a.fromBufferAttribute(position,index!.getX(i))
      b.fromBufferAttribute(position,index!.getX(i+1)).sub(a)
      c.fromBufferAttribute(position,index!.getX(i+2)).sub(a)
      smallest = Math.min(smallest,b.cross(c).lengthSq())
    }
    for (let i=0;i<normal.count;i++) shortest = Math.min(shortest,a.fromBufferAttribute(normal,i).lengthSq())
    expect(smallest).toBeGreaterThan(1e-18)
    expect(shortest).toBeCloseTo(1)
  })

  it('只绘制已出鞘且未消散的飞剑，末剑单独保留金色，收势时仅余尾迹', () => {
    const group = new Group()
    const fx = techniques(group, new Texture())
    const blades = group.children.find(obj => obj instanceof InstancedMesh && obj.count===5) as ReturnType<typeof spiritSwords>
    const {player,rival} = summon(3)
    player.enter('storm')
    const matrix = new Matrix4()
    for (const [time,first,count] of [[0,0,0],[.02,0,2],[.22,0,5],[.52,1,4],[.98,4,1],[1.24,0,0]]) {
      player.time = time
      fx.update(player,rival,1/60,false)
      expect(blades.count).toBe(count)
      expect(blades.visible).toBe(count>0)
      if (count) expect(blades.material.uniforms.firstSword.value).toBe(first)
      for (let i=0;i<count;i++) {
        blades.getMatrixAt(i,matrix)
        expect(matrix.determinant()).toBeGreaterThan(0)
      }
    }
    expect(group.children.filter(obj => obj.visible)).toHaveLength(1)
    fx.update(player,rival,1/60,true)
    expect(group.children.some(obj => obj.visible)).toBe(false)
  })

  it.each(['hit', 'block', 'evade', 'miss'])('飞剑独立锁定第一个交点 · %s', mode => {
    const d = summon(mode === 'miss' ? 12 : 4)
    if (mode === 'block') d.rival.enter('guard')
    if (mode === 'evade') d.rival.enter('evade',.48)
    for (let i=0;i<60 && !d.player.beat;i++) d.tick()
    const strike = d.events.find(e=>e.effect==='swing')!
    const contact = d.events.find(e=>e.effect==='hit'||e.effect==='block')
    if (mode === 'block' || mode === 'hit') {
      expect(contact?.effect).toBe(mode)
      expect(contact?.x).toBeCloseTo(strike.x)
      expect(contact?.z).toBeCloseTo(strike.z)
      expect(contact?.y??1.18).toBeCloseTo(strike.y!)
    } else {
      expect(contact).toBeUndefined()
      expect(d.rival.hp).toBe(d.rival.maxHp)
      if (mode === 'miss') expect(d.player.z-strike.z).toBeCloseTo(attacks.storm.reach)
    }
    const f = swordFlight(0)
    const [t] = attacks.storm.beats
    const mark = new Vector3(strike.x,strike.y,strike.z)
    f.aim(d.player,{x:strike.x,y:strike.y!,z:strike.z},strike.yaw,true)
    const trail = f.sample(t-.05,new Vector3())
    d.rival.x += 3
    f.aim(d.player,stormMark(d.player,d.rival),.8,false)
    expect(f.sample(t,new Vector3()).distanceTo(mark)).toBeLessThan(1e-6)
    expect(f.sample(t-.05,new Vector3()).distanceTo(trail)).toBeLessThan(1e-6)
    f.reset()
    f.aim(d.player,stormMark(d.player,d.rival),.8,false)
    expect(f.sample(t,new Vector3()).distanceTo(mark)).toBeGreaterThan(1)
  })

  it.each([30,60,120,144])('%i 帧 · 五段依次穿过命中点，停顿帧内不漂移', fps => {
    const d = summon(4.35)
    const flights = attacks.storm.beats.map((_,i) => swordFlight(i))
    const sword = new Object3D()
    const frozen = new Matrix4()
    let previous = -1, elapsed = 0, contacts = 0, pauses = 0
    for (let frame=0;frame<2*fps && d.player.beat<5;frame++) {
      elapsed+=1/fps
      while (elapsed>=STEP) {
        elapsed-=STEP
        d.tick()
      }
      for (const event of d.events.splice(0)) {
        if (event.effect !== 'swing') continue
        const flight = flights[contacts++]
        expect(event.beat).toBe(contacts)
        flight.aim(d.player,{x:event.x,y:event.y!,z:event.z},event.yaw,true)
        flight.pose(d.player.time,sword)
        const through = new Vector3(event.x,event.y,event.z)
        expect(through.applyMatrix4(frozen.copy(sword.matrix).invert()).length()).toBeLessThan(.32)
        frozen.copy(sword.matrix)
      }
      if (contacts) {
        // Above 120 Hz consecutive frames can also share a tick outside hit stop.
        flights[contacts-1].pose(d.player.time,sword)
        if (d.player.time===previous) {
          expect(sword.matrix.equals(frozen)).toBe(true)
          if (d.freeze>0) pauses++
        }
        frozen.copy(sword.matrix)
      }
      previous=d.player.time
    }
    expect(contacts).toBe(5)
    expect(pauses).toBeGreaterThan(0)
    expect(d.rival.maxHp-d.rival.hp).toBe(65)
    expect(stormVeil(d.player,.6)).toBe(0)
    d.player.enter('idle')
    expect(stormVeil(d.player,0)).toBe(0)
  })

  it.each([16/9,4/3,.78,390/844])('画幅 %f · 阵列不出画，剑尖不穿地', aspect => {
    const model = spiritSwords()
    const v = new Vector3(), blade = new Object3D()
    const vertices = model.geometry.attributes.position
    let edge = 0, low = Infinity
    for (const gap of [1.42,4.35,6.4,9]) {
      const lens = new PerspectiveCamera(45,aspect,.055,125)
      const frame = battleCamera(lens)
      const d = summon(gap)
      const flights = attacks.storm.beats.map((_,i) => swordFlight(i))
      let zoom=0
      frame(d,0,0,0,0,0,true)
      for (let i=0;i<90;i++) {
        d.tick()
        d.tick()
        for (const e of d.events.splice(0)) {
          if (e.effect==='cast') zoom=-.66
          if (e.effect==='hit') zoom=.18
          if (e.effect==='swing') flights[e.beat-1].aim(d.player,{x:e.x,y:e.y!,z:e.z},e.yaw,true)
        }
        frame(d,1/60,0,zoom,0,i/60,false)
        lens.updateMatrixWorld()
        zoom*=Math.exp(-7/60)
        for (const flight of flights) {
          flight.aim(d.player,stormMark(d.player,d.rival),d.player.yaw,false)
          if (!flight.pose(d.player.time,blade)) continue
          for (let j=0;j<vertices.count;j+=3) {
            v.fromBufferAttribute(vertices,j).applyMatrix4(blade.matrix)
            low=Math.min(low,v.y)
            v.project(lens)
            edge=Math.max(edge,Math.abs(v.x),Math.abs(v.y))
          }
        }
      }
    }
    model.geometry.dispose()
    model.material.dispose()
    expect(edge).toBeLessThan(.94)
    expect(low).toBeGreaterThan(.05)
  })
})
