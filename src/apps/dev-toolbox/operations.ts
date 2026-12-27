import type { Format } from './formats'

export const PIPELINE_OPERATIONS = [
  { value: 'unique-lines', label: '行去重', group: '行处理' },
  { value: 'trim-lines', label: '逐行去空格', group: '行处理' },
  { value: 'remove-empty', label: '去空行', group: '行处理' },
  { value: 'sort-lines', label: '升序排列', group: '行处理' },
  { value: 'sort-desc', label: '降序排列', group: '行处理' },
  { value: 'reverse-lines', label: '反转行', group: '行处理' },
  { value: 'include-lines', label: '保留包含行', group: '行处理' },
  { value: 'exclude-lines', label: '排除包含行', group: '行处理' },
  { value: 'uppercase', label: '转大写', group: '大小写' },
  { value: 'lowercase', label: '转小写', group: '大小写' },
  { value: 'titlecase', label: '单词首字母大写', group: '大小写' },
  { value: 'sentence', label: '句首大写', group: '大小写' },
  { value: 'half-width', label: '转半角', group: '大小写' },
  { value: 'full-width', label: '转全角', group: '大小写' },
  { value: 'camel', label: 'camelCase', group: '命名' },
  { value: 'pascal', label: 'PascalCase', group: '命名' },
  { value: 'snake', label: 'snake_case', group: '命名' },
  { value: 'kebab', label: 'kebab-case', group: '命名' },
  { value: 'constant', label: 'CONSTANT_CASE', group: '命名' },
  { value: 'base64-encode', label: 'Base64 编码', group: '编解码' },
  { value: 'base64-decode', label: 'Base64 解码', group: '编解码' },
  { value: 'url-encode', label: 'URL 编码', group: '编解码' },
  { value: 'url-decode', label: 'URL 解码', group: '编解码' },
  { value: 'html-encode', label: 'HTML 实体编码', group: '编解码' },
  { value: 'html-decode', label: 'HTML 实体解码', group: '编解码' },
  { value: 'unicode', label: 'Unicode 查看', group: '编解码' },
  { value: 'unicode-decode', label: '码点转字符', group: '编解码' },
  { value: 'hex-dump', label: 'Hex 转储', group: '编解码' },
  { value: 'hex-restore', label: 'Hex 还原', group: '编解码' },
  { value: 'gzip-compress', label: 'Gzip 压缩', group: '编解码' },
  { value: 'gzip-decompress', label: 'Gzip 解压', group: '编解码' },
  { value: 'replace', label: '查找替换', group: '清理与替换' },
  { value: 'regex-replace', label: '正则替换', group: '清理与替换' },
  { value: 'strip-space', label: '移除空白', group: '清理与替换' },
  { value: 'newline-lf', label: '转 LF', group: '清理与替换' },
  { value: 'newline-crlf', label: '转 CRLF', group: '清理与替换' },
  { value: 'emails', label: '提取邮箱', group: '提取' },
  { value: 'urls', label: '提取网址', group: '提取' },
  { value: 'digits', label: '提取数字', group: '提取' },
  { value: 'ips', label: '提取 IPv4', group: '提取' },
  { value: 'matches', label: '正则提取', group: '提取' },
  { value: 'format', label: '格式转换', group: '数据格式' },
  { value: 'json-format', label: 'JSON 格式化', group: '数据格式' },
  { value: 'json-minify', label: 'JSON 压缩', group: '数据格式' },
  { value: 'json-escape', label: 'JSON 转义', group: '数据格式' },
  { value: 'json-unescape', label: 'JSON 反转义', group: '数据格式' },
  { value: 'json-path', label: 'JSON 取值', group: '数据格式' },
  { value: 'query-json', label: 'Query → JSON', group: 'Web 开发' },
  { value: 'json-query', label: 'JSON → Query', group: 'Web 开发' },
  { value: 'form-data', label: 'FormData → JSON', group: 'Web 开发' },
  { value: 'query', label: 'URL 解析', group: 'Web 开发' },
  { value: 'punycode', label: 'Punycode 编码', group: 'Web 开发' },
  { value: 'punycode-decode', label: 'Punycode 解码', group: 'Web 开发' },
  { value: 'curl', label: 'cURL → Fetch', group: 'Web 开发' },
  { value: 'fetch-curl', label: 'Fetch → cURL', group: 'Web 开发' },
  { value: 'jwt', label: 'JWT 解析', group: 'Web 开发' },
  { value: 'ua', label: 'UA 解析', group: 'Web 开发' },
  { value: 'radix', label: '进制转换', group: '数值与时间' },
  { value: 'timestamp-date', label: '时间戳转日期', group: '数值与时间' },
  { value: 'date-timestamp', label: '日期转时间戳', group: '数值与时间' },
  { value: 'cron', label: 'Cron 解析', group: '数值与时间' },
  { value: 'color-convert', label: '颜色转换', group: '数值与时间' },
  { value: 'md5', label: 'MD5', group: '哈希' },
  { value: 'sha1', label: 'SHA-1', group: '哈希' },
  { value: 'sha256', label: 'SHA-256', group: '哈希' },
  { value: 'sha512', label: 'SHA-512', group: '哈希' },
] as const

export type BuiltinOperation = (typeof PIPELINE_OPERATIONS)[number]['value']
export type CustomOperationId = `js:${string}`
export interface CustomOperation {
  id: CustomOperationId
  name: string
  code: string
}
export type PipelineOperation = BuiltinOperation | CustomOperationId
export type OperationGroup = (typeof PIPELINE_OPERATIONS)[number]['group'] | '我的操作'
export function isCustom(id: string): id is CustomOperationId {
  return id.startsWith('js:')
}
export interface PipelineStep {
  id: string
  operation: PipelineOperation
  disabled?: boolean
  pattern?: string
  replacement?: string
  flags?: string
  urlSafe?: boolean
  fullUrl?: boolean
  from?: Format | 'auto'
  to?: Format
  indent?: number
  separator?: string
  forceText?: boolean
  inferTypes?: boolean
  labelOnly?: boolean
  fromBase?: number
  toBase?: number
  jwtPart?: 'all' | 'header' | 'payload' | 'signature'
  unit?: 'auto' | 's' | 'ms'
  dateFormat?: 'iso' | 'local' | 'utc'
  count?: number
  colorFormat?: 'HEX' | 'RGB' | 'HSL'
}

export const opById = new Map<string, (typeof PIPELINE_OPERATIONS)[number]>(
  PIPELINE_OPERATIONS.map((op) => [op.value, op]),
)
export function newStep(operation: PipelineOperation): PipelineStep {
  return { id: crypto.randomUUID(), operation }
}

const operationKeywords: Partial<Record<PipelineOperation, string>> = {
  format: 'JSON CSV YAML YML XML TOML INI Markdown MD HTML 表格 数据转换',
  'json-path': '字段 提取 路径',
  'query-json': '查询串 参数 URL',
  'json-query': '查询串 参数 表单 FormData urlencoded',
  'form-data': '表单 multipart urlencoded',
  punycode: '域名 IDN',
  'punycode-decode': '域名 IDN',
  curl: '请求转换',
  'fetch-curl': '请求转换',
  jwt: '令牌 token',
  ua: 'User-Agent 浏览器 设备',
  radix: '二进制 十进制 十六进制',
  cron: '定时 表达式',
  'color-convert': 'HEX RGB HSL',
}

export function stepLabel(step: PipelineStep, custom: CustomOperation[]) {
  if (isCustom(step.operation)) {
    return custom.find((item) => item.id === step.operation)?.name ?? '已删除的操作'
  }
  if (step.operation === 'format' && step.to) {
    const from = step.from && step.from !== 'auto' ? step.from : '自动'
    return from + ' → ' + step.to
  }
  if (step.operation === 'radix')
    return (step.fromBase ?? 10) + ' → ' + (step.toBase ?? 16) + ' 进制'
  return opById.get(step.operation)?.label ?? step.operation
}

export interface OperationChoice {
  value: PipelineOperation
  label: string
  group: OperationGroup
  custom?: CustomOperation
}

export function searchOperations(query: string, custom: CustomOperation[], group?: OperationGroup) {
  const choices: OperationChoice[] = [
    ...custom.map(
      (operation): OperationChoice => ({
        value: operation.id,
        label: operation.name,
        group: '我的操作',
        custom: operation,
      }),
    ),
    ...PIPELINE_OPERATIONS,
  ]
  const term = query.trim().toLowerCase()
  if (!term) return group ? choices.filter((op) => op.group === group) : choices
  const terms = term.split(/\s+/)
  return choices.filter((op) => {
    const keywords = op.custom
      ? '自定义 JS JavaScript'
      : op.value + ' ' + (operationKeywords[op.value] ?? '')
    const text = [op.label, op.group, keywords].join(' ').toLowerCase().replace(/\s+/g, '')
    return terms.every((word) => text.includes(word))
  })
}
