// All times are in simulation seconds. Rendering and input sampling run independently.
export const STEP = 1 / 120
export const LIMIT = 8.15
export const difficulties = [
  { name: '初试', hp: 285, damage: 0.67, delay: 0.36, defense: 0.24, tempo: 1.36 },
  { name: '问剑', hp: 540, damage: 1, delay: 0.235, defense: 0.49, tempo: 1 },
  { name: '宗师', hp: 620, damage: 1.26, delay: 0.16, defense: 0.74, tempo: 0.76 },
] as const
export type Difficulty = 0 | 1 | 2
export const cooldowns = { evade: 0.72, dash: 4.5, cleave: 7 }
export const attacks = {
  cut:    { beats: [0.17], span: 0.44, reach: 2.35, travel: 0.64, damage: 11, force: 12 },
  return: { beats: [0.19], span: 0.46, reach: 2.4, travel: 0.62, damage: 13, force: 15 },
  finish: { beats: [0.29], span: 0.68, reach: 2.65, travel: 1, damage: 21, force: 22 },
  dash:   { beats: [0.24], span: 0.59, reach: 2.8, travel: 5, damage: 26, force: 22 },
  rising: { beats: [0.18], span: 0.48, reach: 2.55, travel: 1, damage: 18, force: 18 },
  cleave: { beats: [0.56], span: 0.95, reach: 3.45, travel: 1.5, damage: 35, force: 54 },
  plunge: { beats: [0.36], span: 0.77, reach: 3.45, travel: 1.5, damage: 42, force: 72 },
  storm:  { beats: [0.32, 0.48, 0.64, 0.8, 1.06], span: 1.52, reach: 4.9, travel: 2.1, damage: 10, force: 10 },
  slash:  { beats: [0.55], span: 1.04, reach: 2.65, travel: 0.94, damage: 14, force: 27 },
  flurry: { beats: [0.5, 0.86, 1.23], span: 1.94, reach: 2.55, travel: 1.12, damage: 10, force: 22 },
  thrust: { beats: [0.74], span: 1.42, reach: 2.62, travel: 4.7, damage: 23, force: 43 },
  crush:  { beats: [0.94], span: 1.82, reach: 3.25, travel: 1.45, damage: 30, force: 100 },
}
export type Attack = keyof typeof attacks
export type Move = Attack | 'idle' | 'guard' | 'evade' | 'stagger' | 'broken' | 'fallen'
export type Command = 'strike' | 'evade' | 'dash' | 'cleave' | 'storm' | 'guard'
export const followUps = {
  strike: { move: 'rising', name: '回风斩' },
  cleave: { move: 'plunge', name: '流火坠' },
} as const
type FollowUp = keyof typeof followUps
const linkDuration = 0.65
const chainDuration = 0.94
const dashCancel = attacks.dash.beats[0] + 0.08
const strikeCancel = 0.3

// An immediate cut connects before an unarmored rival recovers. A delayed
// input or the slower plunge still gives the defender time to react.
const dashStun = dashCancel - attacks.dash.beats[0] + attacks.rising.beats[0] + 0.06
const risingStun = strikeCancel - attacks.rising.beats[0] + attacks.finish.beats[0] + 0.06

export function isCleave(move: Move) {
  return move === 'cleave' || move === 'plunge'
}

export function strikeStep(move: Move) {
  return move === 'cut' ? 1 : move === 'return' || move === 'rising' ? 2 : move === 'finish' ? 3 : 0
}

export type Effect = 'cast' | 'swing' | 'hit' | 'block' | 'parry' | 'break' | 'dodge' | 'rage' | 'kill'
export interface DuelEvent {
  effect: Effect
  enemy: boolean
  move: Move
  x: number
  y?: number
  z: number
  yaw: number
  beat: number
  damage: number
}

// One contact in world space for the two weapon rigs and the impact sparks.
// Its age follows simulation time, so both swords stay together during hit stop.
export interface Clash {
  x: number
  y: number
  z: number
  age: number
  defending: boolean
}

export function attackOf(move: Move) {
  return move in attacks ? attacks[move as Attack] : undefined
}

export class Fighter {
  x = 0
  z: number
  yaw: number
  hp: number
  posture = 0
  lastImpact = 0
  move: Move = 'idle'
  time = 0
  span = 0
  beat = 0
  step = 0
  stepLength = 0
  speed = 0
  forward = 0
  side = 0
  pushX = 0
  pushZ = 0
  dodgeX = 0
  dodgeZ = 0
  flash = 0
  guardLock = 0
  clash?: Clash
  constructor(public enemy: boolean, public maxHp: number) {
    this.hp = maxHp
    this.z = enemy ? -3.2 : 3.2
    this.yaw = enemy ? 0 : Math.PI
  }

  enter(move: Move, span = attackOf(move)?.span ?? Infinity) {
    this.clash = undefined
    this.move = move
    this.time = 0
    this.beat = 0
    this.span = span
  }

  get free() {
    return this.move === 'idle' || this.move === 'guard'
  }

  get invincible() {
    return (this.move === 'evade' && this.time < 0.34) ||
      (this.move === 'dash' && this.time > 0.05 && this.time < 0.29) ||
      this.move === 'storm'
  }
}

const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n))
const distance = (a: Fighter, b: Fighter) => Math.hypot(a.x - b.x, a.z - b.z)
const direction = (a: Fighter, b: Fighter) => Math.atan2(b.x - a.x, b.z - a.z)
const decay = (v: number) => Math.max(v - STEP, 0)

// The summoned sword keeps flying through this point even if the target
// dodges or recoils between the simulation tick and the next rendered frame.
export function stormMark(f: Fighter, other: Fighter) {
  const gap = distance(f, other)
  if (other.move === 'guard' && gap <= attacks.storm.reach) {
    return guardContact(f, other, gap)
  }
  const ratio = attacks.storm.reach / Math.max(attacks.storm.reach, gap)
  return { x: f.x + (other.x - f.x) * ratio, y: 1.18, z: f.z + (other.z - f.z) * ratio }
}

function guardContact(f: Fighter, other: Fighter, gap: number) {
  const ratio = Math.min(.47, 1.23 / gap)
  const thrust = f.move === 'thrust' || f.move === 'dash'
  const reverse = f.move === 'return' || (f.move === 'flurry' && f.beat === 2)
  const offset = thrust ? -.21 : reverse ? .19 : -.37
  return {
    x: other.x + (f.x - other.x) * ratio + offset * Math.cos(f.yaw),
    y: (thrust ? 1.24 : 1.42) + (other.enemy ? .085 : 0),
    z: other.z + (f.z - other.z) * ratio - offset * Math.sin(f.yaw),
  }
}

function constrain(f: Fighter) {
  const ratio = LIMIT / Math.max(LIMIT, Math.hypot(f.x, f.z))
  f.x *= ratio
  f.z *= ratio
}

function walk(f: Fighter, forward: number, side: number, speed: number) {
  const s = Math.sin(f.yaw), c = Math.cos(f.yaw)
  const length = Math.max(1, Math.hypot(forward, side))
  f.forward = forward / length
  f.side = side / length
  f.x += (s * f.forward - c * f.side) * speed * STEP
  f.z += (c * f.forward + s * f.side) * speed * STEP
  f.speed = speed * Math.hypot(f.forward, f.side)
  if (f.speed > 0) {
    f.stepLength = .27 + f.speed * (.097 - .045*Math.abs(f.side))
    f.step += Math.PI * f.speed * STEP / f.stepLength
  }
}

function evade(f: Fighter, forward: number, side: number) {
  f.enter('evade', 0.48)
  if (!forward && !side) forward = -1
  const dir = f.yaw - Math.atan2(side, forward)
  f.dodgeX = Math.sin(dir)
  f.dodgeZ = Math.cos(dir)
}

// The rival reacts to observable poses after a delay. It never sees buffered inputs.
class Rival {
  think = 0
  wait = 1.15
  sidestep = 1
  retreat = 0
  guarding = 0
  pressure = 0
  observed: Move = 'idle'
  seenAt = 0
  last: Attack = 'slash'

  update(game: Duel) {
    const { player: p, rival: f, level, enraged, random } = game
    const d = distance(f, p)
    if (p.move !== this.observed) {
      this.observed = p.move
      this.seenAt = game.elapsed
      if (attackOf(p.move)) this.pressure = Math.min(1, this.pressure + 0.34)
    }
    this.pressure = Math.max(0, this.pressure - STEP * 0.33)
    this.guarding = clamp(this.guarding + (p.move === 'guard' ? STEP : -STEP * 0.55), 0, 2)
    this.think = decay(this.think)
    this.retreat = decay(this.retreat)
    if (!f.free) return
    // A defender can read repeated attacks and prepare a riposte between swings.
    if (f.move === 'idle' && this.pressure > 0.6 && f.lastImpact < 0.19 &&
        d < 3.15 && this.wait > 0.05 && random() < level.defense) {
      f.enter('guard', 0.4)
      this.wait = 0
      this.think = 0
      return
    }
    this.wait = decay(this.wait)
    const threat = attackOf(this.observed)
    const reacted = game.elapsed - this.seenAt >= level.delay
    if (this.think <= 0 && f.move === 'idle') {
      this.think = 0.12 + random() * 0.09
      if (reacted && threat && d < threat.reach + 0.65 && p.time <= threat.beats.at(-1)! &&
          random() < level.defense + this.pressure * 0.15) {
        if (isCleave(p.move) || p.move === 'storm' || f.posture > 70) {
          evade(f, -0.9, this.sidestep)
          game.emit('cast', f)
        } else f.enter('guard', 0.43 + random() * 0.25)
        return
      }
      if (this.wait <= 0 && d < 6.65) {
        const roll = random()
        let attack: Attack
        if (d > 3.65) attack = 'thrust'
        else if (this.guarding > 0.8 || (roll < (enraged ? 0.32 : 0.17) && this.last !== 'crush')) attack = 'crush'
        else if (d > 3.25) attack = 'thrust'
        else if ((roll > 0.66 || enraged || this.pressure > 0.74) && this.last !== 'flurry') attack = 'flurry'
        else attack = 'slash'
        this.last = attack
        this.guarding = 0
        this.wait = (0.46 + random() * 0.84) * level.tempo * (enraged ? 0.68 : 1)
        this.sidestep = random() < 0.5 ? -1 : 1
        f.enter(attack)
        game.emit('cast', f)
        return
      }
      if (d < 2.5 && f.posture > 65 && random() < 0.35) this.retreat = 0.5
      if (d < 2.85 && this.wait > 0.16 && this.pressure > 0.43 && random() < level.defense)
        f.enter('guard', 0.33 + random() * 0.27)
    }
    const approach = this.retreat > 0 ? -1 : d > 3.05 ? 1 : d < 1.85 ? -0.6 : 0
    walk(f, approach, this.sidestep * (d > 3.05 ? 0.16 : 0.54), f.move === 'guard' ? 1.2 : enraged ? 3.45 : 2.94)
  }
}

export class Duel {
  player = new Fighter(false, 140)
  rival: Fighter
  mind = new Rival()
  level: typeof difficulties[number]
  elapsed = 0
  freeze = 0
  energy = 25
  cooldown = { evade: 0, dash: 0, cleave: 0 }
  chain = 0
  chainTime = 0
  combo = 0
  comboTime = 0
  bestCombo = 0
  parries = 0
  dodges = 0
  enraged = false
  outcome: 'won' | 'lost' | null = null
  events: DuelEvent[] = []
  input = { forward: 0, side: 0, guard: false }
  private queued?: { command: Command; until: number; follow?: FollowUp }
  private linkUntil = 0

  constructor(public difficulty: Difficulty = 1, public random = Math.random, private readonly opponent: 'ai' | 'target' = 'ai') {
    this.level = difficulties[difficulty]
    this.rival = new Fighter(true, this.level.hp)
  }

  get score() {
    const damage = this.rival.maxHp - this.rival.hp
    const bonus = this.outcome === 'won' ? 1500 + this.player.hp * 10 + Math.max(0, 900 - this.elapsed * 10) : 0
    return Math.floor((damage * 10 + bonus + this.bestCombo * 30 + this.parries * 70 + this.dodges * 40) * (0.75 + this.difficulty * 0.25))
  }

  emit(effect: Effect, f: Fighter, damage = 0, target: { x:number; y?:number; z:number } = f) {
    this.events.push({ effect, enemy: f.enemy, move: f.move, beat: f.beat, x: target.x, y: target.y, z: target.z, yaw: f.yaw, damage })
  }

  // Hit stop and pause both stop the simulation clock, including this window.
  get dashWindow() {
    return this.outcome ? 0 : clamp((this.linkUntil - this.elapsed) / linkDuration, 0, 1)
  }

  get bufferedCommand() {
    return this.queued?.follow ?? this.queued?.command
  }

  get returnWindow() {
    if (this.outcome || this.chain !== 0 || !this.chainTime) return 0
    if (!this.player.free && !(this.player.move === 'cut' && this.player.beat)) return 0
    return this.chainTime / (chainDuration - attacks.cut.beats[0])
  }

  get finishWindow() {
    const p = this.player
    if (this.outcome || this.chain !== 1 || !this.chainTime) return 0
    if (!p.free && !(strikeStep(p.move) === 2 && p.beat)) return 0
    return this.chainTime / (chainDuration - attacks.rising.beats[0])
  }

  command(command: Command) {
    if (this.outcome || (command === 'storm' && this.energy < 100) ||
        (command in this.cooldown && this.cooldown[command as keyof typeof cooldowns] > 0.15)) return false
    let buffer = 0.22
    if (command === 'strike' || command === 'cleave') {
      // Two taps can arrive before the next simulation step on a slow frame.
      if (this.queued?.command === 'dash') {
        this.queued.follow = command
        return true
      }
      if (this.player.move === 'dash') buffer = Math.max(buffer, dashCancel - this.player.time + STEP)
      if (this.player.move === 'rising' && command === 'strike') {
        buffer = Math.max(buffer, strikeCancel - this.player.time + STEP)
      }
    }
    this.queued = { command, until: this.elapsed + buffer }
    return true
  }

  release() {
    this.input = { forward: 0, side: 0, guard: false }
    this.queued = undefined
  }

  private control() {
    const p = this.player
    const { forward, side, guard } = this.input
    if (this.queued && this.queued.until < this.elapsed) this.queued = undefined
    const next = this.queued?.command
    const step = strikeStep(p.move)
    const cancel = (step === 1 || step === 2) && p.time > strikeCancel
    const linked = this.dashWindow > 0 && (next === 'strike' || next === 'cleave')
    const chase = linked && p.move === 'dash' && p.time >= dashCancel
    if (next && (p.free || cancel || chase)) {
      const follow = this.queued?.follow
      if (next === 'guard') {
        if (p.move !== 'guard' && p.guardLock === 0) p.enter('guard')
      } else if (next === 'evade') {
        if (this.cooldown.evade > 0) return
        evade(p, forward, side)
        this.cooldown.evade = cooldowns.evade
      } else if (next === 'strike') {
        this.chain = linked ? 1 : this.chainTime > 0 ? (this.chain + 1) % 3 : 0
        p.enter(linked ? followUps.strike.move : (['cut', 'return', 'finish'] as const)[this.chain])
        this.chainTime = chainDuration
      } else {
        if (next === 'storm') this.energy = 0
        else {
          if (this.cooldown[next] > 0) return
          this.cooldown[next] = cooldowns[next]
        }
        p.enter(linked ? followUps.cleave.move : next)
        this.chainTime = 0
      }
      this.queued = undefined
      if (next !== 'guard') this.emit('cast', p)
      if (follow) this.command(follow)
    }
    if (!p.free) return
    if (guard && p.move === 'idle' && p.guardLock === 0) p.enter('guard')
    if (!guard && p.move === 'guard' && p.time >= 0.21) {
      p.enter('idle')
      p.guardLock = 0.16
    }
    walk(p, forward, side, p.move === 'guard' ? 1.7 : 4.5)
  }

  private prepare(f: Fighter, other: Fighter) {
    f.speed = 0
    f.time += STEP
    f.flash = decay(f.flash)
    f.guardLock = decay(f.guardLock)
    f.lastImpact += STEP
    if (f.clash && (f.clash.age += STEP) >= .18) f.clash = undefined
    if (f.time >= f.span) {
      if (f.move === 'broken') f.posture = 0
      f.enter('idle')
    }
    if (f.free || f.move === 'evade') f.yaw = direction(f, other)
    if (f.lastImpact > 1.75 && f.move !== 'broken') f.posture = Math.max(0, f.posture - STEP * 13)
    f.x += f.pushX * STEP
    f.z += f.pushZ * STEP
    f.pushX *= 0.92
    f.pushZ *= 0.92
  }

  private advance(f: Fighter, other: Fighter) {
    const attack = attackOf(f.move)
    if (attack) {
      const impact = attack.beats[0]
      if (f.time < impact - (f.enemy ? 0.24 : 0.06) || f.move === 'storm') f.yaw = direction(f, other)
      const travelTime = Math.min(0.26, impact)
      if (f.time > impact - travelTime && f.time <= impact) {
        const dist = Math.min(attack.travel * STEP / travelTime, Math.max(0, distance(f, other) - 1.42))
        f.x += Math.sin(f.yaw) * dist
        f.z += Math.cos(f.yaw) * dist
      }
    } else if (f.move === 'evade') {
      const speed = 10 * (1 + Math.cos(Math.min(1, f.time / 0.4) * Math.PI)) * 0.9
      f.x += f.dodgeX * STEP * speed
      f.z += f.dodgeZ * STEP * speed
    }
    constrain(f)
  }

  private stress(f: Fighter, force: number) {
    f.lastImpact = 0
    if (f.move === 'broken') return
    f.posture = Math.min(100, f.posture + force)
    if (f.posture >= 100) {
      f.enter('broken', f.enemy ? 1.82 : 1.15)
      this.emit('break', f)
      this.freeze = 0.12
    }
  }

  private resolve(f: Fighter, other: Fighter) {
    const attack = attackOf(f.move)
    if (!attack || this.outcome || f.beat >= attack.beats.length || f.time < attack.beats[f.beat]) return
    f.beat++
    this.emit('swing', f, 0, f.move === 'storm' ? stormMark(f, other) : f)
    if (distance(f, other) > attack.reach) return
    const arc = f.move === 'thrust' ? 0.9 : 0.15
    if (f.move !== 'crush' && !isCleave(f.move) && f.move !== 'storm' &&
        Math.cos(direction(f, other) - f.yaw) < arc) return
    if (other.invincible) {
      if (f.enemy && other.move === 'evade') {
        this.emit('dodge', other)
        this.dodges++
        this.energy = Math.min(100, this.energy + 14)
        this.freeze = 0.05
      }
      return
    }
    if (other.move === 'guard' && f.move !== 'crush') {
      const contact = { ...guardContact(f, other, distance(f, other)), age: 0 }
      const physical = f.move!=='storm' && !isCleave(f.move)
      if (!other.enemy && other.time <= 0.21) {
        this.emit('parry', other, 0, contact)
        this.parries++
        this.energy = Math.min(100, this.energy + 30)
        other.posture = Math.max(0, other.posture - 30)
        f.enter('stagger', 0.86)
        this.freeze = 0.105
        this.stress(f, 44)
      } else {
        this.emit('block', other, 0, contact)
        this.stress(other, attack.force * (f.enemy ? 1 : 1.25))
        this.freeze = 0.04
      }
      // Ground shock and summoned blades can be blocked beyond sword reach.
      if (physical) f.clash = { ...contact, defending: false }
      other.clash = { ...contact, defending: true }
      return
    }
    const broken = other.move === 'broken'
    const multiplier = f.enemy ? this.level.damage * (this.enraged ? 1.12 : 1) : 1
    const finisher = f.move === 'storm' && f.beat === attack.beats.length
    const damage = Math.round(attack.damage * multiplier * (broken ? 1.65 : 1) * (finisher ? 2.5 : 1))
    other.hp = Math.max(0, other.hp - damage)
    other.flash = 0.12
    const push = f.move === 'storm' && !finisher ? 0 : attack.force >= 22 || finisher ? 7 : 2
    other.pushX = Math.sin(f.yaw) * push
    other.pushZ = Math.cos(f.yaw) * push
    this.emit('hit', f, damage, other)
    this.freeze = push > 4 ? 0.078 : 0.036
    if (!f.enemy) {
      if (f.move === 'dash') this.linkUntil = this.elapsed + linkDuration
      if (f.move !== 'storm') this.energy = Math.min(100, this.energy + 10)
      this.combo = this.comboTime > 0 ? this.combo + 1 : 1
      this.bestCombo = Math.max(this.bestCombo, this.combo)
      this.comboTime = 1.7
    } else {
      this.comboTime = 0
      this.chainTime = 0
      if (other.move === 'dash') this.queued = undefined
    }
    if (!other.hp) {
      other.enter('fallen')
      this.outcome = f.enemy ? 'lost' : 'won'
      this.emit('kill', f, 0, other)
      return
    }
    const armored = (other.enemy && !!attackOf(other.move)) ||
      (isCleave(other.move) && other.time > 0.15)
    if (!broken && (!armored || f.move === 'storm')) {
      const stun = f.move === 'dash' ? dashStun : f.move === 'rising' ? risingStun : 0.18
      other.enter('stagger', other.enemy ? stun : 0.23)
    }
    this.stress(other, f.enemy ? attack.force * 0.35 : attack.force * 0.75)
    if (other.enemy && !this.enraged && other.hp <= other.maxHp * 0.5) {
      this.enraged = true
      this.emit('rage', other)
    }
  }

  tick() {
    if (this.outcome) return
    if (this.freeze > 0) {
      this.freeze = decay(this.freeze)
      return
    }
    this.elapsed += STEP
    this.chainTime = decay(this.chainTime)
    this.comboTime = decay(this.comboTime)
    this.cooldown.evade = decay(this.cooldown.evade)
    this.cooldown.dash = decay(this.cooldown.dash)
    this.cooldown.cleave = decay(this.cooldown.cleave)
    const p = this.player, r = this.rival
    this.prepare(p, r)
    this.prepare(r, p)
    this.control()
    if (this.opponent === 'ai') this.mind.update(this)
    this.advance(p, r)
    this.advance(r, p)
    const d = distance(p, r)
    if (d < 1.22) {
      const angle = direction(p, r), shift = (1.22 - d) / 2
      const dx = shift * Math.sin(angle), dz = shift * Math.cos(angle)
      p.x -= dx
      p.z -= dz
      r.x += dx
      r.z += dz
      constrain(p)
      constrain(r)
    }
    this.resolve(p, r)
    this.resolve(r, p)
    if (p.move !== 'dash' && p.move !== 'idle') this.linkUntil = 0
  }
}
