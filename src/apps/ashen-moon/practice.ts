import { Duel, followUps, type Command } from './duel'

export const practiceKeys = { dash: 'Q', strike: 'J', cleave: 'E' } as const

export function isPracticeKey(action: Command): action is keyof typeof practiceKeys {
  return action in practiceKeys
}

const dash = { move: 'dash', action: 'dash', name: '流光突' } as const
const finish = { move: 'finish', action: 'strike', name: '终式' } as const
export const lessons = [
  { name: followUps.strike.name, steps: [dash, { ...followUps.strike, action: 'strike' }, finish] },
  { name: followUps.cleave.name, steps: [dash, { ...followUps.cleave, action: 'cleave' }] },
  { name: '三连斩', steps: [
    { move: 'cut', action: 'strike', name: '一式' },
    { move: 'return', action: 'strike', name: '二式' },
    finish,
  ] },
] as const
export type Lesson = typeof lessons[number]

// The target still recoils, takes damage and enters hit stop. Only the
// opponent's decision making is disabled. A demonstration uses normal inputs.
export class ComboPractice extends Duel {
  hits = 0
  attacking = false
  result = ''

  constructor(readonly lesson: Lesson = lessons[0], readonly demo = false) {
    super(1, Math.random, 'target')
    const gap = lesson.steps[0].move === 'cut' ? 2 : 4
    this.player.z = gap / 2
    this.rival.z = -gap / 2
  }

  get speed() {
    return this.demo ? .5 : 1
  }

  get remaining() {
    if (this.result || this.attacking) return 0
    if (!this.hits) return 1
    return this.dashWindow || this.returnWindow || this.finishWindow
  }

  get prompt() {
    return this.result || this.attacking ? undefined : this.lesson.steps[this.hits].action
  }

  override tick() {
    if (this.demo && this.elapsed >= .25 && this.prompt && !this.bufferedCommand) {
      this.command(this.prompt)
    }
    // Several simulation ticks can share one render frame and event queue.
    const first = this.events.length
    super.tick()
    if (this.result) return
    const step = this.lesson.steps[this.hits]
    let swung = false
    for (let i = first; i < this.events.length; i++) {
      const event = this.events[i]
      if (event.enemy) continue
      if (event.effect === 'cast') {
        if (event.move !== step.move) {
          this.result = '招式不符'
          break
        }
        this.attacking = true
      }
      if (event.effect === 'swing') swung = true
      if (event.effect === 'hit' && event.move === step.move) {
        this.attacking = false
        this.hits++
        if (this.hits === this.lesson.steps.length) this.result = this.demo ? '演示结束' : '连招完成'
      }
    }
    if (swung && this.attacking) this.result = '未命中'
    if (!this.result && !this.attacking && !this.remaining) this.result = '衔接超时'
    if (this.result) this.release()
  }
}
