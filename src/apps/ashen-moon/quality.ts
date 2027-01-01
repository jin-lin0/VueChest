// A single dropped frame (e.g. compiling a new effect) should not change the
// canvas. A sustained slowdown costs one step, recovery requires more headroom.
export class RenderQuality {
  private level = 0
  private slow = 0
  private smooth = 0
  private warmup = .65
  private static readonly scales = [1, .84, .7, .58]

  get scale() {
    return RenderQuality.scales[this.level]
  }

  sample(dt: number) {
    if (dt <= 0) return false
    if (this.warmup > 0) {
      this.warmup -= dt
      return false
    }
    this.slow = Math.max(0, this.slow + (dt > .035 ? dt : -dt * 1.8))
    this.smooth = Math.max(0, this.smooth + (dt < .021 ? dt : -dt * 3))
    if (this.slow >= .58 && this.level < RenderQuality.scales.length - 1) this.level++
    else if (this.smooth >= 4 && this.level > 0) this.level--
    else return false
    this.smooth = this.slow = 0
    this.warmup = .65
    return true
  }
}
