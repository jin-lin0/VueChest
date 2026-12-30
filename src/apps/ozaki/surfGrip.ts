import * as THREE from 'three'

// 手臂求解和指腹贴板共用握点与掌心方向，抓紧时虎口贴住板沿。
export const railWrist = new THREE.Vector3(-.332,.142,-.046)
export const railRoll = 1.43

export function surfGrip(skin: THREE.SkinnedMesh, lowPower: boolean) {
  const source = skin.geometry
  const geometry = skin.geometry = source.clone()
  const rest = source.getAttribute('position'), normal = source.getAttribute('normal')
  const p = geometry.getAttribute('position') as THREE.BufferAttribute
  const n = geometry.getAttribute('normal')
  const packed = n instanceof THREE.InterleavedBufferAttribute ? n.data : n
  const stride = packed instanceof THREE.InterleavedBuffer ? packed.stride : packed.itemSize
  const smooth = THREE.MathUtils.smoothstep
  const wrist = new THREE.Vector3(-.77,.45,0)
  const turn = new THREE.Matrix4().makeRotationZ(railRoll).setPosition(railWrist)
  const inverse = turn.clone().invert()
  const zAxis = new THREE.Vector3(0,0,1)
  const targets: { i: number, point: THREE.Vector3, axis: THREE.Vector3 }[] = []
  // 先在板面坐标把四指绕过圆边，拇指从上方抵住。低面数板沿的弦稍向内收。
  const outside = lowPower ? .3076 : .3081
  for (let i=0; i<rest.count; i++) {
    const x = -rest.getX(i)
    if (x<=.806) continue
    const y = rest.getY(i), z = rest.getZ(i)
    const thumb = smooth(-z,.044,.061)*(1-smooth(x,.873,.886))
    const curl = smooth(x,.806,.894)*(1-thumb)
    const angle = Math.max(0,x-.89)/.048
    const radius = .048+y-.435+.0205*smooth(x,.88,.94)
    const point = new THREE.Vector3().fromBufferAttribute(rest,i).sub(wrist).applyMatrix4(turn)
    point.x += curl*(-outside-.014*z+.048-radius*Math.cos(angle)-point.x)+.002*thumb
    point.y += curl*(.024-radius*Math.sin(angle)+Math.max(0,.89-x)-point.y)
    point.applyMatrix4(inverse).add(wrist)
    const axis = new THREE.Vector3().fromBufferAttribute(normal,i)
    axis.applyAxisAngle(zAxis,curl*(Math.PI/2-railRoll+angle))
    targets.push({ i, point, axis })
  }
  const start = targets[0].i, length = targets[targets.length-1].i-start+1
  const v = new THREE.Vector3()
  let previous = 0
  return (crouch: number) => {
    const grip = smooth(crouch,.4,.98)
    if (grip===previous) return
    previous = grip
    for (const { i, point, axis } of targets) {
      v.fromBufferAttribute(rest,i).lerp(point,grip)
      p.setXYZ(i,v.x,v.y,v.z)
      v.fromBufferAttribute(normal,i).lerp(axis,grip)
      n.setXYZ(i,v.x,v.y,v.z)
    }
    p.addUpdateRange(3*start,3*length)
    packed.addUpdateRange(stride*start,stride*length)
    p.needsUpdate = packed.needsUpdate = true
  }
}
