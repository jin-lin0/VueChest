import { navigate, steer, type Controls } from './controls'

export type Stage = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7
export type { Direction } from './controls'
export type Phase = 'ready' | 'running' | 'paused' | 'won' | 'lost'
export type Effect = 'hit' | 'gate' | 'finish' | 'deploy' | 'jump' | 'skill'

export interface Mark {
  at: number
  x: number
  y: number
  radius: number
}

function marks(radius: number, points: number[][]): Mark[] {
  return points.map(([at, x, y = 0, r = radius]) => ({ at, x, y, radius: r }))
}

export const gateRadius = 3.4
export const gates = marks(gateRadius, [
  [85, -4], [220, 5], [360, -5], [500, 3], [660, 5], [805, -4], [960, 0], [1110, -5],
])

// 俯视时 x 向右，y 向画面上方。翼装的 y 为离谷底高度，其余横穿路线的 y 保留为零。
const skydive = marks(26, [[178, -20, 14, 30], [390, 32, 30], [620, 38, -22],
  [825, -18, -38], [1040, -38, 22, 23]])
const cave = marks(12, [[68, 9, 6], [146, -7, 14], [225, -11, -6], [304, 8, -8, 10]])
const surf = marks(1.65, [[50, -1.5], [105, 2.2], [160, -2.3], [218, 1.8],
  [280, -2], [350, 2.3], [415, -1.8], [480, 1.3]])
const flight = marks(16, [[165, -17, 40], [348, 24, 27], [526, 8, 49],
  [715, -26, 34], [885, 18, 23], [1068, 25, 47], [1258, -21, 36], [1450, 5, 24]])
const slalom = marks(4.2, [[58, 4], [145, -5], [234, 5], [315, -4], [403, -6], [495, 4],
  [585, -6], [675, 4], [746, 6], [850, -5], [938, 5], [1034, -3]])
export const holds = marks(0.43, [
  [1, 0.72], [2, 1.3], [3, 0.42], [4, -0.37], [5, -1.3], [6, -1.78],
  [7, -0.88], [8, 0.1], [9, -0.58], [10, 0.23], [11, 1.29], [12, 1.87],
  [13, 0.78], [14, 0.15], [15, -0.83], [16, -1.65], [17, -0.54], [18, 0.42],
  [19, 1.35], [20, 0.5], [21, 1.2], [22, 0.26], [23, -0.74], [24, 0.08],
])
export const crevasses = [355, 704, 982]
export const gapLength = 7
export const skiHalfWidth = 12.4
export const skiTip = 1.19
export const skiTail = 1.04
export const skiHeading = (drift: number, speed: number, lean: number) => Math.atan2(drift,Math.max(1,speed))+.085*lean
export const skiRocks = marks(1.6, [[107, 6], [192, -7], [285, 7], [458, -6], [546, 6, 0, 2.2],
  [625, -8], [800, 7], [898, -7, 0, 2.1], [1020, 6]])

interface Chapter {
  title: string
  sport: string
  length: number
  marks: Mark[]
  quota: number
  goal: string
  controls: Controls
}

// 每项用已有的操作争取额外分，不影响基本通关条件。
export const feats = ['飞越浪脊','低空开伞','低空开伞','浪壁回切','贴地飞行','腾空抱板','精准抓握','一周半']
export const waveRamps = [32, 105, 193, 242, 333, 377, 425, 476, 523, 605, 685, 767, 814, 898, 980, 1057, 1134]
export const lowFlight = { height: 16, distance: 32 }
export const streamFlight = { height: 10, distance: 22, exit: 14, seconds: 2.6 }
export const archFlight = { lead: 1.05, fold: .36, reopen: .42, exit: 9, limit: 26, bonus: 700 }
export const grabDuration = .24
export const carve = { lead: 1.05, latest: .54, release: .32, lean: .58, width: .61, bonus: 500 }
export const skiSpin = { open: 186, tuck: 236, tolerance: 31, exact: 9, bonus: 750 }
export const approach = { distance: 14, releaseLow: 14, releaseHigh: 24, flare: 12, bull: .24, settle: 1.65 }
// 定点跳伞按先触地的右脚跟计量，偏移量取自靴底接触面，单位为米。
export const heelTarget = { x:.124, z:.042, radius:.38, high:2.65, low:1.15, speed:1.9, bonus:500 }
export const barrelRoll = {
  lead: 1.73, latest: 1.05, rate: 490, release: 154, limit: 278, tolerance: 14, radius: .54, bonus: 500,
}
export const climbRate = 2.35
export const mantleTime = 2.1
export const dyno = { impulse: 3.08, reach: .32, minHeight: .31, bonus: 700 }
export const lockOff = { grip: .46, cost: .035, recover: .085, seconds: .9, bonus: 700 }
export const ripEntry = { high: 19, low: 7, close: .17, tolerance: 8, radius: 1.6, bonus: 500 }
export const diveTwist = { high: 73, low: 57, rate: 480, ramp: .28, release: 178, limit: 280, bonus: 600 }

const drop = navigate('前移', '后移', '开伞')

export const stages: readonly Chapter[] = [
  { title: '力之涌现', sport: '激流漂流', length: 1200, marks: gates, quota: 5, goal: '穿过 5 道旗门',
    controls: steer('冲桨') },
  { title: '天之降诞', sport: '高空跳伞', length: 1400, marks: skydive, quota: 3, goal: '穿过 3 环 · 靶心着陆', controls: drop },
  { title: '地之觉醒', sport: '洞穴定点跳伞', length: 430, marks: cave, quota: 3, goal: '穿过 3 环 · 洞底着陆', controls: drop },
  { title: '水之生灵', sport: '巨浪冲浪', length: 540, marks: surf, quota: 6, goal: '穿过 6 组浮标 · 甩开白浪',
    controls: steer('压板', '下蹲', '腾跃') },
  { title: '风之涌动', sport: '翼装飞行', length: 1540, marks: flight, quota: 5, goal: '穿过 5 环 · 飞出峡谷',
    controls: navigate('拉升', '俯冲', '收翼') },
  { title: '冰之固结', sport: '速降滑雪', length: 1100, marks: slalom, quota: 8, goal: '穿过 8 道旗门 · 跨越冰裂缝',
    controls: steer('起跳', '抱板', '转体跳') },
  { title: '命之主宰', sport: '徒手攀岩', length: holds.length, marks: holds, quota: holds.length, goal: '24 个抓点 · 登顶',
    controls: steer('抓握', '休整', '蹬跃') },
  { title: '终极信任', sport: '后仰跳水', length: 88, marks: [], quota: 0, goal: '后空翻 · 垂直入水',
    controls: navigate('前移', '后移', '展体') },
]

export const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value))
export const distance = stages[0].length
export const wingGrade = .32
export const wingFloor = (d: number) => 510 - d * wingGrade
// 裂缝前留出连续的可视坡面。高度和坡度用同一条缓入缓出曲线，起跳速度不跨台阶。
function snowProfile(d: number, derivative: boolean) {
  let weight = 1, change = 0
  for (const edge of crevasses) {
    const distance = edge - d
    if (distance > 124 || distance < -54) continue
    const before = distance > 0
    const span = before ? 52 : 40
    const t = Math.max(0,(Math.abs(distance)-(before ? 72 : 14))/span)
    weight = .105 + .895*t*t*(3-2*t)
    change = (before ? -1 : 1)*.895*6*t*(1-t)/span
    break
  }
  const rise = 1.6*Math.sin(d*.065) + .6*Math.sin(d*.136)
  if (!derivative) return 394 - .35*d + weight*rise
  return -.35 + change*rise + weight*(.104*Math.cos(d*.065) + .0816*Math.cos(d*.136))
}
export const skiFloor = (d: number) => snowProfile(d,false)
export const skiSlope = (d: number) => snowProfile(d,true)
export const skiCenter = (d: number) => 3 * Math.sin(d * 0.024) + 1.45 * Math.sin(d * 0.039)
export const wingCenter = (d: number) => 29 * Math.sin(d * 0.008) + 12 * Math.sin(d * 0.017)
export const streamX = (d: number) => wingCenter(d) + 6*Math.sin(d*.056)
export const streamWidth = (d: number) => 5.25 + .86*Math.sin(d*.077) + .49*Math.sin(d*.162)
export const streamLevel = (d: number) => wingFloor(d)-.52
export const wingWidth = (d: number) => 47 + 5 * Math.sin(d * 0.037) + 4 * Math.sin(d * 0.013)
// 高度越高，岩壁越向外退。悬挑的位置同时供网格、翼尖和追踪镜头使用。
export function wingWall(d: number, altitude: number, side: number) {
  const h = clamp(altitude, 0, 100)
  return wingWidth(d) + .086 * h + 2.1 * Math.sin(.075 * d + .095 * h + side) +
    1.28 * Math.cos(.123 * d - .184 * h + side * 3) + .54 * Math.sin(.18 * d + h * .253)
}

export function valleyFir(i: number) {
  const d = i * 1.86
  const side = i % 2 ? 1 : -1
  const seed = Math.sin(4.73 * i + 27) * 255.43
  const bank = 14 + 22 * (seed - Math.floor(seed))
  const height = 4.6 + 2.4 * Math.sin(i * 52.2)
  return { d, x: wingCenter(d) + side * bank, height }
}
export const shaftX = (d: number) => 11 * Math.sin(0.023 * d) * clamp((390 - d) / 90, 0, 1)
export const shaftY = (d: number) => 10 * Math.sin(0.016 * d) * clamp((390 - d) / 90, 0, 1)
export const shaftWidth = (d: number) => 27 + 3 * Math.cos(d * 0.068) + 3 * Math.sin(d * 0.044)
export function shaftRadius(d: number, angle: number) {
  // 裂隙上的溶沟沿竖向延伸，岩层断面随深度变化。镜头、伞翼和洞壁共用此轮廓。
  // 靠近水潭的冲刷段较平滑，开伞区保持原有的净空。
  const erosion = clamp((300-d)/64,0,1)
  const groove = Math.sin(14*angle+.026*d+.37*Math.sin(6*angle-.074*d))
  const fault = Math.sin(.51*d+2.34*Math.sin(angle*3)+.71*Math.sin(angle*8-.032*d))
  return shaftWidth(d) + erosion*(.64*groove**4+.42*fault**3) + 1.18 * Math.sin(5 * angle + .09 * d) +
    .91 * Math.cos(9 * angle - .11 * d) + .53 * Math.sin(21 * angle + .044 * d)
}
// 把路线设计时的横向偏移和净空换算成统一的世界坐标，供穿环判定和网格共用。
for (const mark of flight) {
  mark.x += wingCenter(mark.at)
  mark.y += wingFloor(mark.at)
}
for (const mark of [...slalom, ...skiRocks]) mark.x += skiCenter(mark.at)

// 横向摆幅和抓点序号是操作坐标，岩壁上的实际间隔以米计。
export const gripX = (x: number) => x * .58
export const summit = (step: number) => step * .49
export const foamLine = (d: number) => 1.28 * Math.sin(d * 0.093) + 0.78 * Math.sin(d * 0.061)
export const barrelWidth = (d: number) => 5.65 + 0.64 * Math.cos(d * 0.118)

export const landings = {
  1: { x: 10, y: 12, radius: 13, open: 210, late: 116, minimum: 86 },
  2: { x: -2, y: 1, radius: 7, open: 112, late: 74, minimum: 52 },
  7: { x: 3.5, y: 8, radius: 2.65, open: 0, minimum: 0 },
} as const

// 金色险线位于常规目标之间。横向偏移以当地河心、洞轴、浪壁或雪道中心为参照。
export const riskLines: ReadonlyArray<readonly Mark[]> = [
  marks(1.18, [[130,-9.65],[265,10.1],[585,10.4],[838,-10.05],[1155,-9.36]]),
  marks(10, [[286,-7,54],[509,65,2],[925,-63,-15]]),
  marks(5.3, [[103,-2,10],[185,-7,8],[266,-5,-7]]),
  marks(.93, [[78,3.79],[189,3.81],[309,4.15],[448,3.85]]),
  marks(7.8, [[115,-34,34],[424,25,30],[785,-30,17],[1360,26,18]]),
  marks(1.38, [[107,10],[192,-10],[458,-10],[546,10],[800,10],[898,-10.3]]),
  // 外侧的小岩台可替代同一高度的普通抓点。避开两者之间的重叠区。
  marks(.115, [[4,-.93],[10,.79],[15,-1.39],[22,-.30]]),
  marks(1.05, [[44,6.55,8.5]]),
]
for (const mark of riskLines[2]) {
  mark.x += shaftX(mark.at)
  mark.y += shaftY(mark.at)
}
for (const mark of riskLines[3]) mark.x += foamLine(mark.at)
for (const mark of riskLines[4]) {
  mark.x += wingCenter(mark.at)
  mark.y += wingFloor(mark.at)
}
for (const mark of riskLines[5]) mark.x += skiCenter(mark.at)
