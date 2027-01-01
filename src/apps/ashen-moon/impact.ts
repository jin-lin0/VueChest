import * as THREE from 'three'
import { isCleave, type DuelEvent } from './duel'

const capacity = 2
export const impactShader = `
  uniform int impactCount;
  uniform vec3 impactPoint[${capacity}], impactColor[${capacity}];
  uniform float flash;
`

// Two blades can connect on the same tick. Draw both flares in one pass and
// feed the same world positions and fading light into armour and wet stone.
export function impact() {
  const lights = () => Array.from({ length: capacity }, () => new THREE.Vector3())
  const uniforms = {
    impactCount: { value: 0 },
    impactPoint: { value: lights() },
    impactColor: { value: lights() },
    flash: { value: 0 },
  }
  const geometry = new THREE.PlaneGeometry(2,2)
  const shape = new THREE.InstancedBufferAttribute(new Float32Array(capacity*4),4)
  geometry.setAttribute('shape',shape)
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `
      attribute vec4 shape;
      varying vec2 v, halo;
      varying vec3 hue;
      varying float age, opacity;
      void main() {
        vec4 centre=modelViewMatrix*instanceMatrix[3];
        float a=shape.x;
        float size=shape.y;
        age=shape.z;
        opacity=shape.w;
        hue=instanceColor;
        float radius=size==2.1 ? 2. : 1.2;
        vec2 p=position.xy*max(vec2(radius),size*vec2(1.,.58));
        v=p/(max(.01,size)*vec2(1.,.58));
        halo=p/radius;
        mat2 turn=mat2(cos(a),sin(a),-sin(a),cos(a));
        centre.xy+=turn*p;
        centre.z+=.08;
        gl_Position=projectionMatrix*centre;
      }`,
    fragmentShader: `
      varying vec2 v, halo;
      varying vec3 hue;
      varying float age, opacity;
      void main() {
        vec2 p=v*vec2(1.,.58);
        float r=length(p);
        float fade=1.-smoothstep(0.,1.,age);
        float ray=exp(-abs(p.y)*165.-abs(p.x)*3.7);
        float crossRay=exp(-abs(p.x+.31*p.y)*192.-abs(p.y)*9.);
        float glow=exp(-r*12.);
        float white=exp(-r*38.)+.64*ray+.38*crossRay;
        float wave=exp(-abs(r-.062-.39*age)*112.)*(1.-age);
        float iris=1.-smoothstep(.63,1.,length(v));
        vec3 light=hue*(.51*glow+.4*wave+ray)+vec3(1.,.94,.78)*white;
        float soft=exp(-length(halo)*4.1)*opacity*(1.-smoothstep(.75,1.,length(halo)));
        gl_FragColor=vec4(light*fade*iris+hue*soft,1.);
      }`,
  })
  const mesh = new THREE.InstancedMesh(geometry,material,capacity)
  mesh.frustumCulled = mesh.visible = false
  mesh.count = 0
  const matrix = new THREE.Matrix4()
  const slots = Array.from({ length: capacity }, () => ({
    point: new THREE.Vector3(), hue: new THREE.Color(), light: new THREE.Vector3(),
    time: 1, duration: 0, power: 0, size: 0, angle: 0,
  }))

  function play(e: DuelEvent, color: number) {
    const y = e.y ?? 1.18
    // Break and kill events can immediately follow a hit at the same point.
    const same = slots.find(s => s.time===0 && s.point.x===e.x && s.point.y===y && s.point.z===e.z)
    const slot = same ?? slots.find(s => s.time >= s.duration) ??
      slots.reduce((a,b) => a.time > b.time ? a : b)
    const counter = e.effect==='parry' || e.effect==='break' || e.effect==='kill'
    const dodge = e.effect==='dodge'
    const heavy = e.damage>=20
    slot.time = 0
    slot.point.set(e.x,y,e.z)
    slot.hue.setHex(color)
    slot.duration = dodge ? .24 : counter ? .26 : heavy ? .2 : .135
    slot.angle = counter ? .09 : (e.beat%2 ? -.46 : .46)
    slot.size = dodge ? 0 : counter ? 2.1 : heavy ? 1.49 : .98
    slot.power = dodge ? 0 : counter ? 1 : e.effect==='block' ? .43 : heavy ? .87 : .52
    if (e.effect!=='hit' || e.move==='storm') slot.light.set(1,.63,.24)
    else if (e.enemy || isCleave(e.move)) slot.light.set(1,.29,.062)
    else slot.light.set(.32,.81,1)
  }

  function update(dt: number) {
    mesh.count = uniforms.impactCount.value = uniforms.flash.value = 0
    for (const slot of slots) {
      if (slot.time>=slot.duration || (slot.time+=dt)>=slot.duration) continue
      const i = mesh.count++
      const t = slot.time
      mesh.setMatrixAt(i,matrix.makeTranslation(slot.point.x,slot.point.y,slot.point.z))
      mesh.setColorAt(i,slot.hue)
      shape.setXYZW(i,slot.angle,slot.size,slot.size ? t/slot.duration : 1,(slot.size ? .46 : .65)*Math.exp(-t*14))
      if (slot.power) {
        const j = uniforms.impactCount.value++
        const strength = slot.power*Math.exp(-t*12)*(1-(t/slot.duration)**4)
        uniforms.impactPoint.value[j].copy(slot.point)
        uniforms.impactColor.value[j].copy(slot.light).multiplyScalar(strength)
        uniforms.flash.value = Math.max(uniforms.flash.value,strength)
      }
    }
    mesh.visible = mesh.count>0
    if (mesh.visible) shape.needsUpdate = mesh.instanceMatrix.needsUpdate = mesh.instanceColor!.needsUpdate = true
  }
  return {mesh,uniforms,play,update}
}
