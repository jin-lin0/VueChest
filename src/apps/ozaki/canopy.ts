import * as THREE from 'three'
import { gearMaterial } from './equipment'
import { grid } from './environment'
import { riserMount } from './harness'
import { mesh } from './outdoors'
import { airfoilPoint, canopyPose, cols, ribs, rows } from './parachute'

// 同一组气室截面生成满张、左刹和右刹三种形态。后缘下偏，前缘保留进气口的厚度。
function airfoil(brake: number, folded = false) {
  const { geometry, position } = grid(cols,rows)
  const color = new THREE.BufferAttribute(new Float32Array(position.count*3),3)
  const tint = new THREE.Color()
  for (let j=0; j<=rows; j++) {
    for (let i=0; i<=cols; i++) {
      const k = j*(cols+1)+i
      const cell = Math.floor(Math.max(0,i-.5)/ribs)
      const { u, x, y, z, left, right, loft, billow, chord } = airfoilPoint(i,j)
      const pull = brake ? (brake<0 ? left : right) : 0
      position.setXYZ(k,x,y-.78*pull,z-.29*pull)
      if (folded) {
        // 卸载后两端向内收，气室仍保留不同宽度的褶皱。高度相对站稳后的髋部。
        const pleat = Math.sin(23*u+chord*4)+.52*Math.sin(41*u-5*chord)
        position.setXYZ(k,x*(.783-.18*u*u)+.073*pleat,
          Math.max(-.899,-.815+.12*loft+.059*billow+.071*pleat+.059*u*u),
          -4.46+1.72*chord+.85*u*u+.11*pleat)
      }
      tint.setHex(cell===6 || cell===2 || cell===10 ? 0xeee9d8 : cell<2 || cell>10 ? 0x162639 :
        cell===5 || cell===7 ? 0xffa716 : 0xe73b0b)
      tint.multiplyScalar((.68+.32*billow)*(j===0 || j===rows ? .39 : 1))
      color.setXYZ(k,tint.r,tint.g,tint.b)
    }
  }
  geometry.setAttribute('color',color)
  geometry.computeVertexNormals()
  return geometry
}

// 悬挂带、伞绳和操纵绳合成一次绘制。两端直接采样变形后的气室和肩腕关节。
function rigging(wing: THREE.Group) {
  const geometry = new THREE.BufferGeometry()
  const position = new THREE.BufferAttribute(new Float32Array(44*4*3),3).setUsage(THREE.DynamicDrawUsage)
  geometry.setAttribute('position',position)
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0,3,0),5.7)
  const indices = []
  for (let i=0;i<44;i++) {
    const k = i*4
    indices.push(k,k+1,k+2,k+1,k+3,k+2)
  }
  geometry.setIndex(indices)
  const material = new THREE.MeshStandardMaterial({ color:0xdad6ba, side:THREE.DoubleSide, roughness:.8, flatShading:true })
  const lines = mesh(wing,geometry,material,'suspension')
  lines.frustumCulled = false
  const axis = new THREE.Vector3(), w = new THREE.Vector3(), v = new THREE.Vector3()
  let cursor = 0
  function segment(a: THREE.Vector3, b: THREE.Vector3, width: number) {
    axis.subVectors(b,a)
    if (axis.lengthSq()<1e-8) return
    axis.normalize()
    w.set(-axis.y,axis.x,0).normalize().multiplyScalar(width)
    for (let i=0; i<4; i++) {
      v.copy(i<2 ? a : b).addScaledVector(w,i%2 ? 1 : -1)
      position.setXYZ(cursor++,v.x,v.y,v.z)
    }
  }
  function finish() {
    position.needsUpdate = true
    geometry.setDrawRange(0,cursor/4*6)
    cursor = 0
  }
  return { segment, finish }
}

export function canopy(root: THREE.Group, hands: { side: number; grip: THREE.Vector3 }[]) {
  const wing = new THREE.Group()
  wing.name = 'canopy'
  root.add(wing)
  const surface = airfoil(0)
  const shapes = [airfoil(-1),airfoil(1),airfoil(0,true)]
  for (const attr of ['position','normal'] as const) {
    surface.morphAttributes[attr] = shapes.map(shape => shape.getAttribute(attr))
  }
  const sail = mesh(wing,surface,gearMaterial({side:THREE.DoubleSide,roughness:.68}),'ram-air')
  const lines = rigging(wing)
  const anchor = new THREE.Vector3(), riser = new THREE.Vector3(), knot = new THREE.Vector3()
  const end = new THREE.Vector3()
  const slack = new THREE.Vector3(), frame = new THREE.Quaternion(), bank = new THREE.Euler()
  function cord(start: THREE.Vector3, width: number, fold: number) {
    if (fold > 0) {
      slack.lerpVectors(start,end,.59)
      slack.y = Math.max(-.87,slack.y-1.18*fold)
      lines.segment(start,slack,width)
      lines.segment(slack,end,width)
    } else lines.segment(start,end,width)
  }

  return (amount: number, turn: number, flare: number, front: number, groundedFor: number,
    chest: THREE.Vector3, torso: THREE.Quaternion) => {
    wing.visible = amount > .17
    if (!wing.visible) return
    const pose = canopyPose(amount,turn,flare,front)
    const { span, stretch } = pose
    const fold = THREE.MathUtils.smoothstep(groundedFor,.07,1.59)
    // 伞包沿相对气流向上抽出，人体随后被提起。伞翼只随航向偏转，不跟着躯干翻起。
    frame.copy(root.quaternion).invert()
    sail.position.set(pose.x,pose.y,pose.z-1.12*Math.sin(fold*Math.PI))
      .applyQuaternion(frame)
    sail.quaternion.setFromEuler(bank.set(pose.pitch*(1-fold),root.rotation.y,pose.bank,'YXZ'))
      .premultiply(frame)
    sail.scale.set(span,stretch,pose.depth)
    sail.morphTargetInfluences![0] = (1-fold)*pose.left
    sail.morphTargetInfluences![1] = (1-fold)*pose.right
    sail.morphTargetInfluences![2] = fold
    sail.updateMatrix()
    for (const {side,grip} of hands) {
      riserMount(anchor,side).applyQuaternion(torso).add(chest)
      // 起初绳束从背包两侧放出。拉直后提带朝伞翼绷紧，最后才把操纵绳交到掌心。
      riser.set(side*.162,.345,.219).applyQuaternion(torso).add(chest)
      slack.set(side*.235,1.2,-.03).applyQuaternion(frame)
      riser.lerp(slack,stretch)
      // 制动绳穿过手中拉环，四组前后吊点分担升力。
      riser.lerp(grip,front).lerp(slack.set(side*.22,.33,-.34),THREE.MathUtils.smoothstep(groundedFor,0,.68))
      lines.segment(anchor,riser,.017)
      knot.lerpVectors(riser,grip,THREE.MathUtils.smoothstep(amount,.54,.96))
      lines.segment(riser,knot,.009)
      for (let j=0;j<4;j++) {
        const col = cols/2+side*(3+j*11)
        for (let span=0;span<2;span++) {
          sail.getVertexPosition((span ? 16 : 21)*(cols+1)+col,end).applyMatrix4(sail.matrix)
          cord(riser,.006,fold)
        }
      }
      for (const col of [24,36]) {
        sail.getVertexPosition(12*(cols+1)+cols/2+side*col,end).applyMatrix4(sail.matrix)
        cord(knot,.007,fold)
      }
    }
    lines.finish()
  }
}
