import * as THREE from 'three'
import { bladeCurve, guardOffset } from './costume'
import { saturate } from './geometry'

// This clock only runs after the deciding hit. Never advance the combat state
// to animate the follow-through (especially in the middle of a multi-hit move).
export const FINALE_DURATION = 2.12
export const phase = (time: number, start: number, end: number) => {
  const t = saturate((time - start) / (end - start))
  return t * t * (3 - 2 * t)
}

export function fallPose(time: number) {
  const buckle = phase(time, .06, .53)
  const fall = saturate((time - .29) / .64)
  const drop = fall * fall
  const bounce = Math.sin(Math.PI * phase(time, .93, 1.16))
  return {
    buckle,
    fall,
    lean: -.31 + .46 * buckle - 1.57 * drop + .09 * bounce,
    sink: .36 * buckle + .37 * drop - .038 * bounce - .048*Math.sin(Math.PI*fall),
    slide: .28 * phase(time, .06, .95),
  }
}

// Both long props pivot at their attachment. Raise the end around the
// horizontal axis perpendicular to it, keeping the grip fixed to the wrist.
export function groundContact(length: number) {
  const tip = new THREE.Vector3(), axis = new THREE.Vector3()
  const tilt = new THREE.Quaternion()
  return (prop: THREE.Mesh, up: THREE.Vector3, height: number, guard: number) => {
    tip.set(0,bladeCurve,length+guard).applyQuaternion(prop.quaternion)
    const y = up.dot(tip)
    const clearance = .065 - height - up.dot(prop.position)
    if (y >= clearance) return
    const radius = tip.length()
    const angle = Math.asin(Math.min(1,clearance/radius)) - Math.asin(Math.max(-1,y/radius))
    axis.crossVectors(tip,up).normalize()
    prop.quaternion.premultiply(tilt.setFromAxisAngle(axis,angle))
  }
}

// The left hand brings the mouth out to meet the tip. During insertion the
// right wrist follows the tangent of the curved blade at that point.
export function sheathing(sheath: THREE.Mesh, length: number) {
  const target = new THREE.Vector3()
  const rotation = new THREE.Euler(0,0,0,'YXZ')
  return (time: number, hand: THREE.Vector3, sword: THREE.Vector3) => {
    const reach = phase(time, .43, 1.06)
    const align = phase(time, .56, 1.06)
    const slide = phase(time, 1.06, 1.78)
    const open = reach * (1 - slide)
    const draw = open * Math.min(.9, 1.37 / length)
    const pivot = reach * (1 - phase(slide, .69, 1))
    sheath.position.set(.305+.51*open, .075+.17*open, .13+.11*reach-.11*slide)
    sheath.rotation.set(.22-.17*pivot, 2.81-1.24*pivot, 0, 'YXZ')
    if (align > 0) {
      rotation.copy(sheath.rotation)
      rotation.x += Math.atan(2*bladeCurve*draw / length)
      target.set(0, bladeCurve*draw*draw, guardOffset+length*draw)
        .applyEuler(rotation).negate().add(sheath.position)
      hand.lerp(target, align)
      sword.lerp(target.set(rotation.x,rotation.y,0), align)
    }
    return phase(time,.31,.76)
  }
}
