import { defineAsyncComponent, type Component } from 'vue'
import {
  Type,
  Braces,
  GitCompare,
  Regex,
  Clock,
  Fingerprint,
  Dices,
  Palette,
  Image,
  QrCode,
  type LucideIcon,
} from '@lucide/vue'
import { searchOperations } from './operations'
export const GROUPS = ['文本与数据', '时间与计算', '图片与颜色']
type View = { id: string; label: string; component: Component; keywords?: string }
interface Tool {
  id: string
  name: string
  group: string
  icon: LucideIcon
  keywords: string
  views: View[]
}
function tool(
  group: number,
  name: string,
  icon: LucideIcon,
  keywords: string,
  first: View,
  ...views: View[]
): Tool {
  return { id: first.id, group: GROUPS[group], name, icon, keywords, views: [first, ...views] }
}
const view = (id: string, label: string, component: Component, keywords = ''): View => ({
  id,
  label,
  component,
  keywords,
})
const lazy = defineAsyncComponent
export const tools = [
  tool(
    0,
    '文本转换',
    Type,
    '文本处理 文本统计 字数 流水线 工作流 分步 批量 自定义 JS JavaScript pipeline',
    view(
      'text-transform',
      '文本转换',
      lazy(() => import('./components/TextTransformTool.vue')),
    ),
  ),
  tool(
    0,
    'JSON 查看与校验',
    Braces,
    '树形 路径 节点 提取',
    view(
      'json',
      '树形查看',
      lazy(() => import('./components/JsonTool.vue')),
    ),
    view(
      'json-schema',
      'Schema 校验',
      lazy(() => import('./components/JsonSchemaTool.vue')),
      'JSON Schema',
    ),
  ),
  tool(
    0,
    '文本对比',
    GitCompare,
    '差异比较 diff',
    view(
      'diff',
      '对比',
      lazy(() => import('./components/DiffTool.vue')),
    ),
  ),
  tool(
    0,
    '正则测试',
    Regex,
    '匹配 替换 提取 regexp',
    view(
      'regex',
      '正则',
      lazy(() => import('./components/RegexTool.vue')),
    ),
  ),
  tool(
    1,
    '时间工具',
    Clock,
    '时间戳 日期',
    view(
      'timestamp',
      '时间戳',
      lazy(() => import('./components/TimestampTool.vue')),
    ),
    view(
      'timezone',
      '时区转换',
      lazy(() => import('./components/TimezoneTool.vue')),
    ),
    view(
      'duration',
      '时长计算',
      lazy(() => import('./components/DurationTool.vue')),
      '时间差 倒计时',
    ),
  ),
  tool(
    1,
    '哈希与 HMAC',
    Fingerprint,
    'MD5 SHA1 SHA256 SHA512 摘要',
    view(
      'hash',
      '哈希',
      lazy(() => import('./components/HashTool.vue')),
    ),
  ),
  tool(
    1,
    '随机生成器',
    Dices,
    'UUID 密码 随机数 抽奖',
    view(
      'generator',
      '生成器',
      lazy(() => import('./components/GeneratorTool.vue')),
    ),
  ),
  tool(
    2,
    '颜色工具',
    Palette,
    'HEX RGB HSL',
    view(
      'color',
      '颜色转换',
      lazy(() => import('./components/ColorTool.vue')),
    ),
    view(
      'palette',
      '主色调提取',
      lazy(() => import('./components/PaletteTool.vue')),
      '图片 调色板',
    ),
  ),
  tool(
    2,
    '图片 Base64',
    Image,
    '图片 DataURL',
    view(
      'image-base64',
      '图片',
      lazy(() => import('./components/ImageBase64Tool.vue')),
    ),
  ),
  tool(
    2,
    '二维码',
    QrCode,
    '生成 识别 QR code',
    view(
      'qrcode',
      '二维码',
      lazy(() => import('./components/QrTool.vue')),
    ),
  ),
]
export interface Entry {
  id: string
  name: string
  tool: Tool
  keywords: string
}
export const mainEntries: Entry[] = tools.map((tool) => ({
  id: tool.id,
  name: tool.name,
  keywords: tool.keywords,
  tool,
}))
export const entries: Entry[] = [
  ...mainEntries,
  ...tools.flatMap((tool) =>
    tool.views.slice(1).map((v) => ({ id: v.id, name: v.label, keywords: v.keywords || '', tool })),
  ),
]
const lookup = new Map(entries.map((entry) => [entry.id, entry]))
export function resolveEntry(id: unknown) {
  if (typeof id === 'string') return lookup.get(id)
}
export function restorePins(ids: unknown): string[] {
  if (!Array.isArray(ids)) return []
  return [...new Set(ids.filter((id) => lookup.has(id)))]
}
export function searchEntries(
  raw: string,
  hasOperation = !!searchOperations(raw, []).length,
): Entry[] {
  const terms = raw.toLowerCase().trim().split(/\s+/)
  const matches = (str: string) =>
    terms.every((t) => str.toLowerCase().replace(/\s+/g, '').includes(t))
  const starts = (e: Entry) => Number(e.name.toLowerCase().startsWith(terms[0]))
  const direct = entries.filter((e) => matches(e.name)).sort((a, b) => starts(b) - starts(a))
  const related = entries.filter(
    (e) =>
      !matches(e.name) &&
      (matches([e.name, e.keywords, e.id].join(' ')) ||
        (hasOperation && e.id === 'text-transform')),
  )
  return [...direct, ...related]
}
