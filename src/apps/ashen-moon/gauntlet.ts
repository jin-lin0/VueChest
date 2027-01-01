import * as THREE from 'three'
import { paint } from './finish'
import { Carving, TAU, type Point } from './geometry'

const leather = paint(0x241d29,'leather')
const brass = paint(0xe2aa57,'gold')
const seam = paint(0x753024,'cord')
const { lerp, smoothstep, clamp } = THREE.MathUtils
const gripZ = -.126

// Both palms are built around the handle's Z axis. The thumb is on the
// guard side of the fist. Open the fingers around the wider, oval scabbard.
export function gauntlet(b: Carving, enemy: boolean, side: number, open = false) {
  const plate = enemy ? 0x602831 : 0x344961
  const rim = enemy ? 0xa76649 : 0x8594a8
  const width = open ? .034 : .024, depth = open ? (enemy ? .085 : .065) : .024
  const palm = (x:number,y:number,z:number):Point => [side*(x+width),y,z]
  const finger = (angle:number,z:number,r:number):Point =>
    [side*(width+r)*Math.cos(angle),-(depth+r)*Math.sin(angle),z]

  // The pad of the palm and the overlapping plates on the back of the hand.
  const top = depth+.006
  b.loft([[-top-.004,0,0,side*(width+.016),-.006],
    [-top,.012,.044,side*(width+.016),-.006],
    [-top*.51,.024,.057,side*(width+.021),-.003],
    [top*.36,.023,.055,side*(width+.021),0],
    [top,.012,.043,side*(width+.016),.005],
    [top+.004,0,0,side*(width+.016),.005]],leather,12)
  for (let i=0;i<2;i++) {
    const y = (.07-i*.77)*top
    const a=palm(.041,y,-.054), c=palm(.041,y,.051)
    const d=palm(.034,y+.84*top,.044), e=palm(.034,y+.84*top,-.047)
    const peak=palm(.053,y+.32*top,0)
    b.tri(a,c,peak,plate)
    b.tri(c,d,peak,rim)
    b.tri(d,e,peak,plate)
    b.tri(e,a,peak,rim)
    b.quad(a,c,palm(.043,y+.004,.051),palm(.043,y+.004,-.054),i?rim:brass)
  }
  b.ornament(()=>{
    b.rod(palm(.048,.16*top,0),palm(.057,.16*top,0),.022,brass,.016,6)
    b.rod(palm(.057,.16*top,0),palm(.061,.16*top,0),.012,seam,.008,4)
  })

  // Closed, tapered finger pads with narrower folds between the phalanges.
  // The thumb crosses the other way and overlaps the index finger.
  for (let i=0;i<5;i++) {
    const thumb = i===4
    const radius = [.012,.013,.014,.0135,.018][i]
    const z = [-.04,-.014,.013,.041,.048][i]
    const arc = thumb ? [-.12,-.57,-1,-1.36,-1.78,-2.05] :
      [.38,.81,1.24,1.72,2.12,2.62,3.12,3.58,3.96-(3-i)*.14]
    const section = (j:number, u:number, v:number):Point => {
      const t = j/(arc.length-1)
      const angle = arc[j]*(open ? 1-.14*t : 1)
      const fold = j===arc.length-1 ? .65 : j===3 || j===6 ? .84 : 1
      const size = radius*fold
      const height = z + (thumb ? -.034*t : .004*Math.sin(arc[j]+i*.38))
      const r = radius + (thumb ? .006*t : 0)
      return finger(angle,height+v*size,r+u*size)
    }
    const rings = arc.map((_,j)=>Array.from({length:8},(_,k)=>
      section(j,Math.cos(k*TAU/8),Math.sin(k*TAU/8))))
    b.sweep(rings,leather)
    // Keep the knuckle guards even at the lowest detail level. Only the
    // gold binding and the small distal scales disappear in the reflection.
    function scale(j:number, color:number) {
      const a=section(j,.63,-.81), c=section(j+1,.63,-.71)
      const d=section(j+1,.63,.71), e=section(j,.63,.81)
      const p=section(j,1.32,0), q=section(j+1,1.29,0)
      b.quad(a,c,q,p,color)
      b.quad(p,q,d,e,color)
      b.tri(c,d,q,rim)
      if (j===0 || j===4) b.tri(a,p,e,rim)
    }
    scale(0,plate)
    scale(1,plate)
    b.ornament(()=>{
      scale(2,i===3 ? brass : rim)
      if (!thumb) scale(4,plate)
    })
  }
}

// Only the support hand changes shape. Blend the two fitted poses on the
// CPU so shadows, reflections and the dash afterimage see the same fingers.
export function supportHand(enemy: boolean, armor: THREE.ShaderMaterial) {
  const closed = new Carving(), relaxed = new Carving()
  gauntlet(closed,enemy,1)
  gauntlet(relaxed,enemy,1,true)
  const mesh = closed.mesh(armor,'deforming')
  const shape = relaxed.geometry()
  const channels = ['position','normal'].map(name=>{
    const attr = mesh.geometry.getAttribute(name) as THREE.BufferAttribute
    attr.setUsage(THREE.DynamicDrawUsage)
    return {attr, start:attr.array.slice(), end:shape.getAttribute(name).array}
  })
  mesh.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(),.16)
  let last = 0
  function open(amount:number) {
    if (last===amount) return
    last=amount
    for (const {attr,start,end} of channels) {
      for (let j=0;j<start.length;j++) attr.array[j]=start[j]+(end[j]-start[j])*amount
      attr.needsUpdate=true
    }
  }

  const rotation=new THREE.Quaternion(), turn=new THREE.Quaternion(), inverse=new THREE.Quaternion()
  const alongHilt=new THREE.Vector3(0,0,1), target=new THREE.Vector3(), toward=new THREE.Vector3()
  const faceMouth=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),Math.PI)

  // Start at the swinging arm's free position and meet the props after the
  // blade has pivoted for a clash or the scabbard has cleared the ground.
  function fit(shoulder:THREE.Vector3, weapon:THREE.Mesh, hold:number, sheath:THREE.Mesh, grip:number) {
    const palm=mesh.position
    mesh.rotation.set(-.35,.26,-.16,'YXZ')
    if(hold>0) {
      target.set(0,0,gripZ).applyQuaternion(weapon.quaternion).add(weapon.position)
      inverse.copy(weapon.quaternion).invert()
      if(hold===1) palm.copy(target)
      else {
        palm.lerp(target,hold)
        palm.z+=.58*hold*(1-hold)
        // Come off the side of the hilt before passing the lead knuckles.
        palm.sub(weapon.position).applyQuaternion(inverse)
        const clear=smoothstep(Math.hypot(palm.x,palm.y),.065,.22)
        palm.z=lerp(Math.min(palm.z,gripZ),palm.z,clear)
        palm.applyQuaternion(weapon.quaternion).add(weapon.position)
      }
      // Roll about the handle towards the shoulder without changing the blade.
      toward.subVectors(shoulder,target).applyQuaternion(inverse)
      const roll=clamp(Math.atan2(toward.y,toward.x),-.55,1.44)
      rotation.copy(weapon.quaternion).multiply(turn.setFromAxisAngle(alongHilt,roll))
      mesh.quaternion.slerp(rotation,hold)
    }
    if(grip>0) {
      target.set(0,0,.108).applyQuaternion(sheath.quaternion).add(sheath.position)
      palm.lerp(target,grip)
      mesh.quaternion.slerp(rotation.copy(sheath.quaternion).multiply(faceMouth),grip)
    }
    open(lerp(.48+.26*hold,1,grip)*(1-smoothstep(hold,.8,1)))
  }
  return { mesh, fit }
}
