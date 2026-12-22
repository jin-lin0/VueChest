import { onActivated, onDeactivated, onMounted, onUnmounted, type Ref } from 'vue'

export const COMMAND_PALETTE_EVENT = 'vuechest:open-command-palette'

// 快捷键只继承当前页面的筛选词。KeepAlive 缓存的页面保留自己的输入。
let activeQuery: Readonly<Ref<string>> | undefined

export function useCommandPaletteQuery(query: Readonly<Ref<string>>) {
  const activate = () => {
    activeQuery = query
  }
  const release = () => {
    if (activeQuery === query) activeQuery = undefined
  }
  onMounted(activate)
  onActivated(activate)
  onDeactivated(release)
  onUnmounted(release)
}

export function commandPaletteQuery() {
  return activeQuery?.value ?? ''
}

export function openCommandPalette(query = '') {
  window.dispatchEvent(new CustomEvent(COMMAND_PALETTE_EVENT, { detail: { query } }))
}
