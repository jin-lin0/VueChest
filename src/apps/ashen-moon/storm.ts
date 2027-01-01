import * as THREE from 'three'
import { attacks, type Fighter } from './duel'
import { phase } from './finale'
import { Carving, saturate, type Point } from './geometry'

const count = attacks.storm.beats.length
export const fanSpread = (time: number) => phase(time,0,.185)

// A double-edged, hollow-ground blade with two gilded quillons. Local +Y
// points towards the tip. Keep one geometry and one draw for all five swords.
export function spiritSwords() {
  const sword = new Carving()
  const section = (y: number, w: number, d: number): Point[] => [
    [-w,y,0], [-w*.58,y,d*.66], [0,y,d], [w*.58,y,d*.66], [w,y,0],
    [w*.58,y,-d*.66], [0,y,-d], [-w*.58,y,-d*.66],
  ]
  const profiles = [section(-.32,.063,.029),section(-.19,.083,.035),
    section(.41,.049,.021)]
  const tip: Point = [0,.71,0]
  const facets = [0xffffff,0x609ecc,0xb7f6ff,0xffffff,0xfff6cb,0x609ecc,0xb7f6ff,0xffffff]
  for (let j=1; j<=profiles.length; j++) {
    const a = profiles[j-1], b = profiles[j]
    for (let i=0; i<8; i++) {
      const k = (i+1)%8
      if (b) sword.quad(a[i],a[k],b[k],b[i],facets[i])
      else sword.tri(a[i],a[k],tip,facets[i])
    }
  }
  const gold = 0xffad3b
  sword.rod([0,-.65,0],[0,-.32,0],.028,0x3f3d5e,.035)
  sword.loft([[-.75,0,0],[-.67,.059,.059],[-.6,.026,.026]],gold,6)
  for (let j=0; j<4; j++) {
    const y = -.56+j*.057
    sword.rod([0,y,0],[0,y+.015,0],.035,gold,.035,6)
  }
  for (const s of [-1,1]) {
    sword.rod([0,-.32,0],[s*.165,-.295,0],.074,gold,.041,5)
    sword.rod([s*.165,-.295,0],[s*.235,-.175,0],.043,0xffeb9f,0,5)
    sword.rod([0,-.3,s*.041],[0,-.125,s*.032],.034,0xffffd3,0,4)
    sword.rod([0,-.11,s*.034],[0,.39,s*.021],.012,0xfaffff,.005,4)
  }
  const material = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: { firstSword: { value: 0 } },
    vertexShader: `
      uniform int firstSword;
      attribute vec3 color;
      varying vec3 tint;
      void main(){
        mat4 model = modelMatrix*instanceMatrix;
        vec4 world = model*vec4(position,1.);
        vec3 n = normalize(mat3(model)*normal);
        float edge = 1.-abs(dot(n,normalize(cameraPosition-world.xyz)));
        vec3 ice = mix(vec3(.1,.71,1.),vec3(1.,.61,.17),step(3.5,float(firstSword+gl_InstanceID)));
        tint = color;
        if (position.y>-.321 && color.b>.7){
          tint = mix(ice,vec3(.95,1.,1.),smoothstep(.52,1.,color.r));
          tint += .2*edge*edge;
        }
        gl_Position = projectionMatrix*viewMatrix*world;
      }`,
    fragmentShader: `
      varying vec3 tint;
      void main(){ gl_FragColor=vec4(tint,1.); }`,
  })
  const blades = new THREE.InstancedMesh(sword.geometry(), material, count)
  blades.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  blades.visible = blades.frustumCulled = false
  return blades
}

export function stormVeil(p: Fighter, ending: number) {
  if (p.move !== 'storm') return 0
  return phase(p.time,0,.23) * (1-phase(p.time,1.04,1.43)) * (1-phase(ending,.03,.49))
}

// A fan behind the shoulders folds in from alternating sides. Cubic tangents
// on either side of the strike match, including on the descending last stroke.
export function swordFlight(index: number) {
  const final = index === count-1
  const side = final ? 0 : (index%2 ? -1 : 1)
  const outer = index<2
  const beat = attacks.storm.beats[index]
  const duration = final ? .25 : .2
  const start = new THREE.Vector3(), control = new THREE.Vector3()
  const mark = new THREE.Vector3(), through = new THREE.Vector3()
  const direction = new THREE.Vector3()
  let pinned = false
  function aim(p: Fighter, target: {x: number; y: number; z: number}, yaw: number, pin: boolean) {
    if (pinned) return
    pinned = pin
    const s=Math.sin(yaw), c=Math.cos(yaw)
    const open = fanSpread(p.time)
    // Spread behind the shoulders before turning the tips inward. Keep the
    // central tip above the crown even at the apex of the spinning jump.
    const wing = side * (outer ? 1.06 : .8)*open
    const height = 1.54+open*(final ? 1.23 : outer ? .24 : .83)
    const back = .81-.49*open*open
    const inward = .53*side*open*open
    start.set(p.x+wing*c-back*s, height, p.z-wing*s-back*c)
    direction.set(.75*s-inward*c,final ? -.6 : -.39,.75*c+inward*s).normalize()
    control.copy(start).addScaledVector(direction,-.49)
    control.y+=.26
    const near = 1-phase((target.x-p.x)*s+(target.z-p.z)*c,.74,2.1)
    mark.set(target.x,target.y,target.z)
    if (final) {
      // Route the close finisher through the shoulder-side gap instead of
      // placing its guard on top of the held blade. The small diagonal keeps
      // the impact inside the existing contact radius.
      const offset = .08*near
      mark.x += offset*(s-c)
      mark.z += offset*(c+s)
    }
    // A close guard can put the mark less than a metre ahead of the caster.
    // Sweep in from the side so the hilt clears the brim. Use the same
    // tangent on exit to keep the strike and its trail continuous.
    const forward = .72-(final ? .28 : .96)*near
    const cross = side*(outer ? -.84 : -.5)
    const drop = final ? -.83 : outer ? -.18 : -.43
    through.set(forward*s+cross*c,drop,forward*c-cross*s).normalize().multiplyScalar(final ? 1.04 : 1.58-.24*near)
  }
  function sample(t: number, out: THREE.Vector3) {
    const u = saturate(1+(t-beat)/duration)
    if (u>=1) {
      const k = saturate((t-beat)/duration)
      return out.copy(mark).addScaledVector(through,1-(1-k)**3)
    }
    const v=1-u
    return out.copy(start).multiplyScalar(v*v*v).addScaledVector(control,3*u*v*v)
      .addScaledVector(mark,u*u*(3-2*u)).addScaledVector(through,-3*u*u*v)
  }
  const ahead = new THREE.Vector3()
  function pose(t: number, blade: THREE.Object3D) {
    const age = t-beat
    const size = phase(t,index*.012,.13+index*.012)*(1-phase(age,.012,.164))
    const scale = (final ? 1.18 : .94)*size
    sample(t,blade.position)
    sample(t+.001,ahead).sub(blade.position).normalize()
    ahead.lerp(direction,1-phase(age,-duration,-duration*.58)).normalize()
    blade.quaternion.setFromUnitVectors(axis,ahead)
    // Roll the outer quillons past the sword arm.
    blade.rotateY(index*.9 + .58*t + (outer ? Math.PI/2 : 0))
    blade.scale.setScalar(scale)
    blade.updateMatrix()
    return size
  }
  return { aim, sample, pose, reset() { pinned=false } }
}

const axis = new THREE.Vector3(0,1,0)
