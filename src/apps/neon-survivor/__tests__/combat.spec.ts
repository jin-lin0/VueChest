import { describe, expect, it } from 'vitest'
import { BOUNTY, COMBO_WINDOW, GATE_COUNT, SHIELD, STEP } from '../arena'
import { SurvivorRun } from '../run'
import { forge, prices, type Blueprint, type Starter } from '../upgrades'
import type { Core } from '../types'

function practice(starter: Starter, core: Core = 'wind') {
  const run = new SurvivorRun('normal', starter, undefined, () => 0.72, core)
  run.encounters.spawn(run)
  run.enemies.splice(1)
  const enemy = run.enemies[0]
  Object.assign(enemy, { x: run.player.x + 115, y: run.player.y, hp: 10000, maxHp: 10000 })
  return { run, enemy }
}

describe('双星共鸣与进化', () => {
  it('电弧冻结目标，冰爆从飞刃扩散，长冻结不被覆盖', () => {
    const { run, enemy } = practice('arc')
    run.build.install('frost', 'level')
    run.build.install('blade', 'level')
    run.armory.fire(run)
    expect(enemy.frozen).toBeCloseTo(0.8)
    expect(run.pulses.filter((pulse) => pulse.radius === 83)).toHaveLength(2)
    for (let frame = 0; frame < 80; frame++) run.armory.fire(run)
    expect(enemy.frozen).toBeCloseTo(0.8)
    enemy.frozen = 0
    for (let frame = 0; frame < 80; frame++) run.armory.fire(run)
    expect(enemy.frozen).toBeCloseTo(0.45)
  })

  it('飞刃齐射两枚额外导弹，引力井扩大爆炸半径', () => {
    const { run, enemy } = practice('missile')
    run.build.install('blade', 'level')
    run.build.install('vortex', 'beacon')
    run.armory.fire(run)
    expect(run.bullets.filter((bullet) => bullet.missile)).toHaveLength(4)
    const missile = run.bullets.find((bullet) => bullet.missile)!
    Object.assign(missile, { x: enemy.x, y: enemy.y })
    run.armory.updateBullets(run)
    expect(run.pulses.some((pulse) => pulse.radius === 93 * 1.5)).toBe(true)
  })

  it('引力井牵引普通敌人，不挪动首领，消失时坍缩并触发光束', () => {
    const { run, enemy } = practice('vortex')
    for (const id of ['laser', 'pierce', 'vortex', 'vortex'] as const)
      run.build.install(id, 'level')
    run.armory.fire(run)
    const well = run.armory.wells[0]
    enemy.x += 70
    const boss = { ...enemy, bossTier: 1, kind: 'boss' as const }
    run.enemies.push(boss)
    run.armory.fire(run)
    expect(enemy.x).toBeLessThan(well.x + 70)
    expect(boss.x).toBe(well.x + 70)
    well.time = STEP
    run.pulses.length = 0
    run.armory.fire(run)
    expect(run.armory.wells).toHaveLength(0)
    expect(run.pulses.some((pulse) => pulse.beam)).toBe(true)
    expect(run.pulses.some((pulse) => pulse.radius === well.radius + 40)).toBe(true)
  })

  it('进化僚机优先瞄准精英，跟随光束与闪电攻击', () => {
    const { run, enemy } = practice('wing')
    for (const id of ['arc', 'laser', 'wing', 'wing', 'burst'] as const)
      run.build.install(id, 'level')
    run.enemies.push({ ...enemy, elite: true, y: enemy.y - 340 })
    run.armory.fire(run)
    expect(run.armory.wings).toHaveLength(2)
    expect(run.bullets.filter((bullet) => bullet.vy < -300 && bullet.pierce === 2)).toHaveLength(2)
    expect(run.pulses.filter((pulse) => pulse.beam)).toHaveLength(3)
    expect(run.pulses.filter((pulse) => pulse.end && !pulse.beam)).toHaveLength(3)
  })
})

describe('火力与连击', () => {
  it('主炮基础伤害为 24，高能弹芯每级按基础值叠加 22%', () => {
    const { run, enemy } = practice('blade')
    run.armory.fire(run)
    expect(run.bullets[0].damage).toBe(24)
    for (let level = 1; level <= 4; level++) {
      run.build.install('power', 'level')
      const hp = enemy.hp
      run.hit(enemy, run.bullets[0].damage, '#fff')
      expect(hp - enemy.hp).toBeCloseTo(24 * (1 + 0.22 * level))
    }
  })

  it('仅在 10、20、30 连击额外回能，断连后重新计数', () => {
    const { run, enemy } = practice('blade')
    run.player.nextXp = 10000
    for (let count = 1; count <= 40; count++) {
      run.player.energy = 0
      run.hit({ ...enemy, hp: 1 }, 1, '#fff')
      expect(run.player.energy).toBeCloseTo([10, 20, 30].includes(count) ? 13.6 : 1.6)
    }
    expect(run.comboTimer).toBe(COMBO_WINDOW)
    run.comboTimer = STEP
    run.step()
    expect(run.combo).toBe(0)
    run.hit({ ...enemy, hp: 1 }, 1, '#fff')
    expect(run.combo).toBe(1)
  })

  it('回能反馈遵守永动核心、能量上限和过载状态，赤焰加速不重复飘字', () => {
    const { run, enemy } = practice('blade', 'blaze')
    run.build.install('engine', 'boss')
    run.combo = 9
    run.hit({ ...enemy, hp: 1 }, 1, '#fff')
    expect(run.player.energy).toBeCloseTo(27.2)
    expect(run.texts.map((label) => label.text)).toEqual(['赤焰加速 · 能量 +24'])
    run.combo = 19
    run.player.energy = 99
    run.hit({ ...enemy, hp: 1 }, 1, '#fff')
    expect(run.player.energy).toBe(100)
    expect(run.texts.at(-1)?.text).toContain('能量已满')
    run.combo = 29
    run.player.energy = 0
    run.player.overdrive = 1
    run.texts.length = 0
    run.hit({ ...enemy, hp: 1 }, 1, '#fff')
    expect(run.player.energy).toBe(0)
    expect(run.texts).toHaveLength(0)
  })

  it.each([
    [0, 85],
    [20, 125],
    [60, 160],
  ])('过载引爆按 %i 连击增伤，最高 160', (combo, damage) => {
    const { run, enemy } = practice('blade')
    enemy.x = run.player.x + 250
    run.combo = combo
    run.comboTimer = COMBO_WINDOW
    run.player.energy = 100
    run.input.overdriveQueued = true
    run.step()
    expect(enemy.hp).toBe(enemy.maxHp - damage)
  })
})

describe('战机核心与反击', () => {
  it('逐风加快移动并缩短冲刺冷却，赤焰仅在高连击时加速开火', () => {
    const { run: wind } = practice('blade')
    const { run: blaze } = practice('blade', 'blaze')
    for (const run of [wind, blaze]) {
      run.input.keys.add('d')
      run.step()
      run.combo = 10
      for (let frame = 0; frame < 60; frame++) run.armory.fire(run)
    }
    expect(wind.velocity.x).toBeCloseTo(blaze.velocity.x * 1.12)
    expect(wind.dashCooldown).toBeCloseTo(blaze.dashCooldown * 0.75)
    expect(blaze.bullets.length).toBeGreaterThan(wind.bullets.length)
  })

  it('铁壁先扣盾再扣血，受击后重新计算八秒充能', () => {
    const { run } = practice('blade', 'aegis')
    run.hurt(15)
    expect(run.player.shield).toBe(SHIELD - 15)
    run.player.invulnerable = 0
    run.hurt(13)
    expect(run.player.hp).toBe(92)
    run.player.invulnerable = 10
    run.player.nextXp = 10000
    for (let frame = 0; frame < 479; frame++) run.step()
    expect(run.player.shield).toBe(0)
    run.step()
    run.step()
    expect(run.player.shield).toBe(SHIELD)
  })

  it('一次冲刺反弹多发敌弹，只奖励一次，并能回击敌人', () => {
    const { run, enemy } = practice('blade')
    run.combo = 7
    run.comboTimer = STEP
    run.player.dashTime = 0.15
    for (const offset of [-5, 5]) {
      run.bullets.push({
        x: run.player.x,
        y: run.player.y + offset,
        vx: -240,
        vy: 0,
        radius: 5,
        life: 0.04,
        damage: 15,
        enemy: true,
        color: '#fff',
        pierce: 0,
      })
    }
    run.armory.updateBullets(run)
    expect(run.bullets.every((bullet) => !bullet.enemy && bullet.vx > 0)).toBe(true)
    expect(run.hud()).toMatchObject({ hp: 100, energy: 12, sand: 1, parries: 1 })
    expect(run.combo).toBe(7)
    expect(run.comboTimer).toBe(COMBO_WINDOW)
    for (let frame = 0; frame < 12; frame++) run.armory.updateBullets(run)
    expect(enemy.hp).toBe(enemy.maxHp - 180)
  })

  it.each([false, true])('编队震波预警后仅结算一次，冲刺反击清扫近身敌人：%s', (dash) => {
    const run = new SurvivorRun('normal', 'blade', undefined, () => 0.5)
    run.encounters.stage = 1
    run.elapsed = 140
    run.velocity.x = 255
    run.encounters.spawn(run)
    const wave = run.shockwaves[0]
    expect(wave.delay).toBeGreaterThan(0)
    expect(wave.x).toBeGreaterThan(run.player.x)
    expect(run.bullets).toHaveLength(0)
    const enemy = run.enemies[0]
    Object.assign(enemy, { x: run.player.x + 100, hp: 1000, frozen: 1 })
    wave.radius = wave.x - run.player.x
    wave.delay = 2 * STEP
    if (dash) run.player.dashTime = 0.1
    run.encounters.attack(run)
    expect(run.player.hp).toBe(100)
    expect(run.parries).toBe(0)
    run.encounters.attack(run)
    run.player.invulnerable = 0
    run.encounters.attack(run)
    expect(run.player.hp).toBe(dash ? 100 : 88)
    expect(enemy.hp).toBe(dash ? 840 : 1000)
    expect(run.parries).toBe(Number(dash))
  })

  it.each([0, 1, 2])('狂潮第 %i 场首领战后两翼齐射，下一场入场清除旧弹幕', (stage) => {
    const run = new SurvivorRun('surge', 'blade', undefined, () => 0.5)
    run.encounters.stage = stage
    run.elapsed = stage * 120 + 20
    run.encounters.spawn(run)
    expect(run.shockwaves).toHaveLength(stage ? 1 : 0)
    expect(run.bullets.filter((bullet) => bullet.enemy)).toHaveLength([0, 6, 10][stage])
    run.elapsed = (stage + 1) * 120
    run.encounters.spawn(run)
    expect(run.boss?.bossTier).toBe(stage + 1)
    expect(run.bullets).toHaveLength(0)
    expect(run.shockwaves).toHaveLength(0)
  })

  it('狂潮终局狂暴时，连续震波之间仍能恢复基础冲刺', () => {
    const run = new SurvivorRun('surge', 'blade', undefined, () => 0.5, 'aegis')
    run.encounters.stage = 2
    run.elapsed = 360
    run.encounters.spawn(run)
    const boss = run.boss!
    boss.hp = boss.maxHp * 0.5
    boss.shootTimer = 0
    run.encounters.attack(run)
    expect(run.shockwaves).toHaveLength(1)
    expect(boss.shootTimer).toBeLessThan(0.62)
    expect(boss.shootTimer * 5).toBeGreaterThanOrEqual(run.dashCooldown)
  })

  it.each([false, true])('首领震波仅命中一次，冲刺反击：%s', (dash) => {
    const run = new SurvivorRun('normal', 'blade', undefined, () => 0.72)
    run.elapsed = 120
    run.encounters.spawn(run)
    const boss = run.boss!
    boss.shootTimer = 0
    run.encounters.attack(run)
    const wave = run.shockwaves[0]
    expect(wave.delay).toBeGreaterThan(0)
    wave.radius = 386
    wave.delay = STEP
    if (dash) run.player.dashTime = 0.1
    run.encounters.attack(run)
    run.player.invulnerable = 0
    run.encounters.attack(run)
    expect(run.player.hp).toBe(dash ? 100 : 84)
    expect(boss.hp < boss.maxHp).toBe(dash)
    expect(run.parries).toBe(Number(dash))
  })
})

describe('悬赏与星砂', () => {
  it('虹吸反应堆每 30 次击杀回收掉落并治疗一次', () => {
    const { run, enemy } = practice('blade')
    run.build.install('harvest', 'boss')
    run.player.hp = 60
    for (let i = 0; i < 29; i++) run.hit({ ...enemy, hp: 1 }, 1, '#fff')
    expect(run.player.hp).toBe(60)
    expect(run.pickups.every((item) => !item.attracted)).toBe(true)
    run.hit({ ...enemy, hp: 1 }, 1, '#fff')
    expect(run.player.hp).toBe(65)
    expect(run.pickups.every((item) => item.attracted)).toBe(true)
  })

  it('连续穿越三座星门重置冲刺，暂停冻结倒计时，奖励只结算一次', () => {
    const run = new SurvivorRun('normal', 'blade', undefined, () => 0.8)
    run.elapsed = 44
    run.step()
    expect(run.hud().mission?.kind).toBe('race')
    const mission = run.encounters.mission!
    const time = mission.time
    run.pause()
    run.step()
    expect(mission.time).toBe(time)
    run.resume()
    for (let gate = 0; gate < GATE_COUNT; gate++) {
      Object.assign(run.player, mission.target, { dashTimer: 2 })
      run.step()
      expect(run.player.dashTimer).toBe(0)
    }
    run.step()
    expect(run.hud()).toMatchObject({ mission: undefined, sand: BOUNTY, completed: 1 })
  })

  it.each([false, true])('运金舰限时追猎，超时撤离不计击杀，成功：%s', (success) => {
    const run = new SurvivorRun('normal', 'blade', undefined, () => 0.25)
    run.elapsed = 44
    run.step()
    const target = run.enemies.find((enemy) => enemy.kind === 'courier')!
    if (success) run.hit(target, 10000, '#fff')
    else run.encounters.mission!.time = STEP
    run.step()
    expect(run.enemies.includes(target)).toBe(false)
    expect(run.hud()).toMatchObject({
      mission: undefined,
      completed: Number(success),
      kills: Number(success),
    })
    expect(run.sand).toBe(success ? BOUNTY + 1 : 0)
    run.elapsed = 100
    run.step()
    expect(run.hud().mission?.kind).toBe('race')
  })

  it('星铸限展示商品且不可重复，价格递增，不消耗本次升级', () => {
    const { run } = practice('arc')
    run.player.xp = run.player.nextXp
    run.step()
    const { stock, choices, forgePrice } = run.hud()
    const wrong = (Object.keys(forge) as Blueprint[]).find((id) => id !== stock)!
    run.buy(stock!)
    expect(run.stock).toBe(stock)
    run.sand = 80
    run.buy(wrong)
    expect(run.sand).toBe(80)
    run.buy(stock!)
    run.buy(stock!)
    expect(run.sand).toBe(80 - forgePrice)
    expect(run.hud().inventory.at(-1)?.category).toBe('星铸')
    expect(run.choices).toBe(choices)
    expect(run.hud().forgePrice).toBe(2 * forgePrice)
    run.choose(choices[0].id)
    expect(run.phase).toBe('playing')
    run.player.hp = 50
    run.buy('repair')
    expect(run.player.hp).toBe(50)
  })

  it('修复不过量扣款，重抽先用免费次数，余额不足拒绝交易', () => {
    const { run } = practice('arc')
    run.player.xp = run.player.nextXp
    run.step()
    run.sand = prices.repair + prices.reroll
    run.buy('repair')
    run.player.hp = 90
    run.buy('repair')
    expect(run.player.hp).toBe(100)
    for (let index = 0; index < 3; index++) run.reroll()
    expect(run.sand).toBe(prices.reroll)
    run.reroll()
    expect(run.sand).toBe(0)
    expect(run.hud().canReroll).toBe(false)
  })

  it('星铸效果参与开火、斩杀、受击和过载，不斩杀或冻结首领', () => {
    const { run, enemy } = practice('blade')
    for (const id of Object.keys(forge) as Blueprint[]) run.build.install(id, 'forge')
    expect(run.build.offer(run.random)).toBeUndefined()
    for (let frame = 0; frame < 25; frame++) run.armory.fire(run)
    expect(run.bullets.filter((bullet) => bullet.pierce === 3)).toHaveLength(2)
    run.kills = 11
    const boss = { ...enemy, hp: 1700, kind: 'boss' as const, bossTier: 1 }
    const other = { ...enemy }
    run.enemies.push(boss, other)
    run.hit(enemy, 8100, '#fff')
    expect(enemy.hp).toBe(0)
    expect(run.bullets.filter((bullet) => bullet.pierce === 2)).toHaveLength(12)
    run.player.dashTimer = 1
    run.player.energy = 0
    run.hurt(1)
    expect(run.player).toMatchObject({ dashTimer: 0, energy: 26 })
    run.player.energy = 100
    run.input.overdriveQueued = true
    run.step()
    expect(boss.hp).toBeGreaterThan(0)
    expect(boss.frozen).toBe(0)
    expect(other.frozen).toBeGreaterThan(2.9)
  })
})
