import { describe, expect, it, vi } from 'vitest'
import { DEFAULT_RACING_SETTINGS } from '../game'
import { createRacingKeyboardControls, createRacingKeyboardHandlers } from '../keyboard'

const keyEvent = (key: string, repeat = false) =>
  ({ key, repeat, preventDefault: vi.fn() }) as unknown as KeyboardEvent

function setup(
  state: 'menu' | 'countdown' | 'playing' | 'paused' | 'result' | 'replay' = 'playing',
) {
  const controls = createRacingKeyboardControls()
  const events = {
    previous: vi.fn(),
    next: vi.fn(),
    gasStart: vi.fn(),
    action: vi.fn(),
    reset: vi.fn(),
    pause: vi.fn(),
  }
  const isPanelOpen = vi.fn(() => false)
  const handlers = createRacingKeyboardHandlers({
    settings: {
      ...DEFAULT_RACING_SETTINGS,
      keyBindings: { ...DEFAULT_RACING_SETTINGS.keyBindings },
    },
    controls,
    isPanelOpen,
    getGameState: () => state,
    getGameMode: () => 'multi',
    onMenuPreviousCar: events.previous,
    onMenuNextCar: events.next,
    onGasStart: events.gasStart,
    onAction: events.action,
    onReset: events.reset,
    onPause: events.pause,
  })
  return { controls, events, handlers, isPanelOpen }
}

describe('racing keyboard handlers', () => {
  it('maps configured driving keys symmetrically on keydown and keyup', () => {
    const { controls, handlers } = setup()

    handlers.onKeyDown(keyEvent('w'))
    expect(controls.p1Gas).toBe(true)

    handlers.onKeyUp(keyEvent('W'))
    expect(controls.p1Gas).toBe(false)
  })

  it('uses arrow keys to change the menu car without activating driving controls', () => {
    const { controls, events, handlers } = setup('menu')

    handlers.onKeyDown(keyEvent('ArrowLeft'))

    expect(events.previous).toHaveBeenCalledOnce()
    expect(controls.p2Left).toBe(false)
  })

  it('配置面板、暂停和结算不会切车或写入驾驶状态', () => {
    for (const state of ['menu', 'paused', 'result'] as const) {
      const { handlers, controls, events, isPanelOpen } = setup(state)
      isPanelOpen.mockReturnValue(state === 'menu')
      for (const key of ['ArrowRight', 'w', ' ']) handlers.onKeyDown(keyEvent(key))
      expect(events.next).not.toHaveBeenCalled()
      expect(events.action).not.toHaveBeenCalled()
      expect(controls).toEqual(createRacingKeyboardControls())
    }
  })

  it('routes one-shot action, reset and pause commands', () => {
    const { events, handlers } = setup()

    handlers.onKeyDown(keyEvent(' '))
    handlers.onKeyDown(keyEvent('r'))
    handlers.onKeyDown(keyEvent('Escape'))

    expect(events.action).toHaveBeenCalledWith(1)
    expect(events.reset).toHaveBeenCalledWith(1)
    expect(events.pause).toHaveBeenCalledOnce()
  })
})
