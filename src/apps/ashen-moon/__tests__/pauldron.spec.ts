import { DoubleSide, Mesh, MeshBasicMaterial, Raycaster, Texture, Vector3 } from 'three'
import { expect, it, vi } from 'vitest'
import { chestCrest } from '../breastplate'
import { Fighter, type Move } from '../duel'
import { fighterView } from '../fighterView'
import { FINALE_DURATION } from '../finale'
import { finish } from '../finish'
import { Carving, lightRig, type Point } from '../geometry'
import { pauldron, shoulderCrest } from '../pauldron'

it.each([false,true])('敌方 %s · 肩徽八角与交叉绳头嵌入漆面，内衬不穿出', enemy => {
  for (const side of [-1,1]) {
    // Keep the lining, plates and fastenings separate so a ray cannot
    // mistake a gilt rim or the crest itself for the supporting surface.
    const plates = new Carving(), lining = new Carving(), badge = new Carving()
    vi.spyOn(plates,'loft').mockImplementation((...args)=>lining.loft(...args))
    const ties = vi.spyOn(plates,'wrap').mockImplementation(()=>{})
    pauldron(plates,enemy,side)
    shoulderCrest(badge,enemy,side)
    const material = new MeshBasicMaterial({side:DoubleSide})
    const shell = new Mesh(plates.geometry(),material)
    const leather = new Mesh(lining.geometry(),material)
    const {position,color} = shell.geometry.attributes
    const ray = new Raycaster()
    ray.ray.direction.set(-side,0,0)
    function depth([x,y,z]: Point) {
      ray.ray.origin.set(side,y,z)
      const hit = ray.intersectObject(shell).find(({face}) =>
        Math.round(color.getW(face!.a)*255)===finish.lacquer)
      if (!hit) throw new Error('肩甲配件超出漆面')
      return (hit.point.x-x)*side
    }

    const points = badge.geometry().attributes.position
    const anchors = new Set<string>()
    for (let i=0;i<points.count;i++) {
      const p: Point = [points.getX(i),points.getY(i),points.getZ(i)]
      if (depth(p)>.002) anchors.add(p.join())
    }
    expect(anchors.size).toBe(8)

    expect(ties.mock.calls).toHaveLength(16)
    for (const [rings] of ties.mock.calls) {
      for (const point of [...rings[0],...rings.at(-1)!]) expect(depth(point)).toBeGreaterThan(.002)
      for (const ring of rings.slice(1,-1)) {
        for (const point of ring) expect(depth(point)).toBeLessThan(-.002)
      }
    }

    const p = new Vector3()
    let tested=0, clearance=Infinity
    for (let i=0;i<position.count;i++) {
      if (Math.round(color.getW(i)*255)!==finish.lacquer) continue
      p.fromBufferAttribute(position,i)
      ray.ray.origin.set(side,p.y,p.z)
      const hit = ray.intersectObject(leather)[0]
      if (!hit) continue
      tested++
      clearance=Math.min(clearance,(p.x-hit.point.x)*side)
    }
    expect(tested).toBeGreaterThan(30)
    expect(clearance).toBeGreaterThan(.001)
  }
})

it.each([false,true])('敌方 %s · 抬臂、格挡与倒地时双肩避开胸徽、头部和地面', enemy => {
  const rig = lightRig(new Texture())
  const actor = fighterView(enemy,rig)
  const f = new Fighter(enemy,100)
  const crest = new Carving()
  chestCrest(crest,enemy)
  const chest = crest.geometry()
  chest.computeBoundingBox()
  const moves: Move[] = enemy ? ['guard','crush','flurry','fallen'] : ['guard','plunge','rising','storm','fallen']
  const p = new Vector3()
  let clearance=Infinity
  for (const move of moves) {
    f.enter('idle')
    actor.animate(f,0,0,false,0)
    f.enter(move)
    const duration = move==='fallen' ? FINALE_DURATION : move==='guard' ? .35 : f.span
    for (let i=0;i<=Math.ceil(duration*30);i++) {
      f.time=i/30
      actor.animate(f,f.time,1/30,false,move==='fallen' ? f.time : 0)
      actor.root.updateMatrixWorld()
      const toHead = actor.head.matrix.clone().invert()
      for (const {sleeve} of actor.limbs) {
        const {position}=sleeve.geometry.attributes
        for (let j=0;j<position.count;j++) {
          p.fromBufferAttribute(position,j).applyMatrix4(sleeve.matrix)
          clearance=Math.min(clearance,chest.boundingBox!.distanceToPoint(p))
          p.applyMatrix4(toHead)
          const radius=Math.hypot(p.x,p.z)
          clearance=Math.min(clearance,Math.max(radius-.14,-.12-p.y,p.y-.19))
          if (!enemy) clearance=Math.min(clearance,Math.max(radius-.394,.097-p.y,p.y+.6*radius-.355))
          clearance=Math.min(clearance,p.applyMatrix4(actor.head.matrixWorld).y)
        }
      }
    }
  }
  expect(clearance).toBeGreaterThan(.005)
  rig.light.dispose()
})
