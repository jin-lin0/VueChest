import { reactive } from 'vue'

export interface GamepadControlState {
  steer: number
  throttle: number
  brake: number
  action: boolean
}

interface GamepadButtonState {
  action: boolean
  reset: boolean
  pause: boolean
}

interface RacingGamepadCallbacks {
  onAction: (player: number) => void
  onReset: (player: number) => void
  onPauseToggle: () => void
  onGasStart: (player: number) => void
}

const EMPTY_CONTROLS: GamepadControlState = {
  steer: 0,
  throttle: 0,
  brake: 0,
  action: false,
}

export function gamepadControlState(pad: Gamepad): GamepadControlState & GamepadButtonState {
  const axisX = pad.axes[0] ?? 0
  const stick = (-Math.sign(axisX) * Math.max(0, Math.abs(axisX) - 0.18)) / 0.82
  const dpad = Number(Boolean(pad.buttons[14]?.pressed)) - Number(Boolean(pad.buttons[15]?.pressed))
  const trigger = (index: number) => {
    const value = pad.buttons[index]?.value ?? 0
    return value > 0.08 ? value : 0
  }
  return {
    steer: dpad || stick || 0,
    throttle: trigger(7),
    brake: trigger(6),
    action: Boolean(pad.buttons[0]?.pressed),
    reset: Boolean(pad.buttons[1]?.pressed),
    pause: Boolean(pad.buttons[9]?.pressed),
  }
}

export function useRacingGamepads(callbacks: RacingGamepadCallbacks) {
  const controls = reactive<[GamepadControlState, GamepadControlState]>([
    { ...EMPTY_CONTROLS },
    { ...EMPTY_CONTROLS },
  ])
  const previousButtons = new Map<number, GamepadButtonState>()

  function clearControl(index: number) {
    Object.assign(controls[index], EMPTY_CONTROLS)
  }

  function pollGamepads() {
    if (!navigator.getGamepads) return
    const connected = Array.from(navigator.getGamepads())
      .filter((pad): pad is Gamepad => Boolean(pad))
      .slice(0, 2)

    for (let playerIndex = 0; playerIndex < 2; playerIndex++) {
      const pad = connected[playerIndex]
      if (!pad) {
        clearControl(playerIndex)
        continue
      }

      const next = gamepadControlState(pad)
      Object.assign(controls[playerIndex], next)
      const previous = previousButtons.get(pad.index) ?? {
        action: false,
        reset: false,
        pause: false,
      }
      const player = playerIndex + 1
      if (next.action && !previous.action) callbacks.onAction(player)
      if (next.reset && !previous.reset) callbacks.onReset(player)
      if (next.pause && !previous.pause) callbacks.onPauseToggle()
      if (next.throttle > 0) callbacks.onGasStart(player)
      previousButtons.set(pad.index, {
        action: next.action,
        reset: next.reset,
        pause: next.pause,
      })
    }
  }

  return { gamepadControls: controls, pollGamepads }
}
