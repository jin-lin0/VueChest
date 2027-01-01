import * as THREE from 'three'
import { Carving, seeded, TAU, type Point, type Rig } from './geometry'
import { mountainMist } from './sky'

const tile=0x202439, wood=0x602620, gold=0xb37235

function tower(rig: Rig, floors: number) {
  const dark=new Carving(), lit=new Carving()
  dark.loft([[-7,2.8,2.8],[0,2.35,2.35],[.3,2.52,2.52]],0x384052,8)
  for(let j=0;j<floors;j++){
    const h=j*1.9, w=1.92-j*.113
    const point=(i:number,r:number,y:number):Point=>[Math.sin(i*TAU/8)*r,h+y,Math.cos(i*TAU/8)*r]
    for(let i=0;i<8;i++){
      const p=(u:number,r:number,y:number):Point=>{
        const a=point(i,r,y), b=point(i+1,r,y)
        return [a[0]+(b[0]-a[0])*u,h+y,a[2]+(b[2]-a[2])*u]
      }
      dark.rod(point(i,w,0),point(i,w,1.57),.094,wood,.09,5)
      dark.rod(point(i,w*1.22,.55),point(i+1,w*1.22,.55),.042,wood,.04,4)
      dark.rod(point(i,w*1.22,0),point(i,w*1.22,.68),.055,gold,.044,4)
      for(let k=0;k<8;k++){
        const u=k/8,v=(k+1)/8
        const wall=w*.946
        dark.quad(p(u,wall,0),p(v,wall,0),p(v,wall,1.57),p(u,wall,1.57),0x421e26)
        lit.quad(p(u+.014,w,.54),p(v-.014,w,.54),p(v-.014,w,1.32),p(u+.014,w,1.32),k%3?0xff9136:0xe8631e)
        const eave=(a:number)=>1.34+.61*Math.pow(Math.abs(2*a-1),4)
        const edge=(a:number)=>p(a,w*1.68,eave(a))
        const mid=(a:number)=>p(a,w*1.26,1.61+(eave(a)-1.34)*.19)
        const top=(a:number)=>p(a,j===floors-1?.026:w*.84,j===floors-1?3.04:2.04)
        dark.quad(edge(u),edge(v),mid(v),mid(u),tile)
        dark.quad(mid(u),mid(v),top(v),top(u),tile)
        dark.rod(edge(u),edge(v),.046,gold,.046,4)
        dark.ornament(()=>dark.rod(edge(u),mid(u),.034,0x555265,.032,4))
        if(!k){
          dark.rod(edge(u),point(i,w*1.77,2.28),.076,gold,.009,5)
          lit.rod(point(i,w*1.64,1.35),point(i,w*1.64,1.64),.08,0xff5a19)
        }
      }
    }
    dark.loft([[h-.08,w*1.3,w*1.3],[h,w*1.3,w*1.3],[h,.01,.01]],wood,8)
  }
  const roof=floors*1.9+1.08
  dark.rod([0,roof-.32,0],[0,roof+1.77,0],.13,gold,.012)
  for(let i=0;i<5;i++) dark.rod([0,roof+i*.22,0],[0,roof+i*.22+.1,0],.24-i*.032,gold,.11)
  const group=new THREE.Group()
  group.add(dark.mesh(rig.scenery(.45)),lit.mesh(rig.scenery(0,1.2)))
  return group
}

// A forked, wind-swept maple with fans of individually angled scarlet leaves.
function maple(rig: Rig, seed: number) {
  const rand=seeded(seed)
  const bark=new Carving(), foliage=new Carving()
  const reds=[0x71142a,0xa41c1e,0xe02b17,0xff461e,0xc91d14]
  function crown([x,y,z]:Point) {
    for(let j=0;j<96;j++){
      const a=rand()*TAU,d=Math.sqrt(rand())
      const px=x+Math.cos(a)*d*1.08, py=y+.44*(1-d)+rand()*.35,pz=z+Math.sin(a)*d*.91
      const r=.06+rand()*.21
      const pigment=reds[Math.floor(rand()*reds.length)]
      foliage.tri([px-r,py,pz+.07],[px,py+.06+rand()*.13,pz-r],[px+r,py-r*.52,pz+r],pigment)
      // Retain the larger, spreading leaves in the reflection. The thin
      // vertical blades of each spray only resolve in the main pass.
      foliage.ornament(()=>foliage.tri([px-.05,py-.11,pz-r],[px,py+.13,pz],[px+.12,py,pz+r],pigment))
    }
  }
  function branch(start:Point,angle:number,l:number,w:number,depth:number){
    const tilt=.48+rand()*.54
    const end:Point=[start[0]+Math.sin(angle)*l*tilt,start[1]+l*(.38+rand()*.55),start[2]+Math.cos(angle)*l*tilt]
    bark.rod(start,end,w,0x2a1720,w*.68,7)
    if(!depth) { crown(end);return }
    for(let i=0;i<(depth===3?3:2);i++) branch(end,angle+(i-.6)*1.35+rand()-.4,l*.7,w*.64,depth-1)
  }
  bark.rod([0,-.5,0],[.32,1.44,0],.63,0x291a22,.31)
  for(let i=0;i<4;i++) branch([.32,1.4,0],i*1.61,1.52+rand()*.54,.27,3)
  for(let j=0;j<9;j++) bark.rod([0,.51,0],[Math.sin(j)*1.66,-.11,Math.cos(j)*1.66],.21,0x26181c,.05)
  const group=new THREE.Group()
  group.add(bark.mesh(rig.scenery(.15)),foliage.mesh(rig.surface(0,.22,'foliage')))
  return group
}

export function glowTexture() {
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=128
  const ctx=canvas.getContext('2d')!
  const halo=ctx.createRadialGradient(64,64,0,64,64,64)
  halo.addColorStop(0,'#fff')
  halo.addColorStop(.12,'#ffffff9c')
  halo.addColorStop(.37,'#ffffff39')
  halo.addColorStop(1,'#ffffff00')
  ctx.fillStyle=halo
  ctx.fillRect(0,0,128,128)
  return new THREE.CanvasTexture(canvas)
}

export function temple(rig: Rig,glow: THREE.Texture) {
  const grounds = new THREE.Group()
  const rand=seeded(41546)
  const towers=new Map<number,THREE.Group>()
  for(const [x,y,z,s,floors] of [[-7,-2.6,-23,1.11,5],[15,-4,-23,1.25,5],[-21,-3,-7,1.52,4],
    [21,-2,8,1.35,3],[-8,-1.3,20,1.31,5],[4,-2.8,31,1.42,6]]){
    let template=towers.get(floors)
    if(!template) {
      template=tower(rig,floors)
      towers.set(floors,template)
    }
    // Identical storeys share their buffers, including the draw range
    // callback that Three.js does not copy when cloning a mesh.
    const pagoda=template.clone()
    pagoda.children.forEach((part,i)=>{part.onBeforeRender=template.children[i].onBeforeRender})
    pagoda.position.set(x,y,z)
    pagoda.scale.setScalar(s)
    grounds.add(pagoda)
  }
  for(const [x,z,s] of [[9,-7,1.21],[-9,-6,1.03],[-6,9,1.5],[10,4,1.04]]){
    const tree=maple(rig,Math.floor(rand()*32000)+1)
    tree.position.set(x,-.18,z)
    tree.scale.setScalar(s)
    grounds.add(tree)
  }
  const masonry=new Carving(), lamps=new Carving()
  const stone=0x39455a
  const sprites:THREE.Sprite[]=[]
  const material=new THREE.SpriteMaterial({ map:glow,color:0xff6320,blending:THREE.AdditiveBlending,depthWrite:false })
  for(let i=0;i<24;i++){
    const a=(i+.5)*TAU/24
    const x=Math.sin(a)*9.48,z=Math.cos(a)*9.48
    const prev=(i-.5)*TAU/24
    for(const h of [.22,.51]){
      masonry.rod([x,h,z],[Math.sin(prev)*9.48,h,Math.cos(prev)*9.48],.069,stone,.066,6)
    }
    masonry.loft([[-.4,.24,.24,x,z],[.14,.235,.235,x,z],[.2,.16,.16,x,z],[.67,.16,.16,x,z],[.75,.215,.215,x,z],[.79,0,0,x,z]],stone,8)
    if(i%2===0){
      masonry.rod([x,.72,z],[x,1.24,z],.13,wood,.115,6)
      masonry.loft([[1.16,.29,.29,x,z],[1.24,.27,.27,x,z],[1.26,0,0,x,z]],gold,6)
      lamps.loft([[1.245,.208,.208,x,z],[1.61,.221,.221,x,z]],0xff9735,6)
      for(let j=0;j<6;j++){
        const dx=Math.sin(j*TAU/6)*.219,dz=Math.cos(j*TAU/6)*.219
        masonry.rod([x+dx,1.21,z+dz],[x+dx,1.64,z+dz],.019,wood,.019,4)
      }
      masonry.loft([[1.61,.36,.36,x,z],[1.735,.175,.175,x,z],[1.94,.008,.008,x,z]],tile,6)
      const light=new THREE.Sprite(material)
      light.position.set(x*.975,1.44,z*.975)
      sprites.push(light)
      grounds.add(light)
    }
  }
  // Rock ledges anchor the trees and give depth below the parapet.
  for(let i=0;i<85;i++){
    const a=rand()*TAU,r=11.6+rand()*2.5
    const x=Math.sin(a)*r,z=Math.cos(a)*r,y=rand()*.72-.23
    masonry.loft([[-6,1.78,1.67,x,z],[y-.41,1.56,1.69,x+.08,z],[y,1.12,1.16,x,z],[y+.14,0,0,x,z]],0x232c3e,7)
  }
  const mist=mountainMist(rig)
  grounds.add(masonry.mesh(rig.scenery(.24)),lamps.mesh(rig.scenery(.12,1.1)),mist)
  return {grounds,update(time:number,eye:THREE.Vector3){
    rig.uniforms.windTime.value=time
    mist.visible=rig.uniforms.fineDetail.value
    sprites.forEach((s,i)=>{
      s.visible=s.position.distanceToSquared(eye)>6.25
      s.scale.setScalar(2.65+Math.sin(time*7+i*2)*.096+.09*Math.sin(time*17+i))
    })
  }}
}
