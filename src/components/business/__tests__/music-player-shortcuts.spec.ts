// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createApp, type App } from 'vue'
import MusicPlayer from '../MusicPlayer.vue'

const { playNext } = vi.hoisted(() => ({ playNext: vi.fn() }))

vi.mock('@/stores/music', () => ({
  useMusicStore: () => ({ showPlaylist: false, playerBarVisible: false, playNext }),
}))
vi.mock('vue-router', () => ({
  useRoute: () => ({ path: '/admin/questions/create' }),
  useRouter: () => ({}),
}))

let app: App
let root: HTMLElement

beforeEach(() => {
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
