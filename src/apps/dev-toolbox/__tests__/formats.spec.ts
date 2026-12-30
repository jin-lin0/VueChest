// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest'
import { convertFormat, detectFormat, targets } from '../formats'
const config = { indent: 2, separator: ',', forceText: false }

describe('格式转换', () => {
  it.each(['YAML', 'XML', 'TOML', 'INI'] as const)('JSON 与 %s 双向转换', async (format) => {
    const data = { server: { name: '开发环境' } }
    const out = await convertFormat(JSON.stringify(data), 'JSON', format, config)
    expect(JSON.parse(await convertFormat(out, format, 'JSON', config))).toEqual(data)
  })
  it('CSV 可保留前导零、引号、换行和指定分隔符', async () => {
    const opts = { ...config, separator: ';' }
    const rows = [{ name: 'a;"b"\nc', id: '007', quantity: 2 }]
    const csv = await convertFormat(JSON.stringify(rows), 'JSON', 'CSV', opts)
    expect(JSON.parse(await convertFormat(csv, 'CSV', 'JSON', opts))).toEqual(rows)
    expect(
      JSON.parse(await convertFormat(csv, 'CSV', 'JSON', { ...opts, forceText: true }))[0].quantity,
    ).toBe('2')
    await expect(convertFormat('a,a\n1,2', 'CSV', 'JSON', config)).rejects.toThrow('重复')
    await expect(convertFormat('a,b\n1,"x', 'CSV', 'JSON', config)).rejects.toThrow('引号')
  })
  it('识别常见文本格式并限制无效组合', async () => {
    expect(
      [
        '[1,2]',
        'a,b\n1,2',
        'name: 42',
        '<item>1</item>',
        '[server]\nport=80',
        'name=Vue',
        '## note',
        '<h1>标题</h1>',
      ].map(detectFormat),
    ).toEqual(['JSON', 'CSV', 'YAML', 'XML', 'TOML', 'INI', 'Markdown', 'HTML'])
    expect(detectFormat('- id: 1\n  name: 测试')).toBe('YAML')
    expect(targets('HTML')).toEqual(['Markdown'])
    await expect(convertFormat('abc', 'HTML', 'CSV', config)).rejects.toThrow()
    await expect(convertFormat('<item>', 'XML', 'JSON', config)).rejects.toThrow()
  })
  it('Markdown 与 HTML 可以双向转换', async () => {
    const html = await convertFormat('# 内容', 'Markdown', 'HTML', config)
    expect(html).toContain('内容')
    expect(await convertFormat('<h1>内容</h1>', 'HTML', 'Markdown', config)).toContain('# 内容')
  })
})

it('CSV 处理 BOM、内嵌换行、双引号和动态表头，长编号保持精度', async () => {
  const data = '\ufeffid,name\r\n9007199254740993,"one\r\ntwo"\r\n001,"a""b"'
  expect(JSON.parse(await convertFormat(data, 'CSV', 'JSON', config))).toEqual([
    { id: '9007199254740993', name: 'one\r\ntwo' },
    { id: '001', name: 'a"b' },
  ])
  expect(
    await convertFormat('[{"id":9007199254740993},{"name":"a,b"}]', 'JSON', 'CSV', config),
  ).toBe('id,name\n9007199254740993,\n,"a,b"')
})
