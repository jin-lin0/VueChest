import {
  BookOpen,
  BriefcaseBusiness,
  Coffee,
  CodeXml,
  Gamepad2,
  LayoutGrid,
  Music,
  Star,
  type LucideIcon,
} from '@lucide/vue'
import type { HomeBackground, WorkspaceAppearance } from '@/lib/workspace-appearance'

export const marks: Record<WorkspaceAppearance['icon'], [string, LucideIcon]> = {
  grid: ['网格', LayoutGrid],
  work: ['工作', BriefcaseBusiness],
  code: ['开发', CodeXml],
  book: ['学习', BookOpen],
  star: ['收藏', Star],
  coffee: ['生活', Coffee],
  game: ['游戏', Gamepad2],
  music: ['音乐', Music],
}
export const accents: Record<WorkspaceAppearance['color'], [string, string, string]> = {
  indigo: ['靛蓝', '#4d61cb', '#abb8ff'],
  blue: ['湖蓝', '#1465b3', '#92caff'],
  teal: ['青碧', '#08766e', '#6bdec6'],
  green: ['松绿', '#3d721a', '#b2de83'],
  amber: ['琥珀', '#9b5208', '#ffc06a'],
  rose: ['玫瑰', '#b4355d', '#ffa4bc'],
  purple: ['紫藤', '#7842bb', '#d0acff'],
  slate: ['石墨', '#415672', '#b8ccdf'],
}

export const scenery = {
  default: ['默认', 'linear-gradient(150deg,#f8faff,#e9edf8)'],
  sky: [
    '晴空',
    'radial-gradient(ellipse 95% 66% at 83% 119%, #a1c5fc, #87baee 92%, transparent 92.4%),radial-gradient(ellipse 95% 61% at 16% 104%, #7aaff6, #bce8fc 89%, transparent 89.4%),linear-gradient(148deg,#86c4ff,#e4f6ff 56%,#8ce2ef)',
  ],
  mint: [
    '青岚',
    'radial-gradient(ellipse 94% 63% at 0 110%,#509ca6,#9fe2d3 90%,transparent 90.4%), radial-gradient(ellipse 115% 60% at 110% 91%,#78c8bd,#c0efdb 93%,transparent 93.4%),linear-gradient(120deg,#a8d9da,#e5fbdf 70%,#faedbe)',
  ],
  lilac: [
    '紫雾',
    'radial-gradient(ellipse 64% 90% at 98% 82%,#ac90ff,transparent 95%),radial-gradient(ellipse 70% 90% at 6% 94%,#90c5ff,transparent 92%),radial-gradient(ellipse at 60% 5%,#ffcbea,transparent 78%),linear-gradient(165deg,#bea6ff,#f9e7fa)',
  ],
  peach: [
    '暖杏',
    'radial-gradient(ellipse 70% 93% at 100% 10%,#fff5c0,transparent 80%),radial-gradient(ellipse 80% 70% at 65% 110%,#ffca96,transparent 83%),linear-gradient(140deg,#ffd7be,#fff1df 44%,#f9bad3)',
  ],
  sunset: [
    '暮霞',
    'radial-gradient(ellipse 95% 52% at 14% 110%,#8678cb,#a88bd6 92%,transparent 92.4%),radial-gradient(ellipse 84% 47% at 109% 92%,#db8dab,#eda6af 97%,transparent 97.4%),radial-gradient(circle closest-side at 73% 43%,#fff4cd 44%,transparent 45%),linear-gradient(180deg,#948cde,#f2abc5 39%,#ffd69e 66%,#ff9c8e)',
  ],
} as const

export function backgroundImage(background: HomeBackground, photo: string) {
  if (background.preset === 'photo') return photo ? 'url("' + photo + '")' : 'none'
  if (background.preset === 'solid')
    return 'linear-gradient(' + background.color + ',' + background.color + ')'
  return scenery[background.preset][1]
}
export function surfaceStyle(bg: HomeBackground, photo: string) {
  const isDefault = bg.preset === 'default' || (bg.preset === 'photo' && !photo)
  return {
    '--wallpaper-image': isDefault ? 'none' : backgroundImage(bg, photo),
    '--wallpaper-position': bg.position,
    '--wallpaper-blur': bg.blur + 'px',
    '--wallpaper-intensity': bg.intensity / 100,
    '--card-opacity': (isDefault ? 100 : bg.opacity) + '%',
  }
}
export function accentStyle(color: WorkspaceAppearance['color']) {
  const [, light, dark] = accents[color]
  return { '--space-light': light, '--space-dark': dark }
}
