import { riskLines, wingCenter, wingFloor, type Mark } from './routes'

// 后两道险线穿过山壁上的天然岩窗。岩窗随峡谷转弯和下倾，中央仍留出绕行通道。
export const arches = riskLines[4].slice(2)
export function archX(mark: Mark, d: number) {
  return wingCenter(d) + mark.x - wingCenter(mark.at)
}
export function archY(mark: Mark, d: number) {
  return wingFloor(d) + mark.y - wingFloor(mark.at)
}

// 在垂直于航道的截面上从孔心向外采样。外缘向谷底和邻近山壁延伸，内缘保留岩齿。
// 每个方向的纵剖面是一段椭圆，渲染、碰撞和仪表都取这里的同一条轮廓。
export function archProfile(mark: Mark, angle: number) {
  const side = Math.sign(mark.x-wingCenter(mark.at))
  const bank = Math.max(0,side*Math.cos(angle))
  const foot = Math.max(0,-Math.sin(angle))
  const ledge = .53*Math.sin(5*angle+mark.at) + .4*Math.cos(9*angle) + .27*Math.sin(17*angle)
  const inner = mark.radius + 3.45 + ledge + 1.2*Math.sin(angle)**2
  // 靠谷心一侧的上缘收窄，给不进岩窗的航线留出净空。
  const notch = Math.max(0,.7*Math.sin(angle)-.71*side*Math.cos(angle))**8
  // 在拱肩和落地处加上沿断层延伸的岩肋，保持孔口和谷心绕行侧的净空。
  const strut = Math.max(0,Math.cos(7*angle+.11*mark.at))**4
  const joint = Math.abs(Math.sin(13*angle+.081*mark.at))
  const spur = (bank+.76*foot)*(.93+3.2*strut-1.16*joint)
  const outer = Math.max(inner+2.5,17.1 + 13.8*bank**2 + 8.9*foot**2 + 1.18*ledge + .76*Math.cos(4*angle)-2.35*notch+spur)
  const depth = 5.3 + 2.2*foot + 1.26*bank + .67*Math.sin(7*angle)
  return { radius: (inner+outer)/2, width: (outer-inner)/2, depth }
}

export function hitsArch(mark: Mark, x: number, y: number, d: number, margin: number) {
  if (Math.abs(d-mark.at) > 10+margin) return false
  const dx = x-archX(mark,d), dy = y-archY(mark,d)
  const { radius, width, depth } = archProfile(mark,Math.atan2(dy,dx))
  const radial = (Math.hypot(dx,dy)-radius)/(width+margin)
  return radial*radial + ((d-mark.at)/(depth+margin))**2 <= 1
}
