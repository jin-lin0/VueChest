/** 仅以比赛帧推进。回调返回 true 表示效果结束，新增效果从下一帧开始。 */
export function createRaceEffects() {
  type Effect = (delta: number) => boolean
  const effects: Effect[] = []

  function add(effect: Effect) {
    effects.push(effect)
  }

  function after(seconds: number, action: () => void) {
    add((delta) => {
      seconds -= delta
      if (seconds > 0) return false
      action()
      return true
    })
  }

  function tick(delta: number) {
    for (let i = effects.length - 1; i >= 0; i--) {
      if (effects[i](delta)) effects.splice(i, 1)
    }
  }

  function clear() {
    effects.length = 0
  }

  return { add, after, tick, clear }
}
