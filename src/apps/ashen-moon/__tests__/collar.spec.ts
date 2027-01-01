import { Mesh, PlaneGeometry, Raycaster, Texture, Vector3 } from 'three'
import { expect, it } from 'vitest'
import { Fighter } from '../duel'
import { fighterView } from '../fighterView'
import { FINALE_DURATION } from '../finale'
import { finish } from '../finish'
import { lightRig } from '../geometry'

it.each([false,true])('敌方 %s · 披风和双飘带缝入领口，转身、挥刀和倒地时不脱离', enemy => {
  const rig = lightRig(new Texture())
  const actor = fighterView(enemy,rig)
  const fighter = new Fighter(enemy,100)
  actor.animate(fighter,0,0,true,0)
  const {trunk} = actor
  const layers = trunk.children.filter((item): item is Mesh =>
    item instanceof Mesh && item.geometry instanceof PlaneGeometry)
  expect(layers).toHaveLength(3)
  const body = new Mesh(trunk.geometry,trunk.material)
  const ray = new Raycaster()
  const point = new Vector3()
  const cloth = layers.map(layer => {
    const {uv,position} = layer.geometry.attributes
    const seam = []
    for (let i=0;i<position.count;i++) {
      if (uv.getX(i)!==0) continue
      const anchor = new Vector3().fromBufferAttribute(position,i)
      // Check the actual silk surface, excluding straps and metal trim.
      ray.ray.origin.set(anchor.x+1e-6,anchor.y,-1)
      ray.ray.direction.subVectors(anchor,ray.ray.origin).normalize()
      const hit = ray.intersectObject(body).find(({face}) =>
        Math.round(body.geometry.attributes.color.getW(face!.a)*255)===finish.silk)
      expect(hit).toBeDefined()
      expect(anchor.z-hit!.point.z).toBeGreaterThan(.002)
      seam.push({i,anchor})
    }
    expect(seam.length).toBeGreaterThan(2)
    return {layer,position,seam,tip:new Vector3().fromBufferAttribute(position,position.count-1),travel:0}
  })
  let drift=0, ground=Infinity, clearance=Infinity
  for (const move of [enemy?'crush':'storm','fallen'] as const) {
    fighter.enter(move)
    const fallen = move==='fallen'
    const span = fallen ? FINALE_DURATION : fighter.span
    for (let i=0;i<=Math.ceil(span*30);i++) {
      fighter.time=i/30
      fighter.yaw=2*Math.sin(fighter.time*5)
      actor.animate(fighter,fighter.time,1/30,false,fallen ? fighter.time : 0)
      actor.root.updateMatrixWorld()
      for (const fabric of cloth) {
        const {layer,position,seam,tip} = fabric
        for (const {i,anchor} of seam) {
          drift=Math.max(drift,point.fromBufferAttribute(position,i).distanceTo(anchor))
        }
        fabric.travel=Math.max(fabric.travel,point.fromBufferAttribute(position,position.count-1).distanceTo(tip))
        for (let j=0;j<position.count;j++) {
          point.fromBufferAttribute(position,j)
          const radius=Math.hypot(point.x,point.y-.235)
          if (radius<.12) clearance=Math.min(clearance,-point.z-(radius<.024 ? .21 : .1975))
          ground=Math.min(ground,point.applyMatrix4(layer.matrixWorld).y)
        }
      }
    }
  }
  expect(drift).toBeLessThan(.0001)
  expect(ground).toBeGreaterThan(.01)
  expect(clearance).toBeGreaterThan(.002)
  for (const fabric of cloth) expect(fabric.travel).toBeGreaterThan(.2)
  rig.light.dispose()
})
