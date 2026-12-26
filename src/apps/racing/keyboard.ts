import type { RacingSettings } from './game'

export interface RacingKeyboardControls {
  p1Left: boolean
  p1Right: boolean
  p1Gas: boolean
  p1Brake: boolean
  p1Action: boolean
  p2Left: boolean
  p2Right: boolean
  p2Gas: boolean
  p2Brake: boolean
  p2Action: boolean
}

type KeyboardControl = keyof RacingKeyboardControls

const KEY_BINDINGS: Array<{ binding: string; control: KeyboardControl }> = [
  { binding: 'p1Left', control: 'p1Left' },
  { binding: 'p1Right', control: 'p1Right' },
  { binding: 'p1Gas', control: 'p1Gas' },
  { binding: 'p1Brake', control: 'p1Brake' },
  { binding: 'p1Action', control: 'p1Action' },
  { binding: 'p2Left', control: 'p2Left' },
  { binding: 'p2Right', control: 'p2Right' },
  { binding: 'p2Gas', control: 'p2Gas' },
  { binding: 'p2Brake', control: 'p2Brake' },
  { binding: 'p2Action', control: 'p2Action' },
]

export function createRacingKeyboardControls(): RacingKeyboardControls {
  return {
    p1Left: false,
    p1Right: false,
    p1Gas: false,
    p1Brake: false,
    p1Action: false,
    p2Left: false,
    p2Right: false,
    p2Gas: false,
    p2Brake: false,
    p2Action: false,
  }
}

interface RacingKeyboardHandlerOptions {
  settings: RacingSettings
  controls: RacingKeyboardControls
  getGameState: () => 'menu' | 'countdown' | 'playing' | 'paused' | 'result' | 'replay'
  getGameMode: () => 'single' | 'multi'
  isPanelOpen: () => boolean
  onMenuPreviousCar: () => void
  onMenuNextCar: () => void
  onGasStart: (player: 1 | 2) => void
  onAction: (player: 1 | 2) => void
  onReset: (player: 1 | 2) => void
  onPause: () => void
}

export function createRacingKeyboardHandlers(options: RacingKeyboardHandlerOptions) {
  function keyValue(event: KeyboardEvent) {
    return event.key.length === 1 ? event.key.toLowerCase() : event.key
  }

  function applyKeyBinding(key: string, value: boolean) {
    const binding = KEY_BINDINGS.find(
      (candidate) => options.settings.keyBindings[candidate.binding] === key,
    )
    if (binding) options.controls[binding.control] = value
  }

  function onKeyDown(event: KeyboardEvent) {
    const gameState = options.getGameState()
    if ((event.metaKey || event.ctrlKey || event.altKey) && event.key.length === 1) return
    if (options.isPanelOpen() || event.defaultPrevented || (event.repeat && event.key === 'Escape'))
      return
    if (gameState === 'menu') {
      if (event.key === 'ArrowLeft') {
        options.onMenuPreviousCar()
        return
      }
      if (event.key === 'ArrowRight') options.onMenuNextCar()
      return
    }
    if (gameState !== 'playing' && gameState !== 'countdown') return
    if (event.key === 'Escape') {
      event.preventDefault()
      options.onPause()
      return
    }

    const key = keyValue(event)
    if (Object.values(options.settings.keyBindings).includes(key)) event.preventDefault()
    if (key === options.settings.keyBindings.p1Gas) options.onGasStart(1)
    if (key === options.settings.keyBindings.p2Gas && options.getGameMode() === 'multi')
      options.onGasStart(2)
    applyKeyBinding(key, true)

    if (!event.repeat && key === options.settings.keyBindings.p1Action) options.onAction(1)
    if (
      options.getGameMode() === 'multi' &&
      !event.repeat &&
      key === options.settings.keyBindings.p2Action
    )
      options.onAction(2)
    if (!event.repeat && gameState === 'playing' && key === options.settings.keyBindings.p1Reset)
      options.onReset(1)
    if (
      !event.repeat &&
      gameState === 'playing' &&
      options.getGameMode() === 'multi' &&
      key === options.settings.keyBindings.p2Reset
    )
      options.onReset(2)
  }

  function onKeyUp(event: KeyboardEvent) {
    applyKeyBinding(keyValue(event), false)
  }

  return { onKeyDown, onKeyUp }
}
