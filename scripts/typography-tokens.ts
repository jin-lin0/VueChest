import type { Linter, Rule } from 'eslint'

/** Vue、独立样式文件和全量测试使用相同的判定条件。 */
export function fixedFontSizes(text: string) {
  const issues: { line: number; column: number; declaration: string }[] = []
  const declarations =
    /\b(font(?:-size)?\s*:[^;{}]+)(?=[;}])|\bfont-size\s*=\s*["'](?:\d*\.?\d+)["']/g
  for (const match of text.matchAll(declarations)) {
    const css = match[1]
    if (css && !/(?:px|rem)\b/.test(css)) continue
    if (css?.startsWith('font-size') && css.includes('clamp(')) continue
    const index = match.index
    issues.push({
      line: text.slice(0, index).split('\n').length,
      column: index - text.lastIndexOf('\n', index - 1),
      declaration: match[0].trim().replace(/\s+/g, ' '),
    })
  }
  return issues
}

const message = '固定字号请使用 public/tokens.css 中的 var(--font-size-*) 变量。'

export const vueTypographyRule: Rule.RuleModule = {
  meta: { type: 'problem', schema: [] },
  create(context) {
    return {
      Program() {
        for (const { line, column } of fixedFontSizes(context.sourceCode.text)) {
          context.report({ loc: { line, column: column - 1 }, message })
        }
      },
    }
  },
}

// 独立 CSS/SCSS 只做文本检查，不交给 JS 解析器。Vue 保留自己的原生处理器。
const diagnostics = new Map<string, Linter.LintMessage[]>()
export const styleTypographyProcessor: Linter.Processor = {
  preprocess(text, filename) {
    diagnostics.set(
      filename,
      fixedFontSizes(text).map(({ line, column }) => ({
        line,
        column,
        message,
        ruleId: 'vuechest/typography-tokens',
        severity: 2,
      })),
    )
    return []
  },
  postprocess(_, filename) {
    const result = diagnostics.get(filename) ?? []
    diagnostics.delete(filename)
    return result
  },
}
