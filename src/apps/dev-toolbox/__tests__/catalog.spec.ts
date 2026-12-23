import { describe, expect, it } from 'vitest'
import { entries, GROUPS, tools, restorePins, searchEntries, resolveEntry } from '../catalog'

describe('工具箱导航', () => {
  it('只将主工具列在目录，搜索可直达子功能', () => {
    expect(tools).toHaveLength(17)
    expect(new Set(tools.map((t) => t.group))).toEqual(new Set(GROUPS))
    expect(new Set(entries.map((e) => e.id)).size).toBe(entries.length)
    expect(searchEntries('  去重 ')[0]).toMatchObject({
      id: 'unique-lines',
      tool: { id: 'text-transform' },
    })
    expect(searchEntries('base64')[0].id).toBe('base64-encode')
    expect(searchEntries('  URL 编码')[0].id).toBe('url-encode')
    expect(searchEntries('schema')[0].id).toBe('json-schema')
    expect(searchEntries('YML')[0].id).toBe('yaml')
    expect(searchEntries('不存在的操作')).toEqual([])
  })
  it('原有链接和置顶可以找到合并后的工具，去重时保留顺序', () => {
    const previous =
      'pipeline text-transform base64 timestamp url html-entity unicode jwt timezone cron duration json json-csv yaml xml markdown radix naming toml ini query-json form-data hash generator text-stats lines case diff color query ua qrcode regex curl json-schema punycode hexdump gzip image-base64 palette'
    expect(previous.split(' ').filter((id) => !resolveEntry(id))).toEqual([])
    expect(
      restorePins([
        'pipeline',
        'base64',
        null,
        'unknown',
        'text-transform',
        'json',
        'base64-encode',
        'lines',
      ]),
    ).toEqual(['text-transform', 'base64-encode', 'json', 'lines'])
    expect(restorePins({})).toEqual([])
  })
})
