import { describe, expect, it } from 'vitest'
import { createNavigation } from '../navigation'
import { formats, targets } from '../formats'
import { searchToolShortcuts } from '../shortcuts'
import { PIPELINE_OPERATIONS } from '../operations'

describe('工具直达', () => {
  it.each([
    ['二维码', 'qrcode'],
    ['正则', 'regex'],
    ['时间戳', 'timestamp'],
    ['时区', 'timezone'],
    ['时间差', 'duration'],
    ['JSON Schema', 'json-schema'],
    ['文本对比', 'diff'],
    ['调色板', 'palette'],
    ['UUID', 'generator'],
    ['树形查看', 'json'],
    ['颜色转换', 'color'],
  ])('%s 优先打开对应视图', (term, tool) => {
    expect(searchToolShortcuts(term)[0].route).toBe('/dev-toolbox?tool=' + tool)
  })

  it.each([
    ['去重', 'unique-lines'],
    ['JSON格式化', 'json-format'],
    ['URL 编码', 'url-encode'],
    ['CSV', 'format'],
  ])('%s 打开文本转换并选好步骤', (term, operation) => {
    const url = new URL(searchToolShortcuts(term)[0].route, 'https://local.test')
    expect(url.searchParams.get('tool')).toBe('text-transform')
    expect(url.searchParams.get('operation')).toBe(operation)
    expect(url.searchParams.has('p')).toBe(false)
  })

  it('工作台和侧栏使用相同的格式方向，链接可重新定位到置顶项', () => {
    const nav = createNavigation([], [])
    for (const from of formats) {
      for (const to of targets(from)) {
        const query = from + ' 转 ' + to
        const first = nav.search(query)[0]
        expect(first.direction).toEqual({ from, to })
        const url = new URL(searchToolShortcuts(query)[0].route, 'https://local.test')
        expect(nav.fromRoute('text-transform', url.searchParams.get('operation'), undefined)).toBe(
          first.id,
        )
        expect(nav.restorePins([first.id])).toEqual([first.id])
      }
    }
    expect(nav.search('HTML 转 CSV')).toEqual([])
    expect(nav.fromRoute('text-transform', 'format-html-csv', undefined)).toBeUndefined()
  })
  it.each([
    ['csv to json', 'CSV → JSON'],
    ['JSON->CSV', 'JSON → CSV'],
    ['MD 转 HTML', 'Markdown → HTML'],
    ['yml → json', 'YAML → JSON'],
    ['json2toml', 'JSON → TOML'],
    ['XML JSON', 'XML → JSON'],
  ])('%s 精确匹配 %s', (term, label) => {
    expect(searchToolShortcuts(term)[0].label).toBe(label)
  })

  it('全部内置操作可直达，空查询不显示工具', () => {
    expect(searchToolShortcuts(' ')).toEqual([])
    for (const op of PIPELINE_OPERATIONS) {
      const links = searchToolShortcuts(op.label)
      expect(links.some((link) => link.id === 'operation-' + op.value)).toBe(true)
    }
  })
})
