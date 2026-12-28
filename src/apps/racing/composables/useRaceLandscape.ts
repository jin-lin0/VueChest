import { onBeforeUnmount, onMounted, ref, type InjectionKey, type Ref } from 'vue'

type LockableOrientation = ScreenOrientation & { lock?: (mode: 'landscape') => Promise<void> }

export const raceLandscapeKey: InjectionKey<{
  enabled: Ref<boolean>
  toggle: () => void
}> = Symbol('race-landscape')

export function useRaceLandscape(root: Ref<HTMLElement | undefined>) {
  const enabled = ref(false)
  let ownsFullscreen = false
  let lockRequested = false
  let requestId = 0

  function isFullscreen(element: HTMLElement | undefined) {
    return document.fullscreenElement === element
  }

  function releaseLock() {
    if (!lockRequested) return
    lockRequested = false
    try {
      screen.orientation?.unlock?.()
    } catch {
      // 浏览器或宿主已撤销方向锁。
    }
  }

  function exit() {
    requestId++
    enabled.value = false
    releaseLock()
    if (ownsFullscreen && isFullscreen(root.value)) {
      void document.exitFullscreen().catch(() => {})
    }
    ownsFullscreen = false
  }

  function syncFullscreen() {
    if (ownsFullscreen && !isFullscreen(root.value)) exit()
  }

  async function toggle() {
    if (enabled.value) return exit()
    const element = root.value
    if (!element) return
    enabled.value = true
    const id = ++requestId
    // CSS 已接管竖屏视口。浏览器允许时再用系统横屏，保留全屏可用面积。
    if (!element.requestFullscreen || document.fullscreenElement) return
    try {
      await element.requestFullscreen()
      if (id !== requestId || !isFullscreen(element)) {
        if (!enabled.value && isFullscreen(element)) await document.exitFullscreen()
        return
      }
      ownsFullscreen = true
      // 全屏元素会浮到已打开的模态框上方。按原顺序恢复它们，保留正在编辑的设置。
      element.querySelectorAll<HTMLDialogElement>('dialog[open]').forEach((panel) => {
        panel.close()
        panel.showModal()
      })
      const orientation = screen.orientation as LockableOrientation | undefined
      if (orientation?.lock) {
        lockRequested = true
        await orientation.lock('landscape')
      }
    } catch {
      // 内嵌浏览器可能拒绝全屏或方向锁，保留游戏内旋转。
      if (id === requestId) lockRequested = false
    }
  }

  onMounted(() => document.addEventListener('fullscreenchange', syncFullscreen))
  onBeforeUnmount(() => {
    document.removeEventListener('fullscreenchange', syncFullscreen)
    exit()
  })
  return { enabled, toggle }
}
