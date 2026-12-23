import { defineAsyncComponent, type Component } from 'vue'
import {
  Type,
  Braces,
  FileSymlink,
  GitCompare,
  Regex,
  Link2,
  Terminal,
  KeyRound,
  MonitorSmartphone,
  Clock,
  CalendarClock,
  Binary,
  Fingerprint,
  Dices,
  Palette,
  Image,
  QrCode,
} from '@lucide/vue'
import { PIPELINE_OPERATIONS } from './operations'
export const GROUPS = ['文本与数据', 'Web 开发', '时间与计算', '图片与颜色']
type View = { id: string; label: string; component: Component; keywords?: string }
interface Tool {
  id: string
  name: string
  group: string
  icon: Component
  keywords: string
  views: View[]
}
function tool(
  group: number,
  name: string,
  icon: Component,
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
    '文本处理 流水线 批量 规则 pipeline',
    view(
      'text-transform',
      '文本转换',
      lazy(() => import('./components/TextTransformTool.vue')),
    ),
  ),
  tool(
    0,
    'JSON 工具',
    Braces,
    '格式化 压缩 转义 树形',
    view(
      'json',
      '编辑',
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
    '格式转换',
    FileSymlink,
    '数据转换',
    view(
      'format',
      '格式转换',
      lazy(() => import('./components/FormatTool.vue')),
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
    'URL 与参数',
    Link2,
    'URL Query 解析',
    view(
      'query',
      '参数表格',
      lazy(() => import('./components/QueryTool.vue')),
    ),
    view(
      'query-json',
      'Query ↔ JSON',
      lazy(() => import('./components/QueryJsonTool.vue')),
    ),
    view(
      'form-data',
      'FormData ↔ JSON',
      lazy(() => import('./components/FormDataTool.vue')),
      '表单 multipart',
    ),
    view(
      'punycode',
      '域名转换',
      lazy(() => import('./components/PunycodeTool.vue')),
      'IDN',
    ),
  ),
  tool(
    1,
    '请求转换',
    Terminal,
    'cURL Fetch axios',
    view(
      'curl',
      '请求',
      lazy(() => import('./components/CurlTool.vue')),
    ),
  ),
  tool(
    1,
    'JWT 解析',
    KeyRound,
    '令牌 token',
    view(
      'jwt',
      'JWT',
      lazy(() => import('./components/JwtTool.vue')),
    ),
  ),
  tool(
    1,
    'UA 解析',
    MonitorSmartphone,
    'User-Agent 浏览器 设备',
    view(
      'ua',
      'UA',
      lazy(() => import('./components/UaTool.vue')),
    ),
  ),
  tool(
    2,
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
    2,
    'Cron 解析',
    CalendarClock,
    '定时 表达式',
    view(
      'cron',
      'Cron',
      lazy(() => import('./components/CronTool.vue')),
    ),
  ),
  tool(
    2,
    '进制转换',
    Binary,
    '二进制 十六进制',
    view(
      'radix',
      '进制',
      lazy(() => import('./components/RadixTool.vue')),
    ),
  ),
  tool(
    2,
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
    2,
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
    3,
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
    3,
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
    3,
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
function actions(parent: string, entries: string[][]): Entry[] {
  const tool = tools.find((t) => t.id === parent)!
  return entries.map(([id, name, keywords = '']) => ({ id, name, keywords, tool }))
}
export const entries: Entry[] = [
  ...mainEntries,
  ...tools.flatMap((t) =>
    actions(
      t.id,
      t.views.slice(1).map((v) => [v.id, v.label, v.keywords || '']),
    ),
  ),
  ...actions('text-transform', [
    ['lines', '行处理', '过滤 排序'],
    ['naming', '命名转换', '驼峰 下划线'],
    ['case', '大小写', '全半角'],
    ['text-stats', '文本统计', '字数 字符 行数 字节数'],
    ...PIPELINE_OPERATIONS.map((op) => [op.value, op.label, op.group]),
  ]),
  ...actions('format', [
    ['json-csv', 'JSON ↔ CSV', '表格'],
    ['yaml', 'YAML ↔ JSON', 'yml'],
    ['xml', 'XML ↔ JSON'],
    ['toml', 'TOML ↔ JSON'],
    ['ini', 'INI ↔ JSON'],
    ['markdown', 'Markdown ↔ HTML', 'md'],
  ]),
  ...actions('json', [
    ['json-tree', 'JSON 树形查看'],
    ['json-escape', 'JSON 转义'],
    ['json-compact', '压缩 JSON'],
  ]),
]
const lookup = new Map(entries.map((e) => [e.id, e]))
const previous: Record<string, string> = {
  pipeline: 'text-transform',
  base64: 'base64-encode',
  url: 'url-encode',
  'html-entity': 'html-encode',
  hexdump: 'hex-dump',
  gzip: 'gzip-compress',
}
export function resolveEntry(id: unknown) {
  if (typeof id !== 'string') return
  return lookup.get(previous[id] || id)
}
export function restorePins(ids: unknown): string[] {
  if (!Array.isArray(ids)) return []
  return [...new Set(ids.flatMap((id) => resolveEntry(id)?.id || []))]
}
export function searchEntries(raw: string): Entry[] {
  const terms = raw.toLowerCase().trim().split(/\s+/)
  const matches = (str: string) => terms.every((t) => str.toLowerCase().includes(t))
  const starts = (e: Entry) => Number(e.name.toLowerCase().startsWith(terms[0]))
  const direct = entries.filter((e) => matches(e.name)).sort((a, b) => starts(b) - starts(a))
  const related = entries.filter(
    (e) => !matches(e.name) && matches([e.name, e.keywords, e.id].join(' ')),
  )
  return [...direct, ...related]
}
