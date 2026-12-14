import { parse } from 'acorn'
import type { CodePractice } from '@/types/interview'

export const MAX_TESTS = 20

interface PracticeIssue {
  index: number
  field: 'starter' | 'expression' | 'expected'
  message: string
}

export function checkPractice(config: CodePractice | null): PracticeIssue | null {
  if (!config) return null
  if (config.starter.length > 50000)
    return { index: -1, field: 'starter', message: '初始代码最多 50000 个字符' }
  for (const [index, test] of config.tests.entries()) {
    if (!test.expression.trim()) return { index, field: 'expression', message: '请输入调用表达式' }
    if (test.expression.length > 4000)
      return { index, field: 'expression', message: '调用表达式最多 4000 个字符' }
    try {
      // 与运行器相同，调用处仅接受一个表达式。
      parse('(' + test.expression + '\n)', { ecmaVersion: 'latest' })
    } catch {
      return { index, field: 'expression', message: '调用表达式语法有误' }
    }
    if (test.expected.length > 4000)
      return { index, field: 'expected', message: '期望结果最多 4000 个字符' }
    if (!test.expected.trim()) return { index, field: 'expected', message: '请输入期望结果' }
    try {
      JSON.parse(test.expected)
    } catch {
      return { index, field: 'expected', message: 'JSON 格式有误' }
    }
  }
  return null
}
