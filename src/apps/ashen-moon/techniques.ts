import * as THREE from 'three'
import { attacks, isCleave, stormMark, type DuelEvent, type Fighter } from './duel'
import { phase } from './finale'
import { spiritSwords, swordFlight } from './storm'
import { saturate, TAU } from './geometry'
import { rupture } from './rupture'

// Each ability has its own geometry and timing. Batch the ribbons into one
// dynamic draw per technique, including the hot core and the soft outer light.
function ribbons(count: number, tint: number, segments = 24) {
  const vertices = new Float32Array(count * (segments + 1) * 6)
  const tex = [], indices = []
  for (let i = 0; i < count; i++) {
    for (let j = 0; j <= segments; j++) {
      const v = (i * (segments + 1) + j) * 2
      tex.push(j / segments, -1, j / segments, 1)
      if (j) indices.push(v-2,v-1,v,v,v-1,v+1)
    }
  }
  const position = new THREE.BufferAttribute(vertices, 3).setUsage(THREE.DynamicDrawUsage)
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', position)
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(tex, 2))
  geometry.setIndex(indices)
  const material = new THREE.ShaderMaterial({
    uniforms: { tint: { value: new THREE.Color(tint) }, opacity: { value: 1 } },
    side: THREE.DoubleSide, transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending, forceSinglePass: true,
    vertexShader: `
      varying vec2 v;
      void main() {
        v=uv;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec2 v;
      uniform vec3 tint;
      uniform float opacity;
      void main() {
        float w = abs(v.y);
        float taper = pow(max(0.,sin(v.x*3.14159)),.43);
        float light = pow(1.-w, 2.)*.64;
        float core = 1.-smoothstep(.01,.1+fwidth(w),w);
        gl_FragColor=vec4(mix(tint,vec3(1.),core*.76),(light+core*.67)*taper*opacity);
      }`,
  })
  const mesh = new THREE.Mesh(geometry, material)
  mesh.visible = false
  mesh.frustumCulled = false
  function point(i: number, j: number, x: number, y: number, z: number, dx: number, dy: number, dz: number) {
    const v = (i * (segments + 1) + j) * 2
    position.setXYZ(v,x-dx,y-dy,z-dz)
    position.setXYZ(v+1,x+dx,y+dy,z+dz)
  }
  function show(opacity: number, active = count) {
    mesh.visible = opacity > .001 && active>0
    if (!mesh.visible) return
    geometry.setDrawRange(0,active*segments*6)
    material.uniforms.opacity.value = opacity
    position.needsUpdate = true
  }
  return { mesh, point, show, segments, count }
}

// Leave twisting threads at the actual departure point, even when a thrust
// is cut short by the opponent or the edge of the terrace.
function slipstream(enemy: boolean) {
  const wake = ribbons(7, enemy ? 0xff4911 : 0x38cfff)
  const start = new THREE.Vector3(), end = new THREE.Vector3()
  let life = 0
  function cast(e: DuelEvent) {
    start.set(e.x,.8,e.z)
    end.copy(start)
    life = .55
  }
  function update(f: Fighter, dt: number, ending: boolean) {
    if (life <= 0) return
    life -= dt
    const attack = enemy ? 'thrust' : 'dash'
    if (!ending && f.move === attack && f.time <= attacks[attack].beats[0]+.06) {
      end.set(f.x + Math.sin(f.yaw) * .85, 1.1, f.z + Math.cos(f.yaw) * .85)
      life = .34
    }
    const yaw = Math.atan2(end.x - start.x, end.z - start.z)
    const fade = saturate(life / .34)
    for (let i = 0; i < wake.count; i++) {
      for (let j = 0; j <= wake.segments; j++) {
        const t = 1 - fade * (1 - j / wake.segments)
        const angle = TAU * i / wake.count + t * 3
        const radius = (.37 + .11 * (i % 3)) * (1 - t*t)
        const w = i % 2 ? .06 : .13
        wake.point(i,j,
          start.x + t * (end.x - start.x) + Math.cos(yaw)*Math.sin(angle)*radius,
          start.y + t * (end.y - start.y) + Math.cos(angle)*radius,
          start.z + t * (end.z - start.z) - Math.sin(yaw)*Math.sin(angle)*radius,
          0, w, 0)
      }
    }
    wake.show(fade * saturate(start.distanceTo(end) - .82))
  }
  return { mesh: wake.mesh, cast, update }
}

function crescentStorm() {
  const beats = attacks.storm.beats
  const flights = beats.map((_,i) => swordFlight(i))
  const strokes = ribbons(beats.length, 0xffbc51, 30)
  const halos = ribbons(beats.length, 0x47dfff, 8)
  const blades = spiritSwords()
  const blade = new THREE.Object3D()
  const path = new THREE.Vector3(), side = new THREE.Vector3()
  const axis = new THREE.Vector3(0,1,0)
  const strikes: (DuelEvent | undefined)[] = []

  function clear() {
    strikes.length=0
    for (const flight of flights) flight.reset()
  }

  function play(e: DuelEvent) {
    if (e.move !== 'storm') return
    if (e.effect === 'cast') clear()
    if (e.effect === 'swing') strikes[e.beat-1]=e
  }

  function update(p: Fighter,r: Fighter,ending: boolean) {
    const active = !ending && p.move==='storm' && p.time < beats.at(-1)! + .24
    blades.count = 0
    blades.visible = halos.mesh.visible = strokes.mesh.visible = false
    if (!active) {
      if (strikes.length) clear()
      return
    }
    const target = stormMark(p,r)
    let trails = 0
    for (let i=0;i<beats.length;i++) {
      const flight = flights[i]
      const strike = strikes[i]
      if (strike) flight.aim(p,{x:strike.x,y:strike.y??1.18,z:strike.z},strike.yaw,true)
      else flight.aim(p,target,p.yaw,false)
      const age = p.time-beats[i]
      const size = flight.pose(p.time,blade)
      // The blades open and vanish in order. Keep the active interval packed
      // and its original index for the gold finisher, even after a frame skip.
      if (size>0) {
        if (!blades.count) blades.material.uniforms.firstSword.value = i
        blades.setMatrixAt(blades.count,blade.matrix)
        side.set(1,0,0).applyQuaternion(blade.quaternion)
        for (let j=0;j<=halos.segments;j++) {
          const u = j/halos.segments
          const w = .24*size
          path.copy(axis).multiplyScalar((u-.48)*1.83).applyMatrix4(blade.matrix)
          halos.point(blades.count,j,path.x,path.y,path.z,side.x*w,side.y*w,side.z*w)
        }
        blades.count++
      }
      const width = (i===beats.length-1 ? .37 : .17) *
        phase(age,-.2,-.085) * (1-phase(age,.042,.24))
      if (!width) continue
      const s = Math.sin(strike?.yaw ?? p.yaw), c = Math.cos(strike?.yaw ?? p.yaw)
      for (let j=0;j<=strokes.segments;j++) {
        const v=j/strokes.segments
        const w=width*Math.sin(Math.PI*v)
        flight.sample(p.time-.18*(1-v),path)
        strokes.point(trails,j,path.x,path.y,path.z,c*w,(i%2 ? .7 : -.7)*w,-s*w)
      }
      trails++
    }
    halos.show(.34,blades.count)
    strokes.show(.81,trails)
    blades.visible=blades.count>0
    if (blades.visible) blades.instanceMatrix.needsUpdate=true
  }
  return { strokes: strokes.mesh, halos: halos.mesh, blades, play, update }
}

export function techniques(group: THREE.Group, noise: THREE.Texture) {
  const dash = slipstream(false), thrust = slipstream(true)
  const cleave = rupture(false, noise), crush = rupture(true, noise)
  const storm = crescentStorm()
  group.add(dash.mesh, thrust.mesh, storm.strokes, storm.halos, storm.blades)
  for (const burst of [cleave, crush]) group.add(burst.veins, burst.debris, burst.dust)
  function play(e: DuelEvent) {
    storm.play(e)
    if (e.effect==='cast' && e.move==='dash') dash.cast(e)
    if (e.effect==='cast' && e.move==='thrust') thrust.cast(e)
    if (e.effect==='swing' && isCleave(e.move)) cleave.land(e)
    if (e.effect==='swing' && e.move==='crush') crush.land(e)
  }
  function update(p: Fighter,r: Fighter,dt: number,ending: boolean) {
    dash.update(p,dt,ending)
    thrust.update(r,dt,ending)
    cleave.update(dt)
    crush.update(dt)
    storm.update(p,r,ending)
  }
  return {play,update,blades:storm.blades}
}
