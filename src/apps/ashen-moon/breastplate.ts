import { paint } from './finish'
import { TAU, type Carving, type Point, type Ring } from './geometry'

const brass = paint(0xd5944d,'gold')
const trim = paint(0xffdc8e,'gold')
const bronze = paint(0x804125,'gold')
const facets = 32

// Use the same two elliptical sections for the lacquer and the laces.
// Each crossing spans exactly one facet. The ends turn into four eyelets.
function lace(b: Carving, bottom: Ring, top: Ring, side: number, front: number, enemy: boolean) {
  const [y,w,d] = bottom
  function point(angle: number, height: number, lift: number): Point {
    const t = height / (top[0]-y)
    return [
      side*Math.sin(angle)*(w+(top[1]-w)*t+lift),
      y+height,
      front*Math.cos(angle)*(d+(top[2]-d)*t+lift),
    ]
  }

  const step = TAU / facets
  for (const direction of [-1,1]) {
    const at = (t: number, u: number, v: number, lift: number) =>
      point((3.5+(t-.5)*direction)*step+u/w, .011+.032*t+v, lift)

    for (const t of [0,1]) {
      const rim = (r: number, lift: number) => [
        at(t,r,0,lift), at(t,0,r,lift), at(t,-r,0,lift), at(t,0,-r,lift),
      ]
      b.wrap([rim(.011,-.001),rim(.005,.004)],brass)
    }

    const over = direction > 0
    const rings = [0,.09,.5,.91,1].map(t => {
      const end = t===0 || t===1
      const rise = end ? -.006 : t===.5 ? (over ? .014 : .005) : .005
      const r = end ? .002 : .004
      return [
        at(t,r,-r*direction,rise), at(t,0,0,rise+.0035),
        at(t,-r,r*direction,rise), at(t,0,0,rise-.0035),
      ]
    })
    b.wrap(rings,paint(enemy ? (over ? 0xe99743 : 0xb14721) : (over ? 0xea4226 : 0xaa1715),'cord'))
  }
}

// The shield is folded along its centre line. Continue the bevel down into
// the scales, including at the tips where the underlying plate steps in.
export function chestCrest(b: Carving, enemy: boolean) {
  const outline = [
    [0,.13],[.049,.084],[.098,.054],[.074,-.036],
    [0,-.16],[-.074,-.036],[-.098,.054],[-.049,.084],
  ]
  const face = (x: number, y: number, lift=0): Point =>
    [x,.213+y,.185+.08*y-.1*Math.abs(x)+lift]
  const rim = (scale: number, lift: number) => outline.map(([x,y])=>face(x*scale,y*scale,lift))
  const foot=rim(1,-.039), lip=rim(1,-.004), crown=rim(.91,.007), inset=rim(.78,0)
  const enamel=enemy ? 0x541628 : 0x0e2843
  for (let i=0;i<outline.length;i++) {
    const j=(i+1)%outline.length
    b.quad(foot[i],foot[j],lip[j],lip[i],bronze)
    b.quad(lip[i],lip[j],crown[j],crown[i],i%2 ? trim : brass)
    b.quad(crown[i],crown[j],inset[j],inset[i],i%2 ? brass : bronze)
    b.tri(inset[i],inset[j],face(0,0),enamel)
  }

  // A crescent with a sharp, raised spine. Both borders sink into the
  // enamel. Invert the arc and stretch the star for the rival's crest.
  const sign = enemy ? -1 : 1
  const moon = (i: number, band: number) => {
    const t = i*Math.PI/16
    return face(.062*Math.cos(t),sign*(.04-(.067-.025*band)*Math.sin(t)),
      band===.5 && i>0 && i<16 ? .008 : -.0005)
  }
  for (let i=0;i<16;i++) {
    for (const band of [0,.5]) {
      const a=moon(i,band), c=moon(i+1,band)
      const d=moon(i+1,band+.5), e=moon(i,band+.5)
      const color=band ? brass : trim
      if (!i) b.tri(a,c,d,color)
      else if (i===15) b.tri(a,c,e,color)
      else b.quad(a,c,d,e,color)
    }
  }
  const star=face(0,sign*.038,.016)
  const ray = (i: number) => {
    const angle = i*TAU/8
    return face(Math.sin(angle)*(i%2 ? .011 : enemy ? .016 : .033),
      sign*(.038+Math.cos(angle)*(i%2 ? .011 : .033)), -.0005)
  }
  for (let i=0;i<8;i++) b.tri(ray(i),ray(i+1),star,i%2 ? trim : brass)

  for (const side of [-1,1]) {
    b.tri(face(0,-sign*.044,.009),face(side*.018,-sign*.04),face(0,-sign*.092),side>0 ? brass : trim)
  }
}

export function breastplate(b: Carving, enemy: boolean) {
  const enamel = enemy ? [0x302327,0x523039] : [0x1b2b44,0x344a66]
  for (let i=0;i<6;i++) {
    const y=.01+i*.061, w=.205+i*.016, d=.151+i*.005
    const bottom: Ring=[y+.006,w+.006,d+.005], top: Ring=[y+.085,w+.001,d-.012]
    b.loft([[y+.001,w-.021,d-.02],[y,w+.002,d+.001],bottom],i===5 ? brass : 0x718298,facets)
    b.loft([bottom,top],enamel[i%2],facets)
    b.ornament(()=>{
      for (const side of [-1,1]) for (const front of [-1,1]) lace(b,bottom,top,side,front,enemy)
    })
  }
}
