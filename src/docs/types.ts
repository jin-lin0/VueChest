import type { Visibility } from './access'
import type { VisibilityColors } from './visibilityColors'
import type { MarkdownEditorPreferences } from '@/components/common/MarkdownEditor.vue'

export interface DocItem {
  /** 文档或目录的标识，文档 id 用于路由参数 doc。 */
  id: string
  /** 侧边栏与内容标题 */
  title: string
  readonly visibility?: Visibility
  /** 用于判断更新目录后是否需要重新读取正文。 */
  version?: number
  /** 原始 Markdown 内容；文件夹节点（含 children）可省略 */
  content?: string
  /** 正文按需加载；目录渲染不触发下载。 */
  loadContent?: (signal?: AbortSignal) => Promise<string>
  /** 子目录（可多级嵌套）；存在即为「文件夹」节点，仅作分组不单独展示正文 */
  children?: DocItem[]
}

export interface DocSection {
  id: string
  title: string
  items: DocItem[]
}

/** 判断节点是否为文件夹（分组）节点 */
export function isFolder(item: DocItem): boolean {
  return Array.isArray(item.children) && item.children.length > 0
}

export type DocFolderDepth = 'active' | '1' | '2'

export interface DocEditorPreferences extends MarkdownEditorPreferences {
  folderDepth: DocFolderDepth
  hideTitle: boolean
  colorByVisibility: boolean
  visibilityColors: VisibilityColors
}
