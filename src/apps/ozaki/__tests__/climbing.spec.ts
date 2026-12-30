import * as THREE from 'three'
import { expect, it } from 'vitest'
import { Run } from '../course'
import { StageMaps } from '../environment'
import { OutdoorScene } from '../outdoorScene'
import { rim, rimDepth } from '../rockFace'
import { holds, riskLines } from '../routes'
import { lockReplay } from './replay'

function scene(lowPower = false) {
  return new OutdoorScene(6,lowPower,new StageMaps(undefined,{load:()=>new THREE.Texture()}))
}

// 只对手掌附近的实际岩沿三角形求距离，负值表示顶点在岩石内侧。
function rockDistance(world: OutdoorScene, palm: THREE.Vector3) {
  const rock = (world.scene.getObjectByName('holds') as THREE.Mesh).geometry
  const index = rock.index!, pos = rock.attributes.position
  const v = new THREE.Vector3(), n = new THREE.Vector3()
  const triangles: THREE.Triangle[] = []
  for (let j=0;j<index.count;j+=3) {
    v.fromBufferAttribute(pos,index.getX(j))
    if (v.distanceToSquared(palm)>.16**2) continue
    triangles.push(new THREE.Triangle().setFromAttributeAndIndices(pos,index.getX(j),index.getX(j+1),index.getX(j+2)))
  }
  return (point: THREE.Vector3) => {
    let nearest = Infinity
    for (const triangle of triangles) {
      triangle.closestPointToPoint(point,v)
      const distance = v.distanceToSquared(point)
      if (distance>=Math.abs(nearest)) continue
      nearest = v.sub(point).dot(triangle.getNormal(n))>0 ? -distance : distance
    }
    return Math.sign(nearest)*Math.sqrt(Math.abs(nearest))
  }
}

// 五指按相同拓扑合并绘制。分开取各指与岩面的最小距离，掌撑时也能跟踪向外张开的拇指。
function fingertips(mesh: THREE.Mesh, gap: (p: THREE.Vector3)=>number) {
  const count = mesh.geometry.attributes.position.count/5
  const p = new THREE.Vector3()
  return Array.from({length:5},(_,f)=>{
    let nearest = Infinity
    for (let j=0;j<count;j++) {
      mesh.getVertexPosition(f*count+j,p).applyMatrix4(mesh.matrixWorld)
      nearest = Math.min(nearest,gap(p))
    }
    return nearest
  })
}

it.each([false,true])('起点、24 个普通岩台和 4 个险线岩台上，五指各自贴住岩沿 · 低功耗 %s', low => {
  const world = scene(low)
  const run = new Run(6)
  run.start()
  let clearance = 0, overlap = 0
  for (const {at,x} of [{at:0,x:0},...holds,...riskLines[6]]) {
    run.passed = run.meters = at
    run.anchor = run.x = x
    world.update(run,0,0,false,540)
    world.scene.updateMatrixWorld(true)
    const side = at%2 ? 'right' : 'left'
    const palm = world.scene.getObjectByName(side+'-glove')!
    const fingers = world.scene.getObjectByName(side+'-fingers') as THREE.Mesh
    const gaps = fingertips(fingers,rockDistance(world,palm.position))
    clearance = Math.max(clearance,...gaps)
    overlap = Math.max(overlap,...gaps.map(gap=>-gap))
  }
  expect(clearance).toBeLessThan(.001)
  expect(overlap).toBeLessThan(.0001)
  world.dispose()
})

it('双手翻上崖顶时，各个指腹都有支撑', () => {
  const world = scene(true)
  const run = new Run(6)
  run.start()
  for (const keys of lockReplay) for (let i=0;i<12 && run.phase==='running';i++) run.step(1/60,keys)
  expect(run.phase).toBe('won')
  world.update(run,run.seconds,0,false,720)
  world.update(run,run.seconds+1,0,false,720)
  world.scene.updateMatrixWorld(true)
  for (const side of ['left','right']) {
    const fingers = world.scene.getObjectByName(side+'-fingers') as THREE.Mesh
    const gaps = fingertips(fingers,p=>Math.max(p.y-rim,p.z-rimDepth(p.x)))
    expect(Math.max(...gaps)).toBeLessThan(.001)
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(0)
  }
  world.dispose()
})

it('锁臂只收紧手背，飞抓后屈肘卸力，减少动态时保留握点并取消回弹和粉尘', () => {
  const world = scene()
  const run = new Run(6)
  const palm = world.scene.getObjectByName('left-glove') as THREE.Mesh
  const fingers = world.scene.getObjectByName('left-fingers') as THREE.Mesh
  const elbow = world.scene.getObjectByName('left-upper-arm')!
  const dust = world.scene.getObjectByName('chalk') as THREE.Points<THREE.BufferGeometry,THREE.ShaderMaterial>
  run.start()
  let bursts = 0, tension = 0, anchor: THREE.Vector3 | undefined
  for (let i=0;i<lockReplay.length*12 && run.passed<5;i++) {
    run.step(1/60,lockReplay[Math.floor(i/12)])
    world.update(run,run.seconds,0,false,540)
    if (run.passed!==4 || run.meters<3.48) continue
    anchor ??= palm.position.clone()
    expect(palm.position.equals(anchor)).toBe(true)
    expect(fingers.morphTargetInfluences![1]).toBe(1)
    if (run.effort>.6) tension = Math.max(tension,palm.morphTargetInfluences![0])
    if (run.meters<3.58 || run.meters>3.72) continue
    expect(dust.visible).toBe(true)
    expect(dust.material.uniforms.uImpact.value).toBeGreaterThan(.7)
    const loaded = elbow.position.clone()
    world.update(run,run.seconds,0,true,540)
    expect(dust.visible).toBe(false)
    expect(palm.position.equals(anchor)).toBe(true)
    expect(elbow.position.distanceTo(loaded)).toBeGreaterThan(.005)
    world.update(run,run.seconds,0,false,540)
    expect(elbow.position.equals(loaded)).toBe(true)
    bursts++
  }
  expect(bursts).toBeGreaterThan(2)
  expect(tension).toBeGreaterThan(.85)
  world.dispose()
})

it('撤腕先越过岩脊，撑起后手套和腕封从崖面上方通过', () => {
  const world = scene()
  const run = new Run(6)
  run.start()
  const p = new THREE.Vector3()
  const fingers = world.scene.getObjectByName('left-fingers') as THREE.Mesh
  const wrists = ['left','right'].map(side=>world.scene.getObjectByName(side+'-glove') as THREE.Mesh)
  let distance: ReturnType<typeof rockDistance> | undefined
  let gap = Infinity, rimGap = Infinity
  for (let frame=0;frame<lockReplay.length*12 && run.phase==='running';frame++) {
    run.step(1/60,lockReplay[Math.floor(frame/12)])
    if (run.passed!==21 || run.meters>20.22) continue
    world.update(run,run.seconds,0,false,540)
    world.scene.updateMatrixWorld(true)
    distance ??= rockDistance(world,wrists[0].position)
    for (const mesh of [fingers,wrists[0]]) {
      for (let i=0;i<mesh.geometry.attributes.position.count;i++) {
        mesh.getVertexPosition(i,p).applyMatrix4(mesh.matrixWorld)
        const d = distance(p)
        if (Math.abs(d)<.01) gap = Math.min(gap,d)
      }
    }
  }
  expect(gap).toBeLessThan(.001)
  expect(gap).toBeGreaterThanOrEqual(0)
  expect(run.phase).toBe('won')
  world.update(run,run.seconds,0,false,540)
  for (let frame=69;frame<=85;frame++) {
    world.update(run,run.seconds+frame/60,0,false,540)
    world.scene.updateMatrixWorld(true)
    for (const palm of wrists) for (let j=0;j<palm.geometry.attributes.position.count;j++) {
      palm.getVertexPosition(j,p).applyMatrix4(palm.matrixWorld)
      rimGap = Math.min(rimGap,Math.max(p.y-rim,p.z-rimDepth(p.x)))
    }
  }
  expect(rimGap).toBeGreaterThanOrEqual(0)
  world.dispose()
})
