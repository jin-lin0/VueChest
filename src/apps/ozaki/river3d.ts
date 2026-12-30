import * as THREE from 'three'
import { clamp, rapids, riverCenter, Run, standingWave } from './course'
import { disposeScene, StageMaps, sunDirection, terrainMaps } from './environment'
import { createLandscape } from './landscape'
import { ActionLens } from './lens'
import type { RunPose } from './motion'
import { Raft } from './raft'
import { crown, reefs } from './reefs'
import { RiverReflection } from './reflection'
import { createRiver, swell } from './river'
import { createSpray } from './spray'
import { OutdoorScene } from './outdoorScene'
import type { Stage } from './routes'
import athleteUrl from './assets/athlete.glb?url'

export class RiverScene {
  readonly scene = new THREE.Scene()
  readonly sunDirection = sunDirection
  readonly camera = new THREE.PerspectiveCamera(68, 1, 0.056, 260)
  readonly raft: Raft
  readonly reflection: RiverReflection
  private readonly sun = new THREE.DirectionalLight(0xffdfb2, 3.05)
  private readonly clock = { value: 0 }
  private readonly support = new THREE.Vector3()
  private readonly landscape
  private readonly river
  private readonly spray

  constructor(readonly maps: StageMaps, lowPower = false) {
    const textures = terrainMaps(maps.load)
    this.sun.position.copy(sunDirection)
    const fill = new THREE.DirectionalLight(0xe1f2ff, 1.18)
    fill.position.set(-0.46, 0.84, 0.44)
    this.scene.add(this.sun, fill, new THREE.HemisphereLight(0xdcecff, 0x5d9392, 1.78))
    this.landscape = createLandscape(this.scene, textures, this.clock, lowPower)
    this.reflection = new RiverReflection(this.scene, lowPower)
    // 水面倒影只需要整株剪影。近岸枝条只按主镜头裁剪和绘制。
    this.scene.add(this.landscape.detail)
    this.raft = new Raft(textures.rubber, lowPower)
    this.river = createRiver(this.scene, textures, this.clock, this.landscape.light, this.reflection, this.raft.blade)
    this.scene.add(this.raft.root)
    this.spray = createSpray(this.scene, this.raft.root, this.clock, this.landscape.light, this.raft.blade)
  }

  // 先按岩面与艇底的接近程度抬起接触侧，再用最终姿态下的气囊和艇底求净空。
  private rockContact(x: number, d: number, sin: number, cos: number) {
    const { root: boat, supports } = this.raft
    for (const rock of reefs) {
      const ahead = rock.at - d
      if (ahead > 7) break
      if (ahead < -7) continue
      const across = x - rock.center + ahead * rock.slope
      if (Math.abs(across) > rock.radius + 2) continue
      const inverse = 1 / (rock.radius * rock.radius)
      let peak = -Infinity
      for (const p of supports) {
        const along = p.x * sin - p.z * cos
        const dx = across + p.x * cos + p.z * sin - along * rock.slope
        const dz = (ahead - along) * 0.85
        peak = Math.max(peak, rock.radius * crown((dx * dx + dz * dz) * inverse) - p.y)
      }
      const weight = THREE.MathUtils.smoothstep(peak, -0.25, 0.52)
      const afloat = 1 - weight
      const pitch = boat.rotation.x * afloat + weight * (ahead * cos + (x - rock.center) * sin) * 0.065
      const roll = boat.rotation.z * afloat + weight * (ahead * sin - (x - rock.center) * cos) * 0.085
      boat.rotation.set(pitch, boat.rotation.y, roll, 'YXZ')
      const heave = boat.position.y * afloat
      let height = heave
      for (const p of supports) {
        const v = this.support.copy(p).applyQuaternion(boat.quaternion)
        const dx = across + v.x + v.z * rock.slope
        const dz = (ahead + v.z) * 0.85
        height = Math.max(height, rock.radius * crown((dx * dx + dz * dz) * inverse) - v.y + 0.014)
      }
      boat.position.y = height
      // 视点只随岩冠和接触深度升高，避免把浪谷里的艇底补偿变成镜头反弹。
      return Math.max(0, peak - 0.18 * weight)
    }
    return 0
  }

  update(run: RunPose, time: number, intro: number, reducedMotion: boolean, pixels: number) {
    this.clock.value = time
    const d = run.meters
    const x = riverCenter(d) + run.x
    const current = rapids(d)
    const steer = clamp(run.drift / 9, -1, 1)
    const impact = THREE.MathUtils.smoothstep(run.immunity, 1.26, 1.58) *
      (1 - THREE.MathUtils.smoothstep(run.immunity, 1.58, 1.65))
    const yaw = -Math.atan((riverCenter(d + 18) - riverCenter(d)) / 18)
    const heading = yaw - steer * 0.12 - run.lean * 0.089
    // 沿艇身两侧取浮力支点，斜穿浪头时自然产生俯仰和横摇。
    const sin = Math.sin(heading)
    const cos = Math.cos(heading)
    const left = x - 0.49 * cos
    const right = x + 0.49 * cos
    const foreLeft = swell(left - sin, d + cos - 0.49 * sin, time)
    const foreRight = swell(right - sin, d + cos + 0.49 * sin, time)
    const aftLeft = swell(left + sin, d - cos - 0.49 * sin, time)
    const aftRight = swell(right + sin, d - cos + 0.49 * sin, time)
    // 短浪只抬起部分艇底。用首尾两端和中部的排水量平均，避免整艇跟着一个尖峰翻转。
    const bow = swell(x - 1.67*sin,d + 1.67*cos,time)
    const stern = swell(x + 1.58*sin,d - 1.58*cos,time)
    const water = (foreLeft + foreRight + aftLeft + aftRight + 2*swell(x,d,time) + bow + stern) / 8
    const gradient = (foreLeft + foreRight - aftLeft - aftRight + bow - stern) / 7.25
    const trim = .41*Math.tanh(gradient/.41)
    // 浪脊离水时从浮力支点切换到弹道，落水后重新压入波面。
    const flight = THREE.MathUtils.smoothstep(run.pitch, 0, 1)
    const heave = THREE.MathUtils.lerp(water, Math.max(run.y, water), flight)
    const entry = THREE.MathUtils.smoothstep(run.cooldown,0,.45)
    const airborne = flight * THREE.MathUtils.smoothstep(run.y, 0, .62)
    const pitch = THREE.MathUtils.lerp(trim,
      Math.atan2(run.vertical,run.speed),airborne) + .05 * impact - .054 * entry
    const roll = (foreRight + aftRight - foreLeft - aftLeft) * 0.19 * (1-airborne) - steer * 0.075
    const boat = this.raft.root
    boat.position.set(x, heave, -d)
    boat.rotation.set(pitch, heading, roll, 'YXZ')
    const lift = this.rockContact(x, d, sin, cos)
    this.raft.update(run, reducedMotion, time)

    const camera = this.camera
    const portrait = clamp(1.2 - camera.aspect, 0, 0.9)
    const reveal = intro * THREE.MathUtils.smoothstep(camera.aspect, .92, 1.7)
    const motion = reducedMotion ? 0 : 1
    const eye = 0.235 + intro * 0.55
    const shake = impact * Math.sin(run.seconds * 34) * motion
    // 腾空时视点随座舱平移。减少动态效果只滤掉波动，仍要避开上升的艇首。
    const crest = reducedMotion ? .12+.76*Math.max(0,standingWave(x,d+1.7),standingWave(x,d),standingWave(x,d-1.7)) : 0
    const rise = reducedMotion ? crest + Math.max(0,run.y-crest)*flight : heave * (.79+.08*flight)
    const height = 1.30 + intro * 0.16 + lift + rise + shake * .049
    camera.position.set(x + Math.sin(yaw) * eye - reveal * 0.18, height, -d + Math.cos(yaw) * eye)
    camera.rotation.set(
      -0.092 - portrait * 0.028 - reveal * .065 + (reducedMotion ? .042 : boat.rotation.x * .32),
      yaw - steer * 0.098 + reveal * .32,
      motion * (-steer * 0.0245 + boat.rotation.z * 0.22 + shake * 0.019), 'YXZ',
    )
    const fov = 67 + portrait * 28 + motion * (Math.max(0, run.speed - 11) * 0.31 + current * 1.3)
    if (camera.fov !== fov) {
      camera.fov = fov
      camera.updateProjectionMatrix()
    }
    this.sun.intensity = 3.05 * this.landscape.light.sample(x, d, boat.position.y + 0.45)
    this.landscape.update(camera, d)
    this.river(run, boat)
    this.spray(run, pixels, reducedMotion)
  }

  dispose() {
    this.maps.dispose()
    this.reflection.target.dispose()
    disposeScene(this.scene, [this.landscape.light.texture])
  }
}

// 用实际动画帧间隔评估压力。GPU 异步绘制时，render() 的返回时间并不代表帧耗。
export class RenderScale {
  value = 1
  private samples = 0
  private elapsed = 0
  private stable = 0

  sample(seconds: number) {
    if (seconds <= 0) {
      this.samples = this.elapsed = this.stable = 0
      return false
    }
    this.elapsed += Math.min(seconds, 0.075)
    if (++this.samples < 45) return false
    const ms = this.elapsed * 1000 / this.samples
    this.samples = this.elapsed = 0
    const previous = this.value
    this.stable = ms < 17.6 ? this.stable + 1 : 0
    if (ms > 21) this.value = Math.max(0.64, previous - 0.12)
    if (this.stable >= 4) {
      this.value = Math.min(1, previous + 0.06)
      this.stable = 0
    }
    return this.value !== previous
  }
}

export class River3DRenderer {
  private readonly renderer: THREE.WebGLRenderer
  private world?: RiverScene | OutdoorScene
  private stage?: Stage
  private model?: THREE.Group
  private readonly scale = new RenderScale()
  private readonly lens?: ActionLens
  private readonly lowPower: boolean
  private disposed = false

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.lowPower = window.matchMedia('(any-pointer: coarse)').matches ||
      (navigator.hardwareConcurrency > 0 && navigator.hardwareConcurrency <= 4)
    this.renderer = new THREE.WebGLRenderer({
      canvas, antialias: !this.lowPower, stencil: false, powerPreference: 'high-performance',
    })
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.02
    if (!this.lowPower && this.renderer.extensions.has('EXT_color_buffer_float')) this.lens = new ActionLens()
  }

  // 关卡间装载并预编译。比赛时不解析模型、不切换场景，也不为贴图加载补帧。
  async prepareStage(stage: Stage, reducedMotion = false, opening: RunPose = new Run(stage)) {
    if (this.disposed || this.stage === stage) return
    if (stage !== 0 && stage !== 6 && !this.model) {
      const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js')
      if (this.disposed) return
      this.model = (await new GLTFLoader().loadAsync(athleteUrl)).scene
      if (this.disposed) return
    }
    const maps = new StageMaps(this.world?.maps)
    const world = stage === 0 ? new RiverScene(maps, this.lowPower)
      : new OutdoorScene(stage, this.lowPower, maps, this.model)
    this.world?.dispose()
    this.renderer.renderLists.dispose()
    this.world = world
    this.stage = stage
    this.scale.sample(0)
    this.resize()
    const renderer = this.renderer
    const current = () => !this.disposed && world === this.world
    // 预编译与实际渲染的输出色域一致。让首帧前的查询和上传错开。
    this.lens?.prepare(renderer)
    if (this.lens) renderer.setRenderTarget(this.lens.frame)
    renderer.compile(world.scene,world.camera)
    renderer.setRenderTarget(null)
    const gl = renderer.getContext() as WebGL2RenderingContext
    const parallel = gl.getExtension('KHR_parallel_shader_compile')
    await maps.upload(renderer,current)
    let start = performance.now()
    for (const program of renderer.info.programs ?? []) {
      // 上下文丢失或退出时立即终止轮询，避免异步编译继续查询已释放的材质。
      while (current() && !gl.isContextLost() && parallel &&
          !gl.getProgramParameter(program.program as WebGLProgram,parallel.COMPLETION_STATUS_KHR)) {
        await new Promise(resolve => setTimeout(resolve,8))
      }
      if (!current() || gl.isContextLost()) return
      program.getUniforms()
      if (performance.now()-start > 6) {
        await new Promise(resolve => setTimeout(resolve,0))
        start = performance.now()
      }
    }
    if (!current() || gl.isContextLost()) return
    // compile 不会执行阴影、反射和后期通道，也不会上传首次绘制用到的顶点缓冲。
    // 先提交完整的准备画面，再异步查询 GPU 进度，等待期间主线程可以响应返回操作。
    this.render(opening,0,1,reducedMotion,0)
    const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0)
    if (!fence) return
    try {
      gl.flush()
      while (current() && !gl.isContextLost() && gl.clientWaitSync(fence,0,0)===gl.TIMEOUT_EXPIRED) {
        await new Promise(resolve=>setTimeout(resolve,8))
      }
    } finally {
      if (current() && !gl.isContextLost()) gl.deleteSync(fence)
    }
  }

  resize() {
    if (this.disposed || !this.world) return
    const width = this.canvas.clientWidth
    const height = this.canvas.clientHeight
    if (!width || !height) return
    const pixelLimit = this.lowPower ? 780_000 : 1_550_000
    const ratio = Math.min(window.devicePixelRatio || 1, this.lowPower ? 1 : 1.25, Math.sqrt(pixelLimit / (width * height)))
    this.world.camera.aspect = width / height
    this.world.camera.updateProjectionMatrix()
    this.renderer.setDrawingBufferSize(width, height, ratio * this.scale.value)
    this.lens?.resize(this.canvas.width,this.canvas.height)
  }

  render(run: RunPose, time: number, intro: number, reducedMotion: boolean, delta: number) {
    if (this.disposed || !this.world || run.stage !== this.stage) return
    if (run.phase === 'running' && this.scale.sample(delta)) this.resize()
    this.world.update(run, time, intro, reducedMotion, this.canvas.height)
    if (this.world instanceof OutdoorScene) this.world.renderShadow(this.renderer)
    if (this.world instanceof RiverScene && this.world.reflection.update(this.world.camera, time, delta === 0)) {
      this.world.reflection.render(this.renderer, this.world.scene)
    }
    if (this.lens) this.lens.render(this.renderer,this.world.scene,this.world.camera,
      this.world.sunDirection,run,time,reducedMotion)
    else this.renderer.render(this.world.scene, this.world.camera)
  }

  dispose() {
    if (this.disposed) return
    this.disposed = true
    this.world?.dispose()
    this.lens?.dispose()
    this.model = undefined
    this.renderer.dispose()
    // 八项共用一块独占画布。退出时一并释放 Three.js 内部查找表和绘图缓冲。
    if (!this.renderer.getContext().isContextLost()) this.renderer.forceContextLoss()
  }
}
