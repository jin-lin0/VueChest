import { canopyHitsWall } from '../parachute'
import { readFile } from 'node:fs/promises'
import { setImmediate } from 'node:timers/promises'
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { afterEach, beforeAll, expect, it, vi } from 'vitest'
import { arches, hitsArch } from '../arches'
import { StageMaps } from '../environment'
import { Run } from '../course'
import { OutdoorScene } from '../outdoorScene'
import { BoatMotion } from '../motion'
import { crevasses, gapLength, gripX, heelTarget, mantleTime, riskLines, shaftRadius, shaftX, shaftY, skiFloor, skiRocks, stages, streamLevel, streamWidth, streamX, valleyFir, wingCenter, wingFloor, wingWall } from '../routes'
import { airReplay, approachReplays, archReplay, carveReplay, dynoReplay, lockReplay, railReplay, replays, ripReplays, riskReplays, rollReplays, spotReplays, spinReplay, tubeReplay, twistReplays } from './replay'
import { snowSurface } from '../skiContact'
import { rim, rimDepth } from '../rockFace'
import { surface, swell, tubes } from '../surf'

let model: THREE.Group
beforeAll(async () => {
  const asset = await readFile(new URL('../assets/athlete.glb', import.meta.url))
  model = (await new GLTFLoader().parseAsync(Uint8Array.from(asset).buffer, '')).scene
})

// 连续同步回放在并行负载下可能超过一分钟，留出事件循环处理 Vitest 的进度回执。
afterEach(() => setImmediate())

function scene(stage: 1 | 2 | 3 | 4 | 5 | 6 | 7) {
  return new OutdoorScene(stage, false, new StageMaps(undefined,{load: () => new THREE.Texture()}), model)
}

it.each([false,true])('雪道松树避开冰缝，树根落在雪坡或山脊上，近远共用同一根树干 · 低功耗 %s', low => {
  const world = new OutdoorScene(5,low,new StageMaps(undefined,{load:()=>new THREE.Texture()}),model)
  const crowns = world.scene.getObjectByName('fir-crowns') as THREE.InstancedMesh
  const branches = world.scene.getObjectByName('fir-boughs') as THREE.InstancedMesh
  const ground = world.scene.children.filter(m=>m.name==='snowfield' || m.name==='ridge')
  const ray = new THREE.Raycaster()
  ray.ray.direction.set(0,-1,0)
  const root = new THREE.Vector3(), matrix = new THREE.Matrix4(), trunk = new THREE.Matrix4()
  expect(crowns.count).toBeGreaterThan(400)
  let missed = 0, error = 0
  for (let i=0;i<crowns.count;i++) {
    crowns.getMatrixAt(i,matrix)
    root.setFromMatrixPosition(matrix)
    if (crevasses.some(edge=>-root.z>=edge && -root.z<=edge+gapLength)) missed++
    if (i%23) continue
    ray.ray.origin.copy(root).setY(600)
    const hit = ray.intersectObjects(ground,false)[0]
    error = Math.max(error,Math.abs(hit.point.y-root.y-.08))
  }
  expect(missed).toBe(0)
  expect(error).toBeLessThan(.001)
  expect(crowns.count).toBe(branches.count)
  expect(crowns.geometry.index!.count/3).toBeLessThanOrEqual(low ? 4 : 8)
  for (let i=0;i<crowns.count;i+=11) {
    crowns.getMatrixAt(i,matrix)
    branches.getMatrixAt(i,trunk)
    expect(matrix.equals(trunk)).toBe(true)
  }
  expect(crowns.instanceColor!.array).toEqual(branches.instanceColor!.array)
  expect(Math.min(...crowns.instanceColor!.array)).toBeLessThan(.25)
  expect(Math.max(...crowns.instanceColor!.array)).toBeGreaterThan(.8)
  world.dispose()
})

it('翼装林梢顶点与碰撞圆锥共轴，近处枝叶不另生树尖', () => {
  const world = scene(4)
  const crowns = world.scene.getObjectByName('fir-crowns') as THREE.InstancedMesh
  const branches = world.scene.getObjectByName('fir-boughs') as THREE.InstancedMesh
  const tip = new THREE.Vector3(), matrix = new THREE.Matrix4()
  let error = 0
  for (let i=0;i<branches.count;i++) {
    const tree = valleyFir(i)
    for (const mesh of [crowns,branches]) {
      mesh.getMatrixAt(i,matrix)
      tip.set(0,1,0).applyMatrix4(matrix)
      error = Math.max(error,Math.hypot(tip.x-tree.x,tip.z+tree.d,tip.y-wingFloor(tree.d)-tree.height+1))
    }
  }
  expect(error).toBeLessThan(.0001)
  world.dispose()
})

it('海岛只剔除完全沉没的三角形，俯冲后重开可以重新看见远岛', () => {
  const world = scene(1)
  const island = world.scene.getObjectByName('island') as THREE.Mesh
  const sea = world.scene.getObjectByName('sea')!
  const distant = world.scene.getObjectByName('archipelago')!
  const p = island.geometry.getAttribute('position')
  const index = island.geometry.index!
  let above = 0, shore = 0
  for (let i=0;i<index.count;i+=3) {
    const a = p.getY(index.getX(i)), b = p.getY(index.getX(i+1)), c = p.getY(index.getX(i+2))
    if (Math.min(a,b,c)>=sea.position.y) above++
    else if (Math.max(a,b,c)>=sea.position.y) shore++
  }
  expect(shore).toBeGreaterThan(0)
  expect(above).toBeGreaterThan(shore)
  expect((above+shore)*3).toBe(index.count)
  world.camera.aspect = 16/9
  world.camera.updateProjectionMatrix()
  const run = new Run(1)
  run.start()
  for (const altitude of [1400,225,1400]) {
    run.meters = run.chapter.length-altitude
    world.update(run,0,0,false,480)
    expect(distant.visible).toBe(altitude===1400)
  }
  world.dispose()
})

it.each([1, 2, 3, 4, 5, 6, 7] as const)('第 %i 项开场避开标题与操作区，开赛后复原跟拍视野', stage => {
  const world = scene(stage)
  const { camera } = world
  const run = new Run(stage)
  const landmarks = (stage === 6 ? ['left-glove', 'right-glove', 'next-hold']
    : ['head', 'wristL', 'wristR', 'ankleL', 'ankleR']).map(name => world.scene.getObjectByName(name)!)
  const point = new THREE.Vector3()
  for (const aspect of [16 / 9, 4 / 3, 1, 390 / 844]) {
    camera.aspect = aspect
    camera.updateProjectionMatrix()
    for (const reduced of [true, false]) {
      world.update(run, 0, 1, reduced, 720)
      world.scene.updateMatrixWorld(true)
      const box = new THREE.Box3()
      for (const landmark of landmarks) box.expandByPoint(landmark.getWorldPosition(point).project(camera))
      expect(box.min.x).toBeGreaterThan(aspect > 1 ? .06 : -.85)
      expect(box.max.x).toBeLessThan(.85)
      expect(box.min.y).toBeGreaterThan(-.52)
      expect(box.max.y).toBeLessThan(aspect > 1 ? .52 : .32)
      world.update(run, 0, 0, reduced, 720)
      const full = new THREE.PerspectiveCamera(camera.fov, aspect, camera.near, camera.far)
      expect(camera.projectionMatrix.equals(full.projectionMatrix)).toBe(true)
    }
  }
  world.dispose()
})

it.each([1,2,5] as const)('第 %i 项握紧拉环或雪杖后全身仍有单位法线，原始模型不变', stage => {
  const original = (model.getObjectByName('suit') as THREE.SkinnedMesh).geometry
  const source = original.getAttribute('normal')
  const snapshot = source.array.slice()
  const world = scene(stage)
  const skin = world.scene.getObjectByName('suit') as THREE.SkinnedMesh
  const normal = skin.geometry.getAttribute('normal')
  const position = skin.geometry.getAttribute('position')
  const n = new THREE.Vector3()
  let error = 0, fingers = 0
  for (let i=0;i<normal.count;i++) {
    n.fromBufferAttribute(normal,i)
    error = Math.max(error,Math.abs(1-n.length()))
    if (Math.abs(position.getX(i))>.84 && normal.getY(i)!==source.getY(i)) fingers++
  }
  expect(error).toBeLessThan(.008)
  expect(fingers).toBeGreaterThan(50)
  expect(source.array).toEqual(snapshot)
  world.dispose()
})

it.each([1,2] as const)('跳伞 %i 抽伞只收右手，双手握绳，卸力后松开，重开恢复原手势', stage => {
  const world = scene(stage)
  const skin = world.scene.getObjectByName('suit') as THREE.SkinnedMesh
  const p = skin.geometry.getAttribute('position') as THREE.BufferAttribute
  const n = skin.geometry.getAttribute('normal')
  const v = new THREE.Vector3(), run = new Run(stage)
  function span(pitch: number, t = 0) {
    run.pitch = pitch
    world.update(run,t,0,false,540)
    let left = 0, right = 0, error = 0
    for (let i=0;i<p.count;i++) {
      left = Math.max(left,-p.getX(i))
      right = Math.max(right,p.getX(i))
      if (Math.abs(p.getX(i))>.8) error = Math.max(error,Math.abs(1-v.fromBufferAttribute(n,i).length()))
    }
    expect(error).toBeLessThan(.008)
    return [left,right]
  }
  const open = span(0)
  expect(Math.min(...open)).toBeGreaterThan(.94)
  const pull = span(.19)
  expect(pull[0]).toBe(open[0])
  expect(pull[1]).toBeLessThan(.91)
  expect(Math.max(...span(1))).toBeLessThan(.91)
  const version = p.version
  span(1)
  expect(p.version).toBe(version)
  run.meters = run.chapter.length
  run.phase = 'won'
  span(1,4)
  expect(span(1,5)).toEqual(open)
  run.phase = 'ready'
  run.meters = 0
  expect(span(0)).toEqual(open)
  world.dispose()
})

it.each(([1, 2, 7] as const).flatMap(stage =>
  [16 / 9, 390 / 844].map(aspect => ({ stage, aspect })),
))('第 $stage 项横竖屏回放能看到目标，开伞时不遮挡运动员 · $aspect', ({ stage, aspect }) => {
  const world = scene(stage)
  const { camera } = world
  const pilot = world.scene.getObjectByName('athlete')!
  const canopy = world.scene.getObjectByName('canopy')
  const ray = new THREE.Raycaster()
  const target = new THREE.Vector3()
  let outside = 0, blocked = 0
  camera.aspect = aspect
  camera.updateProjectionMatrix()
  const run = new Run(stage)
  run.start()
  for (let i = 0; i < 4000 && run.phase === 'running'; i++) {
    run.step(1 / 60, replays[stage][Math.floor(i / 12)])
    world.update(run, run.seconds, Math.max(0, 1 - run.seconds / .8) ** 2, false, 720)
    world.scene.updateMatrixWorld(true)
    const object = world.scene.getObjectByName('ring-' + run.nextGate) ?? world.scene.getObjectByName('landing')!
    target.copy(object.position).project(camera)
    if (Math.abs(target.x) > 1 || Math.abs(target.y) > 1 || target.z > 1) outside++
    if (canopy?.visible && run.pitch < 1) {
      ray.set(camera.position, target.copy(pilot.position).sub(camera.position).normalize())
      ray.far = pilot.position.distanceTo(camera.position) - .25
      if (ray.intersectObject(canopy).length) blocked++
    }
  }
  expect(run.phase).toBe('won')
  expect(outside).toBe(0)
  expect(blocked).toBe(0)
  world.dispose()
})

it.each(([1, 2, 4, 7] as const).flatMap(stage =>
  [16 / 9, 9 / 21].map(aspect => ({ stage, aspect })),
))('第 $stage 项追踪主环和险线时，横竖屏能看见运动员、环心和落点 · $aspect', ({ stage, aspect }) => {
  const world = scene(stage)
  const { camera } = world
  const pilot = world.scene.getObjectByName('athlete')!
  const ledge = world.scene.getObjectByName('takeoff')
  ledge?.updateMatrixWorld()
  const target = new THREE.Vector3()
  const ray = new THREE.Raycaster()
  const previous = new THREE.Quaternion()
  let edge = 0, turn = 0, blocked = 0
  function check(point: THREE.Vector3) {
    if (ledge && camera.position.y > 76) {
      ray.set(camera.position,ray.ray.direction.subVectors(point,camera.position).normalize())
      ray.far = point.distanceTo(camera.position)-.1
      if (ray.intersectObject(ledge).length) blocked++
    }
    target.copy(point).project(camera)
    edge = Math.max(edge,Math.abs(target.x),Math.abs(target.y),target.z > 1 ? Infinity : 0)
  }
  camera.aspect = aspect
  camera.updateProjectionMatrix()
  for (const reduced of [true,false]) for (const recording of [replays[stage],riskReplays[stage]]) {
    const run = new Run(stage)
    run.start()
    for (let i=0; i<4000 && run.phase==='running'; i++) {
      run.step(1/60,recording[Math.floor(i/12)] ?? new Set())
      world.update(run,run.seconds,reduced ? 0 : Math.max(0,1-run.seconds/.8)**2,reduced,720)
      camera.updateMatrixWorld()
      if (i) turn = Math.max(turn,camera.quaternion.angleTo(previous))
      previous.copy(camera.quaternion)
      check(pilot.position)
      const main = run.chapter.marks[run.nextGate]
      const risk = run.risk
      if (main) check(world.scene.getObjectByName('ring-'+run.nextGate)!.position)
      else if (stage!==4) check(world.scene.getObjectByName('landing')!.position)
      if ((recording===riskReplays[stage] || stage===7) && risk && risk.at < (main?.at ?? Infinity)
          && risk.at-run.meters < Math.max(44,run.speed*3.1)) {
        if (stage===4) check(target.set(risk.x,risk.y,-risk.at))
        else check(target.set(risk.x,run.chapter.length-risk.at,-risk.y))
      }
    }
    expect(run.phase).toBe('won')
  }
  expect(edge).toBeLessThan(.98)
  expect(turn).toBeLessThan(.032)
  expect(blocked).toBe(0)
  world.dispose()
})

it('洞穴和翼装壁面网格共用碰撞轮廓', () => {
  for (const stage of [2, 4] as const) {
    const world = scene(stage)
    const walls = world.scene.children.filter(o => o.name === (stage === 2 ? 'shaft' : 'ridge'))
    expect(walls).toHaveLength(stage === 2 ? 1 : 2)
    let error = 0
    for (const wall of walls) {
      const pos = (wall as THREE.Mesh).geometry.getAttribute('position')
      for (let i = 0; i < pos.count; i += 7) {
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i)
        if (stage === 2) {
          const d = stages[2].length - y
          const dx = x - shaftX(d), dy = -z - shaftY(d)
          error = Math.max(error, Math.abs(Math.hypot(dx, dy) - shaftRadius(d, Math.atan2(dy, dx))))
        } else {
          const h = y - wingFloor(-z)
          if (h < 0 || h > 99) continue
          const side = x - wingCenter(-z)
          error = Math.max(error, Math.abs(Math.abs(side) - wingWall(-z, h, Math.sign(side))))
        }
      }
    }
    expect(error).toBeLessThan(.001)
    world.dispose()
  }
})

it.each([3, 5] as const)('关卡 %i 加速时跳过中间帧不改变同一时刻的取景', stage => {
  const world = scene(stage)
  const projection = (drawStart: boolean) => {
    const run = new Run(stage)
    world.update(run,0,1,false,720)
    run.start()
    if (drawStart) world.update(run,0,0,false,720)
    run.step(1/60,(stage === 3 ? railReplay : spinReplay)[0])
    world.update(run,run.seconds,0,false,720)
    return world.camera.projectionMatrix.clone()
  }
  expect(projection(true)).toEqual(projection(false))
  world.dispose()
})

it.each([3,5] as const)('第 %i 项待机不重复上传空喷溅，发射跨过缓冲区末端后只更新新粒子', stage => {
  const world = scene(stage)
  const spray = world.scene.getObjectByName('edge-spray') as THREE.Points
  const { geometry } = spray
  const position = geometry.getAttribute('position') as THREE.BufferAttribute
  const launch = geometry.getAttribute('launch') as THREE.BufferAttribute
  const run = new Run(stage)
  world.update(run,0,1,false,720)
  const idle = launch.version
  world.update(run,1/30,1,false,720)
  expect(launch.version).toBe(idle)
  expect(spray.visible).toBe(false)
  expect(geometry.drawRange.count).toBe(0)

  run.start()
  let wraps = 0
  for (let i=0;i<150;i++) {
    run.step(1/60,replays[stage][Math.floor(i/12)])
    const time = 1/30+run.seconds
    world.update(run,time,0,false,720)
    const changed: number[] = []
    for (let j=0;j<launch.count;j++) {
      if (launch.getW(j)>time-1/60) changed.push(j)
    }
    if (launch.updateRanges.length===2) wraps++
    for (const attribute of [position,launch]) {
      const slots = attribute.updateRanges.flatMap(({start,count}) =>
        Array.from({length:count/attribute.itemSize},(_,j)=>start/attribute.itemSize+j))
      expect(slots.sort((a,b)=>a-b)).toEqual(changed)
      attribute.clearUpdateRanges()
    }
    expect(spray.visible).toBe(true)
    expect(geometry.drawRange.count).toBeGreaterThan(changed.at(-1)!)
  }
  expect(wraps).toBeGreaterThan(0)
  world.update(new Run(stage),0,1,false,720)
  expect(spray.visible).toBe(false)
  expect(geometry.drawRange.count).toBe(0)
  world.dispose()
})

it.each([3, 5] as const)('第 %i 项压板、转向时脚底固定在板面，重开清空喷溅并恢复首帧', (stage) => {
  const world = scene(stage)
  const run = new Run(stage)
  const deck = world.scene.getObjectByName(stage === 3 ? 'board' : 'skis')!
  const particles = world.scene.getObjectByName('edge-spray') as THREE.Points
  const launch = particles.geometry.getAttribute('launch')
  const feet = ['left-boot', 'right-boot'].map(name => deck.getObjectByName(name)!)
  const firstSpray = () => {
    const attempt = new Run(stage)
    world.update(attempt,0,1,true,720)
    expect(launch.getW(0)).toBeLessThan(0)
    attempt.start()
    attempt.step(1/60,replays[stage][0])
    world.update(attempt,attempt.seconds,0,true,720)
    const active: number[] = []
    for (let i=0;i<launch.count;i++) if (launch.getW(i)>=0) active.push(i)
    return active
  }
  const first = firstSpray()
  expect(first.length).toBeGreaterThan(0)
  world.update(run,0,1,false,720)
  run.start()
  const local = new THREE.Vector3()
  const at = () => feet.map(boot => deck.worldToLocal(boot.getWorldPosition(local)).clone())
  let anchors: THREE.Vector3[] = []
  let separation = 0
  for (let i = 0; i < 180; i++) {
    run.step(1 / 60, replays[stage][Math.floor(i / 12)])
    world.update(run, run.seconds, 0, false, 720)
    if (!i) anchors = at()
    at().forEach((v, j) => { separation = Math.max(separation, v.distanceTo(anchors[j])) })
  }
  expect(separation).toBeLessThan(.0001)
  expect(launch.getW(0)).toBeGreaterThan(0)
  expect(firstSpray()).toEqual(first)
  world.dispose()
})

it('三处裂缝抱板时蒙皮后的手套都贴住右侧雪板，杖柄跟随抓握', () => {
  const world = scene(5)
  const run = new Run(5)
  const deck = world.scene.getObjectByName('skis')!
  const skin = deck.getObjectByName('suit') as THREE.SkinnedMesh
  const pole = deck.getObjectByName('right-pole')!
  const wrist = deck.getObjectByName('wristR')!
  const p = skin.geometry.getAttribute('position')
  const binding = new THREE.Box3(new THREE.Vector3(.121,-.018,-.45),new THREE.Vector3(.231,.0275,-.23))
  const point = new THREE.Vector3()
  const jumps = [78,138,184]
  const sampled = new Set<number>()
  run.start()
  for (let i=0; i<2300; i++) {
    const tick = Math.floor(i/12)
    const keys = new Set(replays[5][tick])
    const gap = jumps.findIndex(t => tick>t && tick<=t+2)
    if (gap>=0) keys.add('ArrowDown')
    run.step(1/60,keys)
    if (gap<0 || run.pitch<.86) continue
    sampled.add(gap)
    world.update(run,run.seconds,0,false,540)
    world.scene.updateMatrixWorld(true)
    let distance = Infinity
    for (let j=0; j<p.count; j++) {
      if (p.getX(j)<.84) continue
      deck.worldToLocal(skin.localToWorld(skin.getVertexPosition(j,point)))
      distance = Math.min(distance,binding.distanceToPoint(point))
    }
    expect(distance).toBeLessThan(.005)
    expect(wrist.localToWorld(point.set(.075,-.043,0)).distanceTo(pole.getWorldPosition(new THREE.Vector3()))).toBeLessThan(.001)
  }
  expect(sampled.size).toBe(3)
  world.dispose()
})

it('跳水起跳前双脚踩实岩台，蹬伸离开时鞋底不穿岩', () => {
  const world = scene(7)
  const skin = world.scene.getObjectByName('suit') as THREE.SkinnedMesh
  const ledge = world.scene.getObjectByName('takeoff')!
  const rest = skin.geometry.getAttribute('position')
  const point = new THREE.Vector3()
  const ray = new THREE.Raycaster()
  ray.ray.direction.set(0,-1,0)
  const run = new Run(7)
  for (let frame=0; frame<6; frame++) {
    world.update(run,run.seconds,0,false,540)
    world.scene.updateMatrixWorld(true)
    const gaps = [Infinity,Infinity]
    for (let i=0;i<rest.count;i++) {
      if (rest.getY(i)>-.947) continue
      skin.getVertexPosition(i,point).applyMatrix4(skin.matrixWorld)
      ray.ray.origin.copy(point).setY(90)
      const hit = ray.intersectObject(ledge)[0]
      const side = Number(rest.getX(i)>0)
      if (hit) gaps[side] = Math.min(gaps[side],point.y-hit.point.y)
    }
    if (!frame) expect(Math.max(...gaps)).toBeLessThan(.001)
    expect(Math.min(...gaps)).toBeGreaterThan(-.0001)
    run.start()
    run.step(1/60,ripReplays[1][frame])
  }
  world.dispose()
})

it.each([
  { aspect:16/9, route:'一周半', keys:ripReplays[1] },
  { aspect:9/21, route:'一周半', keys:ripReplays[1] },
  { aspect:16/9, route:'左转体', keys:twistReplays[0] },
  { aspect:9/21, route:'右转体', keys:twistReplays[1] },
].flatMap(entry=>[false,true].map(low=>({...entry,low}))))('压水花时指尖触及波面，展体和水下转向时四肢不跳变或出画 · $route $aspect 低功耗 $low', ({aspect,keys,low}) => {
  const world = new OutdoorScene(7,low,new StageMaps(undefined,{load:()=>new THREE.Texture()}),model)
  const { camera } = world
  camera.aspect = aspect
  camera.updateProjectionMatrix()
  const skin = world.scene.getObjectByName('suit') as THREE.SkinnedMesh
  const rest = skin.geometry.getAttribute('position')
  const water = world.scene.getObjectByName('basin') as THREE.Mesh
  const crown = world.scene.getObjectByName('entry-crown')!
  const root = world.scene.getObjectByName('athlete')!
  const point = new THREE.Vector3(), last = new THREE.Quaternion()
  const joints = ['elbowR','elbowL','wristR','wristL','ankleL','ankleR','head'].map(name => ({
    bone: skin.skeleton.getBoneByName(name)!, previous: new THREE.Vector3(),
  }))
  let turn = 0, shift = 0, edge = 0, hits = 0
  const run = new Run(7)
  run.start()
  for (let i=0;i<401;i++) {
    const event = run.step(1/60,keys[i] ?? new Set())
    const time = (i+1)/60
    world.update(run,time,0,false,540)
    world.scene.updateMatrixWorld(true)
    camera.updateMatrixWorld()
    if (i) turn = Math.max(turn,last.angleTo(camera.quaternion))
    last.copy(camera.quaternion)
    for (const {bone,previous} of joints) {
      point.setFromMatrixPosition(bone.matrixWorld).project(camera)
      edge = Math.max(edge,Math.abs(point.x),Math.abs(point.y))
      root.worldToLocal(point.setFromMatrixPosition(bone.matrixWorld))
      if (i) shift = Math.max(shift,point.distanceTo(previous))
      previous.copy(point)
    }
    if (event!=='finish') continue
    hits++
    // 独立地把顶点波动应用到水面网格，用射线复核接触点。
    const p = water.geometry.getAttribute('position')
    for (let k=0;k<p.count;k++) p.setY(k,p.getY(k)+swell(p.getX(k),-p.getZ(k),time))
    const ray = new THREE.Raycaster()
    ray.ray.origin.copy(crown.position).setY(2)
    ray.ray.direction.set(0,-1,0)
    expect(ray.intersectObject(water)[0].point.distanceTo(crown.position)).toBeLessThan(.001)
    let gap = Infinity
    for (let k=0;k<rest.count;k++) {
      if (Math.abs(rest.getX(k))<.92) continue
      skin.getVertexPosition(k,point).applyMatrix4(skin.matrixWorld)
      gap = Math.min(gap,point.distanceTo(crown.position))
    }
    expect(gap).toBeLessThan(.001)
  }
  expect(hits).toBe(1)
  expect(edge).toBeLessThan(.9)
  expect(turn).toBeLessThan(.032)
  expect(shift).toBeLessThan(.11)
  expect(camera.position.y).toBeLessThan(-4)
  world.dispose()
})

it('入水只在通关时触发，重试和减少动态效果均隐藏，退出释放粒子', () => {
  const world = scene(7)
  const spray = world.scene.getObjectByName('entry-splash') as THREE.Points
  const dispose = vi.spyOn(spray.geometry, 'dispose')
  const run = new Run(7)
  run.start()
  world.update(run, 0, 0, false, 720)
  expect(spray.visible).toBe(false)
  for (const keys of replays[7]) for (let n=0; n<12; n++) run.step(1 / 60, keys)
  expect(run.phase).toBe('won')
  world.update(run, 5, 0, false, 720)
  expect(spray.visible).toBe(true)
  const bubbles = world.scene.getObjectByName('entry-bubbles') as THREE.Points
  const floor = world.scene.getObjectByName('basin-floor') as THREE.Mesh
  const material = (world.scene.getObjectByName('basin') as THREE.Mesh<THREE.BufferGeometry,THREE.ShaderMaterial>).material
  const disposeFloor = vi.spyOn(floor.geometry,'dispose')
  const disposeBubbles = vi.spyOn(bubbles.geometry, 'dispose')
  world.update(run, 5.15, 0, false, 720)
  expect(material.uniforms.uSurfaceDistance.value).toBeGreaterThan(0)
  expect(floor.visible && floor.layers.test(world.camera.layers)).toBe(true)
  expect(bubbles.visible && bubbles.layers.test(world.camera.layers)).toBe(true)
  expect(spray.layers.test(world.camera.layers)).toBe(true)
  world.update(run, 6.4, 0, false, 720)
  expect(world.camera.position.y).toBeLessThan(0)
  expect(material.uniforms.uSurfaceDistance.value).toBeLessThan(0)
  expect(floor.layers.test(world.camera.layers)).toBe(true)
  expect(bubbles.visible && bubbles.layers.test(world.camera.layers)).toBe(true)
  expect(spray.layers.test(world.camera.layers)).toBe(false)
  world.update(run, 6.5, 0, true, 720)
  expect(bubbles.visible).toBe(false)
  expect(floor.visible).toBe(false)
  expect(spray.layers.test(world.camera.layers)).toBe(true)
  expect(spray.visible).toBe(false)
  world.update(new Run(7), 0, 1, false, 720)
  expect(spray.visible).toBe(false)
  world.dispose()
  expect(dispose).toHaveBeenCalledOnce()
  expect(disposeBubbles).toHaveBeenCalledOnce()
  expect(disposeFloor).toHaveBeenCalledOnce()
})

it('攀岩普通线和险线的手掌锁在所选岩台，横竖屏抬升时没有机位跳变', () => {
  const world = scene(6)
  const { camera } = world
  const guide = world.scene.getObjectByName('next-hold')!
  const point = new THREE.Vector3()
  const last = new THREE.Vector3()
  const hands = ['left','right'].map(side => world.scene.getObjectByName(side+'-glove')!)
  for (const aspect of [16/9,390/844]) {
    camera.aspect = aspect
    camera.updateProjectionMatrix()
    for (const recording of [replays[6],riskReplays[6],dynoReplay]) {
      const run = new Run(6)
      run.start()
      let shift = 0, drift = 0, edge = 0
      for (let i=0; i<3000 && run.phase==='running'; i++) {
        run.step(1/60,recording[Math.floor(i/12)] ?? new Set())
        world.update(run,run.seconds,0,false,540)
        camera.updateMatrixWorld()
        if (i) shift = Math.max(shift,last.distanceTo(camera.position))
        last.copy(camera.position)
        if (guide.visible) {
          point.copy(guide.position).project(camera)
          edge = Math.max(edge,Math.abs(point.x),Math.abs(point.y))
        }
        if (!run.jumping && run.cooldown<.32) {
          drift = Math.max(drift,Math.abs(hands[run.passed%2].position.x-gripX(run.anchor)))
        }
      }
      expect(run.phase).toBe('won')
      expect(drift).toBeLessThan(.001)
      expect(shift).toBeLessThan(.05)
      expect(edge).toBeLessThan(.9)
    }
  }
  world.dispose()
})

it('攀岩交叉换手、飞抓、锁臂和翻上崖沿时腕肘连续，两侧袖管留出间距', () => {
  const world = scene(6)
  // 按指节、掌根、腕封和袖管截面布置球体，检查整条手臂，避免只验两个腕点。
  const radius = [.042,.056,.045,.049,.052,.065,.07,.073,.077,.079,.08,.08,
    .076,.083,.09,.093,.094,.095,.095,.095,.09]
  const arms = ['left','right'].map(side => {
    const palm = world.scene.getObjectByName(side+'-glove')!
    const sleeve = world.scene.getObjectByName(side+'-forearm') as THREE.SkinnedMesh
    const [wrist,elbow,upper] = sleeve.skeleton.bones
    return {palm,wrist,elbow,upper,points:radius.map(()=>new THREE.Vector3()),last:new THREE.Quaternion()}
  })
  const palmAxis = new THREE.Vector3(), forearm = new THREE.Vector3()
  let gap = Infinity, turn = 0, stretch = 0, extension = 0
  for (const keys of [replays[6],riskReplays[6],dynoReplay,lockReplay]) {
    const run = new Run(6)
    run.start()
    let top = 0
    for (let frame=0; frame<3000; frame++) {
      if (run.phase==='running') run.step(1/60,keys[Math.floor(frame/12)] ?? new Set())
      else if (run.phase!=='won' || ++top>60*mantleTime) break
      world.update(run,run.seconds+top/60,0,false,540)
      for (const {palm,wrist,elbow,upper,points,last} of arms) {
        palmAxis.set(0,-1,0).applyQuaternion(palm.quaternion)
        forearm.subVectors(elbow.position,wrist.position)
        extension = Math.max(extension,palmAxis.angleTo(forearm))
        points[0].set(0,.069,-.003).applyQuaternion(palm.quaternion).add(palm.position)
        points[1].copy(palm.position)
        for (let i=2;i<12;i++) points[i].lerpVectors(wrist.position,elbow.position,(i-2)/9)
        for (let i=12;i<points.length;i++) {
          points[i].set((i-11)*.038,0,0).applyQuaternion(upper.quaternion).add(elbow.position)
        }
        stretch = Math.max(stretch,Math.abs(wrist.position.distanceTo(elbow.position)-.301))
        if (frame) turn = Math.max(turn,last.angleTo(upper.quaternion))
        last.copy(upper.quaternion)
      }
      for (let i=0;i<radius.length;i++) for (let j=0;j<radius.length;j++) {
        gap = Math.min(gap,arms[0].points[i].distanceTo(arms[1].points[j])-radius[i]-radius[j])
      }
    }
    expect(run.phase).toBe('won')
  }
  expect(stretch).toBeLessThan(1e-6)
  expect(THREE.MathUtils.radToDeg(extension)).toBeLessThan(68)
  expect(turn).toBeLessThan(.4)
  expect(gap).toBeGreaterThan(0)
  world.dispose()
})

it('飞抓时镁粉在扣紧后扬起，翻过崖沿时双手撑住岩面，手肘不翻转', () => {
  const world = scene(6)
  const dust = world.scene.getObjectByName('chalk')!
  const hands = ['left','right'].map(side => {
    const palm = world.scene.getObjectByName(side+'-glove') as THREE.Mesh
    const fingers = world.scene.getObjectByName(side+'-fingers') as THREE.Mesh
    const arm = world.scene.getObjectByName(side+'-forearm') as THREE.Mesh
    const elbow = world.scene.getObjectByName(side+'-upper-arm')!
    return { palm, fingers, arm, elbow, previous:new THREE.Vector3() }
  })
  const run = new Run(6)
  run.start()
  let shift=0, bursts=0
  for (const keys of dynoReplay) for (let i=0;i<12 && run.phase==='running';i++) {
    run.step(1/60,keys)
    world.update(run,run.seconds,0,false,540)
    if (dust.visible) {
      bursts++
      expect(dust.position.x).toBeCloseTo(gripX(run.anchor))
      expect(run.jumping).toBe(false)
      world.update(run,run.seconds,0,true,540)
      expect(dust.visible).toBe(false)
    }
    for (const {elbow,previous} of hands) {
      if (run.seconds>.02) shift=Math.max(shift,elbow.position.distanceTo(previous))
      previous.copy(elbow.position)
    }
  }
  expect(run.phase).toBe('won')
  expect(bursts).toBeGreaterThan(24)
  expect(shift).toBeLessThan(.13)
  const point = new THREE.Vector3()
  world.update(run,run.seconds+1,0,false,540)
  world.scene.updateMatrixWorld()
  for (const {palm,fingers,arm} of hands) for (const part of [palm,fingers,arm]) {
    let gap = Infinity
    for (let i=0;i<part.geometry.attributes.position.count;i++) {
      part.getVertexPosition(i,point).applyMatrix4(part.matrixWorld)
      gap=Math.min(gap,Math.max(point.y-rim,point.z-rimDepth(point.x)))
    }
    expect(gap).toBeGreaterThanOrEqual(0)
    if (part!==arm) expect(gap).toBeLessThan(.001)
  }
  world.update(run,run.seconds+2.1,0,false,540)
  expect(world.camera.position.y).toBeGreaterThan(rim+1)
  expect(world.camera.position.z).toBeLessThan(0)
  world.dispose()
})

it.each([1,2] as const)('第 %i 项转向和拉平时操纵绳落在掌心，后缘随左右手下拉', stage => {
  const world = scene(stage)
  const pilot = world.scene.getObjectByName('athlete')!
  const sail = pilot.getObjectByName('ram-air') as THREE.Mesh
  const lines = pilot.getObjectByName('suspension') as THREE.Mesh
  const p = lines.geometry.getAttribute('position')
  const run = new Run(stage)
  run.start()
  const grip = new THREE.Vector3(), q = new THREE.Vector3(), point = new THREE.Vector3()
  let error = 0, pulls = 0, flared = 0
  for (let i=0; i<4000 && run.phase==='running'; i++) {
    const keys = new Set(riskReplays[stage][Math.floor(i/12)])
    if (run.remaining < 12) keys.delete('Space')
    if (run.remaining < 4) keys.add('Space')
    run.step(1/60,keys)
    if (run.pitch<1) continue
    world.update(run,run.seconds,0,false,540)
    world.scene.updateMatrixWorld()
    for (const side of [-1,1]) {
      const wrist = pilot.getObjectByName(side===1 ? 'wristR' : 'wristL')!
      const index = side===1 ? 54 : 6
      grip.fromBufferAttribute(p,index).lerp(q.fromBufferAttribute(p,index+1),.5)
      lines.localToWorld(grip)
      wrist.localToWorld(point.set(side*.073,-.043,0))
      error = Math.max(error,point.distanceTo(grip))
    }
    const [left,right] = sail.morphTargetInfluences!
    if (Math.abs(run.lean)>.12 && !run.flare) {
      expect(Math.sign(right-left)).toBe(Math.sign(run.lean))
      pulls++
    }
    if (run.flare===1) {
      expect([left,right]).toEqual([1,1])
      flared++
    }
  }
  expect(error).toBeLessThan(.001)
  expect(pulls).toBeGreaterThan(0)
  expect(flared).toBeGreaterThan(0)
  expect(run.phase).toBe('won')
  world.dispose()
})

it.each([1,2] as const)('跳伞 %i 触地后鞋底不滑移，冲击越大屈膝越深，伞翼落在身前', stage => {
  const world = scene(stage)
  const pilot = world.scene.getObjectByName('athlete')!
  const skin = pilot.getObjectByName('suit') as THREE.SkinnedMesh
  const p = skin.geometry.getAttribute('position')
  const sail = pilot.getObjectByName('ram-air') as THREE.Mesh
  const v = new THREE.Vector3()
  function touchdown(keys: typeof replays[number]) {
    const run = new Run(stage)
    world.update(run,0,1,false,540)
    expect(sail.parent!.visible).toBe(false)
    run.start()
    for (const input of keys) for (let i=0;i<12;i++) run.step(1/60,input)
    expect(run.phase).toBe('won')
    const ankles = ['ankleL','ankleR'].map(name=>pilot.getObjectByName(name)!)
    const initial = ankles.map(()=>new THREE.Vector3())
    let height = Infinity, ground = 0, slide = 0, canopy = Infinity
    for (let i=0;i<=50;i++) {
      world.update(run,run.seconds+i/30,0,false,540)
      world.scene.updateMatrixWorld()
      height = Math.min(height,pilot.position.y)
      const sole = [Infinity,Infinity]
      for (let j=0;j<p.count;j++) if (p.getY(j)<-.78) {
        const foot = Number(p.getX(j)>0)
        skin.getVertexPosition(j,v).applyMatrix4(skin.matrixWorld)
        sole[foot] = Math.min(sole[foot],v.y)
      }
      ground = Math.max(ground,Math.abs(sole[0]),Math.abs(sole[1]))
      ankles.forEach((a,k)=>{
        a.getWorldPosition(v)
        if (!i) initial[k].copy(v)
        slide = Math.max(slide,v.distanceTo(initial[k]))
      })
      for (let j=0;j<sail.geometry.getAttribute('position').count;j+=3) {
        sail.getVertexPosition(j,v).applyMatrix4(sail.matrixWorld)
        canopy = Math.min(canopy,v.y)
        if (i===50 && (v.y>.45 || v.z>pilot.position.z-1.5)) throw new Error('伞翼没有在身前卸载')
      }
    }
    expect(ground).toBeLessThan(.001)
    expect(slide).toBeLessThan(.001)
    expect(canopy).toBeGreaterThan(0)
    return height
  }
  expect(touchdown(riskReplays[stage])).toBeLessThan(touchdown(approachReplays[stage])-.1)
  world.dispose()
})

it('雪板按两刃负重压出轨迹，离地不留痕，重开和退出清理纹理', () => {
  const world = scene(5)
  const field = world.scene.getObjectByName('snowfield') as THREE.Mesh<THREE.BufferGeometry,THREE.ShaderMaterial>
  const {uTracks,uTrailHead} = field.material.uniforms
  const texture = uTracks.value as THREE.DataTexture
  const dispose = vi.spyOn(texture,'dispose')
  const data = texture.image.data as unknown as Float32Array
  const run = new Run(5)
  run.start()
  let marked = 0, air = 0
  for (let i=0;i<1150;i++) {
    run.step(1/60,replays[5][Math.floor(i/12)])
    world.update(run,run.seconds,0,false,540)
    const slot = Math.floor(uTrailHead.value)%texture.image.width*4
    const left = data[slot+2], right = data[slot+3]
    if (run.meters>355 && run.meters<362) {
      expect(left+right).toBe(0)
      air++
    } else if (run.lean>.7 && left>0) {
      expect(left).toBeGreaterThan(right)
      expect(data[slot]).toBeLessThan(data[slot+1])
      marked++
    }
  }
  expect(air).toBeGreaterThan(0)
  expect(marked).toBeGreaterThan(0)
  world.update(new Run(5),0,1,false,540)
  expect(data.every(x => x===0)).toBe(true)
  world.dispose()
  expect(dispose).toHaveBeenCalledOnce()
})

it.each([false,true])('冲浪板前后脚掌踩实防滑垫，三片尾鳍都从板底伸出 · 低功耗 %s', lowPower => {
  const world = new OutdoorScene(3,lowPower,new StageMaps(undefined,{load:()=>new THREE.Texture()}),model)
  const board = world.scene.getObjectByName('board') as THREE.Mesh
  const surface = new THREE.Mesh(board.geometry,board.material)
  const skin = board.getObjectByName('suit') as THREE.SkinnedMesh
  const sole = skin.geometry.getAttribute('position')
  const points = board.geometry.getAttribute('position')
  const part = board.geometry.getAttribute('region')
  const ray = new THREE.Raycaster()
  ray.ray.direction.set(0,-1,0)
  const run = new Run(3)
  run.start()
  world.update(run,0,0,false,720)
  board.updateMatrixWorld(true)
  const local = new THREE.Matrix4().copy(board.matrixWorld).invert().multiply(skin.matrixWorld)
  const p = new THREE.Vector3()
  const contact = [0,0]
  for (let i=0;i<sole.count;i++) {
    if (sole.getY(i)>-.949) continue
    skin.getVertexPosition(i,p).applyMatrix4(local)
    ray.ray.origin.copy(p).setY(1)
    const hit = ray.intersectObject(surface,false)[0]
    expect(part.getX(hit.face!.a)).toBe(1)
    const gap = p.y-hit.point.y
    expect(gap).toBeGreaterThanOrEqual(0)
    if (gap<.001) contact[Number(p.z>0)]++
  }
  expect(Math.min(...contact)).toBeGreaterThan(14)
  const tips = new Set<number>()
  for (let i=0;i<points.count;i++) {
    if (part.getX(i)===2 && points.getY(i)<-.14) tips.add(Math.round(points.getX(i)*6))
  }
  expect(tips).toEqual(new Set([-1,0,1]))
  world.dispose()
})

it('四处浪筒的白沫集中在浪唇触水线，悬空段下方和水帘中部保留清水', () => {
  const world = scene(3)
  const { geometry } = world.scene.getObjectByName('barrel') as THREE.Mesh
  const { position, flow, foam } = geometry.attributes
  let peak = 0, curtain = 0, open = 0
  const checked = new Set<number>()
  for (let i=0; i<position.count; i++) {
    const lip = flow.getY(i), cover = flow.getZ(i)
    if (lip === 0 && flow.getX(i) < 0) {
      if (cover === 0) open = Math.max(open,foam.getX(i))
      if (foam.getX(i) > foam.getX(peak)) peak = i
    }
    if (lip > .5 && lip < .85) curtain = Math.max(curtain,foam.getX(i))
    if (lip !== 1) continue
    const d = -position.getZ(i)
    const tube = tubes.find(t => Math.abs(t.center-d) < .21)
    if (tube) {
      // 用网格末段与浪底的交点核对拍水位置。
      const t = (position.getY(peak)-position.getY(i))/(position.getY(i-1)-position.getY(i))
      const impact = THREE.MathUtils.lerp(position.getX(i),position.getX(i-1),t)
      expect(foam.getX(peak)).toBeGreaterThan(.85)
      expect(Math.abs(impact-position.getX(peak))).toBeLessThan(.65)
      checked.add(tube.center)
    }
    peak = i+1
  }
  expect(checked.size).toBe(4)
  expect(curtain).toBeLessThan(.32)
  expect(open).toBeLessThan(.32)
  world.dispose()
})

it('穿筒下蹲时手指贴住板沿，浪壁不挡镜头，远近网格连续', () => {
  const world = scene(3)
  const deck = world.scene.getObjectByName('board') as THREE.Mesh
  const skin = deck.getObjectByName('suit') as THREE.SkinnedMesh
  const head = skin.skeleton.getBoneByName('head')!
  const barrel = world.scene.getObjectByName('barrel') as THREE.Mesh
  const far = world.scene.getObjectByName('barrel-far') as THREE.Mesh
  const positions = skin.geometry.getAttribute('position')
  const fingers = Array.from({ length:positions.count },(_,i)=>i).filter(i=>positions.getX(i)<-.82)
  const ray = new THREE.Raycaster()
  const local = new THREE.Matrix4()
  const point = new THREE.Vector3()
  const run = new Run(3)
  const grabs = new Set<number>()
  const rail = new THREE.Mesh(deck.geometry,deck.material)
  let tightest = Infinity, widest = 0
  const nearRange = barrel.geometry.drawRange, farRange = far.geometry.drawRange
  expect(far.geometry.getAttribute('position')).toBe(barrel.geometry.getAttribute('position'))
  run.start()
  for (let i=0; run.phase==='running' && i<tubeReplay.length*12; i++) {
    run.step(1/60,tubeReplay[Math.floor(i/12)])
    if (i%6) continue
    world.update(run,run.seconds,0,false,540)
    expect(nearRange.start+nearRange.count).toBe(farRange.start*4)
    expect((nearRange.count+farRange.count)/3).toBeLessThan(39000)
    if (run.tuck < .94) continue
    const tube = tubes.findIndex(t=>run.meters>=t.start && run.meters<=t.end)
    if (tube<0) continue
    deck.updateMatrixWorld(true)
    const eye = world.camera.position
    head.getWorldPosition(point)
    ray.far = point.distanceTo(eye)
    ray.set(eye,point.sub(eye).normalize())
    expect(ray.intersectObject(barrel)).toHaveLength(0)
    if (grabs.has(tube)) continue
    grabs.add(tube)
    // 在板的局部空间，从板外侧向每个指尖发射水平射线。
    local.copy(deck.matrixWorld).invert().multiply(skin.matrixWorld)
    let gap = Infinity
    ray.far = .85
    ray.ray.direction.set(1,0,0)
    for (const index of fingers) {
      skin.getVertexPosition(index,point).applyMatrix4(local)
      ray.ray.origin.set(-1,point.y,point.z)
      const hit = ray.intersectObject(rail,false)[0]
      if (hit) gap = Math.min(gap,hit.point.x-point.x)
    }
    tightest = Math.min(tightest,gap)
    widest = Math.max(widest,gap)
  }
  expect(grabs.size).toBe(4)
  expect(tightest).toBeGreaterThanOrEqual(0)
  expect(widest).toBeLessThan(.006)
  world.dispose()
})

it('普通浮标与险线贴着浪面避让板头，重开不残留偏移', () => {
  const world = scene(3)
  const run = new Run(3)
  const board = world.scene.getObjectByName('board')!
  const groups = ['port-buoys','starboard-buoys','risk-line'].map(name=>world.scene.getObjectByName(name) as THREE.InstancedMesh)
  const barrel = world.scene.getObjectByName('barrel') as THREE.Mesh<THREE.BufferGeometry,THREE.ShaderMaterial>
  const rings = barrel.material.uniforms.uBuoys.value as THREE.Vector4[]
  const matrix = new THREE.Matrix4(), p = new THREE.Vector3(), center = new THREE.Vector3()
  const marks = [...stages[3].marks,...riskLines[3]]
  const seen = new Set<number>()
  const displaced = new Set<string>()
  let error = 0, clearance = Infinity
  world.update(run,0,1,false,640)
  const initial = groups.map(o=>o.instanceMatrix.array.slice())
  run.start()
  for (let i=0;i<railReplay.length*12 && run.phase==='running';i++) {
    run.step(1/60,railReplay[Math.floor(i/12)])
    const time = run.seconds+.4
    world.update(run,time,0,false,640)
    const mark = marks.find(m=>Math.abs(m.at-run.meters)<1.7)
    if (!mark) continue
    seen.add(mark.at)
    const gold = riskLines[3].indexOf(mark)
    board.updateMatrix()
    for (const j of [0,1]) {
      if (gold>=0) groups[2].getMatrixAt(2*gold+j,matrix)
      else groups[j].getMatrixAt(stages[3].marks.indexOf(mark),matrix)
      center.setFromMatrixPosition(matrix)
      error = Math.max(error,Math.abs(center.y-.075-surface(center.x,mark.at,time)),
        Math.abs(rings[j].x-center.x),Math.abs(rings[j].y-center.z))
      if (rings[j].z>.05) displaced.add(gold>=0 ? '险线' : '普通')
      for (let k=-11;k<=10;k++) {
        p.set(0,0,k*.1).applyMatrix4(board.matrix)
        clearance = Math.min(clearance,Math.hypot(p.x-center.x,p.z-center.z)-.332-.292)
      }
    }
  }
  expect(seen.size).toBe(marks.length)
  expect(displaced).toEqual(new Set(['普通','险线']))
  expect(error).toBeLessThan(.00001)
  expect(clearance).toBeGreaterThan(0)
  world.update(new Run(3),0,1,false,640)
  groups.forEach((o,i)=>expect(o.instanceMatrix.array).toEqual(initial[i]))
  world.dispose()
})

it.each([['腾空',airReplay],['抓板',railReplay]] as const)('%s甩尾时脚不离板，手腕不翻折，落板后尾流恢复', (_,recording) => {
  const world = scene(3)
  const run = new Run(3)
  const deck = world.scene.getObjectByName('board')!
  const spray = world.scene.getObjectByName('edge-spray') as THREE.Points
  const launch = spray.geometry.getAttribute('launch')
  const trail = world.scene.getObjectByName('barrel') as THREE.Mesh<THREE.BufferGeometry,THREE.ShaderMaterial>
  const history = trail.material.uniforms.uTracks.value.image.data as Float32Array
  const ankle = deck.getObjectByName('ankleL')!
  const wrist = deck.getObjectByName('wristL')!
  const p = new THREE.Vector3(), last = new THREE.Vector3()
  const stance = new THREE.Vector3(0,.166,.32)
  const direction = new THREE.Vector3(), grip = new THREE.Vector3(-.332,.142,-.046)
  let ticks = 0, slip = 0, jump = 0, resumed = 0, bend = 0, grabs = 0, faded = 0
  run.start()
  for (let i=0; i<recording.length*12 && run.phase==='running'; i++) {
    run.step(1/60,recording[Math.floor(i/12)])
    world.update(run,run.seconds,0,false,540)
    deck.updateMatrixWorld(true)
    slip = Math.max(slip,deck.worldToLocal(ankle.getWorldPosition(p)).distanceTo(stance))
    deck.worldToLocal(wrist.getWorldPosition(p))
    if (i) jump = Math.max(jump,last.distanceTo(p))
    last.copy(p)
    if (run.jumping && run.crouch===1) {
      expect(p.distanceTo(grip)).toBeLessThan(.001)
      grabs++
    }
    direction.copy(wrist.position).applyQuaternion(wrist.quaternion)
    bend = Math.max(bend,direction.angleTo(wrist.position))
    const strength = history[(Math.floor(run.meters*8)%128)*4+2]
    if (run.y>.35) {
      ticks++
      expect(strength).toBe(0)
      let latest = -Infinity
      for (let j=0;j<launch.count;j++) {
        latest = Math.max(latest,launch.getW(j))
      }
      expect(latest).toBeLessThanOrEqual(run.seconds-1/60)
      if (!spray.visible) {
        expect(latest).toBeLessThanOrEqual(run.seconds-.7)
        faded++
      }
    }
    if (run.landingTime>=0 && run.seconds-run.landingTime<.15 && strength>0) {
      expect(spray.visible).toBe(true)
      resumed++
    }
  }
  expect(ticks).toBeGreaterThan(200)
  expect(faded).toBeGreaterThan(0)
  expect(resumed).toBeGreaterThan(30)
  expect(slip).toBeLessThan(.001)
  expect(jump).toBeLessThan(.11)
  expect(bend).toBeLessThan(THREE.MathUtils.degToRad(70))
  if (recording===railReplay) expect(grabs).toBeGreaterThan(20)
  world.dispose()
})

it('冲浪水滴从当时的浪面离水，转向尾流沿板迹弯曲，重开清零', () => {
  const world = scene(3)
  const barrel = world.scene.getObjectByName('barrel') as THREE.Mesh<THREE.BufferGeometry,THREE.ShaderMaterial>
  const tracks = barrel.material.uniforms.uTracks.value.image.data as Float32Array
  const spray = world.scene.getObjectByName('edge-spray') as THREE.Points
  const { position,launch } = spray.geometry.attributes
  const run = new Run(3)
  run.start()
  let worst = 0, samples = 0, sections = 0
  for (let i=0; i<420; i++) {
    const before = run.x
    run.step(1/60,tubeReplay[Math.floor(i/12)])
    world.update(run,run.seconds,0,false,540)
    for (let j=0; j<launch.count; j++) {
      const time = launch.getW(j)
      if (time <= run.seconds-1/60) continue
      const height = surface(position.getX(j),-position.getZ(j),time)
      worst = Math.max(worst,Math.abs(position.getY(j)-height))
      samples++
    }
    const id = (Math.floor(run.meters*8)%128)*4
    if (i>2 && tracks[id+2]) {
      expect(tracks[id]).toBeGreaterThanOrEqual(Math.min(before,run.x)-.0001)
      expect(tracks[id]).toBeLessThanOrEqual(Math.max(before,run.x)+.0001)
      sections++
    }
  }
  expect(samples).toBeGreaterThan(2500)
  expect(worst).toBeLessThan(.0001)
  expect(sections).toBeGreaterThan(400)
  world.update(new Run(3),0,1,false,540)
  expect(tracks.every(x=>x===0)).toBe(true)
  world.dispose()
})

it.each([false,true])('翼装收翼穿过两处岩窗，翼膜随手脚缝合，镜头位于岩层内侧 · 低功耗 %s', lowPower => {
  const world = new OutdoorScene(4,lowPower,new StageMaps(undefined,{load:()=>new THREE.Texture()}),model)
  const pilot = world.scene.getObjectByName('athlete')!
  const fabric = pilot.getObjectByName('wingsuit') as THREE.Mesh
  const positions = fabric.geometry.getAttribute('position')
  const cols = lowPower ? 24 : 36
  const count = positions.count/3
  const p = new THREE.Vector3(), last = new THREE.Vector3()
  const probe = new THREE.Vector3(), origin = new THREE.Vector3()
  const local = new THREE.Matrix4()
  const run = new Run(4)
  const camera = world.camera
  camera.aspect = lowPower ? 9/21 : 16/9
  camera.updateProjectionMatrix()
  run.start()
  const windows = new Set<number>()
  const box = new THREE.Box3()
  let jump = 0, error = 0, edge = 0, span = 0, smallest = Infinity, blocked = 0
  const points = ['wristL','wristR','ankleL','ankleR','head'].map(name=>pilot.getObjectByName(name)!)
  for (let i=0;i<archReplay.length*12 && run.phase==='running';i++) {
    run.step(1/60,archReplay[Math.floor(i/12)])
    const mark = arches.find(m=>Math.abs(run.meters-m.at)<25)
    if (!mark) continue
    world.update(run,run.seconds,0,false,720)
    world.scene.updateMatrixWorld(true)
    local.copy(pilot.matrixWorld).invert()
    box.makeEmpty()
    for (let j=0;j<points.length;j++) {
      points[j].getWorldPosition(p)
      for (let k=0;k<=10;k++) {
        probe.lerpVectors(p,camera.position,k/10)
        if (hitsArch(mark,probe.x,probe.y,-probe.z,.05)) blocked++
      }
      box.expandByPoint(probe.copy(p).project(camera))
      edge = Math.max(edge,Math.abs(probe.x),Math.abs(probe.y))
      if (j===4) continue
      p.applyMatrix4(local)
      const index = (j%2)*count + (j<2 ? cols : count-1)
      error = Math.max(error,p.distanceTo(probe.fromBufferAttribute(positions,index)))
      if (j===0) {
        if (Math.abs(mark.at-run.meters)<24) jump = Math.max(jump,p.distanceTo(last))
        last.copy(p)
        origin.copy(p)
      }
      if (j===1 && run.tuck===1) {
        windows.add(mark.at)
        span = Math.max(span,p.distanceTo(origin))
      }
    }
    const size = box.getSize(p)
    smallest = Math.min(smallest,.5*Math.hypot(size.x*camera.aspect,size.y))
  }
  expect(windows.size).toBe(2)
  expect(span).toBeLessThan(.97)
  expect(jump).toBeLessThan(.05)
  expect(error).toBeLessThan(.0001)
  expect(edge).toBeLessThan(.96)
  expect(smallest).toBeGreaterThan(lowPower ? .06 : .15)
  expect(blocked).toBe(0)
  world.dispose()
})

it.each([false,true])('翼装溪流两岸与谷底网格接合，掠溪判定使用相同的宽度与高度 · 低功耗 %s', lowPower => {
  const world = new OutdoorScene(4,lowPower,new StageMaps(undefined,{load:()=>new THREE.Texture()}),model)
  const water = (world.scene.getObjectByName('glacial-stream') as THREE.Mesh).geometry.getAttribute('position')
  const banks = (world.scene.getObjectByName('valley') as THREE.Mesh).geometry.getAttribute('position')
  const p = new THREE.Vector3(), q = new THREE.Vector3()
  let error = 0
  for (let i=0; i<water.count; i+=11) {
    for (const side of [-1,1]) {
      p.fromBufferAttribute(water,i+(side===1 ? 10 : 0))
      q.fromBufferAttribute(banks,(i/11)*47+23+side*3)
      const d = -p.z
      error = Math.max(error,p.distanceTo(q),Math.abs(p.x-streamX(d)-side*streamWidth(d)),Math.abs(p.y-streamLevel(d)))
    }
  }
  expect(error).toBeLessThan(.0002)
  const run = new Run(4)
  for (const d of [0,129,650,1500,0]) {
    run.meters = d
    world.update(run,0,0,false,540)
    for (const suffix of ['', '-far']) {
      const a = (world.scene.getObjectByName('valley'+suffix) as THREE.Mesh).geometry.drawRange
      const b = (world.scene.getObjectByName('glacial-stream'+suffix) as THREE.Mesh).geometry.drawRange
      expect([a.start/46,a.count/46]).toEqual([b.start/10,b.count/10])
    }
  }
  world.dispose()
})

it.each([false,true])('主旗和险线受力后回弹，插值帧中杖托和板刃不穿杆，重开清零 · 低功耗 %s', lowPower => {
  const world = new OutdoorScene(5,lowPower,new StageMaps(undefined,{load:()=>new THREE.Texture()}),model)
  const flags = world.scene.getObjectByName('ski-gates') as THREE.InstancedMesh
  const deck = world.scene.getObjectByName('skis')!
  const boards = ['left-ski','right-ski'].map(name=>deck.getObjectByName(name) as THREE.Mesh)
  const poles = ['left-pole','right-pole'].map(name=>deck.getObjectByName(name)!)
  const marks = [...stages[5].marks,...riskLines[5]]
  const motion = new BoatMotion()
  const matrix = new THREE.Matrix4(), local = matrix.clone()
  const p = new THREE.Vector3()
  const bent = new Set<number>()
  world.update(new Run(5),0,1,lowPower,540)
  const start = flags.instanceMatrix.array.slice(0,flags.count*16)
  const colors = flags.instanceColor!.array.slice(0,flags.count*3)
  let gap = Infinity, samples = 0
  const dispose = vi.spyOn(flags,'dispose')
  for (const route of [spinReplay,carveReplay]) {
    const run = new Run(5)
    run.start()
    for (let i=0;i<route.length*12 && run.phase==='running';i++) {
      motion.capture(run)
      run.step(1/60,route[Math.floor(i/12)])
      const index = marks.findIndex(m=>Math.abs(m.at-run.meters)<3)
      if (index<0) continue
      const mark = marks[index]
      for (let k=0;k<8;k++) {
        const pose = motion.sample(run,k/8)
        world.update(pose,pose.seconds,0,lowPower,540)
        deck.updateMatrixWorld()
        let id = 0
        while (id<flags.count && flags.instanceMatrix.array[id*16+14]!==-mark.at) id+=2
        if (id>=flags.count) throw new Error('近处的旗门被裁剪')
        id += Number(pose.x>mark.x)
        flags.getMatrixAt(id,matrix)
        if (matrix.elements[5]<.98) bent.add(mark.at)
        if (Math.abs(matrix.elements[12]-pose.x)>1.5) continue
        samples++
        matrix.invert()
        for (const pole of poles) {
          local.multiplyMatrices(matrix,pole.matrixWorld)
          p.set(0,-1.1,0).applyMatrix4(local)
          gap = Math.min(gap,Math.hypot(p.x,p.z)-.056-.061)
        }
        for (const board of boards) {
          local.multiplyMatrices(matrix,board.matrixWorld)
          const pos = board.geometry.getAttribute('position')
          for (let j=0;j<pos.count;j++) {
            p.fromBufferAttribute(pos,j).applyMatrix4(local)
            gap = Math.min(gap,Math.hypot(p.x,p.z)-.061)
          }
        }
      }
    }
    expect(run.phase).toBe('won')
    world.update(new Run(5),0,1,lowPower,540)
    expect(flags.count*16).toBe(start.length)
    expect(flags.instanceMatrix.array.slice(0,flags.count*16)).toEqual(start)
    expect(flags.instanceColor!.array.slice(0,flags.count*3)).toEqual(colors)
  }
  for (const at of [107,458,495,585]) expect(bent.has(at)).toBe(true)
  expect(samples).toBeGreaterThan(120)
  expect(gap).toBeGreaterThan(.003)
  world.dispose()
  expect(dispose).toHaveBeenCalledOnce()
})

it('正撞、斜切和落在岩顶时只扣一次防护，插值帧的雪板与雪杖不穿岩', () => {
  const world = scene(5)
  const stones = world.scene.getObjectByName('ski-rocks') as THREE.InstancedMesh
  const stone = new THREE.Mesh(stones.geometry,stones.material)
  const gear = world.scene.getObjectByName('skis')!
  const parts = ['left-ski','right-ski','left-pole','right-pole'].map(name=>gear.getObjectByName(name) as THREE.Mesh)
  const motion = new BoatMotion()
  const probe = new THREE.Raycaster()
  probe.ray.direction.set(0,-1,0)
  const p = new THREE.Vector3()
  const sphere = new THREE.Sphere()
  stone.geometry.computeBoundingSphere()
  let gap = Infinity, lateral = 0
  for (const [at,offset,turn,lead] of [[898,0,0,6],[107,-1.5,1,6],[192,1.5,-1,6],[546,0,0,16],[625,0,-1,13]]) {
    const index = skiRocks.findIndex(rock=>rock.at===at)
    const rock = skiRocks[index]
    const run = new Run(5)
    run.start()
    run.meters = at-lead
    run.y = skiFloor(run.meters)
    run.x = rock.x+offset
    run.speed = 26
    if (lead===6) {
      run.x -= turn*1.1
      run.lean = turn
      run.drift = turn*6
    }
    world.update(run,0,0,false,720)
    let slot = 0
    while (slot<stones.count && stones.instanceMatrix.array[slot*16+14]!==-at) slot++
    expect(slot).toBeLessThan(stones.count)
    stones.getMatrixAt(slot,stone.matrixWorld)
    sphere.copy(stone.geometry.boundingSphere!).applyMatrix4(stone.matrixWorld)
    for (let i=0;i<120 && run.meters<at+5;i++) {
      const {meters,x} = run
      motion.capture(run)
      run.step(1/60,new Set(i===0 && lead>6 ? ['ArrowUp'] : i<18 && turn ? [turn>0 ? 'ArrowRight' : 'ArrowLeft'] : []))
      expect(run.meters).toBeGreaterThanOrEqual(meters-1e-8)
      lateral = Math.max(lateral,Math.abs(run.x-x))
      for (const part of [.5,1]) {
        const pose = motion.sample(run,part)
        world.update(pose,pose.seconds,0,false,720)
        gear.updateMatrixWorld()
        for (const mesh of parts) {
          const points = mesh.geometry.getAttribute('position')
          for (let j=0;j<points.count;j++) {
            p.fromBufferAttribute(points,j).applyMatrix4(mesh.matrixWorld)
            if (sphere.distanceToPoint(p)>.25) continue
            probe.ray.origin.copy(p).setY(skiFloor(at)+5)
            const hit = probe.intersectObject(stone)[0]
            if (hit) gap = Math.min(gap,p.y-hit.point.y)
          }
        }
      }
    }
    expect(run.meters).toBeGreaterThanOrEqual(at+5)
    expect(run.hull).toBe(2)
  }
  expect(lateral).toBeLessThan(.25)
  expect(gap).toBeGreaterThan(0)
  expect(gap).toBeLessThan(Infinity)
  world.dispose()
})

it.each([spinReplay,carveReplay].map((route,index)=>({route,index})))('滑雪路线 $index 转体不出画，手腕不过折，双刃贴雪且杖尖不穿雪', ({route}) => {
  const world = scene(5)
  const fields = world.scene.children.filter(o=>o.name==='snowfield') as THREE.Mesh<THREE.BufferGeometry,THREE.ShaderMaterial>[]
  const surface = snowSurface(fields.map(o=>o.geometry))
  const shade = fields[0].material.uniforms.uSnowShade.value as THREE.DataTexture
  const dispose = vi.spyOn(shade,'dispose')
  const gear = world.scene.getObjectByName('skis')!
  const boards = ['left-ski','right-ski'].map(name=>gear.getObjectByName(name) as THREE.Mesh)
  const poles = ['left-pole','right-pole'].map(name=>gear.getObjectByName(name)!)
  const head = gear.getObjectByName('head')!
  const wrist = gear.getObjectByName('wristR')!
  const wrists = [wrist,gear.getObjectByName('wristL')!]
  const forward = new THREE.Vector3(1,0,0)
  let angle = 0, touches = 0
  const p = new THREE.Vector3(), previous = new THREE.Vector3()
  let penetration = 0, separation = 0, reach = 0, framing = 0
  const run = new Run(5)
  run.start()
  world.camera.aspect = 390/844
  world.camera.updateProjectionMatrix()
  for (let i=0; i<route.length*12 && run.phase==='running';i++) {
    run.step(1/60,route[Math.floor(i/12)])
    world.update(run,run.seconds,0,false,540)
    gear.updateMatrixWorld()
    world.camera.updateMatrixWorld()
    p.setFromMatrixPosition(head.matrixWorld).project(world.camera)
    framing = Math.max(framing,Math.abs(p.x),Math.abs(p.y))
    gear.worldToLocal(p.setFromMatrixPosition(wrist.matrixWorld))
    if (i) reach = Math.max(reach,p.distanceTo(previous))
    previous.copy(p)
    for (const hand of wrists) angle = Math.max(angle,p.copy(forward).applyQuaternion(hand.quaternion).angleTo(forward))
    for (const pole of poles) {
      p.set(0,-1.205,0).applyMatrix4(pole.matrixWorld)
      penetration = Math.max(penetration,surface(p.x,-p.z)-p.y)
      if (run.effort>.95 && p.y-surface(p.x,-p.z)<.01) touches++
    }
    for (const board of boards) {
      const points = board.geometry.getAttribute('position')
      let clearance = Infinity
      for (let j=0;j<points.count;j++) {
        p.fromBufferAttribute(points,j).applyMatrix4(board.matrixWorld)
        clearance = Math.min(clearance,p.y-surface(p.x,-p.z))
      }
      penetration = Math.max(penetration,-clearance)
      if (!run.spin) separation = Math.max(separation,clearance)
    }
  }
  expect(run.phase).toBe('won')
  expect(penetration).toBeLessThan(.001)
  expect(separation).toBeLessThan(.002)
  expect(framing).toBeLessThan(.9)
  expect(reach).toBeLessThan(.125)
  expect(angle).toBeLessThan(THREE.MathUtils.degToRad(65))
  if (route===carveReplay) expect(touches).toBeGreaterThan(12)
  world.dispose()
  expect(dispose).toHaveBeenCalledOnce()
})

it.each([1,2] as const)('跳伞 %i 主伞仓卸压时保留备伞仓，肩环和伞绳不断开', stage => {
  for (const lowPower of [true,false]) {
    const world = new OutdoorScene(stage,lowPower,new StageMaps(undefined,{load:()=>new THREE.Texture()}),model)
    const actor = world.scene.getObjectByName('athlete')!
    const spine = actor.getObjectByName('spine')!
    const pack = actor.getObjectByName('parachute-pack') as THREE.Mesh
    const lines = actor.getObjectByName('suspension') as THREE.Mesh
    const p = pack.geometry.getAttribute('position'), cord = lines.geometry.getAttribute('position')
    const v = new THREE.Vector3(), other = new THREE.Vector3(), mount = new THREE.Vector3()
    const run = new Run(stage)
    run.start()
    let packed = 0, empty = 0, error = 0, frames = 0
    for (let i=0; i<2000 && run.pitch<1; i++) {
      run.step(1/60,rollReplays[stage][Math.floor(i/12)])
      if (!run.deployed) continue
      world.update(run,run.seconds,0,false,720)
      world.scene.updateMatrixWorld()
      if (run.pitch===1) {
        for (let j=0;j<p.count;j++) {
          pack.getVertexPosition(j,v)
          if (v.y>.28) error = Math.max(error,v.distanceTo(other.fromBufferAttribute(p,j)))
          if (v.y<.18 && v.y>.04) {
            packed = Math.max(packed,p.getZ(j))
            empty = Math.max(empty,v.z)
          }
        }
      }
      if (run.pitch<.65) continue
      for (const s of [-1,1]) {
        const offset = s<0 ? 0 : 48
        v.fromBufferAttribute(cord,offset).lerp(other.fromBufferAttribute(cord,offset+1),.5)
        lines.localToWorld(v)
        spine.localToWorld(mount.set(.127*s,.48,.009))
        error = Math.max(error,v.distanceTo(mount))
      }
      frames++
    }
    expect(frames).toBeGreaterThan(20)
    expect(error).toBeLessThan(.001)
    expect(packed-empty).toBeGreaterThan(.09)
    expect(empty).toBeGreaterThan(.16)
    world.dispose()
  }
})

it.each([1,2] as const)('跳伞 %i 侧滚时肢体不跳帧，横竖屏拍到整幅伞翼，绳束不挡头盔', stage => {
  const world = scene(stage)
  const camera = world.camera
  const actor = world.scene.getObjectByName('athlete')!
  const sail = actor.getObjectByName('ram-air') as THREE.Mesh
  const canopy = sail.parent!
  const head = actor.getObjectByName('head')!
  const wrists = ['wristL','wristR'].map(name => ({node:actor.getObjectByName(name)!,prev:new THREE.Vector3()}))
  const p = new THREE.Vector3(), q = new THREE.Vector3()
  const ray = new THREE.Raycaster()
  for (const aspect of [16/9,390/844]) {
    camera.aspect = aspect
    camera.updateProjectionMatrix()
    const run = new Run(stage)
    run.start()
    let leap = 0, edge = 0, span = 1, reveal = 0, blocked = 0
    for (let i=0;i<2000;i++) {
      run.step(1/60,rollReplays[stage][Math.floor(i/12)])
      world.update(run,run.seconds,0,false,720)
      world.scene.updateMatrixWorld()
      if (!run.deployed) {
        for (const {node,prev} of wrists) {
          node.getWorldPosition(p)
          if (run.tuck) {
            q.copy(p).project(camera)
            edge = Math.max(edge,Math.abs(q.x),Math.abs(q.y))
          }
          actor.worldToLocal(p)
          if (i) leap = Math.max(leap,p.distanceTo(prev))
          prev.copy(p)
        }
        if (run.tuck===1) span = Math.min(span,wrists[0].prev.distanceTo(wrists[1].prev))
      } else if (canopy.visible) {
        head.getWorldPosition(p)
        ray.set(camera.position,q.subVectors(p,camera.position).normalize())
        ray.far = camera.position.distanceTo(p)-.16
        if (ray.intersectObject(canopy).length) blocked++
        if (run.pitch>.9) {
          for (let j=0;j<sail.geometry.getAttribute('position').count;j+=7) {
            sail.getVertexPosition(j,p)
            sail.localToWorld(p).project(camera)
            edge = Math.max(edge,Math.abs(p.x),Math.abs(p.y),p.z>1 ? Infinity : 0)
          }
          if (++reveal>=12) break
        }
      }
    }
    expect(reveal).toBe(12)
    expect(edge).toBeLessThan(.97)
    expect(blocked).toBe(0)
    expect(leap).toBeLessThan(.078)
    expect(span).toBeGreaterThan(.35)
    expect(span).toBeLessThan(.47)
  }
  world.dispose()
})

it.each([1,2] as const)('跳伞 %i 抽伞和卸力不折腕，右跟先踩实靶面再放下左脚', stage => {
  const world = scene(stage)
  const actor = world.scene.getObjectByName('athlete')!
  const skin = actor.getObjectByName('suit') as THREE.SkinnedMesh
  const points = skin.geometry.getAttribute('position')
  const wrists = ['wristL','wristR'].map(name=>actor.getObjectByName(name)!)
  const head = actor.getObjectByName('head')!
  const lines = actor.getObjectByName('suspension') as THREE.Mesh
  const cord = lines.geometry.getAttribute('position')
  const segment = new THREE.Line3(), center = new THREE.Vector3()
  const axis = new THREE.Vector3(1,0,0), p = new THREE.Vector3()
  let angle = 0, clearance = Infinity
  for (const route of [replays[stage],spotReplays[stage]]) {
    const run = new Run(stage)
    run.start()
    for (let i=0; i<route.length*12 && run.phase==='running'; i++) {
      run.step(1/60,route[Math.floor(i/12)])
      if (!run.deployed && !run.tuck) continue
      world.update(run,run.seconds,0,false,540)
      for (const hand of wrists) angle = Math.max(angle,p.copy(axis).applyQuaternion(hand.quaternion).angleTo(axis))
      if (!lines.parent!.visible || run.pitch===1) continue
      actor.updateMatrixWorld()
      actor.worldToLocal(center.set(0,.15,-.022).applyMatrix4(head.matrixWorld))
      for (let j=0;j<lines.geometry.drawRange.count/6*4;j+=4) {
        segment.start.fromBufferAttribute(cord,j).lerp(p.fromBufferAttribute(cord,j+1),.5)
        segment.end.fromBufferAttribute(cord,j+2).lerp(p.fromBufferAttribute(cord,j+3),.5)
        clearance = Math.min(clearance,segment.closestPointToPoint(center,true,p).distanceTo(center))
      }
    }
    expect(run.phase).toBe('won')
    for (let f=0;f<=36;f++) {
      world.update(run,run.seconds+f/60,0,false,540)
      actor.updateMatrixWorld()
      for (const hand of wrists) angle = Math.max(angle,p.copy(axis).applyQuaternion(hand.quaternion).angleTo(axis))
      if (route!==spotReplays[stage]) continue
      const feet = [new THREE.Vector3(0,Infinity,0),new THREE.Vector3(0,Infinity,0)]
      for (let j=0;j<points.count;j++) if (points.getY(j)<-.78) {
        const foot = feet[Number(points.getX(j)>0)]
        skin.getVertexPosition(j,p).applyMatrix4(skin.matrixWorld)
        if (p.y<foot.y) foot.copy(p)
      }
      expect(Math.abs(feet[1].y)).toBeLessThan(.001)
      expect(feet[0].y).toBeGreaterThan(-.001)
      if (!f) {
        expect(feet[0].y).toBeGreaterThan(.085)
        expect(feet[1].x-run.x).toBeCloseTo(heelTarget.x,3)
        expect(feet[1].z+run.y).toBeCloseTo(heelTarget.z,3)
      }
      if (f>=15) expect(feet[0].y).toBeLessThan(.001)
    }
  }
  expect(clearance).toBeGreaterThan(.14)
  expect(angle).toBeLessThan(THREE.MathUtils.degToRad(65))
  world.dispose()
})

it('洞壁碰撞跟随真实伞衣的翼尖、俯冲前缘和刹车后缘', () => {
  const world = scene(2)
  const sail = world.scene.getObjectByName('ram-air') as THREE.Mesh
  const run = new Run(2)
  run.start()
  run.pitch = 1
  run.deployed = true
  const p = new THREE.Vector3()
  let collisions = 0
  for (const [d,x,y] of [[337,27.64,4.38],[337,18.48,14.17],[337,1.42,-29.04],[357,-1.59,21.04]]) {
    run.meters = d
    run.x = x
    run.y = y
    for (const [lean,flare,riser] of [[-.8,0,0],[.8,0,0],[0,0,0],[0,1,0],[0,0,1]]) {
      Object.assign(run,{lean,flare,riser})
      world.update(run,5,0,false,540)
      world.scene.updateMatrixWorld()
      let clearance = Infinity
      for (let i=0;i<sail.geometry.getAttribute('position').count;i++) {
        sail.getVertexPosition(i,p).applyMatrix4(sail.matrixWorld)
        const at = stages[2].length-p.y
        const dx = p.x-shaftX(at), dy = -p.z-shaftY(at)
        clearance = Math.min(clearance,shaftRadius(at,Math.atan2(dy,dx))-Math.hypot(dx,dy))
      }
      if (clearance<=0) collisions++
      expect(canopyHitsWall(run)).toBe(clearance<=0)
    }
  }
  expect(collisions).toBeGreaterThan(3)
  expect(collisions).toBeLessThan(16)
  world.dispose()
})

it.each([false,true])('雪坡远近两档均在裂缝两侧截止，冰壁上沿逐点接合 · 低功耗 %s', low => {
  const world = new OutdoorScene(5,low,new StageMaps(undefined,{load:()=>new THREE.Texture()}),model)
  const meshes = (name: string) => world.scene.children.filter(o=>o.name===name) as THREE.Mesh[]
  const fields = meshes('snowfield'), distant = meshes('snowfield-far')
  const walls = meshes('rift')
  expect(walls).toHaveLength(6)
  const p = new THREE.Vector3(), q = new THREE.Vector3()
  for (const [i,wall] of walls.entries()) {
    const field = Math.ceil(i/2)
    const edge = wall.geometry.getAttribute('position')
    const width = edge.count/17
    const near = fields[field].geometry.getAttribute('position')
    const far = distant[field].geometry
    expect(far.getAttribute('position')).toBe(near)
    expect(far.index!.getX(far.index!.count-1)).toBe(near.count-1)
    for (let k=0;k<width;k++) {
      p.fromBufferAttribute(near,(i%2 ? 0 : near.count-width)+k)
      q.fromBufferAttribute(edge,k)
      expect(p.distanceTo(q)).toBeLessThan(.0001)
    }
  }
  world.dispose()
})

it.each([false,true])('主环与岩窗分批绘制，过窗后折返能恢复环心和精细网格 · 低功耗 %s', low => {
  const world = new OutdoorScene(4,low,new StageMaps(undefined,{load:()=>new THREE.Texture()}),model)
  const rings = world.scene.getObjectByName('course-rings') as THREE.InstancedMesh
  const windows = world.scene.children.filter(o=>o.name==='rock-window') as THREE.Mesh[]
  const run = new Run(4)
  const matrix = new THREE.Matrix4()
  const mark = arches[0]
  const full = (low ? 80*20 : 144*32)*6
  for (const d of [0,mark.at-45,mark.at+300,mark.at-45,0]) {
    run.meters = d
    run.x = wingCenter(d)
    run.y = wingFloor(d)+42
    world.update(run,0,0,false,540)
    const visible = run.chapter.marks.filter(m=>m.at>d-2 && m.at<d+510)
    expect(rings.count).toBe(visible.length)
    visible.forEach((m,i)=>{
      rings.getMatrixAt(i,matrix)
      const center = new THREE.Vector3().setFromMatrixPosition(matrix)
      expect(center.distanceTo(new THREE.Vector3(m.x,m.y,-m.at))).toBeLessThan(.0001)
    })
    const {drawRange,index} = windows[0].geometry
    expect(drawRange.start+drawRange.count).toBeLessThanOrEqual(index!.count)
    if (!d) expect(drawRange.count).toBeLessThan(full)
    if (d===mark.at-45) expect(drawRange).toEqual({start:0,count:full})
    expect(windows[0].visible).toBe(d<mark.at)
  }
  world.dispose()
})

it('雪道只绘制可见段的旗门和冰缝，近处保留缝底，重开后恢复', () => {
  const world = scene(5)
  const gates = world.scene.getObjectByName('ski-gates') as THREE.InstancedMesh
  const objects = (name: string) => world.scene.children.filter(o=>o.name===name && o.visible)
  const run = new Run(5)
  for (const d of [0,350,700,981,1100,0]) {
    run.meters = d
    run.y = skiFloor(d)
    world.update(run,0,0,false,540)
    const marks = [...run.chapter.marks,...riskLines[5]].filter(m=>m.at>=d-12 && m.at<=d+174)
    expect(gates.count).toBe(marks.length*2)
    expect(objects('rift').length).toBeLessThanOrEqual(4)
    expect(objects('rift-floor')).toHaveLength(d===0 || d===1100 ? 0 : 1)
    if (d===1100) expect(objects('rift')).toHaveLength(0)
    if (d===0) expect(objects('rift')).toHaveLength(2)
  }
  world.dispose()
})
