import { resolveEntry } from './catalog'
import { createNavigation, operationKey } from './navigation'

// 工作台和工具箱共用排序及直达标识，工作台的工具目录只包含内置项。
const catalog = createNavigation([], [])

export function searchToolShortcuts(query: string) {
  return catalog.search(query).map(({ id, name, icon, operation, direction, detail }) => {
    const key = operation && operationKey(operation, direction)
    return {
      id: key ? 'operation-' + key : 'tool-' + id,
      label: name,
      icon,
      description: key ? '文本转换 · ' + detail : resolveEntry(id)!.tool.group,
      route: key ? '/dev-toolbox?tool=text-transform&operation=' + key : '/dev-toolbox?tool=' + id,
    }
  })
}
