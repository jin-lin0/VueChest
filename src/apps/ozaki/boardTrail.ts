import * as THREE from 'three'
import type { SetPiece } from './outdoors'
import { clamp } from './routes'

const count = 128, density = 8

// 板刃按里程采样，避免帧率低时留下断点。16 米以外的记录由下一段轨迹覆盖。
export function boardTrail(ctx: SetPiece) {
  const data = new Float32Array(count*4)
  const texture = new THREE.DataTexture(data,count,1,THREE.RGBAFormat,THREE.FloatType)
  const head = { value: -1 }
  ctx.generated.push(texture)
  ctx.uniforms.uTracks = { value: texture }
  ctx.uniforms.uTrailHead = head
  const previous = new THREE.Vector4()
  const sample = new THREE.Vector4()
  return (meters: number, current: THREE.Vector4) => {
    const d = meters*density
    const reset = head.value < 0 || d < head.value || d-head.value > count/2 || meters === 0
    if (reset) {
      data.fill(0)
      texture.needsUpdate = true
    } else if (Math.floor(d)>Math.floor(head.value)) {
      for (let i=Math.floor(head.value)+1; i<=d; i++) {
        sample.lerpVectors(previous,current,clamp((i-head.value)/(d-head.value),0,1))
        // 起跳与落浪之间的路程没有触水，不能把落浪后的白沫插回空中那一段。
        if (ctx.stage===3 && (!previous.z || !current.z)) sample.z = 0
        sample.toArray(data,(i%count)*4)
      }
      texture.needsUpdate = true
    }
    previous.copy(current)
    head.value = d
  }
}

export const trailShader = /* glsl */`
  uniform highp sampler2D uTracks;
  uniform float uTrailHead;
  vec4 sampleTrail(float d) {
    float row = d * ${density}.;
    float age = uTrailHead-row;
    if (age < 1. || age > 124. || row<0.) return vec4(0.);
    int i = int(floor(row));
    vec4 a = texelFetch(uTracks,ivec2(i % ${count},0),0);
    vec4 b = texelFetch(uTracks,ivec2((i+1) % ${count},0),0);
    vec4 pair = mix(a,b,fract(row));
    pair.zw *= 1.-smoothstep(100.,124.,age);
    return pair;
  }
`
