import {
  angleTo,
  BOSS_TIMES,
  clamp,
  compactInPlace,
  distanceSquared,
  ENEMY_CAP,
  enemyDamageCurve,
  enemyHealthCurve,
  enemySpeedCurve,
  GATE_COUNT,
  GATE_RADIUS,
  pointAt,
  STEP,
  TAU,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from './arena'
import type { SurvivorRun } from './run'
import type { Enemy, EnemyKind, Mission, Vector } from './types'

const stats = {
  drone: { radius: 15, hp: 36, speed: 125, damage: 10, color: '#ff537d' },
  brute: { radius: 24, hp: 125, speed: 78, damage: 18, color: '#ff9f43' },
  shooter: { radius: 17, hp: 58, speed: 105, damage: 10, color: '#bd6cff' },
  splitter: { radius: 19, hp: 84, speed: 108, damage: 13, color: '#48e5c2' },
  lancer: { radius: 16, hp: 64, speed: 138, damage: 16, color: '#ff6650' },
  courier: { radius: 23, hp: 265, speed: 164, damage: 10, color: '#ffdc69' },
  boss: { radius: 59, hp: 6400, speed: 95, damage: 24, color: '#ff4999' },
}

export const waves: { name: string; pack: EnemyKind[] }[] = [
  { name: '侦察蜂群', pack: ['drone', 'drone', 'lancer'] },
  { name: '封锁阵线', pack: ['shooter', 'drone', 'drone'] },
  { name: '重装围猎', pack: ['brute', 'drone', 'lancer'] },
  { name: '裂变前锋', pack: ['splitter', 'shooter', 'drone'] },
  { name: '穿梭风暴', pack: ['lancer', 'drone', 'lancer'] },
  { name: '星环守军', pack: ['brute', 'shooter', 'drone'] },
  { name: '裂变蜂群', pack: ['splitter', 'drone', 'splitter'] },
  { name: '交叉火力', pack: ['shooter', 'lancer', 'drone'] },
  { name: '突击编队', pack: ['lancer', 'brute', 'drone'] },
  { name: '碎星洪流', pack: ['splitter', 'shooter', 'lancer'] },
  { name: '钢铁壁垒', pack: ['brute', 'splitter', 'shooter'] },
  { name: '终焉狂潮', pack: ['lancer', 'splitter', 'brute'] },
]
const events = [
  [18, 'beacon'],
  [44, 'mission'],
  [76, 'beacon'],
  [100, 'mission'],
  [163, 'beacon'],
  [186, 'mission'],
  [207, 'beacon'],
  [260, 'mission'],
  [282, 'beacon'],
  [306, 'mission'],
  [327, 'beacon'],
] as const

type ActiveMission = Mission & ({ kind: 'hunt'; target: Enemy } | { kind: 'race'; target: Vector })

// 靠近世界边界时将出生点转回场内，避免敌人被钳制到玩家身上。
function around(origin: Vector, angle: number, radius: number) {
  const point = pointAt(origin, angle, radius)
  if (point.x < 45 || point.x > WORLD_WIDTH - 45) point.x = 2 * origin.x - point.x
  if (point.y < 45 || point.y > WORLD_HEIGHT - 45) point.y = 2 * origin.y - point.y
  return point
}

export class Encounters {
  stage = 0
  mission?: ActiveMission
  private nextHunt?: boolean
  private event = 0
  private nextSpawn = 0
  private nextPack = 0
  private reinforcements = 0
  private barrage = 43

  spawn(run: SurvivorRun) {
    const { player: p, elapsed, wave, random, enemies } = run
    const boss = run.boss
    if (boss) {
      this.reinforcements -= STEP
      if (this.reinforcements <= 0) {
        for (let i = 0; i <= this.stage && enemies.length < 28; i++) {
          this.add(run, i === 2 ? 'shooter' : 'drone', around(p, random() * TAU, 465))
        }
        this.reinforcements = 5.2 - this.stage * 0.45
      }
      return
    }
    if (elapsed >= BOSS_TIMES[this.stage]) {
      this.stage++
      this.reinforcements = 5
      enemies.sort((a, b) => distanceSquared(a, p) - distanceSquared(b, p))
      enemies.splice(9)
      compactInPlace(run.bullets, (b) => !b.enemy)
      run.beacons = []
      this.mission = undefined
      run.hazards.length = 0
      run.shockwaves.length = 0
      this.add(run, 'boss', around(p, random() * TAU, 392))
      run.sound('boss')
      run.screenShake = 9
      this.nextPack = elapsed + 18
      return
    }
    if (elapsed >= this.barrage) {
      this.barrage = elapsed + Math.max(5.5, 13 - wave * 0.65) - (run.difficulty === 'surge' ? 2 : 0)
      this.strike(run, wave >= 10 ? 6 : wave >= 8 ? 5 : 3)
    }
    while (this.event < events.length && elapsed >= events[this.event][0]) {
      const [start, event] = events[this.event++]
      if (elapsed - start > 1) continue
      if (event === 'mission') {
        const point = around(p, random() * TAU, 370)
        this.nextHunt ??= random() < 0.5
        if (this.nextHunt) {
          const target = this.add(run, 'courier', point, true)
          if (target) this.mission = { kind: 'hunt', time: 16, progress: 0, target }
        } else this.mission = { kind: 'race', time: 16, progress: 0, target: point }
        this.nextHunt = !this.nextHunt
      } else {
        const a = random() * TAU
        const first = around(p, a, 335)
        let second = around(p, a + Math.PI, 380)
        if (distanceSquared(first, second) < 260 ** 2) second = around(p, a + Math.PI / 2, 480)
        if (distanceSquared(first, second) < 260 ** 2) second = around(p, a, 650)
        run.beacons = [
          { ...first, kind: 'beacon', time: 22, progress: 0 },
          { ...second, kind: 'rift', time: 22, progress: 0 },
        ]
        this.add(run, 'brute', second, true)
      }
    }

    // 落在视野外太远的追兵从前方重新切入，持续移动也会遇到敌群。
    for (const e of enemies) {
      if (e.kind !== 'courier' && distanceSquared(p, e) > 980 ** 2) {
        Object.assign(e, around(p, random() * TAU, 605))
        e.charge = 0
      }
    }
    const surge = run.difficulty === 'surge'
    const cap = Math.min(
      90,
      28 + Math.floor(wave * 4.5) + Math.floor(elapsed / 60) * 3 + (surge ? 12 : 0),
    )
    if (enemies.length >= cap) return
    const pack = waves[wave - 1].pack
    if (elapsed >= this.nextPack) {
      this.spawnPack(run, pack)
      this.nextPack = elapsed + 12.5 + random() * 4.5 - this.stage * (surge ? 2 : 1.5)
    }
    if (elapsed < this.nextSpawn) return
    const scale = surge ? 1.25 : 1
    this.nextSpawn =
      elapsed + (Math.max(0.18, 0.56 - elapsed * 0.0012) * (0.8 + random() * 0.4)) / scale
    const kind = elapsed < 7 || random() < 0.44 ? 'drone' : pack[Math.floor(random() * pack.length)]
    this.add(
      run,
      kind,
      around(p, random() * TAU, 475 + random() * 100),
      wave > 2 && random() < 0.01 + wave * 0.01,
    )
  }

  private spawnPack(run: SurvivorRun, pack: EnemyKind[]) {
    const { player: p, velocity: v, elapsed, wave, random } = run
    // 首领战后，编队从航线前方发出震波。可以转向脱离，也可以迎面冲刺反击。
    const angle =
      this.stage && (v.x || v.y)
        ? Math.atan2(v.y, v.x) + (random() - 0.5) * 1.2
        : random() * TAU
    const count = wave === 1 ? 7 : 8 + Math.floor(wave * 0.6) + this.stage * 3
    const flank = Math.floor(count / 4)
    for (let i = 0; i < count; i++) {
      const kind = elapsed < 1 ? 'drone' : pack[i % pack.length]
      const radius = elapsed < 1 ? 240 + random() * 128 : 410 + random() * 90
      const point = around(p, angle + (i * TAU) / count, radius)
      const enemy = this.add(run, kind, point, wave > 1 && i === 0)
      if (!enemy) break
      if (!this.stage) continue
      if (i === 0) {
        run.shockwaves.push({ ...point, radius: 32, delay: 0.85, spent: false })
      } else if (run.difficulty === 'surge' && (i === flank || i === count - flank)) {
        const aim = angleTo(enemy, { x: p.x + v.x * 0.6, y: p.y + v.y * 0.6 })
        for (let shot = -this.stage; shot <= this.stage; shot++) {
          this.shoot(run, enemy, aim + shot * 0.28, 245, 10)
        }
      }
    }
  }

  updateMission(run: SurvivorRun) {
    const mission = this.mission
    if (!mission) return
    mission.time -= STEP
    if (mission.kind === 'race' && distanceSquared(run.player, mission.target) < GATE_RADIUS ** 2) {
      run.player.dashTimer = 0
      run.burst(mission.target, '#ffdc69', 18, 180)
      run.sound('pickup')
      if (++mission.progress < GATE_COUNT) {
        mission.target = around(run.player, run.random() * TAU, 480)
      }
    }
    if (mission.kind === 'hunt' ? mission.target.hp <= 0 : mission.progress === GATE_COUNT) {
      run.completeMission()
      this.mission = undefined
    } else if (mission.time <= 0) {
      if (mission.kind === 'hunt') mission.target.hp = 0
      this.mission = undefined
    }
  }

  private add(run: SurvivorRun, kind: EnemyKind, point: Vector, elite = false, small = false) {
    if (run.enemies.length >= ENEMY_CAP) return
    const base = stats[kind]
    const tier = kind === 'boss' ? this.stage : 0
    const hp =
      base.hp *
      run.difficultyScale *
      (tier
        ? [1, 1, 3.4, 8.5][tier]
        : enemyHealthCurve(run.elapsed) * (elite ? 2.45 : small ? 0.48 : 1))
    const enemy: Enemy = {
      x: point.x,
      y: point.y,
      kind,
      hp,
      maxHp: hp,
      elite,
      bossTier: tier,
      radius: base.radius * (elite ? 1.22 : small ? 0.68 : 1),
      speed: base.speed * (small ? 1.4 : 1) * enemySpeedCurve(run.wave),
      damage:
        base.damage * run.difficultyScale * enemyDamageCurve(run.elapsed) * (elite ? 1.45 : 1),
      color: base.color,
      angle: 0,
      hitFlash: 0,
      contactTimer: 0,
      shootTimer: tier ? 0.25 : 0.6 + run.random(),
      orbit: run.random() * TAU,
      charge: 0,
      volley: 0,
      frozen: 0,
      bladeTimer: 0,
    }
    run.enemies.push(enemy)
    return enemy
  }

  split(run: SurvivorRun, enemy: Enemy) {
    for (const dx of [-14, 14]) this.add(run, 'drone', { x: enemy.x + dx, y: enemy.y }, false, true)
  }

  attack(run: SurvivorRun) {
    const { player: p, enemies } = run
    for (const wave of run.shockwaves) {
      wave.delay -= STEP
      if (wave.delay > 0) continue
      wave.radius += STEP * 325
      if (wave.spent || Math.abs(Math.sqrt(distanceSquared(wave, p)) - wave.radius) > p.radius + 9)
        continue
      wave.spent = true
      if (p.dashTime > 0) {
        run.parry()
        const boss = run.boss
        if (boss) {
          run.pulses.push({
            x: p.x,
            y: p.y,
            end: { x: boss.x, y: boss.y },
            radius: 0,
            color: '#75ffdc',
            life: 0.28,
            beam: true,
          })
          run.hit(boss, Math.min(1000, boss.maxHp * 0.04), '#75ffdc')
        } else run.explode(p, 225, 160, '#75ffdc')
      } else {
        const tier = run.boss?.bossTier ?? 0
        run.hurt([12, 16, 20, 28][tier] * run.difficultyScale)
      }
      if (run.phase !== 'playing') return
    }
    if (run.shockwaves.length) {
      const range = run.boss ? 960 : 680
      compactInPlace(run.shockwaves, (wave) => wave.radius < range)
    }
    for (const zone of run.hazards) {
      zone.delay -= STEP
      if (zone.delay > 0) continue
      run.pulses.push({ x: zone.x, y: zone.y, radius: zone.radius, color: '#ff4570', life: 0.32 })
      if (distanceSquared(zone, p) < (zone.radius + p.radius) ** 2)
        run.hurt(17 * run.difficultyScale)
    }
    compactInPlace(run.hazards, (h) => h.delay > 0)
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i]
      if (e.hp <= 0) continue
      e.hitFlash = Math.max(0, e.hitFlash - STEP)
      e.bladeTimer -= STEP
      e.contactTimer -= STEP
      e.frozen = Math.max(0, e.frozen - STEP)
      if (e.frozen) continue
      const d = Math.sqrt(distanceSquared(p, e)) || 1
      e.shootTimer -= STEP
      if (!e.charge) e.angle = angleTo(e, p)
      let forward = 1
      let strafe = 0
      switch (e.kind) {
        case 'courier':
          forward = d < 360 ? -0.77 : 0
          strafe = Math.sin(run.elapsed * 1.6 + e.orbit) * 0.72
          if (e.shootTimer <= 0) {
            run.hazards.push({ x: e.x, y: e.y, delay: 0.95, radius: 86 })
            this.shoot(run, e, e.angle, 265, 10)
            e.shootTimer = 1.35
          }
          break
        case 'shooter':
          forward = d > 305 ? 1 : d < 212 ? -0.72 : 0
          strafe = Math.sin(run.elapsed * 1.8 + e.orbit) * 0.5
          if (e.shootTimer <= 0 && d < 480) {
            const lead = run.random() * 0.65
            this.shoot(
              run,
              e,
              angleTo(e, { x: p.x + run.velocity.x * lead, y: p.y + run.velocity.y * lead }),
              295,
              10,
            )
            if (e.elite)
              for (const side of [-1, 1]) this.shoot(run, e, e.angle + side * 0.32, 272, 9)
            e.shootTimer = 1.6 + run.random() * 0.45
          }
          break
        case 'boss':
          forward = d > 315 ? Math.min(3, d / 305) : d < 205 ? -0.35 : 0
          strafe = Math.sin(run.elapsed * 0.9) * 0.4
          if (e.shootTimer <= 0 && d < 605) this.pattern(run, e)
          break
        case 'splitter':
          strafe = Math.sin(run.elapsed * 4 + e.orbit) * 0.57
          break
        case 'lancer':
          if (e.shootTimer <= 0 && !e.charge && d < 362) e.charge = 1.05
          if (e.charge) {
            e.charge = Math.max(0, e.charge - STEP)
            forward = e.charge > 0.42 ? 0 : 850 / e.speed
            if (!e.charge) e.shootTimer = 2.25
          }
          break
      }
      const vx = Math.cos(e.angle),
        vy = Math.sin(e.angle)
      e.x += (vx * forward - vy * strafe) * e.speed * STEP
      e.y += (vy * forward + vx * strafe) * e.speed * STEP
      // 分开拥挤的敌人，保留飞行轨迹和预警方向。
      if (!e.charge && !e.bossTier) {
        for (let j = 0; j < i; j++) {
          const other = enemies[j]
          const gap = (e.radius + other.radius) * 0.88
          const dx = e.x - other.x,
            dy = e.y - other.y
          if (Math.abs(dx) >= gap || Math.abs(dy) >= gap) continue
          const distance = Math.sqrt(dx * dx + dy * dy) || 1
          if (distance >= gap) continue
          const push = ((gap - distance) * 0.36) / distance
          e.x += dx * push
          e.y += dy * push
        }
      }
      e.x = clamp(e.x, e.radius, WORLD_WIDTH - e.radius)
      e.y = clamp(e.y, e.radius, WORLD_HEIGHT - e.radius)
      if (e.contactTimer <= 0 && distanceSquared(p, e) < (p.radius + e.radius) ** 2) {
        e.contactTimer = 0.65
        run.hurt(e.damage)
      }
    }
  }

  private shoot(run: SurvivorRun, e: Enemy, angle: number, speed: number, damage: number) {
    if (run.bullets.length >= 240) return
    run.bullets.push({
      ...pointAt(e, angle, e.radius),
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      radius: e.bossTier ? 7 : 6,
      damage: damage * run.difficultyScale,
      life: 3.6,
      pierce: 0,
      color: '#ff547b',
      enemy: true,
    })
  }

  private strike(run: SurvivorRun, count: number) {
    const angle = run.random() * TAU
    const { player: p, velocity: v } = run
    const target = { x: p.x + v.x * 0.72, y: p.y + v.y * 0.72 }
    for (let i = 0; i < count; i++) {
      run.hazards.push({
        ...pointAt(target, angle + (i * TAU) / (count - 1), i === 0 ? 0 : 162),
        radius: 86,
        delay: 0.96,
      })
    }
  }

  private pattern(run: SurvivorRun, e: Enemy) {
    const tier = e.bossTier
    const enraged = e.hp < e.maxHp * 0.55
    const surge = run.difficulty === 'surge' && tier > 1
    const n = 8 + tier * 2 + (enraged ? 2 : 0) + (surge ? 2 : 0)
    const volley = e.volley++
    // 每五轮一次震波，最快的终局狂暴也为基础冲刺留足 2.8 秒冷却。
    e.shootTimer = ((enraged ? 0.92 : 1.22) - tier * 0.1) * (surge ? 0.91 : 1)
    if (volley % 5 === 0) {
      run.shockwaves.push({ x: e.x, y: e.y, radius: e.radius, delay: 0.85, spent: false })
      if (tier === 1) return
    }
    if (tier >= 2 && volley % 3 === 1) {
      this.strike(run, tier === 2 ? 3 : 5)
    }
    if (tier === 3 && volley % 3 === 2) {
      for (let i = 0; i < n; i++) this.shoot(run, e, (TAU * i) / n + run.elapsed, 165, 12)
    }
    const fan = tier !== 2 && volley % 2 === 0
    const count = fan ? 5 + tier : n
    for (let i = 0; i < count; i++) {
      const a = fan ? e.angle + (i - (count - 1) / 2) * 0.21 : (i * TAU) / n + volley * 0.35
      this.shoot(run, e, a, 215 + tier * 20 + (surge ? 25 : 0), 8 + tier * 2)
    }
    if (tier === 2) this.shoot(run, e, e.angle, 315, 12)
  }
}
