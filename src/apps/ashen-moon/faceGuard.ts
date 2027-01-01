import { paint } from './finish'
import type { Carving, Point } from './geometry'

const gold = paint(0xd9a35c,'gold')
const shadow = paint(0x090c15,'leather')
const ivory = paint(0xe2c79b,'ivory')

type Landmark = (x: number, y: number, z: number) => Point

// Mirrored landmarks in millimetres, relative to the neck joint. The eyelids,
// nose and cheeks share edges so the mask stays solid in profile.
export function faceGuard(b: Carving) {
  const brow = 0x932529
  const plate = ivory
  const bevel = paint(0xffdeac,'ivory')
  const jaw = paint(0x997757,'ivory')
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

    const light = paint(0xff480d,'eye')
    const inside = p(24,24,160), top = p(58,34,160), bottom = p(56,18,158)
    const end = p(95,40,125), fold = p(76,28,143)
    b.tri(inside,top,bottom,light)
    b.quad(top,end,fold,bottom,light)
    b.tri(bridge,inner,nose,plate)
    b.tri(inner,wing,nose,bevel)
    b.tri(inner,socket,wing,jaw)
    b.tri(socket,cheek,wing,plate)
    b.tri(socket,outer,cheek,bevel)
    b.tri(cheek,outer,hinge,plate)
    b.quad(cheek,hinge,joint,corner,jaw)
    const lip = p(0,-30,183), seam = p(49,-39,161)
    b.quad(nose,wing,seam,lip,jaw)
    b.quad(wing,cheek,corner,seam,plate)
    b.quad(lip,seam,corner,chin,shadow)
    const tip = p(0,-77,180)
    b.tri(chin,corner,tip,plate)
    b.tri(tip,corner,p(0,-70,167),jaw)
    b.tri(corner,joint,p(47,-117,93),brow)
    b.tri(corner,p(47,-117,93),chin,jaw)

    // Long swept tusks frame the shorter upper and lower teeth.
    const root = p(76,-57,143), elbow = p(94,-24,186)
    b.rod(root,elbow,.021,ivory,.013,8)
    b.rod(elbow,p(84,18,211),.013,gold,0,8)
    for (let i=0;i<3;i++) {
      const x=9+i*16, z=185-6*i
      b.rod(p(x,-32-i*2,z),p(x-3,-57-i*5,z+2),.01,ivory,.003,5)
      b.rod(p(x,-78+i*2,z-3),p(x+2,-61+i,z),.008,jaw,0,5)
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
