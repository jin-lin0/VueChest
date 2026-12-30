import { describe, expect, it } from 'vitest'
import {
  addressError,
  createDraftApi,
  draftName,
  queryFields,
  withQueryFields,
} from '../request-address'
import { historySnapshot } from '../history'
import { createSavedRequestFromApi, createSavedRequestFromCurl } from '../saved-request'
import { parseCurlCommand } from '../curl-importer'
import { buildRequestUrl } from '../request-utils'

describe('快速请求地址', () => {
  it('查询编辑保留未修改的编码、同名项、开关和片段', () => {
    const url = 'https://example.org/?q=a+b&q=c%20d&flag&empty=&item=x%3Dy#top'
    const fields = queryFields(url)
    expect(fields.map((f) => f.value)).toEqual(['a b', 'c d', '', '', 'x=y'])
    expect(withQueryFields(url, fields)).toBe(url)
    fields[1].value = '✨&x=y'
    fields.push({ name: 'page', value: '{{page}}' })
    const edited = withQueryFields(url, fields)
    expect(edited).toBe(
      'https://example.org/?q=a+b&q=%E2%9C%A8%26x%3Dy&flag&empty=&item=x%3Dy&page={{page}}#top',
    )
    expect(buildRequestUrl(createDraftApi(edited), {})).toBe(edited)
    expect(withQueryFields(edited, [])).toBe('https://example.org/#top')
  })
  it('校验仅允许可用的 HTTP 地址，未解析的模板可保存但不可发送', () => {
    for (const invalid of [
      '',
      'http://',
      '//example.org',
      'file:///demo',
      'https://x y/',
      '{{host}}/1',
    ]) {
      expect(addressError(invalid)).toBeTruthy()
    }
    expect(addressError('{{host}}/1', true)).toBeUndefined()
    expect(addressError('http://localhost:3000/items?i=1')).toBeUndefined()
    expect(draftName('https://example.org/items?page=7')).toBe('example.org')
  })
  it('参数支持主动清空默认值和在编码前替换变量', () => {
    const api = createDraftApi('https://example.org/{id}?a={a}&b={b}&flag=')
    api.params = ['id', 'a', 'b', 'c'].map((name) => ({
      name,
      type: 'string',
      required: false,
      defaultValue: 'test',
      description: '',
    }))
    expect(
      buildRequestUrl(api, { id: '{{id}}', a: '', b: '', c: '' }, [
        { id: '1', key: 'id', value: 'a/b', enabled: true },
      ]),
    ).toBe('https://example.org/a%2Fb?flag=')
    expect(buildRequestUrl(api, { a: '', c: '' })).toBe('https://example.org/test?b=test&flag=')
  })
  it('同名目录参数与查询环境变量分别解析，保留参数内的特殊字符', () => {
    const api = createDraftApi('{{base}}/items/{id}?query={{ id }}&tag=a+b#part')
    api.params = [
      { name: 'id', type: 'string', required: true, defaultValue: '2', description: '' },
    ]
    const variables = [
      { id: '1', key: 'id', value: 'a&b=c#d +', enabled: true },
      { id: '2', key: 'base', value: 'https://example.org', enabled: true },
    ]
    expect(buildRequestUrl(api, {}, variables)).toBe(
      'https://example.org/items/2?query=a%26b%3Dc%23d%20%2B&tag=a+b#part',
    )
    const invalid = buildRequestUrl(api, { id: '{{missing}}' }, variables)
    expect(addressError(invalid)).toContain('环境变量')
  })
  it('临时请求历史使用未展开的地址，移除敏感查询值和片段', () => {
    const api = createDraftApi('{{host}}/search?q=a+b&%6bey=omit-me&key=omit-me#omit-me')
    const source = createSavedRequestFromApi(api, 'one')
    const history = historySnapshot(source, api.url)
    expect(history.requestUrl).toBe('{{host}}/search?q=a+b&key=&key=')
    expect(history.omitted).toBe(true)
    expect(JSON.stringify(history)).not.toContain('omit-me')
  })
  it('临时导入 cURL 与集合复用相同的正文和请求头配置', () => {
    const parsed = parseCurlCommand(`curl 'https://example.org/items?a=3' --json '{"name":"Vue"}'`)
    const api = createDraftApi(parsed.url, parsed.method)
    const request = createSavedRequestFromCurl(api, 'one', parsed)
    expect(api.method).toBe('POST')
    expect(request.body).toBe('{"name":"Vue"}')
    expect(
      request.headers.some((h) => h.name === 'Content-Type' && h.value === 'application/json'),
    ).toBe(true)
  })
})
