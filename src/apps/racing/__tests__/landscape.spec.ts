// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, h, nextTick, type App } from 'vue'
import RaceViewport from '../components/RaceViewport.vue'
import RacePanel from '../components/RacePanel.vue'

let app: App
let root: HTMLDivElement
let game: HTMLElement
let fullscreen: Element | null
const lock = vi.fn<() => Promise<void>>().mockResolvedValue(undefined)
const unlock = vi.fn()
function changeFullscreen(element: Element | null) {
  fullscreen = element
  document.dispatchEvent(new Event('fullscreenchange'))
}
const exitFullscreen = vi.fn(async () => changeFullscreen(null))

beforeEach(() => {
  vi.clearAllMocks()
  fullscreen = null
  vi.stubGlobal('screen', { orientation: { lock, unlock } })
  Object.defineProperties(document, {
    fullscreenElement: { configurable: true, get: () => fullscreen },
    exitFullscreen: { configurable: true, value: exitFullscreen },
  })
  root = document.createElement('div')
  document.body.append(root)
  app = createApp({
    render: () =>
      h(RaceViewport, null, {
        default: () => h(RacePanel, { title: '比赛暂停' }, () => h('input')),
      }),
  })
  app.mount(root)
  game = root.querySelector('.racing-game')!
  game.requestFullscreen = vi.fn(async () => changeFullscreen(game))
})

afterEach(() => {
  if (root.hasChildNodes()) app.unmount()
  root.remove()
  Reflect.deleteProperty(document, 'fullscreenElement')
  Reflect.deleteProperty(document, 'exitFullscreen')
  vi.unstubAllGlobals()
})

async function toggle() {
  root.querySelector<HTMLButtonElement>('.landscape-toggle')!.click()
  await nextTick()
}

describe('赛车横屏', () => {
  it('主动进入全屏后请求横屏，保留面板状态，浏览器退出全屏时解除锁定', async () => {
    const panel = root.querySelector('dialog')!
    const input = root.querySelector('input')!
    input.value = 'draft'
    await toggle()
    expect(lock).toHaveBeenCalledWith('landscape')
    expect(game.classList.contains('landscape-mode')).toBe(true)
    expect(panel.open).toBe(true)
    expect(root.querySelector('input')?.value).toBe('draft')
    changeFullscreen(null)
    await nextTick()
    expect(game.classList.contains('landscape-mode')).toBe(false)
    expect(unlock).toHaveBeenCalledOnce()
    expect(exitFullscreen).not.toHaveBeenCalled()
  })

  it('全屏被拒时仍能在游戏内横屏和退出，不干扰已有全屏元素', async () => {
    game.requestFullscreen = vi.fn().mockRejectedValue(new Error('fullscreen denied'))
    await toggle()
    expect(game.classList.contains('landscape-mode')).toBe(true)
    expect(lock).not.toHaveBeenCalled()
    changeFullscreen(document.documentElement)
    await toggle()
    expect(game.classList.contains('landscape-mode')).toBe(false)
    expect(exitFullscreen).not.toHaveBeenCalled()
  })

  it('方向锁不可用时保留全屏布局，手动退出恢复原状', async () => {
    lock.mockRejectedValueOnce(new Error('orientation unavailable'))
    await toggle()
    expect(game.classList.contains('landscape-mode')).toBe(true)
    await toggle()
    expect(exitFullscreen).toHaveBeenCalledOnce()
    expect(game.classList.contains('landscape-mode')).toBe(false)
  })

  it('离开赛车时释放方向锁和自己的全屏', async () => {
    await toggle()
    app.unmount()
    expect(unlock).toHaveBeenCalledOnce()
    expect(exitFullscreen).toHaveBeenCalledOnce()
  })

  it('等待全屏授权时取消横屏，迟到的成功回调不会重新锁定方向', async () => {
    let finish!: () => void
    game.requestFullscreen = () =>
      new Promise<void>((resolve) => {
        finish = () => {
          changeFullscreen(game)
          resolve()
        }
      })
    await toggle()
    await toggle()
    finish()
    await nextTick()
    expect(lock).not.toHaveBeenCalled()
    expect(exitFullscreen).toHaveBeenCalledOnce()
    expect(game.classList.contains('landscape-mode')).toBe(false)
  })
})
