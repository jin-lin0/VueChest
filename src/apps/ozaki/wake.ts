import * as THREE from 'three'
import { hash, outputColor } from './environment'
import type { SnowSurface } from './skiContact'
import type { RunPose } from './motion'
import type { SetPiece } from './outdoors'
import { clamp } from './routes'
import { waterline } from './surfboard'

// 板刃掀起的雪粉或水雾。沿接触过的轨迹发射，转弯、离地和重开都不拖动旧粒子。
export function edgeSpray(ctx: SetPiece, support: SnowSurface | THREE.Mesh) {
  const water = typeof support==='function' ? null : waterline(support,ctx.lowPower)
  const snow = typeof support==='function' ? support : null
  const count = ctx.lowPower ? 320 : 640
  const geometry = new THREE.BufferGeometry()
  const position = new THREE.BufferAttribute(new Float32Array(count * 3), 3)
  const launch = new THREE.BufferAttribute(new Float32Array(count * 4), 4)
  const seed = new THREE.BufferAttribute(new Float32Array(count), 1)
  for (let i = 0; i < count; i++) {
    seed.setX(i, hash(i + 817))
    launch.setW(i, -2)
  }
  geometry.setAttribute('position', position.setUsage(THREE.DynamicDrawUsage))
  geometry.setAttribute('launch', launch.setUsage(THREE.DynamicDrawUsage))
  geometry.setAttribute('seed', seed)
  geometry.setDrawRange(0,0)
  const material = new THREE.ShaderMaterial({
    uniforms: ctx.uniforms,
    transparent: true, depthWrite: false,
    vertexShader: /* glsl */`
      attribute vec4 launch;
      attribute float seed;
      uniform float uTime;
      uniform float uPixels;
      varying vec2 vSprite;
      void main() {
        float t = uTime - launch.w;
        float life = .22 + seed * .48;
        vec3 point = position + launch.xyz * ((1. - exp(-2.1*t))/2.1);
        point.y -= 3.65 * t * t;
        vec4 eye = viewMatrix * vec4(point,1.);
        float mist = step(.72, seed);
        float size = mix(.011 + .045*seed, .11 + .46*t, mist);
        float fade = (1. - smoothstep(.2, 1., t/life))*smoothstep(0.,.026,t);
        vSprite = vec2(fade * mix(.92, .235, mist), seed);
        gl_Position = projectionMatrix * eye;
        gl_PointSize = clamp(uPixels * size * projectionMatrix[1][1] / max(1.,-2.*eye.z), 1., 78.);
        if (t < 0. || t > life) gl_Position = vec4(2.,2.,2.,1.);
      }
    `,
    fragmentShader: /* glsl */`
      varying vec2 vSprite;
      void main() {
        vec2 r = gl_PointCoord * 2. - 1.;
        float mask = 1.-smoothstep(.0,1.,dot(r,r));
        vec3 tint = mix(vec3(.54,.79,.94),vec3(1.65,1.58,1.32),vSprite.y);
        gl_FragColor = vec4(tint, vSprite.x*mask);
        ${outputColor}
      }
    `,
  })
  const plume = new THREE.Points(geometry, material)
  plume.renderOrder = 7
  plume.frustumCulled = false
  plume.name = 'edge-spray'
  ctx.scene.add(plume)

  const last = new THREE.Vector3()
  const center = new THREE.Vector3()
  const rotation = new THREE.Quaternion()
  const lastRotation = new THREE.Quaternion()
  const point = new THREE.Vector3()
  let touching = false
  let previous = -1, cursor = 0, remainder = 0, expires = 0
  function upload(start: number, size: number) {
    position.addUpdateRange(start*3,size*3)
    launch.addUpdateRange(start*4,size*4)
  }
  return (deck: THREE.Object3D, run: RunPose, contact: boolean, pressure: number, reduced: boolean) => {
    const now = ctx.uniforms.uTime.value
    const dt = now - previous
    const reset = dt < 0 || dt > .15 || last.distanceToSquared(deck.position) > 25 || run.seconds === 0
    if (reset) {
      // 重开后从头覆盖，旧槽位在写入前不会参加绘制，无需上传整张空表。
      for (let i = 0; i < geometry.drawRange.count; i++) launch.setW(i, -2)
      geometry.setDrawRange(0,0)
      position.clearUpdateRanges()
      launch.clearUpdateRanges()
      expires = 0
      // 发射侧、抛物线和粒径都由槽位决定，重开时从同一侧起步。
      cursor = 0
      remainder = 0
    }
    if (contact && !reset && dt > 0 && run.speed > 1) {
      // 落浪的第一簇水花只发射一次，不沿空中轨迹倒推。后续喷溅再按时间累积。
      const impact = water && !touching && run.landingTime>=0 && run.seconds>=run.landingTime ? run.landingForce : 0
      const force = clamp(.18 + Math.abs(run.lean)*.57 + pressure*.8 + impact*.55, 0, 1)
      remainder += impact ? count*impact*(reduced ? .021 : .075)
        : dt * count * (reduced ? .23 : .55 + force * 1.03)
      const attempts = Math.floor(remainder)
      remainder -= attempts
      const start = cursor
      let n = 0
      for (let j = 0; j < attempts; j++) {
        const i = cursor
        const t = impact ? 1 : (j + .5) / attempts
        center.lerpVectors(last, deck.position, t)
        rotation.slerpQuaternions(lastRotation, deck.quaternion, t)
        const side = i % 2 ? 1 : -1
        const strength = (.8 - .38*side*run.lean) * (1.13 + 3.3*force)
        const time = previous + t*dt
        const tail = hash(i+563)
        if (water && !water(point,center,rotation,side,tail,time)) continue
        cursor = (cursor + 1) % count
        n++
        if (snow) {
          point.set(side*.17,.06,.21+tail*.62).applyQuaternion(rotation).add(center)
          point.y = snow(point.x,-point.z)
          if (!Number.isFinite(point.y)) continue
        }
        position.setXYZ(i, point.x, point.y, point.z)
        launch.setXYZW(i, side * strength * (.48 + hash(i)), .56 + hash(i+531)*strength,
          (water ? -.48 : -.24) * run.speed + hash(i+122)*2, time)
      }
      if (n) {
        // 单帧最多发射约四分之一池，越过末端时分两段上传。
        const tail = Math.min(n,count-start)
        upload(start,tail)
        if (n>tail) upload(0,n-tail)
        position.needsUpdate = launch.needsUpdate = true
        geometry.setDrawRange(0,Math.min(count,geometry.drawRange.count+n))
        expires = now + .7 // 着色器中的最长寿命
      }
    }
    // 首帧以零个顶点预热缓冲区，后续待机或腾空至喷溅消散时跳过绘制。
    plume.visible = previous < 0 || now < expires
    last.copy(deck.position)
    lastRotation.copy(deck.quaternion)
    touching = contact
    previous = now
  }
}
