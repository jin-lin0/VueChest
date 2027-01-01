import * as THREE from 'three'
import { type DuelEvent, type Fighter, attackOf, isCleave } from './duel'
import type { FighterView } from './fighterView'
import { dashEcho } from './dashEcho'
import { bladeTrace } from './bladeTrace'
import { techniques } from './techniques'
import { TAU, saturate, type Rig } from './geometry'

const cold=0x43deff, hot=0xff4a16, gold=0xffb03b

// Reuse a fixed pool of instanced, ballistic sparks instead of allocating meshes on hit.
function sparks() {
  const count=360
  const mesh=new THREE.InstancedMesh(new THREE.OctahedronGeometry(1),new THREE.MeshBasicMaterial({
    blending:THREE.AdditiveBlending,depthWrite:false,transparent:true,
  }),count)
  mesh.frustumCulled=false
  mesh.count=0
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  const particles=Array.from({length:count},()=>({
    p:new THREE.Vector3(),v:new THREE.Vector3(),color:new THREE.Color(),life:0,
  }))
  const dummy=new THREE.Object3D(),zAxis=new THREE.Vector3(0,0,1)
  const direction=new THREE.Vector3()
  let active=0,cursor=0,scale=1
  function burst(x:number,y:number,z:number,color:number,amount:number,power:number){
    const size=Math.round(amount*scale)
    for(let i=0;i<size;i++){
      const a=Math.random()*TAU
      const p=particles[active<count ? active++ : cursor++%count]
      p.p.set(x,y,z)
      p.v.set(Math.sin(a),Math.random()*1.6-.47,Math.cos(a)).multiplyScalar(power*(.2+Math.random()*.8))
      p.life=.18+Math.random()*.46
      p.color.setHex(i%4===0?0xffefc5:color)
    }
  }
  function update(dt:number){
    // Compact in place so dead particles never go through the vertex shader.
    for(let i=0;i<active;){
      const p=particles[i]
      p.life-=dt
      if(p.life<=0){
        particles[i]=particles[--active]
        particles[active]=p
        continue
      }
      p.p.addScaledVector(p.v,dt)
      p.v.y-=10*dt
      if (p.p.y<0){p.p.y=0;p.v.y*=-.42}
      dummy.position.copy(p.p)
      const k=saturate(p.life*4)
      dummy.scale.set(.012*k,.012*k,.023*k*p.v.length())
      dummy.quaternion.setFromUnitVectors(zAxis,direction.copy(p.v).normalize())
      dummy.updateMatrix()
      mesh.setMatrixAt(i,dummy.matrix)
      mesh.setColorAt(i,p.color)
      i++
    }
    mesh.count=active
    mesh.visible=active>0
    if(active){
      for(const attribute of [mesh.instanceMatrix,mesh.instanceColor!]){
        attribute.clearUpdateRanges()
        attribute.addUpdateRange(0,active*attribute.itemSize)
        attribute.needsUpdate=true
      }
    }
  }
  return {mesh,burst,update,setQuality(value:number){scale=value}}
}

function aura() {
  const mat=new THREE.ShaderMaterial({
    uniforms:{color:{value:new THREE.Color()},fade:{value:1},arc:{value:0}},
    side:THREE.DoubleSide,transparent:true,depthWrite:false,forceSinglePass:true,blending:THREE.AdditiveBlending,
    vertexShader:`varying vec2 v;
      void main(){v=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`
      uniform vec3 color;
      uniform float fade,arc;
      varying vec2 v;
      void main(){
        float r=length(v);
        float a=atan(v.x,v.y);
        float taper=mix(1.,max(0.,1.-abs(a)*.55),arc);
        float band=abs(r-.91);
        float rim=exp(-band*75.)+.46*exp(-band*20.);
        float threads=smoothstep(.95,1.,sin(r*117.+a*5.))*.56;
        float body=smoothstep(.28,.92,r)*(1.-smoothstep(.91,.94,r));
        float brightness=(rim+body*(.2+threads))*taper;
        gl_FragColor=vec4(color+vec3(pow(rim,3.)*.66),brightness*fade);
      }`,
  })
  const mesh=new THREE.Mesh(new THREE.PlaneGeometry(2,2),mat)
  mesh.visible=false
  return mesh
}

export function effects(rig:Rig,player:FighterView,rival:FighterView) {
  const group=new THREE.Group()
  const special=techniques(group,rig.uniforms.noiseMap.value)
  const contact=rig.contact
  const echo=dashEcho(player)
  const spray=sparks()
  const traces=[bladeTrace(player.weapon,false),bladeTrace(rival.weapon,true)]
  const warning=aura()
  const rings=Array.from({length:12},()=>({shape:aura(),time:0,duration:0,radius:0}))
  group.add(warning,echo.mesh,contact.mesh,spray.mesh,...traces.map(t=>t.mesh),...rings.map(r=>r.shape))
  let next=0
  function ring(e:DuelEvent,color:number,radius:number,y:number,duration:number,tilt=0,arc=false){
    const r=rings[next]
    next=(next+1)%rings.length
    r.time=0;r.radius=radius;r.duration=duration
    const m=r.shape
    m.material.uniforms.color.value.setHex(color)
    m.material.uniforms.arc.value=arc?1:0
    m.position.set(e.x,y,e.z)
    m.rotation.set(Math.PI/2,e.yaw,0,'YXZ')
    m.rotateY(tilt)
    m.visible=true
  }
  function play(e:DuelEvent) {
    special.play(e)
    const fire=e.enemy||isCleave(e.move)
    const color=e.move==='storm'?gold:fire?hot:cold
    const {effect,move}=e
    if(effect==='swing'){
      if(move==='crush'||isCleave(move)){
        if(move==='plunge')ring(e,gold,3.35,.09,.42)
        ring(e,color,2.5,.064,.34)
        spray.burst(e.x,.12,e.z,color,92,6)
      } else if(move==='rising'){
        ring(e,0x72ffce,2.46,1,.24,-.81,true)
      } else if(move==='storm'){
        if(e.beat===5)ring(e,gold,3.2,.1,.5)
      } else if(move==='dash'||move==='thrust'){
        ring(e,color,2.6,1,.25,0,true)
      } else ring(e,color,2.51,1,.24,move==='return'?.31:-.26,true)
    } else if(effect==='cast'){
      if(move==='dash')echo.cast(e)
      if(move==='plunge'){
        ring(e,cold,1.56,.11,.28)
        spray.burst(e.x,.23,e.z,gold,34,3)
      }
      if(move==='evade'||move==='dash'||move==='storm'){
        spray.burst(e.x,.44,e.z,color,38,3)
        ring(e,color,1.7,.05,.31)
      }
    } else if(effect==='rage') {
      spray.burst(e.x,.35,e.z,hot,96,5)
      ring(e,hot,5,.08,.7)
    } else {
      const parry=effect==='parry'||effect==='break'
      const hue=effect==='dodge'?cold:parry||effect==='block'?gold:color
      contact.play(e,hue)
      spray.burst(e.x,e.y??1.23,e.z,hue,parry?95:43,parry?8:5)
      if(parry) ring(e,hue,2.4,e.y??1.2,.32,1.45)
    }
  }
  function update(p:Fighter,r:Fighter,dt:number,ending=false) {
    special.update(p,r,dt,ending)
    echo.update(p,dt,ending,rig.uniforms.fineDetail.value)
    contact.update(dt)
    traces[0].update(p,dt,ending)
    traces[1].update(r,dt,ending)
    spray.update(dt)
    const a=attackOf(r.move)
    warning.visible=!ending&&!!a&&r.time<a.beats[0]
    if(a&&warning.visible) {
      const k=r.time/a.beats[0]
      const unguardable=r.move==='crush'
      warning.material.uniforms.color.value.setHex(unguardable?0xff1b0c:0xff962c)
      warning.material.uniforms.fade.value=.28+k*.64
      warning.material.uniforms.arc.value=unguardable?0:1
      warning.position.set(r.x,.053,r.z)
      warning.rotation.set(Math.PI/2,r.yaw,0,'YXZ')
      warning.scale.setScalar(a.reach*(.58+k*.51))
      if(r.move==='thrust'){
        warning.scale.x*=.35
        warning.scale.y*=2
      }
    }
    for(const r of rings){
      if(!r.shape.visible) continue
      r.time+=dt
      const k=saturate(r.time/r.duration)
      r.shape.scale.setScalar(r.radius*(.47+.53*(1-(1-k)**3)))
      r.shape.material.uniforms.fade.value=(1-k)**1.25
      r.shape.visible=k<1
    }
  }
  function clear(p:Fighter,r:Fighter){
    update(p,r,2,true)
    for(const ring of rings)ring.shape.visible=false
  }
  return {group,play,update,clear,setQuality:spray.setQuality,blades:special.blades}
}
