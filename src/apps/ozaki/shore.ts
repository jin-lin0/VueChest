import * as THREE from 'three'

// 入水前俯视海湾。取海崖、礁石与平均潮面的交线，供碎浪和湿岩反光共用。
export const poolLevel = -.13
export const shoreSpan = 96

export function shoreMap(wall: THREE.Mesh, rocks: THREE.InstancedMesh, lowPower: boolean) {
  const size = lowPower ? 256 : 512
  const pixels = size/shoreSpan
  const map = new Uint8Array(size*size)
  const reach = pixels*2.2
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3()
  const from = new THREE.Vector3(), to = new THREE.Vector3()
  const offset = (size-1)/2
  // 三角形被水线截成线段，像素存储最近线段的距离。只在建场时运行一次。
  function trace(point: THREE.Vector3, left: THREE.Vector3, right: THREE.Vector3) {
    from.lerpVectors(point,left,(poolLevel-point.y)/(left.y-point.y))
    to.lerpVectors(point,right,(poolLevel-point.y)/(right.y-point.y))
    const x = offset+from.x*pixels, z = offset+from.z*pixels
    const dx = (to.x-from.x)*pixels, dz = (to.z-from.z)*pixels
    const inverse = 1/Math.max(.000001,dx*dx+dz*dz)
    const x0 = Math.max(0,Math.ceil(x+Math.min(0,dx)-reach))
    const x1 = Math.min(size-1,Math.floor(x+Math.max(0,dx)+reach))
    const z0 = Math.max(0,Math.ceil(z+Math.min(0,dz)-reach))
    const z1 = Math.min(size-1,Math.floor(z+Math.max(0,dz)+reach))
    for (let j=z0;j<=z1;j++) for (let i=x0;i<=x1;i++) {
      const t = THREE.MathUtils.clamp(((i-x)*dx+(j-z)*dz)*inverse,0,1)
      const distance = Math.sqrt((i-x-t*dx)**2+(j-z-t*dz)**2)
      const index = j*size+i
      if (distance < reach) map[index] = Math.max(map[index],255*(1-distance/reach))
    }
  }
  function intersect() {
    const p = a.y>poolLevel, q = b.y>poolLevel, r = c.y>poolLevel
    if (p!==q && p!==r) trace(a,b,c)
    else if (p!==q) trace(b,a,c)
    else if (p!==r) trace(c,a,b)
  }
  const face = wall.geometry.getAttribute('position')
  const index = wall.geometry.index!
  for (let i=0;i<index.count;i+=3) {
    a.fromBufferAttribute(face,index.getX(i))
    b.fromBufferAttribute(face,index.getX(i+1))
    c.fromBufferAttribute(face,index.getX(i+2))
    intersect()
  }
  const matrix = new THREE.Matrix4()
  const stone = rocks.geometry.getAttribute('position')
  for (let j=0;j<rocks.count;j++) {
    rocks.getMatrixAt(j,matrix)
    for (let i=0;i<stone.count;i+=3) {
      a.fromBufferAttribute(stone,i).applyMatrix4(matrix)
      b.fromBufferAttribute(stone,i+1).applyMatrix4(matrix)
      c.fromBufferAttribute(stone,i+2).applyMatrix4(matrix)
      intersect()
    }
  }
  const texture = new THREE.DataTexture(map,size,size,THREE.RedFormat)
  texture.generateMipmaps = true
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.magFilter = THREE.LinearFilter
  texture.needsUpdate = true
  return texture
}
