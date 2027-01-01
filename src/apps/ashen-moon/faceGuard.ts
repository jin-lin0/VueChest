import { paint } from './finish'
import type { Carving, Point } from './geometry'

const gold = paint(0xd9a35c,'gold')
const shadow = paint(0x090c15,'leather')
const ivory = paint(0xe2c79b,'ivory')

type Landmark = (x: number, y: number, z: number) => Point

function playerEye(b: Carving, p: Landmark) {
  // Carry the lid curves around the cheek. The tint travels with the lens
  // even when the fine iris shader is disabled at combat distance.
  const corner = paint(0x202c39,'eye')
  const pearl = paint(0x56616b,'eye')
  const iris = paint(0x266481,'eye')
  const section = (x: number, top: number, bottom: number, z: number, color: number) =>
    ({ points: [p(x,top,z),p(x,bottom,z-1)], color })
  const inner = section(36,26,21,161,corner)
  const outer = section(78,35,29,144,corner)
  b.tri(p(30,23,160),inner.points[0],inner.points[1],corner)
  b.bands([
    inner,
    section(44,29,19,163,pearl),
    section(50,31,18,163,iris),
    section(57,33,18,161,iris),
    section(64,34,20,157,iris),
    section(70,35,23,152,pearl),
    outer,
  ],false)
  b.tri(outer.points[0],p(84,34,138),outer.points[1],corner)
}

function playerJaw(b: Carving, p: Landmark, nose: Point, wing: Point, cheek: Point, corner: Point, chin: Point) {
  // Each arc runs from the centre to the cheek. Reuse the edges of the
  // recessed seam so neither plate floats above a second face underneath.
  const top = [p(0,-30,183),p(17,-33,181),p(35,-37,173),p(49,-39,161)]
  const upper = [p(0,-46,185),p(17,-45,182),p(35,-44,174),p(50,-43,161)]
  const rim = [p(0,-52,184),p(17,-51,181),p(35,-48,173),p(51,-46,160)]
  const inset = [p(0,-55,180),p(17,-54,177),p(35,-51,169),p(52,-49,158)]
  const recess = [p(0,-59,179),p(17,-58,176),p(35,-55,168),p(53,-53,156)]
  const lip = [p(0,-62,182),p(17,-61,179),p(35,-58,171),p(54,-56,155)]
  const lower = [p(0,-75,180),p(18,-74,177),p(38,-71,167),p(58,-70,146)]
  const base = [p(0,-94,172),p(18,-93,169),p(40,-90,157),corner]
  const lacquer = 0x354962
  b.bands([{points:top,color:0x213147},{points:upper,color:lacquer},{points:rim,color:0x50647d}],false)
  b.bands([{points:lip,color:0x425872},{points:lower,color:lacquer},{points:base,color:0x283950}],false)
  b.tri(nose,wing,top[0],0x26364b)
  for (let i=0;i<3;i++) {
    b.tri(wing,top[i],top[i+1],0x26364b)
    b.quad(rim[i],rim[i+1],inset[i+1],inset[i],0x1a2639)
    b.quad(inset[i],inset[i+1],recess[i+1],recess[i],shadow)
    b.quad(recess[i],recess[i+1],lip[i+1],lip[i],paint(0x95642f,'gold'))
    b.tri(base[i],base[i+1],chin,0x283950)
  }
  const edge = [wing,top[3],upper[3],rim[3],inset[3],recess[3],lip[3],lower[3],corner]
  for (let i=1;i<edge.length;i++) b.tri(cheek,edge[i-1],edge[i],0x536984)
}

// Mirrored landmarks in millimetres, relative to the neck joint. The eyelids,
// nose and cheeks share edges so the mask stays solid in profile.
export function faceGuard(b: Carving, enemy: boolean) {
  const brow = enemy ? 0x932529 : 0x25354b
  const plate = enemy ? ivory : 0x536984
  const bevel = enemy ? paint(0xffdeac,'ivory') : 0xa8b9c6
  const jaw = enemy ? paint(0x997757,'ivory') : 0x26364b
  for (const s of [-1,1]) {
    const p: Landmark = (x,y,z) => [s*x/1000,y/1000,z/1000]
    const bridge = p(0,43,174), nose = p(0,-12,201), wing = p(27,-19,175)
    const inner = p(20,23,157), outer = p(107,49,107), socket = p(61,10,146)
    const cheek = p(80,-4,151), hinge = p(132,15,40), ear = p(137,75,34)
    const chin = p(0,-117,159), corner = p(62,-91,134), joint = p(110,-59,77)

    // Raised brow, with a rolled metal lip casting a dark recess over the eye.
    const peak = p(90,88,131), ridge = p(59,47,168), arch = p(58,38,163)
    b.quad(p(0,96,159),peak,ridge,bridge,brow)
    b.quad(peak,ear,outer,ridge,brow)
    b.tri(bridge,ridge,arch,gold)
    b.tri(ridge,outer,arch,gold)
    b.tri(bridge,arch,inner,shadow)
    b.quad(inner,arch,outer,socket,shadow)
    b.tri(ear,hinge,outer,brow)

    if (enemy) {
      const light = paint(0xff480d,'eye')
      const inside = p(24,24,160), top = p(58,34,160), bottom = p(56,18,158)
      const end = p(95,40,125), fold = p(76,28,143)
      b.tri(inside,top,bottom,light)
      b.quad(top,end,fold,bottom,light)
    } else {
      playerEye(b,p)
    }
    b.tri(bridge,inner,nose,plate)
    b.tri(inner,wing,nose,bevel)
    b.tri(inner,socket,wing,jaw)
    b.tri(socket,cheek,wing,plate)
    b.tri(socket,outer,cheek,bevel)
    b.tri(cheek,outer,hinge,plate)
    b.quad(cheek,hinge,joint,corner,jaw)
    if (enemy) {
      const lip = p(0,-30,183), seam = p(49,-39,161)
      b.quad(nose,wing,seam,lip,jaw)
      b.quad(wing,cheek,corner,seam,plate)
      b.quad(lip,seam,corner,chin,shadow)
      const tip = p(0,-77,180)
      b.tri(chin,corner,tip,plate)
      b.tri(tip,corner,p(0,-70,167),jaw)
    } else {
      playerJaw(b,p,nose,wing,cheek,corner,chin)
    }
    b.tri(corner,joint,p(47,-117,93),brow)
    b.tri(corner,p(47,-117,93),chin,jaw)

    if (enemy) {
      // Long swept tusks frame the shorter upper and lower teeth.
      const root = p(76,-57,143), elbow = p(94,-24,186)
      b.rod(root,elbow,.021,ivory,.013,8)
      b.rod(elbow,p(84,18,211),.013,gold,0,8)
      for (let i=0;i<3;i++) {
        const x=9+i*16, z=185-6*i
        b.rod(p(x,-32-i*2,z),p(x-3,-57-i*5,z+2),.01,ivory,.003,5)
        b.rod(p(x,-78+i*2,z-3),p(x+2,-61+i,z),.008,jaw,0,5)
      }
    }
    b.ornament(()=>{
      // Inlaid chevrons follow the planes of the mask, not the camera.
      b.tri(p(0,81,164),p(15,67,166),p(0,44,176),gold)
      b.tri(p(31,8,162),p(100,40,120),p(72,9,153),gold)
      b.tri(p(81,-9,151),p(100,0,125),p(58,-76,146),brow)
      b.tri(p(81,-9,152),p(87,-5,147),p(58,-76,147),gold)
      b.rod(p(109,-6,91),p(119,-6,107),.014,gold,.009,8)
      b.rod(p(119,-6,107),p(121,-6,110),.006,shadow,.004,6)
    })
  }
}
