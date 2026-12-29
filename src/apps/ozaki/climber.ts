import * as THREE from 'three'
import { grid } from './environment'
import { batch, gearMaterial, loft } from './equipment'
import { bindSleeve, type sleeve } from './paddler'
import type { SetPiece } from './outdoors'

const graphite = 0x202b36, seam = 0xc9390d
const axis = new THREE.Vector3(1,0,0)

// 指根、两道指节和指腹的截面。张手和扣住岩沿共用拓扑，阴影也使用相同的变形。
function fingers(side: number, curled: boolean) {
  const segments = 12
  const parts = batch()
  for (let f=0; f<4; f++) {
    const x = side*(f-1.5)*.022
    const length = [.98,1.04,1,.85][f]
    const radius = [.011,.0115,.0106,.0095][f]
    const profile = [[0,1.04],[.16,1.07],[.31,.89],[.39,1.02],[.46,.94],[.64,.82],
      [.69,.88],[.74,.81],[.87,.82],[.92,.74],[.98,.48],[1,.08]]
    const {position,geometry} = grid(segments,profile.length-1)
    const uv = new THREE.BufferAttribute(new Float32Array(position.count*2),2)
    // 各指按指长、指腹厚度分别绕过岩脊。短小指更早弯曲，抓紧时四指一起承重。
    let y = curled ? [.04085,.03925,.0399,.0446][f] : .04
    let z = curled && f===3 ? -.0023 : 0
    for (const [j,[u,r]] of profile.entries()) {
      const bend = curled ? .12 + 1.22*THREE.MathUtils.smoothstep(u,.21,.56)
        + 1.23*THREE.MathUtils.smoothstep(u,.59,.89) : .04 + .48*u
      const step = j ? (u-profile[j-1][0])*.1*length : 0
      y += step*Math.cos(bend)
      z -= step*Math.sin(bend)
      for (let i=0; i<=segments; i++) {
        const a = i/segments*Math.PI*2, k = j*(segments+1)+i
        const depth = radius*r*Math.sin(a)
        position.setXYZ(k, x*(1+u*(curled ? .035 : .27))-radius*r*Math.cos(a),
          y+depth*Math.sin(bend), z+depth*Math.cos(bend))
        uv.setXY(k,u,i/segments)
      }
    }
    geometry.setAttribute('uv',uv)
    geometry.computeVertexNormals()
    parts.add(geometry,0xe0ac88)
  }
  const hand = parts.mesh(gearMaterial({roughness:.83}))
  const color = hand.geometry.getAttribute('color')
  const uv = hand.geometry.getAttribute('uv')
  const chalk = new THREE.Color(0xf8ead4)
  const flesh = new THREE.Color(0xbc7b55)
  const tone = new THREE.Color()
  for (let i=0; i<color.count; i++) {
    const t = uv.getX(i)
    const around = uv.getY(i)*2*Math.PI
    const nail = THREE.MathUtils.smoothstep(t,.77,.92)*THREE.MathUtils.smoothstep(Math.sin(around),.36,.86)
    const crease = Math.min(Math.abs(t-.31),Math.abs(t-.64))
    const powder = THREE.MathUtils.smoothstep(t,.19,.96)*(.63+.16*Math.sin(i*16)-.18*Math.sin(around))
    tone.copy(flesh).lerp(chalk,powder+.4*nail)
      .multiplyScalar(.82+.18*THREE.MathUtils.smoothstep(crease,0,.048))
    color.setXYZ(i,tone.r,tone.g,tone.b)
  }
  return hand
}

export function climbingArm(ctx: SetPiece, side: number, cloth: ReturnType<typeof sleeve>) {
  const parts = batch()
  parts.add(loft([[-.083,.031,.026],[-.048,.036,.027],[-.018,.045,.026],[.025,.049,.022],
    [.052,.043,.018],[.059,.037,.012]],24).rotateZ(Math.PI/2),graphite)
  parts.add(new THREE.SphereGeometry(1,16,10).scale(.037,.035,.009).translate(0,-.002,.02),0x394350)
  for (let i=0;i<4;i++) {
    const x = side*(i-1.5)*.022
    parts.add(loft([[.025,.012,.016],[.061,.012,.014],[.068,.011,.013]],12)
      .rotateZ(Math.PI/2).translate(x,0,0),graphite)
    parts.add(new THREE.SphereGeometry(.01,10,8).scale(1,1.44,.74).translate(x,.031,.018),0x565f63)
    parts.cord([[x*.59,-.03,.024],[x*.87,.006,.029],[x,.029,.024]],.0016,0x91816e)
  }
  parts.cord([[-side*.021,-.024,.004],[-side*.045,.001,-.006],[-side*.064,.023,-.019]],.017,graphite)
  parts.add(new THREE.SphereGeometry(1,12,8).scale(.014,.029,.013)
    .rotateX(-.69).translate(-side*.065,.034,-.029),0xd6a583)
  for (const h of [-.063,-.044]) parts.add(new THREE.CylinderGeometry(.039,.039,.011,20).translate(0,h,0),seam)
  const material = gearMaterial({roughness:.75,normalMap:ctx.maps.rubber,normalScale:new THREE.Vector2(.16,.16)})
  const palm = parts.mesh(material)
  // 掌撑时拇指外展，扣岩沿时收至食指旁，指腹顶在岩沿正面。
  const pinch = palm.geometry.clone()
  const p = pinch.getAttribute('position')
  for (let i=0;i<p.count;i++) {
    const splay = THREE.MathUtils.smoothstep(-side*p.getX(i),.037,.051)
    const fold = splay*THREE.MathUtils.smoothstep(p.getY(i),-.01,.04)
    p.setXYZ(i,p.getX(i)+side*.01*fold,p.getY(i),p.getZ(i)+.031*fold)
  }
  pinch.computeVertexNormals()
  for (const attr of ['position','normal'] as const) {
    palm.geometry.morphAttributes[attr] = [pinch.getAttribute(attr)]
  }
  pinch.dispose()
  palm.updateMorphTargets()
  const name = side===1 ? 'right' : 'left'
  palm.name = name+'-glove'
  const tips = fingers(side,false)
  const bent = fingers(side,true)
  for (const attr of ['position','normal'] as const) {
    tips.geometry.morphAttributes[attr] = [bent.geometry.getAttribute(attr)]
  }
  bent.material.dispose()
  bent.geometry.dispose()
  tips.updateMorphTargets()
  tips.name = name+'-fingers'
  palm.add(tips)
  const { skin, wrist: cuff, elbow: joint, biceps } = bindSleeve(cloth)
  skin.name = name+'-forearm'
  biceps.name = name+'-upper-arm'
  for (const piece of [palm,tips,skin]) piece.layers.enable(2)
  ctx.uniforms[side < 0 ? 'uLeft' : 'uRight'] = { value: palm.position }
  ctx.scene.add(palm,skin)
  const length = joint.position.x
  const rotate = new THREE.Quaternion()
  const direction = new THREE.Vector3(), bend = new THREE.Vector3()
  const palmAxis = new THREE.Vector3()
  const shoulderTurn = new THREE.Vector3()
  const forward = new THREE.Vector3(0,0,1), plane = new THREE.Quaternion()
  return (shoulder: THREE.Vector3, target: THREE.Vector3, hold: number, press: number, cross: number, free: boolean, turn: number) => {
    const grip = hold*(1-press)
    palm.position.copy(target)
    palm.rotation.set(THREE.MathUtils.lerp(-.31*(1-grip),-1.79,press),
      -side*.14*(1-grip)*(1-press),-side*(.09+.16*press)*(1-grip))
    palm.morphTargetInfluences![0] = grip
    tips.morphTargetInfluences![0] = grip
    const wrist = cuff.position.set(0,-.063,0).applyQuaternion(palm.quaternion).add(target)
    direction.copy(shoulder).sub(wrist)
    const span = Math.max(.08,direction.length())
    const reach = span < .53 ? span : .53 + .104*Math.tanh((span-.53)/.104)
    direction.normalize()
    // 将初始屈肘平面转到腕肩轴。直接投影固定向量会在它与腕肩轴平行时翻转。
    plane.setFromUnitVectors(forward,direction)
    const loose = THREE.MathUtils.smoothstep(1-hold,0,.57)*(1-press)
    bend.set(side*(.64+.18*loose),-.8+.11*loose,0).applyQuaternion(plane)
    bend.z += loose*.23
    bend.addScaledVector(direction,-bend.dot(direction)).normalize()
    const along = (length**2-.335**2+reach**2)/(2*reach)
    const elbow = joint.position.copy(wrist).addScaledVector(direction,along)
      .addScaledVector(bend,Math.sqrt(length**2-along**2))
    bend.set(side*.46,-.8,.37).normalize()
    direction.copy(elbow).sub(wrist).normalize().lerp(bend,loose*.73)
    // 交叉抓握时支撑肘内收，卸力侧先向外转肩。两臂分别从岩面侧与身体侧通过。
    if (free) bend.set(-side*.07,-.34,.28)
    else bend.set(-side*.41,-.44,.15)
    direction.lerp(bend,cross*.94).normalize()
    // 翻上崖沿时手掌固定，身体向前经过手腕。肘先留在掌根后方，再随松手前移。
    palmAxis.set(0,-1,0).applyQuaternion(palm.quaternion)
    const extension = .43-direction.dot(palmAxis)
    if (extension > -.1) {
      const flex = extension < .1 ? (extension+.1)**2/.4 : extension
      direction.addScaledVector(palmAxis,flex)
    }
    elbow.copy(wrist).addScaledVector(direction.normalize(),length)
    // 肩部随肘部前移。上臂沿前臂的屈肘平面旋转，避免独立求朝向时袖口突然翻面。
    biceps.position.copy(elbow)
    bend.subVectors(shoulder,elbow)
    bend.y -= .16*grip
    bend.z = .13 + .5*(bend.z+Math.hypot(bend.z,.09))
    bend.normalize()
    if (turn) {
      if (free) shoulderTurn.set(side,-.64,.41)
      else shoulderTurn.set(side*.68,-.51,.39)
      bend.lerp(shoulderTurn,turn).normalize()
    }
    cuff.quaternion.setFromUnitVectors(axis,direction)
    biceps.quaternion.copy(rotate.setFromUnitVectors(direction,bend)).multiply(cuff.quaternion)
    joint.quaternion.slerpQuaternions(cuff.quaternion,biceps.quaternion,.5)
  }
}
