import { afterEach, describe, expect, it, vi } from 'vitest'
import { compareText, copyDifferences, type Comparison } from '../compare'
import { analyze } from '../analysis'
import { inspectRegex, matchList, extractGroup } from '../regex'
import { runPipelineStep } from '../pipeline'
import { parseScript } from '../customOperations'
import { builtinCode } from '../operationSource'
import { newStep } from '../operations'

describe('文本对比', () => {
  const options: Comparison = {
    mode: 'line',
    before: 'a\r\nold\r\nc\r\nd\r\n',
    after: 'a\nnew\nc\nD\n',
    ignoreCase: false,
    trim: false,
  }
  it('统一换行，分别保留左右行号，相邻增删合并为一处差异', () => {
    const result = compareText(options)
    expect(result).toMatchObject({ blocks: 2, added: 2, removed: 2 })
    expect(result.items.map((row) => [row.before, row.after, row.block])).toEqual([
      [1, 1, undefined],
      [2, undefined, 1],
      [undefined, 2, 1],
      [3, 3, undefined],
      [4, undefined, 2],
      [undefined, 4, 2],
    ])
    expect(copyDifferences(result.items, true)).toBe(' a\n-old\n+new\n c\n-d\n+D')
    expect(compareText({ ...options, ignoreCase: true }).blocks).toBe(1)
  })
  it('可忽略行首尾空白，并能保留空行或文件末尾换行差异', () => {
    expect(compareText({ ...options, before: '  a  \n', after: 'a\n', trim: true }).blocks).toBe(0)
    const ending = compareText({ ...options, before: 'a', after: 'a\n' })
    expect(ending.items[0].noNewline).toBe(true)
    expect(copyDifferences(ending.items, true)).toContain('No newline')
    expect(compareText({ ...options, before: 'a\n', after: 'a\n\n' }).added).toBe(1)
  })
  it('按字符保留 Unicode 码点，按词保留空格变化，复制结果区分增删', () => {
    const input = { ...options, before: 'foo😀', after: 'food🌲' }
    const char = compareText({ ...input, mode: 'char' })
    const word = compareText({ ...input, mode: 'word' })
    expect(char.added).toBe(2)
    expect(char.removed).toBe(1)
    expect(copyDifferences(char.items, false)).toBe('foo[-😀-]{+d🌲+}')
    expect(word.items[0].text).toContain('foo')
    expect(compareText({ ...options, before: 'a b', after: 'a  b', mode: 'word' }).blocks).toBe(1)
  })
})

describe('正则测试与流水线', () => {
  const options = { pattern: '(?<key>[A-Z])-(\\d+)', flags: 'g', replacement: '$<key>=$2' }
  const input = 'A-1 B-22'
  it('标志控制匹配范围，替换、提取和源码副本遵循相同规则', async () => {
    for (const flags of ['', 'g']) {
      const { matches, replaced } = inspectRegex(input, { ...options, flags })
      expect(matches).toHaveLength(flags ? 2 : 1)
      expect(replaced).toBe(flags ? 'A=1 B=22' : 'A=1 B-22')
      expect(extractGroup(matches, '2')).toBe(flags ? '1\n22' : '1')
      const step = { ...newStep('matches'), ...options, flags, capture: 'key' }
      const { source } = await parseScript(builtinCode(step))
      const copy = await import(
        /* @vite-ignore */ 'data:text/javascript;charset=utf-8,' + encodeURIComponent(source)
      )
      expect(await copy.transform(input)).toBe(flags ? 'A\nB' : 'A')
      expect(await runPipelineStep(input, 'matches', step)).toBe(extractGroup(matches, 'key'))
      expect(await runPipelineStep(input, 'regex-replace', step)).toBe(replaced)
    }
  })
  it('未匹配的可选组保留空行，零宽匹配按 Unicode 前进', () => {
    const optional = matchList('a ab', { pattern: 'a(b)?' })
    expect(extractGroup(optional, '1')).toBe('\nb')
    const zero = matchList('🌲中', { pattern: '(?=.)', flags: 'gu' })
    expect(zero.map((m) => m.index)).toEqual([0, 2])
    expect(() => extractGroup(optional, 'missing')).toThrow('捕获组')
    expect(() => matchList('x', { pattern: 'a', flags: 'gg' })).toThrow()
    expect(() => matchList('x'.repeat(10001), { pattern: '.' })).toThrow('匹配过多')
  })
})

describe('后台计算', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })
  it('中止过期任务时销毁独占线程', async () => {
    const terminate = vi.fn()
    vi.stubGlobal(
      'Worker',
      class {
        terminate = terminate
        postMessage = vi.fn()
      },
    )
    const controller = new AbortController()
    const result = analyze('regex', { text: 'input', options: { pattern: 'x' } }, controller.signal)
    controller.abort()
    await expect(result).rejects.toMatchObject({ name: 'AbortError' })
    expect(terminate).toHaveBeenCalledOnce()
  })
})
