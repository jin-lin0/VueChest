import * as THREE from 'three'
import { afterAll, describe, expect, it } from 'vitest'
import { distance, gateRadius, gates, riverCenter, rocks, Run, type Direction } from '../course'
import { riverFogRange, StageMaps, terrainMaps } from '../environment'
import { BoatMotion } from '../motion'
import { reefs } from '../reefs'
import { swell } from '../river'
import { RiverReflection } from '../reflection'
import { RenderScale, RiverScene } from '../river3d'
import { replays, riskReplays } from './replay'

function makeWorld() {
  const maps = new StageMaps(undefined,{load: () => new THREE.Texture()})
  return { world: new RiverScene(maps), textures: terrainMaps(maps.load) }
}

describe('第一关三维场景', () => {
  const { world } = makeWorld()
  const { camera, scene, raft } = world

  afterAll(() => world.dispose())

  function frame(run: Run, reduced = false, time = run.seconds) {
    world.update(run, time, 0, reduced, 720)
    camera.updateMatrixWorld()
    scene.updateMatrixWorld()
  }

  it('开场横屏艇首在标题右侧，竖屏对准航道，均留出底部操作区', () => {
    const run = new Run()
    for (const aspect of [16 / 9, 4 / 3, 390 / 844]) {
      camera.aspect = aspect
      camera.updateProjectionMatrix()
      for (const reduced of [true, false]) {
        world.update(run, 0, 1, reduced, 720)
        camera.updateMatrixWorld()
        raft.root.updateMatrixWorld()
        const bow = new THREE.Vector3(0, .622, -1.65).applyMatrix4(raft.root.matrixWorld).project(camera)
        if (aspect > 1) expect(bow.x).toBeGreaterThan(.15)
        else expect(Math.abs(bow.x)).toBeLessThan(.1)
        expect(bow.y).toBeGreaterThan(-.42)
        expect(bow.y).toBeLessThan(0)
      }
    }
  })

  it('漂流加速时跳过中间帧不改变同一时刻的取景', () => {
    const projection = (drawStart: boolean) => {
      const run = new Run()
      frame(run)
      run.start()
      if (drawStart) frame(run)
      run.step(1/60,replays[0][0])
      frame(run)
      return camera.projectionMatrix.clone()
    }
    expect(projection(true)).toEqual(projection(false))
  })

  it('横竖屏都从艇内看向航道，艇首留在画面下半部', () => {
    const run = new Run()
    run.start()
    for (const aspect of [16 / 9, 390 / 844]) {
      camera.aspect = aspect
      camera.updateProjectionMatrix()
      for (let d = 0; d <= distance; d += 12) {
        run.meters = d
        run.seconds = d / 16
        run.drift = Math.sin(d * 0.12) * 9
        run.x = run.drift * 0.74
        frame(run)
        expect(raft.root.position.x).toBeCloseTo(riverCenter(d) + run.x)
        expect(raft.root.position.z).toBeCloseTo(-d)
        expect(camera.position.distanceTo(raft.root.position)).toBeLessThan(1.6)
        const bow = new THREE.Vector3(0, 0.622, -1.65).applyMatrix4(raft.root.matrixWorld).project(camera)
        expect(Math.abs(bow.x)).toBeLessThan(0.45)
        expect(bow.y).toBeLessThan(0)
        expect(bow.y).toBeGreaterThan(-0.7)
      }
    }
  })

  it.each([60,144])('%i Hz 冲桨腾空时桨离水、艇首不挡视线，落水不跳帧', (hz) => {
    camera.aspect = 16 / 9
    camera.updateProjectionMatrix()
    const paddle = raft.root.getObjectByName('paddle')!
    const eye = new THREE.Vector3(), bow = new THREE.Vector3()
    for (const reduced of [false,true]) {
      const run = new Run()
      run.start()
      const motion = new BoatMotion()
      motion.capture(run)
      let steps = 0, previous = 0, maxStep = 0, height = 0, minEye = Infinity, top = -Infinity
      for (let i=1; i<=hz*4; i++) {
        const time = i*60/hz
        while (steps < Math.floor(time)) {
          const keys = new Set(replays[0][Math.floor(steps/12)])
          if (steps >= 72 && steps < 84) keys.add('ArrowUp')
          motion.capture(run)
          run.step(1/60,keys)
          steps++
        }
        const pose = motion.sample(run,time-steps)
        world.update(pose,pose.seconds,0,reduced,540)
        camera.updateMatrixWorld()
        raft.root.updateMatrixWorld()
        const y = raft.root.position.y
        if (pose.meters > 31 && pose.meters < 54) {
          minEye = Math.min(minEye,raft.root.worldToLocal(eye.copy(camera.position)).y)
          top = Math.max(top,bow.set(0,.622,-1.65).applyMatrix4(raft.root.matrixWorld).project(camera).y)
          height = Math.max(height,y)
          maxStep = Math.max(maxStep,Math.abs(y-previous))
          if (pose.y > 1.3) {
            expect(y).toBeCloseTo(pose.y)
            expect(paddle.rotation.z).toBeCloseTo(0)
          }
        }
        previous = y
      }
      expect(height).toBeGreaterThan(1.6)
      expect(minEye).toBeGreaterThan(1)
      expect(top).toBeLessThan(0)
      expect(maxStep*hz).toBeLessThan(8)
      expect(run.feats).toBe(1)
    }
  })

  it.each([false,true])('竖屏普通线和险线全程艇首不越过中线，减少动态效果 %s', reduced => {
    camera.aspect = 390/844
    camera.updateProjectionMatrix()
    const point = new THREE.Vector3()
    for (const recording of [replays[0],riskReplays[0]]) {
      const run = new Run()
      run.start()
      let top = -Infinity, lowest = Infinity, shift = 0, last = 0
      for (let i=0; i<4500 && run.phase==='running'; i++) {
        run.step(1/60,recording[Math.floor(i/12)] ?? new Set())
        world.update(run,run.seconds,0,reduced,540)
        camera.updateMatrixWorld()
        raft.root.updateMatrixWorld()
        lowest = Math.min(lowest,raft.root.worldToLocal(point.copy(camera.position)).y)
        top = Math.max(top,point.set(0,.622,-1.65).applyMatrix4(raft.root.matrixWorld).project(camera).y)
        if (i) shift = Math.max(shift,Math.abs(camera.position.y-last))
        last = camera.position.y
      }
      expect(run).toMatchObject({ phase:'won', passed:8, hull:3 })
      expect(lowest).toBeGreaterThan(1)
      expect(top).toBeLessThan(0)
      expect(shift).toBeLessThan(.16)
    }
  })

  it('按里程切换实例后障碍物仍和碰撞坐标一致，重开不丢首段', () => {
    const run = new Run()
    const stones = scene.getObjectByName('rocks') as THREE.InstancedMesh
    const poles = scene.getObjectByName('poles') as THREE.InstancedMesh
    const matrix = new THREE.Matrix4()
    const water = scene.getObjectByName('water') as THREE.Mesh
    for (const rock of [...rocks, rocks[0]]) {
      run.meters = rock.at - 8
      frame(run)
      const positions = []
      for (let i = 0; i < stones.count; i++) {
        stones.getMatrixAt(i, matrix)
        positions.push(new THREE.Vector3().setFromMatrixPosition(matrix))
      }
      expect(positions.some((p) => Math.abs(p.x - riverCenter(rock.at) - rock.x) < 0.001 && p.z === -rock.at)).toBe(true)
      const { start, count } = water.geometry.drawRange
      expect(start).toBeGreaterThanOrEqual(0)
      expect(start + count).toBeLessThanOrEqual(water.geometry.index!.count)
    }
    gates.forEach(({ at, x }, index) => {
      for (const s of [-1, 1]) {
        poles.getMatrixAt(index * 2 + Number(s > 0), matrix)
        expect(matrix.elements[12]).toBeCloseTo(riverCenter(at) + x + s * gateRadius)
        expect(matrix.elements[14]).toBeCloseTo(-at)
      }
    })
  })

  it('144 Hz 触礁时镜头和艇身连续越过实际岩面', () => {
    const stones = scene.getObjectByName('rocks') as THREE.InstancedMesh
    const stone = new THREE.Mesh(stones.geometry, stones.material)
    const probe = new THREE.Raycaster()
    probe.ray.direction.set(0, -1, 0)
    let gap = Infinity
    let jump = 0
    for (const rock of rocks) {
      const run = new Run()
      run.start()
      run.x = rock.x
      run.meters = rock.at - 6
      frame(run)
      for (let i = 0; i < stones.count; i++) {
        stones.getMatrixAt(i, stone.matrixWorld)
        const p = stone.matrixWorld.elements
        if (p[14] === -rock.at && Math.abs(p[12] - riverCenter(rock.at) - rock.x) < 0.001) break
      }
      const motion = new BoatMotion()
      motion.capture(run)
      const keys = new Set<Direction>()
      let steps = 0
      let eye = camera.position.y
      let boat = raft.root.position.y
      let samples = 0
      for (let i = 1; i <= 144 * 3 && run.meters < rock.at + 6; i++) {
        const time = i * 60 / 144
        if (steps < Math.floor(time)) {
          motion.capture(run)
          run.step(1 / 60, keys)
          steps++
        }
        const pose = motion.sample(run, time - steps)
        world.update(pose, pose.seconds, 0, false, 720)
        jump = Math.max(jump, Math.abs(camera.position.y - eye), Math.abs(raft.root.position.y - boat))
        eye = camera.position.y
        boat = raft.root.position.y
        probe.ray.origin.copy(camera.position).setY(4)
        const hit = probe.intersectObject(stone)[0]
        if (hit) {
          gap = Math.min(gap, eye - hit.point.y)
          samples++
        }
      }
      expect(run.meters).toBeGreaterThanOrEqual(rock.at + 6)
      expect(run.hull).toBe(2)
      expect(samples).toBeGreaterThan(0)
    }
    expect(jump).toBeLessThan(0.09)
    expect(gap).toBeGreaterThan(camera.near)
  })

  it('斜撞或擦过弯道礁石时，气囊下缘和舱底端点不穿入实际岩面', () => {
    const stones = scene.getObjectByName('rocks') as THREE.InstancedMesh
    const stone = new THREE.Mesh(stones.geometry, stones.material)
    const probe = new THREE.Raycaster()
    probe.ray.direction.set(0, -1, 0)
    const point = new THREE.Vector3()
    const run = new Run()
    run.start()
    // 回放高速斜切、碰撞后转向、艇尾离岩和未判碰撞的擦边姿态。
    for (const [at, meters, x, drift, seconds, immunity] of [
      [86, 87.487, 1.531, -7.82, 4.833, 1.35],
      [502, 501.78, -4.175, -7.56, 25.542, 1.375],
      [705, 708.869, 5.218, 9.96, 31.243, 1.225],
      [838, 840.333, -2.931, 8.67, 42.528, 1.192],
      [838, 838.306, -1.604, 0, 42.316, 0],
    ]) {
      Object.assign(run, { meters, x, drift, seconds, immunity })
      frame(run)
      for (let i = 0; i < stones.count; i++) {
        stones.getMatrixAt(i, stone.matrixWorld)
        if (stone.matrixWorld.elements[14] === -at) break
      }
      expect(stone.matrixWorld.elements[14]).toBe(-at)
      let gap = Infinity
      for (const part of raft.root.children.slice(0, 2)) {
        const vertices = (part as THREE.Mesh).geometry.getAttribute('position')
        for (let i = 0; i < vertices.count; i++) {
          if (vertices.getY(i) > 0.13) continue
          point.fromBufferAttribute(vertices, i).applyMatrix4(part.matrixWorld)
          probe.ray.origin.copy(point).setY(4)
          const hit = probe.intersectObject(stone)[0]
          if (hit) gap = Math.min(gap, point.y - hit.point.y)
        }
      }
      expect(gap).toBeGreaterThan(0)
      if (immunity) expect(gap).toBeLessThan(Infinity)
      else expect(camera.position.y).toBeLessThan(1.4)
    }
  })

  it('岸石和礁石共享顶点，岩面法线朝外', () => {
    const stones = scene.children.filter((mesh): mesh is THREE.InstancedMesh<THREE.BufferGeometry, THREE.ShaderMaterial> =>
      mesh instanceof THREE.InstancedMesh && mesh.material.uniforms?.uRock)
    expect(stones).toHaveLength(2)
    const point = new THREE.Vector3()
    const normal = new THREE.Vector3()
    for (const { geometry } of stones) {
      const positions = geometry.getAttribute('position')
      const normals = geometry.getAttribute('normal')
      expect(positions.count).toBeLessThan(geometry.index!.count / 4)
      for (let i = 0; i < positions.count; i++) {
        point.fromBufferAttribute(positions, i)
        normal.fromBufferAttribute(normals, i)
        expect(normal.length()).toBeCloseTo(1, 5)
        expect(point.dot(normal)).toBeGreaterThan(0)
      }
    }
  })

  it('倒影只包含岸景和旗门，水面上下的点由斜裁剪面分开', () => {
    const { reflection } = world
    const water = scene.getObjectByName('water') as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>
    expect(water.material.uniforms.uReflection.value).toBe(reflection.target.texture)
    expect(water.material.uniforms.uMirror.value).toBe(reflection.projection)
    for (const name of ['rocks', 'flags', 'poles', 'river-pines']) {
      expect(reflection.camera.layers.test(scene.getObjectByName(name)!.layers)).toBe(true)
    }
    for (const name of ['water', 'water-mid', 'water-far', 'paddle', 'rock-spray', 'bow-spray', 'river-pine-boughs']) {
      expect(reflection.camera.layers.test(scene.getObjectByName(name)!.layers)).toBe(false)
    }
    const run = new Run()
    for (const { at, x } of gates) {
      run.meters = at - 12
      run.x = x
      frame(run)
      reflection.update(camera, at, true)
      const post = new THREE.Vector3(riverCenter(at) + x + gateRadius, 3, -at)
      const mirror = reflection.camera.position
      const contact = mirror.clone().lerp(post, -mirror.y / (post.y - mirror.y))
      const projected = post.clone().applyMatrix4(reflection.projection)
      const line = contact.applyMatrix4(reflection.projection)
      expect(projected.x).toBeCloseTo(line.x, 6)
      expect(projected.y).toBeCloseTo(line.y, 6)
      expect(line.z).toBeCloseTo(-1, 6)
      expect(projected.z).toBeGreaterThan(-1)
      expect(post.setY(-0.1).applyMatrix4(reflection.projection).z).toBeLessThan(-1)
    }
  })

  it('高刷时复用相邻帧的反射图，转弯、快速前进和恢复绘制时立即刷新', () => {
    const mirror = new RiverReflection(new THREE.Scene(), true)
    const eye = new THREE.PerspectiveCamera()
    eye.position.y = 1.3
    expect(mirror.target.width * mirror.target.height).toBeLessThan(22_000)
    expect(mirror.update(eye, 0)).toBe(true)
    const projection = mirror.projection.clone()
    eye.position.z = -0.11
    expect(mirror.update(eye, 1 / 144)).toBe(false)
    expect(mirror.projection.equals(projection)).toBe(true)
    eye.position.z = -0.45
    expect(mirror.update(eye, 2 / 144)).toBe(true)
    eye.rotation.y += 0.03
    expect(mirror.update(eye, 3 / 144)).toBe(true)
    expect(mirror.update(eye, 3 / 144, true)).toBe(true)
    expect(mirror.update(eye, 9 / 144)).toBe(true)
    mirror.target.dispose()
  })

  it('水面接收随艇身倾斜的艇底平面，过弯、触礁和重开时与艇身同步', () => {
    const run = new Run()
    const water = scene.getObjectByName('water') as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>
    const { uBoat, uHeading, uUp, uWake } = water.material.uniforms
    const pt = new THREE.Vector3()
    const offset = new THREE.Vector3()
    run.start()
    for (const d of [358, 380, 398, 745, 0]) {
      run.meters = d
      run.speed = d ? 19 : 10
      run.x = d === 398 ? rocks[8].x : 0
      run.immunity = d === 398 ? 1.6 : 0
      run.drift = d === 380 ? -8 : 6
      frame(run, false, d / 19)
      expect(uWake.value).toBe(Math.min(1, run.speed / 16))
      expect(uBoat.value.equals(raft.root.position)).toBe(true)
      expect(uHeading.value.x).toBeCloseTo(Math.cos(raft.root.rotation.y), 6)
      expect(uHeading.value.y).toBeCloseTo(Math.sin(raft.root.rotation.y), 6)
      expect(uUp.value.y).toBeGreaterThan(0.9)
      for (const side of [-1, 1]) {
        pt.set(side * 0.36, 0, -1.2).applyMatrix4(raft.root.matrixWorld)
        offset.subVectors(pt, uBoat.value)
        expect(offset.dot(uUp.value)).toBeCloseTo(0, 6)
      }
    }
  })

  it('三段水面沿赛道共用交界顶点，始终覆盖远景且每帧少于 1.5 万个三角形', () => {
    const run = new Run()
    const surfaces = ['water', 'water-mid', 'water-far'].map((name) =>
      (scene.getObjectByName(name) as THREE.Mesh).geometry)
    const points = surfaces[0].getAttribute('position')
    for (const geometry of surfaces) expect(geometry.getAttribute('position')).toBe(points)
    let peak = 0
    // 以半个近景网格的间隔遍历，覆盖中、远景换排的前后两侧。
    for (let i = 0; i <= distance / 0.24; i++) {
      run.meters = i * 0.24
      frame(run)
      let triangles = 0
      let edge = 0
      for (const geometry of surfaces) {
        const { start, count } = geometry.drawRange
        const index = geometry.index!
        if (start < 0 || count <= 0 || start + count > index.count) throw new Error(`水面越界 @ ${run.meters}`)
        const first = index.getX(start)
        const last = index.getX(start + count - 1)
        if (triangles === 0) expect(-points.getZ(first)).toBeLessThan(run.meters)
        else expect(points.getZ(first)).toBe(points.getZ(edge))
        edge = last
        triangles += count / 3
      }
      expect(-points.getZ(edge)).toBeGreaterThan(run.meters + 196)
      peak = Math.max(peak, triangles)
    }
    expect(peak).toBeLessThan(15_000)
  })

  it('近岸枝条与远景树冠同根，经过急流再重开仍能恢复', () => {
    const trees = scene.getObjectByName('river-pines') as THREE.InstancedMesh<THREE.BufferGeometry,THREE.ShaderMaterial>
    const detail = scene.getObjectByName('river-pine-boughs') as THREE.InstancedMesh
    expect(trees.geometry.index!.count/3).toBeLessThanOrEqual(8)
    expect(detail.material).toBe(trees.material)
    const run = new Run()
    camera.aspect = 16/9
    camera.updateProjectionMatrix()
    const matrix = new THREE.Matrix4()
    const root = new THREE.Vector3()
    const snapshots = [0,126,510,933,1200,0].map(d=>{
      run.meters = d
      frame(run)
      const roots = new Set<string>()
      for (let i=0;i<trees.count;i++) {
        trees.getMatrixAt(i,matrix)
        roots.add(matrix.elements.join())
      }
      expect(detail.count).toBeGreaterThan(0)
      expect(detail.count).toBeLessThan(trees.count/4)
      for (let i=0;i<detail.count;i++) {
        detail.getMatrixAt(i,matrix)
        expect(roots.has(matrix.elements.join())).toBe(true)
        expect(root.setFromMatrixPosition(matrix).distanceTo(camera.position)).toBeLessThan(trees.material.uniforms.uBoughRange.value)
      }
      return detail.instanceMatrix.array.slice(0,detail.count*16)
    })
    expect(snapshots[0]).toEqual(snapshots.at(-1))
  })

  it('河道每次切换分段前后，雾里还能看见的树冠都留给主视图和倒影', () => {
    const fresh = makeWorld().world
    try {
      const trees = fresh.scene.getObjectByName('river-pines') as THREE.InstancedMesh<THREE.BufferGeometry,THREE.ShaderMaterial>
      expect(trees.material.uniforms.uRange.value).toBe(riverFogRange)
      const source = trees.instanceMatrix.array.slice()
      const run = new Run()
      const eye = fresh.camera.position
      const root = new THREE.Vector3()
      for (let d=16;d<=distance;d+=16) {
        for (const at of [d-.01,d]) {
          run.meters = at
          fresh.update(run,0,0,false,720)
          fresh.reflection.update(fresh.camera,0,true)
          const mirror = fresh.reflection.camera.position
          const shown = new Set<number>()
          for (let i=0;i<trees.count;i++) shown.add(trees.instanceMatrix.array[16*i+14])
          for (let i=0;i<source.length;i+=16) {
            root.fromArray(source,i+12)
            if (root.z>eye.z || Math.min(eye.distanceToSquared(root),mirror.distanceToSquared(root))>=riverFogRange**2) continue
            if (!shown.has(root.z)) throw new Error(`河道 ${run.meters} 米处漏掉了 ${-root.z} 米的树冠`)
          }
        }
      }
    } finally {
      fresh.dispose()
    }
  })

  it('峡谷遮光同时作用于岩石、旗门、水花、水面和艇身，沿途能驶入阴影并返回阳光下', () => {
    const run = new Run()
    const sun = scene.children.find((object) =>
      object instanceof THREE.DirectionalLight && object.position.z < 0) as THREE.DirectionalLight
    const water = scene.getObjectByName('water') as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>
    const map = water.material.uniforms.uCanyon.value
    expect(map).toBeInstanceOf(THREE.DataTexture)
    for (const name of ['rocks', 'poles', 'flags', 'bow-spray', 'rock-spray', 'river-pines', 'river-pine-boughs']) {
      const object = scene.getObjectByName(name) as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>
      expect(object.material.uniforms.uCanyon.value).toBe(map)
    }
    let shade = 0
    let lit = 0
    for (run.meters = 0; run.meters <= distance; run.meters += 2) {
      frame(run)
      if (sun.intensity < 0.2) shade++
      if (sun.intensity > 2.8) lit++
    }
    expect(shade).toBeGreaterThan(20)
    expect(lit).toBeGreaterThan(20)
  })

  it('水滴离艇后保留发射时的世界位置和速度，不再随艇旋转抬升', () => {
    const run = new Run()
    run.start()
    run.meters = 379
    const bow = scene.getObjectByName('bow-spray') as THREE.Points
    for (let i=0;i<=18;i++) frame(run,false,i/60)
    expect(bow.parent).toBe(scene)
    const p = bow.geometry.getAttribute('position')
    const v = bow.geometry.getAttribute('velocity')
    const spread = bow.geometry.getAttribute('spread')
    let index = 0
    while (index < p.count && spread.getX(index) < .23) index++
    expect(index).toBeLessThan(p.count)
    const point = new THREE.Vector3().fromBufferAttribute(p,index)
    const speed = new THREE.Vector3().fromBufferAttribute(v,index)
    expect(speed.z).toBeLessThan(-7)
    const before = raft.root.matrixWorld.clone()
    run.drift = 8
    run.meters += 1
    run.x = .53
    frame(run,false,.39)
    expect(raft.root.matrixWorld.equals(before)).toBe(false)
    expect(new THREE.Vector3().fromBufferAttribute(p,index)).toEqual(point)
    expect(new THREE.Vector3().fromBufferAttribute(v,index)).toEqual(speed)
  })

  it('艇首水花随浪头、碰撞和减少动态效果设置变化，只有近处礁石喷溅', () => {
    const run = new Run()
    const bow = scene.getObjectByName('bow-spray') as THREE.Points
    const jets = scene.getObjectByName('rock-spray') as THREE.Points
    frame(run)
    expect(bow.visible).toBe(false)
    expect(jets.visible).toBe(false)
    run.start()
    run.speed = 16
    run.meters = 380
    const counts: number[] = []
    for (let i = 0; i < 60; i++) {
      frame(run, false, i / 30)
      counts.push(bow.geometry.drawRange.count)
    }
    expect(bow.visible).toBe(true)
    expect(Math.max(...counts)).toBeGreaterThan(Math.min(...counts))
    run.immunity = 1.65
    for (let i=60;i<90;i++) frame(run,false,i/30)
    const impact = bow.geometry.drawRange.count
    expect(impact).toBeGreaterThan(Math.min(...counts))
    expect(impact).toBeLessThanOrEqual(bow.geometry.getAttribute('position').count)
    // 已经离水的粒子先走完各自的轨迹，再检查减少动态效果时的发射上限。
    for (let i=90;i<135;i++) frame(run,true,i/30)
    expect(bow.geometry.drawRange.count).toBeLessThan(impact)
    run.meters = distance
    frame(run)
    expect(jets.visible).toBe(false)
    run.meters = rocks[0].at - 20
    frame(run)
    expect(jets.visible).toBe(true)
    const { start, count } = jets.geometry.drawRange
    expect(start).toBe(0)
    expect(count).toBeGreaterThan(0)
    const points = jets.geometry.getAttribute('position')
    const { center, at, radius, slope } = reefs[0]
    for (let i = start; i < start + count; i++) {
      const ahead = points.getZ(i) + at
      const edge = Math.hypot(points.getX(i) - center + slope * ahead, ahead * 0.85)
      expect(edge).toBeGreaterThan(radius)
      expect(edge).toBeLessThan(radius + 0.41)
    }
  })

  it('划桨时桨杆避开两侧气囊，左右桨叶均能入水', () => {
    const run = new Run()
    const paddle = raft.root.getObjectByName('paddle')!
    const pt = new THREE.Vector3()
    const submerged = new Set<number>()
    let gap = Infinity
    run.speed = 18
    run.effort = 1
    for (let i = 0; i < 360; i++) {
      run.meters = 340 + i / 5
      run.seconds = run.meters / 18
      run.drift = (i % 3 - 1) * 9
      frame(run)
      for (let step = -45; step <= 45; step++) {
        pt.set(step * 0.02, 0, 0).applyMatrix4(paddle.matrix)
        gap = Math.min(gap, Math.hypot(Math.abs(pt.x) - 0.62, pt.y - 0.17) - 0.217 - 0.0165)
      }
      for (const side of [-1, 1]) {
        pt.set(1.36 * side, -0.05, 0).applyMatrix4(paddle.matrix)
        if (pt.y < 0) submerged.add(side)
      }
    }
    expect(gap).toBeGreaterThan(0)
    expect(submerged.size).toBe(2)
  })

  it('干衣袖管在贴图接缝两侧的顶点、法线与布料颜色连续', () => {
    const sleeve = raft.root.getObjectByName('left-sleeve') as THREE.SkinnedMesh
    const { position, normal, uv, color } = sleeve.geometry.attributes
    const a = new THREE.Vector3(), b = a.clone()
    let start = 0, seams = 0
    for (let i=0;i<uv.count;i++) {
      if (uv.getY(i)===0) start = i
      if (uv.getY(i)!==1) continue
      for (const attr of [position, normal, color]) {
        expect(a.fromBufferAttribute(attr,start).distanceTo(b.fromBufferAttribute(attr,i))).toBeLessThan(1e-6)
      }
      seams++
    }
    expect(seams).toBeGreaterThan(20)
  })

  it('换桨和转向时腕封跟随握点，屈肘不改变臂长，袖口避开气囊', () => {
    const run = new Run()
    const paddle = raft.root.getObjectByName('paddle')!
    const point = new THREE.Vector3()
    const sleeves = ['left','right'].map(s => raft.root.getObjectByName(s+'-sleeve') as THREE.SkinnedMesh)
    let gap = Infinity, shortest = Infinity, longest = 0, slip = 0
    run.start()
    run.speed = 20
    run.effort = 1
    for (let i=0; i<280; i++) {
      run.seconds = i/60
      run.meters = 330+run.seconds*run.speed
      run.lean = Math.sin(i/23)
      frame(run)
      for (const [index,skin] of sleeves.entries()) {
        const [wrist,elbow,upper] = skin.skeleton.bones
        point.set(index ? .39 : -.39,-.01,.064).applyMatrix4(paddle.matrix)
        slip = Math.max(slip,point.distanceTo(wrist.position))
        expect(wrist.position.distanceTo(elbow.position)).toBeCloseTo(.301,6)
        const bend = wrist.quaternion.angleTo(upper.quaternion)
        shortest = Math.min(shortest,bend)
        longest = Math.max(longest,bend)
        for (let j=0; j<skin.geometry.getAttribute('position').count; j+=5) {
          skin.getVertexPosition(j,point)
          gap = Math.min(gap,Math.hypot(Math.abs(point.x)-.62,point.y-.17)-.217)
        }
      }
    }
    expect(longest-shortest).toBeGreaterThan(1)
    expect(gap).toBeGreaterThan(.01)
    expect(slip).toBeLessThan(1e-6)
  })

  it('桨花从左右桨叶的实际浪面发射，抬桨后只保留先前的水滴', () => {
    const run = new Run()
    const bow = scene.getObjectByName('bow-spray') as THREE.Points
    const water = scene.getObjectByName('water') as THREE.Mesh<THREE.BufferGeometry,THREE.ShaderMaterial>
    const first = 360
    const spread = bow.geometry.getAttribute('spread'), p = bow.geometry.getAttribute('position')
    const sides = new Set<number>()
    expect(water.material.uniforms.uBlade.value).toBe(raft.blade)
    run.start()
    run.speed = 20
    run.effort = 1
    let emitted = 0
    for (let i=0; i<=220; i++) {
      run.seconds = i/60
      run.meters = 324+run.speed*run.seconds
      frame(run)
      const {x,y,z,w} = raft.blade
      for (let j=first; j<p.count; j++) {
        if (spread.getX(j) <= run.seconds-1/60-1e-6) continue
        expect(w).toBeGreaterThan(0)
        expect(y).toBeCloseTo(swell(x,-z,run.seconds))
        expect(Math.hypot(p.getX(j)-x,p.getZ(j)-z)).toBeLessThan(1)
        sides.add(Math.sign(x-raft.root.position.x))
        emitted++
      }
    }
    expect(sides.size).toBe(2)
    expect(emitted).toBeGreaterThan(20)
    const last = Array.from({length:p.count-first},(_,i) => spread.getX(i+first))
    run.pitch = 1
    run.y = 1.4
    for (let i=0; i<60; i++) {
      run.seconds += 1/60
      run.meters += run.speed/60
      frame(run)
      expect(raft.blade.w).toBe(0)
    }
    expect(last.map((_,i) => spread.getX(i+first))).toEqual(last)
  })

  it('减少动态效果时镜头不随浪头和碰撞振动', () => {
    const run = new Run()
    run.meters = 380
    run.immunity = 1.5
    frame(run, true, 1)
    const pose = camera.matrixWorld.clone()
    frame(run, true, 2.5)
    expect(camera.matrixWorld.equals(pose)).toBe(true)
  })

  it('每帧复用几何体，退出时共享资源只释放一次', () => {
    const { world: other, textures } = makeWorld()
    type Resource = { addEventListener(type: 'dispose', listener: () => void): void }
    const resources = new Set<Resource>(Object.values(textures))
    resources.add(other.reflection.target)
    function collect() {
      other.scene.traverse((obj) => {
        if (obj instanceof THREE.InstancedMesh) resources.add(obj)
        if (obj instanceof THREE.Mesh || obj instanceof THREE.Points) {
          resources.add(obj.geometry)
          resources.add(obj.material)
          if (obj.material instanceof THREE.ShaderMaterial) {
            for (const uniform of Object.values(obj.material.uniforms)) {
              if (uniform.value instanceof THREE.Texture && !uniform.value.isRenderTargetTexture) resources.add(uniform.value)
            }
          }
        }
      })
    }
    collect()
    const count = resources.size
    const run = new Run()
    for (run.meters = 0; run.meters <= distance; run.meters += 30) {
      other.update(run, run.meters / 16, 0, false, 720)
      collect()
    }
    expect(resources.size).toBe(count)
    const disposals = new Map<object, number>()
    for (const resource of resources) {
      resource.addEventListener('dispose', () => disposals.set(resource, (disposals.get(resource) ?? 0) + 1))
    }
    other.dispose()
    expect(disposals.size).toBe(count)
    expect([...disposals.values()].every((n) => n === 1)).toBe(true)
    expect(other.scene.children).toHaveLength(0)
  })
})

it('持续掉帧才降分辨率，暂停重置采样，稳定后逐步恢复', () => {
  const scale = new RenderScale()
  const sample = (count: number, fps: number) => {
    for (let i = 0; i < count; i++) scale.sample(1 / fps)
  }
  sample(44, 25)
  scale.sample(0)
  sample(44, 25)
  expect(scale.value).toBe(1)
  expect(scale.sample(1 / 25)).toBe(true)
  const lowered = scale.value
  expect(lowered).toBeLessThan(1)
  sample(179, 60)
  expect(scale.value).toBe(lowered)
  sample(1, 60)
  expect(scale.value).toBeGreaterThan(lowered)
  sample(900, 20)
  expect(scale.value).toBeCloseTo(0.64)
  sample(1800, 60)
  expect(scale.value).toBe(1)
})

it('切关仅移交复用的贴图，停止加载后不再上传，退出只释放一次', async () => {
  const uploaded: THREE.Texture[] = []
  const renderer = { initTexture: (texture: THREE.Texture) => uploaded.push(texture) } as unknown as THREE.WebGLRenderer
  const loader = {load: (_url: string,loaded?: (texture: THREE.Texture<HTMLImageElement>) => void) => {
    const image = { decode: () => Promise.resolve() } as HTMLImageElement
    const texture = new THREE.Texture(image)
    loaded?.(texture)
    return texture
  }}
  const a = new StageMaps(undefined,loader)
  const shared = a.load('cliff')
  const unique = a.load('powder')
  const released: THREE.Texture[] = []
  for (const map of [shared,unique]) map.addEventListener('dispose',()=>released.push(map))
  await a.upload(renderer,()=>true)
  const b = new StageMaps(a,loader)
  expect(b.load('cliff')).toBe(shared)
  a.dispose()
  expect(released).toEqual([unique])
  await b.upload(renderer,()=>true)
  const c = new StageMaps(b,loader)
  c.load('sea')
  await c.upload(renderer,()=>false)
  b.dispose()
  c.dispose()
  expect(released).toEqual([unique,shared])
  expect(uploaded).toEqual([shared,unique])
})
