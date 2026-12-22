export const workspaceIcons = [
  'grid',
  'work',
  'code',
  'book',
  'star',
  'coffee',
  'game',
  'music',
] as const
export const workspaceColors = [
  'indigo',
  'blue',
  'teal',
  'green',
  'amber',
  'rose',
  'purple',
  'slate',
] as const
export const backgrounds = [
  'default',
  'sky',
  'mint',
  'lilac',
  'peach',
  'sunset',
  'solid',
  'photo',
] as const
export const layouts = ['cards', 'list', 'icons'] as const
export const columnChoices = [0, 3, 4, 5, 6] as const

export interface HomeBackground {
  preset: (typeof backgrounds)[number]
  color: string
  intensity: number
  blur: number
  opacity: number
  position: 'center' | 'top' | 'bottom'
}
export interface WorkspaceLayout {
  layout: (typeof layouts)[number]
  columns: (typeof columnChoices)[number]
  cardDensity: 'standard' | 'compact'
  showAppDescriptions: boolean
  showRecent: boolean
}
export interface WorkspaceAppearance extends WorkspaceLayout {
  icon: (typeof workspaceIcons)[number]
  color: (typeof workspaceColors)[number]
  useGlobalLayout: boolean
  background?: HomeBackground
}

function pick<T extends string | number>(options: readonly T[], value: unknown): T {
  return options.includes(value as T) ? (value as T) : options[0]
}
function bound(value: unknown, fallback: number, min: number, max: number) {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.round(Math.max(min, Math.min(max, value)) * 10) / 10
    : fallback
}
export function normalizeBackground(value?: Partial<HomeBackground>): HomeBackground {
  return {
    preset: pick(backgrounds, value?.preset),
    color:
      typeof value?.color === 'string' && /^#[\da-f]{6}$/i.test(value.color)
        ? value.color
        : '#8da7ec',
    intensity: bound(value?.intensity, 65, 0, 100),
    blur: bound(value?.blur, 0, 0, 24),
    opacity: bound(value?.opacity, 90, 65, 100),
    position: pick(['center', 'top', 'bottom'] as const, value?.position),
  }
}
export function normalizeLayout(value?: Partial<WorkspaceLayout>): WorkspaceLayout {
  return {
    layout: pick(layouts, value?.layout),
    columns: pick(columnChoices, value?.columns),
    cardDensity: value?.cardDensity === 'compact' ? 'compact' : 'standard',
    showAppDescriptions: value?.showAppDescriptions !== false,
    showRecent: value?.showRecent === true,
  }
}

export function normalizeAppearance(
  value?: Partial<WorkspaceAppearance>,
  defaults?: WorkspaceLayout,
): WorkspaceAppearance {
  const layout = normalizeLayout(value)
  const custom =
    layout.layout !== 'cards' ||
    layout.columns !== 0 ||
    layout.showRecent ||
    value?.cardDensity !== undefined ||
    value?.showAppDescriptions !== undefined
  return {
    ...layout,
    icon: pick(workspaceIcons, value?.icon),
    color: pick(workspaceColors, value?.color),
    useGlobalLayout: typeof value?.useGlobalLayout === 'boolean' ? value.useGlobalLayout : !custom,
    cardDensity:
      value?.cardDensity === undefined && defaults ? defaults.cardDensity : layout.cardDensity,
    showAppDescriptions:
      value?.showAppDescriptions === undefined && defaults
        ? defaults.showAppDescriptions
        : layout.showAppDescriptions,
    background:
      value?.background && typeof value.background === 'object'
        ? normalizeBackground(value.background)
        : undefined,
  }
}

export function resolveAppearance(
  appearance: WorkspaceAppearance,
  defaults: WorkspaceLayout,
): WorkspaceAppearance {
  return appearance.useGlobalLayout ? { ...appearance, ...normalizeLayout(defaults) } : appearance
}

export interface AppearancePreview {
  appearance: WorkspaceAppearance
  background: HomeBackground
  photo: string
}
