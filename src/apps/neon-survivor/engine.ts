import { clamp, STEP, WORLD_HEIGHT, WORLD_WIDTH } from './arena'
import { FrameRenderer } from './renderer'
import { SurvivorRun } from './run'
import type { Core, Difficulty, GameHud, SoundName } from './types'
import type { Blueprint, Starter, Upgrade } from './upgrades'

export { BOSS_TIMES, RUN_DURATION } from './arena'

export class NeonSurvivorEngine {
  private readonly renderer: FrameRenderer
  private run?: SurvivorRun
  private width = 1
  private height = 1
  private scale = 1
  private dpr = 1
  private resolution = 1
  private sampleTime = 0
  private sampleFrames = 0
  private frameId = 0
  private previous = 0
  private accumulator = 0
  private hudTimer = 0
  private pointer = { x: 0, y: 0 }
  private camera = { x: 0, y: 0 }

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly emit: (state: GameHud) => void,
    private readonly sound: (name: SoundName) => void,
  ) {
    const ctx = canvas.getContext('2d', { alpha: false })
    if (!ctx) throw new Error('当前浏览器不支持 Canvas 2D')
    this.renderer = new FrameRenderer(ctx)
    this.resize()
  }

  get input() {
    return this.run?.input
  }

  resize() {
    const { width, height } = this.canvas.getBoundingClientRect()
    if (!width || !height) return
    // 缩放视野而非模拟坐标，竖屏也有足够的反应距离。
    this.scale = Math.max(width / 2000, height / 1600, Math.min(width / 740, height / 680, 1.25))
    this.width = width / this.scale
    this.height = height / this.scale
    this.setResolution()
    this.draw()
  }

  private setResolution() {
    const width = this.width * this.scale
    const height = this.height * this.scale
    // 限制高分屏的像素开销，调整清晰度时保持战场视野和指针坐标不变。
    this.dpr =
      Math.min(
        window.devicePixelRatio || 1,
        width < 760 ? 1.75 : 1.5,
        Math.sqrt(2_600_000 / (width * height)),
      ) * this.resolution
    const w = Math.round(width * this.dpr),
      h = Math.round(height * this.dpr)
    if (this.canvas.width !== w) this.canvas.width = w
    if (this.canvas.height !== h) this.canvas.height = h
  }

  private samplePerformance(dt: number) {
    this.sampleTime += dt
    this.sampleFrames++
    if (this.sampleTime < 1.5) return
    if (this.sampleFrames / this.sampleTime < 45 && this.resolution > 0.72) {
      this.resolution = Math.max(0.72, this.resolution - 0.14)
      this.setResolution()
    }
    this.sampleFrames = 0
    this.sampleTime = 0
  }

  start(difficulty: Difficulty, starter: Starter, core: Core) {
    this.stop()
    this.resolution = 1
    this.sampleFrames = 0
    this.sampleTime = 0
    this.setResolution()
    this.run = new SurvivorRun(difficulty, starter, this.sound, Math.random, core)
    this.pointer = { x: this.width * 0.65, y: this.height * 0.35 }
    this.sync()
  }

  stop() {
    cancelAnimationFrame(this.frameId)
    this.frameId = 0
    this.run = undefined
  }

  pause() {
    this.run?.pause()
    this.sync()
  }
  resume() {
    this.run?.resume()
    this.sync()
  }
  choose(id: Upgrade) {
    this.run?.choose(id)
    this.sync()
  }
  reroll() {
    this.run?.reroll()
    this.sync()
  }
  buy(item: 'repair' | Blueprint) {
    this.run?.buy(item)
    this.sync()
  }

  aim(x: number, y: number) {
    this.pointer.x = x / this.scale
    this.pointer.y = y / this.scale
  }

  private sync() {
    cancelAnimationFrame(this.frameId)
    this.frameId = 0
    if (!this.run) return
    this.draw()
    this.emit(this.run.hud())
    if (this.run.phase === 'playing') {
      this.previous = performance.now()
      this.accumulator = 0
      this.hudTimer = 0
      this.frameId = requestAnimationFrame(this.frame)
    }
  }

  private frame = (time: number) => {
    const run = this.run
    if (!run) return
    const elapsed = clamp((time - this.previous) / 1000, 0, 0.1)
    this.previous = time
    this.samplePerformance(elapsed)
    this.accumulator += elapsed
    this.hudTimer -= elapsed
    // 高刷新率屏幕上跳过尚未发生模拟更新的重复帧。
    if (this.accumulator < STEP) {
      this.frameId = requestAnimationFrame(this.frame)
      return
    }
    while (this.accumulator >= STEP && run.phase === 'playing') {
      run.input.pointer.x = this.camera.x + this.pointer.x
      run.input.pointer.y = this.camera.y + this.pointer.y
      run.step()
      this.accumulator -= STEP
    }
    this.draw()
    if (this.hudTimer <= 0 || run.phase !== 'playing') {
      this.emit(run.hud())
      this.hudTimer = 0.066
    }
    this.frameId = run.phase === 'playing' ? requestAnimationFrame(this.frame) : 0
  }

  private draw() {
    const run = this.run
    if (!run) return
    const { width, height } = this
    const mx = Math.min(115, width * 0.18),
      my = Math.min(155, height * 0.24)
    this.camera.x = clamp(run.player.x - width / 2, -mx, WORLD_WIDTH - width + mx)
    this.camera.y = clamp(run.player.y - height / 2, -my, WORLD_HEIGHT - height + my)
    if (
      width * this.scale < 760 ||
      this.resolution < 1 ||
      run.enemies.length > 52 ||
      run.bullets.length > 128 ||
      run.particles.length > 210
    ) {
      run.reducedEffects = true
    } else if (run.enemies.length < 42 && run.bullets.length < 100 && run.particles.length < 140) {
      run.reducedEffects = false
    }
    this.renderer.draw(run, width, height, this.dpr * this.scale, this.camera)
  }
}
