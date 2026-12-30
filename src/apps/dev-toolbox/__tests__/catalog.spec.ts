import { describe, expect, it } from 'vitest'
import { entries, GROUPS, tools, searchEntries, resolveEntry } from '../catalog'
import { createNavigation } from '../navigation'
import { PIPELINE_OPERATIONS } from '../operations'

describe('工具箱导航', () => {
  it('侧栏只展示独立工具，保留各工具的专用视图', () => {
    expect(tools.map((item) => item.id)).toEqual([
      'text-transform',
      'json',
      'diff',
      'regex',
      'timestamp',
      'hash',
      'generator',
      'color',
      'image-base64',
      'qrcode',
    ])
    expect(new Set(tools.map((t) => t.group))).toEqual(new Set(GROUPS))
    expect(new Set(entries.map((e) => e.id)).size).toBe(entries.length)
    expect(searchEntries('base64').map((e) => e.id)).toEqual(['image-base64'])
    expect(searchEntries('schema')[0].id).toBe('json-schema')
    expect(searchEntries('不存在的操作')).toEqual([])
  })
  it('工具、操作和预设都可直达，标识互不冲突且不包含代码和步骤参数', () => {
    const nav = createNavigation(
      [
        {
          id: 'json',
          name: '转义后编码',
          steps: [{ id: '1', operation: 'replace', pattern: 'example' }],
        },
      ],
      [{ id: 'js:1', name: '复制三份', code: 'return input.repeat(3)' }],
    )
    for (const op of PIPELINE_OPERATIONS) {
      expect(resolveEntry(op.value)).toBeUndefined()
      expect(nav.search(op.label).some((e) => e.operation === op.value)).toBe(true)
      expect(nav.fromRoute('text-transform', op.value, undefined)).toBe('op:' + op.value)
    }
    for (const query of [
      '去重',
      'URL 编码',
      'JSON格式化',
      '压缩 JSON',
      'JSON 转义',
      '格式转换',
      'YML',
      'CSV',
      'multipart',
      'cURL',
      'JWT',
      'UA 解析',
      '进制转换',
      'Cron 解析',
    ]) {
      expect(nav.search(query)[0].operation).toBeDefined()
    }
    expect(nav.search('复制三份')[0]).toMatchObject({ id: 'op:js:1', name: '复制三份' })
    expect(nav.search('转义后编码')[0]).toMatchObject({ id: 'preset:json', name: '转义后编码' })
    expect(
      nav.restorePins([
        'json',
        'preset:json',
        'json',
        'op:js:1',
        'op:format',
        'unknown',
        'preset:missing',
      ]),
    ).toEqual(['json', 'preset:json', 'op:js:1', 'op:format'])
  })
})
