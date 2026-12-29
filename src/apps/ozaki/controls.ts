export type Direction = 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown' | 'Space'
export type ActionKey = Exclude<Direction, 'ArrowLeft' | 'ArrowRight'>
export type Axes = 'x' | 'xy'
export type Stick = Readonly<{ x: number; y: number }>

// 固定动作顺序对应主动作、姿态和技巧。双轴项目把上下留给移动。
export type Controls = {
  labels: Partial<Record<Direction, string>>
} & (
  | { axes: 'x'; actions: ['ArrowUp'] | ['ArrowUp', 'ArrowDown', 'Space'] }
  | { axes: 'xy'; actions: ['Space'] }
)

const sides = { ArrowLeft: '向左', ArrowRight: '向右' }

export function steer(primary: string, ...extra: [] | [stance: string, trick: string]): Controls {
  return {
    axes: 'x',
    actions: extra.length ? ['ArrowUp', 'ArrowDown', 'Space'] : ['ArrowUp'],
    labels: { ...sides, ArrowUp: primary, ArrowDown: extra[0], Space: extra[1] },
  }
}

export function navigate(up: string, down: string, primary: string): Controls {
  return {
    axes: 'xy',
    actions: ['Space'],
    labels: { ...sides, ArrowUp: up, ArrowDown: down, Space: primary },
  }
}

export const center: Stick = { x: 0, y: 0 }

// 先把拖动限制在摇杆头可达的圆盘上，再按当前方向上主轴的最大行程映射力度。
export function stickInput(x: number, y: number, axes: Axes): Stick {
  if (axes === 'x') y = 0
  const deadZone = .2
  const longest = Math.max(Math.abs(x), Math.abs(y))
  if (longest <= deadZone) return center
  const distance = Math.hypot(x, y)
  const edge = longest / distance
  function axis(value: number) {
    const magnitude = Math.abs(value) / Math.max(1, distance)
    if (magnitude <= deadZone) return 0
    return Math.sign(value) * (magnitude - deadZone) / (edge - deadZone)
  }
  return { x: axis(x), y: axis(y) }
}

export interface Command {
  side: number
  up: number
  primary: boolean
  stance: boolean
  trick: boolean
}

export function command(controls: Controls, keys: ReadonlySet<Direction>, stick: Stick): Command {
  const [primary, stance, trick] = controls.actions
  const side = Number(keys.has('ArrowRight')) - Number(keys.has('ArrowLeft'))
  const vertical = Number(keys.has('ArrowUp')) - Number(keys.has('ArrowDown'))
  return {
    side: side || stick.x,
    up: controls.axes === 'xy' ? vertical || stick.y : 0,
    primary: keys.has(primary),
    stance: !!stance && keys.has(stance),
    trick: !!trick && keys.has(trick),
  }
}

interface Sample {
  keys: ReadonlySet<Direction>
  stick: Stick
}

// 触点和键盘各自持有按键。渲染可立即高亮，物理按事件发生时刻消费不可变快照。
export class InputBuffer {
  private readonly held = new Map<string | number, Direction>()
  private readonly changes: (Sample & { at: number })[] = []
  private current: Sample = { keys: new Set(), stick: center }
  private sampled = this.current

  get keys() { return this.current.keys }

  key(at: number, id: string | number, key?: Direction) {
    if (this.held.get(id) === key) return
    if (key) this.held.set(id, key)
    else this.held.delete(id)
    this.current = { keys: new Set(this.held.values()), stick: this.current.stick }
    this.changes.push({ at, ...this.current })
  }

  steer(at: number, stick: Stick) {
    if (stick.x === this.current.stick.x && stick.y === this.current.stick.y) return
    this.current = { keys: this.current.keys, stick }
    this.changes.push({ at, ...this.current })
  }

  sample(end: number): Sample {
    let taps: Set<Direction> | undefined
    while (this.changes.length && this.changes[0].at < end) {
      const next = this.changes.shift()!
      // 同一步内按下又松开的动作至少生效一步，连续轴只取最新位置。
      if (next.keys !== this.sampled.keys) {
        for (const key of next.keys) {
          if (!this.sampled.keys.has(key)) (taps ??= new Set()).add(key)
        }
      }
      this.sampled = next
    }
    if (!taps) return this.sampled
    return { keys: new Set([...this.sampled.keys, ...taps]), stick: this.sampled.stick }
  }

  clear() {
    this.held.clear()
    this.changes.length = 0
    this.sampled = this.current = { keys: new Set(), stick: center }
  }
}
