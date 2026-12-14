import { describe, expect, it } from 'vitest'
import { rankQuestions, withinDays } from '../interviews'
import { defaultPractice } from '../practice'

describe('面经聚合', () => {
  it('以题目 ID 统计场次，按次数、最近日期排列，公司名去重', () => {
    const shared = { id: 1, title: '共享题目' }
    const other = { id: 2, title: '共享题目' }
    const base = {
      url: 'https://example.com/first',
      company: '甲',
      position: '',
      round: '',
      date: '2026-10-01',
      questions: [shared, other],
    }
    const ranked = rankQuestions([
      base,
      { ...base, url: 'https://example.com/next', questions: [shared], date: '2026-11-01' },
      { ...base, url: 'https://example.com/last', company: '乙', questions: [shared], date: null },
    ])
    expect(ranked.map((item) => item.count)).toEqual([3, 1])
    expect([...ranked[0].companies]).toEqual(['甲', '乙'])
    expect(ranked[0].latest).toBe('2026-11-01')
  })
  it('近 30 天包含今天和前 29 天，不猜测缺失日期', () => {
    const now = new Date(2026, 2, 1)
    expect(withinDays('2026-01-31', 30, now)).toBe(true)
    expect(withinDays('2026-01-30', 30, now)).toBe(false)
    expect(withinDays('2026-03-02', 30, now)).toBe(false)
    expect(withinDays(null, 30, now)).toBe(false)
    expect(withinDays(null, 0, now)).toBe(true)
  })
})
describe('练习配置', () => {
  it('默认不填充模板和用例', () => {
    expect(defaultPractice()).toEqual({ mode: 'implement', starter: '', tests: [] })
  })
})
