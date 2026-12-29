import { describe, expect, it } from 'vitest'
import { decodePipeline } from '../pipelineLink'
import { searchToolShortcuts } from '../shortcuts'
import { PIPELINE_OPERATIONS } from '../operations'

describe('工具直达', () => {
  it.each([
    ['二维码', 'qrcode'], ['正则', 'regex'], ['时间戳', 'timestamp'],
    ['时区', 'timezone'], ['时间差', 'duration'], ['JSON Schema', 'json-schema'],
    ['文本对比', 'diff'], ['调色板', 'palette'], ['UUID', 'generator'],
  ])('%s 优先打开对应视图', (term, tool) => {
    expect(searchToolShortcuts(term)[0].route).toBe('/dev-toolbox?tool=' + tool)
  })

  it.each([
    ['去重', 'unique-lines'], ['JSON格式化', 'json-format'],
    ['URL 编码', 'url-encode'], ['CSV', 'format'],
  ])('%s 打开文本转换并选好步骤', (term, operation) => {
    const url = new URL(searchToolShortcuts(term)[0].route, 'https://local.test')
    expect(url.searchParams.get('tool')).toBe('text-transform')
    expect(decodePipeline(url.searchParams.get('p')!)).toMatchObject([{ operation }])
  })

  it('全部内置操作可直达，空查询不显示工具', () => {
    expect(searchToolShortcuts(' ')).toEqual([])
    for (const op of PIPELINE_OPERATIONS) {
      const links = searchToolShortcuts(op.label)
      expect(links.some((link) => link.id === 'operation-' + op.value)).toBe(true)
    }
  })
})
