import * as THREE from 'three'
import { gridIndex, visibleRows } from './environment'

// 阴影或隐藏帧可能跳过主视图绘制，合并尚未提交的更新区间。
function upload(attribute: THREE.BufferAttribute, start: number, end: number) {
  const pending = attribute.updateRanges[0]
  if (pending) {
    start = Math.min(start,pending.start)
    end = Math.max(end,pending.start+pending.count)
    attribute.clearUpdateRanges()
  }
  attribute.addUpdateRange(start,end-start)
  attribute.needsUpdate = true
}

// 只登记根节点下不参与碰撞、不依赖实例序号的静态装饰。整批只上传有变化的连续区间。
export class Scenery {
  private readonly frustum = new THREE.Frustum()
  private readonly eye = new THREE.Vector3()
  private readonly transform = new THREE.Matrix4()
  private readonly batches: (() => void)[] = []

  // 沿路线顺序排列的静态网格只裁首尾。复用最终取景框，不移动或重新上传索引。
  includeSections(mesh: THREE.Mesh, triangles: number) {
    const { geometry } = mesh
    const index = geometry.index!, position = geometry.getAttribute('position')
    const stride = triangles*3
    const bounds: THREE.Box3[] = []
    const point = new THREE.Vector3()
    for (let i=0;i<index.count;i+=stride) {
      const box = new THREE.Box3()
      const end = Math.min(i+stride,index.count)
      for (let j=i;j<end;j++) box.expandByPoint(point.fromBufferAttribute(position,index.getX(j)))
      bounds.push(box)
    }
    mesh.frustumCulled = false
    this.batches.push(() => {
      let start = 0, end = bounds.length
      while (start<end && !this.frustum.intersectsBox(bounds[start])) start++
      while (start<end && !this.frustum.intersectsBox(bounds[end-1])) end--
      mesh.visible = start<end
      const first = Math.min(start*stride,index.count)
      geometry.setDrawRange(first,Math.min(end*stride,index.count)-first)
    })
  }

  // 每座岛的索引等长且连续。按原顺序打包可见岛，保持一次绘制且不改动共享顶点。
  includeIslands(mesh: THREE.Mesh, bounds: THREE.Box3[]) {
    const geometry = mesh.geometry
    const index = geometry.index!
    const stride = index.count / bounds.length
    const source = index.array.slice()
    const order = bounds.map((_,i) => i)
    index.setUsage(THREE.DynamicDrawUsage)
    mesh.frustumCulled = false
    this.batches.push(() => {
      let visible = 0, first = bounds.length, last = -1
      for (let i=0;i<bounds.length;i++) {
        if (!this.frustum.intersectsBox(bounds[i])) continue
        if (order[visible]!==i) {
          first = Math.min(first,visible)
          last = visible
          order[visible] = i
          index.array.set(source.subarray(i*stride,(i+1)*stride),visible*stride)
        }
        visible++
      }
      mesh.visible = visible > 0
      geometry.setDrawRange(0,visible*stride)
      if (last>=first) upload(index,first*stride,(last+1)*stride)
    })
  }

  include(mesh: THREE.InstancedMesh, margin = 0, limit: number | { fromRoot: number } = Infinity) {
    const { geometry, instanceMatrix, instanceColor, count } = mesh
    // 整株按根部距离淡出的植被，在同一距离停止提交。视锥仍按整株轮廓判断。
    const range = typeof limit === 'number' ? limit : limit.fromRoot
    const root = typeof limit === 'number' ? null : new THREE.Vector3()
    geometry.computeBoundingSphere()
    // 按平面位置分组。远景整片入镜或出镜时，不再逐棵做六次平面测试。
    const bounds: THREE.Sphere[] = []
    const extent = new THREE.Box3()
    for (let i=0;i<count;i++) {
      mesh.getMatrixAt(i,this.transform)
      const sphere = geometry.boundingSphere!.clone().applyMatrix4(this.transform)
      sphere.radius += margin
      if (root) sphere.expandByPoint(root.setFromMatrixPosition(this.transform))
      extent.expandByPoint(sphere.center)
      bounds.push(sphere)
    }
    const size = extent.getSize(new THREE.Vector3())
    const spacing = Math.max(1,Math.sqrt(size.x*size.z*24/count),Math.max(size.x,size.z)/64)
    const cells = new Map<number,{ sphere: THREE.Sphere; indices: number[] }>()
    for (const [i,sphere] of bounds.entries()) {
      const x = Math.floor((sphere.center.x-extent.min.x)/spacing)
      const z = Math.floor((sphere.center.z-extent.min.z)/spacing)
      const id = x+128*z
      let cell = cells.get(id)
      if (!cell) {
        cell = { sphere: new THREE.Sphere(), indices: [] }
        cells.set(id,cell)
      }
      cell.sphere.union(sphere)
      cell.indices.push(i)
    }
    const groups = [...cells.values()]
    const source = instanceMatrix.array.slice(0,count*16)
    const colors = instanceColor?.array.slice(0,count*3)
    const order = Int32Array.from({ length: count },(_,i)=>i)
    mesh.frustumCulled = false
    instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    instanceColor?.setUsage(THREE.DynamicDrawUsage)
    this.batches.push(() => {
      if (!mesh.visible) return
      let visible = 0, first = count, last = -1
      outer: for (const { sphere,indices } of groups) {
        let inside = true
        // 雾区尽头和近景细节按相机距离裁剪。保留横跨边界的树冠和岩顶。
        if (range!==Infinity) {
          const distance = this.eye.distanceTo(sphere.center)
          if (distance-sphere.radius>range) continue
          inside = distance+sphere.radius<range
        }
        for (const plane of this.frustum.planes) {
          const distance = plane.distanceToPoint(sphere.center)
          if (distance < -sphere.radius) continue outer
          if (distance < sphere.radius) inside = false
        }
        for (const i of indices) {
          if (!inside) {
            const bound = bounds[i]
            if (root) {
              if (this.eye.distanceToSquared(root.fromArray(source,i*16+12))>=range*range) continue
            } else if (range!==Infinity && this.eye.distanceToSquared(bound.center)>(range+bound.radius)**2) continue
            if (!this.frustum.intersectsSphere(bound)) continue
          }
          if (order[visible]!==i) {
            first = Math.min(first,visible)
            last = visible
            order[visible] = i
            for (let j=0;j<16;j++) instanceMatrix.array[visible*16+j] = source[i*16+j]
            if (instanceColor && colors) {
              for (let j=0;j<3;j++) instanceColor.array[visible*3+j] = colors[i*3+j]
            }
          }
          visible++
        }
      }
      mesh.count = visible
      if (last<first) return
      upload(instanceMatrix,first*16,(last+1)*16)
      if (instanceColor) upload(instanceColor,first*3,(last+1)*3)
    })
  }

  update(camera: THREE.Camera) {
    if (!this.batches.length) return
    camera.updateMatrixWorld()
    this.eye.setFromMatrixPosition(camera.matrixWorld)
    this.frustum.setFromProjectionMatrix(this.transform.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
    for (const clip of this.batches) clip()
  }
}

// 两种精度引用同一份顶点、光照和法线。接缝固定在远景索引整行上，最后不足一组时保留末端边界。
export function terrainBands(surface: THREE.Mesh, columns: number, stride: number) {
  const near = surface.geometry
  const rows = near.getAttribute('position').count/(columns+1)-1
  const far = new THREE.BufferGeometry()
  for (const [key,attribute] of Object.entries(near.attributes)) far.setAttribute(key,attribute)
  far.setIndex(gridIndex(columns,rows,stride))
  const distant = new THREE.Mesh(far,surface.material)
  distant.name = surface.name+'-far'
  surface.parent!.add(distant)
  return (first: number, split: number, last: number) => {
    const end = THREE.MathUtils.clamp(Math.ceil(last),0,rows)
    const start = THREE.MathUtils.clamp(Math.floor(first),0,end)
    const seam = Math.min(end,Math.ceil(Math.max(start,split)/stride)*stride)
    visibleRows(near,start,seam,columns)
    visibleRows(far,Math.ceil(seam/stride),Math.ceil(end/stride),columns)
    surface.visible = seam>start
    distant.visible = end>seam
  }
}
