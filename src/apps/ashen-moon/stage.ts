import * as THREE from 'three'
import type { Duel, DuelEvent } from './duel'
import { effects } from './effects'
import { fighterView } from './fighterView'
import { phase } from './finale'
import { battleCamera, frameBattleHud, menuCamera, practiceCamera, type BattleViewport } from './framing'
import { ComboPractice } from './practice'
import { lightRig } from './geometry'
import { createLeafDrift } from './leaves'
import { RenderQuality } from './quality'
import { groundCue } from './rupture'
import { makeNoise, makeSky } from './sky'
import { stormVeil } from './storm'
import { glowTexture, temple } from './temple'
import { terrace } from './terrace'

export function createStage(canvas:HTMLCanvasElement, redraw:()=>void) {
  const renderer=new THREE.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance'})
  // Keep the hand-authored armor and effect highlights inside a filmic range.
  // Explicit sRGB output also keeps the procedural palette consistent across
  // browsers whose WebGL defaults differ.
  renderer.toneMapping=THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure=1.02
  renderer.outputColorSpace=THREE.SRGBColorSpace
  const scene=new THREE.Scene()
  const camera=new THREE.PerspectiveCamera(43,1,.055,125)
  const frameDuel=battleCamera(camera)
  const noise=makeNoise(), glow=glowTexture()
  const rig=lightRig(noise)
  const quality=new RenderQuality()
  const player=fighterView(false,rig),rival=fighterView(true,rig)
  let viewport:BattleViewport | undefined
  function setViewport(area:typeof viewport){viewport=area}
  const sky=makeSky(noise,rig.uniforms.veil),floor=terrace(rig,noise)
  const world=temple(rig,glow)
  const petals=createLeafDrift()
  const fx=effects(rig,player,rival)
  const fitHud=frameBattleHud(camera,[player,rival],fx.blades)
  const events:DuelEvent[]=[]
  rig.light.actors.add(player.root,rival.root)
  scene.add(sky.mesh,world.grounds,floor.mesh,petals.mesh,rig.light.actors,fx.group)

  let width=0,height=0,density=0,reflectAge=0
  let pendingResize=true
  let time=0,shake=0,zoom=0
  let frameShake=0,frameZoom=0
  function needsResize() {
    return pendingResize || density!==window.devicePixelRatio
  }
  function resize() {
    // Quality and display density can change before the layout notification.
    // Keep using the last measured layout until the HUD is ready too.
    if(pendingResize){
      width=Math.max(canvas.clientWidth,1)
      height=Math.max(canvas.clientHeight,1)
      pendingResize=false
    }
    density=window.devicePixelRatio
    camera.aspect=width/height
    const ratio=Math.min(density,1.65,Math.sqrt(2200000/(width*height))) * quality.scale
    renderer.setDrawingBufferSize(width,height,ratio)
    reflectAge=1
    floor.reflection.setSize(Math.ceil(width*ratio*.4),Math.ceil(height*ratio*.4))
    petals.setQuality(quality.scale)
    fx.setQuality(quality.scale)
    rig.light.setQuality(quality.scale)
    rig.uniforms.fineDetail.value=quality.scale>=.8
  }
  // ResizeObserver can run after the animation frame, but before paint.
  // Replace the old frame now so the browser never stretches or clears it.
  const observer=new ResizeObserver(()=>{
    pendingResize=width!==Math.max(canvas.clientWidth,1) || height!==Math.max(canvas.clientHeight,1)
    if(pendingResize)redraw()
  })
  observer.observe(canvas)

  function play(e:DuelEvent){
    events.push(e)
    if(e.effect==='parry'||e.effect==='break'||e.effect==='kill'){
      shake=.075
      zoom=.34
    }else if(e.effect==='hit'){
      shake=Math.max(shake,.032+(e.damage>20?.028:0))
      zoom=Math.max(zoom,.18)
    }else if(e.effect==='block'){
      shake=Math.max(shake,.017)
    }else if(e.effect==='cast'&&e.move==='storm'){
      zoom=-.66
    }
  }

  function draw(d:Duel,menu:boolean,dt:number,ending:number,snap:boolean){
    if(menu){
      menuCamera(camera,time)
      sky.mesh.material.uniforms.moonX.value=camera.aspect<1?-.055:.31
    }else{
      if(d instanceof ComboPractice)practiceCamera(camera,d,height,frameZoom,frameShake,time)
      else{
        frameDuel(d,dt,ending,frameZoom,frameShake,time,snap)
        fitHud(viewport,dt,snap,ending,d.player.time)
      }
      sky.mesh.material.uniforms.moonX.value=.22
    }
    world.update(time,camera.position)
    reflectAge+=dt
    const reflectionHz=menu?24:quality.scale<.8?18:32
    if(snap||reflectAge>=1/reflectionHz){
      floor.reflect(renderer,scene,camera)
      reflectAge=0
    }
    renderer.render(scene,camera)
  }

  function render(d:Duel,menu:boolean,dt:number,ending:number,snap=false) {
    if((!snap&&!ending&&quality.sample(dt))||needsResize())resize()
    // A resize reuses the last pose, hit effects and camera impulse. Passing
    // a zero step to the skeleton would reset its interpolation.
    if(!dt&&!snap)return draw(d,menu,0,ending,false)
    // Measure real frame time before slowing the camera, trails and hit effects.
    const training=d instanceof ComboPractice
    if(training)dt*=d.speed
    const p=d.player,r=d.rival
    const speed=d.outcome?.23+.77*phase(ending,.08,.68):d.freeze>0?.08:1
    const t=dt*speed
    time+=t
    const u=rig.uniforms
    if(snap){
      zoom=shake=0
    }
    frameShake=shake
    frameZoom=zoom
    shake*=Math.exp(-dt*15)
    zoom*=Math.exp(-dt*7)
    const cool = 1-phase(ending,.11,.58)
    const stowed = 1-phase(ending,1.06,1.78)
    u.fire.value=(r.move==='fallen'?cool:stowed)*((d.enraged?.64:.26)+(r.move==='crush'||r.move==='thrust'?.62*cool:0))
    u.veil.value=stormVeil(p,ending)
    u.ice.value=menu?.39:(p.move==='fallen'?cool:stowed)*(.24+(p.move==='dash'?.72:0)*cool+.69*u.veil.value)
    player.animate(p,time,snap?0:t,menu,ending)
    rival.animate(r,time,snap?0:t,menu,ending)
    player.trunk.localToWorld(u.hero.value.set(0,.16,0))
    rival.trunk.localToWorld(u.boss.value.set(0,.12,0))
    player.weapon.localToWorld(u.blade.value.set(0,0,.61))
    rival.weapon.localToWorld(u.ember.value.set(0,0,.73))
    // Dispatch after posing both swords, including on the first frame of hit stop.
    if(snap)fx.clear(p,r)
    for(const event of events){
      const cue=groundCue(event,event.enemy?rival.weapon:player.weapon)
      petals.react(cue)
      fx.play(cue)
    }
    if(!snap||events.length)fx.update(p,r,t,ending>.17)
    events.length=0
    petals.update(time)
    sky.mesh.material.uniforms.time.value=time
    floor.mesh.material.uniforms.time.value=time
    fx.group.visible=!menu
    rig.light.capture(renderer,u.hero.value,u.boss.value)
    draw(d,menu,dt,ending,snap)
  }

  function dispose(){
    observer.disconnect()
    const assets=new Set<THREE.BufferGeometry|THREE.Material>()
    scene.traverse(obj=>{
      if(obj instanceof THREE.Mesh||obj instanceof THREE.Sprite||obj instanceof THREE.Points){
        assets.add(obj.geometry)
        if(Array.isArray(obj.material)) obj.material.forEach(mat=>assets.add(mat))
        else assets.add(obj.material)
        if(obj instanceof THREE.InstancedMesh) obj.dispose()
      }
    })
    assets.forEach(asset=>asset.dispose())
    for(const texture of [glow,noise,sky.ridges,floor.stone,floor.reflection])texture.dispose()
    rig.light.dispose()
    renderer.dispose()
  }
  function clear(){
    events.length=0
    petals.clear()
  }
  return {render,play,clear,dispose,needsResize,setViewport}
}
