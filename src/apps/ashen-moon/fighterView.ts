import * as THREE from 'three'
import { attackOf, isCleave, type Clash, type Fighter } from './duel'
import { attachment } from './collar'
import { bladeCurve, cuirass, guardOffset, helmet, katana, limb, pommelOffset, shoe } from './costume'
import { stridePose } from './footwork'
import { jumpHeight } from './framing'
import { fallPose, groundContact, phase, sheathing } from './finale'
import { supportHand } from './gauntlet'
import { saturate, TAU, type Rig } from './geometry'

const down = new THREE.Vector3(0,-1,0)
const vec = (x=0,y=0,z=0) => new THREE.Vector3(x,y,z)
const lerp = THREE.MathUtils.lerp
const ease = (t: number) => (1 - Math.cos(Math.PI * saturate(t))) / 2

// The forearm ends at the cuff, a palm's breadth short of the grip centre.
function solve(upper: THREE.Mesh, lower: THREE.Mesh, origin: THREE.Vector3, end: THREE.Vector3, pole: THREE.Vector3, length: number, palm = 0) {
  // As a hand crosses the sternum, turn the elbow out in front of the
  // breastplate instead of folding the forearm back through the ribs.
  if(palm) {
    const cross=phase((origin.x-end.x)*Math.sign(origin.x),.04,.33)
    pole.z+=2.2*cross
    origin.z+=.065*cross
  }
  const dir = end.clone().sub(origin)
  const reach = THREE.MathUtils.clamp(dir.length(),palm+.0002,2*length+palm-.0002)
  dir.normalize()
  pole.addScaledVector(dir,-dir.dot(pole)).normalize()
  const along = palm ? (reach*reach-palm*(2*length+palm))/(2*reach) : reach/2
  upper.position.copy(origin)
  lower.position.copy(origin).addScaledVector(dir,along).addScaledVector(pole,Math.sqrt(Math.max(0,length*length-along*along)))
  end.copy(origin).addScaledVector(dir,reach)
  upper.quaternion.setFromUnitVectors(down,lower.position.clone().sub(origin).normalize())
  lower.quaternion.setFromUnitVectors(down,end.clone().sub(lower.position).normalize())
}

// Find the point on the curved blade at the wrist-to-contact distance, then
// pivot about the wrist. This keeps the guard and fingers on the same handle.
function crossBlades(trunk: THREE.Mesh, weapon: THREE.Mesh, length: number, clash: Clash, weight: number) {
  const goal = trunk.worldToLocal(vec(clash.x,clash.y,clash.z)).sub(weapon.position)
  const radius = goal.length()
  let z = radius
  for (let i=0;i<2;i++) {
    const y = bladeCurve*saturate((z-guardOffset)/length)**2
    z = Math.sqrt(Math.max(0,radius*radius-y*y))
  }
  const along = vec(0,bladeCurve*saturate((z-guardOffset)/length)**2,z)
    .applyQuaternion(weapon.quaternion).normalize()
  const aim = new THREE.Quaternion().setFromUnitVectors(along,goal.normalize())
  weapon.quaternion.slerp(aim.multiply(weapon.quaternion),weight)
}

function streamer(rig: Rig, enemy: boolean, index: number) {
  const cape = index===0
  const across = cape ? 16 : enemy ? 6 : 4
  const seam = Array.from({length:across+1},(_,j)=>attachment(index,j/across-.5))
  const cloth = new THREE.PlaneGeometry(1,1,28,across)
  const pos = cloth.getAttribute('position')
  const mesh=new THREE.Mesh(cloth,rig.cloth(cape,enemy))
  if(pos instanceof THREE.BufferAttribute)pos.setUsage(THREE.DynamicDrawUsage)
  mesh.frustumCulled=false
  function update(t:number,motion:number,wind:number,fall:number,up:THREE.Vector3,height:number) {
    for(let i=0;i<=28;i++){
      const u=i/28, wave=Math.sin(u*8-t*3+index)
      const flutter = Math.sin(u*17-t*5.3+index)*u*u
      const free = phase(i,0,cape ? 4 : 6)
      for(let j=0;j<=across;j++){
        const v=j/across-.5
        const k=u-u**6*(.095*v*v + (enemy && i===28 ? (j%3)*.025 : 0))
        const vertex=j*29+i
        const anchor=seam[j]
        let x:number, y:number, z:number
        if(cape){
          x=lerp(anchor[0],.32*v,free)+k*(v*.48+.09*wave+.18)+wind*k*k
          y=lerp(anchor[1],.42,free)-k*(1.2-.46*motion)+(.1*wave+.11*Math.abs(v))*k+.042*flutter
          z=lerp(anchor[2],-.193,free)-.46*k-k*motion*.58-free*.051*Math.cos(v*27+wave)*(.22+k)-.08*wave*k+.11*v*flutter
        } else {
          x=lerp(anchor[0],.11,free)+k*(index===1?1.48:1.11)-k*.39*motion+.48*wind*k*k
          y=lerp(anchor[1],index===1?.515+v*.155:.442+v*.083,free)+k*(-.23+.17*wave+.2*motion)+.036*flutter
          z=lerp(anchor[2],-.147,free)-k*(.57+.26*index+motion*.58)+k*.15*Math.cos(u*8-t*3)+free*v*.048*wave
        }
        // Spread the loose fabric behind the raised back medallion as the
        // fighter lands. The sewn edge stays in its fold even when prone.
        if(fall>0){
          const rest=-.224+.13*Math.max(0,.06-y)+.008*wave
          z=lerp(z,rest,fall*free)
        }
        const depth=Math.max(0,.013-height-up.x*x-up.y*y-up.z*z)
        pos.setXYZ(vertex,x+depth*up.x,y+depth*up.y,z+depth*up.z)
      }
    }
    pos.needsUpdate=true
    cloth.computeVertexNormals()
  }
  return {mesh,update}
}

export type FighterView = ReturnType<typeof fighterView>

export function fighterView(enemy: boolean, rig: Rig) {
  const root=new THREE.Group()
  const armor=rig.surface(.82,0,'armor',enemy)
  const trunk=cuirass(enemy).mesh(armor)
  const {shape,lids}=helmet(enemy)
  const head=shape.mesh(armor)
  const blink=lids?.(head.geometry)
  // Fit the portrait and hat to the broad shoulder span as one unit.
  // Keep the jaw at the scarf instead of scaling down into the collar.
  const headScale=enemy ? 1 : 1.16
  head.scale.setScalar(headScale)
  head.position.set(0,.655+.095*(headScale-1),.005)
  trunk.add(head)
  const fabric=[0,1,2].map(i=>streamer(rig,enemy,i))
  for (const item of fabric) trunk.add(item.mesh)
  const blade=katana(enemy)
  const weapon=blade.hilt.mesh(armor)
  const offhand=supportHand(enemy,armor)
  const support=offhand.mesh
  const sheath=blade.sheath.mesh(armor)
  const sheathe=sheathing(sheath,blade.length)
  const aboveGround=groundContact(blade.length)
  const up=vec(), inverse=new THREE.Quaternion()
  const edge=blade.edge.mesh(rig.surface(.9,.75))
  weapon.add(edge)
  trunk.add(weapon,sheath,support)
  root.add(trunk)
  const limbs=[-1,1].map(side=>{
    const upper=limb('thigh',enemy,side).mesh(armor)
    const lower=limb('boot',enemy,side).mesh(armor)
    const foot=shoe().mesh(armor)
    const sleeve=limb('sleeve',enemy,side).mesh(armor)
    const glove=limb('glove',enemy,side).mesh(armor)
    root.add(upper,lower,foot)
    trunk.add(sleeve,glove)
    return {upper,lower,foot,sleeve,glove,side}
  })
  root.scale.setScalar(enemy?1.095:1)
  const hand=vec(), sword=vec(), heel=vec()
  const entry={hand:vec(),sword:vec(),lean:0,twist:0,crouch:0,lunge:0,duration:0}
  let previousMove:Fighter['move']='idle', previousLunge=0
  let twist=0, bend=0, lift=0, stride=0, wind=0, motion=0, previousYaw=0
  let holding=0
  function animate(f:Fighter, clock:number, dt:number, menu:boolean, ending:number) {
    const damping=1-Math.exp(-dt*32)
    const move=f.move
    if(move!==previousMove || menu){
      // Carry the actual thrust or raised wrist into the next wind-up. The
      // outgoing pose depends on when the player cancelled the recovery.
      const follow=move==='rising'||move==='plunge'||(move==='finish'&&previousMove==='rising')
      entry.duration=follow&&!menu&&dt>0?(move==='rising'?.092:.17):0
      if(entry.duration){
        entry.hand.copy(hand)
        entry.sword.copy(sword)
        entry.lean=bend
        entry.twist=twist
        entry.crouch=lift
        entry.lunge=previousLunge
      }
      previousMove=move
    }
    const dead=move==='fallen'
    const victory=dead?0:ending
    const rest=phase(victory,.18,.57)
    const fall=dead?fallPose(ending):undefined
    const landed=fall?.fall??0
    const t=f.time+Math.min(.15,Math.max(0,ending-.075)*.53)
    const breathe=Math.sin(clock*2.65+(enemy?1.9:0))
    const strideTarget=ending||!f.speed?0:1
    stride=lerp(stride,strideTarget,dt===0?1:1-Math.exp(-dt*15))
    const sprint=Math.cos(f.step)
    const pace=saturate(f.speed/4.5)
    const action=attackOf(move)
    const jump=jumpHeight(f,t)*(1-rest)
    let contact=0, lunge=0, spin=0
    let crouch=0, turning=enemy?-.18:.25, lean=.055+stride*pace*.23
    let yaw=-1.09,pitch=-.26+.03*breathe,roll=0
    let x=-.38,y=.02,z=.32,left=0
    if(menu) {
      yaw=enemy?-1.3:-.95
      pitch=enemy?-.28:-.56
      turning=enemy?.15:.3
      lean=.016
      z=enemy?.34:.29
      y=-.05
    } else if(move==='guard') {
      x=-.17;y=.29;z=.46
      yaw=.98; pitch=.88; roll=.15; turning=-.26; crouch=.1; left=1
    } else if(fall){
      lean=fall.lean
      turning=-.29+.38*fall.buckle
      crouch=fall.sink
      yaw=-1.57
      pitch=-.28+.47*landed
      x=-.54; y=.06; z=.26-.33*landed
    } else if(move==='stagger'||move==='broken') {
      const down=move==='broken'?ease(t/.2):0
      lean=down*1.13-.29*(1-down)
      turning=-.32
      crouch=.56*down
      yaw=-1.55
      pitch=-.4
      x=-.44
    } else if(move==='evade') {
      crouch=.43*Math.sin(Math.PI*t/f.span)
      lean=.42+crouch
      yaw=-2.47; pitch=.13; turning=.53
    } else if(action && t<action.span) {
      const beat=action.beats.findIndex((when,i)=>t<(when+(action.beats[i+1]??Infinity))*.5)
      const impact=action.beats[beat<0?action.beats.length-1:beat]
      const wind=ease(t/(action.beats[0]*.61))
      const arcTime=move==='storm'?.08:move==='flurry'||move==='slash'?.158:.127
      const swipe=ease((t-impact+arcTime)/(2*arcTime))
      contact=1-phase(Math.abs(t-impact),.022,.13)
      const recover=ease((t-action.beats.at(-1)!-.117)/.24)
      const reverse=move==='return'||(move==='flurry'&&beat===1)||(move==='storm'&&beat%2===1)
      const arc=(reverse?-1:1)*(2*swipe-1)
      const power=wind*(1-recover)
      lunge=ease((t-impact+.22)/.24)*(1-recover)
      if(isCleave(move)||move==='crush'||move==='finish'){
        // Plant the tip before hit stop, while keeping the combo finisher higher.
        const chop=ease((t-impact)/(move==='plunge'?.2:.25)+(move==='finish'?.76:.832))
        pitch=lerp(pitch,2.33-2.82*chop,power)
        yaw=lerp(yaw,.12,power)
        x=lerp(x,-.1,power)
        y=lerp(y,.94-.89*chop,power)
        z=.35+.31*power*Math.sin(chop*2.4)
        left=power
        lean+=.53*swipe*power
        turning=.16-.33*power
        crouch=.27*power*swipe
        if(move==='plunge'){
          // Continue the thrust into a low, twisting leap. Square the shoulders
          // again just before impact so the tip still meets the stone.
          const coil=Math.sin(Math.PI*saturate(t/impact))*(1-chop)
          turning-=.85*coil
          roll=-.78*coil
          x-=.13*coil
        }
      } else if(move==='rising'){
        // Pull the extended blade down to the hip, then cut up across the body.
        const draw=1-ease(t/.12)
        turning=lerp(turning,.13+.78*arc,power)
        lean+=.38*draw-.14*swipe*power
        crouch=.26*(1-swipe)
        x=lerp(x,-.32+.54*swipe,power)
        y=lerp(y,-.095+.76*swipe,power)
        z=.32+.38*draw+.34*(1-arc*arc)
        yaw=lerp(yaw,arc*1.22,power)
        pitch=lerp(pitch,.86*arc,power)
        roll=-.86*power
      } else if(move==='thrust'||move==='dash'){
        const stab=ease((t-impact+.2)/.185)
        x=-.32+.2*stab
        y=.22
        z=.13+stab*.69
        yaw=lerp(yaw,-.09,power)
        pitch=lerp(pitch,.045,power)
        turning=lerp(turning,-.64+.78*stab,power)
        lean+=.45*stab*power
        crouch=.27*power
      } else {
        turning=.17+arc*1.06*power
        yaw=lerp(yaw,arc*1.48,power)
        pitch=lerp(pitch,arc*(reverse?.44:-.31),power)
        roll=1.25
        x=lerp(x,-.14+arc*.34,power)
        y=lerp(y,.36+pitch*.52,power)
        z=.35+.32*(1-arc*arc)
        crouch=.127*power
        if(move==='storm'){
          spin=TAU*ease((t-.06)/1.06)
          turning=lerp(.25,.31+.15*Math.sin(t*TAU*3.7),power)
          yaw=lerp(-1.09,-.77+arc*.48,power)
          pitch=lerp(-.26+.03*breathe,.18*Math.sin(t*TAU*3.7),power)
          roll*=power
          x=lerp(-.38,-.47,power)
          y=lerp(.02,.24,power)
          z=lerp(.32,.38,power)
          lunge=0
        }
      }
    }
    if(t<entry.duration){
      const k=ease(t/entry.duration)
      x=lerp(entry.hand.x,x,k)
      y=lerp(entry.hand.y,y,k)
      z=lerp(entry.hand.z,z,k)
      pitch=lerp(-entry.sword.x,pitch,k)
      yaw=lerp(entry.sword.y,yaw,k)
      roll=lerp(entry.sword.z,roll,k)
      lean=lerp(entry.lean,lean,k)
      turning=lerp(entry.twist,turning,k)
      crouch=lerp(entry.crouch,crouch,k)
      lunge=lerp(entry.lunge,lunge,k)
    }
    // Lead the grip forward as it passes the brim, then fold the elbows
    // back in above the head. Include the transition out of the rising cut.
    if(!enemy && (move==='rising'||move==='finish'||isCleave(move))) {
      const reach=phase(y,.29,.57)*(1-phase(y,.75,.94))
      z=Math.max(z,.32+.29*reach,.41*phase(y,.73,.85))
    }
    const clash = !ending && f.clash
    const bind = clash ? 1-phase(clash.age,.016,.165) : 0
    if(clash){
      const guarding = clash.defending
      x=lerp(x,guarding?-.1:-.415,bind)
      y=lerp(y,guarding?.24:.28,bind)
      z=lerp(z,guarding?.5:.29,bind)
      yaw=lerp(yaw,guarding?.93:.09,bind)
      pitch=lerp(pitch,guarding?.83:.08,bind)
      lean=lerp(lean,guarding?.01:.16,bind)
      turning=lerp(turning,guarding?-.21:.19,bind)
      crouch=lerp(crouch,guarding?.116:.089,bind)
      lunge=lerp(lunge,guarding?0:.74,bind)
      left=lerp(left,Number(guarding),bind)
      contact=Math.max(contact,bind)
    }
    if(rest>0){
      lean=lerp(lean,.04,rest)
      turning=lerp(turning,-.31,rest)
      crouch*=1-rest
      lunge*=1-rest
      left*=1-rest
      spin=lerp(spin,TAU,move==='storm'?rest:0)
      yaw=lerp(yaw,-1.48,rest)
      pitch=lerp(pitch,.08,rest)
      roll*=1-rest
      x=lerp(x,-.64,rest)
      y=lerp(y,.14,rest)
      z=lerp(z,.29,rest)
    }
    previousLunge=lunge
    const slide=fall?.slide??0
    root.position.set(f.x-Math.sin(f.yaw)*slide,jump,f.z-Math.cos(f.yaw)*slide)
    root.rotation.y=menu?(enemy?.15:-1.38):f.yaw+spin
    const rate=menu||dt===0?1:Math.max(damping,contact)
    bend=lerp(bend,lean,rate)
    lift=lerp(lift,crouch,rate)
    twist=lerp(twist,turning,rate)
    const torsoYaw=root.rotation.y+twist
    const delta=torsoYaw-previousYaw
    const turn=dt>0?THREE.MathUtils.clamp(Math.atan2(Math.sin(delta),Math.cos(delta))/dt,-9,9):0
    previousYaw=torsoYaw
    wind=lerp(wind,turn*.054,dt===0?1:1-Math.exp(-dt*8))
    const sweep=move==='evade'?1:action?(.47+lunge*.5)*(1-rest):0
    motion=lerp(motion,Math.max(stride,sweep),dt===0?1:1-Math.exp(-dt*9))
    trunk.position.set(0,1.02+.013*breathe-(.053+.034*sprint*sprint)*stride-lift,0)
    trunk.rotation.set(bend,twist,.025*breathe,'YXZ')
    const glance=menu&&!enemy
    blink?.(menu?clock:0)
    head.rotation.set(-bend*.38+.035*breathe+.22*landed+.15*rest+(glance?.115:0),
      menu?(enemy?.26:.43+.047*Math.sin(clock*.62)):-twist*.57,menu?-.078:landed*.13,'YXZ')
    hand.lerp(vec(x,y,z),rate)
    sword.lerp(vec(-pitch,yaw,roll),rate)
    const sheathingGrip=sheathe(victory,hand,sword)
    const grip=menu?1:sheathingGrip
    up.set(0,1,0).applyQuaternion(inverse.copy(trunk.quaternion).invert())
    const torsoHeight=trunk.position.y+jump/root.scale.y
    aboveGround(sheath,up,torsoHeight,0)
    weapon.rotation.set(sword.x,sword.y,sword.z,'YXZ')
    armor.uniforms.hit.value = f.flash*4*(1-saturate(ending*4))
    for(const item of fabric) item.update(clock,motion,wind,landed,up,torsoHeight)
    for(const {upper,lower,foot,sleeve,glove,side:s} of limbs) {
      const swing=sprint*s*stride
      const footPos=vec()
      stridePose(f,s,root.scale.y,stride,footPos)
      const height=footPos.y-.094
      footPos.y+=jump*(s===1?.16:.33)
      footPos.z+=lift*.31*s-.29*lunge*s
      if(fall)footPos.lerp(vec(s*.23,.17,.765+.087*s),fall.buckle*.4+landed*.6)
      const hip=vec(s*.113,trunk.position.y-.095+.09*landed,.09*landed)
      solve(upper,lower,hip,footPos,vec(s*.29,landed,1-landed),.47)
      foot.position.copy(footPos)
      foot.rotation.set(height*1.1-landed*1.04,.23*s,landed*.24*s)
      const shoulder=vec(.26*s,.409,0)
      const pole=vec(s*.7,-1,-.57+landed*.9)
      if(s===-1) {
        // Clear the crest with the full pommel radius. During a bind the
        // blade can still pivot toward the contact point after solving IK.
        weapon.position.copy(hand)
        if(!menu&&!ending) {
          heel.set(0,0,-pommelOffset).applyQuaternion(weapon.quaternion)
          const across=phase(hand.x+Math.max(0,heel.x),-.37,-.21)
          const high=phase(hand.y+Math.min(0,heel.y),.39,.58)
          const reach=.24-Math.min(-pommelOffset*phase(bind,0,.16),heel.z)
          weapon.position.z+=Math.max(0,reach-hand.z)*across*(1-high)
        }
        weapon.position.sub(shoulder).clampLength(0,.6738).add(shoulder)
        solve(sleeve,glove,shoulder,weapon.position,pole,.337,.064)
        if(clash && bind>0)crossBlades(trunk,weapon,blade.length,clash,bind)
        aboveGround(weapon,up,torsoHeight,guardOffset)
      } else {
        const step=dt/.13
        holding=menu||dt===0||bind>0 ? left : THREE.MathUtils.clamp(left,holding-step,holding+step)
        const palm=support.position.set(.415,-.025+.08*stride,.255+swing*.31)
        if(fall)palm.lerp(vec(.58,.04,-.08),landed)
        offhand.fit(shoulder,weapon,holding,sheath,grip)
        // A small shoulder advance keeps the elbow bent at full extension.
        const reach=palm.distanceTo(shoulder)
        if(reach>.724)shoulder.lerp(palm,Math.min(.055,reach-.724)/reach)
        solve(sleeve,glove,shoulder,palm,pole,.337,.071)
      }
    }
  }
  return {root,trunk,weapon,sheath,head,limbs,support,animate}
}
