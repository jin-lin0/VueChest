import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { grid } from './environment'

type Point = [number, number, number]
type Section = [x: number, radiusY: number, radiusZ: number, height?: number, offset?: number]

export function gearMaterial(parameters: THREE.MeshStandardMaterialParameters) {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, ...parameters })
  // glslang 会把 Three.js common 中的 average 识别为重名。只给本艇的材质改名。
  material.defines = { ...material.defines, average: 'ozakiAverage' }
  return material
}

// 同一表面的细节合成一次绘制，保留顶点色的压缝、补强片和内侧遮蔽。
export function batch() {
  const parts: THREE.BufferGeometry[] = []
  function add(geometry: THREE.BufferGeometry, tint: number) {
    const count = geometry.getAttribute('position').count
    const colors = new THREE.BufferAttribute(new Float32Array(count * 3), 3)
    const color = new THREE.Color(tint)
    for (let i = 0; i < count; i++) colors.setXYZ(i, color.r, color.g, color.b)
    geometry.setAttribute('color', colors)
    parts.push(geometry)
  }
  function cord(points: Point[], radius: number, tint: number) {
    const path = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)))
    add(new THREE.TubeGeometry(path, points.length * 3, radius, 6), tint)
  }
  function mesh(material: THREE.Material) {
    return new THREE.Mesh(mergeGeometries(parts), material)
  }
  return { add, cord, mesh }
}

// UV 在一圈的两端分别为 0 和 1，顶点不能合并，但需要共用法线。
export function smoothRings(geometry: THREE.BufferGeometry, sides: number, loop = false) {
  geometry.computeVertexNormals()
  const n = geometry.getAttribute('normal')
  const a = new THREE.Vector3(), b = new THREE.Vector3()
  function join(i: number, j: number) {
    a.fromBufferAttribute(n,i).add(b.fromBufferAttribute(n,j)).normalize()
    n.setXYZ(i,a.x,a.y,a.z)
    n.setXYZ(j,a.x,a.y,a.z)
  }
  const stride = sides+1
  for (let i=0;i<n.count;i+=stride) join(i,i+sides)
  if (loop) for (let i=0;i<stride;i++) join(i,n.count-stride+i)
}

// 各截面沿局部 X 轴放样。桨叶有薄边和中脊，手套与袖口使用偏心椭圆截面。
export function loft(profile: Section[], segments = 14) {
  const { geometry, position } = grid(segments, profile.length - 1)
  const uv = new THREE.BufferAttribute(new Float32Array(position.count * 2), 2)
  for (let row = 0; row < profile.length; row++) {
    const [x, ry, rz, y = 0, z = 0] = profile[row]
    for (let col = 0; col <= segments; col++) {
      const i = row * (segments + 1) + col
      const angle = 2 * Math.PI * col / segments
      position.setXYZ(i, x, y + ry * Math.cos(angle), z + rz * Math.sin(angle))
      uv.setXY(i, row / (profile.length - 1), col / segments)
    }
  }
  geometry.setAttribute('uv', uv)
  smoothRings(geometry,segments)
  return geometry
}
