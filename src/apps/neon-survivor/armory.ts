import { angleTo, compactInPlace, distanceSquared, pointAt, STEP, TAU } from './arena'
import type { SurvivorRun } from './run'
import type { Bullet, Enemy, Vector } from './types'
import { weapons } from './upgrades'

function nearest(
  run: SurvivorRun,
  from: Vector,
  range: number,
  exclude?: Enemy[],
  priority = false,
) {
  let closest: Enemy | undefined
  let min = Infinity
  for (const e of run.enemies) {
    if (e.hp <= 0 || exclude?.includes(e)) continue
    const distance = distanceSquared(e, from)
    if (distance >= range * range) continue
    const rank = distance - (priority && (e.elite || e.bossTier) ? range * range : 0)
    if (rank < min) {
      min = rank
      closest = e
    }
  }
  return closest
}

export class Armory {
  readonly blades: Vector[] = []
  readonly wings: (Vector & { angle: number })[] = []
  readonly wells: (Vector & { radius: number; time: number; tick: number })[] = []
  private rotation = 0
  private rounds = 0
  private timers = { main: 0, arc: 0, frost: 0, missile: 0, laser: 0, vortex: 0, wing: 0 }

  fire(run: SurvivorRun) {
    const { player: p, input, build } = run
    const target = nearest(run, p, 520)
    const manual = input.firing || input.keys.has('j')
    const stick = Math.hypot(input.aimStick.x, input.aimStick.y) > 0.22
    if (stick) p.angle = Math.atan2(input.aimStick.y, input.aimStick.x)
    else if (manual) p.angle = angleTo(p, input.pointer)
    else if (target) p.angle = angleTo(p, target)
    const frenzy = run.core === 'blaze' && run.combo >= 10 ? 0.35 : 0
    const tick =
      STEP *
      (1 + 0.15 * build.level('haste') + 0.45 * build.level('drain') + frenzy) *
      (p.overdrive ? 2 : 1)
    const ready = (key: keyof typeof this.timers, interval: number, trigger: boolean) => {
      this.timers[key] -= tick
      if (this.timers[key] > 0) return false
      if (trigger) this.timers[key] += interval
      else this.timers[key] = 0
      return trigger
    }
    if (ready('main', 1 / 5.4, !!target || manual || stick)) {
      if (build.level('echo') && ++this.rounds % 3 === 0) {
        for (const offset of [-0.055, 0.055]) this.bolt(run, p, p.angle + offset, 28, 3, '#6dffcf')
      }
      const count = 1 + build.level('burst') + 2 * build.level('recoil')
      for (let i = 0; i < count; i++) {
        const angle = p.angle + (i - (count - 1) / 2) * 0.085
        run.bullets.push({
          ...pointAt(p, angle, 18),
          vx: Math.cos(angle) * 870,
          vy: Math.sin(angle) * 870,
          radius: 5 * (1 + build.level('pierce') * 0.25),
          life: 1.05,
          damage: 24,
          pierce: build.level('pierce'),
          color: p.overdrive ? '#ffcd66' : '#7afcff',
          enemy: false,
        })
      }
      run.sound('shoot')
    }
    if (build.level('blade')) this.orbit(run, tick)
    const wing = build.level('wing')
    if (wing) {
      const lock = nearest(run, p, 620, undefined, true)
      const fire = ready('wing', 0.6 - wing * 0.1, !!lock)
      const squadron = build.evolved('wing')
      this.wings.length = 0
      for (let index = 0; index < (squadron ? 2 : 1); index++) {
        const drone = pointAt(p, run.elapsed * 1.9 + index * Math.PI, 58)
        const angle = lock ? angleTo(drone, lock) : p.angle
        this.wings.push({ ...drone, angle })
        if (fire) this.bolt(run, drone, angle, 24 + wing * 6, squadron ? 2 : 0, weapons.wing.color)
      }
    }
    const vortex = build.level('vortex')
    if (vortex) {
      if (ready('vortex', 3.4, !!target) && target) {
        this.wells.push({ x: target.x, y: target.y, radius: 105 + vortex * 25, time: 2, tick: 0 })
      }
      this.gravity(run, vortex)
    }
    if (build.level('arc') && ready('arc', 1.25, !!target)) {
      this.chain(run)
      if (build.evolved('arc')) this.chain(run)
      if (build.links.includes('relay')) {
        for (const drone of this.wings) this.chain(run, drone, 0.5)
      }
    }
    if (build.level('missile') && ready('missile', 2, !!target)) this.launch(run)
    if (
      build.level('laser') &&
      ready('laser', 3 - 0.5 * build.level('laser'), !!target) &&
      target
    ) {
      const angle = angleTo(p, target)
      this.beam(run, angle)
      if (build.evolved('laser')) this.beam(run, angle + Math.PI / 2)
      if (build.links.includes('prism')) {
        for (const drone of this.wings) this.beam(run, drone.angle, drone, 0.5)
      }
    }
    const frost = build.level('frost')
    const radius = 130 + frost * 35
    if (frost && ready('frost', 3.1, !!target && distanceSquared(p, target) <= radius ** 2)) {
      for (const e of run.enemies) {
        if (distanceSquared(p, e) <= (radius + e.radius) ** 2 && e.kind !== 'boss')
          e.frozen = Math.max(e.frozen, 0.6 + 0.2 * frost)
      }
      run.explode(p, radius, 36 + frost * 18, weapons.frost.color)
      if (build.links.includes('halo')) {
        for (const blade of this.blades) run.explode(blade, 83, 48, weapons.frost.color)
      }
    }
  }

  private gravity(run: SurvivorRun, level: number) {
    for (const well of this.wells) {
      well.time -= STEP
      well.tick -= STEP
      if (well.time <= 0) {
        if (run.build.evolved('vortex'))
          run.explode(well, well.radius + 40, 155, weapons.vortex.color)
        if (run.build.links.includes('lens')) {
          this.beam(run, angleTo(well, nearest(run, well, 700) ?? run.player), well)
        }
        continue
      }
      for (const enemy of run.enemies) {
        if (enemy.hp <= 0 || distanceSquared(well, enemy) > (well.radius + enemy.radius) ** 2)
          continue
        if (!enemy.bossTier && !enemy.charge) {
          const pull = Math.min(
            1,
            (STEP * 270) / Math.max(1, Math.sqrt(distanceSquared(well, enemy))),
          )
          enemy.x += (well.x - enemy.x) * pull
          enemy.y += (well.y - enemy.y) * pull
        }
        if (well.tick <= 0) run.hit(enemy, 10 + level * 5, weapons.vortex.color)
      }
      if (well.tick <= 0) well.tick += 0.25
    }
    compactInPlace(this.wells, (well) => well.time > 0)
  }

  private bolt(
    run: SurvivorRun,
    origin: Vector,
    angle: number,
    damage: number,
    pierce: number,
    color: string,
  ) {
    run.bullets.push({
      ...pointAt(origin, angle, 14),
      vx: Math.cos(angle) * 830,
      vy: Math.sin(angle) * 830,
      radius: 5,
      life: 1,
      damage,
      pierce,
      color,
      enemy: false,
    })
  }

  nova(run: SurvivorRun) {
    for (let index = 0; index < 12; index++) {
      this.bolt(run, run.player, (index * TAU) / 12, 62, 2, '#6dffcf')
    }
  }

  private orbit(run: SurvivorRun, tick: number) {
    const { build, player: p } = run
    const n = build.level('blade') + 1
    const evolved = build.evolved('blade')
    this.rotation += tick * 3.8
    this.blades.length = 0
    for (let i = 0; i < n; i++) {
      const a = this.rotation + (TAU * i) / n
      this.blades.push(pointAt(p, a, 91))
      if (evolved) this.blades.push(pointAt(p, -a, 148))
    }
    for (const e of run.enemies) {
      if (e.hp <= 0 || e.bladeTimer > 0 || distanceSquared(e, p) > 240 ** 2) continue
      if (this.blades.some((b) => distanceSquared(e, b) < (e.radius + 18) ** 2)) {
        e.bladeTimer = 0.19
        run.hit(e, 28 + n * 10, weapons.blade.color)
      }
    }
  }

  private chain(run: SurvivorRun, origin: Vector = run.player, power = 1) {
    const n = run.build.level('arc')
    const hits: Enemy[] = []
    let from = origin
    for (let i = 0; i < n + 2; i++) {
      const e = nearest(run, from, i === 0 ? 520 : 245, hits)
      if (!e) break
      hits.push(e)
      run.pulses.push({
        x: from.x,
        y: from.y,
        end: { x: e.x, y: e.y },
        life: 0.21,
        radius: 0,
        color: weapons.arc.color,
      })
      if (run.build.links.includes('thunder') && !e.bossTier) e.frozen = Math.max(e.frozen, 0.45)
      run.hit(e, (29 + 12 * n) * power, weapons.arc.color)
      from = e
    }
  }

  private beam(run: SurvivorRun, angle: number, origin: Vector = run.player, power = 1) {
    const from = pointAt(origin, angle, -700)
    const end = pointAt(origin, angle, 700)
    run.pulses.push({ ...from, end, life: 0.26, radius: 0, color: weapons.laser.color, beam: true })
    for (const e of run.enemies) {
      const dx = e.x - origin.x,
        dy = e.y - origin.y
      if (
        Math.abs(dx * Math.cos(angle) + dy * Math.sin(angle)) < 700 &&
        Math.abs(dx * Math.sin(angle) - dy * Math.cos(angle)) < e.radius + 11
      ) {
        run.hit(e, (75 + 25 * run.build.level('laser')) * power, weapons.laser.color)
      }
    }
  }

  private launch(run: SurvivorRun) {
    const { player: p, build } = run
    const targets: Enemy[] = []
    const baseCount = build.level('missile') + 1
    const count = baseCount + (build.links.includes('salvo') ? 2 : 0)
    for (let i = 0; i < count; i++) {
      const target = nearest(run, p, 520, targets) ?? targets[0]
      if (!target) return
      targets.push(target)
      const angle = p.angle + (i - (count - 1) / 2) * 0.65
      run.bullets.push({
        ...(this.blades[i - baseCount] ?? pointAt(p, angle, 18)),
        vx: Math.cos(angle) * 470,
        vy: Math.sin(angle) * 470,
        radius: 7,
        life: 2.5,
        damage: 55,
        pierce: 0,
        color: weapons.missile.color,
        enemy: false,
        missile: true,
        target,
      })
    }
  }

  updateBullets(run: SurvivorRun) {
    const intercept = run.build.evolved('blade')
    for (const b of run.bullets) {
      if (run.phase !== 'playing') return
      b.life -= STEP
      if (b.life <= 0) continue
      if (b.missile) this.guide(run, b)
      b.x += b.vx * STEP
      b.y += b.vy * STEP
      if (b.enemy) {
        if (run.player.dashTime > 0 && distanceSquared(b, run.player) < (b.radius + 43) ** 2) {
          const target = nearest(run, b, 700)
          const angle = target ? angleTo(b, target) : Math.atan2(-b.vy, -b.vx)
          b.enemy = false
          b.damage = 90
          b.pierce = 2
          b.life = 1
          b.vx = Math.cos(angle) * 860
          b.vy = Math.sin(angle) * 860
          b.color = '#75ffdc'
          run.parry()
        } else if (
          intercept &&
          this.blades.some((v) => distanceSquared(b, v) < (b.radius + 16) ** 2)
        ) {
          b.life = 0
          run.burst(b, weapons.blade.color, 4, 120)
        } else if (distanceSquared(b, run.player) < (b.radius + run.player.radius) ** 2) {
          b.life = 0
          run.hurt(b.damage)
        }
        continue
      }
      for (const e of run.enemies) {
        if (e.hp <= 0 || distanceSquared(b, e) > (b.radius + e.radius) ** 2 || b.hits?.includes(e))
          continue
        if (b.missile) {
          const scale = run.build.links.includes('implosion') ? 1.5 : 1
          run.explode(b, 93 * scale, b.damage, b.color)
          if (run.build.evolved('missile')) {
            for (let i = 0; i < 3; i++)
              run.explode(pointAt(b, (i * TAU) / 3, 70), 85 * scale, 22, b.color)
          }
        } else {
          run.hit(e, b.damage, b.color)
        }
        if (b.pierce-- <= 0) {
          b.life = 0
          break
        }
        // 穿透弹在一个碰撞体内可能停留多帧，每个目标只计算一次伤害。
        b.hits ??= []
        b.hits.push(e)
      }
    }
    compactInPlace(run.bullets, (b) => b.life > 0)
  }

  private guide(run: SurvivorRun, b: Bullet) {
    if (!b.target || b.target.hp <= 0) b.target = nearest(run, b, 600)
    if (!b.target) return
    const angle = angleTo(b, b.target)
    const inertia = b.life > 2.34 ? 0.88 : 0.42
    b.vx = b.vx * inertia + Math.cos(angle) * 580 * (1 - inertia)
    b.vy = b.vy * inertia + Math.sin(angle) * 580 * (1 - inertia)
  }
}
