import { describe, expect, it } from 'vitest'
import { isVisualMarkdownEquivalent } from '../visual-markdown'

describe('可视化编辑器排版检查', () => {
  it('接受《A 股短线交易知识库》中等效的加粗排版', () => {
    expect(
      isVisualMarkdownEquivalent(
        '每条原子都标注了**可信度（0–100）**与**状态**，帮助你判断内容可靠程度：',
        '每条原子都标注了**可信度（0–100）与状态**，帮助你判断内容可靠程度：',
      ),
    ).toBe(true)
  })

  it.each([
    ['**可信度**与**状态**', '可信度与状态'],
    ['[知识中心](/stock/knowledge)', '[知识中心](/docs)'],
    ['| 状态 |\n| :---: |\n| 已验证 |', '| 状态 |\n| --- |\n| 已验证 |'],
  ])('继续拦截实际格式变化 %s', (source, converted) => {
    expect(isVisualMarkdownEquivalent(source, converted)).toBe(false)
  })
})
