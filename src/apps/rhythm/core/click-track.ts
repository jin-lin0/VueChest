import type { AudioClock } from './clock'

/** 预排短促的试听提示音，和歌曲共用 AudioContext 的调度原点。 */
export class ClickTrack {
  private timer?: ReturnType<typeof setInterval>
  private pending = new Set<OscillatorNode>()

  constructor(
    private ctx: AudioContext,
    private clock: AudioClock,
  ) {}

  start(times: number[], tone: 'notes' | 'beats' | 'attacks') {
    this.stop()
    let index = 0
    const schedule = () => {
      const now = this.ctx.currentTime
      while (index < times.length) {
        const when = this.clock.contextTimeAt(times[index])
        if (when > now + 0.2) break
        if (when >= now) {
          const osc = this.ctx.createOscillator()
          const env = this.ctx.createGain()
          osc.frequency.value =
            tone === 'beats' ? (index % 4 ? 800 : 1200) : tone === 'notes' ? 1900 : 2600
          osc.connect(env).connect(this.ctx.destination)
          env.gain.setValueAtTime(0, when)
          env.gain.linearRampToValueAtTime(0.3, when + 0.001)
          env.gain.exponentialRampToValueAtTime(0.0001, when + 0.035)
          this.pending.add(osc)
          osc.onended = () => this.pending.delete(osc)
          osc.start(when)
          osc.stop(when + 0.035)
        }
        index++
      }
      if (index >= times.length) clearInterval(this.timer)
    }
    this.timer = setInterval(schedule, 80)
    schedule()
  }

  stop() {
    clearInterval(this.timer)
    for (const osc of this.pending) {
      osc.disconnect()
      osc.stop()
    }
    this.pending.clear()
  }
}
