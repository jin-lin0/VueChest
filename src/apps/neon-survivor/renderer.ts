import {
  BEACON_RADIUS,
  CAPTURE_TIME,
  GATE_RADIUS,
  SHIELD,
  TAU,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  clamp,
  cores,
} from './arena'
import type { SurvivorRun } from './run'
import type { Enemy, Star, Vector } from './types'

export class FrameRenderer {
  private frame!: {
    ctx: CanvasRenderingContext2D
    camera: Vector
    width: number
    height: number
    reducedEffects: boolean
    elapsed: number
  } & Pick<SurvivorRun, 'player' | 'bullets' | 'pickups' | 'enemies' | 'particles' | 'texts'>
  // 每种颜色只烘焙一次光晕。实时 shadowBlur 会让每个发光图元都产生额外的模糊绘制。
  private readonly lights = new Map<string, HTMLCanvasElement>()
  private light(x: number, y: number, radius: number, color: string) {
    let image = this.lights.get(color)
    if (!image) {
      image = document.createElement('canvas')
      image.width = image.height = 64
      const paint = image.getContext('2d')!
      const halo = paint.createRadialGradient(32, 32, 0, 32, 32, 32)
      halo.addColorStop(0, color + 'bb')
      halo.addColorStop(0.42, color + '55')
      halo.addColorStop(1, color + '00')
      paint.fillStyle = halo
      paint.fillRect(0, 0, 64, 64)
      this.lights.set(color, image)
    }
    this.ctx.drawImage(image, x - radius, y - radius, radius * 2, radius * 2)
  }

  private stars: Star[] = Array.from({ length: 520 }, () => ({
    x: Math.random() * 2280,
    y: Math.random() * 1880,
    layer: 0.22 + Math.random() * 0.65,
    size: 0.45 + Math.random() * 1.15,
    alpha: 0.18 + Math.random() * 0.6,
  }))
  constructor(private readonly ctx: CanvasRenderingContext2D) {}

  draw(run: SurvivorRun, width: number, height: number, scale: number, camera: Vector) {
    const { ctx } = this
    const { player, elapsed, reducedEffects, enemies, particles, pickups, texts, bullets } = run
    this.frame = {
      ctx,
      width,
      height,
      camera,
      elapsed,
      reducedEffects,
      player,
      enemies,
      particles,
      pickups,
      texts,
      bullets,
    }
    ctx.setTransform(scale, 0, 0, scale, 0, 0)
    ctx.fillStyle = ['#050e1e', '#090e22', '#100e21', '#160d1c'][run.encounters.stage]
    ctx.fillRect(0, 0, width, height)
    ctx.save()
    const shake = run.screenShake * (reducedEffects ? 0.35 : 0.8)
    if (shake) ctx.translate((Math.random() * 2 - 1) * shake, (Math.random() * 2 - 1) * shake)
    this.drawBackground()
    this.drawZones(run)
    this.drawPickups()
    this.drawEnemies()
    this.drawSkills(run)
    this.drawBullets()
    this.drawPlayer(run)
    this.drawParticles()
    ctx.restore()
    for (const b of run.beacons)
      this.marker(b, b.kind === 'rift' ? '裂隙' : '补给', b.kind === 'rift' ? '#ec93ff' : '#ffcc66')
    const mission = run.encounters.mission
    if (mission) this.marker(mission.target, mission.kind === 'hunt' ? '追猎' : '星门', '#ffdc69')
    const boss = run.boss
    if (boss) this.marker(boss, '首领', '#ff6889')
    if (run.damageFlash > 0) {
      ctx.fillStyle = `rgba(255,39,85,${run.damageFlash * 0.23})`
      ctx.fillRect(0, 0, width, height)
    }
  }

  private drawBackground() {
    const { ctx, camera, width, height, elapsed } = this.frame
    ctx.fillStyle = '#b7e0ff'
    for (const s of this.stars) {
      const sx = (s.x - camera.x * s.layer + 4560) % 2280,
        sy = (s.y - camera.y * s.layer + 3760) % 1880
      if (sx > width || sy > height) continue
      ctx.globalAlpha = s.alpha * (0.71 + Math.sin(elapsed * s.layer + s.x) * 0.27)
      ctx.fillRect(sx, sy, s.size, s.size)
      if (s.size > 1.55) {
        ctx.fillRect(sx - 3, sy, 7, 0.7)
        ctx.fillRect(sx, sy - 3, 0.7, 7)
      }
    }
    ctx.globalAlpha = 1
    ctx.strokeStyle = 'rgba(110,188,245,.07)'
    ctx.lineWidth = 1
    ctx.beginPath()
    for (let x = -camera.x % 90; x < width; x += 90) {
      ctx.moveTo(x, 0)
      ctx.lineTo(x, height)
    }
    for (let y = -camera.y % 90; y < height; y += 90) {
      ctx.moveTo(0, y)
      ctx.lineTo(width, y)
    }
    ctx.stroke()
    if (
      camera.x > 0 &&
      camera.y > 0 &&
      camera.x + width < WORLD_WIDTH &&
      camera.y + height < WORLD_HEIGHT
    )
      return
    ctx.strokeStyle = '#ff9659a0'
    ctx.lineWidth = 2
    ctx.setLineDash([15, 9])
    ctx.strokeRect(-camera.x, -camera.y, WORLD_WIDTH, WORLD_HEIGHT)
    ctx.setLineDash([])
    ctx.fillStyle = '#050616aa'
    ctx.beginPath()
    ctx.rect(-camera.x, -camera.y, WORLD_WIDTH, WORLD_HEIGHT)
    ctx.rect(0, 0, width, height)
    ctx.fill('evenodd')
  }

  private marker(point: Vector, label: string, color: string) {
    const { ctx, camera, width, height, player } = this.frame
    const x = point.x - camera.x,
      y = point.y - camera.y
    const mx = 54,
      my = Math.min(135, height * 0.21)
    if (x >= mx && x <= width - mx && y >= my && y <= height - my) return
    const angle = Math.atan2(point.y - player.y, point.x - player.x)
    ctx.save()
    ctx.translate(clamp(x, mx, width - mx), clamp(y, my, height - my))
    ctx.fillStyle = '#050e1ae8'
    ctx.fillRect(-30, -14, 60, 28)
    ctx.fillStyle = color
    ctx.font = 'bold 16px system-ui'
    ctx.textAlign = 'center'
    ctx.fillText(label, 0, 6)
    ctx.rotate(angle)
    ctx.translate(34, 0)
    this.polygonPath(3, 9, 0)
    ctx.fill()
    ctx.restore()
  }

  private drawZones(run: SurvivorRun) {
    const { ctx, camera, elapsed } = this.frame
    ctx.save()
    ctx.translate(-camera.x, -camera.y)
    ctx.textAlign = 'center'
    ctx.font = 'bold 17px system-ui'
    for (const well of run.armory.wells) {
      ctx.save()
      ctx.translate(well.x, well.y)
      ctx.rotate(elapsed * 3)
      ctx.globalAlpha = Math.min(1, well.time * 4)
      ctx.fillStyle = '#965dff20'
      ctx.beginPath()
      ctx.arc(0, 0, well.radius, 0, TAU)
      ctx.fill()
      ctx.strokeStyle = '#d0a0ff99'
      ctx.lineWidth = 2
      for (let arm = 0; arm < 3; arm++) {
        ctx.rotate(TAU / 3)
        ctx.beginPath()
        ctx.moveTo(0, 0)
        ctx.bezierCurveTo(40, 80, well.radius, 22, well.radius, 0)
        ctx.stroke()
      }
      this.light(0, 0, 66, '#cb8bff')
      ctx.fillStyle = '#0b0622'
      ctx.beginPath()
      ctx.arc(0, 0, 17, 0, TAU)
      ctx.fill()
      ctx.stroke()
      ctx.restore()
    }
    const mission = run.encounters.mission
    if (mission) {
      const race = mission.kind === 'race'
      const radius = race ? GATE_RADIUS : 46
      ctx.save()
      ctx.translate(mission.target.x, mission.target.y)
      ctx.fillStyle = '#ffdc69'
      ctx.fillText(race ? '星门' : '运金舰', 0, -radius - 12)
      ctx.rotate(elapsed)
      ctx.strokeStyle = '#ffdc69'
      ctx.lineWidth = 4
      ctx.beginPath()
      ctx.arc(0, 0, radius, 0, TAU)
      ctx.setLineDash([radius * 0.4, radius * (TAU / 6 - 0.4)])
      ctx.stroke()
      if (race) {
        ctx.fillStyle = '#ffbe431c'
        ctx.fill()
        this.light(0, 0, 78, '#ffcb47')
        ctx.setLineDash([])
        ctx.lineWidth = 2
        this.polygonPath(6, radius - 7, 0)
        ctx.stroke()
        ctx.rotate(-elapsed * 3)
        this.polygonPath(4, 18, 0)
        ctx.stroke()
      }
      ctx.restore()
    }
    for (const b of run.beacons) {
      const r = BEACON_RADIUS
      const safe = b.kind === 'beacon'
      const color = safe ? '#ffca66' : '#ee92ff'
      ctx.strokeStyle = color
      ctx.fillStyle = color + '19'
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.arc(b.x, b.y, r, 0, TAU)
      ctx.fill()
      ctx.setLineDash([8, 5])
      ctx.lineDashOffset = -elapsed * 32
      ctx.stroke()
      ctx.setLineDash([])
      ctx.lineWidth = 7
      ctx.beginPath()
      ctx.arc(b.x, b.y, r - 6, -Math.PI / 2, (b.progress / CAPTURE_TIME) * TAU - Math.PI / 2)
      ctx.stroke()
      ctx.fillStyle = color
      ctx.fillText(safe ? '补给 · 强化' : '裂隙 · 异变', b.x, b.y - 42)
      ctx.save()
      ctx.translate(b.x, b.y)
      ctx.rotate(elapsed * 0.8)
      ctx.lineWidth = 2
      this.polygonPath(safe ? 6 : 4, 22, 0)
      ctx.stroke()
      this.polygonPath(4, 12, 0)
      ctx.fill()
      ctx.restore()
    }
    for (const wave of run.shockwaves) {
      ctx.save()
      ctx.translate(wave.x, wave.y)
      ctx.globalAlpha = wave.spent ? 0.24 : 1
      ctx.strokeStyle = '#ff405a66'
      ctx.lineWidth = 18
      ctx.beginPath()
      ctx.arc(0, 0, wave.radius, 0, TAU)
      ctx.stroke()
      ctx.lineWidth = 3
      ctx.strokeStyle = '#ff8a93'
      if (wave.delay > 0) {
        ctx.fillStyle = '#ff9fa9'
        ctx.fillText('震波', 0, -wave.radius - 20)
        ctx.setLineDash([12, 8])
        ctx.lineDashOffset = elapsed * 80
        ctx.beginPath()
        ctx.arc(0, 0, wave.radius + wave.delay * 84, 0, TAU)
      }
      ctx.stroke()
      ctx.restore()
    }
    for (const h of run.hazards) {
      ctx.lineWidth = 2
      ctx.strokeStyle = '#ff5266'
      ctx.fillStyle = '#ff294124'
      ctx.beginPath()
      ctx.arc(h.x, h.y, h.radius, 0, TAU)
      ctx.fill()
      ctx.stroke()
      ctx.fillStyle = '#ff33494a'
      ctx.beginPath()
      ctx.arc(h.x, h.y, h.radius * clamp(1 - h.delay, 0, 1), 0, TAU)
      ctx.fill()
    }
    for (const e of run.enemies) {
      if (e.charge <= 0.42) continue
      ctx.save()
      ctx.translate(e.x, e.y)
      ctx.rotate(e.angle)
      ctx.fillStyle = '#ff432028'
      ctx.fillRect(0, -14, 357, 28)
      ctx.strokeStyle = '#ff7055'
      ctx.lineWidth = 2
      ctx.setLineDash([12, 6])
      ctx.beginPath()
      ctx.moveTo(0, 0)
      ctx.lineTo(357, 0)
      ctx.stroke()
      ctx.restore()
    }
    ctx.restore()
  }

  private drawSkills(run: SurvivorRun) {
    const { ctx, camera, elapsed, player } = this.frame
    ctx.save()
    ctx.translate(-camera.x, -camera.y)
    ctx.lineCap = 'round'
    for (const drone of run.armory.wings) {
      ctx.save()
      ctx.translate(drone.x, drone.y)
      ctx.rotate(drone.angle)
      this.light(-7, 0, 25, '#4afcc1')
      ctx.fillStyle = '#10384b'
      ctx.strokeStyle = '#95ffca'
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.moveTo(15, 0)
      ctx.lineTo(-11, -10)
      ctx.lineTo(-5, 0)
      ctx.lineTo(-11, 10)
      ctx.closePath()
      ctx.fill()
      ctx.stroke()
      ctx.fillStyle = '#d1ffec'
      ctx.fillRect(-4, -2, 9, 4)
      ctx.restore()
    }
    if (run.armory.blades.length) {
      ctx.strokeStyle = '#bc9aff52'
      ctx.lineWidth = 1
      for (const r of run.build.evolved('blade') ? [91, 148] : [91]) {
        ctx.beginPath()
        ctx.arc(player.x, player.y, r, 0, TAU)
        ctx.stroke()
      }
      for (const b of run.armory.blades) {
        ctx.save()
        ctx.translate(b.x, b.y)
        ctx.rotate(elapsed * 9)
        if (!run.reducedEffects) this.light(0, 0, 24, '#9a72ff')
        ctx.fillStyle = '#eae2ff'
        ctx.strokeStyle = '#a476ff'
        ctx.lineWidth = 3
        ctx.beginPath()
        ctx.moveTo(-17, 5)
        ctx.lineTo(-3, -7)
        ctx.lineTo(17, -5)
        ctx.lineTo(3, 7)
        ctx.closePath()
        ctx.stroke()
        ctx.fill()
        ctx.restore()
      }
    }
    for (const pulse of run.pulses) {
      const { x, y, end, color, beam, life } = pulse
      ctx.globalAlpha = clamp(life * 4.8, 0, 1)
      ctx.strokeStyle = color
      ctx.beginPath()
      if (end) {
        ctx.moveTo(x, y)
        if (!beam) {
          for (let i = 1; i < 8; i++) {
            const wave = Math.sin(i * 26.8 + life * 28) * 10
            ctx.lineTo(x + ((end.x - x) * i) / 8 + wave, y + ((end.y - y) * i) / 8 - wave)
          }
        }
        ctx.lineTo(end.x, end.y)
        ctx.lineWidth = beam ? 17 : 5
        ctx.stroke()
        ctx.strokeStyle = '#effcff'
        ctx.lineWidth = beam ? 6 : 1.8
        ctx.stroke()
      } else {
        ctx.lineWidth = 2
        ctx.fillStyle = color + '28'
        ctx.arc(x, y, pulse.radius * (1 - life * 1.5), 0, TAU)
        ctx.fill()
        ctx.stroke()
      }
    }
    ctx.restore()
  }
  private drawPickups() {
    const { ctx, camera, width, height, reducedEffects } = this.frame
    for (const pickup of this.frame.pickups) {
      const x = pickup.x - camera.x
      const y = pickup.y - camera.y + Math.sin(pickup.phase) * 3
      if (x < -24 || y < -24 || x > width + 24 || y > height + 24) continue
      const color = pickup.kind === 'xp' ? '#5fffe0' : '#78ff8f'
      ctx.save()
      ctx.translate(x, y)
      ctx.rotate(pickup.phase * 0.35)
      if (!reducedEffects) this.light(0, 0, pickup.radius * 3, color)
      ctx.fillStyle = color
      if (pickup.kind === 'xp') {
        ctx.beginPath()
        ctx.moveTo(0, -pickup.radius)
        ctx.lineTo(pickup.radius, 0)
        ctx.lineTo(0, pickup.radius)
        ctx.lineTo(-pickup.radius, 0)
        ctx.closePath()
        ctx.fill()
      } else {
        ctx.fillRect(-2.5, -pickup.radius, 5, pickup.radius * 2)
        ctx.fillRect(-pickup.radius, -2.5, pickup.radius * 2, 5)
      }
      ctx.restore()
    }
  }

  private drawBullets() {
    const { ctx, camera, width, height, reducedEffects } = this.frame
    ctx.lineCap = 'round'
    for (const bullet of this.frame.bullets) {
      if (bullet.life <= 0) continue
      const x = bullet.x - camera.x
      const y = bullet.y - camera.y
      if (x < -40 || y < -40 || x > width + 40 || y > height + 40) continue

      const velocity = Math.hypot(bullet.vx, bullet.vy) || 1
      const trailLength = bullet.enemy ? 13 : bullet.missile ? 46 : 25
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.lineTo(x - (bullet.vx / velocity) * trailLength, y - (bullet.vy / velocity) * trailLength)
      ctx.strokeStyle = bullet.enemy ? 'rgba(255, 66, 151, .34)' : bullet.color + '77'
      ctx.lineWidth = bullet.radius * 1.05
      ctx.stroke()

      if (!reducedEffects || bullet.enemy) this.light(x, y, bullet.radius * 3, bullet.color)
      ctx.fillStyle = bullet.color
      ctx.beginPath()
      ctx.arc(x, y, bullet.radius, 0, TAU)
      ctx.fill()
      ctx.fillStyle = '#fff5ea'
      ctx.beginPath()
      ctx.arc(x, y, bullet.radius * 0.47, 0, TAU)
      ctx.fill()
    }
  }

  private drawEnemies() {
    const { camera, width, height } = this.frame
    for (const enemy of this.frame.enemies) {
      const x = enemy.x - camera.x
      const y = enemy.y - camera.y
      if (x < -100 || y < -100 || x > width + 100 || y > height + 100) continue
      this.drawEnemy(enemy, x, y)
    }
  }

  private drawEnemy(enemy: Enemy, x: number, y: number) {
    const { ctx, elapsed, reducedEffects } = this.frame
    const color = enemy.hitFlash > 0 ? '#ffffff' : enemy.frozen ? '#9bedff' : enemy.color
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(enemy.angle)
    if (!reducedEffects || enemy.elite || enemy.bossTier)
      this.light(0, 0, enemy.radius * 2, enemy.color)
    ctx.lineWidth = enemy.elite ? 3 : 2
    ctx.strokeStyle = color
    ctx.fillStyle = enemy.frozen ? '#659dff88' : '#15152b'

    if (enemy.kind === 'lancer') {
      ctx.beginPath()
      ctx.moveTo(20, 0)
      ctx.lineTo(-15, 14)
      ctx.lineTo(-7, 0)
      ctx.lineTo(-15, -14)
      ctx.closePath()
      ctx.fill()
      ctx.stroke()
      ctx.fillStyle = color
      ctx.fillRect(-3, -3, 10, 6)
    } else if (enemy.kind === 'courier') {
      this.polygonPath(6, enemy.radius, 0)
      ctx.fill()
      ctx.stroke()
      ctx.rotate(elapsed * 2)
      ctx.fillStyle = '#ffdc69'
      this.polygonPath(4, 14, 0)
      ctx.fill()
      ctx.fillStyle = '#fff'
      this.polygonPath(4, 7, 0)
      ctx.fill()
    } else if (enemy.kind === 'drone') {
      this.polygonPath(6, enemy.radius, Math.PI / 6)
      ctx.fill()
      ctx.stroke()
      ctx.fillStyle = color
      ctx.fillRect(-enemy.radius * 0.2, -3, enemy.radius * 1.25, 6)
    } else if (enemy.kind === 'brute') {
      ctx.rotate(elapsed * 0.25)
      ctx.strokeRect(
        -enemy.radius * 0.72,
        -enemy.radius * 0.72,
        enemy.radius * 1.44,
        enemy.radius * 1.44,
      )
      ctx.rotate(-elapsed * 0.5)
      ctx.strokeRect(
        -enemy.radius * 0.48,
        -enemy.radius * 0.48,
        enemy.radius * 0.96,
        enemy.radius * 0.96,
      )
      ctx.fillStyle = color
      ctx.beginPath()
      ctx.arc(0, 0, 5, 0, TAU)
      ctx.fill()
    } else if (enemy.kind === 'shooter') {
      this.polygonPath(3, enemy.radius, 0)
      ctx.fill()
      ctx.stroke()
      ctx.strokeStyle = '#f2d7ff'
      ctx.beginPath()
      ctx.arc(0, 0, enemy.radius * 0.43, 0, TAU)
      ctx.stroke()
    } else if (enemy.kind === 'splitter') {
      ctx.rotate(Math.PI / 4 + Math.sin(elapsed * 3 + enemy.orbit) * 0.14)
      ctx.strokeRect(
        -enemy.radius * 0.62,
        -enemy.radius * 0.62,
        enemy.radius * 1.24,
        enemy.radius * 1.24,
      )
      ctx.fillRect(-5, -5, 10, 10)
    } else {
      ctx.rotate(elapsed * 0.32)
      this.polygonPath(5 + enemy.bossTier, enemy.radius, 0)
      ctx.fill()
      ctx.stroke()
      ctx.rotate(-elapsed * 0.78)
      ctx.strokeStyle = '#ffb1f0'
      this.polygonPath(4 + enemy.bossTier, enemy.radius * 0.68, 0)
      ctx.stroke()
      ctx.rotate(elapsed * 0.46)
      ctx.fillStyle = '#fff'
      this.light(0, 0, enemy.radius * 0.68, enemy.color)
      ctx.beginPath()
      ctx.arc(0, 0, 11 + Math.sin(elapsed * 5) * 2, 0, TAU)
      ctx.fill()
    }

    if (enemy.elite) {
      ctx.rotate(-enemy.angle + elapsed * 0.8)
      ctx.strokeStyle = '#ffe06b'
      ctx.lineWidth = 1.5
      ctx.setLineDash([5, 7])
      ctx.beginPath()
      ctx.arc(0, 0, enemy.radius + 7, 0, TAU)
      ctx.stroke()
      ctx.setLineDash([])
    }
    ctx.restore()

    if (enemy.hp < enemy.maxHp && enemy.kind !== 'boss') {
      const width = enemy.radius * 2
      this.drawBar(
        x - width / 2,
        y - enemy.radius - 11,
        width,
        3,
        enemy.hp / enemy.maxHp,
        enemy.color,
      )
    }
  }

  private drawPlayer(run: SurvivorRun) {
    const { ctx, player: p, camera, elapsed } = this.frame
    const x = p.x - camera.x,
      y = p.y - camera.y
    ctx.save()
    ctx.translate(x, y)
    const tint = cores[run.core].color
    if (p.shield > 0 || p.dashTime > 0) {
      ctx.lineWidth = 3
      ctx.strokeStyle = tint
      ctx.fillStyle = tint + '22'
      ctx.beginPath()
      const fraction = p.dashTime ? 1 : p.shield / SHIELD
      ctx.arc(0, 0, p.dashTime ? 43 : 35, -Math.PI / 2, fraction * TAU - Math.PI / 2)
      ctx.stroke()
      ctx.fill()
    }
    if (run.core === 'blaze' && run.combo >= 10) this.light(0, 0, 72, tint)
    if (p.invulnerable > 0 || p.overdrive > 0 || p.dashTimer === 0) {
      ctx.lineWidth = p.invulnerable > 0 ? 3 : 1.5
      ctx.strokeStyle = p.overdrive ? '#ffbd5a' : p.invulnerable ? '#fff' : '#76e8ff8a'
      ctx.beginPath()
      ctx.arc(0, 0, 29 + Math.sin(elapsed * 5) * 1.4, 0, TAU)
      ctx.stroke()
    }
    this.light(0, 0, 40, '#59c9ff')
    ctx.rotate(p.angle)
    this.light(-19, 0, 18, '#ff7c2d')
    for (const side of [-1, 1]) {
      ctx.save()
      ctx.scale(1, side)

      ctx.fillStyle = '#ffb44c'
      ctx.beginPath()
      ctx.moveTo(-9, 2)
      ctx.lineTo(-32 - Math.sin(elapsed * 42) * 6, 5)
      ctx.lineTo(-10, 9)
      ctx.fill()
      ctx.fillStyle = side > 0 ? '#a5c7df' : '#f5fcff'
      ctx.beginPath()
      ctx.moveTo(25, 0)
      ctx.lineTo(5, 7)
      ctx.lineTo(-13, 20)
      ctx.lineTo(-17, 18)
      ctx.lineTo(-10, 9)
      ctx.lineTo(-14, 1)
      ctx.lineTo(-9, 0)
      ctx.fill()
      ctx.fillStyle = tint
      ctx.beginPath()
      ctx.moveTo(-12, 10)
      ctx.lineTo(1, 7)
      ctx.lineTo(-15, 16)
      ctx.fill()
      ctx.restore()
    }
    ctx.fillStyle = '#10305b'
    ctx.beginPath()
    ctx.ellipse(5, 0, 8, 3.2, 0, 0, TAU)
    ctx.fill()
    ctx.fillStyle = tint
    ctx.fillRect(4, -2, 5, 2)
    ctx.restore()
  }

  private drawParticles() {
    const { ctx, camera, width, height, reducedEffects } = this.frame
    if (!reducedEffects) ctx.globalCompositeOperation = 'lighter'
    for (const particle of this.frame.particles) {
      const x = particle.x - camera.x
      const y = particle.y - camera.y
      if (x < -20 || y < -20 || x > width + 20 || y > height + 20) continue
      const alpha = clamp(particle.life / particle.maxLife, 0, 1)
      ctx.globalAlpha = alpha
      ctx.fillStyle = particle.color
      const size = particle.size * (0.4 + alpha * 0.6)
      ctx.fillRect(x - size, y - size, 2 * size, 2 * size)
    }
    ctx.globalAlpha = 1
    ctx.globalCompositeOperation = 'source-over'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    for (const text of this.frame.texts) {
      ctx.globalAlpha = clamp(text.life * 2, 0, 1)
      ctx.fillStyle = text.color
      ctx.font = `700 ${text.size}px Inter, system-ui, sans-serif`
      ctx.fillText(text.text, text.x - camera.x, text.y - camera.y)
    }
    ctx.globalAlpha = 1
  }

  private polygonPath(sides: number, radius: number, offset: number) {
    const { ctx } = this.frame
    ctx.beginPath()
    for (let index = 0; index < sides; index++) {
      const angle = offset + (index / sides) * TAU
      const x = Math.cos(angle) * radius
      const y = Math.sin(angle) * radius
      if (index === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    }
    ctx.closePath()
  }

  private drawBar(
    x: number,
    y: number,
    width: number,
    height: number,
    ratio: number,
    color: string,
  ) {
    const { ctx } = this.frame
    ctx.fillStyle = 'rgba(0, 0, 0, .55)'
    ctx.fillRect(x, y, width, height)
    ctx.fillStyle = color
    ctx.fillRect(x, y, width * clamp(ratio, 0, 1), height)
  }
}
