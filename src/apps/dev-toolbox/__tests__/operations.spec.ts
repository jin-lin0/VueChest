// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { parseCurlCommand } from '@/apps/api-manager/curl-importer'
import { utf8ToBase64 } from '@/utils/devtoolbox'
import { builtinCode } from '../operationSource'
import { parseScript } from '../customOperations'
import { operationTools } from '../operationTools'
import {
  newStep,
  PIPELINE_OPERATIONS,
  type BuiltinOperation,
  type PipelineStep,
} from '../operations'
import { runPipeline, runPipelineStep, shareable } from '../pipeline'

const token = [
  utf8ToBase64('{"alg":"none"}', true),
  utf8ToBase64('{"name":"测试","exp":100}', true),
  'signature',
].join('.')
const samples: Partial<Record<BuiltinOperation, string>> = {
  'base64-decode': utf8ToBase64('示例'),
  'unicode-decode': 'U+4E2D',
  'gzip-decompress': await runPipelineStep('测试', 'gzip-compress'),
  'hex-restore': 'e4 b8 ad',
  'json-format': '{"id":123}',
  'json-minify': '{ "a": 1 }',
  'json-unescape': '"abc"',
  'json-path': '{"key":"abc"}',
  format: 'id,name\n42,测试',
  query: 'https://example.com/path?a=123&b=1#hash',
  'query-json': 'a=1&a=3&b=2',
  'json-query': '{"name":"A B"}',
  'form-data': 'a=1\nb=2',
  punycode: '中国.com',
  'punycode-decode': 'xn--fiqs8s.com',
  curl: "curl 'https://example.com/api' --json '{\"a\":1}'",
  'fetch-curl': 'fetch("https://example.com/api")',
  jwt: token,
  ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36',
  radix: '6789',
  'timestamp-date': '1580000000',
  'date-timestamp': '2024-01-01T00:00:00Z',
  cron: '15 3 * * *',
  'color-convert': 'rgb(0, 255, 0)',
}

describe('内置操作源码', () => {
  it.each(PIPELINE_OPERATIONS)(
    '$label 的源码可以独立另存、执行并得到一致结果',
    async ({ value }) => {
      const input = samples[value] ?? ' fooBar \nhello\nhello'
      const step: PipelineStep = {
        ...newStep(value),
        pattern: value === 'json-path' ? '$.key' : 'hello',
        replacement: 'world',
      }
      const code = builtinCode(step)
      expect(code).not.toContain(step.id)
      const { source } = await parseScript(code)
      // 仅运行仓库中随产品发布的内置实现，不依赖浏览器 Blob URL。
      const url = 'data:text/javascript;charset=utf-8,' + encodeURIComponent(source)
      const copy = await import(/* @vite-ignore */ url)
      const expected = await runPipelineStep(input, value, step)
      expect(await copy.transform(input, operationTools)).toBe(expected)
    },
  )
  it('只拆分模块声明，保留动态导入、异步返回和注释', async () => {
    const script = "import { a,\n b } from 'module'\n// import c\nreturn await import('more')"
    const { imports, body } = await parseScript(script)
    expect(imports).toBe("import { a,\n b } from 'module'")
    expect(body).toBe("// import c\nreturn await import('more')")
    await expect(parseScript('return (')).rejects.toThrow()
  })
})

describe('可组合的转换操作', () => {
  it('自动识别上游解码结果，允许多次转换并独立设置分隔符和类型', async () => {
    const source = utf8ToBase64('id;count;name\n007;42;项目')
    const plan: PipelineStep[] = [
      newStep('base64-decode'),
      { ...newStep('format'), forceText: true },
      { ...newStep('format'), from: 'JSON', to: 'CSV', separator: '\t' },
      newStep('base64-encode'),
    ]
    const result = await runPipeline(source, plan)
    expect(JSON.parse(result.stages[1].output)).toEqual([{ id: '007', count: '42', name: '项目' }])
    expect(result.output).toBe(utf8ToBase64('id\tcount\tname\n007\t42\t项目'))
    expect(shareable(plan)).toBe(false)
  })
  it('解析 URL、读取字段和解码能前后串联，支持带标点的路径', async () => {
    const value = encodeURIComponent(utf8ToBase64('中文'))
    const result = await runPipeline('https://example.com/a?data.id=' + value + '&data.id=second', [
      newStep('query'),
      { ...newStep('json-path'), pattern: '$.params["data.id"][0]' },
      newStep('base64-decode'),
    ])
    expect(result.output).toBe('中文')
    await expect(runPipelineStep('{}', 'json-path', { pattern: '$.constructor' })).rejects.toThrow(
      '未找到',
    )
    await expect(runPipelineStep('[]', 'json-path', { pattern: '$[0' })).rejects.toThrow('路径')
  })
  it('查询串和表单处理重复字段、保留前导零并按需推断类型', async () => {
    const raw = 'a=1&a=2&lang=zh+CN&zip=001&enabled=true&__proto__=data'
    const decoded = JSON.parse(await runPipelineStep(raw, 'query-json', { inferTypes: true }))
    expect(decoded).toEqual({
      a: [1, 2],
      lang: 'zh CN',
      zip: '001',
      enabled: true,
      ['__proto__']: 'data',
    })
    expect(await runPipelineStep(JSON.stringify(decoded), 'json-query')).toBe(
      raw.replace('+', '%20'),
    )
    const body =
      'Content-Type: multipart/form-data; boundary="Test"\r\n\r\n--Test\r\nContent-Disposition: form-data; name="a"; filename="a.txt"\r\n\r\nhello\r\n--Test--'
    expect(JSON.parse(await runPipelineStep(body, 'form-data'))).toEqual([
      { name: 'a', filename: 'a.txt', content: 'hello' },
    ])
    expect(JSON.parse(await runPipelineStep('k=x\nk=y', 'form-data'))).toEqual({ k: ['x', 'y'] })
  })
  it('支持国际化域名、JWT 字段和浏览器信息解析', async () => {
    expect(await runPipelineStep('中国.com', 'punycode')).toBe('xn--fiqs8s.com')
    expect(await runPipelineStep('xn--fiqs8s.com', 'punycode-decode')).toBe('中国.com')
    const encoded = await runPipelineStep('域名', 'punycode', { labelOnly: true })
    expect(await runPipelineStep(encoded, 'punycode-decode', { labelOnly: true })).toBe('域名')
    expect(JSON.parse(await runPipelineStep(token, 'jwt', { jwtPart: 'payload' })).name).toBe(
      '测试',
    )
    expect(JSON.parse(await runPipelineStep(token, 'jwt')).expired).toBe(true)
    expect(JSON.parse(await runPipelineStep(samples.ua!, 'ua')).browser.name).toBe('Chrome')
  })
  it('cURL 与 Fetch 往返保留引号和正文，只读取静态代码', async () => {
    const input = `fetch("https://example.com/v1", { method: "POST", headers: {"X-A": "it's ok", "Content-Type": "application/json"}, body: JSON.stringify({n: 2, text: "a'b"}) })`
    const command = await runPipelineStep(input, 'fetch-curl')
    const again = await runPipelineStep(await runPipelineStep(command, 'curl'), 'fetch-curl')
    expect(parseCurlCommand(again)).toMatchObject({
      method: 'POST',
      url: 'https://example.com/v1',
      headers: expect.arrayContaining([{ name: 'X-A', value: "it's ok" }]),
      body: JSON.stringify({ n: 2, text: "a'b" }),
    })
    await expect(runPipelineStep('fetch(getURL())', 'fetch-curl')).rejects.toThrow('静态')
    await expect(
      runPipelineStep('fetch("https://example.com"); foo()', 'fetch-curl'),
    ).rejects.toThrow()
  })
  it('大整数、颜色和日期的转换可以继续作为文本使用', async () => {
    expect(await runPipelineStep('-FF_FF', 'radix', { fromBase: 16, toBase: 10 })).toBe('-65535')
    expect(await runPipelineStep('18446744073709551615', 'radix')).toBe('FFFFFFFFFFFFFFFF')
    expect(await runPipelineStep('hsl(120, 100%, 50%)', 'color-convert')).toBe('#00ff00')
    expect(await runPipelineStep('0', 'timestamp-date')).toBe('1970-01-01T00:00:00.000Z')
    expect(
      await runPipelineStep('1970-01-01T00:00:01.234Z', 'date-timestamp', { unit: 'ms' }),
    ).toBe('1234')
    expect((await runPipelineStep('0 8 * * *', 'cron', { count: 3 })).split('\n')).toHaveLength(3)
  })
})
