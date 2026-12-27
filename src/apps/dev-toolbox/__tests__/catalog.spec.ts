import { describe, expect, it } from 'vitest'
import { entries, GROUPS, tools, restorePins, searchEntries, resolveEntry } from '../catalog'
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
    expect(searchEntries('base64').map((e) => e.id)).toEqual(['image-base64', 'text-transform'])
    expect(searchEntries('schema')[0].id).toBe('json-schema')
    expect(searchEntries('不存在的操作')).toEqual([])
  })
  it('操作只在文本转换中配置，工具搜索和置顶不重复列出单个操作', () => {
    for (const op of PIPELINE_OPERATIONS) {
      expect(resolveEntry(op.value)).toBeUndefined()
      expect(searchEntries(op.label).some((e) => e.id === 'text-transform')).toBe(true)
    }
    for (const query of [
      '去重',
      'URL 编码',
      'JSON格式化',
      '压缩 JSON',
      'JSON 转义',
      '文本统计',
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
      expect(searchEntries(query).map((e) => e.id)).toEqual(['text-transform'])
    }
    expect(
      restorePins(['text-transform', 'json', 'json', null, 'format', 'base64-decode', 'unknown']),
    ).toEqual(['text-transform', 'json'])
    expect(restorePins({})).toEqual([])
  })
})
