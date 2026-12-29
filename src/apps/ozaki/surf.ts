import { barrelWidth, clamp, foamLine, riskLines } from './routes'

// 浪唇在金标附近卷成空管。浪壁、遮光、动作窗口共用同一段里程。
export const tubes = riskLines[3].map(({ at }) => ({
  start: at - 14, center: at, open: at + 1, end: at + 10,
}))
export const tubeLength = 9
export const tubeAt = (d: number) => tubes.find(t => d >= t.start && d <= t.end)

export function curl(d: number) {
  for (const { start, end } of tubes) {
    const t = clamp(1 - Math.max(start-d, d-end) / 17, 0, 1)
    if (t > 0) return t*t*(3-2*t)
  }
  return 0
}

export const inTube = (x: number, d: number) => {
  const across = x-foamLine(d)
  return across >= 1.35 && across <= barrelWidth(d)-.42
}

// 两段卷浪之间的浪肩向上隆起。起跳点留在浮标之间，普通路线可贴浪底滑过。
export const shoulders = [28,131,246,377,508]
export const aerial = { speed: 11.5, across: 1.45, turn: 47, tolerance: 16, bonus: 650 }
export const railGrab = { reach: .30, hold: .35, extend: .34, bonus: 1050 }

export function nextShoulder(d: number) {
  return shoulders.find(at => at > d && at-d <= 32)
}

export function canLaunch(x: number, d: number, speed: number) {
  const across = x-foamLine(d)
  return speed >= aerial.speed && across >= aerial.across && across < barrelWidth(d)-.28
}

export function shoulderHeight(dx: number, d: number) {
  if (dx <= 0) return 0
  for (const at of shoulders) {
    const t = (d-at)/12
    if (Math.abs(t)>=1) continue
    const side = Math.min(1,dx/3.9)
    return 1.12*side*side*(3-2*side)*(1-t*t)**2
  }
  return 0
}

export const waveHeight = (dx: number, d: number) =>
  .24 + .058*Math.max(0,dx+2.62)**2 + .24*Math.sin(d*.237)+.11*Math.sin(d*.63) + shoulderHeight(dx,d)

export function swell(x: number, d: number, time: number) {
  return .068*Math.sin(-d*.75+time*1.72+x*.42) +
    .044*Math.sin(x*.57+time*2.63+d*.31)
}

export function surface(x: number, d: number, time: number) {
  return waveHeight(x - foamLine(d), d) + swell(x,d,time)
}

// 浪壁截面由下向上卷曲，最后一段浪唇脱离圆弧，落到可行路线的外侧。
export function breakerProfile(d: number) {
  const cover = curl(d)
  const center = foamLine(d)
  const w = barrelWidth(d)
  const base = waveHeight(w,d)
  const crest = 3.45 + .55*Math.sin(d*.086) + .23*Math.cos(d*.18)
  const open = 2.12 + .58*Math.sin(d*.049) + .37*Math.sin(d*.11)
  const end = open+(Math.PI-.13-open)*cover
  const width = 4.64+1.02*Math.sin(d*.064)
  const radius = width+((2*w+1.14+.27*Math.sin(.32*d))/(Math.cos(.52)-Math.cos(end))-width)*cover
  const drop = (base-waveHeight(-w,d)+.38+(Math.sin(end)+Math.sin(.52))*crest)*cover
  return {
    center, w, cover,
    lip(t: number) {
      const a = (end+.52)*t-.52
      const x = w + (Math.cos(a)-Math.cos(.52))*radius
      const y = base + (Math.sin(a)+Math.sin(.52))*crest - drop*t**6
      return { x: center+x, y }
    },
  }
}
