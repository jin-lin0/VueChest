import * as THREE from 'three'
import { batch, gearMaterial, loft } from './equipment'
import { outputColor } from './environment'
import { air, mesh, patch, type SetPiece } from './outdoors'
import type { RunPose } from './motion'
import { barrelRoll, stages } from './routes'
import { poleLength, type skiContact } from './skiContact'
import { clearPost } from './skiGates'
import { rig } from './suit'
import { canopy } from './canopy'
import { brakePull } from './parachute'
import { harness } from './harness'
import { wingFabric } from './wingFabric'
import { railRoll, railWrist, surfGrip } from './surfGrip'

const ember = 0xe73b0b, amber = 0xffa716, ivory = 0xeee9d8
const suit = 0x162639, carbon = 0x0a121e

// 头盔、镜片随颈部转动。护目镜反射所在山谷的天光。
function headgear(ctx: SetPiece, head: THREE.Bone) {
  if (ctx.stage === 3 || ctx.stage === 7) return
  const shell = batch()
  const ski = ctx.stage === 5
  const profile: Parameters<typeof loft>[0] = [
    [.061,.076,.088,0,.007],[.072,.094,.116,0,-.007],[.135,.103,.136,0,-.011],
    [.191,.102,.128,0,-.012],[.23,.091,.108,0,-.004],[.257,.066,.079],
    [.273,.032,.04],[.277,.001,.001],
  ]
  shell.add(loft(profile,32).rotateZ(Math.PI/2),ski ? 0x293541 : ivory)
  shell.add(loft([[.061,.077,.09],[.072,.096,.118,0,-.007],[.078,.097,.12,0,-.007]],32)
    .rotateZ(Math.PI/2),carbon)
  shell.add(loft([[.111,.103,.134,0,-.009],[.139,.107,.14,0,-.011],[.148,.106,.14,0,-.011]],32)
    .rotateZ(Math.PI/2),carbon)
  for (const s of [-1,1]) {
    shell.cord([[s*.093,.105,-.014],[s*.08,.059,-.052],[s*.052,.038,-.084],[0,.03,-.092]],.009,carbon)
    shell.cord([[s*.103,.129,-.046],[s*.098,.13,.04],[s*.075,.129,.085]],.007,ember)
    shell.add(new THREE.SphereGeometry(1,12,8).scale(.017,.045,.046).translate(s*.091,.095,0),carbon)
    for (let j=0;j<3;j++) {
      const x = s*(.02+.017*j), y = .271-.005*j*j
      shell.cord([[x,y-.014,-.049],[x,y,0],[x,y-.013,.058]],.0041,carbon)
    }
  }
  shell.cord([[-.071,.158,.087],[0,.157,.125],[.071,.158,.087]],.0049,amber)
  head.add(shell.mesh(gearMaterial({roughness:.3,metalness:.18})))
  const lens = patch(32,10,(p,i,j) => {
    const a = (i/16-1)*1.44, t = j/10
    const v = Math.sin(a)
    const r = .116+.003*Math.sin(t*Math.PI)
    p.set(v*r,.091+.087*t+.021*(1-t)*Math.exp(-v*v*24),-.055-.108*Math.cos(a))
  })
  mesh(head,lens,new THREE.ShaderMaterial({
    uniforms: ctx.uniforms, side: THREE.DoubleSide,
    vertexShader: /* glsl */`
      varying vec3 vN;
      varying vec3 vPoint;
      void main(){
        vN=mat3(modelMatrix)*normal;
        vPoint=(modelMatrix*vec4(position,1.)).xyz;
        gl_Position=projectionMatrix*viewMatrix*vec4(vPoint,1.);
      }
    `,
    fragmentShader: /* glsl */`
      varying vec3 vN;
      varying vec3 vPoint;
      ${air}
      void main(){
        vec3 dir = reflect(normalize(vPoint-cameraPosition),normalize(vN));
        vec3 tint = mix(vec3(.035,.16,.21),vec3(.28,.73,.86),smoothstep(-.2,.29,dir.y));
        gl_FragColor = vec4(tint*(.14+panorama(dir)),1.);
        ${outputColor}
      }
    `,
  }),'goggles')
}

function skiEquipment(root: THREE.Group, side: number) {
  const boot = batch()
  boot.add(loft([[-.096,.054,.095,0,-.024],[-.058,.069,.119,0,-.043],[.012,.063,.09],
    [.053,.06,.064],[.143,.064,.073],[.164,.063,.068]],16).rotateZ(Math.PI/2),carbon)
  boot.add(new THREE.BoxGeometry(.116,.031,.304).translate(0,-.088,-.07),suit)
  for (const y of [.026,.073,.12]) {
    boot.cord([[-.054,y,.025],[-.059,y,-.044],[0,y,-.087],[.059,y,-.044],[.054,y,.025]],.009,ember)
    boot.add(new THREE.BoxGeometry(.086,.012,.011).translate(0,y,-.09),ivory)
  }
  const rod = batch()
  rod.add(new THREE.CylinderGeometry(.009,.006,poleLength-.075,8).translate(0,-(poleLength+.075)/2,0),0x95adb2)
  rod.add(new THREE.CylinderGeometry(.021,.016,.21,10),carbon)
  rod.add(new THREE.CylinderGeometry(.056,.045,.01,12).translate(0,-1.1,0),amber)
  const material = gearMaterial({roughness:.44,metalness:.28})
  const pole = rod.mesh(material)
  pole.name = side === 1 ? 'right-pole' : 'left-pole'
  root.add(pole)
  return { pole, boot: boot.mesh(material) }
}

export function athleteBody(ctx: SetPiece) {
  const root = new THREE.Group()
  root.name = 'athlete'
  ctx.scene.add(root)
  const body = rig(ctx)
  root.add(body.model)
  headgear(ctx,body.head)
  return { root, ...body }
}

export function athlete(ctx: SetPiece, skis?: ReturnType<typeof skiContact>) {
  const { stage } = ctx
  const wing = stage === 4, surf = stage === 3, ski = stage === 5
  const freefall = stage === 1 || stage === 2
  const { root, spine, hips, head, limbs, grip: closeHands } = athleteBody(ctx)
  const holdRail = surf ? surfGrip(root.getObjectByName('suit') as THREE.SkinnedMesh,ctx.lowPower) : null
  const unpack = freefall || wing || ski ? harness(ctx,spine) : undefined
  const sides = limbs.map(({side,arm,leg}) => {
    const gear = ski ? skiEquipment(root,side) : null
    if (gear) leg.end.add(gear.boot)
    const anchor = new THREE.Object3D()
    anchor.name = side < 0 ? 'left-boot' : 'right-boot'
    leg.end.add(anchor)
    const wrist = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,0,1),-side*Math.PI/2)
    const mount = side < 0 ? skis?.left : skis?.right
    return { side, arm, leg, pole: gear?.pole, wrist, mount, grip: new THREE.Vector3() }
  })
  const inflate = wing ? wingFabric(ctx,root,limbs) : null
  const parachute = freefall ? canopy(root,sides) : null
  const target = new THREE.Vector3(), poleAxis = new THREE.Vector3(), chest = new THREE.Vector3()
  const euler = new THREE.Euler(), orientation = new THREE.Quaternion(), torso = new THREE.Quaternion()
  const poleY = new THREE.Vector3(0,1,0)
  const forward = new THREE.Vector3(0,0,-1)
  const contact = new THREE.Vector3()
  const counter = new THREE.Quaternion()
  const neutral = new THREE.Quaternion()
  const up = new THREE.Vector3(0,1,0)
  function pose(run: RunPose, time: number, compression = 0, groundedFor = 0) {
    const settle = THREE.MathUtils.smoothstep(groundedFor,0,.58)
    const turn = run.lean*(1-settle)
    // 抓板时后手要绕膝，分散行程中段的峰值速度，避免急浪上手腕突然折向板沿。
    const crouch = surf ? .24*run.crouch+.76*THREE.MathUtils.smoothstep(run.crouch,0,1) : 0
    const aerial = surf ? THREE.MathUtils.smoothstep(run.y,0,1.36) : 0
    const twist = surf ? THREE.MathUtils.degToRad(run.rotation) : 0
    // 冲浪板顺着浪壁侧倾，脚踝贴板，髋部向坡上移动。躯干以重力方向为参照配平。
    if (surf) {
      holdRail!(crouch)
      contact.copy(up).applyQuaternion(counter.copy(root.parent!.quaternion).invert())
      counter.setFromUnitVectors(up,contact)
      counter.slerp(orientation.identity(),.12+.5*crouch)
    }
    const open = freefall ? THREE.MathUtils.smoothstep(run.pitch,.22,.96) : 0
    const pull = freefall ? THREE.MathUtils.smoothstep(run.pitch,0,.19)*(1-THREE.MathUtils.smoothstep(run.pitch,.205,.51)) : 0
    const approach = open*THREE.MathUtils.smoothstep(run.meters-stages[stage].length,-5,0)
    const step = THREE.MathUtils.smoothstep(run.stride,0,1)
    const heel = step*(1-THREE.MathUtils.smoothstep(groundedFor,0,.125))
    const trail = step*(1-THREE.MathUtils.smoothstep(groundedFor,.016,.235))
    // 触地后按临界阻尼吸收垂直速度。脚底不动，髋部下沉量由冲击而定。
    const sink = run.speed*groundedFor*Math.exp(-7.8*groundedFor)
    const hipHeight = .98-.077*approach-sink
    const pullFront = run.riser*(1-settle)
    const strain = Math.min(1,Math.abs(turn))
    const drift = THREE.MathUtils.clamp(run.drift*.066,-1,1)
    const breath = .012*Math.sin(time*3.04)
    const air = Math.sin(time*7.9)*.012+Math.sin(time*2.61)*.016
    const grab = ski ? THREE.MathUtils.smoothstep(run.tuck,0,1) : 0
    // 仅收弯内侧的杖。外侧手本就贴近承重腿，再内收会挤到膝盖。
    const post = ski ? clearPost(run) : 0
    const guard = post*Math.max(0,turn*Math.sign(post))
    const folded = wing ? THREE.MathUtils.smoothstep(run.tuck,0,1) : 0
    const rolling = freefall ? THREE.MathUtils.smoothstep(run.tuck,0,1) : 0
    const lead = rolling*THREE.MathUtils.clamp(run.spin/barrelRoll.rate,-1,1)
    const bend = ski ? THREE.MathUtils.lerp(.55+strain*.18+compression*.42,1.23,grab)
      : surf ? THREE.MathUtils.lerp(.39+.36*compression,1.43,crouch) : .072+1.64*sink+.21*pullFront
    if (freefall) root.position.y = hipHeight
    if (ski || surf) {
      root.position.set(ski ? turn*.216 : 0, (ski ? .818 : .78) - .148*compression - .074*strain + breath*.44,
        ski ? .156+.04*compression : .016)
      if (surf) {
        const lateral = contact.x
        root.position.y -= lateral*lateral*.088
        // 屈膝时髋部坐向脚跟，避免后膝越过脚尖太远。浪壁越陡，重心越靠向高侧。
        root.position.x = Math.max(.13+.54*(.56-root.position.y),
          .048+.11*turn+.35*lateral+.075*compression)
        root.position.z += contact.z*.11
        root.position.lerp(contact.set(.132,.538,.063),aerial)
        root.position.lerp(contact.set(.158+.012*turn+.046*lateral,.468,.072),crouch)
      }
      if (grab) root.position.lerp(contact.set(.046,.488,.188),grab)
    }
    hips.rotation.set(0,surf ? 1.21+turn*.16 : -.048*drift,0)
    torso.setFromEuler(euler.set(-bend+breath,surf ? THREE.MathUtils.lerp(.57-turn*.13,.27,crouch) : -.13*drift*(1-grab),
      turn*(ski ? -.31*(1-grab) : surf ? -.24+.16*crouch : -.078)+.41*crouch,surf ? 'YXZ' : 'ZXY'))
    // 抱板时右肩下沉，双膝一起让向左侧，给右上臂留出空间。
    if (grab) torso.premultiply(orientation.setFromAxisAngle(forward,.27*grab))
    if (freefall) {
      // 抽伞时右手先扣住把手，提带受力后双手握紧，落地卸力再松开。
      const holding = THREE.MathUtils.smoothstep(run.pitch,.54,.92)*(1-settle)
      const curl = .08+.92*Math.max(holding,.42*rolling)
      closeHands!(curl,Math.max(curl,pull))
      // 肩先带动，髋部略滞后。收紧的腿和上臂减小滚转惯量。
      hips.rotation.y -= .13*lead
      torso.multiply(orientation.setFromAxisAngle(poleY,.16*lead))
    }
    if (surf) {
      // 甩尾时肩线反向转动，头部仍朝落点。
      torso.premultiply(orientation.setFromAxisAngle(poleY,twist*.47)).premultiply(counter)
    }
    spine.quaternion.copy(hips.quaternion).invert().multiply(torso)
    chest.copy(spine.position).applyQuaternion(hips.quaternion)
    head.rotation.set(ski || surf ? bend*.72 : .63*(1-open),surf ? -.61-turn*.33+twist*.37 : -.3*turn,
      .12*turn,'YXZ')
    if (freefall) head.rotation.y += .35*lead
    if (wing) {
      // 颈部抬头望向前方，头盔在压弯时略向外侧回正。
      head.rotation.set(.98-.13*folded-.07*run.pitch,-.43*turn,-.13*turn,'YXZ')
    }
    for (const {side:s,arm,leg,pole,wrist,mount,grip} of sides) {
      // 板面坐标固定脚底。用身体与板的相对位置反求两侧膝盖，外侧腿承担大部分载荷。
      if (mount) {
        target.copy(mount.position).sub(root.position)
        poleAxis.set(turn*.35*(1-grab)+s*.135-.14*grab,0,-1)
      } else if (surf) {
        target.set(-root.position.x,.166-root.position.y,-.32*s-root.position.z)
        poleAxis.set(-.87,.11,s<0 ? .32 : -.84)
      } else if (freefall) {
        target.set(s*(.33-.185*open),-.687-.116*open-.045*run.flare,.252-.517*open+s*air+.114*run.flare)
        target.lerp(contact.set(s*.148,-.828,.092-.067*s*lead),rolling)
        target.z += .14*pullFront
        target.lerp(contact.set(s*.13,.09-hipHeight,-.068+s*.067),approach)
        if (s>0) {
          target.z += .025*heel
          target.y += heel*(.0103-.002*heel)
        } else {
          target.y += .133*trail
          target.z += .235*trail
        }
        poleAxis.set(s*.15,0,-1)
      } else {
        target.set(.276*s-.037*turn,-.829,.053+s*air*.34+.036*s*turn+.044*run.pitch)
        target.lerp(contact.set(.181*s-.014*turn,-.849,.047+.017*turn*s),folded)
        poleAxis.set(s*.096,0,-1)
      }
      leg.solve(hips.position,hips.quaternion,target,poleAxis)
      const point = wing ? -.93 : freefall ? -.56*(1-open)+(s>0 ? .29*heel : -.27*trail) : 0
      leg.orient(mount?.quaternion ?? orientation.setFromEuler(euler.set(point,surf ? 1.22-.26*s : 0,0)))
      if (ski) {
        target.set(s*.407+.075*turn,.135+.033*s*turn+air,-.501+.087*strain*s*turn)
        const protect = Math.max(0,s*guard)
        target.x -= s*.095*protect
        target.z -= .085*protect
        // 右手扣在前固定器外侧，身体收向板面，空闲的左臂向外配平。
        if (s === 1) target.lerp(contact.set(.284,.147,-.308).sub(root.position),grab)
        else target.lerp(contact.set(-.737,.16,-.27),grab)
        poleAxis.set(s*1.1,-.22,.92)
        if (s>0) poleAxis.z -= .72*grab
      } else if (surf) {
        target.set(s*.395+.18*turn,.308+s*.201*turn+s*air+.083*compression,-s*.586-.108)
        poleAxis.set(s*.36,-1,.28)
        target.lerp(contact.set(s*.49+.13*twist,.3-.15*s*twist,-s*.44-.18),aerial)
        if (s < 0) {
          // 后手先绕过膝盖，再向下扣住板沿。向浪壁侧压时仍给腋下留出空间。
          const sweep = 4*crouch*(1-crouch)
          target.x -= .26*Math.max(0,turn)
          target.lerp(contact.copy(railWrist).sub(root.position),crouch)
          // 手指先从圆边下方抽出，掌心再上提。
          target.x -= .084*crouch*Math.sqrt(1-crouch)
          target.z -= (.21-.16*aerial)*sweep
          target.x -= .12*sweep
          target.y += .039*sweep
          poleAxis.set(-1,.21,.64+.62*sweep)
        } else target.lerp(contact.set(.34+.075*turn,.23,-.823),crouch)
      } else if (freefall) {
        const brake = brakePull(s,turn,run.flare)*open
        target.set(s*(.649-.343*open+.076*brake),.622+.268*open+s*air-.584*brake,.151-.223*open-.093*brake)
        // 右手沿背包下缘抽伞，左手向前平衡。两肘向外绕开提带。
        if (s===1) target.lerp(contact.set(.224,.052,.189).applyQuaternion(torso).add(chest),pull)
        else target.lerp(contact.set(-.235,.902,-.14),pull)
        target.lerp(contact.set(s*.192,.386-.072*s*lead,-.282).applyQuaternion(torso).add(chest),rolling)
        target.lerp(contact.set(s*.235,.584,-.32),pullFront)
        target.lerp(contact.set(s*.337,.043,-.312),settle)
        target.z -= .215*settle*(1-settle)*4
        poleAxis.set(s*(.71+.26*rolling+.62*pull),-1,.34-.7*pull)
      } else {
        // 以肩关节为圆心后掠，保留轻微屈肘。双手沿圆弧收拢，避免直线插值时肘部突起。
        const sweep = .247+.17*turn*s*(1-.73*folded)+.826*folded+.51*s*air
        const rise = .064+(.08*run.pitch+.069*turn*s)*(1-.74*folded)
        const radius = Math.sqrt((.572-.006*strain-.004*folded)**2-rise*rise)
        target.set(s*Math.cos(sweep)*radius,-Math.sin(sweep)*radius,rise)
        target.add(contact.set(s*.19,.374,0).applyQuaternion(torso)).add(chest)
        poleAxis.set(.33*s,.87,.57)
      }
      arm.solve(chest,torso,target,poleAxis)
      if (surf && s < 0) {
        arm.orient(orientation.setFromEuler(euler.set(0,.5*(1-crouch),THREE.MathUtils.lerp(.36,railRoll,crouch))))
        // 平衡时手掌顺着前臂，扣板前再固定腕部朝向。
        arm.end.quaternion.slerp(orientation.identity(),(.24+.32*aerial)*(1-crouch))
      }
      if (freefall) {
        orientation.setFromAxisAngle(contact.set(0,0,1),s*(open+rolling)*Math.PI/2)
        if (rolling) orientation.premultiply(counter.identity().slerp(torso,rolling))
        // 握把随前臂偏转，抽伞和落地卸力时放松手腕。用最终掌心定位操纵绳。
        contact.set(s,0,0).applyQuaternion(orientation)
        poleAxis.subVectors(arm.reach,arm.joint).normalize()
        const relax = Math.max(.9*pull,.86*settle,.36*run.flare)
        counter.setFromUnitVectors(contact,poleAxis)
        counter.slerp(neutral,1-relax)
        orientation.premultiply(counter)
        arm.orient(orientation)
        grip.set(.073*s,-.043,0).applyQuaternion(orientation).add(arm.reach)
      }
      if (pole) {
        poleAxis.set(s*(.027+.105*Math.max(0,s*guard)),.625+turn*s*.156,-.87)
        if (s===1) poleAxis.lerp(contact.set(-.21,-.16,-1),grab)
        else poleAxis.lerp(contact.set(.18,.31,-1),grab)
        poleAxis.normalize()
        pole.quaternion.setFromUnitVectors(poleY,poleAxis)
        orientation.setFromUnitVectors(forward,poleAxis).multiply(wrist)
        // 配平手随前臂向外转，沿杖柄轴旋转不改变握把的方向。
        if (s<0) orientation.multiply(counter.setFromAxisAngle(forward,1.38*grab))
        if (!grab) skis!.plantPole(arm.reach,orientation,pole,s,run.effort*Math.max(0,s*turn))
        arm.orient(orientation)
        pole.position.set(.075*s,-.043,0).applyQuaternion(orientation).add(arm.reach)
      }
    }
    unpack?.(run.pitch)
    parachute?.(run.pitch,turn,run.flare,pullFront,groundedFor,chest,torso)
    inflate?.(run,time,folded)
  }
  return { root, pose }
}
