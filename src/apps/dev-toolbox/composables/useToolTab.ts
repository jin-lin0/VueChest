import { inject, ref, type Ref, type InjectionKey } from 'vue'
export const defaultTool = 'text-transform'
export interface ToolSeed {
  text: string
  compare?: string
  action?: string
  preset?: string
  pipeline?: string
  transient?: boolean
}
export const TOOL_INPUT: InjectionKey<ToolSeed> = Symbol('tool-input')
export const OPEN_TOOL: InjectionKey<(id: string, seed: ToolSeed) => void> = Symbol('open-tool')
export const useToolInput = (): ToolSeed => inject(TOOL_INPUT, { text: '' })
export const destinations = [
  { value: 'text-transform', label: '文本转换' },
  { value: 'json', label: 'JSON 工具' },
  { value: 'format', label: '格式转换' },
  { value: 'diff', label: '文本对比' },
  { value: 'regex', label: '正则测试' },
]

export const PINS: InjectionKey<{ has: (id: string) => boolean; toggle: (id: string) => void }> =
  Symbol('tool-pins')
export const SHARED_INPUT: InjectionKey<Ref<string>> = Symbol('tool-shared-input')
export const useSharedInput = () => inject(SHARED_INPUT, ref(''))
export const CHANGE_VIEW: InjectionKey<(id: string) => void> = Symbol('tool-view')
