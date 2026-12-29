import type { Effect } from './course'

// 只在玩家操作后开启音频。用滤波噪声模拟水流和撞击。
export class RiverAudio {
  private context?: AudioContext
  private volume?: GainNode
  private filter?: BiquadFilterNode
  private noise?: AudioBuffer

  enable() {
    if (!window.AudioContext) return
    if (!this.context) {
      const context = new AudioContext()
      this.context = context
      this.noise = context.createBuffer(1, 3 * context.sampleRate, context.sampleRate)
      const data = this.noise.getChannelData(0)
      for (let i=0;i<data.length;i++) data[i] = Math.random() * 2 - 1
      const source = context.createBufferSource()
      source.buffer = this.noise
      source.loop = true
      this.filter = context.createBiquadFilter()
      this.filter.type = 'lowpass'
      this.volume = context.createGain()
      this.volume.gain.value = 0
      source.connect(this.filter).connect(this.volume).connect(context.destination)
      source.start()
    }
    void this.context.resume().catch(() => {})
  }

  current(speed: number, rapids: number) {
    const now = this.context?.currentTime ?? 0
    this.filter?.frequency.setTargetAtTime(450 + speed * 47 + rapids * 750, now, 0.2)
    this.volume?.gain.setTargetAtTime(speed > 0 ? 0.065 + speed * 0.002 + rapids * 0.07 : 0, now, 0.1)
  }

  effect(effect: Effect) {
    const ctx = this.context
    if (!ctx || !this.noise) return
    const now = ctx.currentTime
    const gain = ctx.createGain()
    gain.connect(ctx.destination)
    gain.gain.setValueAtTime(0.001, now)
    gain.gain.exponentialRampToValueAtTime(effect === 'hit' ? 0.65 : 0.075, now + 0.012)
    gain.gain.exponentialRampToValueAtTime(0.001, now + (effect === 'finish' ? 0.85 : 0.42))
    if (effect === 'hit') {
      const crash = ctx.createBufferSource()
      crash.buffer = this.noise
      const filter = ctx.createBiquadFilter()
      filter.frequency.setValueAtTime(670, now)
      filter.frequency.exponentialRampToValueAtTime(90, now+0.33)
      crash.connect(filter).connect(gain)
      crash.start()
      crash.stop(now+0.45)
    } else {
      const chime = ctx.createOscillator()
      chime.frequency.setValueAtTime(630, now)
      chime.frequency.exponentialRampToValueAtTime(effect === 'gate' ? 985 : 1420, now+0.12)
      chime.connect(gain)
      chime.start()
      chime.stop(now+0.9)
    }
  }

  dispose() {
    void this.context?.close().catch(() => {})
    this.context = undefined
    this.volume = undefined
    this.filter = undefined
    this.noise = undefined
  }
}
