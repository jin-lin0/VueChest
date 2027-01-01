import { describe, expect, it } from 'vitest'
import { attacks, Duel, LIMIT, STEP, type Attack } from '../duel'

function run(d: Duel, seconds: number) {
  for (let i = 0; i < Math.round(seconds / STEP); i++) d.tick()
}

function spar() {
  const d = new Duel(1, () => 0.95)
  d.mind.wait = 100
  d.mind.think = 100
  d.player.z = 1
  d.rival.z = -1
  return d
}

function incoming(move: Attack, time: number) {
  const d = spar()
  d.rival.enter(move)
  d.rival.time = attacks[move].beats[0] - time
  d.command('guard')
  d.input.guard = true
  run(d, time + 0.04)
  return d
}

describe('烬月 · 刀剑判定', () => {
  it('近身攻击有前摇，单段只命中一次，远处挥空', () => {
    const d = spar()
    d.command('strike')
    run(d, 0.13)
    expect(d.rival.hp).toBe(d.rival.maxHp)
    run(d, 0.4)
    expect(d.rival.hp).toBe(d.rival.maxHp - attacks.cut.damage)
    d.rival.z = -7
    d.command('strike')
    run(d, 0.6)
    expect(d.events.filter(e => e.effect === 'hit')).toHaveLength(1)
  })
  it('连击缓冲按顺序出招，重斩不能被取消', () => {
    const d = spar()
    for (let i = 0; i < 4; i++) {
      d.command('strike')
      run(d, 0.35)
    }
    expect(d.events.filter(e => e.effect === 'swing').map(e => e.move)).toEqual(['cut','return','finish'])
  })
  it('瞬时弹反打断连击，长按承受架势，危招穿透防御', () => {
    const a = incoming('flurry', 0.1)
    run(a, 0.7)
    expect(a.parries).toBe(1)
    expect(a.player.posture).toBe(0)
    expect(a.rival.posture).toBe(44)
    expect(a.player.hp).toBe(a.player.maxHp)
    const b = incoming('slash', 0.32)
    expect(b.player.posture).toBe(attacks.slash.force)
    expect(b.parries).toBe(0)
    expect(incoming('crush', 0.1).player.hp).toBeLessThan(b.player.hp)
  })
  it('闪避无敌帧有限，冷却期间不能连闪', () => {
    const d = spar()
    d.rival.enter('slash')
    d.rival.time = 0.54
    d.command('evade')
    run(d, 0.1)
    expect(d.dodges).toBe(1)
    expect(d.player.hp).toBe(d.player.maxHp)
    expect(d.command('evade')).toBe(false)
    run(d, 0.36)
    expect(d.player.invincible).toBe(false)
  })
  it('突进拉近距离，落斩破势后增伤，架势恢复', () => {
    const d = spar()
    d.rival.z = -5
    d.rival.posture = 60
    d.command('dash')
    run(d, 0.75)
    expect(d.player.z).toBeLessThan(-2)
    expect(d.command('dash')).toBe(false)
    d.command('cleave')
    run(d, 1.2)
    expect(d.rival.move).toBe('broken')
    d.command('strike')
    run(d, 0.3)
    expect(d.events.filter(e => e.effect === 'hit').at(-1)?.damage).toBeGreaterThan(attacks.cut.damage)
    run(d, 1.6)
    expect(d.rival.posture).toBe(0)
  })
  it('绝技必须满能量，只扣费一次，五段伤害并触发二阶段', () => {
    const d = spar()
    expect(d.command('storm')).toBe(false)
    d.energy = 100
    d.rival.hp = d.rival.maxHp / 2 + 2
    d.command('storm')
    run(d, 2)
    expect(d.energy).toBe(0)
    expect(d.bestCombo).toBe(5)
    expect(d.events.filter(e => e.effect === 'rage')).toHaveLength(1)
  })
  it('胜负确定后不重复计分', () => {
    const d = spar()
    d.rival.hp = 1
    d.command('strike')
    run(d, 0.3)
    expect(d.outcome).toBe('won')
    const score = d.score
    run(d, 20)
    expect(d.score).toBe(score)
    expect(d.events.filter(e => e.effect === 'kill')).toHaveLength(1)
  })
  it.each([0, 1, 2] as const)('本地 AI 难度 %i 主动追击、变招，能击败不抵抗的玩家', level => {
    let seed = 61
    const d = new Duel(level, () => (seed = seed * 16807 % 2147483647) / 2147483647)
    run(d, 70)
    expect(d.outcome).toBe('lost')
    expect(new Set(d.events.filter(e => e.effect === 'cast').map(e => e.move)).size).toBeGreaterThan(1)
  })
  it('跑动与突进保持在圆形场地内，单位不穿透', () => {
    const d = new Duel(2, () => 0.42)
    let closest = Infinity, farthest = 0
    for (let i = 0; i < 3600; i++) {
      d.input.forward = i % 240 < 160 ? -1 : 1
      d.input.side = Math.sin(i / 240)
      if (i % 121 === 0) d.command('evade')
      if (i % 600 === 0) d.command('dash')
      d.tick()
      for (const f of [d.player, d.rival]) farthest = Math.max(farthest, Math.hypot(f.x, f.z))
      closest = Math.min(closest, Math.hypot(d.player.x - d.rival.x, d.player.z - d.rival.z))
    }
    expect(farthest).toBeLessThanOrEqual(LIMIT + 0.001)
    expect(closest).toBeGreaterThan(1)
  })
})
