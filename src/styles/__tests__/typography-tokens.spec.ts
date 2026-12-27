import { readFileSync, readdirSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { fixedFontSizes } from '../../../scripts/typography-tokens'

const sourceRoot = fileURLToPath(new URL('../../', import.meta.url))
const tokensPath = fileURLToPath(new URL('../../../public/tokens.css', import.meta.url))
const STYLE_EXTENSIONS = new Set(['css', 'scss', 'vue'])

function collectStyleFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name)
    if (entry.isDirectory()) return collectStyleFiles(path)
    const extension = entry.name.split('.').pop() || ''
    return STYLE_EXTENSIONS.has(extension) ? [path] : []
  })
}

describe('typography tokens', () => {
  it('defines the global readable caption baseline', () => {
    const tokens = readFileSync(tokensPath, 'utf8')
    expect(tokens).toMatch(/--font-size-2xs:\s*10px/)
    expect(tokens).toMatch(/--font-size-caption:\s*var\(--font-size-2xs\)/)
  })

  it('does not hardcode fixed px/rem font sizes in components', () => {
    const offenders = collectStyleFiles(sourceRoot).flatMap((path) => {
      const content = readFileSync(path, 'utf8')
      return fixedFontSizes(content).map(
        ({ line, column, declaration }) =>
          `${relative(sourceRoot, path)}:${line}:${column} ${declaration}`,
      )
    })
    expect(offenders).toEqual([])
  })

  it('检查字号、跨行简写和 SVG 属性，并定位到声明所在行', () => {
    const source = [
      '.a { font-size: 13px; }',
      '.b { font:',
      '  600 0.9rem system-ui; }',
      '<text font-size="14">A</text>',
      '.c {font-size:12px}',
      '<div style="font-size: 1rem;"></div>',
    ].join('\n')
    expect(fixedFontSizes(source)).toEqual([
      { line: 1, column: 6, declaration: 'font-size: 13px' },
      { line: 2, column: 6, declaration: 'font: 600 0.9rem system-ui' },
      { line: 4, column: 7, declaration: 'font-size="14"' },
      { line: 5, column: 5, declaration: 'font-size:12px' },
      { line: 6, column: 13, declaration: 'font-size: 1rem' },
    ])
  })

  it('允许使用字号变量、相对字号和响应式展示字号', () => {
    expect(
      fixedFontSizes(`
      .a { font: 700 var(--font-size-title) system-ui; }
      .b { font-size: clamp(20px, 4vw, 44px); }
      .c { font-size: 0.9em; padding: 12px; }
      <text font-size="var(--font-size-meta)">A</text>
    `),
    ).toEqual([])
  })
})
