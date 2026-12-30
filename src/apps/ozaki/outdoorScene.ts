import * as THREE from 'three'
import { arches, hitsArch } from './arches'
import { climbing } from './cliff'
import { freefall } from './descent'
import { disposeScene, terrainMaps, type StageMaps } from './environment'
import { slalom, wingsuit } from './highlands'
import type { RunPose } from './motion'
import { plunge, surfing } from './ocean'
import { createOutdoors, type SetPiece, type View } from './outdoors'
import { clamp, riskLines, shaftRadius, shaftX, shaftY, stages, wingCenter, wingFloor, wingGrade, wingWall, type Stage } from './routes'
import { AthleteShadow } from './shadow'

const build = { 1: freefall, 2: freefall, 3: surfing, 4: wingsuit, 5: slalom, 6: climbing, 7: plunge }

// 开场取景的放大倍率和主体在画面中的高度（自上而下）。跳伞下方留出第一道环。
const openings = {
  1: { zoom: 1.76, height: .46 },
  2: { zoom: 1.62, height: .43 },
  3: { zoom: 1.38, height: .57 },
  4: { zoom: 1.8, height: .59 },
  5: { zoom: 1.85, height: .54 },
  6: { zoom: 1.46, height: .47 },
  7: { zoom: 1.52, height: .52 },
}

export class OutdoorScene {
  readonly camera: THREE.PerspectiveCamera
  readonly scene: THREE.Scene
  private readonly ctx: SetPiece
  private readonly view: View
  private readonly aim = new THREE.Vector3()
  private readonly subject = new THREE.Vector3()
  private readonly inverse = new THREE.Quaternion()
  private readonly shadow: AthleteShadow
  private readonly focus: THREE.Object3D

  constructor(stage: Exclude<Stage, 0>, lowPower: boolean, readonly maps: StageMaps, model?: THREE.Group) {
    const load = maps.load
    this.ctx = createOutdoors(stage, terrainMaps(load), load, lowPower)
    this.ctx.model = model
    this.scene = this.ctx.scene
    this.camera = this.ctx.camera
    this.shadow = new AthleteShadow(this.ctx)
    this.view = build[stage](this.ctx)
    this.focus = this.scene.getObjectByName(stage === 6 ? 'right-glove' : 'athlete')!
    this.focus.traverse(o => {
      if (o instanceof THREE.Mesh) o.layers.enable(2)
    })
    this.focus.parent?.layers.enable(2)
    if (stage === 5) {
      this.scene.getObjectByName('left-ski')!.layers.enable(2)
      this.scene.getObjectByName('right-ski')!.layers.enable(2)
    }
  }

  get sunDirection(): THREE.Vector3 { return this.ctx.uniforms.uSun.value }

  renderShadow(renderer: THREE.WebGLRenderer) {
    this.shadow.render(renderer,this.focus)
  }

  update(run: RunPose, time: number, intro: number, reduced: boolean, pixels: number) {
    this.ctx.uniforms.uTime.value = time
    this.ctx.uniforms.uPixels.value = pixels
    const portrait = clamp(1.12-this.camera.aspect,0,.84)
    const base = [0,77,79,73,74,71,75,76][run.stage]
    let change = reduced ? 0 : Math.min(4,run.speed*.11)
    if (!reduced && (run.stage === 1 || run.stage === 2)) {
      // 伞绳受力时拉开取景，滑降稳定后恢复。与开伞进度同步，暂停和回放无需额外时钟。
      change += 4.8*Math.sin(run.pitch*Math.PI)**2+4.1*run.riser
    }
    if (!reduced && run.stage === 4) change += 3.2*Math.max(0,-run.pitch)
    if (!reduced && run.stage === 5) change -= 2.2*run.pitch
    if (!reduced && run.stage === 3) {
      // 高速时徐徐拉开视野，减少动态效果时保持固定视角。
      change += 6.3*THREE.MathUtils.smoothstep(run.speed, 12, 21)
    }
    const fov = base + portrait*31 + change
    // 插值帧的小幅变焦也要生效，避免缓慢加速时视野分级跳动。
    if (this.camera.view?.enabled) {
      this.camera.fov = fov
      this.camera.clearViewOffset()
    } else if (this.camera.fov !== fov) {
      this.camera.fov = fov
      this.camera.updateProjectionMatrix()
    }
    this.view(run,time,intro,reduced)
    if (run.stage === 1 || run.stage === 2 || run.stage === 4 || run.stage === 7) this.frameRings(run)
    if (intro > 0 && run.stage !== 0) this.frameOpening(run.stage, intro)
    this.ctx.scenery.update(this.camera)
  }

  // 在跟拍构图上平移取景框，横屏给左侧标题留白，竖屏把人物放在标题和操作之间。
  // 不动机位与视线，开赛时还原完整视锥，穿环预判和碰撞检测始终使用原始机位。
  private frameOpening(stage: Exclude<Stage, 0>, intro: number) {
    const { camera, subject } = this
    const { zoom, height } = openings[stage]
    const aspect = camera.aspect
    const wide = aspect > 1
    const blend = THREE.MathUtils.smoothstep(intro, 0, 1)
    // 竖屏跳水的落点在跳台左侧，放大时保留入水方向。
    const magnification = !wide && stage === 7 ? 1.18 : zoom
    const size = 1 / (1 + (magnification - 1) * blend)
    camera.updateMatrixWorld()
    this.focus.getWorldPosition(subject).project(camera)
    const x = .5 * subject.x - size * (wide ? .19 : 0)
    const y = -.5 * subject.y - size * ((wide ? height : .54) - .5)
    const inset = (1 - size) / 2
    camera.setViewOffset(aspect, 1, (inset + x * blend) * aspect, inset + y * blend, size * aspect, size)
  }

  // 以穿环平面上的预计偏差构图。沿视轴拉开跟拍距离，再平移到人物和环心都能看见的位置。
  private frameRings(run: RunPose) {
    const { camera, aim, inverse, subject } = this
    const chapter = stages[run.stage]
    const flight = run.stage === 4
    const span = run.stage === 2 ? 32 : run.stage === 7 ? 24 : 64
    const smooth = THREE.MathUtils.smoothstep
    if (flight) {
      // 峡谷转弯时给下一主环留出水平视野。
      inverse.copy(camera.quaternion).invert()
      const margin = Math.atan(.86 / camera.projectionMatrix.elements[0])
      for (const mark of chapter.marks) {
        const d = mark.at-run.meters
        if (d < -36 || d > 200) continue
        aim.set(mark.x,mark.y,-mark.at).sub(camera.position).applyQuaternion(inverse)
        const angle = Math.atan2(aim.x,Math.max(20,-aim.z))
        const pan = angle-clamp(angle,-margin,margin)
        camera.rotateY(-clamp(pan,-.21,.21)*smooth(d,-36,0)*(1-smooth(d,172,200)))
      }
    }
    inverse.copy(camera.quaternion).invert()
    if (flight) subject.set(run.x,run.y,-run.meters)
    else subject.set(run.x,chapter.length-run.meters+.98,-run.y)
    subject.sub(camera.position).applyQuaternion(inverse)
    const w = 1/camera.projectionMatrix.elements[0], h = 1/camera.projectionMatrix.elements[5]
    let back = 0, right = 0, up = 0
    for (let i = 0; i < 2; i++) {
      const marks = i === 0 ? riskLines[run.stage] : chapter.marks
      for (const mark of marks) {
        const d = mark.at-run.meters
        if (d < -span*.56 || d > span) continue
        // 只预判短时横移。把谷底坡度从下沉速度中扣除，避免跟着远处的低环急俯冲。
        const predict = clamp(d / Math.max(16,run.speed),-.45,.45)
        const dx = mark.x-run.x-predict*run.drift
        const dy = mark.y-run.y+(flight ? d*wingGrade : 0)-predict*(flight ? run.vertical+wingGrade*run.speed : run.vertical)
        const miss = Math.hypot(dx,dy)
        const reach = mark.radius*1.24 + .28*Math.abs(d)
        const interest = marks === chapter.marks || run.stage === 7 ? 1 : 1-smooth(miss,reach,reach+mark.radius)
        if (interest <= 0) continue
        const weight = interest*smooth(d,-span*.56,0)*(1-smooth(d,span*.28,span))
        const depth = d>0 ? d*d/(span*.7+d) : 0
        if (flight) aim.set(run.x+dx,run.y+dy-wingGrade*depth,-run.meters-depth)
        else aim.set(run.x+dx,chapter.length-run.meters-depth,-run.y-dy)
        aim.sub(camera.position).applyQuaternion(inverse)
        // 在相机坐标系中求视锥刚好容纳二者所需的后移量。人物留在内侧，环心可接近外缘。
        const rx = (flight ? .9 : .84)*w, ry = (flight ? .90 : .8)*h
        const extra = clamp(Math.max(
          (Math.abs(aim.x-subject.x)+rx*aim.z+.59*w*subject.z)/(rx+.59*w),
          (Math.abs(aim.y-subject.y)+ry*aim.z+.65*h*subject.z)/(ry+.65*h),
          (Math.abs(aim.x)+rx*aim.z-.85)/(rx+.43), (Math.abs(aim.y)+ry*aim.z-1)/(ry+.5),
        ),0,flight ? 19 : 8)
        const x = Math.sign(aim.x)*Math.max(0,Math.abs(aim.x)-(extra-aim.z)*rx)
        const y = Math.sign(aim.y)*Math.max(0,Math.abs(aim.y)-(extra-aim.z)*ry)
        back += weight*extra
        right += weight*clamp(x,-extra*.72-1.1,extra*.72+1.1)
        up += weight*clamp(y,-extra*.78-1.4,extra*.78+1.4)
      }
    }
    const eye = camera.position
    eye.add(aim.set(right,up,back).applyQuaternion(camera.quaternion))
    // 偏离路线时机位也必须留在峡谷或洞口内，按移动后的实际位置求净空。
    if (flight) {
      const center = wingCenter(-eye.z)
      eye.y = Math.max(eye.y,wingFloor(-eye.z)+1.4)
      const clearance = wingWall(-eye.z,eye.y-wingFloor(-eye.z),Math.sign(eye.x-center))-.76
      eye.x = clamp(eye.x,center-clearance,center+clearance)
      // 擦过岩窗边沿时收近机位，防止追踪镜头从岩层另一侧看向运动员。
      for (const mark of arches) {
        if (mark.at > run.meters+11 || mark.at < -eye.z-11) continue
        subject.set(run.x,run.y,-run.meters)
        const steps = Math.ceil(subject.distanceTo(eye)/.45)
        for (let j=1; j<=steps; j++) {
          aim.lerpVectors(subject,eye,j/steps)
          if (!hitsArch(mark,aim.x,aim.y,-aim.z,.55)) continue
          eye.lerp(subject,1-(j-1)/steps)
          break
        }
      }
    } else if (run.stage === 2) {
      const d = chapter.length-eye.y
      const x = shaftX(d), y = shaftY(d)
      const dx = eye.x-x, dy = -eye.z-y
      const radius = shaftRadius(d,Math.atan2(dy,dx))-.8
      const scale = Math.min(1,radius/Math.max(.001,Math.hypot(dx,dy)))
      eye.set(x+dx*scale,eye.y,-y-dy*scale)
    }
  }

  dispose() {
    this.maps.dispose()
    this.shadow.dispose()
    disposeScene(this.scene, this.ctx.generated)
    this.ctx.generated.length = 0
  }
}
