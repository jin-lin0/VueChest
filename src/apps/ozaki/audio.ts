import { rapids, type Effect, type Run } from './course'
import { clamp, shaftX, shaftY, skiFloor, wingCenter, wingFloor, wingWidth } from './routes'
import { curl, waveEnergy } from './surf'

// 低频底噪和有方向的摩擦声独立混合。声源贴着桨、浪壁、山壁或承重刃移动。
export function ambience(run: Run) {
  const { stage, meters:d, x, y, speed, lean, seconds } = run
  const turn = Math.abs(lean)
  let low = 340, body = .05, high = 2100, detail = 0, pan = lean*.4
  switch (stage) {
    case 0: {
      const rough = rapids(d)
      const stroke = Math.sin(d*.218+seconds*1.92)
      low = 430+speed*20+rough*560
      body = (.11+.085*rough)*(1-.55*run.pitch)
      high = 1600+1300*rough
      detail = (1-run.pitch)*(.045+.125*run.effort*stroke**2)+.23*run.cooldown
      pan = stroke*.57
      break
    }
    case 1: case 2: {
      const wind = clamp(speed/55,0,1.2)
      const cave = stage===2
      const wall = cave ? clamp(Math.hypot(x-shaftX(d),y-shaftY(d))/25,0,1) : 0
      low = 290+wind*(cave ? 590 : 1100)
      body = .033+.16*wind
      high = cave ? 610+620*wall : 2300+980*run.riser
      detail = .052*wind+.073*wall+.048*run.pitch*(.7+.3*Math.sin(16*seconds))
      pan = cave ? (x-shaftX(d))/32 : .39*lean+.23*Math.sin(run.rotation*Math.PI/180)
      break
    }
    case 3: {
      const tube = curl(d)
      low = 520+waveEnergy(d)*350-210*run.crouch
      body = .105+.084*tube+.055*(1-run.charge)
      high = 3300-1500*run.crouch
      detail = run.jumping ? .012 : .043+.09*turn+.052*run.burst
      pan = -.38*tube+.41*lean
      break
    }
    case 4: {
      const offset = (x-wingCenter(d))/wingWidth(d)
      const ground = clamp(1-(y-wingFloor(d))/21,0,1)
      low = 370+speed*18
      body = (.055+.002*speed)*(1-.36*run.tuck)
      high = 1800+1400*run.tuck+780*ground
      detail = .024+.075*ground+.06*offset**2
      pan = .72*offset+.18*lean
      break
    }
    case 5: {
      const pressure = turn*.6+run.effort*.4
      const contact = clamp(1-(y-skiFloor(d))*9,0,1)
      low = 340+speed*21
      body = .024+.0021*speed
      high = 1800+1900*pressure
      detail = contact*(.039+.13*pressure)*(.88+.12*Math.sin(4*d))
      pan = lean*.68
      break
    }
    case 6:
      low = 240+110*(1-run.charge)
      body = .04+.022*(1-run.charge)
      high = 1300+480*turn
      detail = run.jumping ? .006 : .028*turn+.055*run.cooldown
      pan = run.passed%2 ? -.46 : .46
      break
    case 7: {
      const near = clamp(1-run.remaining/31,0,1)
      low = 310+speed*24+380*near
      body = .032+.0026*speed
      high = 2400-1100*near
      detail = .081*near+.04*Math.abs(run.twistSpeed)/480
      pan = .38*Math.sin(run.twist*Math.PI/180)
    }
  }
  return { low, body, high, detail, pan:clamp(pan,-.86,.86) }
}

function layer(ctx: AudioContext, noise: AudioBuffer, type: BiquadFilterType, offset: number) {
  const source = ctx.createBufferSource()
  source.buffer = noise
  source.loop = true
  const filter = ctx.createBiquadFilter()
  filter.type = type
  filter.Q.value = type==='bandpass' ? 1.15 : .72
  const gain = ctx.createGain()
  gain.gain.value = 0
  source.connect(filter).connect(gain)
  source.start(0,offset)
  return { filter, output:gain }
}

export class RiverAudio {
  private context?: AudioContext
  private noise?: AudioBuffer
  private bed?: ReturnType<typeof layer>
  private surface?: ReturnType<typeof layer>
  private spatial?: StereoPannerNode
  private events?: GainNode
  private last = -Infinity

  enable() {
    if (!window.AudioContext) return
    if (!this.context) {
      const ctx = this.context = new AudioContext()
      this.noise = ctx.createBuffer(1,3*ctx.sampleRate,ctx.sampleRate)
      const data = this.noise.getChannelData(0)
      for (let i=0;i<data.length;i++) data[i] = Math.random()*2-1
      this.bed = layer(ctx,this.noise,'lowpass',0)
      this.bed.output.connect(ctx.destination)
      this.surface = layer(ctx,this.noise,'bandpass',1.47)
      this.spatial = ctx.createStereoPanner?.()
      this.spatial?.connect(ctx.destination)
      this.surface.output.connect(this.spatial ?? ctx.destination)
    }
    void this.context.resume().catch(() => {})
    // 上轮的短音单独淡出，快速恢复或重试时不重新放大它们。
    this.events?.gain.setTargetAtTime(0,this.context.currentTime,.012)
    this.events = this.context.createGain()
    this.events.connect(this.context.destination)
  }

  current(run: Run) {
    if (!this.context || !this.bed || !this.surface) return
    const now = this.context.currentTime
    if (now-this.last<1/40) return
    this.last = now
    const mix = ambience(run)
    this.bed.filter.frequency.setTargetAtTime(mix.low,now,.1)
    this.bed.output.gain.setTargetAtTime(mix.body,now,.08)
    this.surface.filter.frequency.setTargetAtTime(mix.high,now,.055)
    this.surface.output.gain.setTargetAtTime(mix.detail,now,.035)
    this.spatial?.pan.setTargetAtTime(mix.pan,now,.07)
  }

  quiet(pause = false) {
    if (!this.context) return
    this.last = -Infinity
    const now = this.context.currentTime
    this.bed?.output.gain.setTargetAtTime(0,now,.025)
    this.surface?.output.gain.setTargetAtTime(0,now,.025)
    if (pause) this.events?.gain.setTargetAtTime(0,now,.012)
  }

  // 短音只在固定步进中触发一次。动作的触感先于得分提示，避免起跳也响过门音。
  effect(run: Run, effect?: Effect, advanced = false) {
    const ctx = this.context, noise = this.noise, bus = this.events
    if (!ctx || !noise || !bus) return
    const now = ctx.currentTime
    const envelope = (level: number, duration: number, delay = 0) => {
      const gain = ctx.createGain()
      gain.gain.setValueAtTime(.0001,now+delay)
      gain.gain.exponentialRampToValueAtTime(level,now+delay+.009)
      gain.gain.exponentialRampToValueAtTime(.0001,now+delay+duration)
      gain.connect(bus)
      return gain
    }
    const brush = (from: number, to: number, level: number, duration: number) => {
      const source = ctx.createBufferSource()
      source.buffer = noise
      const filter = ctx.createBiquadFilter()
      filter.frequency.setValueAtTime(from,now)
      filter.frequency.exponentialRampToValueAtTime(to,now+duration*.81)
      source.connect(filter).connect(envelope(level,duration))
      source.start(now,run.seconds%1.6)
      source.stop(now+duration)
    }
    const note = (hz: number, level: number, duration: number, delay = 0) => {
      const tone = ctx.createOscillator()
      tone.frequency.value = hz
      tone.connect(envelope(level,duration,delay))
      tone.start(now+delay)
      tone.stop(now+delay+duration)
    }
    if (effect==='hit') {
      brush(840,86,.51,.37)
      return
    }
    const { stage } = run
    if (effect==='deploy') {
      if (stage===7) brush(540,1980,.12,.24)
      else brush(3400,190,.32,.59)
    } else if (effect==='jump') brush(2150,360,.18,.22)
    else if (run.landingTime===run.seconds) brush(stage===5 ? 3250 : 1850,235,.16+.19*run.landingForce,.38)
    else if (stage===6 && effect) brush(1680,245,.23,.16)
    else if (effect==='finish' && stage===7) brush(2900,126,.43,.87)
    else if (stage===0 && run.braced && run.cooldown===.45) brush(2100,410,.29,.36)
    if (effect==='finish') {
      note(523,.047,.36)
      note(659,.04,.34,.085)
      note(784,.043,.62,.17)
    } else if (advanced) note(run.drill?.completed===1 ? 587 : 740,.04,.22)
    else if (effect==='skill') {
      note(740,.038,.24)
      note(988,.035,.32,.073)
    } else if (effect==='gate' && stage!==6) note(659,.029,.19)
  }

  dispose() {
    void this.context?.close().catch(() => {})
    this.context = this.noise = this.bed = this.surface = this.spatial = this.events = undefined
    this.last = -Infinity
  }
}
