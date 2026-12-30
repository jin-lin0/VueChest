import * as THREE from 'three'
import { expect, it, vi } from 'vitest'
import { grid, StageMaps, terrainMaps, disposeScene } from '../environment'
import { island } from '../island'
import { meadow } from '../landing'
import { createOutdoors } from '../outdoors'
import { palms } from '../palms'
import { wind } from '../physics'
import { landings, stages } from '../routes'
import { Scenery, terrainBands } from '../visibility'

it('近远网格共用接缝，末段不足一个步长时仍连到坡底，镜头退回可复原', () => {
  const { geometry } = grid(3,11)
  const near = new THREE.Mesh(geometry,new THREE.MeshBasicMaterial())
  const scene = new THREE.Scene()
  scene.add(near)
  const show = terrainBands(near,3,4)
  const far = scene.children[1] as THREE.Mesh
  expect(far.geometry.attributes.position).toBe(geometry.attributes.position)
  for (const [start,split,end] of [[0,3,11],[1,6,11],[9,12,18],[20,30,40],[0,3,11]]) {
    show(start,split,end)
    if (near.visible && far.visible) {
      const last = geometry.drawRange.start+geometry.drawRange.count-1
      const first = far.geometry.drawRange.start
      expect(geometry.index!.getX(last)-3).toBe(far.geometry.index!.getX(first))
    }
    const tail = far.visible ? far.geometry : geometry
    const range = tail.drawRange
    if (start<11) expect(tail.index!.getX(range.start+range.count-1)).toBe(47)
    else expect(near.visible || far.visible).toBe(false)
  }
  disposeScene(scene,[])
})

it('装饰物裁剪按最终机位更新，镜头不动时不上传，反向取景可找回实例', () => {
  const scenery = new Scenery()
  const camera = new THREE.PerspectiveCamera(60,1,.1,100)
  const objects = new THREE.InstancedMesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial(),3)
  const matrix = new THREE.Matrix4()
  for (const [i,x] of [-40,0,40].entries()) {
    objects.setMatrixAt(i,matrix.makeTranslation(x,0,-6))
    objects.setColorAt(i,new THREE.Color(i/2,1-i/2,.25))
  }
  scenery.include(objects)
  for (const x of [0,40,-40,0]) {
    camera.position.x = x
    scenery.update(camera)
    expect(objects.count).toBe(1)
    objects.getMatrixAt(0,matrix)
    expect(matrix.elements[12]).toBe(x)
    const light = new THREE.Color()
    objects.getColorAt(0,light)
    expect(light.toArray()).toEqual([.5+x/80,.5-x/80,.25])
    const shadeVersion = objects.instanceColor!.version
    const version = objects.instanceMatrix.version
    scenery.update(camera)
    expect(objects.instanceMatrix.version).toBe(version)
    expect(objects.instanceColor!.version).toBe(shadeVersion)
  }
  objects.dispose()
  objects.geometry.dispose()
  objects.material.dispose()
})

it('距离裁剪按相机世界坐标计算，保留横跨边界的枝叶，前进和折返均能恢复', () => {
  const scenery = new Scenery()
  const parent = new THREE.Group()
  const camera = new THREE.PerspectiveCamera(70,1,.1,300)
  parent.add(camera)
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial(),48)
  const matrix = new THREE.Matrix4()
  for (let i=0;i<48;i++) mesh.setMatrixAt(i,matrix.makeTranslation(0,0,-5*i-1.1))
  const branches = mesh.clone()
  scenery.include(mesh,.4,20)
  scenery.include(branches,.4,{fromRoot:20})
  for (const z of [0,-90,-205,-300,0]) {
    parent.position.z = z
    parent.updateMatrixWorld()
    scenery.update(camera)
    const depths = (batch: THREE.InstancedMesh) => Array.from({length:batch.count},(_,i)=>{
      batch.getMatrixAt(i,matrix)
      return Math.round((z-matrix.elements[14])*10)
    })
    expect(depths(mesh)).toEqual(z===-300 ? [] : [11,61,111,161,211])
    // 末株的包围球仍在范围内，但枝叶已经按根部距离完全淡出。
    expect(depths(branches)).toEqual(z===-300 ? [] : [11,61,111,161])
  }
  branches.dispose()
  mesh.dispose()
  mesh.material.dispose()
  mesh.geometry.dispose()
})

it('群岛只提交视锥内的索引，切换、出镜和回看不串岛或重复上传', () => {
  const scenery = new Scenery()
  const camera = new THREE.PerspectiveCamera(60,1,.1,100)
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(),new THREE.MeshBasicMaterial())
  const bounds = [-10,0,10].map(x=>new THREE.Box3().setFromCenterAndSize(
    new THREE.Vector3(x,0,-6),new THREE.Vector3(2,2,2)))
  mesh.geometry.setIndex([0,1,2,3,4,5,6,7,8])
  const index = mesh.geometry.index!
  scenery.includeIslands(mesh,bounds)
  const render = (x: number,z: number,expected: number[]) => {
    camera.position.set(x,0,z)
    scenery.update(camera)
    expect(mesh.visible).toBe(expected.length>0)
    expect(mesh.geometry.drawRange.count).toBe(expected.length)
    expect(Array.from(index.array.slice(0,expected.length))).toEqual(expected)
    const version = index.version
    scenery.update(camera)
    expect(index.version).toBe(version)
  }
  render(10,0,[6,7,8])
  render(5,4,[3,4,5,6,7,8])
  render(40,0,[])
  expect(index.updateRanges).toEqual([{start:0,count:6}])
  index.clearUpdateRanges()
  render(-10,0,[0,1,2])
  expect(index.updateRanges).toEqual([{start:0,count:3}])
  render(0,20,[0,1,2,3,4,5,6,7,8])
  mesh.geometry.dispose()
  mesh.material.dispose()
})

it.each([true,false])('海岛林冠避开靶区，近景树干接地且树冠绘制量低于旧版 · 低功耗 %s', low => {
  const maps = new StageMaps(undefined,{load:()=>new THREE.Texture()})
  const ctx = createOutdoors(1,terrainMaps(maps.load),maps.load,low)
  const { branches,ground } = island(ctx)
  const crowns = ctx.scene.getObjectByName('forest-crowns') as THREE.InstancedMesh
  expect(crowns.count).toBeGreaterThan(1000)
  expect(branches.count).toBeGreaterThan(100)
  expect(crowns.count*crowns.geometry.index!.count/3).toBeLessThan(30000)
  const target = landings[1], matrix = new THREE.Matrix4()
  const ray = new THREE.Raycaster()
  ray.ray.direction.set(0,-1,0)
  const root = new THREE.Vector3()
  for (let i=0;i<branches.count;i+=29) {
    branches.getMatrixAt(i,matrix)
    root.setFromMatrixPosition(matrix)
    expect(Math.hypot(root.x-target.x,root.z+target.y)).toBeGreaterThan(28)
    ray.ray.origin.copy(root).setY(200)
    expect(ray.intersectObject(ground)[0].point.y-root.y).toBeCloseTo(.34,3)
  }
  const releases = ctx.generated.map(map=>vi.spyOn(map,'dispose'))
  disposeScene(ctx.scene,ctx.generated)
  maps.dispose()
  for (const release of releases) expect(release).toHaveBeenCalledTimes(1)
})

it('山脊投影与海岸深度、林冠取样共用世界坐标，背阴坡变暗且靶区保持日照', () => {
  const maps = new StageMaps(undefined,{load:()=>new THREE.Texture()})
  const ctx = createOutdoors(1,terrainMaps(maps.load),maps.load,false)
  const { ground,branches,columns,seaLevel } = island(ctx)
  const points = ground.geometry.getAttribute('position')
  const light = ground.geometry.getAttribute('sunExposure')
  const shore = ctx.uniforms.uShore.value as THREE.DataTexture
  const {data,width,height} = shore.image
  if (!data) throw new Error('缺少海岸深度与光照数据')
  expect(width).toBe(columns+1)
  expect(width*height).toBe(points.count)
  expect(branches.material.uniforms.uShore.value).toBe(shore)
  const target = landings[1]
  let shadow = 0, lit = 0, error = 0, shade = 0
  for (let i=0;i<points.count;i++) {
    const texel = 2*((height-1-Math.floor(i/width))*width+i%width)
    const y = points.getY(i)
    error = Math.max(error,Math.abs(data[texel]-THREE.MathUtils.clamp(128+4*(y-seaLevel),0,255)))
    if (y<seaLevel) continue
    const ceiling = data[texel+1]+seaLevel
    if (ceiling-y>5 && light.getX(i)<.14) shadow++
    if (Math.hypot(points.getX(i)-target.x,points.getZ(i)+target.y)<target.radius) {
      if (light.getX(i)===1) lit++
      else shade++
    }
  }
  expect(error).toBeLessThanOrEqual(.501)
  expect(shadow).toBeGreaterThan(50)
  expect(lit).toBeGreaterThan(5)
  expect(shade).toBe(0)
  disposeScene(ctx.scene,ctx.generated)
  maps.dispose()
})

it.each([false,true])('椰林随投影大小分级，草簇近处恢复、远处剔除，地面风向跟随跳伞物理 · 低功耗 %s', low => {
  const maps = new StageMaps(undefined,{load:()=>new THREE.Texture()})
  const ctx = createOutdoors(1,terrainMaps(maps.load),maps.load,low)
  const update = palms(ctx)
  const grass = meadow(ctx)
  const geometry = (ctx.scene.getObjectByName('landing-palms') as THREE.InstancedMesh).geometry
  const normal = geometry.getAttribute('normal')
  const n = new THREE.Vector3()
  for (let j=0;j<10;j++) {
    n.fromBufferAttribute(normal,j*10)
    expect(n.length()).toBeCloseTo(1)
    expect(n.equals(new THREE.Vector3().fromBufferAttribute(normal,j*10+9))).toBe(true)
  }
  const length = stages[1].length
  expect(grass.material.uniforms.uGrassWind.value.toArray()).toEqual([wind(length),-wind(length+180)])
  // 贴图采用边缘钳制。最外围的叶影需要完整落在贴图内，否则会拉出横贯海岛的暗带。
  const { data,width } = (ctx.uniforms.uPalms.value as THREE.DataTexture).image
  if (!data) throw new Error('缺少椰林投影数据')
  let margin = width
  for (let i=0;i<data.length;i++) {
    if (!data[i]) continue
    const x = i%width, y = Math.floor(i/width)
    margin = Math.min(margin,x,y,width-1-x,width-1-y)
  }
  expect(margin).toBeGreaterThanOrEqual(8)
  expect(margin).toBeLessThan(width/4)
  const index = geometry.index!
  const draw = (altitude: number, pixels = 360) => {
    ctx.uniforms.uPixels.value = pixels
    update(altitude)
    const {start,count} = geometry.drawRange
    const vertices = index.array.slice(start,start+count)
    expect(Math.max(...vertices)).toBeLessThan(normal.count)
    expect(count%3).toBe(0)
    return count
  }
  const far = draw(250), mid = draw(60), close = draw(10)
  expect(far).toBeLessThan(mid)
  expect(mid).toBeLessThan(close)
  expect(draw(60,1080)).toBe(close)
  expect(draw(250)).toBe(far)
  const target = landings[1]
  for (const h of [24,5,24,5]) {
    ctx.camera.position.set(target.x,h,-target.y)
    ctx.camera.lookAt(target.x,0,-target.y)
    ctx.scenery.update(ctx.camera)
    if (h===24) expect(grass.count).toBe(0)
    else expect(grass.count).toBeGreaterThan(100)
  }
  disposeScene(ctx.scene,ctx.generated)
  maps.dispose()
})

it('成片裁剪与逐株判断一致，连续换镜头后保持待上传范围', () => {
  const camera = new THREE.PerspectiveCamera(66,1.7,.2,145)
  const scene = new Scenery()
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial(),1600)
  const original: THREE.Sphere[] = []
  const matrix = new THREE.Matrix4()
  const frustum = new THREE.Frustum()
  mesh.geometry.computeBoundingSphere()
  for (let i=0;i<mesh.count;i++) {
    matrix.makeScale(1,1+i%4,1).setPosition((i%40-20)*2,i%3,-Math.floor(i/40)*3)
    mesh.setMatrixAt(i,matrix)
    const sphere = mesh.geometry.boundingSphere!.clone().applyMatrix4(matrix)
    sphere.radius += .36
    original.push(sphere)
  }
  scene.include(mesh,.36)
  for (const angle of [0,.1,1.5,Math.PI,-1.1,0]) {
    camera.rotation.y = angle
    scene.update(camera)
    frustum.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
    const expected = original.filter(s=>frustum.intersectsSphere(s)).map(s=>s.center.toArray().join(','))
    const actual = Array.from({length:mesh.count},(_,i) => {
      mesh.getMatrixAt(i,matrix)
      return new THREE.Vector3().setFromMatrixPosition(matrix).toArray().join(',')
    })
    expect(actual.sort()).toEqual(expected.sort())
    expect(mesh.instanceMatrix.updateRanges.length).toBe(1)
  }
  mesh.dispose()
  mesh.material.dispose()
  mesh.geometry.dispose()
})

it('分段裁剪保留跨边界三角形和不足整段的末尾，折返不重写索引', () => {
  const scenery = new Scenery()
  const camera = new THREE.PerspectiveCamera(45,1,.1,50)
  const geometry = new THREE.BufferGeometry()
  const xyz = [-12,-11,0,1,12].flatMap(x=>[x,-1,-5,x+1,0,-5,x,1,-5])
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3))
  geometry.setIndex(Array.from({length:15},(_,i)=>i))
  const mesh = new THREE.Mesh(geometry,new THREE.MeshBasicMaterial())
  const version = geometry.index!.version
  scenery.includeSections(mesh,2)
  for (const [x,start,count] of [[0,6,6],[12,12,3],[42,15,0],[-12,0,6],[3.7,6,6],[0,6,6]]) {
    camera.position.x = x
    scenery.update(camera)
    expect(geometry.drawRange).toEqual({start,count})
    expect(mesh.visible).toBe(count>0)
    expect(geometry.index!.version).toBe(version)
  }
  geometry.dispose()
  mesh.material.dispose()
})
