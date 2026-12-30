import * as THREE from 'three'
import { hash, outputColor } from './environment'
import type { SetPiece } from './outdoors'
import { stages } from './routes'
import { breakerProfile, windWaves } from './surf'

// 喷雾的起点固定在浪脊和水帘边缘。只绘制镜头附近的水滴，转板时整条浪线不会跟着镜头转动。
export function spindrift(ctx: SetPiece) {
  const density = ctx.lowPower ? 14 : 32
  const count = (stages[3].length+64)*density
  const position = new THREE.BufferAttribute(new Float32Array(count*3),3)
  const seeds = new THREE.BufferAttribute(new Float32Array(count*4),4)
  for (let i=0;i<count;i++) {
    const d = (i+hash(i+97))/density
    const profile = breakerProfile(d)
    const t = i%3 ? .89+.11*hash(i+19) : profile.crest
    const lip = profile.lip(t)
    position.setXYZ(i,lip.x,lip.y,-d)
    seeds.setXYZW(i,hash(i+51),hash(i+314),hash(i+931),t)
  }
  const geometry = new THREE.BufferGeometry().setAttribute('position',position).setAttribute('seed',seeds)
  const material = new THREE.ShaderMaterial({
    uniforms: ctx.uniforms, transparent: true, depthWrite: false,
    vertexShader: /* glsl */`
      uniform float uTime;
      uniform float uPixels;
      uniform vec3 uSun;
      attribute vec4 seed;
      varying vec4 vDroplet;
      void main() {
        float life = .34+.61*seed.x;
        float t = fract(uTime/life+seed.y);
        float age = t*life;
        // 以抛出时刻的波高为起点，落回浪面后由深度测试遮住。
        float waveTime = uTime-age;
        vec3 p = position;
        vec2 slope = vec2(0.);
        ${windWaves}
        float crest = 1.-smoothstep(.82,.89,seed.w);
        float turbulence = sin(waveTime*7.2+p.z*.57);
        p.x -= (.9+3.1*seed.z+1.1*crest)*age+.23*turbulence;
        p.y += (1.23+3.54*seed.y+.7*turbulence)*age-4.905*age*age;
        p.z += (seed.z-.5)*age*2.2;
        vec4 eye = viewMatrix*vec4(p,1.);
        float depth = -eye.z;
        float alpha = sin(t*3.14159)*smoothstep(.6,2.8,depth)*(1.-smoothstep(21.,54.,depth));
        float sun = pow(max(dot(normalize(p-cameraPosition),uSun),0.),6.);
        vDroplet = vec4(mix(vec3(.53,.81,.96),vec3(2.45,1.66,.86),sun),alpha*(.44+.37*seed.z));
        gl_PointSize = clamp((.014+.094*seed.x*seed.x)*uPixels*projectionMatrix[1][1]/max(.6,2.*depth),1.,14.);
        gl_Position = projectionMatrix*eye;
      }
    `,
    fragmentShader: /* glsl */`
      varying vec4 vDroplet;
      void main() {
        vec2 q = 2.*gl_PointCoord-1.;
        float edge = 1.-smoothstep(.04,1.,dot(q,q));
        gl_FragColor = vec4(vDroplet.rgb,vDroplet.a*edge);
        ${outputColor}
      }
    `,
  })
  const spray = new THREE.Points(geometry,material)
  spray.frustumCulled = false
  spray.name = 'spindrift'
  spray.renderOrder = 7
  ctx.scene.add(spray)
  return (meters: number, reduced: boolean) => {
    spray.visible = !reduced
    const first = Math.max(0,Math.floor(meters)-9)*density
    geometry.setDrawRange(first,Math.min(count-first,70*density))
  }
}
