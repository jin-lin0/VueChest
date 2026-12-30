import { descend, ride, glide, ski, climb } from './physics'
import { center, command, type Command, type Stick } from './controls'
import { Drill } from './drills'
import { arches } from './arches'
import { canLaunch, nextShoulder, surfBurst, tubeAt, tubeLength } from './surf'
import { approach, archFlight, barrelRoll, barrelWidth, carve, clamp, dyno, feats, foamLine, gates, heelTarget, landings, lockOff, riskLines, skiCenter, skiFloor, skiHalfWidth, stages, waveRamps, type Direction, type Effect, type Phase, type Stage } from './routes'

export { clamp, distance, gateRadius, gates, stages, type Direction, type Effect, type Phase } from './routes'
export const maxHull = 3
export const gateBonus = 250
const coast: Command = { side: 0, up: 0, primary: false, stance: false, trick: false }
const drive = { ...coast, primary: true }
const duck = { ...coast, stance: true }

// 纵向位置、距河心的横向偏移、露出水面的半宽，单位均为米。
export const rocks = [
  [55, 3.6, 2.1],
  [86, 1.8, 1.8],
  [130, -5.2, 2.2],
  [170, -0.7, 2.5],
  [220, -2.7, 2.4],
  [265, 5.5, 2.7],
  [305, 0.6, 2.3],
  [354, 2.5, 2.6],
  [400, -6.8, 2.3], [400, 6.4, 2.7],
  [449, -2, 2.5],
  [502, -4.7, 2.9],
  [545, 4.3, 2.2],
  [585, -6.5, 2.6], [585, 5.4, 2.3],
  [625, -0.8, 2.1],
  [666, -4.2, 2.8],
  [705, 4.7, 2.8],
  [745, -0.3, 2.3],
  [790, 4.3, 2.1],
  [838, -5.2, 2.8],
  [877, -1, 2.6],
  [918, -7.1, 2.5], [918, 2.5, 2],
  [960, -6.4, 2.2], [960, 6.7, 2.6],
  [1000, -2.9, 2.9],
  [1038, -0.3, 2.5],
  [1076, 4.9, 2.7],
  [1112, 1.1, 2.6],
  [1155, -5.1, 2.4], [1155, 6.6, 2.5],
].map(([at, x, radius]) => ({ at, x, radius }))

export const riverCenter = (d: number) => 16 * Math.sin(d * 0.015) - 6 * Math.sin(d * 0.033)
export const riverWidth = (d: number) => 12 + 1.3 * Math.sin(d * 0.026) + 0.8 * Math.cos(d * 0.054)

export function rapids(d: number) {
  const delta = Math.min(Math.abs(d - 75), Math.abs(d - 215), Math.abs(d - 380),
    Math.abs(d - 535), Math.abs(d - 720), Math.abs(d - 889), Math.abs(d - 1060), Math.abs(d - 1180))
  return 0.28 + 0.72 * clamp((81 - delta) / 48, 0, 1)
}

// 急滩河床落差产生的斜向驻波。在两组礁石之间形成陡峭的浪头和较宽的浪谷。
const lips = [32, 105, 193, 242, 333, 377, 425, 476, 523, 565, 605, 645, 685,
  725, 767, 814, 857, 898, 939, 980, 1019, 1057, 1094, 1134, 1180]
const lipAt = new Uint16Array(stages[0].length + 1)
for (const lip of lips) lipAt.fill(lip, lip - 14, lip + 15)

export function standingWave(x: number, d: number, rough = rapids(d)) {
  const lip = lipAt[Math.round(d)]
  if (!lip) return 0
  const offset = d - lip
  const weight = Math.max(0, 1 - offset * offset / 196)
  const phase = offset * .49 + .81 * Math.sin(x * .19 + lip * .12)
  const wave = Math.cos(phase)
  return weight * weight * (.17 + .59 * rough) * (wave + .39 * wave * wave - .195)
}

export class Run {
  readonly stage: Stage
  readonly drill?: Drill
  phase: Phase = 'ready'
  meters = 0
  seconds = 0
  x = 0
  y = 0
  speed = 0
  drift = 0
  vertical = 0
  lean = 0
  effort = 0
  pitch = 0
  charge = 1
  rotation = 0
  spin = 0
  spinTarget = 0
  roll: 'idle' | 'turning' | 'caught' | 'missed' = 'idle'
  twist = 0
  twistSpeed = 0
  twistState: 'idle' | 'turning' | 'braking' | 'missed' | 'complete' = 'idle'
  sealing = false
  seal = 0
  deployed = false
  hull = maxHull
  passed = 0
  immunity = 0
  bonusTime = 0
  bonusLabel = ''
  bonusValue = 0
  streak = 0
  bestStreak = 0
  stylePoints = 0
  feats = 0
  risks = 0
  linkOpen = false
  links = 0
  braceAt = -1
  braceSide = 0
  braced = false
  flareAt = -1
  flare = 0
  spot: 'idle' | 'holding' | 'released' | 'missed' = 'idle'
  stride = 0
  diving = false
  riser = 0
  diveMeters = 0
  recovered = false
  private nextRisk = 0
  lowMeters = 0
  skimMeters = 0
  pullUpUntil = 0
  foldAt = 0
  tuck = 0
  crouch = 0
  tubeMeters = 0
  exitAt = -Infinity
  burst = 0
  grabTime = 0
  carve: 'idle' | 'holding' | 'released' | 'missed' = 'idle'
  carveSide = 0
  downHeld = false
  railGrip: 'idle' | 'holding' | 'released' | 'missed' = 'idle'
  anchor = 0
  previousAnchor = 0
  lockAt = 0
  resting = false
  jumping = false
  crossedGap = false
  landingTime = -1
  landingForce = 0
  offBalance = false
  deployHeight = 0
  deployAt = 0
  private launchAt = 0
  failure = ''
  nextGate = 0
  cooldown = 0
  private lastAction = false
  private lastKick = false

  constructor(stage: Stage = 0, mode: 'course' | 'drill' = 'course') {
    this.stage = stage
    this.y = stage === 4 ? 555 : stage === 5 ? 394 : 0
    if (stage === 4) this.vertical = -11.5
    if (mode==='drill') {
      this.drill = new Drill(this)
      while (this.chapter.marks[this.nextGate]?.at < this.meters) this.nextGate++
      while (riskLines[stage][this.nextRisk]?.at < this.meters) this.nextRisk++
    }
  }

  get chapter() { return stages[this.stage] }
  get risk() { return riskLines[this.stage][this.nextRisk] }
  get remaining() { return this.chapter.length - this.meters }
  get score() {
    const finish = this.phase === 'won' ? this.hull * 300 + Math.max(0, Math.round((100 - this.seconds) * 20)) : 0
    return Math.floor(this.meters) + this.passed * gateBonus + this.stylePoints + finish
  }

  start() {
    if (this.phase === 'ready') {
      if (!this.drill?.start) this.speed = [12, 0, 0, 13, 39, 11, 0, 0][this.stage]
      if (this.stage === 7) this.vertical = 3.6
    }
    if (this.phase === 'ready' || this.phase === 'paused') this.phase = 'running'
  }

  pause() {
    if (this.phase === 'running') this.phase = 'paused'
    // 技巧挑战在继续前留出重新按键的时间。冻结动作窗口，避免暂停本身导致失手。
    if (this.drill) return
    this.tubeMeters = 0
    this.exitAt = -Infinity
    this.diving = false
    if (this.spot!=='idle') this.spot = 'missed'
    this.diveMeters = 0
    this.sealing = false
    if (this.twistState === 'turning' || this.twistState === 'braking') this.twistState = 'missed'
    this.foldAt = 0
    if (this.stage === 6 && this.linkOpen) this.lockAt = -1
    if (this.roll !== 'idle') this.arrestRoll(false)
    this.lastAction = false
    this.lastKick = false
    this.downHeld = false
    this.resting = false
    if (this.carve!=='idle') this.carve = 'missed'
    if (this.stage === 3) {
      this.launchAt = 0
      if (this.jumping) this.railGrip = 'missed'
    }
  }

  fail(reason: string): Effect {
    this.phase = 'lost'
    this.failure = reason
    return 'hit'
  }

  finish(): Effect {
    if (!this.drill && this.passed < this.chapter.quota) return this.fail('通过数量不足')
    this.phase = 'won'
    this.meters = this.chapter.length
    return 'finish'
  }

  // 失误会断连。只在越线、落地或完成动作的瞬间加分，时间回放不重复累计。
  private reward(label: string, points: number) {
    this.streak++
    this.bestStreak = Math.max(this.bestStreak, this.streak)
    const linked = this.linkOpen
    if (linked) this.links++
    this.linkOpen = false
    this.bonusLabel = linked ? '连招·'+label : label
    this.bonusValue = points * Math.min(4,this.streak) + (linked ? 300 : 0)
    this.stylePoints += this.bonusValue
    this.bonusTime = .92
  }

  skill(label = feats[this.stage], points = 300): Effect {
    this.feats++
    this.reward(label, points)
    return 'skill'
  }

  award(precision = false): Effect {
    this.passed++
    if (precision) {
      if (this.stage === 6 && this.lockAt > 0) this.skill('锁臂连攀',lockOff.bonus)
      else if (this.stage === 6) this.skill()
      else this.reward('穿心', 80)
      this.bonusValue += gateBonus
    } else {
      this.linkOpen = false
      this.bonusLabel = ''
      this.bonusValue = gateBonus
      this.bonusTime = .68
    }
    this.lockAt = 0
    return 'gate'
  }

  // 在越线的瞬间判定一次。高速通过时在相邻两个物理步中插值，避免漏记边界。
  cross(previous: number, x: number, y = 0, hit = false): Effect | undefined {
    const mark = this.chapter.marks[this.nextGate]
    if (!mark || this.meters < mark.at) return
    this.nextGate++
    const t = clamp((mark.at - previous) / Math.max(1e-8, this.meters - previous), 0, 1)
    const dx = x + (this.x - x) * t - mark.x
    const dy = this.stage === 1 || this.stage === 2 || this.stage === 4 ? y + (this.y - y) * t - mark.y : 0
    const offset = Math.hypot(dx,dy)
    if (this.stage===5) {
      const cut = this.carve==='released' && !hit && !this.immunity && offset<=mark.radius*carve.width
      this.carve = 'idle'
      if (cut) {
        const center = offset<mark.radius*.24
        this.passed++
        this.skill(center ? '压刃穿心' : '压刃过门',carve.bonus+(center ? 150 : 0))
        this.bonusValue += gateBonus
        return 'skill'
      }
    }
    if (this.roll !== 'idle') {
      const clean = this.roll === 'caught' && Math.abs(this.spinTarget-this.rotation) <= barrelRoll.tolerance
      this.roll = 'idle'
      if (clean && !hit && offset <= mark.radius*barrelRoll.radius) {
        const center = offset < mark.radius*.24
        this.passed++
        this.skill(center ? '侧滚穿心' : '侧滚穿环',barrelRoll.bonus+(center ? 250 : 0))
        this.bonusValue += gateBonus
        return 'skill'
      }
    }
    if (!hit && offset <= mark.radius + 1e-8) return this.award(offset < mark.radius * .24)
    this.linkOpen = false
    this.streak = 0
  }

  impact(direction: number, reason: string): Effect | undefined {
    if (this.immunity > 0) return
    this.linkOpen = false
    this.streak = this.bonusTime = 0
    this.hull--
    this.immunity = 1.65
    this.speed *= 0.54
    this.drift = direction * Math.max(3, Math.abs(this.drift) * 0.52)
    this.lean *= -0.48
    return this.hull === 0 ? this.fail(reason) : 'hit'
  }

  // 松开转向后仍会侧滑。用独立快照预演水流、坡度和惯性，不消费正式输入或险线。
  predictHazard() {
    const { stage, meters } = this
    if (this.phase!=='running' || this.immunity || this.jumping ||
        (stage!==0 && stage!==3 && stage!==5) || (stage===0 && this.y>0) ||
        (stage===5 && this.y>skiFloor(meters)+.001)) return
    const input = stage===0 && this.holdingAction ? drive : stage===3 && this.downHeld ? duck : coast
    const preview = Object.assign(new Run(stage),this)
    const frames = stage===3 ? 46 : 78
    for (let i=0;i<frames && preview.phase==='running';i++) {
      if (preview.advanceMotion(1/60,input)!=='hit') continue
      if (preview.hull<this.hull) return { side:Math.sign(preview.drift), edge:false }
      const x = preview.x
      const d = preview.meters
      if (stage===3 && Math.abs(x-foamLine(d))>=barrelWidth(d)) return { side:Math.sign(foamLine(d)-x), edge:true }
      if (stage===5 && Math.abs(x-skiCenter(d))>=skiHalfWidth) return { side:Math.sign(skiCenter(d)-x), edge:true }
    }
  }

  private advanceMotion(dt: number, input: Command) {
    this.seconds += dt
    this.immunity = Math.max(0, this.immunity - dt)
    this.bonusTime = Math.max(0, this.bonusTime - dt)
    this.cooldown = Math.max(0, this.cooldown - dt)
    const action = input.primary && !this.lastAction
    const kick = input.trick && !this.lastKick
    this.lastAction = input.primary
    this.lastKick = input.trick
    return this.move(dt,input,action,kick)
  }

  step(dt: number, keys: ReadonlySet<Direction>, stick: Stick = center): Effect | undefined {
    if (this.phase !== 'running') return
    const effect = this.race(dt,keys,stick)
    return this.drill ? this.drill.update(this,effect) : effect
  }

  private race(dt: number, keys: ReadonlySet<Direction>, stick: Stick): Effect | undefined {
    const risk = this.risk
    const { meters, x, y } = this
    const flying = this.stage === 6 && this.jumping
    const effect = this.advanceMotion(dt,command(this.chapter.controls, keys, stick))
    if (!risk) return effect
    if (this.stage === 6) {
      if (this.passed < risk.at) return effect
      this.nextRisk++
      if (this.anchor !== risk.x) return effect
    } else {
      if (this.meters < risk.at) return effect
      this.nextRisk++
      // 险线独立于必过旗门。越线同时受损或仍在碰撞保护期内，不发放奖励。
      if (this.phase !== 'running' || this.immunity > 0 || meters >= risk.at) return effect
      const t = (risk.at-meters)/(this.meters-meters)
      const dx = x+(this.x-x)*t-risk.x
      const dy = this.stage === 1 || this.stage === 2 || this.stage === 4 || this.stage === 7 ? y+(this.y-y)*t-risk.y : 0
      if (Math.hypot(dx,dy) > risk.radius) {
        if (this.foldAt === risk.at) this.foldAt = 0
        return effect
      }
    }
    this.risks++
    // 金标到下一道主目标之间可接一次技巧或穿心。另一道金标只会重新开启机会。
    this.linkOpen = false
    if (flying) this.skill('险线飞抓',dyno.bonus)
    else this.reward('险线',450)
    this.linkOpen = true
    if (this.stage === 6) this.bonusValue += gateBonus
    return 'skill'
  }

  private move(dt: number, { side, up, primary, stance }: Command, action: boolean, kick: boolean) {
    switch (this.stage) {
      case 0: return this.paddle(dt, side, primary, action)
      case 1: case 2: case 7: return descend(this, dt, side, up, action)
      case 3: {
        this.downHeld = stance
        if (stance) this.launchAt = 0
        else if (kick && this.canAerial) this.launchAt = nextShoulder(this.meters)!
        const effect = ride(this, dt, side, action, stance, this.launchAt, kick)
        // 侧向蹬浪的冲量先作用在板尾，板头随后转入新的滑行方向。
        this.pitch += (Math.atan2(this.drift,Math.max(this.speed,5))-this.pitch)*(1-Math.exp(-dt*10))
        if (this.meters >= this.launchAt) this.launchAt = 0
        return effect
      }
      case 4: return glide(this, dt, side, up, action)
      case 5: return ski(this, dt, side, action, stance, kick)
      case 6: return climb(this, dt, side, Number(primary) - Number(stance), action, kick)
    }
  }

  get approachingRamp() {
    if (this.y > 0 || this.immunity > 0 || this.cooldown > 0) return
    return waveRamps.find((lip) => lip >= this.meters && lip-this.meters < 30)
  }

  get canBoof() {
    const lip = this.approachingRamp
    return !!lip && lip-this.meters <= 14 && lip-this.meters >= 2 &&
      this.speed >= 15 && Math.abs(this.drift) < 4.5
  }

  get primed() { return this.launchAt > 0 }

  get canAerial() {
    const at = nextShoulder(this.meters)
    return !!at && at-this.meters <= 13 && at-this.meters >= 2 && !this.jumping &&
      this.tuck < .4 && canLaunch(this.x,this.meters,this.speed)
  }

  get timeToWater() {
    return this.y > 0 ? (this.vertical + Math.sqrt(this.vertical**2 + 19.62*this.y))/9.81 : 0
  }

  get braceWindow() {
    const lead = this.timeToWater
    return lead >= .075 && lead <= .38
  }

  get holdingAction() { return this.lastAction }

  // 金色抓点只给一次机会。手指扣紧后、身体上提结束前可以锁臂。
  get canLock() {
    return this.stage === 6 && this.linkOpen && this.lockAt === 0 && this.charge > lockOff.cost &&
      this.meters >= this.passed-1+lockOff.grip && this.meters < this.passed
  }

  get holdingKick() { return this.lastKick }

  get canRoll() {
    if ((this.stage!==1 && this.stage!==2) || this.deployed || this.roll!=='idle') return false
    const ring = this.chapter.marks[this.nextGate]
    if (!ring || this.remaining<=landings[this.stage].open) return false
    const d = ring.at-this.meters
    const terminal = this.stage===2 ? 46 : 56
    // 首环还在加速，匀速外推会给出过晚的起转提示。
    const a = 9.81*Math.max(0,1-(this.speed/terminal)**2)
    const time = 2*d/(this.speed+Math.sqrt(this.speed**2+2*a*d))
    return time >= barrelRoll.latest && time <= barrelRoll.lead
  }

  get rollAngle() { return 360-Math.abs(this.spinTarget-this.rotation) }

  get canArrest() {
    return this.roll==='turning' && this.rollAngle>=barrelRoll.release && this.rollAngle<=barrelRoll.limit
  }

  arrestRoll(released: boolean) {
    const caught = released && this.canArrest
    if (this.roll==='turning' && this.rollAngle<barrelRoll.release) {
      this.spinTarget -= Math.sign(this.spinTarget-this.rotation)*360
    }
    this.roll = caught ? 'caught' : 'missed'
  }

  get recoveryWindow() {
    return this.diving && this.diveMeters >= approach.distance &&
      this.remaining >= approach.releaseLow && this.remaining <= approach.releaseHigh
  }

  get canFlare() {
    return this.flareAt<0 && this.remaining>=3.1 && this.remaining<=5.1
  }

  get canSpot() {
    return this.spot==='holding' && this.flare>=.96 &&
      this.remaining>=heelTarget.low && this.remaining<=heelTarget.high
  }

  get canExitTube() {
    const tube = tubeAt(this.meters)
    return !!tube && this.meters >= tube.open && this.tubeMeters >= tubeLength
  }

  get canBurst() {
    return this.seconds-this.exitAt <= surfBurst.window && !this.jumping && !this.downHeld
  }

  get canFold() {
    if (!this.risk || !arches.includes(this.risk) || this.foldAt || this.tuck > 0) return false
    const time = (this.risk.at-this.meters)/this.speed
    return time >= archFlight.fold+.04 && time <= archFlight.lead
  }

  get canSpread() {
    const past = this.meters-this.foldAt
    return !!this.foldAt && past >= archFlight.exit && past <= archFlight.limit && this.tuck === 1
  }

  get sprint() {
    return this.stage === 0 && this.linkOpen && this.nextGate === gates.length
  }

  private paddle(dt: number, steer: number, drive: boolean, action: boolean): Effect | undefined {
    const d = this.meters
    const x = this.x
    if (action && this.canBoof) this.launchAt = this.approachingRamp!
    const afloat = this.y <= 0
    const rough = rapids(d)
    const stroke = Math.sin(d * 0.218 + this.seconds * 1.92)
    // 以河道为参考系，水流推动艇身。桨提供有限推力，水阻随相对速度的平方增加。
    const flow = 14.1 + 6.5 * rough + 1.05 * Math.sin(d * 0.126)
    const slip = flow - this.speed
    this.effort += (Number(drive) - this.effort) * (1 - Math.exp(-dt * 7))
    const thrust = this.effort * (3.4 + 2.6 * stroke ** 2)
    const center = riverCenter(d) + x
    const grade = (standingWave(center, d + 1) - standingWave(center, d - 1)) * .5
    const bankAngle = standingWave(center + .5, d) - standingWave(center - .5, d)
    if (afloat) this.speed += dt * (slip * (0.85 + 0.17 * Math.abs(slip)) + thrust - this.drift ** 2 * 0.024 - 9.81 * grade)
    const eddy = rough * (1.38 * Math.sin(d * 0.11 + x * 0.2) + 0.72 * Math.sin(d * 0.23 - x * 0.33))
    const bend = 0.0036 * Math.sin(d * 0.015) - 0.006534 * Math.sin(d * 0.033)
    const crossFlow = this.drift - eddy
    // 桨先改变艏向，艇身再侧滑。松桨后由水阻消散动量，弯道惯性向外岸推艇。
    this.lean += (steer - this.lean) * (1 - Math.exp(-dt * 4.1))
    const paddle = this.lean * (11 + 2.3 * stroke * steer)
    if (afloat) this.drift += dt * (paddle + bend * this.speed ** 2 * 0.57 - 9.81 * bankAngle -
      crossFlow * (1.28 + 0.14 * Math.abs(crossFlow)))
    this.x += this.drift * dt
    this.meters = Math.min(this.chapter.length, d + dt * this.speed)
    if (this.remaining <= 0) {
      if (this.sprint && Math.abs(this.x) <= 1.45 && this.passed >= this.chapter.quota) this.reward('居中冲线',80)
      return this.finish()
    }

    // 在上浪面做一次冲桨，艇首出水后按抛物线运动。空中保留横向动量，桨无法借力。
    let event: Effect | undefined
    if (this.launchAt && this.meters >= this.launchAt) {
      this.launchAt = 0
      if (this.immunity <= 0 && this.speed >= 15 && Math.abs(this.drift) < 4.5) {
        this.braceAt = -1
        this.braced = false
        this.y = Math.max(.18,standingWave(center,this.meters))
        this.vertical = 3.15 + .064*this.speed
        event = 'jump'
      }
    } else if (!afloat) {
      if (action && this.braceAt < 0) {
        this.braceAt = this.seconds-dt
        this.braceSide = Math.sign(this.drift) || 1
        this.braced = this.braceWindow
      }
      this.y += (this.vertical - 4.905*dt)*dt
      this.vertical -= 9.81*dt
      if (this.y <= 0) {
        this.y = this.vertical = 0
        this.cooldown = .45
        if (this.immunity <= 0) {
          // 支撑桨插入过早会在触水前收回。时机合适时吸收落水横向冲量。
          if (this.braced) {
            this.drift *= .59
            event = this.skill('压桨稳艇',500)
          } else event = this.skill()
        }
      }
    }
    // 离水时卸载浮力，落水时逐渐恢复。保留在固定步中，避免不同帧率下镜头回弹幅度不同。
    this.pitch = clamp(this.pitch + dt * (this.y > 0 ? 8 : -5), 0, 1)
    const bank = riverWidth(this.meters) - 1.1
    let normal = 0
    if (Math.abs(this.x) > bank) {
      normal = -Math.sign(this.x)
      this.x = -normal * bank
    } else {
      for (const rock of rocks) {
        const ahead = rock.at - this.meters
        if (ahead > 4.5) break
        if (ahead < -4.5) continue
        const dx = this.x - rock.x
        if (Math.hypot(dx, ahead * 0.85) < rock.radius + 0.76) {
          normal = Math.sign(dx) || 1
          break
        }
      }
    }
    const gate = gates[this.nextGate]
    const bonus = gate && this.meters >= gate.at ? this.cross(d, x, 0, !!normal) : undefined
    if (normal) {
      this.launchAt = 0
      return this.impact(normal, '艇身损毁')
    }
    return bonus ?? event
  }
}

export function formatTime(seconds: number) {
  const pad = (n: number) => String(n).padStart(2, '0')
  return pad(Math.floor(seconds / 60)) + ':' + pad(Math.floor(seconds) % 60) + '.' + Math.floor(seconds * 10) % 10
}
