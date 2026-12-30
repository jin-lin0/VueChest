import * as THREE from 'three'
import { gearMaterial, loft, smoothRings } from './equipment'

const forearm = .301
const upper = .351

// 一整条干衣袖管。腕封、束带和肘部都是同一个表面，沿臂长给肘部辅助骨渐变权重。
export function sleeve(rubber: THREE.Texture, climbing = false) {
  const rings = [
    [-.028,.022,.024],[-.009,.034,.033],[.014,.039,.035],[.039,.041,.039],
    [.043,.046,.044],[.048,.047,.046],[.065,.048,.047],[.068,.044,.042],
    [.073,.048,.047],[.076,.048,.047],[.079,.045,.044],[.088,.048,.049],
    [.095,.059,.054],[.103,.052,.051],[.115,.063,.058],[.138,.065,.059],
    [.145,.061,.057],[.165,.068,.064],[.201,.073,.067],[.229,.072,.069],
    [.245,.067,.065],[.257,.075,.068],[.271,.069,.067],[.288,.078,.073],
    [forearm,.08,.075],[.322,.075,.072],[.344,.08,.077],[.355,.075,.073],
    [.381,.083,.078],[.414,.08,.076],[.48,.091,.085],[.56,.097,.093],
    [.63,.098,.094],[.675,.084,.079],[.7,.002,.002],
  ] as [number,number,number][]
  const sides = 24
  const geometry = loft(rings, sides)
  const p = geometry.getAttribute('position'), uv = geometry.getAttribute('uv')
  const color = new THREE.BufferAttribute(new Float32Array(p.count * 3), 3)
  const joints = new THREE.Uint16BufferAttribute(new Uint16Array(p.count * 4), 4)
  const weights = new THREE.Float32BufferAttribute(new Float32Array(p.count * 4), 4)
  const dye = new THREE.Color()
  for (let i=0; i<p.count; i++) {
    const x = p.getX(i), a = uv.getY(i)*Math.PI*2
    const fold = THREE.MathUtils.smoothstep(x,.084,.128)
    p.setX(i, x + fold*(.006*Math.sin(2*a+18*x)+.004*Math.sin(4*a-29*x)))
    const seam = Math.cos(2*a) > .94
    if (climbing) {
      const facing = Math.sin(a)
      const patch = Math.abs(a-Math.PI*1.5)<.96 && x>.24 && x<.36
      const seamLine = Math.abs(facing-.52)<.08
      dye.setHex(x<.043 ? 0x16222c : x<.068 ? 0x313944 : x<.073 ? 0xe8ce99 :
        x<.084 ? 0x1b2530 : seamLine ? 0x852b14 : patch ? 0x31363a : 0xcb3b12)
      // 斜纹收口在弯肘内侧压紧，肘外侧保留整块耐磨布。
      const wrinkle = Math.sin(155*x+2.7*Math.cos(a+.83)+1.5*Math.sin(6*a))
      const gathers = fold*(.45+.55*facing*facing)
      const tuck = 1+.054*wrinkle*gathers
      p.setXYZ(i,p.getX(i),p.getY(i)*tuck,p.getZ(i)*tuck)
      dye.multiplyScalar(1+gathers*(.14*wrinkle-.14))
    } else dye.setHex(x < .043 ? 0x14202a : x < .068 ? 0xe19c34 : x < .073 ? 0x191f23 :
      x < .079 ? 0xd9d6bd : seam || (x > .24 && x < .36 && p.getY(i) > .04) ? 0x17262e : 0x265058)
    dye.multiplyScalar(.87 + fold*(.11*Math.sin(83*x+a)+.08*Math.sin(6*a-17*x)))
    color.setXYZ(i,dye.r,dye.g,dye.b)
    uv.setX(i,x*.88)
    const blend = THREE.MathUtils.smoothstep(Math.abs(x-forearm),0,.077)
    joints.setXYZW(i, x < forearm ? 0 : 2,1,0,0)
    weights.setXYZW(i,blend,1-blend,0,0)
  }
  geometry.setAttribute('color',color)
  geometry.setAttribute('skinIndex',joints)
  geometry.setAttribute('skinWeight',weights)
  smoothRings(geometry,sides)
  const material = gearMaterial({roughness:climbing ? .83 : .53,normalMap:rubber,normalScale:new THREE.Vector2().setScalar(climbing ? .13 : .32)})
  return { geometry, material }
}

export function bindSleeve(cloth: ReturnType<typeof sleeve>) {
  const skin = new THREE.SkinnedMesh(cloth.geometry, cloth.material)
  skin.frustumCulled = false
  const wrist = new THREE.Bone(), elbow = new THREE.Bone(), biceps = new THREE.Bone()
  elbow.position.x = biceps.position.x = forearm
  skin.add(wrist,elbow,biceps)
  skin.bind(new THREE.Skeleton([wrist,elbow,biceps]))
  return { skin, wrist, elbow, biceps }
}

export function paddlingArm(side: number, cloth: ReturnType<typeof sleeve>) {
  const { skin, wrist, elbow, biceps } = bindSleeve(cloth)
  skin.name = side < 0 ? 'left-sleeve' : 'right-sleeve'
  const shoulder = new THREE.Vector3(), along = new THREE.Vector3(), bend = new THREE.Vector3()
  const axis = new THREE.Vector3(), normal = new THREE.Vector3(), basis = new THREE.Matrix4()
  function orient(bone: THREE.Bone, start: THREE.Vector3, end: THREE.Vector3) {
    axis.subVectors(end,start).normalize()
    bend.crossVectors(normal,axis)
    bone.quaternion.setFromRotationMatrix(basis.makeBasis(axis,bend,normal))
  }

  // 身体随换桨转肩，腕关节始终锁在握点后方。用腕肩距离解肘位，两侧共用袖管但独立屈肘。
  function pose(paddle: THREE.Mesh, tilt: number, sweep: number, brace: number) {
    bend.set(0,-.01,.064).applyQuaternion(paddle.quaternion)
    const hand = wrist.position.set(.39*side,0,0).applyQuaternion(paddle.quaternion).add(bend).add(paddle.position)
    const raised = THREE.MathUtils.smoothstep(-side*tilt,0,1)
    shoulder.set(.205*side+.17*tilt,.95-.13*side*tilt-.05*brace,-.042-.095*side*sweep+.05*raised)
    along.subVectors(shoulder,hand)
    const d = along.length()
    along.normalize()
    // 沿掌根方向托住上侧手腕，留出外展量让前臂绕过气囊。
    bend.normalize().multiplyScalar(2.45).add(axis.set(side*.92,-.78,.28))
    bend.addScaledVector(along,-bend.dot(along)).normalize()
    normal.crossVectors(along,bend)
    const h = (forearm**2-upper**2+d*d)/(2*d)
    const joint = elbow.position.copy(hand).addScaledVector(along,h)
      .addScaledVector(bend,Math.sqrt(Math.max(0,forearm**2-h*h)))
    biceps.position.copy(joint)
    orient(wrist,hand,joint)
    orient(biceps,joint,shoulder)
    elbow.quaternion.slerpQuaternions(wrist.quaternion,biceps.quaternion,.5)
  }
  return { skin, pose }
}
