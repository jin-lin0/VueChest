import { barrelWidth, clamp, foamLine, riskLines } from './routes'

// 浪唇在金标附近卷成空管。浪壁、遮光、动作窗口共用同一段里程。
export const tubes = riskLines[3].map(({ at }) => ({
  start: at - 14, center: at, open: at + 1, end: at + 10,
}))
export const tubeLength = 9
export const surfBurst = { window: .72, duration: 1.15, bonus: 750 }
export const maxLead = 21
export const tubeAt = (d: number) => tubes.find(t => d >= t.start && d <= t.end)

export function curl(d: number) {
  // 起点就在上一道破浪的出口。先从浪帘下冲到开阔浪肩，再遇到第一处计分筒。
  if (d < 26) {
    const t = clamp((26-d)/19,0,1)
    return t*t*(3-2*t)
  }
  for (const { start, end } of tubes) {
    const t = clamp(1 - Math.max(start-d, d-end) / 17, 0, 1)
    if (t > 0) return t*t*(3-2*t)
  }
  return 0
}

// 长涌浪叠着短周期风浪，决定浪峰的明暗和镜头的压迫感。
export function waveEnergy(d: number) {
  return clamp(.54 + .24*Math.sin(d*.021-.8) + .14*Math.sin(d*.047+1.6) + .08*Math.cos(d*.009), 0, 1)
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

// 传播方向以世界坐标 x、z 计。CPU 浮标和板底与顶点着色器使用同一组相位、振幅和波数。
// 长波负责托起整块板，短的交叉风浪负责板刃处的起伏。
const trains = [
  { amplitude: .31, x: .26, z: .093, frequency: 1.64 },
  { amplitude: .13, x: .41, z: -.19, frequency: 2.10 },
  { amplitude: .047, x: .94, z: .38, frequency: 3.15 },
]

export function surface(x: number, d: number, time: number) {
  let height = waveHeight(x - foamLine(d), d) + swell(x,d,time)
  for (const wave of trains) {
    height += wave.amplitude*Math.sin(wave.x*x-wave.z*d+wave.frequency*time)
  }
  return height
}

export const windWaves = trains.map(({ amplitude, x, z, frequency }) => /* glsl */`
  {
    vec2 k = vec2(${x}, ${z});
    float phase = dot(p.xz,k) + waveTime * ${frequency.toFixed(2)};
    p.y += ${amplitude} * sin(phase);
    slope += ${amplitude} * k * cos(phase);
  }
`).join('')

// 顺浪肩抬升，越过浪峰后水帘按抛物线下落。破碎带从外侧逐渐封闭，卷筒中央仍留有净空。
export function breakerProfile(d: number) {
  const cover = curl(d)
  const center = foamLine(d)
  const w = barrelWidth(d)
  const base = waveHeight(w,d)
  const energy = waveEnergy(d)
  const rise = 3.2 + 2.55*energy + .78*Math.sin(.077*d) + .41*Math.sin(.155*d) + .65*cover
  const slope = .116*(w+2.62)
  const reach = 1.23 + 1.34*energy + .53*Math.sin(d*.096)
  const crown = w - 1.25 - .68*energy
  const pitch = .18 + .14*Math.sin(d*.085+.4) + .09*energy
  const fall = pitch + (1-pitch)*cover
  const impact = -w-1.15-.29*Math.sin(.35*d)
  const height = base + rise - waveHeight(impact,d)
  const drop = height + .62
  // 让弧线与抛物线在冠顶相切，按长度分配采样点。
  const throwDistance = (crown-impact)*fall
  const split = 3*reach/(3*reach+throwDistance)
  // 抛物线末端略沉入浪底。取与浪底的交点作为拍水带中心，浪唇悬空时不在下方铺白沫。
  const contact = Math.sqrt(height/drop)
  const clearance = height-drop*fall*fall
  return {
    center, w, cover, energy, crest: split,
    impactX: crown+(impact-crown)*contact,
    wash: clamp(1-clearance/1.5,0,1),
    lip(t: number) {
      if (t < split) {
        const u = t/split, v = 1-u
        const x = w*v*v*v + 3*(w+reach)*u*v*v + 3*(crown+reach)*v*u*u + crown*u*u*u
        const y = base + 3*slope*reach*u*v*v + rise*u*u*(3-2*u)
        return { x: center+x, y }
      }
      const flight = (t-split)/(1-split)*fall
      return { x: center+crown+(impact-crown)*flight, y: base+rise-drop*flight*flight }
    },
  }
}
