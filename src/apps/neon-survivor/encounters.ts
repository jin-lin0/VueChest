import {
  angleTo,
  BOSS_TIMES,
  clamp,
  compactInPlace,
  distanceSquared,
  pointAt,
  STEP,
  TAU,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from './arena'
import type { SurvivorRun } from './run'
import type { Enemy, EnemyKind, Vector } from './types'

const stats = {
  drone: { radius: 15, hp: 36, speed: 125, damage: 10, color: '#ff537d' },
  brute: { radius: 24, hp: 125, speed: 78, damage: 18, color: '#ff9f43' },
  shooter: { radius: 17, hp: 58, speed: 105, damage: 10, color: '#bd6cff' },
  splitter: { radius: 19, hp: 84, speed: 108, damage: 13, color: '#48e5c2' },
  lancer: { radius: 16, hp: 64, speed: 138, damage: 16, color: '#ff6650' },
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
const events = [18, 76, 163, 207, 282, 327]

// 靠近世界边界时将出生点转回场内，避免敌人被钳制到玩家身上。
function around(origin: Vector, angle: number, radius: number) {
  const point = pointAt(origin, angle, radius)
  if (point.x < 45 || point.x > WORLD_WIDTH - 45) point.x = 2 * origin.x - point.x
  if (point.y < 45 || point.y > WORLD_HEIGHT - 45) point.y = 2 * origin.y - point.y
  return point
}

export class Encounters {
  stage = 0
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
        for (let i = 0; i <= this.stage && enemies.length < 23; i++) {
          this.add(run, i === 2 ? 'shooter' : 'drone', around(p, random() * TAU, 465))
        }
        this.reinforcements = 6 - this.stage * 0.6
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
      run.hazards.length = 0
      this.add(run, 'boss', around(p, random() * TAU, 392))
      run.sound('boss')
      run.screenShake = 9
      this.nextPack = elapsed + 18
      return
    }
    if (elapsed >= this.barrage) {
      this.barrage = elapsed + Math.max(6, 14 - wave * 0.6) - (run.difficulty === 'surge' ? 2 : 0)
      this.strike(run, wave >= 8 ? 5 : 3)
    }
    if (elapsed >= events[this.event]) {
      this.event++
      if (BOSS_TIMES[this.stage] - elapsed > 23) {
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
      if (distanceSquared(p, e) > 980 ** 2) {
        Object.assign(e, around(p, random() * TAU, 605))
        e.charge = 0
      }
    }
    const cap = Math.min(84, 28 + wave * 4 + (run.difficulty === 'surge' ? 12 : 0))
    if (enemies.length >= cap) return
    const pack = waves[wave - 1].pack
    if (elapsed >= this.nextPack) {
      const angle = random() * TAU
      const count = wave === 1 ? 7 : 7 + Math.floor(wave / 2)
      for (let i = 0; i < count; i++) {
        const kind = elapsed < 1 ? 'drone' : pack[i % pack.length]
        const radius = elapsed < 1 ? 240 + random() * 128 : 410 + random() * 90
        this.add(run, kind, around(p, angle + (i * TAU) / count, radius), wave > 1 && i === 0)
      }
      this.nextPack = elapsed + 13 + random() * 5
    }
    if (elapsed < this.nextSpawn) return
    const scale = run.difficulty === 'surge' ? 1.25 : 1
    this.nextSpawn =
      elapsed + (Math.max(0.19, 0.58 - elapsed * 0.0013) * (0.8 + random() * 0.4)) / scale
    const kind = elapsed < 7 || random() < 0.52 ? 'drone' : pack[Math.floor(random() * pack.length)]
    this.add(
      run,
      kind,
      around(p, random() * TAU, 475 + random() * 100),
      wave > 2 && random() < wave * 0.009,
    )
  }

  private add(run: SurvivorRun, kind: EnemyKind, point: Vector, elite = false, small = false) {
    if (run.enemies.length >= 96) return
    const base = stats[kind]
    const tier = kind === 'boss' ? this.stage : 0
    const hp =
      base.hp *
      run.difficultyScale *
      (tier ? [1, 1, 2.5, 5.1][tier] : (1 + run.elapsed * 0.009) * (elite ? 2.3 : small ? 0.48 : 1))
    run.enemies.push({
      x: point.x,
      y: point.y,
      kind,
      hp,
      maxHp: hp,
      elite,
      bossTier: tier,
      radius: base.radius * (elite ? 1.2 : small ? 0.68 : 1),
      speed: base.speed * (small ? 1.4 : 1) * (1 + 0.032 * run.wave),
      damage: base.damage * run.difficultyScale * (elite ? 1.35 : 1),
      color: base.color,
      angle: 0,
      hitFlash: 0,
      contactTimer: 0,
      shootTimer: 0.6 + run.random(),
      orbit: run.random() * TAU,
      charge: 0,
      volley: 0,
      frozen: 0,
      bladeTimer: 0,
    })
  }

  split(run: SurvivorRun, enemy: Enemy) {
    for (const dx of [-14, 14]) this.add(run, 'drone', { x: enemy.x + dx, y: enemy.y }, false, true)
  }

  attack(run: SurvivorRun) {
    const { player: p, enemies } = run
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
    const enraged = e.hp < e.maxHp * 0.45
    const n = 8 + tier * 2 + (enraged ? 2 : 0)
    const volley = e.volley++
    e.shootTimer = (enraged ? 1.03 : 1.32) - tier * 0.1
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
      this.shoot(run, e, a, 215 + tier * 20, 8 + tier * 2)
    }
    if (tier === 2) this.shoot(run, e, e.angle, 315, 12)
  }
}
