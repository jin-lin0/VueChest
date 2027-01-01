import { describe, expect, it } from 'vitest'
import { ComboPractice, lessons } from '../practice'

function advance(d: ComboPractice, ticks: number) {
  for (let i=0; i<ticks; i++) d.tick()
}

describe('连招演练', () => {
  it.each(lessons)('$name · 演示和真人输入的每段伤害一致，按命中而非按键计数', lesson => {
    const demo = new ComboPractice(lesson,true)
    const manual = new ComboPractice(lesson)
    for (const step of lesson.steps) {
      expect(manual.prompt).toBe(step.action)
      const count = manual.hits
      manual.command(step.action)
      manual.tick()
      expect(manual.hits).toBe(count)
      for (let i=0; i<120 && manual.hits===count; i++) manual.tick()
      expect(manual.hits).toBe(count+1)
    }
    advance(demo,300)
    expect(demo.result).toBe('演示结束')
    expect(manual.result).toBe('连招完成')
    for (const d of [demo,manual]) {
      expect(d.events.filter(e=>e.effect==='hit').map(e=>e.move)).toEqual(lesson.steps.map(s=>s.move))
      expect(d.rival.hp).toBe(manual.rival.hp)
      expect(d.events.some(e=>e.enemy && e.effect==='cast')).toBe(false)
    }
  })

  it.each(lessons)('$name · 错过有效窗口不能补记成功', lesson => {
    const d = new ComboPractice(lesson)
    d.command(lesson.steps[0].action)
    advance(d,180)
    expect(d.result).toBe('衔接超时')
    expect(d.hits).toBe(1)
    expect(d.prompt).toBeUndefined()
  })

  it('输入错误分支或挥空均不计作完成', () => {
    const wrong = new ComboPractice()
    wrong.command('dash')
    wrong.command('cleave')
    advance(wrong,150)
    expect(wrong.result).toBe('招式不符')
    expect(wrong.hits).toBe(1)
    const miss = new ComboPractice()
    miss.rival.z = -8
    miss.command('dash')
    advance(miss,150)
    expect(miss.result).toBe('未命中')
    expect(miss.hits).toBe(0)
  })
})
