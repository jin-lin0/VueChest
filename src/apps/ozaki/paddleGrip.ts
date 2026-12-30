import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { grid } from './environment'
import { smoothRings } from './equipment'

export const shaftRadius = .0165
const smooth = THREE.MathUtils.smoothstep

// 从虎口到腕封的掌套截面（毫米），依次为距桨轴的深度、半宽、半厚和高度。
const sections = [
  [17,27,2,11],[18,43,18,12],[21,48,27,12],[27,51,33,10],
  [33,52,34,9],[42,50,34,7],[51,47,33,3],[58,44,32,-2],
  [63,42,32,-5],[66,42,32,-6],[72,40,30,-8],[79,34,25,-10],[86,8,5,-10],
]

function surface(rows: number, sides: number, sample: (row: number, angle: number, p: THREE.Vector3, c: THREE.Color)=>void) {
  const {geometry,position} = grid(sides,rows-1)
  const uv = new THREE.Float32BufferAttribute(new Float32Array(position.count*2),2)
  const color = new THREE.Float32BufferAttribute(new Float32Array(position.count*3),3)
  const p = new THREE.Vector3(), c = new THREE.Color()
  for (let row=0; row<rows; row++) for (let i=0; i<=sides; i++) {
    const j = row*(sides+1)+i
    sample(row,i%sides/sides*Math.PI*2,p,c)
    position.setXYZ(j,p.x*.001,p.y*.001,p.z*.001)
    color.setXYZ(j,c.r,c.g,c.b)
    uv.setXY(j,row/(rows-1)*.22,i/sides)
  }
  geometry.setAttribute('uv',uv)
  geometry.setAttribute('color',color)
  smoothRings(geometry,sides)
  return geometry
}

function glove(side: number, lowPower: boolean, load: number) {
  const palm = surface(sections.length,lowPower ? 16 : 24,(row,a,p,c)=>{
    const [z,width,depth,y] = sections[row]
    const x = Math.cos(a)*width
    const back = Math.sin(a)
    const panel = smooth(back,.35,.9)*smooth(z,18,35)*(1-smooth(z,53,66))
    const ridge = .5+.5*Math.cos((x+2.5*side)*Math.PI/12.5)
    p.set(390*side+x,y+depth*back+panel*(ridge*(1.6+load*2.7)-load*2),z)
    c.setHex(row===8 && back>.45 ? 0xd89739 : back<.2 ? 0x172026 : panel>.3 ? 0x394e55 : 0x24343b)
      .multiplyScalar(.74+.26*back+panel*ridge*.42)
  })

  // 各指的截面半径和绕桨角度，最后一根为反向扣回的拇指。
  const fingers = [[12.3,3.64],[12.6,3.81],[12,3.68],[10.9,3.39],[14,2.06]].map(([radius,arc],f)=>{
    const thumb = f===4
    return surface(15,lowPower ? 8 : 12,(row,a,p,c)=>{
      const t = row/14
      const u = Math.sin(a)
      const crease = Math.min(Math.abs(row-5),Math.abs(row-10))
      const taper = Math.sqrt(1-smooth(t,.82,1)*.999)
      const knuckle = smooth(crease,0,1.5)
      const root = 1-smooth(t,0,.36)
      const pad = smooth(u,.25,.9)*knuckle
      // 指腹沿圆柱相切。握紧只压缩手背和指节的氯丁橡胶，接触面不向杆内插值。
      const angle = thumb ? -1.42-arc*t : -.93+arc*t
      const width = radius*taper*(1.02-.095*t+.027*knuckle)
      const depth = width*(.9+.17*knuckle+.28*root)
      const gap = .47+root*(thumb ? 18 : 11)+3.4*(1-taper)
      const r = shaftRadius*1000+gap+depth*(1+u)+pad*(2.8-2*load)
      const center = thumb ? 325+34*root+5*smooth(t,.75,1) : 350+25*f
      const x = center*side+(thumb ? 1 : -1)*width*Math.cos(a)
      p.set(x,r*Math.cos(angle),-r*Math.sin(angle))
      c.setHex(u<0 ? 0x182126 : row===3 && u>.62 ? 0xb4b9a6 : pad>.4 ? 0x465d64 : 0x28383f)
        .multiplyScalar((.64+.36*knuckle)*(.68+.32*u))
    })
  })
  return mergeGeometries([palm,...fingers])
}

// 两手和桨共用一次绘制。两侧分别预存受力后的顶点与法线，换桨时只需更新权重。
export function addGrips(paddle: THREE.Mesh, lowPower: boolean) {
  const shaft = paddle.geometry
  const hands = [-1,1].map(side=>glove(side,lowPower,0))
  const geometry = mergeGeometries([shaft,...hands])
  for (const [i,side] of [-1,1].entries()) {
    const closed = glove(side,lowPower,1)
    const start = shaft.attributes.position.count+i*closed.attributes.position.count
    for (const attr of ['position','normal'] as const) {
      const target = geometry.getAttribute(attr).clone()
      target.array.set(closed.getAttribute(attr).array,start*3)
      const targets = geometry.morphAttributes[attr] ??= []
      targets.push(target)
    }
  }
  paddle.geometry = geometry
  paddle.updateMorphTargets()
}
