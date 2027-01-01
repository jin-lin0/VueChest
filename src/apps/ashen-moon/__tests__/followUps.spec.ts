import { describe, expect, it } from 'vitest'
import { attacks, cooldowns, Duel, STEP } from '../duel'

function setup() {
  const d = new Duel()
  d.mind.update = () => {}
  const run = (seconds: number) => {
    for (let i = 0; i < Math.round(seconds / STEP); i++) d.tick()
  }
  const hits = () => d.events.filter(e => e.effect === 'hit' && !e.enemy).map(e => e.move)
  d.command('dash')
  return { d, run, hits }
}

describe('流光突命中派生', () => {
  it.each([0, 1, 2] as const)('难度 %i 的 AI 无法在及时衔接的快攻中途起防，迟出手仍可挡', level => {
    const play = (input: number) => {
      const d = new Duel(level, () => 0)
      d.command('dash')
      for (let i = 0; i < 180; i++) {
        if (i === input || i === input + 32) d.command('strike')
        d.tick()
      }
      return d
    }
    const fast = play(45)
    expect(fast.bestCombo).toBe(3)
    const late = play(78)
    expect(late.events.some(e => e.effect === 'cast' && e.move === 'rising')).toBe(true)
    expect(late.events.some(e => e.effect === 'block' && e.enemy)).toBe(true)
    expect(late.bestCombo).toBeLessThan(3)
  })

  it('流光突不能把已起手的霸体攻击变成硬直', () => {
    const { d, run } = setup()
    d.rival.enter('crush')
    run(.35)
    expect(d.dashWindow).toBeGreaterThan(0)
    expect(d.rival.move).toBe('crush')
  })

  it.each([0, .06, .26, .48, .82])('第 %s 秒输入斩击，突进、挑斩和终式各命中一次', inputAt => {
    const { d, run, hits } = setup()
    run(inputAt)
    d.command('strike')
    run(Math.max(.4 - inputAt, 0) + .24)
    expect(d.player.move).toBe('rising')
    expect(d.dashWindow).toBe(0)
    expect(d.chain).toBe(1)
    d.command('strike')
    run(.85)
    expect(hits()).toEqual(['dash', 'rising', 'finish'])
    expect(d.bestCombo).toBe(3)
    expect(d.energy).toBe(55)
    expect(d.cooldown.cleave).toBe(0)
  })

  it('突刺命中停顿时可以预输入焚山斩，提前取消后摇，落地强破势且只扣一次冷却', () => {
    const { d, run, hits } = setup()
    d.rival.posture = 30
    run(.25)
    expect(d.freeze).toBeGreaterThan(0)
    expect(d.dashWindow).toBeCloseTo(1)
    d.command('cleave')
    run(.05)
    expect(d.dashWindow).toBeCloseTo(1)
    expect(d.cooldown.cleave).toBe(0)
    run(.13)
    expect(d.player.move).toBe('plunge')
    expect(d.elapsed).toBeLessThan(attacks.dash.span)
    expect(d.cooldown.cleave).toBeCloseTo(cooldowns.cleave - d.player.time)
    expect(d.command('cleave')).toBe(false)
    run(.4)
    expect(hits()).toEqual(['dash', 'plunge'])
    expect(d.rival.hp).toBe(d.rival.maxHp - attacks.dash.damage - attacks.plunge.damage)
    expect(d.rival.move).toBe('broken')
    expect(d.energy).toBe(45)
  })

  it.each(['挥空', '格挡', '闪避', '被打断', '决胜'])('%s 时不给派生，预输入不会偷放或扣费', result => {
    const { d, run } = setup()
    if (result === '挥空') d.rival.z = -8
    if (result === '格挡') d.rival.enter('guard', 2)
    if (result === '闪避') d.rival.enter('evade', .48)
    if (result === '决胜') d.rival.hp = 1
    if (result === '被打断') {
      d.rival.z = d.player.z - 2
      d.rival.enter('slash')
      d.rival.time = attacks.slash.beats[0] - STEP
    }
    d.command('cleave')
    run(.48)
    expect(d.dashWindow).toBe(0)
    run(.65)
    expect(d.cooldown.cleave).toBe(0)
    expect(d.events.filter(e => e.effect === 'cast' && !e.enemy).map(e => e.move)).toEqual(['dash'])
  })

  it.each(['过期', '格挡', '闪避', '挨打'])('%s 后无法再用上次的命中派生', result => {
    const { d, run } = setup()
    run(.7)
    expect(d.dashWindow).toBeGreaterThan(0)
    if (result === '过期') run(.34)
    if (result === '格挡') d.command('guard')
    if (result === '闪避') d.command('evade')
    if (result === '挨打') {
      d.rival.enter('slash')
      d.rival.time = attacks.slash.beats[0] - STEP
    }
    d.tick()
    expect(d.dashWindow).toBe(0)
    run(.55)
    d.command('cleave')
    d.tick()
    expect(d.player.move).toBe('cleave')
  })

  it('冷却中的焚山斩不覆盖有效的斩击预输入，暂停清空排队的派生', () => {
    const { d, run } = setup()
    d.cooldown.cleave = 3
    d.command('strike')
    expect(d.command('cleave')).toBe(false)
    run(.43)
    expect(d.player.move).toBe('rising')
    const second = setup()
    second.run(.26)
    second.d.command('cleave')
    second.d.release()
    second.run(.55)
    expect(second.d.player.move).toBe('idle')
    expect(second.d.cooldown.cleave).toBe(0)
  })
})
