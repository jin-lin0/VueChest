import { clamp, shaftRadius, shaftX, shaftY, stages } from './routes'
import type { RunPose } from './motion'

export const cells = 13, ribs = 6, cols = cells*ribs, rows = 24

function ramp(t: number, start: number, end: number) {
  const v = clamp((t-start)/(end-start),0,1)
  return v*v*(3-2*v)
}

// 气室的上下表面共用翼型。左右刹车分别作用于各自半翼，后缘位移可线性叠加。
export function airfoilPoint(i: number, j: number) {
  const a = j*Math.PI*2/rows
  const chord = .5-.5*Math.cos(a)
  const u = i/cols*2-1, x = u*4.05
  const billow = Math.sin((i%ribs)*Math.PI/ribs)
  const loft = Math.sin(a)*(.246+.093*billow)*(1.36-.86*chord)
  const camber = .14*Math.sin(chord*Math.PI)-.12*chord
  const brake = ramp(chord,.49,1)*.5
  return { x, y:5.75-.104*x*x+camber+loft, z:2.72*chord-1.36+.025*x*x,
    left:brake*(1-u), right:brake*(1+u), u, chord, billow, loft }
}

export function brakePull(side: number, turn: number, flare: number) {
  return flare+(1-flare)*Math.max(0,side*turn)*.68
}

export function canopyPose(open: number, turn: number, flare: number, front: number) {
  const span = .024+.976*ramp(open,.33,1)
  const stretch = ramp(open,.167,.52)
  const tension = ramp(open,.22,.96)
  return {
    span, stretch, depth:.054+.946*span,
    x:.37*(1-ramp(open,.24,.54)), y:.31*(1-stretch)-.21*front,
    z:-.86*(1-open)-.72*Math.sin(open*Math.PI)**2,
    pitch:-.036*flare-.19*front, bank:-turn*.14*tension,
    left:tension*brakePull(-1,turn,flare), right:tension*brakePull(1,turn,flare),
  }
}

export const canopyYaw = (turn: number, remaining: number) => -.12*turn*ramp(remaining,0,5)

// 沿每道缝和气室中心取样，覆盖翼尖、前缘、后缘和翼面隆起处。
const profile: ReturnType<typeof airfoilPoint>[] = []
for (let i=0;i<=cols;i+=ribs/2) {
  for (let j=0;j<rows;j+=2) profile.push(airfoilPoint(i,j))
}

export function canopyHitsWall(run: RunPose) {
  const d = run.meters
  // 最窄处半径仍大于 18 m。只在靠近岩壁时逐个旋转翼面采样点。
  if (run.pitch<=.17 || Math.hypot(run.x-shaftX(d),run.y-shaftY(d))<9) return false
  const remaining = stages[2].length-d
  const wing = canopyPose(run.pitch,run.lean,run.flare,run.riser)
  const yaw = canopyYaw(run.lean,remaining)
  const sy = Math.sin(yaw), cy = Math.cos(yaw)
  const sp = Math.sin(wing.pitch), cp = Math.cos(wing.pitch)
  const sb = Math.sin(wing.bank), cb = Math.cos(wing.bank)
  const height = .98-.077*ramp(run.pitch,.22,.96)*ramp(remaining,5,0)
  for (const p of profile) {
    const pull = wing.left*p.left+wing.right*p.right
    const x = p.x*wing.span, y = (p.y-.78*pull)*wing.stretch, z = (p.z-.29*pull)*wing.depth
    // 局部坐标先侧倾、再俯仰、最后转向，和伞衣的 YXZ 旋转一致。
    const across = cb*x-sb*y, up = sb*x+cb*y
    const along = sp*up+cp*z
    const at = d-height-wing.y-cp*up+sp*z
    const dx = run.x+wing.x+cy*across+sy*along-shaftX(at)
    const dy = run.y-wing.z+sy*across-cy*along-shaftY(at)
    if (Math.hypot(dx,dy)>=shaftRadius(at,Math.atan2(dy,dx))) return true
  }
  return false
}
