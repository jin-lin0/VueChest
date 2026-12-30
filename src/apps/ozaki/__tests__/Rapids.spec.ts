// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createApp, nextTick, type App } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import Rapids from '../Rapids.vue'
import OzakiApp from '../App.vue'
import GameCenter from '../../game-center/App.vue'
import { exportGameArchive, importGameArchive } from '../../game-center/archive'
import { loadGameProfile, saveGameProfile, scoreCategory } from '../../game-center/profile'
import { distance, gates, maxHull, Run, type Direction } from '../course'
import { drills } from '../drills'
import type { RunPose } from '../motion'
import { airReplay, approachReplays, archReplay, carveReplay, drillInput, dynoReplay, lockReplay, railReplay, replays, riskReplays, rollReplays, spotReplays, spinReplay, tubeReplay, twistReplays } from './replay'

const storage = vi.hoisted(() => new Map<string, unknown>())
vi.mock('@/lib/storage', () => ({
  RECOVERY_KEY: 'data-manager:recovery',
  importAllData: async (data: Record<string, unknown>) => {
    for (const [key, value] of Object.entries(data)) storage.set(key, structuredClone(value))
  },
  getStorage: (key: string, fallback: unknown) => storage.get(key) ?? fallback,
  setStorage: (key: string, value: unknown) => storage.set(key, structuredClone(value)),
}))
vi.mock('@/apps/game-center/useGameBack', () => ({ useGameBack: () => vi.fn() }))

const renderer = vi.hoisted(() => ({ prepareStage: vi.fn(), render: vi.fn(), resize: vi.fn(), dispose: vi.fn() }))
vi.mock('../river3d', () => ({
  River3DRenderer: class {
    prepareStage = renderer.prepareStage
    render = renderer.render
    resize = renderer.resize
    dispose = renderer.dispose
  },
}))

let app: App
let root: HTMLDivElement
let motionPreference: MediaQueryList
let touchPreference: MediaQueryList
let portraitPreference: MediaQueryList
const frames = new Map<number, FrameRequestCallback>()
const finish = vi.fn()
const practiceFinish = vi.fn()
const exit = vi.fn()
let nextId = 0
let frameTime = 0

function tick(now: number) {
  frameTime = now
  const pending = Array.from(frames.values())
  frames.clear()
  pending.forEach((fn) => fn(now))
}

function key(type: 'keydown' | 'keyup', keyName: Direction | 'Enter', time = frameTime) {
  const event = new KeyboardEvent(type, { key: keyName })
  Object.defineProperty(event, 'timeStamp', { value: time })
  window.dispatchEvent(event)
}

function mobilePad() {
  const joystick = root.querySelector<HTMLButtonElement>('.joystick')!
  const action = root.querySelector<HTMLButtonElement>('.mobile-action.primary')!
  const stance = root.querySelector<HTMLButtonElement>('.stance')
  const trick = root.querySelector<HTMLButtonElement>('.trick')
  const rail = joystick.classList.contains('rail')
  const buttons: [Direction, HTMLButtonElement][] = [[rail ? 'ArrowUp' : 'Space', action]]
  if (stance) buttons.push(['ArrowDown', stance])
  if (trick) buttons.push(['Space', trick])
  joystick.setPointerCapture = vi.fn()
  for (const [, button] of buttons) button.setPointerCapture = vi.fn()
  vi.spyOn(joystick, 'getBoundingClientRect').mockReturnValue(new DOMRect(20, 500, 140, 140))
  function pointer(target: HTMLElement, type: string, id: number, at: number, dx = 0, dy = 0) {
    const event = new PointerEvent(type, { pointerId: id, pointerType: 'touch', button: 0 })
    Object.defineProperties(event, {
      clientX: { value: 90 + dx }, clientY: { value: 570 + dy }, timeStamp: { value: at },
    })
    target.dispatchEvent(event)
  }
  let dragging = false
  let pressed = new Set<Direction>()
  function apply(keys: ReadonlySet<Direction>, at: number) {
    const horizontal = Number(keys.has('ArrowRight')) - Number(keys.has('ArrowLeft'))
    const vertical = rail ? 0 : Number(keys.has('ArrowDown')) - Number(keys.has('ArrowUp'))
    const moving = !!(horizontal || vertical)
    if (moving || dragging) {
      pointer(joystick, !moving ? 'pointerup' : dragging ? 'pointermove' : 'pointerdown', 9, at, horizontal * 50, vertical * 50)
      dragging = moving
    }
    buttons.forEach(([key, button], index) => {
      if (pressed.has(key) !== keys.has(key)) pointer(button, keys.has(key) ? 'pointerdown' : 'pointerup', 4 + index, at)
    })
    pressed = new Set(keys)
  }
  return { joystick, action, stance, trick, pointer, apply }
}

function changeMedia(media: MediaQueryList, matches: boolean) {
  media.dispatchEvent(Object.assign(new Event('change'), { matches }))
}

async function launch() {
  await Promise.resolve()
  await nextTick()
  root.querySelector<HTMLButtonElement>('.launch')!.click()
  await nextTick()
  expect(root.querySelector('.running')).toBeTruthy()
  expect(root.querySelector('[aria-label="减速"]')).toBeNull()
}

beforeEach(() => {
  storage.clear()
  vi.clearAllMocks()
  frameTime = 0
  motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)')
  touchPreference = window.matchMedia('(any-pointer: coarse)')
  portraitPreference = window.matchMedia('(orientation: portrait)')
  Object.defineProperty(touchPreference, 'matches', { value: true })
  vi.spyOn(window, 'matchMedia').mockImplementation(query => {
    if (query.includes('any-pointer')) return touchPreference
    if (query.includes('orientation')) return portraitPreference
    return motionPreference
  })
  vi.stubGlobal('requestAnimationFrame', (fn: FrameRequestCallback) => {
    frames.set(++nextId, fn)
    return nextId
  })
  vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id))
  root = document.createElement('div')
  document.body.append(root)
  app = createApp(Rapids, { best: Infinity, progress: { completed: 0, score: 0, seconds: 0 }, onFinish: finish, onPracticeFinish: practiceFinish, onExit: exit })
  app.mount(root)
})

afterEach(() => {
  if (root.hasChildNodes()) app.unmount()
  root.remove()
  Reflect.deleteProperty(document, 'hidden')
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  frames.clear()
})

it.each([30, 60, 90, 120, 144])('%i Hz 相同操控下过门、触礁、撞岸和结算与固定步进一致', async (hz) => {
  // 在各刷新率共有的时间点改变按键，先独立跑出逐步判定和艇位。
  const reference = new Run()
  reference.start()
  const keys = new Set<Direction>(['ArrowUp'])
  const effects = []
  const path = [{ meters: 0, x: 0 }]
  for (let i = 0; i < 600 && reference.phase === 'running'; i++) {
    if (i === 10 || i === 420) keys.add('ArrowLeft')
    if (i === 40) keys.delete('ArrowLeft')
    effects.push(reference.step(1 / 60, keys))
    path.push({ meters: reference.meters, x: reference.x })
  }
  expect(effects.filter(Boolean)).toEqual(['gate', 'hit', 'hit', 'hit'])
  const steps = vi.spyOn(Run.prototype, 'step')
  await launch()
  key('keydown', 'ArrowUp')
  let last = 0
  for (let i = 0; i <= hz * 10 && frames.size; i++) {
    tick(100 + i * 1000 / hz)
    if (i === hz / 6 || i === hz * 7) key('keydown', 'ArrowLeft')
    if (i === hz * 2 / 3) key('keyup', 'ArrowLeft')
    const pose: RunPose = renderer.render.mock.lastCall![0]
    const time = i * 60 / hz
    if (time < 1 || pose.phase !== 'running') continue
    const n = Math.floor(time)
    const a = path[n - 1]
    const b = path[n]
    expect(pose.meters).toBeCloseTo(a.meters + (b.meters - a.meters) * (time - n), 7)
    expect(pose.x).toBeCloseTo(a.x + (b.x - a.x) * (time - n), 7)
    if (time > 1) expect(pose.meters).toBeGreaterThan(last)
    last = pose.meters
  }
  expect(steps.mock.results.map(({ value }) => value)).toEqual(effects)
  expect(finish).toHaveBeenCalledExactlyOnceWith(reference)
  expect(frames.size).toBe(0)
  await nextTick()
  await launch()
  tick(15_000)
  expect(renderer.render.mock.lastCall![0]).toMatchObject({ meters: 0, x: 0, seconds: 0, immunity: 0 })
  expect(frames.size).toBe(1)
})

it.each([60, 144])('%i Hz 全程通过八道旗门，冲线只结算一次，下一项不沿用按键', async (hz) => {
  await launch()
  tick(100)
  const recording = replays[0]
  let held = new Set<Direction>()
  let next = 0
  for (let i = 1; frames.size && i < 70 * hz; i++) {
    const elapsed = i * 1000 / hz
    while (next < recording.length && next * 200 <= elapsed) {
      const keys = recording[next]
      for (const k of held) if (!keys.has(k)) key('keyup', k, 100 + next * 200)
      for (const k of keys) if (!held.has(k)) key('keydown', k, 100 + next * 200)
      held = keys
      next++
    }
    tick(100 + elapsed)
  }
  expect(finish).toHaveBeenCalledOnce()
  const result: Run = finish.mock.lastCall![0]
  expect(result).toMatchObject({ phase: 'won', meters: distance, passed: gates.length, hull: maxHull, stylePoints: 1440, score: 6276 })
  expect(result.seconds).toBeCloseTo(63.2, 7)
  expect(renderer.render.mock.lastCall![0].meters).toBe(distance)
  expect(frames.size).toBe(0)
  await nextTick()
  root.querySelector<HTMLButtonElement>('.launch')!.click()
  await nextTick()
  expect(root.textContent).toContain('高空跳伞')
  await launch()
  tick(65_000)
  tick(65_100)
  const reference = new Run(1)
  reference.start()
  for (let step = 0; step < 5; step++) reference.step(1 / 60, new Set())
  expect(renderer.render.mock.lastCall![0].meters).toBeCloseTo(reference.meters, 7)
  expect(finish).toHaveBeenCalledOnce()
})

it('首帧时间戳为零时不丢失第一步，长帧最多补六步', async () => {
  await launch()
  const steps = vi.spyOn(Run.prototype, 'step')
  tick(0)
  tick(1000 / 60)
  expect(steps).toHaveBeenCalledTimes(1)
  tick(500)
  expect(steps).toHaveBeenCalledTimes(7)
})

it('帧间隔不均时按发生时刻处理短按，补算和插值都与逐步模拟一致', async () => {
  const reference = new Run()
  reference.start()
  const path = [{ meters: 0, x: 0, drift: 0 }]
  const input = new Set<Direction>()
  for (let i = 0; i < 120; i++) {
    if (i === 1) input.add('ArrowUp')
    if (i === 2) input.add('ArrowLeft')
    if (i === 4) input.delete('ArrowLeft')
    if (i === 16) input.add('ArrowRight')
    if (i === 31) input.delete('ArrowRight')
    if (i === 40) input.delete('ArrowUp')
    reference.step(1 / 60, input)
    path.push({ meters: reference.meters, x: reference.x, drift: reference.drift })
  }
  const events = [
    [1000 / 60, 'keydown', 'ArrowUp'], [39, 'keydown', 'ArrowLeft'], [4000 / 60, 'keyup', 'ArrowLeft'],
    [279, 'keydown', 'ArrowRight'], [530, 'keyup', 'ArrowRight'], [667, 'keyup', 'ArrowUp'],
  ] as const
  const steps = vi.spyOn(Run.prototype, 'step')
  await launch()
  tick(100)
  const intervals = [8, 83, 5, 11, 23, 31, 7, 19, 46]
  let elapsed = 0
  let next = 0
  for (let i = 0; elapsed < 2000; i++) {
    elapsed = Math.min(2000, elapsed + intervals[i % intervals.length])
    while (next < events.length && events[next][0] <= elapsed) {
      const [at, type, direction] = events[next++]
      key(type, direction, 100 + at)
    }
    tick(100 + elapsed)
    const time = elapsed * 60 / 1000
    const n = Math.floor(time)
    expect(steps).toHaveBeenCalledTimes(n)
    const pose: RunPose = renderer.render.mock.lastCall![0]
    for (const field of ['meters', 'x', 'drift'] as const) {
      const from = path[Math.max(n - 1, 0)][field]
      expect(pose[field]).toBeCloseTo(from + (path[n][field] - from) * (time - n), 7)
    }
  }
})

it('两帧之间的触控按下和取消只作用于对应的步，暂停不保留待处理的按键', async () => {
  await launch()
  tick(100)
  const { joystick, pointer } = mobilePad()
  const steps = vi.spyOn(Run.prototype, 'step')
  pointer(joystick, 'pointerdown', 9, 120, 50)
  pointer(joystick, 'pointercancel', 9, 150)
  tick(180)
  expect(steps.mock.calls.map(([, , stick]) => stick?.x)).toEqual([0, 1, 1, 0])
  key('keydown', 'ArrowLeft', 185)
  window.dispatchEvent(new Event('blur'))
  await nextTick()
  await launch()
  tick(1000)
  tick(1030)
  expect(steps.mock.lastCall![1].size).toBe(0)
})

it('120 Hz 绘制在两次模拟之间平滑移动，暂停或恢复不跳帧', async () => {
  await launch()
  const reference = new Run()
  reference.start()
  reference.step(1 / 60, new Set())
  const first = reference.meters
  reference.step(1 / 60, new Set())
  const position = () => renderer.render.mock.lastCall![0].meters
  tick(100)
  tick(100 + 2000 / 60)
  expect(position()).toBeCloseTo(first, 6)
  tick(100 + 2500 / 60)
  const halfway = position()
  expect(halfway).toBeCloseTo((first + reference.meters) / 2, 6)
  window.dispatchEvent(new Event('blur'))
  await nextTick()
  await launch()
  tick(5500)
  expect(position()).toBe(halfway)
  tick(5500 + 500 / 60)
  expect(position()).toBeCloseTo(reference.meters, 6)
})

it('WebGL 上下文丢失立即暂停，恢复后等待玩家继续，卸载停止帧循环', async () => {
  await launch()
  tick(100)
  tick(150)
  const canvas = root.querySelector('canvas')!
  Object.defineProperties(canvas, { clientWidth: { value: 960 }, clientHeight: { value: 540 } })
  const lost = new Event('webglcontextlost', { cancelable: true })
  canvas.dispatchEvent(lost)
  await nextTick()
  expect(lost.defaultPrevented).toBe(true)
  expect(frames.size).toBe(0)
  expect(root.querySelector('[role="alert"]')).toBeTruthy()
  renderer.render.mockClear()
  expect(renderer.dispose).toHaveBeenCalledOnce()
  const resume = Promise.withResolvers<void>()
  renderer.prepareStage.mockReturnValueOnce(resume.promise)
  canvas.dispatchEvent(new Event('webglcontextrestored'))
  await nextTick()
  expect(renderer.prepareStage).toHaveBeenCalledTimes(2)
  expect(root.querySelector('.launch:disabled')).toBeTruthy()
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
  expect(frames.size).toBe(0)
  expect(renderer.render).not.toHaveBeenCalled()
  resume.resolve()
  await resume.promise
  await nextTick()
  expect(renderer.render).toHaveBeenCalledOnce()
  expect(renderer.render.mock.lastCall![0].seconds).toBeGreaterThan(0)
  expect(root.querySelector('.paused')).toBeTruthy()
  expect(frames.size).toBe(0)
  await launch()
  expect(frames.size).toBe(1)
  app.unmount()
  expect(renderer.dispose).toHaveBeenCalledTimes(2)
  expect(frames.size).toBe(0)
  canvas.dispatchEvent(new Event('webglcontextrestored'))
  expect(frames.size).toBe(0)
})

it('系统切换减少动态效果时待机只绘制静帧，行驶中的帧循环保持唯一', async () => {
  function change(reduce: boolean) {
    Object.defineProperty(motionPreference, 'matches', { value: reduce, configurable: true })
    motionPreference.dispatchEvent(new Event('change'))
  }
  tick(100)
  expect(frames.size).toBe(1)
  renderer.render.mockClear()
  change(true)
  expect(frames.size).toBe(0)
  expect(renderer.render).toHaveBeenCalledOnce()
  expect(renderer.render.mock.lastCall![3]).toBe(true)
  change(false)
  expect(frames.size).toBe(1)
  await launch()
  tick(200)
  change(true)
  tick(250)
  expect(frames.size).toBe(1)
  expect(renderer.render.mock.lastCall!.slice(2)).toEqual([0, true, 0.05])
  app.unmount()
  renderer.render.mockClear()
  change(false)
  expect(frames.size).toBe(0)
  expect(renderer.render).not.toHaveBeenCalled()
})

it('切到后台不消耗帧，回到前台不自动开船或计入暂停时长', async () => {
  await launch()
  tick(200)
  tick(250)
  const seconds = renderer.render.mock.lastCall![0].seconds
  expect(seconds).toBeGreaterThan(0)
  Object.defineProperty(document, 'hidden', { value: true, configurable: true })
  document.dispatchEvent(new Event('visibilitychange'))
  expect(frames.size).toBe(0)
  Object.defineProperty(document, 'hidden', { value: false, configurable: true })
  document.dispatchEvent(new Event('visibilitychange'))
  await nextTick()
  expect(root.querySelector('.paused')).toBeTruthy()
  await launch()
  tick(12_000)
  expect(renderer.render.mock.lastCall![0].seconds).toBe(seconds)
  expect(renderer.render.mock.lastCall![4]).toBe(0)
})

async function expectSpaceBlocked(phase: '.paused' | '.won' | '.lost') {
  const button = root.querySelector<HTMLButtonElement>('.launch')!
  for (const target of [document.body, button]) {
    target.focus()
    for (const repeat of [false, true]) {
      const event = new KeyboardEvent('keydown', { key: ' ', code: 'Space', repeat, bubbles: true, cancelable: true })
      target.dispatchEvent(event)
      expect(event.defaultPrevented).toBe(true)
    }
    target.dispatchEvent(new KeyboardEvent('keyup', { key: ' ', code: 'Space', bubbles: true }))
    await nextTick()
    expect(root.querySelector(phase)).toBeTruthy()
    expect(frames.size).toBe(0)
  }
  button.blur()
}

it.each(['Enter', 'Escape'])('暂停时空格和长按都不继续，%s 可以恢复', async resume => {
  await launch()
  tick(100)
  tick(200)
  window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', code: 'Space' }))
  await nextTick()
  expect(root.querySelector('.paused')).toBeTruthy()
  await expectSpaceBlocked('.paused')
  window.dispatchEvent(new KeyboardEvent('keydown', { key: resume }))
  await nextTick()
  expect(root.querySelector('.running')).toBeTruthy()
  expect(frames.size).toBe(1)
})

it('滑雪失焦暂停后，空格不会继续或带入动作，点击继续后仍能用空格转体', async () => {
  await click('.practice')
  await click('.roster button:nth-child(6)')
  await launch()
  tick(100)
  window.dispatchEvent(new Event('blur'))
  await nextTick()
  window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', code: 'Space' }))
  window.dispatchEvent(new KeyboardEvent('keyup', { key: ' ', code: 'Space' }))
  await nextTick()
  expect(root.querySelector('.paused')).toBeTruthy()
  const steps = vi.spyOn(Run.prototype, 'step')
  await launch()
  tick(5000)
  tick(5020)
  expect(steps.mock.lastCall![1].size).toBe(0)
  const press = new KeyboardEvent('keydown', { key: ' ', code: 'Space' })
  Object.defineProperty(press, 'timeStamp', { value: 5022 })
  window.dispatchEvent(press)
  tick(5040)
  expect(steps.mock.lastCall![1].has('Space')).toBe(true)
})

function sendRecording(index: number, recording = replays[index], hz?: number, stopAtFinish = false) {
  let next = 0
  let held = new Set<Direction>()
  const intervals = [31, 47, 83, 17, 63, 7]
  const start = frameTime + 250
  tick(start)
  for (let elapsed = 0, i = 0; frames.size && elapsed < 75000; i++) {
    elapsed = hz ? (i+1)*1000/hz : elapsed+intervals[i % intervals.length]
    while (next < recording.length && next * 200 <= elapsed) {
      const keys = recording[next]
      for (const k of held) if (!keys.has(k)) key('keyup', k, start + next * 200)
      for (const k of keys) if (!held.has(k)) key('keydown', k, start + next * 200)
      held = keys
      next++
    }
    tick(start + elapsed)
    if (stopAtFinish && renderer.render.mock.lastCall![0].phase==='won') break
  }
}

async function click(selector: string) {
  root.querySelector<HTMLButtonElement>(selector)!.click()
  await nextTick()
}

it.each(['失手', '通关'])('连闯%s后空格不跳过分数，回车仍可继续', async outcome => {
  const win = outcome === '通关'
  const phase = win ? '.won' : '.lost'
  await nextTick()
  window.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', code: 'Space' }))
  window.dispatchEvent(new KeyboardEvent('keyup', { key: ' ', code: 'Space' }))
  await nextTick()
  expect(root.querySelector('.running')).toBeTruthy()
  sendRecording(0, win ? replays[0] : [])
  await nextTick()
  expect(root.querySelector(phase)).toBeTruthy()
  const score = () => root.querySelector('dl div:last-child dd')?.textContent
  const points = String(finish.mock.lastCall![0].score)
  expect(score()).toBe(points)
  await expectSpaceBlocked(phase)
  expect(score()).toBe(points)
  expect(finish).toHaveBeenCalledOnce()
  key('keydown', 'Enter')
  await nextTick()
  expect(root.querySelector(win ? '.ready' : '.running')).toBeTruthy()
})

it('同一画布连续完成八项，切换时保留静音，完成后回到起点', async () => {
  const canvas = root.querySelector('canvas')
  await click('[aria-label="静音"]')
  for (let i = 0; i < 8; i++) {
    expect(root.querySelector('[aria-label="开启声音"]')).toBeTruthy()
    expect(root.querySelector('canvas')).toBe(canvas)
    await launch()
    sendRecording(i)
    await nextTick()
    expect(finish).toHaveBeenCalledTimes(i+1)
    expect(finish.mock.lastCall![0]).toMatchObject({stage:i,phase:'won'})
    expect(root.textContent).toContain(i===7 ? '八项完成' : '下一项')
    expect(frames.size).toBe(0)
    await click('.launch')
  }
  expect(root.textContent).toContain('开始漂流')
  expect(renderer.dispose).not.toHaveBeenCalled()
})

it('八项连续用摇杆和动作键完成险线，与相同指令的固定步进结果一致', async () => {
  const recordings = [riskReplays[0], rollReplays[1], spotReplays[2], railReplay, archReplay, carveReplay, lockReplay, riskReplays[7]]
  for (const [stage, recording] of recordings.entries()) {
    await launch()
    const reference = new Run(stage as Run['stage'])
    reference.start()
    const { apply, joystick, action } = mobilePad()
    expect(root.querySelectorAll('.mobile-controls button')).toHaveLength([3, 5, 6].includes(stage) ? 4 : 2)
    expect(joystick.classList.contains('rail')).toBe([0, 3, 5, 6].includes(stage))
    expect(joystick.querySelector('.joystick-knob')?.getAttribute('style')).toContain('translate(0px, 0px)')
    expect(action.classList.contains('active')).toBe(false)
    tick(frameTime + 100)
    for (const keys of recording) {
      const start = frameTime
      apply(keys, start)
      for (let step = 0; step < 12; step++) reference.step(1 / 60, keys)
      for (const delta of [27, 94, 122, 200]) tick(start + delta)
      if (reference.phase !== 'running') break
    }
    await nextTick()
    expect(reference.phase).toBe('won')
    expect(finish).toHaveBeenCalledTimes(stage + 1)
    expect(finish.mock.lastCall![0]).toEqual(reference)
    expect(root.querySelector('.mobile-controls')).toBeNull()
    await click('.launch')
  }
})

it.each([30,144,undefined])('%s Hz 及不规则帧间隔下八项险线与固定步进同分，每关只有一条帧循环', async hz => {
  for (let i=0; i<8; i++) {
    const direct = new Run(i as Run['stage'])
    direct.start()
    for (const keys of riskReplays[i]) for (let j=0; j<12; j++) direct.step(1/60,keys)
    await launch()
    expect(frames.size).toBe(1)
    sendRecording(i,riskReplays[i],hz)
    await nextTick()
    expect(finish).toHaveBeenCalledTimes(i+1)
    expect(finish.mock.lastCall![0]).toEqual(direct)
    expect(direct.phase).toBe('won')
    expect(frames.size).toBe(0)
    await click('.launch')
    renderer.render.mockClear()
  }
})

it.each([1,2] as const)('跳伞 %i 俯冲定点后播放卸力动作，停止绘制且不重复结算', async stage => {
  app.unmount()
  app = createApp(Rapids,{best: Infinity,progress:{completed:stage,score:0,seconds:0},onFinish:finish})
  app.mount(root)
  await launch()
  sendRecording(stage,approachReplays[stage],undefined,true)
  await nextTick()
  expect(root.textContent).toContain('俯冲定点')
  expect(finish).toHaveBeenCalledOnce()
  expect(frames.size).toBe(1)
  const end = renderer.render.mock.lastCall![1]
  for (let i=0;i<36 && frames.size;i++) tick(frameTime+50)
  const elapsed = renderer.render.mock.lastCall![1]-end
  expect(elapsed).toBeGreaterThanOrEqual(1.65)
  expect(elapsed).toBeLessThan(1.71)
  expect(frames.size).toBe(0)
  expect(finish).toHaveBeenCalledOnce()
})

it('非均匀帧间隔下四次锁臂连攀，登顶只结算一次', async () => {
  app.unmount()
  app = createApp(Rapids,{best:Infinity,progress:{completed:6,score:0,seconds:0},onFinish:finish})
  app.mount(root)
  await launch()
  sendRecording(6,lockReplay,undefined,true)
  expect(finish).toHaveBeenCalledOnce()
  expect(finish.mock.lastCall![0]).toMatchObject({phase:'won',risks:4,links:4,stylePoints:29000})
})

it.each([30,144,undefined])('攀岩 %s Hz 飞抓登顶后只结算一次，翻过崖沿后停止绘制', async hz => {
  app.unmount()
  app = createApp(Rapids,{best:Infinity,progress:{completed:6,score:0,seconds:0},onFinish:finish})
  app.mount(root)
  await launch()
  expect(root.querySelector('[aria-label="蹬跃"]')).toBeTruthy()
  sendRecording(6,dynoReplay,hz,true)
  const end = renderer.render.mock.lastCall![1]
  expect(finish).toHaveBeenCalledOnce()
  expect(finish.mock.lastCall![0]).toMatchObject({phase:'won',risks:4,links:4,stylePoints:23000})
  for (let i=0;i<48 && frames.size;i++) tick(frameTime+50)
  const elapsed = renderer.render.mock.lastCall![1]-end
  expect(elapsed).toBeGreaterThanOrEqual(2.1)
  expect(elapsed).toBeLessThan(2.16)
  expect(frames.size).toBe(0)
  expect(finish).toHaveBeenCalledOnce()
})

it.each(['normal','reduce','switch'])('最终项入水后切窗冻结时间，结算只触发一次并停绘 · %s', async mode => {
  app.unmount()
  app = createApp(Rapids, { best: Infinity, progress: { completed:7,score:0,seconds:0 }, onFinish:finish })
  app.mount(root)
  function reduce() {
    Object.defineProperty(motionPreference,'matches',{ value:true,configurable:true })
    motionPreference.dispatchEvent(new Event('change'))
  }
  if (mode==='reduce') reduce()
  await launch()
  sendRecording(7,riskReplays[7],144,true)
  const end = renderer.render.mock.lastCall![1]
  expect(finish).toHaveBeenCalledOnce()
  expect(frames.size).toBe(mode==='reduce' ? 0 : 1)
  Object.defineProperty(document,'hidden',{ value:true, configurable:true })
  document.dispatchEvent(new Event('visibilitychange'))
  expect(frames.size).toBe(0)
  tick(frameTime+11000)
  Object.defineProperty(document,'hidden',{ value:false, configurable:true })
  document.dispatchEvent(new Event('visibilitychange'))
  tick(frameTime+50)
  expect(renderer.render.mock.lastCall![1]).toBe(end)
  if (mode==='switch') reduce()
  for (let i=0; i<50 && frames.size; i++) tick(frameTime+50)
  expect(frames.size).toBe(0)
  const last = renderer.render.mock.lastCall!
  if (mode==='normal') {
    expect(last[1]-end).toBeGreaterThanOrEqual(2.25)
    expect(last[1]-end).toBeLessThan(2.31)
  } else {
    expect(last[1]).toBe(end)
    expect(last[3]).toBe(true)
  }
  expect(finish).toHaveBeenCalledOnce()
  renderer.render.mockClear()
  tick(frameTime+1000)
  expect(renderer.render).not.toHaveBeenCalled()
})

it.each(['keyboard','pointer'])('跳水 %s 非均匀帧间隔下展体、转体、压水花，试练独立结算', async mode => {
  await click('.practice')
  await click('.roster button:nth-child(8)')
  await launch()
  const button = root.querySelector<HTMLButtonElement>('[aria-label="展体"]')!
  button.setPointerCapture = vi.fn()
  const labels = new Set<string>()
  const intervals = [41, 7, 62, 24, 17]
  const record = twistReplays[mode==='keyboard' ? 0 : 1]
  let held = new Set<Direction>(), next = 0
  function send(direction: Direction, down: boolean, time: number) {
    if (mode==='keyboard' || direction!=='Space') return key(down ? 'keydown' : 'keyup',direction,time)
    const event = new PointerEvent(down ? 'pointerdown' : 'pointerup',{pointerId:9,button:0})
    Object.defineProperty(event,'timeStamp',{value:time})
    button.dispatchEvent(event)
  }
  tick(100)
  for (let t=0,i=0;t<4600;i++) {
    t += intervals[i%intervals.length]
    while (next<record.length && next*1000/60<=t) {
      const keys = record[next], at = 100+next*1000/60
      for (const k of held) if (!keys.has(k)) send(k,false,at)
      for (const k of keys) if (!held.has(k)) send(k,true,at)
      held = keys
      next++
    }
    tick(100+t)
    await nextTick()
    labels.add(button.getAttribute('aria-label')!)
  }
  expect([...labels]).toEqual(expect.arrayContaining(['展体','转体','展臂','压水花']))
  expect(root.textContent).toContain('转体·定点压水花 +1450')
  expect(finish).not.toHaveBeenCalled()
})

it('试练跳水可用空格展体，完成后回到原来的正式关卡，不覆盖存档', async () => {
  await click('.practice')
  await click('.roster button:nth-child(8)')
  expect(root.textContent).toContain('后仰跳水')
  await launch()
  sendRecording(7)
  await nextTick()
  expect(root.textContent).toContain('试练成功')
  expect(finish).not.toHaveBeenCalled()
  await click('[aria-label="返回"]')
  expect(root.textContent).toContain('激流漂流')
})

it('第三项关闭后点继续可续关，单项练习与失手都不影响最终结算', async () => {
  function open(resume = false) {
    app.unmount()
    app = createApp(OzakiApp, { resume })
    app.mount(root)
  }
  open()
  let points = 0
  let seconds = 0
  for (let i=0; i<8; i++) {
    if (i===3) {
      open(true)
      expect(root.textContent).toContain('巨浪冲浪')
      await click('.practice')
      await click('.roster button:nth-child(8)')
      await launch()
      sendRecording(7)
      await nextTick()
      expect(loadGameProfile().results).toHaveLength(0)
      await click('[aria-label="返回"]')
      expect(root.textContent).toContain('巨浪冲浪')
      await launch()
      for (let n=0; n<750 && frames.size; n++) tick(frameTime+80)
      await nextTick()
      expect(root.textContent).toContain('重试本关')
      expect(loadGameProfile().highScores.some(item => scoreCategory(item) === 4)).toBe(false)
    }
    expect(loadGameProfile().ozaki).toEqual({completed:i, score:points, seconds})
    await launch()
    sendRecording(i)
    await nextTick()
    const result: Run = renderer.render.mock.lastCall![0]
    points += result.score
    seconds += result.seconds
    expect(root.textContent).toContain(points + ' 分')
    const profile = loadGameProfile()
    expect(profile.results.length).toBe(i===7 ? 1 : 0)
    expect(profile.highScores.filter(item => scoreCategory(item) === i + 1 && !item.metadata?.practice))
      .toMatchObject([{ score: result.score, duration: result.seconds }])
    expect(profile.highScores.filter(item => scoreCategory(item) === 'ozaki')).toEqual(profile.results)
    if(i!==2) await click('.launch')
  }
  expect(loadGameProfile().results[0]).toMatchObject({ gameId:'ozaki', score:points, duration:seconds })
  expect(root.textContent).toContain('八项最佳')
  expect(root.textContent).toContain('激流漂流')
})

function mountGameCenter() {
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/', component: GameCenter }] })
  app = createApp(GameCenter).use(router)
  app.mount(root)
  return vi.spyOn(router, 'push').mockResolvedValue(undefined)
}

it('新档首个入口从力之涌现开始连闯，只保留冲浪试练为次入口', async () => {
  app.unmount()
  const push = mountGameCenter()
  expect(root.querySelector('.feature h2')?.textContent).toBe('力之涌现')
  expect(root.querySelector('.series')?.textContent).toContain('01 / 08')
  expect(root.querySelector('.feature p')?.textContent).toContain('激流漂流')
  expect(root.querySelector('.resume')).toBeNull()
  const [journey, practice] = Array.from(root.querySelectorAll<HTMLButtonElement>('.feature-actions button'))
  expect(journey.textContent).toContain('八项连闯')
  journey.click()
  expect(push).toHaveBeenLastCalledWith('/ozaki')
  expect(practice.textContent).toContain('冲浪试练')
  practice.click()
  expect(push).toHaveBeenLastCalledWith('/ozaki?practice=surf')
})

it('冲浪试练分数只显示在对应排行榜，导入或刷新后第一项与续关入口仍分开', async () => {
  app.unmount()
  const progress = { completed: 2, score: 10900, seconds: 98 }
  saveGameProfile({ ...loadGameProfile(), ozaki: progress })
  app = createApp(OzakiApp, { startSurf: true })
  app.mount(root)
  expect(root.textContent).toContain('水之生灵')
  await launch()
  sendRecording(3, airReplay)
  await nextTick()
  const run: Run = renderer.render.mock.lastCall![0]
  expect(run.phase).toBe('won')
  expect(root.textContent).toContain('试练成功')
  expect(root.querySelector('dl div:last-child dd')?.textContent).toBe(String(run.score))
  const formatted = run.score.toLocaleString('zh-CN')
  await click('.rank-button')
  const dialog = document.querySelector('[role="dialog"]')!
  expect(dialog.querySelector('[role="combobox"]')?.textContent).toContain('水之生灵')
  expect(dialog.querySelector('.rank-score')?.textContent).toBe(formatted + '分')
  key('keydown', 'Space')
  expect(root.querySelector('.running')).toBeNull()
  app.unmount()

  const archive = JSON.stringify(exportGameArchive())
  storage.clear()
  await importGameArchive(JSON.parse(archive))
  expect(loadGameProfile()).toMatchObject({
    ozaki: progress, results: [], highScores: [{
      gameId: 'ozaki', score: run.score, duration: run.seconds, metadata: { stage: 4, practice: true },
    }],
  })
  const push = mountGameCenter()
  expect(root.querySelector('.feature h2')?.textContent).toBe('力之涌现')
  expect(root.querySelector('.series')?.textContent).toContain('01 / 08')
  expect(root.querySelector('.feature')?.textContent).not.toContain('最高 ' + formatted + ' 分')
  expect(root.querySelector('.feature-actions button')?.textContent).toContain('从头开始')
  await click('.feature-actions button')
  expect(push).toHaveBeenCalledWith('/ozaki')
  expect(root.querySelector('.resume')?.textContent).toContain('继续第 3 项')
  await click('.resume')
  expect(push).toHaveBeenLastCalledWith('/ozaki?resume=1')
  expect(root.querySelector('.rank-list li')?.textContent).toContain('水之生灵')
  expect(root.querySelector('.rank-score')?.textContent).toBe(formatted + '分')

  saveGameProfile({ ...loadGameProfile(), ozaki: { ...progress, completed: 3 } })
  await click('[aria-label="刷新记录"]')
  expect(root.querySelector('.feature h2')?.textContent).toBe('力之涌现')
  expect(root.querySelector('.series')?.textContent).toContain('01 / 08')
  expect(root.querySelector('.feature')?.textContent).not.toContain('最高 ' + formatted + ' 分')
  expect(root.querySelector('.resume')?.textContent).toContain('继续第 4 项')
  await click('.feature-actions button:last-child')
  expect(push).toHaveBeenLastCalledWith('/ozaki?practice=surf')
})

const savedJourney = { completed: 3, score: 10900, seconds: 98 }

async function openWithSave(props: { startSurf?: boolean; resume?: boolean } = {}) {
  app.unmount()
  saveGameProfile({ ...loadGameProfile(), ozaki: savedJourney })
  app = createApp(OzakiApp, props)
  app.mount(root)
  await nextTick()
}

it('从冲浪试练返回八项挑战时先显示第一项，选择续关才能进入正式第四项', async () => {
  await openWithSave({ startSurf: true })
  expect(root.querySelector('.chapter b')?.textContent).toBe('04')
  expect(root.querySelector('.training')?.textContent).toBe('试练')
  await click('.practice')
  await click('.roster + button')
  expect(root.querySelector('h1')?.textContent).toBe('力之涌现')
  expect(root.querySelector('.chapter b')?.textContent).toBe('01')
  expect(root.querySelector('.training')).toBeNull()
  expect(loadGameProfile().ozaki).toEqual(savedJourney)
  await click('.practice')
  await click('.roster button:nth-child(2)')
  await click('[aria-label="返回"]')
  expect(root.querySelector('h1')?.textContent).toBe('力之涌现')
  await click('.resume')
  expect(root.querySelector('h1')?.textContent).toBe('水之生灵')
  expect(root.querySelector('.training')).toBeNull()
  expect(loadGameProfile().ozaki).toEqual(savedJourney)
})

it('有第四项进度时普通入口仍是第一项，取消重开后能从准备页续关', async () => {
  await openWithSave()
  expect(root.querySelector('h1')?.textContent).toBe('力之涌现')
  expect(root.querySelector('.chapter b')?.textContent).toBe('01')
  expect(root.querySelector('.chapter .done, .training, .scores')).toBeNull()
  expect(root.querySelector('.launch')?.textContent).toContain('开始漂流')
  key('keydown', 'Enter')
  await nextTick()
  expect(document.querySelector('[role="alertdialog"]')?.textContent).toContain('第 4 项')
  key('keydown', 'Enter')
  await nextTick()
  expect(root.querySelector('.running')).toBeNull()
  document.querySelector<HTMLButtonElement>('[role="alertdialog"] [autofocus]')!.click()
  await nextTick()
  expect(loadGameProfile().ozaki).toEqual(savedJourney)
  expect(root.querySelector('.resume')?.textContent).toContain('继续第 4 项')
  await click('.resume')
  expect(root.querySelector('h1')?.textContent).toBe('水之生灵')
  expect(root.querySelector('.chapter b')?.textContent).toBe('04')
  expect(root.querySelectorAll('.chapter .done')).toHaveLength(3)
  expect(root.querySelector('.training, .resume')).toBeNull()
  expect(root.querySelector('.scores')?.textContent).toContain('10900 分')
  await launch()
  sendRecording(3)
  await nextTick()
  expect(loadGameProfile().ozaki.completed).toBe(4)
})

it('重开时试练、确认及失手都保留旧进度，漂流通关后才用新成绩从第二项续玩', async () => {
  await openWithSave()
  await click('.practice')
  await click('.roster button:nth-child(4)')
  await launch()
  sendRecording(3)
  await nextTick()
  expect(loadGameProfile().ozaki).toEqual(savedJourney)
  await click('[aria-label="返回"]')
  expect(root.querySelector('h1')?.textContent).toBe('力之涌现')
  await click('.launch')
  document.querySelector<HTMLButtonElement>('[role="alertdialog"] .danger')!.click()
  await nextTick()
  expect(root.querySelector('.running')).toBeTruthy()
  expect(loadGameProfile().ozaki).toEqual(savedJourney)
  for (let n = 0; n < 900 && frames.size; n++) tick(frameTime + 80)
  await nextTick()
  expect(root.querySelector('.lost')).toBeTruthy()
  expect(loadGameProfile().ozaki).toEqual(savedJourney)
  await launch()
  sendRecording(0)
  await nextTick()
  const run: Run = renderer.render.mock.lastCall![0]
  expect(run.phase).toBe('won')
  expect(loadGameProfile().ozaki).toEqual({ completed: 1, score: run.score, seconds: run.seconds })
  expect(loadGameProfile().highScores.some(item => scoreCategory(item) === 4)).toBe(true)
  await click('.launch')
  expect(root.querySelector('h1')?.textContent).toBe('天之降诞')
  await launch()
  sendRecording(1)
  await nextTick()
  expect(loadGameProfile().ozaki.completed).toBe(2)
})

it('同一物理步内按下和释放也能触发一次起跳', async () => {
  await click('.practice')
  await click('.roster button:nth-child(6)')
  await launch()
  tick(100)
  key('keydown','ArrowUp',103)
  key('keyup','ArrowUp',108)
  const simulate = vi.spyOn(Run.prototype,'step')
  tick(152)
  expect(simulate.mock.results.map((r) => r.value)).toEqual(['jump',undefined,undefined])
})

it('切关首帧尚未准备好时，按钮和键盘都不能提前开赛', async () => {
  await click('.practice')
  let ready!: () => void
  renderer.prepareStage.mockReturnValueOnce(new Promise<void>(resolve => { ready = resolve }))
  await click('.roster button:nth-child(4)')
  expect(root.querySelector('.launch:disabled')).toBeTruthy()
  key('keydown','Space')
  tick(100)
  expect(root.querySelector('.running')).toBeNull()
  expect(frames.size).toBe(0)
  ready()
  await launch()
})

it.each(['加载中', '加载失败'])('单项试练%s时返回仍可退出', async state => {
  await click('.practice')
  const pending = Promise.withResolvers<void>()
  renderer.prepareStage.mockReturnValueOnce(pending.promise)
  await click('.roster button:nth-child(4)')
  if (state === '加载失败') {
    pending.reject(new Error('加载失败'))
    await Promise.resolve()
    await nextTick()
    expect(root.querySelector('[role="alert"]')).toBeTruthy()
  }
  await click('[aria-label="返回"]')
  expect(exit).toHaveBeenCalledOnce()
  expect(finish).not.toHaveBeenCalled()
  app.unmount()
  pending.resolve()
  await nextTick()
  expect(frames.size).toBe(0)
})

it('切关中断重建后忽略旧的加载结果，当前试练准备好才能启动', async () => {
  const pending = Promise.withResolvers<void>()
  const fresh = Promise.withResolvers<void>()
  renderer.prepareStage.mockReturnValueOnce(pending.promise).mockReturnValueOnce(fresh.promise)
  await click('.practice')
  await click('.roster button:nth-child(3)')
  const canvas = root.querySelector('canvas')!
  canvas.dispatchEvent(new Event('webglcontextlost', { cancelable: true }))
  canvas.dispatchEvent(new Event('webglcontextrestored'))
  pending.reject(new Error('旧上下文'))
  await Promise.resolve()
  await nextTick()
  expect(renderer.prepareStage).toHaveBeenLastCalledWith(2, false, expect.objectContaining({ stage:2, phase:'ready' }))
  expect(root.querySelector('[role="alert"]')).toBeNull()
  expect(root.querySelector('.launch:disabled')).toBeTruthy()
  fresh.resolve()
  await launch()
  tick(100)
  expect(renderer.render.mock.lastCall![0]).toMatchObject({stage:2, phase:'running'})
})

it('冲浪试练能连续甩尾、穿筒，试练成绩独立', async () => {
  await click('.practice')
  await click('.roster button:nth-child(4)')
  await launch()
  expect(root.querySelector('[aria-label="腾跃"]')).toBeTruthy()
  sendRecording(3,airReplay)
  expect(renderer.render.mock.lastCall![0]).toMatchObject({phase:'won',feats:9,risks:4,links:4,passed:8})
  expect(finish).not.toHaveBeenCalled()
  await nextTick()
  await expectSpaceBlocked('.won')
  expect(practiceFinish).toHaveBeenCalledOnce()
  await launch()
})

it('冲浪满六组时标记达标，继续计数到八组，实时分数跟随比赛', async () => {
  await click('.practice')
  await click('.roster button:nth-child(4)')
  await launch()
  const { apply } = mobilePad()
  const counts = new Set<string>()
  tick(100)
  for (const keys of railReplay) {
    apply(keys,frameTime)
    tick(frameTime+100)
    tick(frameTime+100)
    await nextTick()
    const count = root.querySelector('.status .met')
    if (count) counts.add(count.textContent!.replace(/\s/g,''))
    if (counts.has('✓8/8')) break
  }
  expect([...counts]).toEqual(['✓6/8','✓7/8','✓8/8'])
  expect(root.querySelector('.live-score')?.textContent).toMatch(/[\d,]+ 分/)
})

it('触控穿筒后腾跃键可蹬浪冲刺，计分后恢复腾跃', async () => {
  await click('.practice')
  await click('.roster button:nth-child(4)')
  await launch()
  const { apply, trick } = mobilePad()
  tick(100)
  for (const keys of tubeReplay) {
    apply(keys,frameTime)
    tick(frameTime+100)
    tick(frameTime+100)
    await nextTick()
    if (trick!.textContent === '冲刺') break
  }
  expect(trick!.getAttribute('aria-label')).toBe('冲刺')
  apply(new Set(['Space']),frameTime)
  tick(frameTime+100)
  await nextTick()
  expect(root.querySelector('.bonus')?.textContent).toContain('蹬浪冲刺')
  expect(root.querySelector('.bonus')?.textContent).toContain('+2250')
  expect(trick!.textContent).toBe('腾跃')
})

it('冲浪时姿态键由下蹲变成抓板，松手提示和落板奖励都出现在本次腾跃', async () => {
  await click('.practice')
  await click('.roster button:nth-child(4)')
  await launch()
  const { joystick, stance, trick, apply } = mobilePad()
  const down = stance!
  expect(down.textContent).toBe('下蹲')
  let held = new Set<Direction>()
  tick(100)
  for (let i=0;i<16;i++) {
    const current = railReplay[i], at = 100+i*200
    if (held.has('ArrowDown') !== current.has('ArrowDown')) {
      expect(down.textContent).toBe(current.has('ArrowDown') ? '抓板' : '松手')
    }
    apply(current, at)
    for (const step of [37,92,163,200]) {
      tick(at+step)
      await nextTick()
    }
    held = current
  }
  expect(joystick.setPointerCapture).toHaveBeenCalledWith(9)
  expect(trick!.setPointerCapture).toHaveBeenCalledWith(6)
  expect(down.textContent).toBe('下蹲')
  expect(root.querySelector('.bonus')?.textContent).toContain('抓板甩尾')
  expect(finish).not.toHaveBeenCalled()
})

it('翼装试练可以用空格完成两次收翼穿窗，试练不写入征程', async () => {
  await click('.practice')
  await click('.roster button:nth-child(5)')
  await launch()
  expect(root.querySelector('[aria-label="收翼"]')).toBeTruthy()
  sendRecording(4,archReplay)
  expect(renderer.render.mock.lastCall![0]).toMatchObject({phase:'won',passed:8,risks:4,links:2,feats:5})
  expect(finish).not.toHaveBeenCalled()
})

it('滑雪试练的空格转体和抱板在不均匀帧间隔下能连续完成', async () => {
  await click('.practice')
  await click('.roster button:nth-child(6)')
  await launch()
  expect(root.querySelector('[aria-label="转体跳"]')).toBeTruthy()
  sendRecording(5,spinReplay)
  expect(renderer.render.mock.lastCall![0]).toMatchObject({phase:'won',hull:3,feats:3,risks:6,passed:12})
  expect(finish).not.toHaveBeenCalled()
})

it('滑雪一边转向一边压刃，松刃后姿态键恢复抱板', async () => {
  await click('.practice')
  await click('.roster button:nth-child(6)')
  await launch()
  const { joystick, apply, stance } = mobilePad()
  const down = stance!
  let held = new Set<Direction>()
  tick(100)
  for (let i=0;i<21;i++) {
    const current = carveReplay[i], at = 100+i*200
    if (held.has('ArrowDown') !== current.has('ArrowDown')) {
      expect(down.textContent).toBe(current.has('ArrowDown') ? '压刃' : '松刃')
    }
    apply(current, at)
    for (const step of [29,87,149,200]) {
      tick(at+step)
      await nextTick()
    }
    held = current
  }
  expect(joystick.setPointerCapture).toHaveBeenCalledWith(9)
  expect(down.textContent).toBe('抱板')
  expect(root.querySelector('.bonus')?.textContent).toContain('压刃穿心')
  expect(finish).not.toHaveBeenCalled()
})

it('漂流上推不冲桨，斜推只转向，回中、拖出边界和松手不触发动作', async () => {
  await launch()
  const { joystick, pointer, action } = mobilePad()
  expect(joystick.querySelector('.joystick-up, .joystick-down')).toBeNull()
  expect(action.textContent).toBe('冲桨')
  const knob = joystick.querySelector<HTMLElement>('.joystick-knob')!
  const steps = vi.spyOn(Run.prototype, 'step')
  pointer(joystick, 'pointerdown', 9, 100, 0, -50)
  tick(100)
  tick(120)
  expect(steps.mock.lastCall?.slice(1)).toEqual([new Set(), { x: 0, y: 0 }])
  expect(joystick.setPointerCapture).toHaveBeenCalledWith(9)
  pointer(joystick, 'pointermove', 9, 125, -46, -46)
  tick(140)
  expect(steps.mock.lastCall?.slice(1)).toEqual([new Set(), { x: -1, y: 0 }])
  pointer(joystick, 'pointermove', 9, 141, 0, 55)
  tick(160)
  expect(steps.mock.lastCall?.slice(1)).toEqual([new Set(), { x: 0, y: 0 }])
  pointer(joystick, 'pointermove', 9, 163, 300)
  tick(185)
  await nextTick()
  expect(steps.mock.lastCall?.slice(1)).toEqual([new Set(), { x: 1, y: 0 }])
  expect(knob.style.transform).toBe('translate(42px, 0px)')
  pointer(joystick, 'pointerup', 9, 190)
  tick(220)
  await nextTick()
  expect(steps.mock.lastCall?.slice(1)).toEqual([new Set(), { x: 0, y: 0 }])
  expect(knob.style.transform).toBe('translate(0px, 0px)')
  expect(joystick.getBoundingClientRect).toHaveBeenCalledOnce()
})

it('双指同时转向和冲桨，摇杆忽略其他触点，丢失捕获不松开动作键', async () => {
  await launch()
  const { joystick, action, pointer } = mobilePad()
  const steps = vi.spyOn(Run.prototype, 'step')
  tick(100)
  pointer(joystick, 'pointerdown', 9, 101, -42)
  pointer(action, 'pointerdown', 4, 105)
  pointer(joystick, 'pointerdown', 5, 110, 40)
  pointer(joystick, 'pointermove', 5, 112, 42)
  pointer(joystick, 'pointerup', 5, 114)
  tick(135)
  await nextTick()
  expect(steps.mock.lastCall?.slice(1)).toEqual([new Set(['ArrowUp']), { x: -1, y: 0 }])
  expect(joystick.setPointerCapture).toHaveBeenCalledExactlyOnceWith(9)
  expect(action.setPointerCapture).toHaveBeenCalledExactlyOnceWith(4)
  expect(joystick.querySelector('.joystick-left.active')).toBeTruthy()
  pointer(joystick, 'lostpointercapture', 9, 139)
  pointer(joystick, 'pointermove', 9, 141, 42)
  tick(175)
  expect(steps.mock.lastCall?.slice(1)).toEqual([new Set(['ArrowUp']), { x: 0, y: 0 }])
  pointer(action, 'pointercancel', 4, 177)
  tick(205)
  expect(steps.mock.lastCall?.[1].size).toBe(0)
})

it('双轴摇杆有独立死区，支持微调和斜推，回中保留键盘输入', async () => {
  await click('.practice')
  await click('.roster button:nth-child(5)')
  await launch()
  const { joystick, pointer } = mobilePad()
  const steps = vi.spyOn(Run.prototype, 'step')
  tick(100)
  pointer(joystick, 'pointerdown', 9, 105, 7, 8)
  tick(125)
  expect(steps.mock.lastCall?.[2]).toEqual({ x: 0, y: 0 })
  pointer(joystick, 'pointermove', 9, 130, 21, 0)
  tick(155)
  expect(steps.mock.lastCall?.[2]?.x).toBeCloseTo(.375)
  pointer(joystick, 'pointermove', 9, 156, 21, 6)
  tick(175)
  expect(steps.mock.lastCall?.[2]?.x).toBeLessThan(.4)
  expect(steps.mock.lastCall?.[2]?.y).toBe(0)
  pointer(joystick, 'pointermove', 9, 178, 36, 23)
  pointer(joystick, 'pointermove', 9, 185, 46, 46)
  tick(220)
  expect(steps.mock.lastCall?.slice(1)).toEqual([new Set(), { x: 1, y: -1 }])
  key('keydown', 'ArrowRight', 225)
  pointer(joystick, 'pointermove', 9, 231, 3, 2)
  tick(270)
  expect(steps.mock.lastCall?.slice(1)).toEqual([new Set(['ArrowRight']), { x: 0, y: 0 }])
})

it.each(['暂停', '旋转屏幕', '切回桌面'])('%s 时释放双指触控，恢复后没有残留输入', async mode => {
  await launch()
  const { joystick, action, pointer } = mobilePad()
  const steps = vi.spyOn(Run.prototype, 'step')
  tick(100)
  pointer(joystick, 'pointerdown', 9, 105, 45)
  pointer(action, 'pointerdown', 4, 107)
  tick(150)
  if (mode === '暂停') await click('[aria-label="暂停"]')
  else if (mode === '旋转屏幕') changeMedia(portraitPreference, !portraitPreference.matches)
  else changeMedia(touchPreference, false)
  await nextTick()
  expect(root.querySelector('.paused')).toBeTruthy()
  expect(root.querySelector('.mobile-controls')).toBeNull()
  expect(!!root.querySelector('.bindings')).toBe(mode === '切回桌面')
  await launch()
  tick(1000)
  tick(1040)
  expect(steps.mock.lastCall?.slice(1)).toEqual([new Set(), { x: 0, y: 0 }])
  if (mode === '切回桌面') {
    expect(root.querySelector('.joystick')).toBeNull()
    key('keydown', 'ArrowLeft', 1043)
  } else {
    const fresh = mobilePad()
    fresh.pointer(fresh.joystick, 'pointerdown', 11, 1043, -46)
  }
  tick(1080)
  expect(steps.mock.lastCall?.slice(1)).toEqual(mode === '切回桌面'
    ? [new Set(['ArrowLeft']), { x: 0, y: 0 }] : [new Set(), { x: -1, y: 0 }])
})

it('不规则刷新间隔下能用键盘完成九次压刃和三次转体，不写入正式进度', async () => {
  await click('.practice')
  await click('.roster button:nth-child(6)')
  await launch()
  sendRecording(5,carveReplay)
  expect(renderer.render.mock.lastCall![0]).toMatchObject({phase:'won',hull:3,feats:12,risks:6,passed:12,score:48820})
  expect(finish).not.toHaveBeenCalled()
})

it.each([1,2] as const)('跳伞 %i 不规则刷新间隔下侧滚、险线和拉平与固定步一致', async stage => {
  app.unmount()
  app = createApp(Rapids,{best:Infinity,progress:{completed:stage,score:0,seconds:0},onFinish:finish})
  app.mount(root)
  const direct = new Run(stage)
  direct.start()
  for (const keys of rollReplays[stage]) for (let j=0;j<12;j++) direct.step(1/60,keys)
  await launch()
  sendRecording(stage,rollReplays[stage])
  expect(finish).toHaveBeenCalledExactlyOnceWith(direct)
  expect(direct).toMatchObject({phase:'won',feats:direct.chapter.marks.length+1,risks:3,links:3})
  expect(frames.size).toBe(0)
})

it.each([1,2] as const)('跳伞 %i 触控松开后能定点踩靶，试练不写入进度', async stage => {
  await click('.practice')
  await click('.roster button:nth-child('+(stage+1)+')')
  await launch()
  const { apply } = mobilePad()
  let prompted = false
  tick(100)
  for (const [i,current] of spotReplays[stage].entries()) {
    const at = 100+i*200
    apply(current, at)
    for (const step of [29,87,149,200]) {
      tick(at+step)
      await nextTick()
      expect(root.querySelector('.instruments')?.textContent ?? '').not.toContain('空格')
      if (root.textContent?.includes('松开 · 踩靶')) prompted = true
    }
    if (root.querySelector('.won')) break
  }
  expect(prompted).toBe(true)
  expect(root.textContent).toContain('俯冲踩靶')
  expect(renderer.render.mock.lastCall![0]).toMatchObject({phase:'won',risks:3,score:stage===1 ? 28195 : 22376})
  expect(finish).not.toHaveBeenCalled()
})

async function chooseDrill(stage: Run['stage']) {
  await Promise.resolve()
  await nextTick()
  await click('.drills')
  expect(root.querySelector('.roster')!.children).toHaveLength(8)
  await click('.roster button:nth-child('+(stage+1)+')')
  expect(root.querySelector('h1')!.textContent).toBe(drills[stage].title)
  expect(root.querySelector('.rank-button')).toBeNull()
  expect(renderer.prepareStage.mock.lastCall![2]).toMatchObject({stage, meters:new Run(stage,'drill').meters})
}

it.each([false,true])('八段技巧逐步完成，沿用同一画布且不触发任何成绩事件，半速触控 %s', async slow => {
  const canvas = root.querySelector('canvas')
  for (let i=0;i<drills.length;i++) {
    const stage = i as Run['stage']
    await chooseDrill(stage)
    if (slow && i === 0) await click('.slow')
    expect(root.querySelector('.slow')?.getAttribute('aria-pressed')).toBe(String(slow))
    await launch()
    const pad = slow && mobilePad()
    const reference = new Run(stage,'drill')
    reference.start()
    const start = frameTime + 230
    const interval = (slow ? 2000 : 1000)/60
    let held = new Set<Direction>()
    const steps = new Set([root.querySelector('.step-track')!.getAttribute('aria-valuenow')])
    tick(start)
    for (let n=0;n<900 && reference.phase==='running';n++) {
      const keys = drillInput(reference,n)
      // 出浪后留出 0.2 秒反应时间。物理回放另测首个可冲刺的步。
      if (stage === 3 && reference.seconds-reference.exitAt < .2) keys.delete('Space')
      const time = start+n*interval
      if (pad) pad.apply(keys,time)
      else {
        for (const k of held) if (!keys.has(k)) key('keyup',k,time)
        for (const k of keys) if (!held.has(k)) key('keydown',k,time)
        held = keys
      }
      reference.step(1/60,keys)
      if (n%3===2 || reference.phase!=='running') {
        tick(start+(n+1)*interval)
        await nextTick()
        const track = root.querySelector('.step-track')
        if (track) steps.add(track.getAttribute('aria-valuenow'))
      }
    }
    expect([...steps],drills[stage].title).toEqual(['0','1','2'])
    expect(root.querySelector('h1')?.textContent).toBe('技巧达成')
    expect(root.querySelectorAll('.steps .met')).toHaveLength(3)
    expect(renderer.render.mock.lastCall![0].seconds).toBeCloseTo(reference.seconds,8)
    expect(root.querySelector('canvas')).toBe(canvas)
    if (stage===1 || stage===6) {
      expect(root.querySelector('.landing, .finale')).toBeNull()
      expect(frames.size).toBe(0)
    }
  }
  await click('.drills')
  expect(root.querySelectorAll('.cleared')).toHaveLength(8)
  expect(finish).not.toHaveBeenCalled()
  expect(practiceFinish).not.toHaveBeenCalled()
  await click('.itinerary .secondary')
  expect(root.textContent).toContain('开始漂流')
  expect(root.querySelector('.slow')).toBeNull()
  await launch()
  sendRecording(0)
  await nextTick()
  expect(finish).toHaveBeenCalledOnce()
  expect(finish.mock.lastCall![0].phase).toBe('won')
})

it('重试技巧回到起跑时的浪面，继续挑战保留暂停时的浪面', async () => {
  await chooseDrill(3)
  tick(0)
  tick(75)
  const clock = () => renderer.render.mock.lastCall![1]
  const opening = clock()
  expect(opening).toBeGreaterThan(0)
  await launch()
  tick(100)
  expect(clock()).toBe(opening)
  tick(200)
  const paused = clock()
  expect(paused).toBeGreaterThan(opening)
  await click('[aria-label="暂停"]')
  await launch()
  // 等倒数结束且确实绘制了下一帧，再核对是否接着暂停时的浪面变化。
  const renders = renderer.render.mock.calls.length
  for (let i=0;i<=12 && renderer.render.mock.calls.length===renders;i++) tick(300+i*100)
  expect(renderer.render.mock.calls.length).toBeGreaterThan(renders)
  expect(clock()).toBeCloseTo(paused+.1)
  await click('[aria-label="暂停"]')
  await click('.retry')
  tick(1600)
  expect(clock()).toBe(opening)
  for (let i=1;i<=80 && frames.size;i++) tick(1600+i*100)
  await nextTick()
  expect(root.querySelector('.lost')).toBeTruthy()
  await launch()
  tick(10000)
  expect(clock()).toBe(opening)
  await click('[aria-label="暂停"]')
  await chooseDrill(5)
  await launch()
  tick(10100)
  expect(clock()).toBe(0)
})

it('技巧失手与暂停都可原地重试，返回时保留征程存档', async () => {
  app.unmount()
  const base = loadGameProfile()
  const progress = {completed:4,score:5200,seconds:132}
  saveGameProfile({...base,ozaki:progress})
  app = createApp(OzakiApp, { resume: true })
  app.mount(root)
  await nextTick()
  await chooseDrill(0)
  await launch()
  tick(0)
  for (let n=1;n<=40;n++) tick(n*100)
  await nextTick()
  expect(root.querySelector('.lost h1')?.textContent).toBe('错过浪脊')
  await expectSpaceBlocked('.lost')
  await launch()
  tick(4100)
  expect(renderer.render.mock.lastCall![0].meters).toBe(0)
  await click('[aria-label="暂停"]')
  await click('.retry')
  expect(root.querySelector('.running.drilling')).toBeTruthy()
  tick(4200)
  tick(4300)
  expect(renderer.render.mock.lastCall![0].seconds).toBeLessThan(.11)
  await click('[aria-label="暂停"]')
  await click('[aria-label="返回"]')
  expect(root.textContent).toContain('翼装飞行')
  expect(loadGameProfile().ozaki).toEqual(progress)
})

it('收翼时暂停，倒数内重新按住，动作窗口不会丢失', async () => {
  await chooseDrill(4)
  await launch()
  const step = 1000/60
  tick(100)
  let held = new Set<Direction>()
  for (let n=0;n<200 && frames.size;n++) {
    if (n===140) {
      await click('[aria-label="暂停"]')
      expect(root.querySelectorAll('.steps .met')).toHaveLength(1)
      await launch()
      held = new Set()
      const start = 100+n*step
      tick(start)
      key('keydown','Space',start+550)
      for(let i=1;i<=11;i++) tick(start+i*100)
      expect(root.querySelector('.running')).toBeTruthy()
    }
    const keys = archReplay[85+Math.floor(n/12)]
    const t = 100+n*step+(n>=140 ? 1100 : 0)
    for(const k of held) if(!keys.has(k)) key('keyup',k,t)
    for(const k of keys) if(!held.has(k)) key('keydown',k,t)
    held = keys
    tick(t+step)
  }
  await nextTick()
  expect(root.querySelector('h1')?.textContent).toBe('技巧达成')
})
