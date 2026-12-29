import * as THREE from 'three'
import { batch, gearMaterial } from './equipment'
import { grid } from './environment'
import type { RunPose } from './motion'
import { clamp, skiFloor, skiHeading, skiSlope, skiTail, skiTip } from './routes'

export const snowColumns = 36
export const ankleHeight = .141
export const stance = .176
export const poleLength = 1.205

// 每排雪面以弯曲的雪道中心为原点，三角形对角线与 gridIndex 一致。
export function snowSurface(slabs: THREE.BufferGeometry[]) {
  const fields = slabs.map(slab => {
    const points = slab.getAttribute('position')
    const start = -points.getZ(0)
    const end = -points.getZ(points.count-1)
    const rows = points.count/(snowColumns+1)-1
    return {points,start,end,rows}
  })
  return (x: number, d: number) => {
    for (const {points,start,end,rows} of fields) {
      if (d > end) continue
      if (d < start) break
      const row = (d-start)*rows/(end-start)
      const j = Math.min(rows-1,Math.floor(row))
      const v = row-j
      const k = j*(snowColumns+1)
      const left = (1-v)*points.getX(k) + v*points.getX(k+snowColumns+1)
      const col = clamp((x-left)*snowColumns/30,0,snowColumns)
      const i = Math.min(snowColumns-1,Math.floor(col))
      const u = col-i
      const a = k+i, b = a+snowColumns+1
      return u+v<=1 ? (1-u-v)*points.getY(a)+u*points.getY(a+1)+v*points.getY(b)
        : (u+v-1)*points.getY(b+1)+(1-u)*points.getY(b)+(1-v)*points.getY(a+1)
    }
    return -Infinity
  }
}

export type SnowSurface = ReturnType<typeof snowSurface>

// 板尾、腰部、前铲分段收窄。钢刃下沿同时用作贴雪支点。
const sections = [
  [-skiTail,.056,.053],[-.97,.068,.014],[-.86,.071,.002],[-.68,.067,0],[-.46,.062,0],
  [-.21,.057,0],[.07,.055,0],[.34,.057,0],[.57,.064,0],[.76,.074,.005],
  [.9,.081,.019],[1,.082,.046],[1.1,.074,.103],[1.17,.046,.153],[skiTip,.002,.166],
] as const

function skiPair() {
  const parts = batch()
  const supports: THREE.Vector3[] = []
  const { geometry, position } = grid(8,sections.length-1)
  const uv = new THREE.BufferAttribute(new Float32Array(position.count*2),2)
  const colors = new THREE.BufferAttribute(new Float32Array(position.count*3),3)
  for (const [j,[length,w,up]] of sections.entries()) {
    const y = up-ankleHeight-.014
    const h = .012+.017*Math.max(0,1-length*length)
    const cross = [[-w,y],[-w,y+.005],[-w+.004,y+h],[-w+.012,y+h],
      [w-.012,y+h],[w-.004,y+h],[w,y+.005],[w,y],[-w,y]]
    // 末边封底，顶面外缘保留两道深色包边。
    for (const [i,[x,height]] of cross.entries()) {
      const index = j*9+i
      position.setXYZ(index,x,height,-length)
      uv.setXY(index,i/8,j/(sections.length-1))
      const tint = i===0 || i===7 ? 0x88999c : i===3 || i===4 ?
        (j===1 || j===10 ? 0xffead0 : 0xf14918) : 0x122333
      const color = new THREE.Color(tint)
      colors.setXYZ(index,color.r,color.g,color.b)
    }
    for (const sign of [-1,1]) supports.push(new THREE.Vector3(sign*w,y,-length))
  }
  geometry.setAttribute('uv',uv)
  geometry.computeVertexNormals()
  parts.add(geometry,0xffffff)
  geometry.setAttribute('color',colors)
  // 固定器与鞋底对齐，前后卡扣留出抱板时的抓握区。
  parts.add(new THREE.BoxGeometry(.11,.014,.84).translate(0,.019-ankleHeight,-.033),0x102435)
  parts.add(new THREE.BoxGeometry(.108,.012,.318).translate(0,-.1095,-.07),0x617481)
  for (const end of [-.242,.104]) {
    parts.add(new THREE.BoxGeometry(.112,.048,.067).translate(0,-.092,end),0x152433)
    parts.add(new THREE.BoxGeometry(.092,.014,.048).translate(0,-.064,end),0xf55b1b)
    for (const side of [-1,1]) {
      parts.add(new THREE.BoxGeometry(.014,.047,.073).translate(side*.058,-.084,end),0xb3bdb9)
    }
  }
  const left = parts.mesh(gearMaterial({roughness:.39,metalness:.18,side:THREE.DoubleSide}))
  const right = left.clone()
  left.name = 'left-ski'
  right.name = 'right-ski'
  left.position.set(-stance,ankleHeight,0)
  right.position.set(stance,ankleHeight,0)
  const gear = new THREE.Group()
  gear.name = 'skis'
  gear.add(left,right)
  return {gear,left,right,supports}
}

export function skiContact(surface: SnowSurface) {
  const {gear,left,right,supports} = skiPair()
  const p = new THREE.Vector3()
  const q = new THREE.Quaternion()
  const across = new THREE.Vector3(1,0,0)
  const tip = new THREE.Vector3()
  // 立刃时内侧杖尖轻触坡面。手套、握把和杖尖作为一个整体绕腕关节摆动。
  function plantPole(wrist: THREE.Vector3, hand: THREE.Quaternion, pole: THREE.Mesh, side: number, load: number) {
    let target = 0
    for (let i=0;i<4;i++) {
      tip.set(.075*side,-.043,0).applyQuaternion(hand)
      tip.add(p.set(0,-poleLength,0).applyQuaternion(pole.quaternion))
      p.copy(tip).add(wrist).add(pole.parent!.position).applyQuaternion(gear.quaternion).add(gear.position)
      const gap = p.y-surface(p.x,-p.z)
      if (!Number.isFinite(gap)) return
      if (!i) target = THREE.MathUtils.lerp(Math.max(.004,gap),.004,load)
      if (Math.abs(gap-target)<.0004) return
      const correction = clamp((gap-target)/Math.max(.67,tip.z),-.11,.11)
      q.setFromAxisAngle(across,correction)
      hand.premultiply(q)
      pole.quaternion.premultiply(q)
    }
  }
  // 对当前转向和立刃角分别求左右板的最低支点，坡面倾斜时两脚仍保持各自接触。
  function height(ski: THREE.Mesh) {
    let y = -Infinity
    for (const support of supports) {
      p.copy(support).applyQuaternion(ski.quaternion).add(ski.position).applyQuaternion(gear.quaternion)
      y = Math.max(y,surface(gear.position.x+p.x,-p.z-gear.position.z)-p.y)
    }
    return y
  }
  function fit(run: RunPose, air: number) {
    const {x,meters:d,lean} = run
    const tilt = Math.atan(skiSlope(d))
    const flight = THREE.MathUtils.smoothstep(air,.03,.77)
    const yaw = -skiHeading(run.drift,run.speed,lean)-run.rotation*Math.PI/180
    const edge = -(.36+.19*run.effort)*lean*(1-flight)
    left.rotation.z = right.rotation.z = edge
    gear.position.set(x,run.y+.019,-d)
    gear.rotation.set(tilt,yaw,0,'XYZ')
    if (flight < 1) {
      const dx = -.72*Math.sin(yaw), dz = .72*Math.cos(yaw)*Math.cos(tilt)
      const fore = surface(x+dx,d+dz), aft = surface(x-dx,d-dz)
      const baseline = skiFloor(d)
      if (Number.isFinite(fore+aft)) {
        const trim = Math.atan((fore-aft-2*dz*skiSlope(d))*Math.cos(tilt)/1.44)
        gear.rotateX(trim*(1-flight))
      }
      q.copy(gear.quaternion)
      let bank = 0
      for (let i=0;i<5;i++) {
        gear.quaternion.copy(q)
        gear.rotateZ(bank*(1-flight))
        const l = height(left), r = height(right)
        if (!Number.isFinite(l+r)) break
        const heave = .5*(l+r)-baseline+.001
        gear.position.y = run.y+THREE.MathUtils.lerp(heave,.019,flight)
        if (Math.abs(r-l)<.00035 || flight>.7) break
        bank = clamp(bank+(r-l)*Math.cos(tilt)/(2*stance),-.45,.45)
      }
    }
    // 沿雪面法线转体，板头随抛物线先抬后收，镜头不跟着绕圈。
    if (flight) gear.rotateX(flight*(Math.atan2(run.vertical,run.speed)-tilt+.045))
    return edge
  }
  return {gear,fit,plantPole,surface,left,right}
}
