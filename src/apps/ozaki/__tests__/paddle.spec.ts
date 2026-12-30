import * as THREE from 'three'
import { afterAll, expect, it } from 'vitest'
import { Run } from '../course'
import { StageMaps } from '../environment'
import { swell } from '../river'
import { RiverScene } from '../river3d'
import { replays, riskReplays } from './replay'

function scene(lowPower = false) {
  return new RiverScene(new StageMaps(undefined,{load:()=>new THREE.Texture()}),lowPower)
}

const world = scene()
const { raft } = world
const paddle = raft.root.getObjectByName('paddle') as THREE.Mesh
afterAll(() => world.dispose())

// 分指测量靠杆一侧的指腹，同时检查手套三角形的边，避免两个接触点之间切进桨杆。
function gripClearance(mesh: THREE.Mesh) {
  const points = Array.from({length:mesh.geometry.attributes.position.count},(_,i)=>
    mesh.getVertexPosition(i,new THREE.Vector3()))
  const radius = .0165
  const pads = Array<number>(10).fill(Infinity)
  let closest = Infinity
  const index = mesh.geometry.index!
  for (let i=0; i<index.count; i++) {
    const a = points[index.getX(i)]
    const x = Math.abs(a.x)
    if (x<.28 || x>.5) continue
    const b = points[index.getX(i%3===2 ? i-2 : i+1)]
    const y = b.y-a.y, z = b.z-a.z
    const t = THREE.MathUtils.clamp(-(y*a.y+z*a.z)/(y*y+z*z || 1),0,1)
    closest = Math.min(closest,Math.hypot(a.y+t*y,a.z+t*z)-radius)
    const digit = Math.round((x-.35)/.025)
    if (digit< -1 || digit>3 || (digit===-1 ? a.y>-.012 : a.z>-.012)) continue
    const pad = digit+1+(a.x>0 ? 5 : 0)
    pads[pad] = Math.min(pads[pad],Math.hypot(a.y,a.z)-radius)
  }
  expect(closest).toBeGreaterThanOrEqual(-.00005)
  expect(Math.max(...pads)).toBeLessThan(.001)
}

it.each([false,true])('左右手套沿杆扣紧，拇指和四个指腹各自贴合 · 低功耗 %s', lowPower => {
  const w = lowPower ? scene(true) : world
  try {
    const mesh = w.raft.root.getObjectByName('paddle') as THREE.Mesh
    const run = new Run()
    run.start()
    const weights = mesh.morphTargetInfluences!
    const seen = new Set<number>()
    gripClearance(mesh)
    // 普通线首次充分浸没左、右桨叶分别在第 46、446 帧。
    for (let i=0; i<600 && seen.size<2; i++) {
      run.step(1/60,replays[0][Math.floor(i/12)])
      w.update(run,run.seconds,0,false,540)
      if (w.raft.blade.w<.95) continue
      const pulling = Number(w.raft.blade.x>w.raft.root.position.x)
      if (seen.has(pulling)) continue
      expect(weights[pulling]).toBeGreaterThanOrEqual(.95)
      expect(weights[1-pulling]).toBeLessThan(weights[pulling])
      const base = mesh.geometry.attributes.position
      const p = new THREE.Vector3(), rest = new THREE.Vector3()
      let flex = 0, slip = 0
      for (let j=0; j<base.count; j++) {
        rest.fromBufferAttribute(base,j)
        const shift = mesh.getVertexPosition(j,p).distanceTo(rest)
        const x = Math.abs(rest.x)
        if (x<.28 || x>.5) slip = Math.max(slip,shift)
        else if (Number(rest.x>0)===pulling) flex = Math.max(flex,shift)
      }
      expect(flex).toBeGreaterThan(.001)
      expect(slip).toBeLessThan(1e-6)
      gripClearance(mesh)
      seen.add(pulling)
    }
    expect(seen.size).toBe(2)
    w.update(new Run(),0,1,false,540)
    expect(weights).toEqual([0,0])
    expect(w.raft.blade.w).toBe(0)
  } finally {
    if (lowPower) w.dispose()
  }
})

it('险线连续换桨时前臂等长，腕关节随肩肘转向且不会翻折', () => {
  const sleeves = ['left','right'].map(side=>raft.root.getObjectByName(side+'-sleeve') as THREE.SkinnedMesh)
  const hand = new THREE.Vector3(), arm = hand.clone()
  const run = new Run()
  run.start()
  let stretch = 0, bend = 0
  for (let i=0; i<1050; i++) {
    run.step(1/60,riskReplays[0][Math.floor(i/12)])
    raft.update(run,true,run.seconds)
    hand.set(0,-.01,.064).applyQuaternion(paddle.quaternion)
    for (const skin of sleeves) {
      const [wrist,elbow] = skin.skeleton.bones
      arm.subVectors(elbow.position,wrist.position)
      stretch = Math.max(stretch,Math.abs(arm.length()-.301))
      bend = Math.max(bend,arm.angleTo(hand))
    }
  }
  expect.soft(stretch).toBeLessThan(1e-6)
  expect(bend).toBeLessThan(THREE.MathUtils.degToRad(50))
})

it('切浪时桨花跟随水下桨刃，浅角度入水也能留下波纹', () => {
  const point = new THREE.Vector3()
  const pos = paddle.geometry.attributes.position
  const edges = Array.from({length:pos.count},(_,i)=>new THREE.Vector3().fromBufferAttribute(pos,i))
    .filter(p=>Math.abs(p.x)>.86 && p.y<0)
  const index = paddle.geometry.index!
  const triangles: THREE.Triangle[] = []
  const inverse = new THREE.Matrix4(), nearest = new THREE.Vector3()
  for (let i=0; i<index.count; i+=3) {
    if (Math.abs(pos.getX(index.getX(i)))<.75) continue
    triangles.push(new THREE.Triangle().setFromAttributeAndIndices(pos,index.getX(i),index.getX(i+1),index.getX(i+2)))
  }
  let missed = 0, dry = 0, wet = 0, maxGap = 0
  for (const recording of [replays[0],riskReplays[0]]) {
    const run = new Run()
    run.start()
    for (let i=0; i<800; i++) {
      run.step(1/60,recording[Math.floor(i/12)])
      world.update(run,run.seconds,0,false,540)
      raft.root.updateMatrixWorld(true)
      let depth = -Infinity
      for (const edge of edges) {
        point.copy(edge).applyMatrix4(paddle.matrixWorld)
        depth = Math.max(depth,swell(point.x,-point.z,run.seconds)-point.y)
      }
      if (raft.blade.w>0) {
        const {x,y,z} = raft.blade
        point.set(x,y,z).applyMatrix4(inverse.copy(paddle.matrixWorld).invert())
        let gap = Infinity
        for (const triangle of triangles) {
          triangle.closestPointToPoint(point,nearest)
          gap = Math.min(gap,point.distanceToSquared(nearest))
        }
        maxGap = Math.max(maxGap,Math.sqrt(gap))
        dry = Math.max(dry,-depth)
        wet++
      } else missed = Math.max(missed,depth)
    }
  }
  expect(wet).toBeGreaterThan(80)
  expect(maxGap).toBeLessThan(.001)
  expect(dry).toBeLessThan(.001)
  expect(missed).toBeLessThan(.005)
})
