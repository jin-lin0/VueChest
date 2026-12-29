import * as THREE from 'three'
import { athleteBody } from './athlete'
import type { RunPose } from './motion'
import type { SetPiece } from './outdoors'
import { diveTwist } from './routes'

const { smoothstep } = THREE.MathUtils

// 半周收臂、半周展臂，每段两端各用五分之一行程起速和制动。
function armSweep(degrees: number) {
  const t = Math.min(degrees,360-degrees)/180
  if (t < .2) return 3.125*t*t
  if (t > .8) return 1-3.125*(1-t)**2
  return 1.25*t-.125
}

// 起跳、抱膝、展体和入水后的第一次划臂共用一副骨架。所有目标都在髋部坐标系内求解。
export function diver(ctx: SetPiece) {
  const { root, hips, spine, head, limbs, model } = athleteBody(ctx)
  const wrist = new THREE.Quaternion(), roll = new THREE.Quaternion()
  const target = new THREE.Vector3(), pole = new THREE.Vector3(), axis = new THREE.Vector3()
  const chest = new THREE.Vector3(), torso = new THREE.Quaternion()
  const center = new THREE.Vector3(), part = new THREE.Vector3()
  const euler = new THREE.Euler()

  // 按各肢段占体重的比例估计质心，支撑期结束后让质心沿抛物线前进。
  // 关节已经在髋部坐标系内求出，直接取各段内分点，无需再遍历蒙皮。
  function segment(a: THREE.Vector3,b: THREE.Vector3, fraction: number, weight: number) {
    center.addScaledVector(part.lerpVectors(a,b,fraction),weight)
  }

  function pose(run: RunPose, time: number, age: number, altitude: number) {
    const launch = smoothstep(run.seconds,0,.18)
    const gather = smoothstep(run.seconds,.1,.51)
    const open = smoothstep(-Math.log(Math.max(.1,1-run.pitch))/5,0,.406)
    const tuck = gather*(1-open)
    const ready = (1-launch)*(.92+.08*Math.sin(time*3.1))
    const steer = run.lean*(1-open*.83)*(1-run.seal)
    const pull = smoothstep(age,.54,1.45)
    const kick = smoothstep(age,.87,1.49)-smoothstep(age,1.49,2.06)
    const seal = smoothstep(run.seal,0,1)*(1-smoothstep(age,.33,.68))
    // 先错开两掌再内收，入水划臂前按相反顺序解开。
    const stagger = smoothstep(seal,0,.55)
    const overlap = smoothstep(seal,.46,1)
    const lead = run.twistSpeed/diveTwist.rate
    const draw = armSweep(Math.abs(run.twist))
    const bend = .27*ready+.72*tuck-.11*Math.sin(pull*Math.PI)+.09*kick
    hips.rotation.set(0,-.025*steer-.093*lead,0)
    torso.setFromEuler(euler.set(-bend,-.086*steer+.12*lead,-.063*steer-.07*lead,'ZXY'))
    spine.quaternion.copy(hips.quaternion).invert().multiply(torso)
    chest.copy(spine.position).applyQuaternion(hips.quaternion)
    head.rotation.set(.21*ready-.27*tuck+.2*pull-.12*seal,-.22*steer+.24*lead,0)
    const neck = target.copy(head.position).applyQuaternion(torso).add(chest)
    center.set(0,.125,-.012).applyQuaternion(head.quaternion).applyQuaternion(torso).add(neck).multiplyScalar(.081)
    segment(hips.position,neck,.38,.497)
    for (const {side:s,arm,leg} of limbs) {
      const reach = .859-.59*tuck-.102*ready
      target.set(s*(.104-.031*open-.015*seal+.017*kick),-reach+.16*kick,
        .008+.03*tuck-.034*ready+.345*kick-.084*Math.sin(Math.PI*pull))
      pole.set(.06*s,0,-1)
      leg.solve(hips.position,hips.quaternion,target,pole)
      const point = (-.98+.34*tuck-.08*seal+.27*kick)*launch
      leg.orient(wrist.setFromEuler(euler.set(point,0,0)))

      // 先沿小腿握紧，放手时绕过膝盖从前方上举，避免腕部穿过胸口、肘部翻面。
      target.copy(leg.joint).lerp(leg.reach,.35)
      target.x += s*.127
      target.y += .082
      target.lerp(axis.set(s*.689,.225+.26*launch,.084-.21*launch),1-gather)
      target.lerp(axis.set(s*(.07-.024*overlap),1.012,-.072+s*.041*stagger),open)
      const arc = Math.sin(open*Math.PI)
      target.z -= .447*arc
      target.x += s*(.137*arc+.012*smoothstep(open,0,.014)*(1-smoothstep(open,.014,.13)))
      // 一侧手臂划向髋部，另一侧维持上举，制动时反向展开。轨迹随转角走，左右镜像。
      const stroke = s*run.twist > 0 ? draw : 0
      const outward = Math.sin(stroke*Math.PI)
      const across = Math.sin(3.18*stroke-.21)+Math.sin(.21)
      const down = Math.cos(.21)-Math.cos(3.18*stroke-.21)
      target.x += s*(.548*across+.035*(draw-stroke))
      target.y -= .548*down
      target.z += .047*stroke-.054*outward
      // 划水从双臂外展开始，前臂向下压，最后贴腿滑行。
      const sweep = Math.sin(pull*Math.PI)
      target.x += s*(.42*sweep+.20*pull)
      target.y -= 1.12*pull
      target.z += -.297*sweep+.056*pull
      pole.set(s*(.69+.63*arc),.05-.36*open,.84-.38*open)
      arm.solve(chest,torso,target,pole)

      axis.copy(leg.joint).sub(leg.reach).normalize()
      axis.x -= s*.129
      axis.y -= .84*tuck
      axis.lerp(pole.set(s,.12,-.18),1-gather)
      axis.lerp(pole.set(-s*(.09+.21*overlap),1,-.06),open)
      axis.x += s*(across-.11*stroke)
      axis.y -= down
      axis.z -= arc*.97+.68*sweep
      axis.y -= 2*pull
      axis.x += s*(.79*sweep+.04*pull)
      wrist.setFromUnitVectors(pole.set(s,0,0),axis.normalize())
      wrist.multiply(roll.setFromAxisAngle(pole,s*Math.PI*.5*(tuck+stagger)))
      arm.orient(wrist)
      segment(leg.start,leg.joint,.433,.1)
      segment(leg.joint,leg.reach,.433,.0465)
      segment(arm.start,arm.joint,.436,.028)
      segment(arm.joint,arm.reach,.43,.016)
      center.addScaledVector(leg.reach,.0145).addScaledVector(arm.reach,.006)
    }
    const free = smoothstep(run.seconds,.08,.32)
    const lift = .094*Math.sin(Math.PI*Math.min(1,run.seconds/.51))*(1-free)
    root.position.set(run.x,altitude+.949-.102*ready+lift+.105*free,-run.y+.238*(1-launch))
    root.position.addScaledVector(center.applyQuaternion(root.quaternion),-free)
  }

  // 只在接近水面时采样指尖。用实际变形后的网格决定接触点和水花中心。
  const skin = model.getObjectByName('suit') as THREE.SkinnedMesh
  const rest = skin.geometry.getAttribute('position')
  const tips: number[] = []
  for (let i=0;i<rest.count;i++) if (Math.abs(rest.getX(i))>.92) tips.push(i)
  const point = new THREE.Vector3()
  function contact(level: (x: number,z: number,time: number) => number, hit: THREE.Vector3, time: number) {
    root.updateMatrixWorld(true)
    let gap = Infinity
    for (const index of tips) {
      skin.getVertexPosition(index,point).applyMatrix4(skin.matrixWorld)
      const height = level(point.x,point.z,time)
      if (point.y-height < gap) {
        gap = point.y-height
        hit.set(point.x,height,point.z)
      }
    }
    return gap
  }
  return { root, pose, contact }
}
