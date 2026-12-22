import { inject, type InjectionKey } from 'vue'

interface AdminLayout {
  /** 返回前台按钮之前的工具区 */
  toolsTarget: string
  /** 顶栏末尾的操作区，窄屏时可独占一行 */
  actionsTarget: string
  openNavigation: () => void
}

export const adminLayoutKey: InjectionKey<AdminLayout> = Symbol('admin-layout')

export function useAdminLayout() {
  const layout = inject(adminLayoutKey)
  if (!layout) throw new Error('useAdminLayout 必须在 AdminLayout 内使用')
  return layout
}
