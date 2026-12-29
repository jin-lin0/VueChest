import * as THREE from 'three'
import { batch, gearMaterial } from './equipment'
import { grid } from './environment'
import type { SetPiece } from './outdoors'

const webbing = 0x14202b, piping = 0x405164, alloy = 0xa2acaa, amber = 0xf58f17
const { smoothstep, lerp } = THREE.MathUtils
type Point = [number,number,number]

// 加厚的织带沿中心线弯曲。宽度方向投到截面的法平面，翻过肩顶时不会扭成圆绳。
function strap(path: Point[], width: number, thickness: number, across: Point) {
  const curve = new THREE.CatmullRomCurve3(path.map(p => new THREE.Vector3(...p)))
  const section = [[-1,0],[-.97,.82],[-.84,1],[.84,1],[.97,.82],[1,0],[.96,-1],[-.96,-1],[-1,0]]
  const n = path.length*3
  const { geometry,position } = grid(section.length-1,n)
  const uv = new THREE.BufferAttribute(new Float32Array(position.count*2),2)
  const normal = new THREE.Vector3(), lateral = new THREE.Vector3(...across)
  const length = curve.getLength()
  for (let i=0;i<=n;i++) {
    const center = curve.getPointAt(i/n), dir = curve.getTangentAt(i/n)
    normal.crossVectors(dir,lateral).normalize()
    lateral.crossVectors(normal,dir).normalize()
    for (const [j,[u,v]] of section.entries()) {
      const p = center.clone().addScaledVector(lateral,u*width*.5).addScaledVector(normal,v*thickness*.5)
      const k = i*section.length+j
      position.setXYZ(k,p.x,p.y,p.z)
      uv.setXY(k,u*width*2,i/n*length*3)
    }
  }
  geometry.setAttribute('uv',uv)
  geometry.computeVertexNormals()
  return geometry
}

// 主伞组提带在肩部织带上方接出。局部坐标与背带的金属环共用。
export function riserMount(p: THREE.Vector3, side: number) {
  return p.set(.127*side,.48,.009)
}

function shoulderStraps(spine: THREE.Bone, material: THREE.Material) {
  const parts = batch()
  for (const s of [-1,1]) {
    const mount = riserMount(new THREE.Vector3(),s)
    const path: Point[] = [
      [.145*s,.028,-.062],[.126*s,.131,-.089],[.114*s,.216,-.11],
      [.111*s,.32,-.153],[.113*s,.36,-.144],[.114*s,.401,-.098],[.115*s,.424,-.086],
      [.12*s,.464,-.052],mount.toArray(),[.133*s,.459,.064],[.13*s,.423,.107],[.116*s,.333,.16],
    ]
    parts.add(strap(path,.058,.018,[1,0,0]),webbing)
    parts.add(strap(path.slice(2,10),.037,.021,[1,0,0]),piping)
    parts.add(new THREE.TorusGeometry(.018,.004,6,16).rotateY(Math.PI/2).translate(...mount.toArray()),alloy)
    // 双横档穿带调节扣，织带从中间穿过。
    for (const x of [-1,1]) {
      parts.add(new THREE.BoxGeometry(.006,.042,.01).translate(.114*s+x*.031,.217,-.123),alloy)
    }
    for (const y of [-1,0,1]) {
      parts.add(new THREE.BoxGeometry(.066,.006,.011).translate(.114*s,.217+.018*y,-.124-.006*y),alloy)
    }
    parts.add(strap([[.145*s,.03,-.062],[.168*s,.052,0],[.142*s,.082,.098],[.107*s,.087,.154]],
      .063,.011,[0,1,0]),webbing)
  }
  parts.add(strap([[-.115,.294,-.151],[-.059,.288,-.155],[0,.286,-.155],
    [.059,.288,-.155],[.115,.294,-.151]],.028,.007,[0,1,0]),webbing)
  parts.add(new THREE.BoxGeometry(.055,.039,.018).translate(0,.286,-.161),webbing)
  parts.add(new THREE.BoxGeometry(.029,.022,.021).translate(0,.286,-.162),amber)
  const straps = parts.mesh(material)
  straps.name = 'harness'
  spine.add(straps)
}

// 鼓起的裁片、包边和收紧带都在同一个包体截面上取样。两侧包边转到背板处收口。
function container(ski: boolean, lowPower: boolean, material: THREE.Material) {
  const parts = batch()
  const columns = lowPower ? 32 : 48
  const rows = lowPower ? 24 : 36
  function surface(p: THREE.Vector3, u: number, t: number, lift: number) {
    const a = u*Math.PI/2, s = Math.sin(a), c = Math.cos(a)
    const cap = Math.sqrt(Math.max(.0001,1-Math.abs(2*t-1)**8))
    const edge = Math.exp(-(((t-.6)*41)**2))
    const width = (.163-.018*t+.005*Math.sin(3.6*t))*cap
    const radius = (.094+.012*Math.sin(5.3*t)-.012*edge)*cap
    const seam = .003*Math.cos(6*a)+.0016*Math.sin(t*51+3*a)
    p.set((width*(1+.24*c*c)+lift)*s,.445*t-.019,
      .169+(.009*t)+(radius*(1+.36*s*s)+lift+seam)*c)
  }
  function panel(tint: number, w: number, h: number, start: number, end: number,
    left: (t: number)=>number, right: (t: number)=>number, depth: number) {
    const { geometry,position } = grid(w,h)
    const uv = new THREE.BufferAttribute(new Float32Array(position.count*2),2)
    const p = new THREE.Vector3()
    for (let j=0;j<=h;j++) {
      const t = lerp(start,end,j/h)
      const a = left(t), b = right(t)
      for (let i=0; i<=w; i++) {
        const k = (w+1)*j+i
        const u = lerp(a,b,i/w)
        surface(p,u,t,depth)
        position.setXYZ(k,p.x,p.y,p.z)
        uv.setXY(k,u*.35,t*1.4)
      }
    }
    geometry.setAttribute('uv',uv)
    geometry.computeVertexNormals()
    parts.add(geometry,tint)
  }
  panel(0x1c2b3d,columns,rows,0,1,()=>-2,()=>2,0)
  for (const s of [-1,1]) {
    const flap = (t: number) => s*(.035+Math.abs(Math.min(.61,t)-.34)*1.38)
    const trim = (t: number) => s*(.52+.043*Math.sin(t*4))
    panel(ski ? 0xb63512 : 0x3a5368,8,rows,.093,.916,flap,trim,.004)
    panel(piping,2,rows,.09,.92,trim,t=>trim(t)+s*.037,.006)
    panel(0xc8d2ce,2,12,.13,.56,flap,t=>flap(t)+s*.023,.006)
    // 两道横向带沿侧面回到背板，末端有独立锁舌。
    for (const y of [.21,.71]) {
      panel(webbing,16,4,y,y+.051,()=>s*.38,()=>s*1.47,.0085)
      panel(0x637583,4,4,y-.009,y+.06,()=>s*.526,()=>s*.63,.013)
      panel(webbing,3,3,y,y+.051,()=>s*.546,()=>s*.61,.015)
    }
  }
  panel(ski ? 0xd84811 : 0x597085,12,10,.607,.923,t=>-.11-(t-.607),t=>.11+(t-.607),.009)
  panel(amber,4,8,.295,.386,()=>-.046,()=>.046,.011)
  const pack = parts.mesh(material)
  pack.name = ski ? 'ski-pack' : 'parachute-pack'
  return pack
}

export function harness(ctx: SetPiece, spine: THREE.Bone) {
  const material = gearMaterial({
    roughness: .77, normalMap: ctx.maps.rubber, normalScale: new THREE.Vector2(.14,.14), side: THREE.DoubleSide,
  })
  shoulderStraps(spine,material)
  const pack = container(ctx.stage===5,ctx.lowPower,material)
  spine.add(pack)
  if (ctx.stage!==1 && ctx.stage!==2) return

  // 抽出主伞后下仓卸压，靠背面和上方备伞仓不动。缝线与裁片一起变形，阴影使用相同的目标。
  const rest = pack.geometry
  const flat = rest.clone()
  const p = flat.getAttribute('position')
  for (let i=0;i<p.count;i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i)
    const loose = (1-smoothstep(y,.19,.265))*smoothstep(y,-.018,.022)
    const folds = .006*Math.sin(66*x+25*y)+.003*Math.sin(118*y-38*x)
    p.setZ(i,z-loose*(Math.max(0,z-.152)*.82+folds*smoothstep(z,.15,.21)))
  }
  flat.computeVertexNormals()
  rest.morphAttributes.position = [p]
  rest.morphAttributes.normal = [flat.getAttribute('normal')]
  pack.updateMorphTargets()
  return (open: number) => {
    pack.morphTargetInfluences![0] = smoothstep(open,.175,.345)
  }
}
