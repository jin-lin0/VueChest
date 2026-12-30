import * as THREE from 'three'
import { clamp, rapids } from './course'
import { grid } from './environment'
import { batch, gearMaterial, loft, smoothRings } from './equipment'
import type { RunPose } from './motion'
import { addGrips, shaftRadius } from './paddleGrip'
import { paddlingArm, sleeve } from './paddler'
import { swell } from './river'

type Point = [number, number, number]
type Section = [x: number, radiusY: number, radiusZ: number, height?: number, offset?: number]

function collar(supports: THREE.Vector3[]) {
  const path = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.62, 0.17, 0.95), new THREE.Vector3(0.62, 0.17, -0.8),
    new THREE.Vector3(0.54, 0.24, -1.32), new THREE.Vector3(0.31, 0.30, -1.60),
    new THREE.Vector3(0, 0.32, -1.67), new THREE.Vector3(-0.31, 0.30, -1.60),
    new THREE.Vector3(-0.54, 0.24, -1.32), new THREE.Vector3(-0.62, 0.17, -0.8),
    new THREE.Vector3(-0.62, 0.17, 0.95), new THREE.Vector3(-0.45, 0.23, 1.46),
    new THREE.Vector3(0, 0.27, 1.62), new THREE.Vector3(0.45, 0.23, 1.46),
  ], true)
  const rings = 120
  const sides = 32
  const { geometry, position } = grid(sides, rings)
  const uv = new THREE.BufferAttribute(new Float32Array(position.count * 2), 2)
  const colors = new THREE.BufferAttribute(new Float32Array(position.count * 3), 3)
  const color = new THREE.Color()
  const point = new THREE.Vector3()
  const tangent = new THREE.Vector3()
  for (let row = 0; row <= rings; row++) {
    const t = row / rings
    path.getPointAt(t, point)
    path.getTangentAt(t, tangent)
    tangent.setY(0).normalize()
    const nose = clamp((-point.z - 0.75) / 0.9, 0, 1)
    const seam = row % 12 === 0
    const r = 0.217 + nose * 0.023 + (seam ? 0.003 : 0)
    for (let col = 0; col <= sides; col++) {
      const i = row * (sides + 1) + col
      const angle = -2 * Math.PI * col / sides
      const out = Math.cos(angle)
      const up = Math.sin(angle)
      position.setXYZ(i, point.x - tangent.z * r * out, point.y + r * up, point.z + tangent.x * r * out)
      if (row % 2 === 0 && row < rings && (col === 5 || col === 8 || col === 11)) {
        supports.push(new THREE.Vector3().fromBufferAttribute(position, i))
      }
      uv.setXY(i, t, col / sides)
      const guard = up < -0.24 || (out > 0.96 && up < 0.22)
      color.setHex(guard ? 0x20282a : nose > 0.97 ? 0xad3019 : 0xe44517)
      color.multiplyScalar((seam ? 0.63 : 1) * (0.58 + 0.42 * up))
      colors.setXYZ(i, color.r, color.g, color.b)
    }
  }
  geometry.setAttribute('uv', uv)
  geometry.setAttribute('color', colors)
  smoothRings(geometry,sides,true)
  return geometry
}

function hull(normalMap: THREE.Texture, equipment: THREE.Material, supports: THREE.Vector3[]) {
  const boat = new THREE.Group()
  const skin = gearMaterial({
    normalMap, normalScale: new THREE.Vector2(0.7, 0.7), roughness: 0.31,
  })
  boat.add(new THREE.Mesh(collar(supports), skin))

  const fittings = batch()
  const steel = batch()
  const charcoal = 0x1a2126
  const sand = 0xc5b08a
  const ribProfile: Section[] = [[-1.42, 0.012, 0.052], [-1.18, 0.064, 0.067], [1.28, 0.064, 0.067]]
  for (let i = -3; i <= 3; i++) {
    const rib = loft(ribProfile)
    fittings.add(rib.rotateY(-Math.PI / 2).translate(i * 0.123, 0.088, 0), i % 2 ? 0x333d40 : 0x2d383b)
    if (i % 3 === 0) {
      const [tip, front, back] = ribProfile.map(([z, radius]) => new THREE.Vector3(i * 0.123, 0.088 - radius, z))
      supports.push(tip)
      for (let j = 0; j <= 8; j++) supports.push(front.clone().lerp(back, j / 8))
    }
  }
  for (const s of [-1, 1]) {
    // 绳环穿过补强片，救生绳在固定点之间自然下垂。
    const tie: Point[] = []
    for (const [x, y, z] of [[0.62, 0.39, -0.55], [0.565, 0.456, -1.23], [0.30, 0.534, -1.60]]) {
      const px = x * s
      const patch = new THREE.SphereGeometry(1, 20, 8).scale(0.09, 0.014, 0.071)
      fittings.add(patch.rotateX(0.14).translate(px, y, z), charcoal)
      const loop = new THREE.TorusGeometry(0.035, 0.005, 6, 16).scale(1, 0.83, 1)
      steel.add(loop.rotateY(-s * 0.45).translate(px, y + 0.025, z), 0xb7bbb6)
      tie.push([px, y + 0.014, z])
    }
    fittings.cord([tie[0], [0.615 * s, 0.412, -0.88], tie[1], [s * 0.481, 0.499, -1.435], tie[2]], 0.009, sand)
    fittings.cord([tie[0], [s * 0.32, 0.32, -0.91], [-s * 0.32, 0.37, -1.10], [-s * 0.565, 0.46, -1.23]], 0.008, charcoal)
    fittings.cord([tie[2], [s * 0.18, 0.566, -1.64], [0, 0.572, -1.66]], 0.009, sand)
    fittings.cord([[s * 0.139, 0.55, -1.65], [s * 0.113, 0.616, -1.65], [0, 0.622, -1.65]], 0.018, charcoal)
    fittings.cord([[s * 0.585, 0.25, -0.2], [s * 0.57, 0.31, -1.07], [s * 0.33, 0.44, -1.51]], 0.014, 0x852d1c)
  }
  const bag = loft([[-0.32, 0.05, 0.1], [-0.29, 0.139, 0.17], [-0.21, 0.143, 0.19],
    [0.14, 0.15, 0.19], [0.28, 0.145, 0.16], [0.31, 0.03, 0.13]])
  fittings.add(bag.translate(0, 0.245, -1.085), 0x905225)
  for (const x of [-0.186, 0.186]) {
    const strap = loft([[x - 0.022, 0.154, 0.194], [x + 0.022, 0.154, 0.194]])
    fittings.add(strap.translate(0, 0.245, -1.085), charcoal)
  }
  boat.add(fittings.mesh(equipment), steel.mesh(gearMaterial({ metalness: 0.58, roughness: 0.24 })))
  return boat
}

const bladeProfile: Section[] = [
  [.87,.017,.018], [.99,.049,.018,.008], [1.15,.081,.012,.014,.004],
  [1.29,.091,.008,.018,.013], [1.36,.078,.007,.026,.021],
  [1.395,.041,.005,.036,.025], [1.4,.001,.002,.036,.026],
]
const bladeEdge = bladeProfile.map(([x,r,,y=0,z=0])=>new THREE.Vector3(x,y-r,z))

function makePaddle(material: THREE.Material, lowPower: boolean) {
  const paddle = batch()
  paddle.add(loft([[-.99, shaftRadius, shaftRadius], [.99, shaftRadius, shaftRadius]],24), 0x242a2e)
  for (const s of [-1, 1]) {
    const side = (part: THREE.BufferGeometry) => part.rotateY(s < 0 ? Math.PI : 0)
    paddle.add(side(loft(bladeProfile)), 0xe27b10)
    paddle.add(side(loft([[0.78, 0.017, 0.017], [0.80, 0.038, 0.038], [0.805, 0.016, 0.016]])), 0x171b1d)
    paddle.add(side(loft([[0.81, 0.017, 0.017], [0.846, 0.017, 0.017]])), 0xc7c5b6)
  }
  const mesh = paddle.mesh(material)
  addGrips(mesh,lowPower)
  return mesh
}

export class Raft {
  readonly root: THREE.Group
  readonly supports: THREE.Vector3[] = []
  private readonly paddle: THREE.Mesh
  private readonly arms: ReturnType<typeof paddlingArm>[]
  readonly blade = new THREE.Vector4(0, 0, 0, 0)
  private readonly axis = new THREE.Quaternion()
  private readonly center = new THREE.Vector3()
  private readonly edge = new THREE.Vector3()
  private readonly wet = new THREE.Vector3()
  private readonly dry = new THREE.Vector3()

  constructor(rubber: THREE.Texture, lowPower = false) {
    const fabric = gearMaterial({ roughness: 0.47 })
    this.root = hull(rubber, fabric, this.supports)
    this.paddle = makePaddle(gearMaterial({
      roughness: .35, normalMap: rubber, normalScale: new THREE.Vector2(.15,.15),
    }),lowPower)
    this.paddle.name = 'paddle'
    const cloth = sleeve(rubber)
    this.arms = [-1,1].map(side => paddlingArm(side,cloth))
    this.root.add(this.paddle, ...this.arms.map(a => a.skin))
  }

  // 按艇的实际横摇选下侧桨叶。从桨根沿网格下缘找入水段，浸深取整片桨刃的最大值。
  private immersion(time: number) {
    const { axis, center, edge, wet, dry, blade, root, paddle } = this
    axis.multiplyQuaternions(root.quaternion,paddle.quaternion)
    center.copy(paddle.position).applyQuaternion(root.quaternion).add(root.position)
    const side = edge.set(1,0,0).applyQuaternion(axis).y>0 ? -1 : 1
    let depth = 0, below = 0, above = -1
    for (const p of bladeEdge) {
      edge.set(side*p.x,p.y,side*p.z).applyQuaternion(axis).add(center)
      const d = swell(edge.x,-edge.z,time)-edge.y
      if (depth===0) {
        if (d>0) {
          wet.copy(edge)
          below = d
        } else {
          dry.copy(edge)
          above = -d
        }
      }
      depth = Math.max(depth,d)
    }
    if (depth===0) {
      blade.set(0,0,0,0)
      return 0
    }
    // 整片桨叶浸没时，交点会移到桨杆上。用同一段上的浪高修正斜浪中的线性估算。
    if (above<0) {
      dry.set(side*.46,-shaftRadius,0).applyQuaternion(axis).add(center)
      above = Math.max(0,dry.y-swell(dry.x,-dry.z,time))
    }
    const pressure = THREE.MathUtils.smoothstep(depth,0,.16)
    for (let i=0; i<4; i++) {
      edge.lerpVectors(wet,dry,below/(below+above))
      const level = swell(edge.x,-edge.z,time)
      const d = level-edge.y
      blade.set(edge.x,level,edge.z,pressure)
      if (Math.abs(d)<.0001) break
      if (d>0) {
        wet.copy(edge)
        below = d
      } else {
        dry.copy(edge)
        above = -d
      }
    }
    return side
  }

  update(run: RunPose, reducedMotion: boolean, time: number) {
    const phase = run.meters * .218 + run.seconds * 1.92
    const stroke = Math.sin(phase)
    const pull = Math.cos(phase)
    const age = run.seconds-run.braceAt
    const press = THREE.MathUtils.smoothstep(age,0,.16)*(1-THREE.MathUtils.smoothstep(age,.38,.68))
    const brace = THREE.MathUtils.smoothstep(run.pitch,0,1)*(1-press)
    const drive = (1-press)*(1-brace)
    const effort = clamp(run.speed / 12, 0, 1) * (.16 + .84 * Math.max(run.effort, Math.abs(run.lean))) * drive
    const tilt = clamp(stroke * effort + run.lean * .38 * drive + press*run.braceSide, -1, 1)
    const lift = reducedMotion ? 0 : rapids(run.meters) * .042 * pull
    const sweep = effort * pull
    // 下侧桨叶先向前探入，再向髋部拉回。换侧时前探量也要反向，避免一侧推得过远。
    this.paddle.position.set(tilt*.355, .68 + Math.max(-.022,lift) + .066*tilt**2 + .096*brace, -.46-.025*tilt*sweep)
    this.paddle.rotation.set(.04*tilt**2,.36*sweep,-.68*tilt,'YXZ')
    const side = this.immersion(time)
    const grip = this.paddle.morphTargetInfluences!
    const driveLoad = .18*effort+.26*press
    const resistance = this.blade.w*(1-driveLoad)
    grip[0] = driveLoad+resistance*(side<0 ? 1 : .46)
    grip[1] = driveLoad+resistance*(side>0 ? 1 : .46)
    for (const arm of this.arms) arm.pose(this.paddle,tilt,sweep,brace)
  }
}
