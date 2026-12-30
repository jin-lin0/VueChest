import { readFile } from 'node:fs/promises'
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { beforeAll, expect, it } from 'vitest'
import { Run } from '../course'
import { BoatMotion } from '../motion'
import { surface } from '../surf'
import { StageMaps } from '../environment'
import { OutdoorScene } from '../outdoorScene'
import { railReplay, replays } from './replay'

let model: THREE.Group
beforeAll(async () => {
  const asset = await readFile(new URL('../assets/athlete.glb', import.meta.url))
  model = (await new GLTFLoader().parseAsync(Uint8Array.from(asset).buffer, '')).scene
})

function scene(lowPower = false) {
  const maps = new StageMaps(undefined, { load: () => new THREE.Texture() })
  const world = new OutdoorScene(3, lowPower, maps, model)
  const board = world.scene.getObjectByName('board') as THREE.Mesh
  const skin = board.getObjectByName('suit') as THREE.SkinnedMesh
  return { world, board, skin }
}

// 取板沿实际三角面。用最近面的外法线区分指腹贴近板沿和手指穿板。
function railDistance(board: THREE.Mesh) {
  const { index, attributes: { position, region } } = board.geometry
  const rail: THREE.Triangle[] = []
  for (let i=0; i<index!.count; i+=3) {
    const a = index!.getX(i)
    if (region.getX(a) || position.getX(a)>-.17 || Math.abs(position.getZ(a))>.22) continue
    rail.push(new THREE.Triangle().setFromAttributeAndIndices(position,a,index!.getX(i+1),index!.getX(i+2)))
  }
  const nearest = new THREE.Vector3(), normal = nearest.clone()
  return (point: THREE.Vector3) => {
    let gap = Infinity, sign = 1
    for (const face of rail) {
      face.closestPointToPoint(point,nearest)
      const d = point.distanceToSquared(nearest)
      if (d>=gap) continue
      gap = d
      sign = nearest.sub(point).dot(face.getNormal(normal))>0 ? -1 : 1
    }
    return sign*Math.sqrt(gap)
  }
}

it.each([false,true])('甩尾时后手五指扣住板沿，指腹与网格边不切入，松手还原 · 低功耗 %s', lowPower => {
  const { world, board, skin } = scene(lowPower)
  try {
    const run = new Run(3)
    const rest = (model.getObjectByName('suit') as THREE.SkinnedMesh).geometry.attributes.position
    const distance = railDistance(board)
    const local = new THREE.Matrix4(), point = new THREE.Vector3()
    const index = skin.geometry.index!
    const hand = new Map<number,THREE.Vector3>()
    for (let i=0; i<rest.count; i++) if (rest.getX(i)<-.765) hand.set(i,new THREE.Vector3())
    run.start()
    for (let i=0; i<180 && run.crouch<1; i++) run.step(1/60,railReplay[Math.floor(i/12)])
    expect(run.jumping && run.crouch===1).toBe(true)
    world.update(run,run.seconds,0,false,540)
    board.updateMatrixWorld(true)
    local.copy(board.matrixWorld).invert().multiply(skin.matrixWorld)
    const pads = Array<number>(5).fill(Infinity)
    for (const [j,p] of hand) {
      skin.getVertexPosition(j,p).applyMatrix4(local)
      if (rest.getX(j)>-.855) continue
      const z = rest.getZ(j)
      const finger = z<-.056 ? 4 : Math.round((z+.045)/.026)
      pads[finger] = Math.min(pads[finger],distance(p))
    }
    let closest = Infinity
    for (let i=0; i<index.count; i++) {
      const a = hand.get(index.getX(i)), b = hand.get(index.getX(i%3===2 ? i-2 : i+1))
      if (!a || !b) continue
      for (let step=0; step<4; step++) closest = Math.min(closest,distance(point.lerpVectors(a,b,step/4)))
    }
    expect(closest).toBeGreaterThanOrEqual(0)
    expect(Math.max(...pads)).toBeLessThan(.001)
    // 抽手方向随甩尾改变，最靠近板沿的时刻可能在两个模拟步之间。
    const motion = new BoatMotion()
    let transitions = 0
    for (let i=Math.round(run.seconds*60); i<railReplay.length*12 && run.phase==='running'; i++) {
      motion.capture(run)
      run.step(1/60,railReplay[Math.floor(i/12)])
      for (const part of [1/3,2/3,1]) {
        const pose = motion.sample(run,part)
        if (pose.crouch<=.93 || pose.crouch>=1) continue
        transitions++
        world.update(pose,pose.seconds,0,false,540)
        board.updateMatrixWorld(true)
        local.copy(board.matrixWorld).invert().multiply(skin.matrixWorld)
        for (const j of hand.keys()) {
          skin.getVertexPosition(j,point).applyMatrix4(local)
          if (point.x>-.305 && point.y<.09) closest = Math.min(closest,distance(point))
        }
      }
    }
    expect(transitions).toBeGreaterThan(20)
    expect(closest).toBeGreaterThanOrEqual(0)
    world.update(new Run(3),0,1,false,540)
    expect(skin.geometry.attributes.position.array).toEqual(rest.array)
  } finally {
    world.dispose()
  }
})

it('压板、抓板与落浪时双脚踩实防滑垫，膝盖沿脚尖方向屈伸', () => {
  const { world, board, skin } = scene()
  try {
    const feet = ['L','R'].map(side => board.getObjectByName('ankle'+side)!)
    const p = new THREE.Vector3(), q = p.clone(), up = new THREE.Vector3(0,1,0)
    const inverse = new THREE.Matrix4(), local = inverse.clone()
    const rest = skin.geometry.attributes.position
    const soles = Array.from({length:rest.count},(_,i)=>i).filter(i=>rest.getY(i)<-.949)
    let bend = 0, roll = 0, low = Infinity, contact = Infinity
    for (const keys of [replays[3],railReplay]) {
      const run = new Run(3)
      run.start()
      for (let i=0; i<keys.length*12 && run.phase==='running'; i++) {
        run.step(1/60,keys[Math.floor(i/12)])
        if (i%4) continue
        world.update(run,run.seconds,0,false,540)
        board.updateMatrixWorld(true)
        inverse.copy(board.matrixWorld).invert()
        local.copy(inverse).multiply(skin.matrixWorld)
        for (const ankle of feet) {
          ankle.worldToLocal(ankle.parent!.getWorldPosition(q)).normalize()
          bend = Math.max(bend,q.angleTo(up))
          roll = Math.max(roll,Math.abs(q.x))
        }
        const touching = [0,0]
        for (const j of soles) {
          skin.getVertexPosition(j,p).applyMatrix4(local)
          low = Math.min(low,p.y)
          if (p.y-.0757<.001) touching[Number(p.z>0)]++
        }
        contact = Math.min(contact,...touching)
      }
    }
    expect(low).toBeGreaterThanOrEqual(.0757)
    expect(contact).toBeGreaterThan(40)
    expect.soft(bend).toBeLessThan(THREE.MathUtils.degToRad(45))
    expect(roll).toBeLessThan(Math.sin(THREE.MathUtils.degToRad(20)))
  } finally {
    world.dispose()
  }
})

it.each([false,true])('五次落浪前不回填水滴或白沫，落浪时从板底触水线溅出 · 低功耗 %s', lowPower => {
  const { world, board } = scene(lowPower)
  try {
    const spray = world.scene.getObjectByName('edge-spray') as THREE.Points
    const { position, launch } = spray.geometry.attributes
    const barrel = world.scene.getObjectByName('barrel') as THREE.Mesh<THREE.BufferGeometry,THREE.ShaderMaterial>
    const trail = barrel.material.uniforms.uTracks.value.image.data as Float32Array
    const run = new Run(3)
    const motion = new BoatMotion()
    const index = board.geometry.index!
    const { position: hull, region } = board.geometry.attributes
    const faces: THREE.Triangle[] = []
    for (let i=0; i<index.count; i+=3) {
      const a = index.getX(i)
      if (region.getX(a)===0 && hull.getZ(a)>-.25) {
        faces.push(new THREE.Triangle().setFromAttributeAndIndices(hull,a,index.getX(i+1),index.getX(i+2)))
      }
    }
    const p = new THREE.Vector3(), q = p.clone()
    const offset = 3.25
    let before = 0, painted = 0, hits = 0, gap = 0, height = 0, weakest = Infinity
    run.start()
    for (let i=0; i<railReplay.length*12 && run.phase==='running'; i++) {
      motion.capture(run)
      run.step(1/60,railReplay[Math.floor(i/12)])
      const impact = run.seconds===run.landingTime
      if (impact) {
        const pose = motion.sample(run,.98)
        expect(pose.y).toBeGreaterThan(0)
        world.update(pose,pose.seconds+offset,0,lowPower,540)
        if (trail[(Math.floor(pose.meters*8)%128)*4+2]) painted++
      }
      const now = run.seconds+offset
      world.update(run,now,0,lowPower,540)
      if (!impact) continue
      hits++
      let drops = 0
      board.updateMatrixWorld(true)
      const inverse = new THREE.Matrix4().copy(board.matrixWorld).invert()
      for (let j=0; j<launch.count; j++) {
        const time = launch.getW(j)
        if (time<now-.15) continue
        if (time<now-.00001) before++
        drops++
        p.fromBufferAttribute(position,j)
        height = Math.max(height,Math.abs(surface(p.x,-p.z,time)-p.y))
        p.applyMatrix4(inverse)
        let nearest = Infinity
        for (const face of faces) {
          if (Math.abs(face.a.z-p.z)>.09) continue
          face.closestPointToPoint(p,q)
          nearest = Math.min(nearest,q.distanceToSquared(p))
        }
        gap = Math.max(gap,Math.sqrt(nearest))
      }
      weakest = Math.min(weakest,drops)
    }
    expect(hits).toBe(5)
    expect.soft(before).toBe(0)
    expect.soft(painted).toBe(0)
    expect(weakest).toBeGreaterThan(3)
    expect(height).toBeLessThan(.0001)
    expect(gap).toBeLessThan(.001)
  } finally {
    world.dispose()
  }
})
