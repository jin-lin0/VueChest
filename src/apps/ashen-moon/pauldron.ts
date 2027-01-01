import { paint } from './finish'
import { TAU, type Carving, type Point } from './geometry'

const brass = paint(0xc88b47,'gold')
const trim = paint(0xffda88,'gold')
const bronze = paint(0x7f4124,'gold')
const leather = paint(0x121828,'leather')
const lining = paint(0x26151d,'leather')
const facets = 5
type Surface = (u: number, v: number, lift?: number) => Point

// Interpolate on the chords of the actual plate. A round shield or a lace
// drawn on the ideal parabola would float between neighbouring vertices.
function surface(enemy: boolean, side: number, row: number): Surface {
  const width = .117 + row*.008 + (enemy ? .015 : 0)
  const flare = enemy ? .013 : .006
  const top = row ? .005-(row-1)*.064 : .092
  const height = row ? .065 : .091
  const crown = .093 + flare*row
  return (u,v,lift=0) => {
    const k = Math.floor(u*facets)
    const arch = (k*k + (2*k+1)*(u*facets-k)) / (facets*facets)
    const x = crown*(1-.59*arch) + (.021+flare)*v + lift
    return [side*x,top-.037*arch-height*v,width*u]
  }
}

function plate(b: Carving, at: Surface, enemy: boolean, row: number) {
  const enamel = enemy ? [0x482431,0x702932] : [0x344a66,0x1b2b44]
  const edge = (v: number, lift: number, drop=0) =>
    Array.from({length:2*facets+1},(_,i) => {
      const u = i/facets-1
      const p = at(u,v,lift)
      p[1] -= drop*(1+.62*Math.max(0,1-2.5*Math.abs(u)))
      return p
    })
  // Share normals across the lacquer. Split at the rolled rim, then turn
  // the underside and both short edges back towards the leather sleeve.
  const upper=edge(0,0), lower=edge(1,0)
  const lip=edge(1,.004,.009), back=edge(1,-.021,.009)
  const strip = (a: Point[], c: Point[], color: number, end=color) =>
    b.bands([{points:a,color},{points:c,color:end}],false)
  strip(upper,lower,enamel[row%2])
  strip(lower,lip,row===3 ? brass : bronze,trim)
  strip(lip,back,lining)
  const fold = upper.map(([x,y,z]): Point => [x*.42,y-.026,z*.53])
  if (!row) strip(fold,upper,lining)
  for (const i of [0,2*facets]) {
    const end = row ? at(i ? 1 : -1,0,-.021) : fold[i]
    b.quad(upper[i],lower[i],back[i],end,bronze)
    b.tri(lower[i],lip[i],back[i],brass)
  }
}

// Thread two cords through a pair of gilt eyelets on either side of the
// shoulder. Only the high crossing rises over the other cord at its centre.
function binding(b: Carving, at: Surface, enemy: boolean, first: boolean) {
  for (const s of [-1,1]) for (const over of [false,true]) {
    const direction = over ? s : -s
    const centre = s*(first ? .67 : .57)
    const point = (t: number, du: number, dv: number, lift: number) =>
      at(centre+(t-.5)*direction*.37+du,.22+t*.56+dv,lift)
    for (const t of [0,1]) {
      const rim = [
        point(t,.09,0,-.001),point(t,0,.14,-.001),
        point(t,-.09,0,-.001),point(t,0,-.14,-.001),
      ]
      const eye = point(t,0,0,.004)
      for (let i=0;i<4;i++) b.tri(rim[i],rim[(i+1)%4],eye,i%2 ? brass : trim)
    }
    const rings = (over ? [0,.09,.5,.91,1] : [0,.09,.91,1]).map(t=>{
      const lift = t===0 || t===1 ? -.007 : over && t===.5 ? .016 : .006
      const r = t===0 || t===1 ? .017 : .033
      return [
        point(t,r,-r*direction*1.6,lift-.002),point(t,0,0,lift+.004),
        point(t,-r,r*direction*1.6,lift-.002),
      ]
    })
    const dye = enemy ? (over ? 0xffad48 : 0xcc5021) : (over ? 0xf04222 : 0xb12119)
    b.wrap(rings,paint(dye,'cord'))
  }
}

export function shoulderCrest(b: Carving, enemy: boolean, side: number) {
  const at = surface(enemy,side,0)
  // The foot follows the arch. The enamel is a plane inclined with the
  // centre facet, so the raised goldwork can bite into it along both edges.
  const face: Surface = (u,v,lift=0) => {
    const p = at(0,v,lift)
    p[2] = at(u,v)[2]
    return p
  }
  const bezel = (scale: number, lift: number, surface=face) => Array.from({length:8},(_,i) =>
    surface(.39*scale*Math.sin(i*TAU/8),.49-.46*scale*Math.cos(i*TAU/8),lift))
  const foot=bezel(1,-.009,at), rim=bezel(1,.006), crown=bezel(.87,.012), inset=bezel(.75,.008)
  const ink = paint(enemy ? 0x471323 : 0x0c1c32,'leather')
  for (let i=0;i<8;i++) {
    const j = (i+1)%8
    b.quad(foot[i],foot[j],rim[j],rim[i],bronze)
    b.quad(rim[i],rim[j],crown[j],crown[i],i%2 ? trim : brass)
    b.quad(crown[i],crown[j],inset[j],inset[i],brass)
    b.tri(inset[i],inset[j],face(0,.49,.008),ink)
  }

  // The two clans carry opposite phases of the moon. Keep the silhouette
  // of the crescent in the reduced mesh as well as in the close-up.
  const sign = enemy ? -1 : 1
  const moon = (i: number, band: number) => {
    const angle = Math.PI*i/8
    return face(.237*Math.cos(angle),.49+sign*((.31-.09*band)*Math.sin(angle)-.116),
      band===1 && i>0 && i<8 ? .016 : .0075)
  }
  for (let i=0;i<8;i++) for (const band of [0,1]) {
    const a=moon(i,band), c=moon(i+1,band)
    const d=moon(i+1,band+1), e=moon(i,band+1)
    const color = band ? brass : trim
    if (!i) b.tri(a,c,d,color)
    else if (i===7) b.tri(a,c,e,color)
    else b.quad(a,c,d,e,color)
  }
  const star = (i: number) => face(.083*Math.sin(i*TAU/4),.49+sign*(.126*Math.cos(i*TAU/4)-.126),.0075)
  for (let i=0;i<4;i++) b.tri(star(i),star(i+1),face(0,.49-sign*.126,.017),i%2 ? brass : trim)
}

export function pauldron(b: Carving, enemy: boolean, side: number) {
  b.loft([[-.193,.086,.081],[.005,.095,.1],[.07,.081,.08],[.094,0,0]],leather,12)
  for (let row=0;row<4;row++) {
    const at = surface(enemy,side,row)
    plate(b,at,enemy,row)
    b.ornament(()=>binding(b,at,enemy,row===0))
  }
}
