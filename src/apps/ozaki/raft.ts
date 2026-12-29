import * as THREE from 'three'
import { clamp, rapids } from './course'
import { grid } from './environment'
import { batch, gearMaterial, loft } from './equipment'
import type { RunPose } from './motion'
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
  geometry.computeVertexNormals()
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

function makePaddle(material: THREE.Material) {
  const paddle = batch()
  paddle.add(loft([[-0.99, 0.0165, 0.0165], [0.99, 0.0165, 0.0165]]), 0x242a2e)
  for (const s of [-1, 1]) {
    const side = (part: THREE.BufferGeometry) => part.rotateY(s < 0 ? Math.PI : 0)
    const blade = loft([[0.87, 0.017, 0.018], [0.99, 0.049, 0.018, 0.008],
      [1.15, 0.081, 0.012, 0.014, 0.004], [1.29, 0.091, 0.008, 0.018, 0.013],
      [1.36, 0.078, 0.007, 0.026, 0.021], [1.395, 0.041, 0.005, 0.036, 0.025],
      [1.4, 0.001, 0.002, 0.036, 0.026]])
    paddle.add(side(blade), 0xe27b10)
    paddle.add(side(loft([[0.78, 0.017, 0.017], [0.80, 0.038, 0.038], [0.805, 0.016, 0.016]])), 0x171b1d)
    paddle.add(side(loft([[0.81, 0.017, 0.017], [0.846, 0.017, 0.017]])), 0xc7c5b6)

    // 握桨时四指包住碳纤维杆，拇指从掌心内侧扣回。
    const glove = loft([[0.332, 0.019, 0.026, 0.008, 0.02], [0.35, 0.039, 0.045, 0.01, 0.022],
      [0.411, 0.044, 0.052, 0.01, 0.023], [0.442, 0.031, 0.039, 0.005, 0.016],
      [0.451, 0.012, 0.019, 0.004, 0.016]])
    paddle.add(glove.translate((s - 1) * 0.39, 0, 0), 0x1c252b)
    for (let i = 0; i < 4; i++) {
      const x = s * (0.35 + i * 0.025)
      const y = 0.044 - 0.003 * Math.abs(i - 1)
      const pad = new THREE.SphereGeometry(1,10,7).scale(.011,.009,.023)
      paddle.add(pad.rotateX(.45).translate(x,y+.002,.027),0x3e5159)
      paddle.cord([[x,y,.042],[x,.035,.058],[x-.002*s,.015,.069]],.0015,0x85897e)
      paddle.cord([[x, 0.023, 0.051], [x, y, 0.003], [x, y - 0.016, -0.022],
        [x, -0.002, -0.029], [x, -0.019, -0.015]], 0.0128, 0x30383b)
    }
    paddle.cord([[s * 0.37, 0, 0.048], [s * 0.332, -0.01, 0.024],
      [s * 0.323, -0.024, -0.003], [s * 0.343, -0.021, -0.019]], 0.017, 0x252a2b)
  }
  return paddle.mesh(material)
}

export class Raft {
  readonly root: THREE.Group
  readonly supports: THREE.Vector3[] = []
  private readonly paddle: THREE.Mesh
  private readonly arms: ReturnType<typeof paddlingArm>[]
  readonly blade = new THREE.Vector4(0, 0, 0, 0)
  private readonly tip = new THREE.Vector3()
  private readonly throat = new THREE.Vector3()

  constructor(rubber: THREE.Texture) {
    const fabric = gearMaterial({ roughness: 0.47 })
    this.root = hull(rubber, fabric, this.supports)
    this.paddle = makePaddle(gearMaterial({
      roughness: .35, normalMap: rubber, normalScale: new THREE.Vector2(.15,.15),
    }))
    this.paddle.name = 'paddle'
    const cloth = sleeve(rubber)
    this.arms = [-1,1].map(side => paddlingArm(side,cloth))
    this.root.add(this.paddle, ...this.arms.map(a => a.skin))
  }

  // 用下侧桨叶的刃口和桨根与当地浪面求交。w 表示有效浸深，水花和泡沫共享同一接触点。
  private immersion(tilt: number, time: number) {
    const { tip, throat, blade, root, paddle } = this
    blade.w = 0
    if (Math.abs(tilt) < .42) return
    const side = Math.sign(tilt)
    tip.set(side*1.36,-.05,side*.021).applyQuaternion(paddle.quaternion).add(paddle.position)
      .applyQuaternion(root.quaternion).add(root.position)
    const below = swell(tip.x,-tip.z,time)-tip.y
    if (below <= 0) return
    throat.set(side*.93,0,0).applyQuaternion(paddle.quaternion).add(paddle.position)
      .applyQuaternion(root.quaternion).add(root.position)
    const above = throat.y-swell(throat.x,-throat.z,time)
    tip.lerp(throat,below/(below+Math.max(0,above)))
    blade.set(tip.x,swell(tip.x,-tip.z,time),tip.z,THREE.MathUtils.smoothstep(below,0,.16))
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
    // 桨叶先向前探入，再向髋部拉回。下桨时将握点移过气囊内缘。
    this.paddle.position.set(tilt*.355, .68 + Math.max(-.022,lift) + .066*tilt**2 + .096*brace, -.46-.065*sweep)
    this.paddle.rotation.set(.09*tilt,.45*sweep,-.68*tilt,'YXZ')
    for (const arm of this.arms) arm.pose(this.paddle,tilt,sweep,brace)
    this.immersion(tilt,time)
  }
}
