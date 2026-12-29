import * as THREE from 'three'
import type { CanyonLight } from './canyonLight'
import { clamp, rapids, riverCenter, standingWave } from './course'
import { hash, outputColor } from './environment'
import type { RunPose } from './motion'
import { reefs } from './reefs'
import { rockFoam, swell, waveShader } from './river'

const bowCount = 360
const paddleCount = 96
const perRock = 96

// 艇首粒子在发射时写入世界空间初值。固定的礁石按里程排列。
function droplets(bow: boolean) {
  const count = bow ? bowCount + paddleCount : perRock * reefs.length
  const geometry = new THREE.BufferGeometry()
  const position = new THREE.BufferAttribute(new Float32Array(count * 3), 3)
  const velocity = new THREE.BufferAttribute(new Float32Array(count * 3), 3)
  const spread = new THREE.BufferAttribute(new Float32Array(count * 3), 3)
  const energy = new THREE.BufferAttribute(new Uint8Array(count * 2), 2, true)
  for (let i = 0; i < count; i++) {
    const seed = i * 7
    const side = i % 2 ? 1 : -1
    const fraction = !bow ? 0 : i < bowCount ? i / bowCount : (i-bowCount) / paddleCount
    const a = hash(seed)
    const b = hash(seed + 1)
    const c = hash(seed + 2)
    if (bow) {
      position.setXYZ(i, side * (0.44 + a * 0.36), 0.055, -1.78 + a * 0.56)
      velocity.setXYZ(i, side * (0.34 + c * 1.4), 1.72 + b * 1.32 + fraction * 1.98, 0.48 + hash(seed + 3) * 1.85)
    } else {
      const { at, center, radius, slope } = reefs[Math.floor(i / perRock)]
      const angle = a * 1.61
      const r = radius + 0.08 + 0.32 * c
      const d = at - Math.cos(angle) * r / 0.85
      const x = center + slope * (d - at) + side * Math.sin(angle) * r
      position.setXYZ(i, x, .026 + standingWave(x, d), -d)
      energy.setXY(i, rapids(d), rockFoam(r - radius))
      velocity.setXYZ(i, side * (0.48 + c * 1.1), 1.18 + b * 1.62 + 0.74 * rapids(at), 0.62 - 1.87 * a)
    }
    const diameter = hash(seed + 4) < 0.12 ? 0.08 + c * 0.13 : 0.005 + hash(seed + 5) * 0.017
    spread.setXYZ(i, hash(seed + 6), diameter, fraction)
  }
  geometry.setAttribute('position', position)
  geometry.setAttribute('velocity', velocity)
  geometry.setAttribute('spread', spread)
  geometry.setAttribute('energy', energy)
  return geometry
}

// 只在发射的瞬间取艇姿。水滴继承艇的平动速度，之后转向或撞岩不会再拖动它。
function emitter(geometry: THREE.BufferGeometry, raft: THREE.Group, blade: THREE.Vector4) {
  const position = geometry.getAttribute('position') as THREE.BufferAttribute
  const velocity = geometry.getAttribute('velocity') as THREE.BufferAttribute
  const spread = geometry.getAttribute('spread') as THREE.BufferAttribute
  const origin = position.clone()
  const launch = velocity.clone()
  const seeds = spread.clone()
  const next = new Float64Array(position.count)
  const lastBlade = new THREE.Vector4(0,0,0,0)
  const point = new THREE.Vector3(), speed = new THREE.Vector3()
  const last = new THREE.Vector3(), orientation = new THREE.Quaternion(), rotation = new THREE.Quaternion()
  const center = new THREE.Vector3()
  let previous = -Infinity
  let seconds = -Infinity
  for (const attr of [position, velocity, spread]) attr.setUsage(THREE.DynamicDrawUsage)
  return (run: RunPose, now: number, power: number, reduced: boolean) => {
    const dt = now-previous
    const reset = dt < 0 || dt > .15 || run.seconds < seconds || last.distanceToSquared(raft.position) > 25
    const d = run.meters
    const dx = run.drift + run.speed * (riverCenter(d+.5)-riverCenter(d-.5))
    const vy = reset || dt <= 0 ? 0 : clamp((raft.position.y-last.y)/dt,-1,1)
    let changed = false, count = 0
    const paddlePower = blade.w * (reduced ? .31 : 1)
    const side = Math.sign(blade.x-raft.position.x)
    for (let i=0; i<position.count; i++) {
      const paddle = i >= bowCount
      if (reset) {
        next[i] = now + seeds.getX(i)*(paddle ? .08 : .49)
        spread.setX(i, -10)
        changed = true
      }
      if (now >= next[i]) {
        const when = next[i]
        const strength = (paddle ? paddlePower : power)-seeds.getZ(i)
        if (strength > 0 && run.speed > 0) {
          const t = dt > 0 ? clamp((when-previous)/dt,0,1) : 1
          if (paddle) {
            // 桨刃切浪时在实际交点发射。离开水面后，旧水滴继续飞行，不随下一桨横跳。
            point.set(blade.x,blade.y,blade.z)
            if (lastBlade.w > 0 && !reset) point.lerp(center.set(lastBlade.x,lastBlade.y,lastBlade.z),1-t)
            point.x += origin.getX(i)*.085
            point.z += (seeds.getX(i)-.5)*.16
            speed.fromBufferAttribute(launch,i)
            speed.x += side*.53
            speed.y *= .68
            speed.z += 1.26
          } else {
            center.lerpVectors(last,raft.position,t)
            rotation.slerpQuaternions(orientation,raft.quaternion,t)
            point.fromBufferAttribute(origin,i).applyQuaternion(rotation).add(center)
            speed.fromBufferAttribute(launch,i).applyQuaternion(rotation)
          }
          speed.x += dx*.95
          speed.y = Math.max(1.2,speed.y+vy*.44)
          speed.z -= run.speed*.965
          position.setXYZ(i,point.x,point.y,point.z)
          velocity.setXYZ(i,speed.x,speed.y,speed.z)
          spread.setXYZ(i,when,seeds.getY(i),Math.min(1,strength/.11))
          next[i] = when + speed.y*2/9.81
          changed = true
        } else next[i] = now+(paddle ? .016+.055*seeds.getX(i) : .08+.07*seeds.getX(i))
      }
      if (now-spread.getX(i) < 2*velocity.getY(i)/9.81) count = i+1
    }
    if (changed) position.needsUpdate = velocity.needsUpdate = spread.needsUpdate = true
    geometry.setDrawRange(0,count)
    previous = now
    seconds = run.seconds
    lastBlade.copy(blade)
    last.copy(raft.position)
    orientation.copy(raft.quaternion)
  }
}

export function createSpray(scene: THREE.Scene, raft: THREE.Group, clock: THREE.IUniform<number>,
  light: CanyonLight, blade: THREE.Vector4) {
  const pixels = { value: 1 }
  const material = new THREE.ShaderMaterial({
    uniforms: { uTime: clock, uPixels: pixels, uCanyon: { value: light.texture } },
    transparent: true, depthWrite: false,
    vertexShader: /* glsl */`
      uniform float uTime;
      uniform float uPixels;
      attribute vec3 velocity;
      attribute vec3 spread;
      attribute vec2 energy;
      varying vec4 vColor;
      varying vec3 vStreak;
      ${light.shader}
      ${waveShader}
      void main() {
        float duration = 2.0 * velocity.y / 9.81;
        bool bow = energy.y == 0.;
        float age = bow ? (uTime - spread.x)/duration : fract(uTime / duration + spread.x);
        if (age < 0. || age >= 1.) {
          gl_Position = vec4(2.,2.,2.,1.);
          gl_PointSize = 1.;
          return;
        }
        float t = age * duration;
        vec3 p = position + t * velocity - vec3(0.0, 4.905 * t * t, 0.0);
        // 礁石水滴从喷出时的浪面起跳。
        if (energy.y > 0.0) {
          p.y += riverWave(position.x, -position.z, energy, uTime - t, cameraPosition.z - position.z).x;
        }
        vec4 world = modelMatrix * vec4(p, 1.0);
        vec4 view = viewMatrix * world;
        float depth = max(0.4, -view.z);
        // 以投影后的速度为方向拉长水滴。雾滴更大、更淡，避免变成一圈白点。
        vec3 speed = mat3(modelViewMatrix) * (velocity - vec3(0.0, 9.81 * t, 0.0));
        vec2 projected = speed.xy + speed.z * view.xy / depth;
        float mist = step(0.07, spread.y);
        float size = spread.y + min(0.026, length(projected) * 0.006) * (1.0 - mist);
        vStreak = vec3(projected / max(0.001, length(projected)), size / spread.y);
        float alpha = smoothstep(0.0, 0.14, age) * (1.0 - smoothstep(0.5, 1.0, age));
        alpha *= (bow ? spread.z : 1.) * (1.0 - smoothstep(16.0, 42.0, depth));
        vec3 tint = mix(vec3(0.48, 0.77, 0.89), vec3(1.85, 1.71, 1.43), exposureAt(world.xyz));
        vColor = vec4(tint, alpha * mix(0.86, 0.12, mist));
        gl_PointSize = clamp(size * uPixels * projectionMatrix[1][1] * 0.5 / depth, 1.0, 46.0);
        gl_Position = projectionMatrix * view;
      }
    `,
    fragmentShader: /* glsl */`
      varying vec4 vColor;
      varying vec3 vStreak;
      void main() {
        vec2 p = (gl_PointCoord - 0.5) * vec2(2.0, -2.0);
        float width = dot(p, vec2(-vStreak.y, vStreak.x));
        float radius = dot(p, p) + width * width * (vStreak.z * vStreak.z - 1.0);
        float fade = 1.0 - smoothstep(0.0, 1.0, radius);
        gl_FragColor = vec4(vColor.rgb, fade * vColor.a);
        ${outputColor}
      }
    `,
  })
  const bow = new THREE.Points(droplets(true), material)
  const jets = new THREE.Points(droplets(false), material)
  bow.name = 'bow-spray'
  jets.name = 'rock-spray'
  bow.frustumCulled = jets.frustumCulled = false
  scene.add(jets, bow)
  const emit = emitter(bow.geometry,raft,blade)
  return (run: RunPose, height: number, reducedMotion: boolean) => {
    const d = run.meters
    const yaw = raft.rotation.y
    const wave = swell(raft.position.x - 1.85 * Math.sin(yaw), d + 1.85 * Math.cos(yaw), clock.value)
    const impact = clamp((run.immunity - 1.32) * 3, 0, 1)
    const pressure = run.speed / 33 + 0.3 * rapids(d) + 0.72 * (wave - raft.position.y) + 0.84 * impact
    const power = run.y > .38 ? 0 : clamp(pressure + 1.7*run.cooldown, 0.12, reducedMotion ? 0.42 : 1.1)
    pixels.value = height
    bow.visible = run.speed > 0
    emit(run, clock.value, power, reducedMotion)
    let first = 0
    while (first < reefs.length && reefs[first].at < d - 5) first++
    let end = first
    while (end < reefs.length && reefs[end].at <= d + 48) end++
    jets.visible = first < end
    jets.geometry.setDrawRange(first * perRock, (end - first) * perRock)
  }
}
