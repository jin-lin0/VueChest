import * as THREE from 'three'
import { grid } from './environment'
import { batch, gearMaterial, smoothRings } from './equipment'

const smooth = THREE.MathUtils.smoothstep
// 沿指骨的比例、截面半径系数、扣紧时指腹的掌心局部坐标（毫米）和弯曲角。
// 先定与岩沿相切的指腹，再向手背放样，指节粗细和指长不改变承重面。
const sections = [
  [0,1.02,40,-12,.07], [.16,1.06,55,-13,.16], [.29,.91,65,-18,.45],
  [.36,1.01,69,-22,.85], [.44,.96,70.5,-27,1.32], [.55,.86,71,-33,1.53],
  [.62,.82,71.3,-35,1.72], [.69,.91,69,-38,2.02], [.76,.84,64,-42,2.38],
  [.83,.85,57.5,-46.1,2.65], [.90,.81,52,-47.8,2.72], [.95,.68,49,-49.6,2.74],
  [.984,.43,47,-52,2.75], [1,.035,46,-55,2.76],
]
const digits = [
  {length:98, radius:11, curl:.47}, {length:104, radius:11.5, curl:.52},
  {length:100, radius:10.6, curl:.61}, {length:85, radius:9.5, curl:.76},
  {length:57, radius:13.3, curl:.5},
]

type Pose = 'reach' | 'hook' | 'hold' | 'plant'

function shape(geometry: THREE.BufferGeometry, side: number, sides: number, pose: Pose) {
  const p = geometry.getAttribute('position')
  for (const [f,{length,radius,curl}] of digits.entries()) {
    const thumb = f===4
    let y = 40, z = 0
    for (const [row,[t,r,padY,padZ,angle]] of sections.entries()) {
      const depth = radius*r
      let x = side*(f-1.5)*22
      let bend = 0
      if (thumb) {
        const pinch = pose==='hold' ? 1 : pose==='hook' ? .54 : 0
        x = -side*(55+6*Math.sin(t*Math.PI)+(1-pinch)*t*19)
        y = 8+length*t
        z = -4.5-(15-7.7*pinch)*t
        bend = .33*(1-pinch)
      } else if (pose==='hold') {
        // 短指沿凹槽提前收尾，四根手指在同一岩脊上受力。
        const short = (104-length)*.64*smooth(t,.69,1)
        bend = angle
        y = padY+short+depth*Math.sin(bend)
        z = padZ+short*.32+depth*Math.cos(bend)
        x *= 1+.035*t
      } else {
        // 半握时单独转动两道指节，避免张手和扣紧直接插值使指尖缩进手套。
        bend = pose==='hook' ? .58*angle : .04+curl*t
        const step = row ? (t-sections[row-1][0])*length : 0
        y += step*Math.cos(bend)
        z -= step*Math.sin(bend)
        x *= 1+t*(pose==='hook' ? .12 : .27)
      }
      if (pose==='plant') {
        // 掌撑时五指外展，指腹压平，指尖略微翘起。
        bend = 0
        if (!thumb) y = 40+t*length
        z = THREE.MathUtils.lerp(thumb ? -5 : 0,-26+radius*.85,smooth(t,.12,.82))
      }
      for (let i=0;i<=sides;i++) {
        const a = i/sides*2*Math.PI, dorsal = Math.sin(a)
        const nail = smooth(t,.75,.85)*(1-smooth(t,.95,1))*smooth(dorsal,.4,.82)
        const offset = depth*dorsal+nail*(.7-(dorsal-.82)*depth*.72)
        const k = (f*sections.length+row)*(sides+1)+i
        p.setXYZ(k,(x-depth*Math.cos(a))*.001,(y+offset*Math.sin(bend))*.001,(z+offset*Math.cos(bend))*.001)
      }
    }
  }
  smoothRings(geometry,sides)
}

export function climbingFingers(side: number, lowPower: boolean) {
  const sides = lowPower ? 8 : 12
  const parts = batch()
  const chalk = new THREE.Color(0xf8ead4), skin = new THREE.Color(0xc88059)
  const nail = new THREE.Color(0xe0b8a3), tone = new THREE.Color()
  for (const [f] of digits.entries()) {
    const {geometry} = grid(sides,sections.length-1)
    parts.add(geometry,0xffffff)
    const color = geometry.getAttribute('color')
    for (const [j,[t]] of sections.entries()) for (let i=0;i<=sides;i++) {
      const a = i/sides*Math.PI*2
      const dorsal = Math.sin(a)
      const crease = Math.min(Math.abs(t-.29),Math.abs(t-.62))
      const powder = smooth(t,.23,.95)*(.5+.11*Math.sin(f*16+j*5+a*3)-.31*dorsal)
      tone.copy(skin).lerp(chalk,powder)
        .lerp(nail,smooth(t,.75,.84)*(1-smooth(t,.95,.99))*smooth(dorsal,.55,.84))
        .multiplyScalar((.77+.23*smooth(crease,0,.055))*(.79+.21*smooth(t,.2,.48)))
      color.setXYZ(j*(sides+1)+i,tone.r,tone.g,tone.b)
    }
  }
  const fingers = parts.mesh(gearMaterial({roughness:.81}))
  const g = fingers.geometry
  shape(g,side,sides,'reach')
  // 阴影与主画面共用三个静态姿态，运行时只改变权重。
  const poses = (['hook','hold','plant'] as const).map(pose=>{
    const target = g.clone()
    shape(target,side,sides,pose)
    return target
  })
  for (const attr of ['position','normal'] as const) g.morphAttributes[attr] = poses.map(p=>p.getAttribute(attr))
  fingers.updateMorphTargets()
  return fingers
}
