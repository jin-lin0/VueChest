// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { parseCurlCommand } from '@/apps/api-manager/curl-importer'
import { utf8ToBase64 } from '@/utils/devtoolbox'
import { builtinCode } from '../operationSource'
import { executeScript, parseScript } from '../customOperations'
import { availableModules, loadModule, moduleImport } from '../operationModules'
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
      expect(code).not.toMatch(/\btools\./)
      expect(code).not.toMatch(/import\(['"](?:@\/|\.\.?\/)/)
      const { source } = await parseScript(code)
      // 仅运行仓库中随产品发布的内置实现，不依赖浏览器 Blob URL。
      const url = 'data:text/javascript;charset=utf-8,' + encodeURIComponent(source)
      const copy = await import(/* @vite-ignore */ url)
      const expected = await runPipelineStep(input, value, step)
      expect(await copy.transform(input, loadModule)).toBe(expected)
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

describe('JS 操作的可用依赖', () => {
  it.each(availableModules)(
    '$name 的导入可以运行，复制时保留标准 import',
    async ({ name, binding }) => {
      const statement = moduleImport(name)
      const script = await parseScript(statement + '\nreturn ' + binding)
      expect(script.unsupported).toBe('')
      expect(script.locations.get(name)).toEqual({ start: 0, end: statement.length })
      expect(script.moduleCode).toContain(statement)
      expect(script.moduleCode).not.toContain('__load')
      const copy = await import(
        /* @vite-ignore */ 'data:text/javascript,' + encodeURIComponent(script.source)
      )
      expect(await copy.transform('', loadModule)).toBeDefined()
    },
  )

  it('域名转换的包名和 npm 路径共用一个入口，插入时避开 Node 内置模块', async () => {
    const key = 'punycode/punycode.js'
    expect(availableModules.filter(({ name }) => name.startsWith('punycode'))).toHaveLength(1)
    expect(moduleImport(key)).toBe("import punycode from 'punycode/punycode.js'")
    expect(await loadModule('punycode')).toBe(await loadModule(key))
    const script = await parseScript("import idn from 'punycode'\nreturn idn.toASCII(input)")
    expect(script.locations.has(key)).toBe(true)
    expect(script.packages).toEqual(['punycode'])
  })

  it('插入时避开声明、解构和导入别名，保留代码中尚未绑定的变量名', async () => {
    const { bindings } = await parseScript(`import { marked as Papa } from 'marked'
      const { a: marked, b: Papa2 } = {}
      function changeCase() {}
      return yaml.load(input)`)
    expect(moduleImport('marked', bindings)).toBe("import { marked as marked2 } from 'marked'")
    expect(moduleImport('papaparse', bindings)).toBe("import Papa3 from 'papaparse'")
    expect(moduleImport('change-case', bindings)).toBe("import * as changeCase2 from 'change-case'")
    expect(moduleImport('js-yaml', bindings)).toBe("import * as yaml from 'js-yaml'")
  })

  it.each(["import dayjs from 'dayjs'", "await import('dayjs')", 'await import(`dayjs`)'])(
    '执行 %s 时明确指出站内不支持的模块，仍能导出源码',
    async (snippet) => {
      const source = snippet + '\nreturn input'
      const script = await parseScript(source)
      expect(script.moduleCode).toContain(snippet)
      await expect(executeScript('', source)).rejects.toThrow('站内不支持导入“dayjs”')
    },
  )

  it('动态导入的变量在运行时解析，原样保留模块 URL、注释和字符串', async () => {
    const snippet = `// import x from 'missing'
const sample = "import('dayjs')"
const { snakeCase } = await import(input)
return [snakeCase('getHTTPValue'), sample, await import(\`entities\`)]`
    const script = await parseScript(snippet)
    expect(script.unsupported).toBe('')
    expect(script.packages).toEqual(['entities'])
    expect(script.moduleCode).toContain(snippet)
    const { start, end } = script.locations.get('entities')!
    expect(snippet.slice(start, end)).toBe('import(`entities`)')
    const copy = await import(
      /* @vite-ignore */ 'data:text/javascript,' + encodeURIComponent(script.source)
    )
    expect(await copy.transform('change-case', loadModule)).toEqual([
      'get_http_value',
      "import('dayjs')",
      expect.objectContaining({ decodeHTML: expect.any(Function) }),
    ])
    await expect(copy.transform('dayjs', loadModule)).rejects.toThrow('站内不支持导入“dayjs”')
    const url = 'data:text/javascript,' + encodeURIComponent('export const snakeCase = () => "ok"')
    expect((await copy.transform(url, loadModule))[0]).toBe('ok')
  })

  it('变量形式的 URL 保留浏览器导入属性', async () => {
    const script = await parseScript(
      "return (await import(input, { with: { type: 'json' } })).default",
    )
    const copy = await import(
      /* @vite-ignore */ 'data:text/javascript,' + encodeURIComponent(script.source)
    )
    const url = 'data:application/json,' + encodeURIComponent('{"id":42}')
    expect(await copy.transform(url, loadModule)).toEqual({ id: 42 })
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

describe('转换精度与副本依赖', () => {
  it('保留超大整数、指数和小数的原文，支持四格缩进与路径提取', async () => {
    const raw = '{"id":9223372036854775807,"value":1.234567890123456789,"e":1e+30}'
    const formatted = await runPipelineStep(raw, 'json-format', { indent: 4 })
    expect(formatted).toContain('\n    "id": 9223372036854775807')
    expect(await runPipelineStep(formatted, 'json-minify')).toBe(raw)
    expect(await runPipelineStep(raw, 'json-path', { pattern: '$.id' })).toBe('9223372036854775807')
    await expect(runPipelineStep(raw, 'json-path', { pattern: '$.id.value' })).rejects.toThrow(
      '未找到',
    )
  })

  it('完整 HTML 实体、混合分隔命名、透明度与大整数进制', async () => {
    expect(await runPipelineStep('&copy;&nbsp;&euro;&#x1f600;', 'html-decode')).toBe('©\u00a0€😀')
    expect(await runPipelineStep('getHTTPValue\rmy/path-item', 'snake')).toBe(
      'get_http_value\nmy_path_item',
    )
    expect(await runPipelineStep('rgb(50% 100% 0% / 75%)', 'color-convert')).toBe('#80ff00bf')
    expect(await runPipelineStep('#abc0', 'color-convert', { colorFormat: 'RGB' })).toBe(
      'rgba(170, 187, 204, 0)',
    )
    expect(await runPipelineStep('rebeccapurple', 'color-convert')).toBe('#663399')
    expect(await runPipelineStep('-0xFF_FF', 'radix', { fromBase: 16, toBase: 10 })).toBe('-65535')
    await expect(runPipelineStep('1__2', 'radix')).rejects.toThrow()
  })

  it('Unicode 查看和 Hex、Base64 可原样还原 BOM、换行与扩展字符，拒绝残缺字节', async () => {
    const text = '\ufeff中\t文\r\n🌳\u0000'
    for (const [encode, decode] of [
      ['unicode', 'unicode-decode'],
      ['hex-dump', 'hex-restore'],
      ['base64-encode', 'base64-decode'],
    ] as const) {
      expect(await runPipelineStep(await runPipelineStep(text, encode), decode)).toBe(text)
    }
    await expect(runPipelineStep('e4 b8 a', 'hex-restore')).rejects.toThrow()
    await expect(runPipelineStep('zz 41', 'hex-restore')).rejects.toThrow()
    await expect(runPipelineStep('U+D800', 'unicode-decode')).rejects.toThrow()
  })

  it('展示真实包导入和可编辑的全部本地函数，保留字符串里的示例', async () => {
    const code = builtinCode({ ...newStep('format'), from: 'JSON', to: 'CSV' })
    expect(code).toContain("import('papaparse')")
    expect(code).not.toMatch(/function (convertFormat|csvToJson|detectFormat)/)
    expect(code).toContain('function jsonToCsv')
    expect(code).not.toContain('function parseColor')
    const example = `import { snakeCase as snake } from 'change-case'
const sample = "import('entities')"
return [snake(input), sample, (await import('entities')).decodeHTML('&copy;')]`
    const { source } = await parseScript(example)
    const copy = await import(
      /* @vite-ignore */ 'data:text/javascript;charset=utf-8,' + encodeURIComponent(source)
    )
    expect(await copy.transform('helloWorld', loadModule)).toEqual([
      'hello_world',
      "import('entities')",
      '©',
    ])
  })
})

describe('复制函数与运行时一致性', () => {
  it('cURL 副本包含需要的解析函数，可直接导入导出的 ES 模块', async () => {
    const { moduleCode } = await parseScript(builtinCode(newStep('curl')))
    expect(moduleCode).toContain('function parseCurlCommand')
    expect(moduleCode).not.toMatch(/__load|@\/apps|buildCurlCommand|function literal/)
    const exported = await import(
      /* @vite-ignore */ 'data:text/javascript,' + encodeURIComponent(moduleCode)
    )
    const input = "curl 'https://example.com/echo' --form-string 'item=一;二'"
    expect(await exported.transform(input)).toBe(await runPipelineStep(input, 'curl'))
    const inverse = builtinCode(newStep('fetch-curl'))
    expect(inverse).toContain('function buildCurlCommand')
    expect(inverse).not.toContain('parseCurlCommand')
  })

  it('静态导入与括号开头的语句分离，支持用户同名变量和独立模块导入', async () => {
    const external = 'data:text/javascript,' + encodeURIComponent('export const twice = s => s + s')
    const snippet =
      "import { twice } from '" +
      external +
      "'\n" +
      "import { snakeCase } from 'change-case'\n" +
      "(input = twice(input))\nconst __load = '!'\nreturn snakeCase(input) + __load"
    const { source, moduleCode } = await parseScript(snippet)
    const runtime = await import(
      /* @vite-ignore */ 'data:text/javascript,' + encodeURIComponent(source)
    )
    expect(await runtime.transform('HelloWorld', loadModule)).toBe('hello_world_hello_world!')
    expect(moduleCode).toContain("import { snakeCase } from 'change-case'")
    const portable = await parseScript(
      "import { twice } from '" + external + "'\nreturn twice(input)",
    )
    const exported = await import(
      /* @vite-ignore */ 'data:text/javascript,' + encodeURIComponent(portable.moduleCode)
    )
    expect(await exported.transform('a')).toBe('aa')
  })
  it('静态导入在函数外，模板字符串保留原本的空格', async () => {
    const snippet =
      "import { snakeCase } from 'change-case'\nreturn \`项目\n  \${snakeCase(input)}\n结束\`"
    const { functionCode } = await parseScript(snippet)
    expect(functionCode).toMatch(/^import .*\nasync function transform\(input\)/)
    expect(functionCode).not.toContain('__load')
    const module = await parseScript(
      functionCode.replace('function transform(', 'function copy(') + '\nreturn copy(input)',
    )
    const copy = await import(
      /* @vite-ignore */ 'data:text/javascript;charset=utf-8,' + encodeURIComponent(module.source)
    )
    expect(await copy.transform('getHTTPValue', loadModule)).toBe('项目\n  get_http_value\n结束')
  })
  it('原样保留特殊字段名、负零和数值精度，查询串与 CSV 也保留数字原文', async () => {
    const raw =
      '{"__proto__":1,"isLosslessNumber":true,"id":9223372036854775807,"d":-0,"nested":{"x":1.00}}'
    const formatted = await runPipelineStep(raw, 'json-format')
    expect(await runPipelineStep(formatted, 'json-minify')).toBe(raw)
    expect(await runPipelineStep(raw, 'json-path', { pattern: '$.__proto__' })).toBe('1')
    expect(await runPipelineStep(raw, 'json-query')).toBe(
      '__proto__=1&isLosslessNumber=true&id=9223372036854775807&d=-0&nested=%7B%22x%22%3A1.00%7D',
    )
    expect(await runPipelineStep('[' + raw + ']', 'format', { from: 'JSON', to: 'CSV' })).toBe(
      '__proto__,isLosslessNumber,id,d,nested\n1,true,9223372036854775807,-0,"{""x"":1.00}"',
    )
  })
  it.each([
    ['Markdown', 'HTML', '# 标题\n\n**正文**', ['dompurify', 'marked']],
    ['HTML', 'Markdown', '<h1>标题</h1>', ['turndown']],
    ['JSON', 'CSV', '[{"id":9223372036854775807}]', ['core-js-pure', 'papaparse']],
    ['CSV', 'JSON', 'id;name\n42;示例', ['papaparse']],
    ['JSON', 'YAML', '{"id":42}', ['js-yaml']],
    ['YAML', 'JSON', 'id: 42', ['js-yaml']],
    ['JSON', 'TOML', '{"id":42}', ['smol-toml']],
    ['TOML', 'JSON', 'id = 42', ['smol-toml']],
    ['JSON', 'XML', '{"item":{"id":42}}', ['fast-xml-parser']],
    ['XML', 'JSON', '<item>42</item>', ['fast-xml-parser']],
    ['JSON', 'INI', '{"name":"demo"}', ['ini']],
    ['INI', 'JSON', 'name=demo', ['ini']],
  ] as const)(
    '固定 %s → %s 只导出对应依赖，副本和原生转换结果相同',
    async (from, to, input, packages) => {
      const step = { ...newStep('format'), from, to, indent: 4, forceText: true }
      const code = builtinCode(step)
      expect(code).not.toMatch(/@\/lib\/|formatConverters|resolveFormat|detectFormat/)
      const { source, packages: dependencies } = await parseScript(code)
      expect(dependencies).toEqual(packages)
      const copy = await import(
        /* @vite-ignore */ 'data:text/javascript;charset=utf-8,' + encodeURIComponent(source)
      )
      const result = await copy.transform(input, loadModule)
      expect(result).toBe(await runPipelineStep(input, 'format', step))
      expect(await copy.transform('  ', loadModule)).toBe('')
      if (from === 'Markdown') expect(result).toContain('标题')
      if (from === 'CSV') expect(JSON.parse(result)).toEqual([{ id: '42', name: '示例' }])
    },
  )
  it('自动识别副本仍能切换输入格式，并保留每次输入的分隔符', async () => {
    const step = { ...newStep('format'), from: 'auto' as const }
    const { source } = await parseScript(builtinCode(step))
    const copy = await import(
      /* @vite-ignore */ 'data:text/javascript;charset=utf-8,' + encodeURIComponent(source)
    )
    for (const input of [
      'id;name\n42;示例',
      'id\tname\n42\t示例',
      'id: 42',
      '{"id":42}',
      '<item>42</item>',
    ]) {
      expect(await copy.transform(input, loadModule)).toBe(
        await runPipelineStep(input, 'format', step),
      )
    }
  })
})

describe('转换边界与源码依赖', () => {
  it('整行地址和 ASCII 栏只在转储格式中生效，残缺字节不能静默补零', async () => {
    expect(await runPipelineStep('41424344  45\r\n46', 'hex-restore')).toBe('ABCDEF')
    expect(await runPipelineStep('0x41,0x42', 'hex-restore')).toBe('AB')
    await expect(runPipelineStep('0x4', 'hex-restore')).rejects.toThrow('字节')
    const text = '12345678|abcdefg| 二三 四'
    const dump = await runPipelineStep(text, 'hex-dump')
    expect(await runPipelineStep(dump.replace(/\n/g, '\r\n'), 'hex-restore')).toBe(text)
    const rows = await runPipelineStep(text, 'unicode')
    expect(await runPipelineStep(rows + '\r\n', 'unicode-decode')).toBe(text)
    expect(await runPipelineStep('', 'unicode-decode')).toBe('')
  })
  it('只列实际导入的已打包依赖，合并插件子路径、忽略字符串和注释', async () => {
    const script = await parseScript(`import { colord } from 'colord'
      import names from 'colord/plugins/names'
      // import('entities')
      const example = "import('change-case')"
      return (await import('core-js-pure/actual/json/index.js')).default.parse(input)`)
    expect(script.packages).toEqual(['colord', 'core-js-pure'])
    expect((await parseScript(builtinCode(newStep('uppercase')))).packages).toEqual([])
    expect((await parseScript(builtinCode(newStep('fetch-curl')))).packages).toEqual(['acorn'])
    expect((await parseScript(builtinCode(newStep('snake')))).packages).toEqual(['change-case'])
  })
})
