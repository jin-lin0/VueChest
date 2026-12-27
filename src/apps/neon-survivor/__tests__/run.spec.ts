import { describe, expect, it } from 'vitest'
import { BOSS_TIMES, CAPTURE_TIME, STEP } from '../arena'
import { SurvivorRun } from '../run'
import type { Starter } from '../upgrades'

function createRun(starter: Starter = 'blade') {
  let seed = 512
  return new SurvivorRun(
    'normal',
    starter,
    undefined,
    () => (seed = (seed * 16807) % 2147483647) / 2147483647,
  )
}

describe('星渊战斗与奖励', () => {
  it('开局自动开火，按住瞄准覆盖自动锁定，暂停清空输入并冻结模拟', () => {
    const run = createRun()
    run.step()
    expect(run.bullets.length).toBeGreaterThan(0)
    run.input.pointer = { x: run.player.x, y: run.player.y - 100 }
    run.input.firing = true
    run.step()
    expect(run.player.angle).toBeCloseTo(-Math.PI / 2)
    run.input.dashQueued = true
    run.input.keys.add('d')
    run.pause()
    const elapsed = run.elapsed
    run.step()
    expect(run.elapsed).toBe(elapsed)
    expect(run.input.keys.size).toBe(0)
    expect(run.input.firing).toBe(false)
    run.resume()
    run.step()
    expect(run.player.dashTimer).toBe(0)
  })

  it('拒绝未展示的升级、重抽超限及选卡时强制恢复，经验溢出连续结算', () => {
    const run = createRun()
    run.player.xp = 119
    run.step()
    expect(run.phase).toBe('levelup')
    run.choose('glass')
    run.resume()
    expect(run.phase).toBe('levelup')
    for (let i = 0; i < 3; i++) run.reroll()
    const choices = run.choices
    run.reroll()
    expect(run.rerolls).toBe(0)
    expect(run.choices).toBe(choices)
    run.choose(choices[0].id)
    expect(run.player.level).toBe(3)
    expect(run.phase).toBe('levelup')
    run.choose(run.choices[0].id)
    expect(run.phase).toBe('playing')
    expect(run.hud().inventory.reduce((sum, c) => sum + c.level, 0)).toBe(3)
    expect(run.player.xp).toBe(4)
  })

  it.each(['beacon', 'rift'] as const)(
    '两处据点只能完成一处，%s 奖励与自然升级不会相互覆盖',
    (kind) => {
      const run = createRun()
      run.elapsed = 18
      run.step()
      expect(run.beacons).toHaveLength(2)
      const target = run.beacons.find((b) => b.kind === kind)!
      run.beacons[0].progress = 0.5
      Object.assign(run.player, { x: target.x, y: target.y, hp: 50, invulnerable: 1 })
      run.step()
      expect(run.hud().capture?.kind).toBe(kind)
      target.progress = CAPTURE_TIME - STEP / 2
      run.player.xp = run.player.nextXp
      run.step()
      expect(run.beacons).toHaveLength(0)
      expect(run.reward).toBe(kind)
      expect(run.choices.every((c) => c.category === '异变')).toBe(kind === 'rift')
      expect(run.player.hp).toBe(kind === 'beacon' ? 68 : 50)
      run.choose(run.choices[0].id)
      expect(run.reward).toBe('level')
      expect(run.phase).toBe('levelup')
    },
  )

  it('冲刺穿过同一目标仅命中一次，过载清弹、引爆并吸附拾取物', () => {
    const run = createRun('arc')
    run.step()
    const e = run.enemies[0]
    Object.assign(e, { x: run.player.x + 60, y: run.player.y, hp: 1000 })
    run.enemies.splice(1)
    run.bullets.length = 0
    run.input.keys.add('d')
    run.input.dashQueued = true
    for (let i = 0; i < 10; i++) run.step()
    expect([925, 850]).toContain(e.hp)
    expect(run.player.hp).toBe(100)
    run.pickups.push({
      x: 800,
      y: 800,
      life: 10,
      kind: 'xp',
      radius: 5,
      value: 6,
      phase: 0,
      attracted: false,
    })
    run.bullets.push({
      x: 100,
      y: 80,
      vx: 0,
      vy: 0,
      life: 4,
      radius: 5,
      damage: 15,
      enemy: true,
      color: '#fff',
      pierce: 0,
    })
    run.player.energy = 100
    run.input.overdriveQueued = true
    run.step()
    expect(run.player.energy).toBe(0)
    expect(run.player.overdrive).toBe(5)
    expect(run.pickups[0].attracted).toBe(true)
    expect(run.bullets.some((b) => b.enemy)).toBe(false)
    expect(e.hp).toBeLessThan(850)
  })

  it('穿透不会对同一敌人重复命中', () => {
    const run = createRun()
    run.step()
    const e = run.enemies[0]
    Object.assign(e, { hp: 1000, radius: 40 })
    run.bullets.length = 0
    run.bullets.push({
      x: e.x,
      y: e.y,
      vx: 20,
      vy: 0,
      radius: 4,
      damage: 30,
      pierce: 3,
      life: 1,
      color: '#fff',
      enemy: false,
    })
    for (let i = 0; i < 6; i++) run.armory.updateBullets(run)
    expect([970, 940]).toContain(e.hp)
    expect(run.bullets[0].pierce).toBe(2)
  })

  it('复活仅触发一次，死亡后冻结分数与时间', () => {
    const run = createRun()
    run.build.install('rebirth', 'boss')
    run.hurt(120)
    expect(run.revived).toBe(true)
    expect(run.player.hp).toBe(100)
    run.player.invulnerable = 0
    run.hurt(120)
    expect(run.phase).toBe('gameover')
    const hud = run.hud()
    run.step()
    expect(run.hud()).toEqual(hud)
  })

  it('首领依次入场，前两场结算遗物，击破终局首领直接胜利', () => {
    const run = createRun()
    for (const [index, time] of BOSS_TIMES.entries()) {
      run.elapsed = time
      run.step()
      const boss = run.boss!
      expect(boss.bossTier).toBe(index + 1)
      run.hit(boss, 100000, '#fff')
      if (index === 2) break
      run.step()
      expect(run.reward).toBe('boss')
      expect(run.choices.every((card) => card.category === '遗物')).toBe(true)
      run.choose(run.choices[0].id)
      while (run.phase === 'levelup') run.choose(run.choices[0].id)
    }
    expect(run.phase).toBe('victory')
    expect(run.hud().inventory.filter((card) => card.category === '遗物')).toHaveLength(2)
  })
})
