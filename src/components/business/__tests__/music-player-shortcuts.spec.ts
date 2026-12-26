// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createApp, reactive, type App } from 'vue'
import MusicPlayer from '../MusicPlayer.vue'

const { playNext } = vi.hoisted(() => ({ playNext: vi.fn() }))

vi.mock('@/stores/music', () => ({
  useMusicStore: () => ({ showPlaylist: false, playerBarVisible: false, playNext }),
}))
vi.mock('vue-router', () => ({
  useRoute: () => route,
  useRouter: () => ({}),
}))

const route = reactive({ path: '/admin/questions/create' })
let app: App
let root: HTMLElement

beforeEach(() => {
  route.path = '/admin/questions/create'
  playNext.mockClear()
  root = document.createElement('div')
  document.body.append(root)
  app = createApp(MusicPlayer)
  app.mount(root)
})

afterEach(() => {
  app.unmount()
  root.remove()
})

function press(target: HTMLElement, code: string, options: KeyboardEventInit = {}) {
  const event = new KeyboardEvent('keydown', { code, bubbles: true, cancelable: true, ...options })
  target.dispatchEvent(event)
  return event
}

it('赛车页让出氮气和双人驾驶按键，离开游戏后恢复播放器快捷键', () => {
  route.path = '/racing'
  expect(press(document.body, 'Space').defaultPrevented).toBe(false)
  expect(press(document.body, 'ArrowUp').defaultPrevented).toBe(false)
  press(document.body, 'ArrowRight')
  expect(playNext).not.toHaveBeenCalled()

  route.path = '/music'
  expect(press(document.body, 'Space').defaultPrevented).toBe(true)
  press(document.body, 'ArrowRight')
  expect(playNext).toHaveBeenCalledOnce()
})

it('leaves space and arrow keys available inside the editable Markdown editor', () => {
  const editor = document.createElement('div')
  editor.contentEditable = 'true'
  const line = editor.appendChild(document.createElement('span'))
  root.append(editor)
  line.textContent = '题目答案'

  expect(press(line, 'Space').defaultPrevented).toBe(false)
  press(line, 'ArrowRight')
  expect(playNext).not.toHaveBeenCalled()
})

it('keeps plain shortcuts outside editing and respects IME composition and modifiers', () => {
  expect(press(root, 'Space', { isComposing: true }).defaultPrevented).toBe(false)
  expect(press(root, 'Space', { shiftKey: true }).defaultPrevented).toBe(false)
  press(root, 'ArrowRight', { metaKey: true })
  expect(playNext).not.toHaveBeenCalled()

  expect(press(root, 'Space').defaultPrevented).toBe(true)
  press(root, 'ArrowRight')
  expect(playNext).toHaveBeenCalledOnce()
})
