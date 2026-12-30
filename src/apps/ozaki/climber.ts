import * as THREE from 'three'
import { climbingFingers } from './climbingHand'
import { batch, gearMaterial, loft } from './equipment'
import { bindSleeve, type sleeve } from './paddler'
import type { SetPiece } from './outdoors'

const graphite = 0x202b36, seam = 0xc9390d
const axis = new THREE.Vector3(1,0,0)

export function climbingArm(ctx: SetPiece, side: number, cloth: ReturnType<typeof sleeve>) {
  const parts = batch()
  parts.add(loft([[-.083,.031,.026],[-.048,.036,.027],[-.018,.045,.026],[.004,.048,.026],[.025,.049,.022],
    [.052,.043,.018],[.059,.037,.012]],24).rotateZ(Math.PI/2),graphite)
  parts.add(new THREE.SphereGeometry(1,16,10).scale(.037,.035,.009).translate(0,-.002,.02),0x394350)
  for (let i=0;i<4;i++) {
    const x = side*(i-1.5)*.022
    parts.add(loft([[.025,.012,.016],[.05,.012,.014],[.057,.011,.013]],12)
      .rotateZ(Math.PI/2).translate(x,0,0),graphite)
    parts.add(new THREE.SphereGeometry(.01,10,8).scale(1,1.44,.74).translate(x,.031,.018),0x565f63)
    parts.cord([[x*.59,-.03,.024],[x*.87,.006,.029],[x,.029,.024]],.0016,0x91816e)
  }
  parts.cord([[-side*.021,-.024,.004],[-side*.044,-.002,-.004],[-side*.058,.019,-.006]],.017,graphite)
  for (const h of [-.063,-.044]) parts.add(new THREE.CylinderGeometry(.039,.039,.011,20).translate(0,h,0),seam)
  const material = gearMaterial({roughness:.75,normalMap:ctx.maps.rubber,normalScale:new THREE.Vector2(.16,.16)})
  const palm = parts.mesh(material)
  // 承重时手背绷紧，沿指根的加强筋凸起，掌心与指腹的位置保持不动。
  const taut = palm.geometry.clone()
  const p = taut.getAttribute('position')
  for (let i=0;i<p.count;i++) {
    const back = THREE.MathUtils.smoothstep(p.getZ(i),.014,.027)
    const knuckle = THREE.MathUtils.smoothstep(p.getY(i),-.044,.008)
    p.setZ(i,p.getZ(i)+.003*back*knuckle)
  }
  taut.computeVertexNormals()
  for (const attr of ['position','normal'] as const) {
    palm.geometry.morphAttributes[attr] = [taut.getAttribute(attr)]
  }
  palm.updateMorphTargets()
  const name = side===1 ? 'right' : 'left'
  palm.name = name+'-glove'
  const tips = climbingFingers(side,ctx.lowPower)
  tips.name = name+'-fingers'
  palm.add(tips)
  const { skin, wrist: cuff, elbow: joint, biceps } = bindSleeve(cloth)
  skin.name = name+'-forearm'
  biceps.name = name+'-upper-arm'
  for (const piece of [palm,tips,skin]) piece.layers.enable(2)
  const contact = new THREE.Vector3()
  ctx.uniforms[side < 0 ? 'uLeft' : 'uRight'] = { value: contact }
  ctx.scene.add(palm,skin)
  const length = joint.position.x
  const rotate = new THREE.Quaternion()
  const direction = new THREE.Vector3(), bend = new THREE.Vector3()
  const palmAxis = new THREE.Vector3()
  const shoulderTurn = new THREE.Vector3()
  const forward = new THREE.Vector3(0,0,1), plane = new THREE.Quaternion()
  return (shoulder: THREE.Vector3, target: THREE.Vector3, hold: number, press: number, cross: number, free: boolean, turn: number, tilt: number, load: number) => {
    const grip = hold*(1-press)
    palm.position.copy(target)
    palm.rotation.set(THREE.MathUtils.lerp(-.31*(1-grip),-Math.PI/2,press),
      -side*.14*(1-grip)*(1-press),tilt*grip-side*(.09+.16*press)*(1-grip))
    contact.set(0,.048,-.018).applyQuaternion(palm.quaternion).add(target)
    palm.morphTargetInfluences![0] = grip*(.48+.52*load)+press
    const pose = tips.morphTargetInfluences!
    const locked = THREE.MathUtils.smoothstep(hold,.44,1)
    pose[0] = (1-press)*(1-locked)*THREE.MathUtils.smoothstep(hold,0,.44)
    pose[1] = (1-press)*locked
    pose[2] = press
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
    const pull = grip*load
    direction.x -= side*.086*pull
    direction.z += .061*pull
    direction.normalize()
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
