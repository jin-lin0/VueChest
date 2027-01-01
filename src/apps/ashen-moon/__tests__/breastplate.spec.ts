import { DoubleSide, Mesh, MeshBasicMaterial, Raycaster, Texture, Vector3 } from 'three'
import { expect, it, vi } from 'vitest'
import { breastplate, chestCrest } from '../breastplate'
import { Fighter, type Move } from '../duel'
import { fighterView } from '../fighterView'
import { finish } from '../finish'
import { Carving, lightRig } from '../geometry'

it.each([false,true])('敌方 %s · 胸徽底托和交叉系绳两端嵌入甲片', enemy => {
  // Cast only against the plates so the bindings cannot hit themselves.
  const plates = new Carving()
  const wraps = vi.spyOn(plates,'wrap').mockImplementation(()=>{})
  breastplate(plates,enemy)
  const shell = new Mesh(plates.geometry(),new MeshBasicMaterial({side:DoubleSide}))
  const ray = new Raycaster()
  function depth(x: number, y: number, z: number) {
    const side = Math.sign(z)
    ray.ray.origin.set(x,y,side)
    ray.ray.direction.set(0,0,-side)
    return (ray.intersectObject(shell)[0].point.z-z)*side
  }
  const ties = wraps.mock.calls.filter(([,color])=>color>>>24===finish.cord)
  expect(ties).toHaveLength(6*4*2)
  for (const [rings] of ties) {
    for (const end of [rings[0],rings.at(-1)!]) {
      for (const point of end) expect(depth(...point)).toBeGreaterThan(.001)
    }
    expect(rings[2].some(point=>depth(...point)<-.004)).toBe(true)
  }

  const emblem = new Carving()
  chestCrest(emblem,enemy)
  const {position} = emblem.geometry().attributes
  const anchors = new Set<string>()
  for (let i=0;i<position.count;i++) {
    const x=position.getX(i), y=position.getY(i), z=position.getZ(i)
    if (z>=.16) continue
    expect(depth(x,y,z)).toBeGreaterThan(0)
    anchors.add([x,y].join())
  }
  expect(anchors.size).toBe(8)
})

it.each([false,true])('敌方 %s · 格挡、收招和挥砍时手臂与剑柄避开胸徽', enemy => {
  const rig=lightRig(new Texture())
  const actor=fighterView(enemy,rig)
  const f=new Fighter(enemy,100)
  const badge=new Carving()
  chestCrest(badge,enemy)
  const geometry=badge.geometry()
  geometry.computeBoundingBox()
  const bounds=geometry.boundingBox!
  const parts=[actor.weapon,actor.support,...actor.limbs.map(l=>l.glove)]
  const point=new Vector3()
  const moves: Move[]=enemy ? ['guard','slash','flurry','thrust','crush']
    : ['guard','cut','return','finish','dash','rising','cleave','plunge']
  for (const move of moves) {
    f.enter('idle')
    actor.animate(f,0,0,false,0)
    f.enter(move)
    const duration=move==='guard' ? .35 : f.span
    for (;f.time<duration;f.time+=1/60) {
      actor.animate(f,f.time,1/60,false,0)
      for (const part of parts) {
        part.updateMatrix()
        const {position}=part.geometry.attributes
        for (let j=0;j<position.count;j++) {
          point.fromBufferAttribute(position,j).applyMatrix4(part.matrix)
          if (bounds.containsPoint(point)) throw new Error(`${move} @ ${f.time} · 胸徽穿模`)
        }
      }
    }
  }
  rig.light.dispose()
})
