import * as THREE from 'three'
import type { Fighter } from './duel'
import { saturate, TAU } from './geometry'

// A support foot moves backwards at exactly the travel speed. The raised
// foot returns along a Hermite arc with matching velocity at both ends.
export function stridePose(f: Fighter, side: number, scale: number, weight: number, out: THREE.Vector3) {
  const cycle = (f.step + (side < 0 ? Math.PI : 0)) % TAU / Math.PI
  const recovery = cycle >= 1
  const u = recovery ? cycle-1 : cycle
  const progress = recovery ? -.5-u+2*u*u*(3-2*u) : .5-u
  const offset = progress * f.stepLength / scale
  const lateral = Math.abs(f.side)
  const lift = recovery ? Math.sin(Math.PI*u)**2 : 0
  const pace = saturate(f.speed / 4.5)
  const x = side*(.171+.057*lateral+.037*lift)-f.side*offset
  const z = -side*(.032+.121*lateral)+f.forward*offset
  out.set(
    THREE.MathUtils.lerp(side*.228,x,weight),
    .094 + (.083+.13*pace)*lift*weight,
    THREE.MathUtils.lerp(-side*.158,z,weight),
  )
}
