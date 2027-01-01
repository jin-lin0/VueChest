// @vitest-environment happy-dom
import { createApp, nextTick } from 'vue'
import { createMemoryHistory, createRouter, RouterView } from 'vue-router'
import { expect, it, vi } from 'vitest'
import { registerGames } from '@/router/games'
import { loadGameProfile } from '../../game-center/profile'
import type { Duel } from '../duel'
import { battleViewport } from '../framing'

const storage = new Map<string, unknown>()
vi.mock('@/config', () => ({ APP_MODULES: [] }))
vi.mock('@/lib/storage', () => ({
  getStorage: (key: string, fallback: unknown) => structuredClone(storage.get(key) ?? fallback),
  setStorage: (key: string, value: unknown) => storage.set(key, structuredClone(value)),
}))
vi.mock('@/components/common/Modal.vue', () => ({ default: { render: () => null } }))
vi.mock('@/composables/useToast', () => ({ useToast: () => ({ addToast: vi.fn() }) }))
vi.mock('../sound', () => ({ soundEffects: () => ({ enable: vi.fn(), play: vi.fn(), dispose: vi.fn() }) }))

let duel: Duel
let redraw: () => void
const clear = vi.fn()
const setViewport = vi.fn()
const needsResize = vi.fn(() => false)
const render = vi.fn((d: Duel) => { duel = d })
vi.mock('../stage', () => ({
  createStage: (_canvas: HTMLCanvasElement, onResize: () => void) => {
    redraw = onResize
    return {render, clear, needsResize, setViewport, play: vi.fn(), dispose: vi.fn()}
  },
}))

async function mountSession() {
  storage.clear()
  vi.clearAllMocks()
  let frame: FrameRequestCallback
  let time = 0
  vi.stubGlobal('requestAnimationFrame', (fn: FrameRequestCallback) => { frame = fn; return 1 })
  const advance = async (frames: number) => {
    for (let i = 0; i < frames; i++) frame(time += 50)
    await nextTick()
  }
  const root = document.createElement('div')
  const click = async (selector: string) => {
    const button = root.querySelector<HTMLButtonElement>(selector)
    expect(button, selector).toBeTruthy()
    button!.click()
    await nextTick()
  }
  const history = createMemoryHistory()
  history.push('/ashen-moon')
  const router = createRouter({ history, routes: [{ path: '/', component: { render: () => null } }] })
  registerGames(router)
  const app = createApp(RouterView)
  app.use(router)
  app.mount(root)
  await router.isReady()
  await vi.dynamicImportSettled()
  await nextTick()
  return {app,root,router,click,advance}
}

it('暂停旋屏按新控件边界重绘，恢复时不沿用旧触点', async () => {
  const {app,root,click,advance} = await mountSession()
  const element = (selector: string) => root.querySelector<HTMLElement>(selector)!
  function layout(selector: string, values: Record<string,number>) {
    for(const [key,value] of Object.entries(values)) {
      Object.defineProperty(element(selector),key,{configurable:true,value})
    }
  }
  function steer(id: number) {
    const stick=element('.stick')
    stick.getBoundingClientRect=()=>new DOMRect(0,0,100,100)
    stick.setPointerCapture=vi.fn()
    stick.dispatchEvent(new PointerEvent('pointerdown',{
      pointerType:'touch',pointerId:id,clientX:50,clientY:10,button:0,
    }))
  }
  try {
    await click('.opening .primary')
    steer(1)
    await advance(1)
    expect(duel.input.forward).toBe(1)
    const frozen=duel.elapsed
    await click('[aria-label="暂停"]')
    expect(element('.battle-hud')?.inert).toBe(true)
    layout('.battle-hud',{clientWidth:480,clientHeight:320})
    layout('.foe',{offsetTop:14,offsetHeight:54})
    layout('.stick',{offsetTop:207,offsetLeft:24,offsetWidth:94})
    layout('.skills',{offsetTop:186,offsetLeft:317})
    setViewport.mockClear()
    render.mockClear()
    redraw()
    expect(setViewport).toHaveBeenLastCalledWith(battleViewport(480,320,68,186,118,317))
    expect(setViewport).toHaveBeenCalledBefore(render)
    expect(render).toHaveBeenCalledExactlyOnceWith(duel,false,0,0,false)
    expect(duel.elapsed).toBe(frozen)
    await click('.pause .primary')
    await advance(1)
    expect(element('.battle-hud').inert).toBe(false)
    expect(duel.input.forward).toBe(0)
    steer(2)
    await advance(1)
    expect(duel.input.forward).toBe(1)
  } finally {
    app.unmount()
    vi.unstubAllGlobals()
  }
})

it('首次直达烬月只记一次，暂停不推进战斗，再战分别结算胜负', async () => {
  const {app,root,router,click,advance} = await mountSession()
  try {
    expect(loadGameProfile().launches['ashen-moon']).toBe(1)
    await router.push('/ashen-moon?practice=1')
    expect(root.querySelector('.title')?.textContent).toBe('烬月')
    expect(root.querySelector('.difficulty')?.textContent).toContain('问剑')
    await click('[aria-label="提高难度"]')
    const beforePractice=loadGameProfile()
    await click('.train')
    await advance(1)
    expect(root.querySelector('.dash.linked')).toBeTruthy()
    await click('[aria-label="下一组连招"]')
    await click('.demo')
    await advance(55)
    expect(root.querySelector('.lesson-status')?.textContent).toContain('演示结束')
    expect(root.querySelectorAll('.lesson-steps .done')).toHaveLength(2)
    expect(loadGameProfile()).toEqual(beforePractice)
    const demo=duel
    await click('.retry')
    await advance(1)
    expect(duel).not.toBe(demo)
    expect(duel.rival.hp).toBe(duel.rival.maxHp)
    expect(duel.cooldown).toEqual({evade:0,dash:0,cleave:0})
    expect(root.querySelectorAll('.lesson-steps .done')).toHaveLength(0)
    await click('.dash')
    await advance(6)
    expect(root.querySelector('.cleave.linked')).toBeTruthy()
    await click('[aria-label="暂停"]')
    const frozen=duel.elapsed
    await advance(30)
    expect(duel.elapsed).toBe(frozen)
    await click('.pause .primary')
    await click('.cleave')
    await advance(18)
    expect(root.querySelector('.lesson-status')?.textContent).toContain('连招完成')
    expect(loadGameProfile()).toEqual(beforePractice)
    await click('.retry')
    await click('.dash')
    await advance(6)
    const practice=duel
    expect(practice.dashWindow).toBeGreaterThan(0)
    await click('.cleave')
    expect(practice.bufferedCommand).toBe('cleave')
    await click('.back')
    expect(practice.bufferedCommand).toBeUndefined()
    expect(loadGameProfile()).toEqual(beforePractice)
    clear.mockClear()
    await click('.opening .primary')
    await advance(1)
    expect(duel.difficulty).toBe(2)
    expect(duel).not.toBe(practice)
    expect(duel.energy).toBe(25)
    expect(duel.bestCombo).toBe(0)
    expect(duel.dashWindow).toBe(0)
    expect(duel.cooldown).toEqual({evade:0,dash:0,cleave:0})
    expect(duel.player.move).toBe('idle')
    expect(root.querySelector('.lesson')).toBeNull()
    const beforeResize = duel.elapsed
    render.mockClear()
    setViewport.mockClear()
    redraw()
    expect(setViewport).toHaveBeenCalledBefore(render)
    expect(render).toHaveBeenCalledExactlyOnceWith(duel,false,0,0,false)
    expect(duel.elapsed).toBe(beforeResize)
    const pausedAt = duel.elapsed
    await click('[aria-label="暂停"]')
    render.mockClear()
    needsResize.mockReturnValueOnce(true)
    await advance(40)
    expect(render).toHaveBeenCalledExactlyOnceWith(duel,false,0,0,false)
    expect(duel.elapsed).toBe(pausedAt)
    expect(loadGameProfile().results).toHaveLength(0)
    await click('.pause .primary')
    duel.rival.z = duel.player.z - 1.7
    duel.rival.hp = 1
    duel.command('strike')
    await advance(65)
    expect(root.querySelector('.result h2')?.textContent).toContain('胜')
    expect(loadGameProfile().results).toHaveLength(1)
    const first = duel
    await click('.result .primary')
    await advance(1)
    expect(clear).toHaveBeenCalledTimes(2)
    expect(duel).not.toBe(first)
    expect(duel.rival.hp).toBe(duel.rival.maxHp)
    expect(duel.energy).toBe(25)
    expect(duel.difficulty).toBe(2)
    duel.player.hp = 1
    await advance(200)
    expect(root.querySelector('.result h2')?.textContent).toContain('败')
    const profile = loadGameProfile()
    expect(profile.stats['ashen-moon']).toMatchObject({ plays: 2, wins: 1 })
    expect(profile.results.map(r => r.won)).toEqual([false, true])
    expect(profile.results.map(r => r.metadata?.difficulty)).toEqual(['宗师', '宗师'])
    expect(profile.launches['ashen-moon']).toBe(1)
    await router.push('/')
    await router.push('/ashen-moon')
    await vi.dynamicImportSettled()
    expect(loadGameProfile().launches['ashen-moon']).toBe(2)
  } finally {
    app.unmount()
    vi.unstubAllGlobals()
  }
})
