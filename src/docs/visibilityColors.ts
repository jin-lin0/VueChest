import type { Visibility } from './access'
import { STORAGE_KEYS } from '@/config/storage-keys'
import { getStorage } from '@/lib/storage'

// 保存色名。标题颜色由站点的明暗主题提供，避免固定色值在切换主题后看不清。
export const titlePalette = {
  gray: { label: '灰色', color: 'var(--text-secondary)' },
  green: { label: '绿色', color: 'var(--success-text)' },
  blue: { label: '蓝色', color: 'var(--info-text)' },
  indigo: { label: '靛色', color: 'var(--accent-text)' },
  amber: { label: '琥珀色', color: 'var(--warning-text)' },
  red: { label: '红色', color: 'var(--danger-text)' },
}

export type TitleColor = keyof typeof titlePalette
export type VisibilityColors = Record<Visibility, TitleColor>
export const defaultVisibilityColors: VisibilityColors = {
  public: 'gray',
  user: 'green',
  admin: 'blue',
  super_admin: 'amber',
}

export function readVisibilityColors(saved: unknown): VisibilityColors {
  const colors = { ...defaultVisibilityColors }
  if (!saved || typeof saved !== 'object') return colors
  for (const [level, color] of Object.entries(saved)) {
    if (
      Object.prototype.hasOwnProperty.call(colors, level) &&
      typeof color === 'string' &&
      Object.prototype.hasOwnProperty.call(titlePalette, color)
    ) {
      colors[level as Visibility] = color as TitleColor
    }
  }
  return colors
}

export function titleColor(level?: Visibility, colors?: VisibilityColors) {
  return level && colors ? titlePalette[colors[level]].color : undefined
}

export function readerColorSettings() {
  const settings = getStorage<{ enabled?: boolean; colors?: VisibilityColors }>(
    STORAGE_KEYS.DOCS_READER_COLORS,
  )
  return { enabled: settings?.enabled === true, colors: readVisibilityColors(settings?.colors) }
}
