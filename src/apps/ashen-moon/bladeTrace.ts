import * as THREE from 'three'
import { bladeCurve, bladeLength, guardOffset } from './costume'
import { attackOf, type Fighter } from './duel'

// Sample the edge every 12.5 ms in simulation time. Row zero follows the
// hand exactly. Remaining rows are fixed in world space until they expire.
const interval = 1/80
const rows = 15
const stride = 9

export function bladeTrace(weapon: THREE.Mesh, enemy: boolean) {
  const length = bladeLength(enemy)
  const points = new Float32Array(rows*stride)
  const last = new Float32Array(stride)
  const position = new THREE.BufferAttribute(points,3).setUsage(THREE.DynamicDrawUsage)
  const geometry = new THREE.BufferGeometry()
  const indices = [], uv = []
  for (let i=0;i<rows;i++) for (let j=0;j<3;j++) {
    uv.push(j/2,i/(rows-1))
    const v=i*3+j
    if (i && j) indices.push(v-4,v-3,v,v-4,v,v-1)
  }
  geometry.setAttribute('position',position)
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2))
  geometry.setIndex(indices)
  const material = new THREE.ShaderMaterial({
    uniforms: {
      hue: { value: new THREE.Vector3() },
      fade: { value: 1 },
      fraction: { value: 0 },
    },
    side: THREE.DoubleSide, transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending, forceSinglePass: true,
    vertexShader: `
      varying vec2 v;
      uniform float fraction;
      void main(){
        v=vec2(uv.x, max(0.,uv.y-(1.-fraction)/${rows-1}.));
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec2 v;
      uniform vec3 hue;
      uniform float fade;
      void main(){
        float edge=1.-v.x;
        float feather=smoothstep(.0,.31,edge);
        float filament=exp(-abs(v.x-.033)*92.);
        float thread=exp(-abs(v.x-.17-.025*sin(13.*v.y))*84.);
        float wash=(.32*edge+.46*exp(-v.x*11.)+.41*thread)*feather;
        float tail=1.-smoothstep(0.,.91,v.y);
        gl_FragColor=vec4(mix(hue,vec3(1.),filament*.83),(wash+filament)*fade*tail*tail);
      }`,
  })
  const mesh = new THREE.Mesh(geometry,material)
  mesh.visible = mesh.frustumCulled = false
  const point = new THREE.Vector3()
  let remainder = 0
  let previous: Fighter['move'] | undefined
  function update(f: Fighter, dt: number, ending: boolean) {
    const a = attackOf(f.move)
    const on = !ending && !!a && f.time>a.beats[0]-.23 && f.time<a.beats.at(-1)!+.22
    if (!on) {
      previous = undefined
      material.uniforms.fade.value -= dt*8
      if (ending || material.uniforms.fade.value <= 0) mesh.visible = false
      return
    }
    const hue = material.uniforms.hue.value
    if (f.move==='plunge') hue.set(1,.48,.075)
    else if (f.move==='rising') hue.set(.37,1,.79)
    else if (enemy || f.move==='cleave') hue.set(1,.27,.04)
    else if (f.move==='storm') hue.set(1,.7,.21)
    else hue.set(.12,.77,1)
    material.uniforms.fade.value = 1
    last.set(points.subarray(0,stride))
    weapon.updateWorldMatrix(true,false)
    for (let j=0;j<3;j++) {
      const t = 1-.43*j
      point.set(0,bladeCurve*t*t,guardOffset+length*t).applyMatrix4(weapon.matrixWorld).toArray(points,j*3)
    }
    if (previous!==f.move || dt>=interval*(rows-1)) {
      for (let i=1;i<rows;i++) points.copyWithin(i*stride,0,stride)
      remainder = 0
    } else if (dt>0) {
      remainder += dt
      const samples = Math.floor(remainder/interval)
      remainder -= samples*interval
      if (samples) points.copyWithin(stride*(1+samples),stride)
      for (let i=0;i<samples;i++) {
        const t = (remainder+i*interval)/dt
        for (let j=0;j<stride;j++) {
          points[(1+i)*stride+j] = THREE.MathUtils.lerp(points[j],last[j],t)
        }
      }
    }
    previous = f.move
    mesh.visible = true
    material.uniforms.fraction.value = remainder/interval
    position.needsUpdate = true
  }
  return { mesh,update }
}
