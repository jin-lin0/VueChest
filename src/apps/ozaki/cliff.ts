import * as THREE from 'three'
import { airborne, vapor } from './atmosphere'
import { hash } from './environment'
import { batch } from './equipment'
import { sleeve } from './paddler'
import { climbingArm } from './climber'
import { bedrock, crags, mesh, patch, type SetPiece, type View } from './outdoors'
import { chalkDust, contact, rim, rimDepth, rockFace } from './rockFace'
import { clamp, gripX, holds, lockOff, mantleTime, riskLines, summit } from './routes'

export function climbing(ctx: SetPiece): View {
  const { scene,camera } = ctx
  const cloth = sleeve(ctx.maps.rubber,true)
  const arms = [climbingArm(ctx,-1,cloth),climbingArm(ctx,1,cloth)]
  const crop = rockFace(ctx)
  const chalk = chalkDust(ctx)
  const light = new THREE.DirectionalLight(0xffdfb7,2.2)
  light.position.set(-1,.68,.59)
  scene.add(light)
  const marker = batch()
  for (const s of [-1,1]) {
    marker.cord([[s*.19,.073,.014],[s*.23,.073,0],[s*.23,.031,0]],.01,0xffb418)
    marker.cord([[s*.19,-.073,.014],[s*.23,-.073,0],[s*.23,-.031,0]],.01,0xffb418)
  }
  const guide = marker.mesh(new THREE.MeshBasicMaterial({vertexColors:true}))
  guide.name = 'next-hold'
  scene.add(guide)
  const smooth = THREE.MathUtils.smoothstep
  const distant = bedrock(ctx,'alpine',42)
  for (const side of [-1,1]) mesh(scene,patch(76,88,(p,c,r) => {
    const x = side*(10+c*3)
    const z = r*3+32
    const ravine = smooth(Math.abs(x),10,68)
    p.set(x,crags(x*.017,z*.017)*127-65-z*.09-63*(1-ravine),-z)
  }),distant)
  vapor(ctx,24,.59,0xd2e3ee,(i,p,size) => {
    p.set((hash(i+571)-.5)*260,-12+hash(i+53)*29,-hash(i+79)*225-41)
    size.set(145,33)
  })
  const motes = airborne(ctx,'dust')
  const aim = holds.map(hold => {
    const alt = riskLines[6].find(mark => mark.at === hold.at)
    return gripX(alt ? (hold.x+alt.x)/2 : hold.x)
  })
  const target = new THREE.Vector3(), shoulder = new THREE.Vector3(), rockPoint = new THREE.Vector3()
  const mix = THREE.MathUtils.lerp
  let topTime: number | undefined
  const look = new THREE.Vector3()
  return (run,time,intro,reduced) => {
    const { passed:n, meters:d, lean, jumping } = run
    const next = holds[n]
    if (run.phase!=='won') topTime = undefined
    else topTime ??= time
    const age = topTime===undefined || reduced ? 0 : time-topTime
    const mantle = smooth(age,.16,1.66)
    const over = smooth(age,.53,mantleTime)
    const x = gripX(run.x)
    const previous = Math.max(0,n-1)
    // 新的抓点先锁住手，身体随后上提。镜头跟随同一段重心转移，不在抓住的那帧切换朝向。
    const lift = n ? smooth(d-previous,0,1) : 1
    const rise = run.y*(jumping ? 1 : 1-lift)
    const flight = smooth(rise,0,.425)
    // 锁臂时用支撑手把重心拉近岩面，另一只手上探。接住下一点后随肌肉放松卸力。
    const load = run.effort
    const base = summit(previous+lift*(n-previous)) + rise*.59 + .066*load
    const anchor = gripX(mix(run.previousAnchor,run.anchor,lift))
    const focus = mix(aim[previous],aim[n] ?? x,lift)
    const shift = .013*Math.sin(time*2.66)*(reduced ? 0 : 1)
    const narrow = clamp(1-camera.aspect,0,.75)
    const follow = mix(x*.65+anchor*.35,gripX(run.anchor),mantle)
    const approach = 1.11+narrow*1.15
    const bob = reduced ? 0 : Math.sin(lift*Math.PI)
    camera.position.set(follow+(intro*.62-.062*lean)*(1-narrow)*(1-mantle),
      base+.017+shift-.036*bob+1.03*mantle+.72*over,
      mix(approach+intro*.89-.074*bob-.045*load,-.91,over))
    look.set(follow*.6+focus*.4,base+.344+narrow*1.58,.12).sub(camera.position).normalize()
    look.lerp(rockPoint.set(.26,-.19,-1),smooth(age,.08,1.38))
    camera.lookAt(look.add(camera.position))
    if (!reduced) camera.rotateZ(-.043*lean*(1-mantle))
    guide.visible = !!next && (!n || d-previous>.55)
    if (next) {
      contact(guide.position,n+1,next.x)
      if (jumping) {
        const alt = riskLines[6].find(mark => mark.at===n+1)!
        guide.position.lerp(contact(rockPoint,n+1,alt.x),flight)
      }
      guide.position.y += .034
      guide.scale.setScalar((1+shift)*(n ? smooth(d-previous,.55,.75) : 1))
      guide.scale.x *= 1-.48*flight-.45*load
    }
    const reach = n ? smooth(d-previous,.10,1) : 1
    const close = n ? smooth(d-previous,0,lockOff.grip) : 1
    const cross = run.y>0 ? 0 : smooth((n%2 ? 1 : -1)*(run.previousAnchor-run.anchor),.1,.38)
    const tuck = cross*smooth(d-previous,0,.39)*(1-smooth(d-previous,.39,.76))
    const turn = cross*smooth(d-previous,0,.20)*(1-smooth(d-previous,.48,.95))
    // 飞抓后旧支点已经松开，落稳时空手沿着身体一侧上提，不再折返去摸上一块岩台。
    const release = jumping ? reach : mix(reach,1,smooth(run.y,0,.425))
    for (let i=0;i<arms.length;i++) {
      const side=i*2-1
      const free = i!==n%2
      const grip = free ? 1-release : close*(jumping ? 1-flight : 1)
      const reaching = free===jumping
      target.set(x+(.104+.032*flight)*side,base+.272+shift+.057*load,.59-.073*load)
      target.y -= flight*(reaching ? .042 : .18)
      target.z -= flight*(reaching ? .065 : .037)
      contact(rockPoint,free ? previous : n,free ? run.previousAnchor : run.anchor)
      target.lerp(rockPoint,grip)
      // 手指先越过岩脊再向下扣紧，松开时沿原弧线抬起。
      target.y += (.228+.65*grip**8)*grip*(1-grip)
      // 交叉换手时，先将下方手腕从支撑肘下撤出，再沿靠近身体的一侧上抬。
      if (free) {
        const clear = 4*grip*(1-grip)
        target.x += side*(.018-.252*cross)*clear
        target.z += (.162+.03*cross)*clear
        target.y += .157*cross*clear
      }
      // 先用空手撑住崖口，再松开最后一处抓点。双掌承重后把身体推过崖沿。
      const plant = free ? smooth(age,0,.46) : smooth(age,.39,.91)
      const push = smooth(age,1.16,1.67)
      const pad = gripX(run.anchor)+side*.204
      if (plant) {
        target.lerp(rockPoint.set(pad,rim+.0635,rimDepth(pad)+.007),plant)
        target.y += (.19+.49*Number(!free))*plant*(1-plant) + push*.16
        target.z += .64*plant*(1-plant)-push*.39
      }
      shoulder.set(follow+side*.179,base-.305+mantle*.792+over*.37,.71-over*.87-.058*load)
      arms[i](shoulder,target,grip,plant,tuck,free,turn)
    }
    chalk(n,run.anchor,d-previous,reduced)
    crop()
    motes.value = reduced ? 0 : .76
  }
}
