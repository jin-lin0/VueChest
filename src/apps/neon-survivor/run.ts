import {
  BOSS_TIMES,
  CAPTURE_TIME,
  BEACON_RADIUS,
  STEP,
  TAU,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  clamp,
  compactInPlace,
  distanceSquared,
} from './arena'
import { Armory } from './armory'
import { Encounters } from './encounters'
import { Build, type Card, type Starter, type Reward, type Upgrade } from './upgrades'
import type {
  Beacon,
  Bullet,
  Difficulty,
  Enemy,
  FloatingText,
  GameHud,
  GameInput,
  Hazard,
  Particle,
  Pickup,
  Pulse,
  SoundName,
  Vector,
} from './types'

export function createInput(): GameInput {
  return {
    keys: new Set(),
    pointer: { x: 0, y: 0 },
    firing: false,
    moveStick: { x: 0, y: 0 },
    aimStick: { x: 0, y: 0 },
    dashQueued: false,
    overdriveQueued: false,
  }
}

// 一局只拥有一份状态。模拟以固定步长推进，不依赖 Vue、Canvas 或墙上时钟。
export class SurvivorRun {
  readonly player = {
    x: WORLD_WIDTH / 2,
    y: WORLD_HEIGHT / 2,
    radius: 14,
    angle: -Math.PI / 4,
    hp: 100,
    maxHp: 100,
    level: 1,
    xp: 0,
    nextXp: 42,
    energy: 0,
    overdrive: 0,
    dashTimer: 0,
    dashTime: 0,
    invulnerable: 0,
  }
  readonly velocity = { x: 0, y: 0 }
  readonly input = createInput()
  readonly build: Build
  readonly armory = new Armory()
  readonly encounters = new Encounters()
  readonly enemies: Enemy[] = []
  readonly bullets: Bullet[] = []
  readonly pickups: Pickup[] = []
  readonly particles: Particle[] = []
  readonly texts: FloatingText[] = []
  readonly pulses: Pulse[] = []
  readonly hazards: Hazard[] = []
  readonly difficultyScale: number
  phase: GameHud['phase'] = 'playing'
  elapsed = 0
  kills = 0
  score = 0
  combo = 0
  comboTimer = 0
  screenShake = 0
  damageFlash = 0
  beacons: Beacon[] = []
  rerolls = 3
  choices: Card[] = []
  reward: Reward = 'level'
  revived = false
  reducedEffects = false
  private dashAngle = 0
  private dashHits = new Set<Enemy>()
  private rewards: Reward[] = []
  private inventory: Card[]

  constructor(
    readonly difficulty: Difficulty,
    starter: Starter,
    readonly sound: (name: SoundName) => void = () => {},
    readonly random: () => number = Math.random,
  ) {
    this.build = new Build(starter)
    this.inventory = this.build.inventory()
    this.difficultyScale = difficulty === 'surge' ? 1.32 : 1
  }

  get wave() {
    return Math.min(12, Math.floor(this.elapsed / 30) + 1)
  }
  get dashCooldown() {
    return (this.build.level('void') ? 1.4 : 2.8) * 0.8 ** this.build.level('dash')
  }
  get damageScale() {
    return (1 + this.build.level('power') * 0.2) * (this.build.level('sacrifice') ? 1.55 : 1)
  }
  get boss() {
    return this.enemies.find((e) => e.kind === 'boss' && e.hp > 0)
  }

  step() {
    if (this.phase !== 'playing') return
    this.elapsed += STEP
    this.screenShake = Math.max(0, this.screenShake - STEP * 34)
    this.damageFlash = Math.max(0, this.damageFlash - STEP * 2.8)
    this.comboTimer = Math.max(0, this.comboTimer - STEP)
    if (!this.comboTimer) this.combo = 0
    this.updateEffects()
    this.encounters.spawn(this)
    this.move()
    this.armory.fire(this)
    this.armory.updateBullets(this)
    if (this.phase !== 'playing') return
    this.encounters.attack(this)
    if (this.phase !== 'playing') return
    compactInPlace(this.enemies, (enemy) => enemy.hp > 0)
    this.updateBeacon()
    this.collect()
    this.offerReward()
  }

  pause() {
    if (this.phase === 'playing') this.phase = 'paused'
    this.clearInput()
  }

  resume() {
    if (this.phase === 'paused') this.phase = 'playing'
  }

  private clearInput() {
    Object.assign(this.input, createInput())
  }

  private move() {
    const p = this.player
    const { keys, moveStick } = this.input
    const dx =
      moveStick.x +
      Number(keys.has('d') || keys.has('arrowright')) -
      Number(keys.has('a') || keys.has('arrowleft'))
    const dy =
      moveStick.y +
      Number(keys.has('s') || keys.has('arrowdown')) -
      Number(keys.has('w') || keys.has('arrowup'))
    const speed =
      255 * (this.build.level('recoil') ? 0.85 : 1) * (1 + 0.08 * this.build.level('magnet'))
    const length = Math.max(1, Math.hypot(dx, dy))
    p.invulnerable = Math.max(0, p.invulnerable - STEP)
    p.dashTimer = Math.max(0, p.dashTimer - STEP)
    p.overdrive = Math.max(0, p.overdrive - STEP)
    p.hp = Math.min(p.maxHp, p.hp + this.build.level('repair') * 0.6 * STEP)

    if (this.build.level('drain') && p.hp > 1) p.hp = Math.max(1, p.hp - STEP)
    if (this.input.overdriveQueued && p.energy >= 100 && !p.overdrive) {
      p.energy = 0
      p.overdrive = (this.build.level('engine') ? 10 : 5) * (this.build.level('fury') ? 0.65 : 1)
      p.invulnerable = Math.max(p.invulnerable, 0.45)
      this.clearThreats()
      this.vacuum()
      this.explode(p, 320, 85, '#ffb444')
      this.screenShake = 6
      this.sound('overdrive')
    }
    this.input.overdriveQueued = false
    if (this.input.dashQueued && p.dashTimer <= 0) {
      this.dashAngle = dx || dy ? Math.atan2(dy, dx) : p.angle
      p.dashTimer = this.dashCooldown
      p.dashTime = 0.16
      p.invulnerable = Math.max(p.invulnerable, 0.31)
      this.dashHits.clear()
      this.sound('dash')
      this.screenShake = 3
      if (this.build.level('shock')) this.explode(p, 155, 160, '#ffaf60')
    }
    this.input.dashQueued = false
    this.velocity.x = (dx / length) * speed
    this.velocity.y = (dy / length) * speed
    const dash = p.dashTime > 0
    p.x = clamp(
      p.x + (dash ? Math.cos(this.dashAngle) * 1100 : (dx / length) * speed) * STEP,
      26,
      WORLD_WIDTH - 26,
    )
    p.y = clamp(
      p.y + (dash ? Math.sin(this.dashAngle) * 1100 : (dy / length) * speed) * STEP,
      26,
      WORLD_HEIGHT - 26,
    )
    if (dash) {
      p.dashTime = Math.max(0, p.dashTime - STEP)
      this.burst(p, '#74edff', 3, 90)
      for (const e of this.enemies) {
        if (e.hp <= 0 || this.dashHits.has(e) || distanceSquared(p, e) > (e.radius + 32) ** 2)
          continue
        this.dashHits.add(e)
        this.hit(e, 75 * (1 + this.build.level('dash')), '#8dfafa')
      }
      if (!p.dashTime && this.build.level('shock')) this.explode(p, 155, 160, '#ffaf60')
    }
  }

  hurt(amount: number) {
    const p = this.player
    if (p.invulnerable > 0 || this.phase !== 'playing') return
    const damage =
      amount * (this.build.level('glass') ? 1.35 : 1) * (1 - 0.1 * this.build.level('armor'))
    p.hp = Math.max(0, p.hp - damage)
    p.invulnerable = 0.52
    this.charge(8)
    this.screenShake = 8
    this.damageFlash = 0.68
    this.sound('hurt')
    this.burst(p, '#ff5272', 16, 190)
    this.label(p, `-${Math.round(damage)}`, '#ff778f', 18)
    if (p.hp > 0) return
    if (this.build.level('rebirth') && !this.revived) {
      this.revived = true
      p.hp = p.maxHp
      p.invulnerable = 3
      this.clearThreats()
      this.label(p, '不死鸟 · 重生', '#ffc065', 22)
    } else this.phase = 'gameover'
  }

  hit(enemy: Enemy, base: number, color: string) {
    if (enemy.hp <= 0 || this.phase !== 'playing') return
    const crit =
      this.random() < 0.06 + 0.35 * this.build.level('glass') + 0.1 * this.build.level('crit')
    const focus = this.build.level('focus') ? (enemy.kind === 'boss' ? 2 : 0.8) : 1
    const fury = this.build.level('fury') && this.player.overdrive ? 2 : 1
    const amount = base * this.damageScale * (crit ? 2 : 1) * focus * fury
    enemy.hp -= amount
    enemy.hitFlash = 0.075
    this.burst(enemy, enemy.color, 2, 105)
    if (crit || enemy.kind === 'boss' || this.random() < 0.15)
      this.label(enemy, String(Math.round(amount)), crit ? '#ffe586' : color, crit ? 18 : 13)
    this.sound('hit')
    if (enemy.hp <= 0) this.kill(enemy)
  }

  explode(center: Vector, radius: number, damage: number, color: string) {
    this.pulses.push({ x: center.x, y: center.y, radius, life: 0.32, color })
    for (const enemy of this.enemies) {
      if (enemy.hp > 0 && distanceSquared(enemy, center) < (radius + enemy.radius) ** 2)
        this.hit(enemy, damage, color)
    }
  }

  private charge(amount: number) {
    const p = this.player
    if (!p.overdrive)
      p.energy = Math.min(100, p.energy + amount * (this.build.level('engine') ? 2 : 1))
  }

  private kill(e: Enemy) {
    const boss = e.kind === 'boss'
    this.kills++
    this.combo++
    this.comboTimer = 2.2
    const points = boss ? 3500 * e.bossTier : e.elite ? 240 : e.kind === 'brute' ? 85 : 45
    this.score += Math.round(points * (1 + Math.min(20, this.combo) * 0.045))
    this.charge(e.elite ? 8 : 1.6)
    this.sound(boss ? 'boss' : 'kill')
    this.burst(e, e.color, boss ? 48 : e.elite ? 20 : 9, boss ? 340 : 175)
    this.player.xp += 2
    this.drop(e, 'xp', boss ? 90 : e.elite ? 22 : e.kind === 'drone' ? 4 : 7)
    if (!boss && this.random() < 0.012) this.drop(e, 'heal', 14)
    if (this.build.level('harvest') && this.kills % 15 === 0) {
      this.vacuum()
      this.heal(5)
    }
    if (boss) {
      this.clearThreats()
      this.vacuum()
      if (e.bossTier === BOSS_TIMES.length) {
        this.score += Math.round(this.player.hp * 22)
        this.phase = 'victory'
        return
      }
      this.heal(this.player.maxHp * 0.28)
      this.rewards.push('boss')
    }
    if (e.kind === 'splitter') this.encounters.split(this, e)
    if (e.frozen > 0 && this.build.evolved('frost')) this.explode(e, 115, 64, '#88dfff')
  }

  private clearThreats() {
    for (const b of this.bullets) if (b.enemy) b.life = 0
    this.hazards.length = 0
  }

  private heal(amount: number) {
    this.player.hp = Math.min(this.player.maxHp, this.player.hp + amount)
  }

  private drop(e: Enemy, kind: Pickup['kind'], value: number) {
    if (this.pickups.length >= 100) {
      let nearest: Pickup | undefined
      for (const item of this.pickups) {
        if (
          item.kind === kind &&
          (!nearest || distanceSquared(item, e) < distanceSquared(nearest, e))
        )
          nearest = item
      }
      if (nearest) {
        nearest.value += value
        nearest.life = 27
        return
      }
      this.pickups.shift()
    }
    this.pickups.push({
      x: e.x,
      y: e.y,
      kind,
      value,
      radius: kind === 'heal' ? 9 : e.elite ? 7 : 5,
      life: 27,
      phase: this.random() * TAU,
      attracted: false,
    })
  }

  private vacuum() {
    for (const item of this.pickups) item.attracted = true
  }

  private collect() {
    const p = this.player
    const magnet = (155 + this.build.level('magnet') * 65) * (this.build.level('void') ? 0.5 : 1)
    for (const item of this.pickups) {
      item.life -= STEP
      item.phase += STEP * 3
      const distance = Math.sqrt(distanceSquared(item, p))
      if (distance < magnet) item.attracted = true
      if (!item.attracted) continue
      if (distance < item.radius + p.radius + 8) {
        if (item.kind === 'xp') p.xp += item.value
        else this.heal(item.value)
        item.life = 0
        this.sound('pickup')
        this.burst(item, '#75ffdc', 4, 95)
      } else {
        const scale = (STEP * Math.max(750, distance * 3)) / distance
        item.x += (p.x - item.x) * scale
        item.y += (p.y - item.y) * scale
      }
    }
    compactInPlace(this.pickups, (item) => item.life > 0)
  }

  private updateBeacon() {
    for (const b of this.beacons) {
      b.time -= STEP
      if (distanceSquared(b, this.player) < BEACON_RADIUS ** 2) {
        const last = b.progress
        b.progress += STEP
        if (b.kind === 'rift' && Math.floor(last * 1.5) !== Math.floor(b.progress * 1.5)) {
          this.hazards.push({ x: this.player.x, y: this.player.y, delay: 0.8, radius: 61 })
        }
      }
      if (b.progress >= CAPTURE_TIME) {
        this.beacons = []
        this.hazards.length = 0
        if (b.kind === 'beacon') {
          this.vacuum()
          this.heal(18)
        }
        this.rewards.push(b.kind)
        this.explode(b, 235, 100, '#ffca62')
        return
      }
    }
    compactInPlace(this.beacons, (b) => b.time > 0)
  }

  private offerReward() {
    if (this.phase !== 'playing') return
    const p = this.player
    if (!this.rewards.length && p.xp >= p.nextXp) {
      p.xp -= p.nextXp
      p.level++
      p.nextXp += 25 + 3 * p.level
      this.rewards.push('level')
    }
    const reward = this.rewards.shift()
    if (!reward) return
    this.reward = reward
    this.choices = this.build.draft(reward, this.random)
    if (!this.choices.length) {
      this.heal(25)
      this.score += 1000
      return
    }
    this.clearInput()
    this.phase = 'levelup'
    this.sound('level')
  }

  reroll() {
    if (this.phase !== 'levelup' || !this.rerolls || !this.build.canReroll(this.reward)) return
    const choices = this.build.draft(this.reward, this.random, this.choices)
    this.rerolls--
    this.choices = choices
    this.sound('pickup')
  }

  choose(id: Upgrade) {
    if (
      this.phase !== 'levelup' ||
      !this.choices.some((c) => c.id === id) ||
      !this.build.install(id, this.reward)
    )
      return
    if (id === 'sacrifice') {
      this.player.maxHp = Math.round(this.player.maxHp * 0.7)
      this.heal(0)
    } else if (id === 'vitality') {
      this.player.maxHp += 25
      this.heal(40)
    }
    const next = this.build.inventory()
    const evolution = next.find(
      (card) =>
        card.category === '进化' &&
        !this.inventory.some((prev) => prev.id === card.id && prev.category === '进化'),
    )
    if (evolution) {
      this.texts.push({
        x: this.player.x,
        y: this.player.y - 60,
        text: '进化 · ' + evolution.title,
        color: evolution.color,
        life: 1.65,
        size: 22,
      })
      this.pulses.push({
        x: this.player.x,
        y: this.player.y,
        radius: 195,
        life: 0.32,
        color: evolution.color,
      })
      this.sound('overdrive')
    } else this.sound('pickup')
    this.inventory = next
    this.choices = []
    this.phase = 'playing'
    this.player.invulnerable = Math.max(this.player.invulnerable, 0.45)
    this.burst(this.player, '#74edff', 20, 200)
    this.offerReward()
  }

  label(point: Vector, text: string, color: string, size: number) {
    if (this.texts.length > 50) this.texts.shift()
    this.texts.push({ x: point.x, y: point.y - 22, text, color, life: 0.58, size })
  }

  burst(point: Vector, color: string, count: number, speed: number) {
    const budget = this.reducedEffects ? 130 : 270
    for (let i = 0; i < count && this.particles.length < budget; i++) {
      const angle = Math.random() * TAU
      const v = speed * (0.25 + Math.random() * 0.75)
      const life = 0.2 + Math.random() * 0.34
      this.particles.push({
        x: point.x,
        y: point.y,
        vx: Math.cos(angle) * v,
        vy: Math.sin(angle) * v,
        life,
        maxLife: life,
        size: 1 + Math.random() * 4,
        color,
        drag: 0.93,
      })
    }
  }

  private updateEffects() {
    for (const p of this.particles) {
      p.life -= STEP
      p.x += p.vx * STEP
      p.y += p.vy * STEP
      p.vx *= p.drag
      p.vy *= p.drag
    }
    for (const t of this.texts) {
      t.life -= STEP
      t.y -= 42 * STEP
    }
    for (const pulse of this.pulses) pulse.life -= STEP
    compactInPlace(this.particles, (p) => p.life > 0)
    compactInPlace(this.texts, (t) => t.life > 0)
    compactInPlace(this.pulses, (p) => p.life > 0)
  }

  hud(): GameHud {
    const p = this.player
    const boss = this.boss
    const beacons = this.beacons.map((b) => ({ ...b }))
    const stage = this.encounters.stage
    return {
      phase: this.phase,
      elapsed: this.elapsed,
      remaining: boss ? 0 : Math.max(0, (BOSS_TIMES[stage] ?? 0) - this.elapsed),
      wave: this.wave,
      kills: this.kills,
      score: this.score,
      hp: p.hp,
      maxHp: p.maxHp,
      xp: p.xp,
      nextXp: p.nextXp,
      level: p.level,
      dashRatio: 1 - clamp(p.dashTimer / this.dashCooldown, 0, 1),
      energy: p.energy,
      overdrive: p.overdrive,
      bossHp: boss?.hp ?? 0,
      bossMaxHp: boss?.maxHp ?? 0,
      bossStage: boss?.bossTier ?? Math.min(stage + 1, BOSS_TIMES.length),
      combo: this.combo,
      comboTimer: this.comboTimer,
      beacons,
      capture: beacons.find((b) => distanceSquared(b, p) < BEACON_RADIUS ** 2),
      inventory: this.inventory,
      choices: this.choices,
      reward: this.reward,
      rerolls: this.rerolls,
      canReroll: this.phase === 'levelup' && this.rerolls > 0 && this.build.canReroll(this.reward),
      revived: this.revived,
    }
  }
}
