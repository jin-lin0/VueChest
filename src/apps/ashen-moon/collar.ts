import { paint } from './finish'
import { TAU, type Carving, type Point } from './geometry'

// Wrap a continuous piece from the shoulder to the neck. The lower folds
// hang towards one shoulder and the upper ones cross back under the chin.
function contour(turn: number, angle: number, lift: number): Point {
  const s = Math.sin(angle), c = Math.cos(angle)
  const drape = .022*s*(.48*turn-1) - .012*Math.cos(2*angle+.32)
    + .005*Math.sin(3*angle+.6*turn)
  return [
    s*(.238-.022*turn+lift),
    .407+.042*turn-.022*c-.007*Math.max(0,c)*turn+drape,
    c*(.178-.009*turn+lift),
  ]
}

export function collar(b: Carving, enemy: boolean) {
  const dye = enemy ? [0x230f1c,0x653032,0x9d4835,0x491c28] : [0x660f1b,0xd02920,0xff5331,0xaf171b]
  const ring = (turn: number, lift: number) =>
    Array.from({length:24},(_,i)=>contour(turn,i*TAU/24,lift))
  const folds = [{points:ring(-.06,-.057),color:paint(dye[0],'silk')}]
  for (let i=0;i<4;i++) {
    for (const [t,depth,shade] of [[0,-.012,0],[.21,.01,1],[.48,.016,2],[.79,.006,3]]) {
      folds.push({points:ring(i+t,depth),color:paint(dye[shade],'silk')})
    }
  }
  folds.push({points:ring(4,-.009),color:paint(dye[0],'silk')},
    {points:ring(4.04,-.076),color:paint(dye[0],'silk')})
  b.bands(folds)
  // Both edges of the gold selvedge turn back into the lowest roll.
  b.wrap([ring(.2,.007),ring(.35,.016),ring(.5,.013)],paint(0xffb45b,'gold'))
}

// Insert the mantle into the lowest fold and gather the two scarf tails
// separately into the rolls above it. v runs across the undistorted cloth.
export function attachment(index: number, v: number): Point {
  if (!index) return contour(.48, Math.PI-1.34*v, .004)
  const turn = index===1 ? 2.48 : 1.48
  return contour(turn+.54*v,Math.PI-(index===1 ? .53 : .34)-.14*v,-.004)
}
