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
  { value: 'json-format', label: 'JSON 格式化', group: '开发' },
  { value: 'json-minify', label: 'JSON 压缩', group: '开发' },
  { value: 'sha256', label: 'SHA-256', group: '开发' },
  { value: 'custom-js', label: '自定义 JS', group: '开发' },
] as const

export type PipelineOperation = (typeof PIPELINE_OPERATIONS)[number]['value']
export type OperationGroup = (typeof PIPELINE_OPERATIONS)[number]['group']
export interface PipelineStep {
  id: string
  operation: PipelineOperation
  disabled?: boolean
  pattern?: string
  replacement?: string
  flags?: string
  urlSafe?: boolean
  fullUrl?: boolean
  ruleId?: string
}

export const opById = new Map<string, (typeof PIPELINE_OPERATIONS)[number]>(
  PIPELINE_OPERATIONS.map((op) => [op.value, op]),
)
export function newStep(operation: PipelineOperation): PipelineStep {
  return { id: crypto.randomUUID(), operation }
}

export const groupLinks: Record<string, OperationGroup> = {
  lines: '行处理',
  case: '大小写',
  naming: '命名',
}
