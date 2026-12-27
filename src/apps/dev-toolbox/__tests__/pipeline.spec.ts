import { describe, expect, it } from 'vitest'
import {
  decodePipeline,
  encodePipeline,
  runPipeline,
  runPipelineStep,
  shareable,
  type PipelineStep,
} from '../pipeline'

const steps: PipelineStep[] = [
  { id: '1', operation: 'trim-lines' },
  { id: '2', operation: 'unique-lines' },
  { id: '3', operation: 'sort-lines' },
]

describe('tool pipeline', () => {
  it('passes each output into the next operation', async () => {
    const result = await runPipeline(' b\na\na ', steps)
    expect(result.output).toBe('a\nb')
    expect(result.stages).toHaveLength(3)
  })

  it('round-trips UTF-8 through Base64 and Gzip', async () => {
    const base64 = await runPipeline('你好 VueChest', [
      { id: '1', operation: 'base64-encode' },
      { id: '2', operation: 'base64-decode' },
      { id: '3', operation: 'gzip-compress' },
      { id: '4', operation: 'gzip-decompress' },
    ])
    expect(base64.output).toBe('你好 VueChest')
  })

  it('serializes pipeline steps for deep links', () => {
    const encoded = encodePipeline(steps)
    expect(decodePipeline(encoded).map((item) => item.operation)).toEqual(
      steps.map((item) => item.operation),
    )
  })
  it('JSON 格式化、压缩和字符串转义可以组合执行', async () => {
    const original = '{"名称":"甲","id":42}'
    const { stages, output } = await runPipeline(original, [
      { id: '1', operation: 'json-format' },
      { id: '2', operation: 'json-minify' },
      { id: '3', operation: 'json-escape' },
    ])
    expect(stages[0].output).toBe('{\n  "名称": "甲",\n  "id": 42\n}')
    expect(stages[1].output).toBe(original)
    expect(JSON.parse(output)).toBe(original)
    expect(await runPipelineStep('第一行\n"第二行"', 'json-escape')).toBe(
      JSON.stringify('第一行\n"第二行"'),
    )
  })
  it('按顺序应用条件、替换和提取，跳过停用步骤并保留中间结果', async () => {
    const plan: PipelineStep[] = [
      { id: '1', operation: 'include-lines', pattern: 'ID' },
      { id: '2', operation: 'uppercase', disabled: true },
      { id: '3', operation: 'replace', pattern: 'ID', replacement: 'no' },
      { id: '4', operation: 'matches', pattern: 'no[0-9]+' },
    ]
    const result = await runPipeline('ID1\r\nID2\r\nother', plan)
    expect(result.stages.map((s) => s.output)).toEqual(['ID1\nID2', 'no1\nno2', 'no1\nno2'])
    expect(await runPipelineStep('getHTTPValue\nuser-id', 'snake')).toBe('get_http_value\nuser_id')
    expect(await runPipelineStep('U+4F60 0x1f600', 'unicode-decode')).toBe('你😀')
  })
  it('UTF-8 文本可在 URL 安全编码、Hex 转储和实体编码后还原', async () => {
    const text = '中文 😀 |abc| <a href="foo"> &lt;'
    const encoded = await runPipelineStep(text, 'base64-encode', { urlSafe: true })
    expect(encoded).not.toMatch(/[+/=]/)
    expect(await runPipelineStep(encoded, 'base64-decode', { urlSafe: true })).toBe(text)
    expect(await runPipelineStep(await runPipelineStep(text, 'hex-dump'), 'hex-restore')).toBe(text)
    expect(await runPipelineStep(await runPipelineStep(text, 'html-encode'), 'html-decode')).toBe(
      text,
    )
  })
  it('本地 JS 只能通过显式执行器运行，分享链接不支持自定义操作或参数', async () => {
    const js: PipelineStep = { id: '1', operation: 'js:example' }
    await expect(runPipeline('x', [js])).rejects.toThrow('JS')
    expect((await runPipeline('x', [js], async (s, id) => s + id)).output).toBe('xjs:example')
    expect(shareable([{ id: '2', operation: 'replace', pattern: 'private' }])).toBe(false)
    expect(() => encodePipeline([js])).toThrow()
    expect(() => decodePipeline(btoa('["js:example"]'))).toThrow()
    expect(() => decodePipeline(btoa('["unknown"]'))).toThrow()
    expect(() => decodePipeline(btoa(JSON.stringify(Array(21).fill('uppercase'))))).toThrow()
  })
})
