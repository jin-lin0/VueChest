import * as THREE from 'three'
import { bladeCurve, bladeLength, guardOffset } from './costume'
import { isCleave, type DuelEvent } from './duel'
import { phase } from './finale'
import { seeded, TAU } from './geometry'
import { TERRACE_RADIUS } from './terrace'

// Only the visual cue follows the tip. The combat simulation still resolves
// the shockwave from the fighter, including when the sword misses a target.
export function groundCue(event: DuelEvent, weapon: THREE.Mesh): DuelEvent {
  if (event.effect !== 'swing' || (!isCleave(event.move) && event.move !== 'crush')) return event
  const tip = weapon.localToWorld(new THREE.Vector3(0, bladeCurve, guardOffset + bladeLength(event.enemy)))
  const radius = TERRACE_RADIUS - .04
  const scale = radius / Math.max(radius, Math.hypot(tip.x, tip.z))
  return { ...event, x: tip.x * scale, y: .04, z: tip.z * scale }
}

// Fixed branches in stone. A heat front runs along the cracks, so the pattern
// stays registered to the paving instead of stretching as the wave advances.
function fissures(rand: () => number, age: THREE.IUniform<number>, enemy: boolean) {
  const points: number[] = [], sides: number[] = [], indices: number[] = []
  function branch(x: number, z: number, heading: number, steps: number, width: number) {
    const dx = Math.cos(heading), dz = -Math.sin(heading)
    const fork = 3 + Math.floor(rand() * 5)
    let turn = 0, previous = 0
    for (let i = 0; i <= steps; i++) {
      if (i === fork && steps > 10) {
        branch(x, z, heading + (rand() < .5 ? -1 : 1) * (.4 + rand() * .7), 6, width * .42)
      }
      const w = width * (1 - i / steps) * (.62 + rand() * .55)
      const v = sides.length
      points.push(x - w * dx, 0, z - w * dz, x + w * dx, 0, z + w * dz)
      sides.push(-1, 1)
      if (i) indices.push(previous, previous + 1, v, v, previous + 1, v + 1)
      previous = v
      turn = -.42 * turn + (rand() - .5) * 1.32
      const step = .11 + rand() * .14
      x += Math.sin(heading + turn) * step
      z += Math.cos(heading + turn) * step
    }
  }
  for (let i = 0; i < 15; i++) branch(0, 0, TAU * (i + rand() * .7) / 15, 12 + i % 7, .07 + rand() * .073)
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
  geometry.setAttribute('side', new THREE.Float32BufferAttribute(sides, 1))
  geometry.setIndex(indices)
  const material = new THREE.ShaderMaterial({
    uniforms: { age, radius: { value: TERRACE_RADIUS }, heat: { value: new THREE.Color(enemy ? 0xff3411 : 0xff7216) } },
    side: THREE.DoubleSide, transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending, forceSinglePass: true,
    vertexShader: `
      attribute float side;
      varying float edge;
      varying vec2 world, local;
      void main() {
        edge = side;
        local = position.xz;
        vec4 p = modelMatrix * vec4(position,1.);
        world = p.xz;
        gl_Position = projectionMatrix * viewMatrix * p;
      }`,
    fragmentShader: `
      uniform float age, radius;
      uniform vec3 heat;
      varying float edge;
      varying vec2 world, local;
      void main() {
        float r = length(local);
        float t = age - .048*r - .009*r*r;
        float hot = exp(-max(t,0.)*6.);
        float w = abs(edge);
        float core = 1.-smoothstep(.04,.18+.2*hot+fwidth(edge),w);
        float glow = exp(-3.5*w);
        float fade = smoothstep(-.025,.012,t)*(1.-smoothstep(.2,1.12,age));
        fade *= 1.-smoothstep(radius-.12,radius,length(world));
        vec3 light = heat*(glow*.8+core*.65)+vec3(.87,.69,.38)*hot*core;
        gl_FragColor = vec4(light,fade*(.46+.54*hot));
      }`,
  })
  return new THREE.Mesh(geometry, material)
}

// One instanced draw of expanding, backlit dust. The quads face each camera
// separately, including the reflection camera below the wet terrace.
function dustCloud(rand: () => number, age: THREE.IUniform<number>, noise: THREE.Texture) {
  const count = 13
  const geometry = new THREE.PlaneGeometry(2, 2)
  const drift = new Float32Array(count * 4)
  for (let i = 0; i < count; i++) {
    const a = TAU * (i + rand()) / count
    const speed = .82 + rand() * 1.34
    drift.set([Math.cos(a) * speed, Math.sin(a) * speed, .34 + rand() * .57, rand()], i * 4)
  }
  geometry.setAttribute('drift', new THREE.InstancedBufferAttribute(drift, 4))
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { age, noiseMap: { value: noise } },
    vertexShader: `
      attribute vec4 drift;
      uniform float age;
      varying vec2 v;
      varying float seed, life, height;
      void main() {
        v = position.xy;
        seed = drift.w;
        life = max(0.,age-.072*seed);
        float travel = 1.-exp(-5.*life);
        vec3 centre = vec3(drift.x*travel, .05+life*drift.z, drift.y*travel);
        vec4 p = modelViewMatrix * vec4(centre,1.);
        vec2 offset = v * vec2(1.,.62) * (.12+.52*travel+.15*seed);
        p.xy += offset;
        height = centre.y + dot(offset,viewMatrix[1].xy);
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: `
      uniform sampler2D noiseMap;
      varying vec2 v;
      varying float seed, life, height;
      void main() {
        vec2 p = v*.24 + vec2(seed*3.,seed-life*.14);
        float n = texture2D(noiseMap,p).r*.7+texture2D(noiseMap,p*2.6+life*.12).r*.3;
        float density = smoothstep(.02,.57,n-.53*dot(v,v));
        float fade = smoothstep(0.,.085,life)*(1.-smoothstep(.2,.88,life));
        float heat = exp(-5.8*life)*exp(-1.9*max(0.,height));
        vec3 color = mix(vec3(.123,.16,.215),vec3(.42,.49,.53),n);
        color += vec3(1.35,.51,.09)*heat;
        gl_FragColor = vec4(color, .45*density*fade*smoothstep(0.,.12,height));
      }`,
  })
  const mesh = new THREE.InstancedMesh(geometry, material, count)
  mesh.frustumCulled = false
  return mesh
}

export function rupture(enemy: boolean, noise: THREE.Texture) {
  const rand = seeded(enemy ? 4861 : 9081)
  const age = { value: 0 }
  const veins = fissures(rand, age, enemy)
  const dust = dustCloud(rand, age, noise)
  const debris = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1), new THREE.MeshBasicMaterial(), 42)
  debris.frustumCulled = false
  const chips = Array.from({ length: debris.count }, (_, i) => {
    const angle = rand() * TAU, speed = 1 + rand() * 3.8
    const stone = new THREE.Color(i % 2 ? 0x574043 : 0x212b3b)
    return {
      angle, dx: Math.sin(angle) * speed, dz: Math.cos(angle) * speed, lift: 2 + rand() * 5,
      scale: .023 + rand() * .058, stone, hot: new THREE.Color(i % 4 === 0 ? 0xffad47 : 0xf54913),
    }
  })
  const piece = new THREE.Object3D(), color = new THREE.Color()
  veins.visible = dust.visible = debris.visible = false

  function land(e: DuelEvent) {
    age.value = 0
    for (const mesh of [veins, dust, debris]) {
      mesh.position.set(e.x, .018, e.z)
      mesh.visible = true
    }
    veins.rotation.y = e.yaw
  }

  function update(dt: number) {
    if (!veins.visible) return
    const t = age.value += dt
    veins.visible = t < 1.12
    dust.visible = t < .96
    debris.visible = t < 1
    if (!debris.visible) return
    chips.forEach(({ angle, dx, dz, lift, scale, stone, hot }, i) => {
      const flight = lift / 9.8
      const bounce = Math.max(0, t - flight)
      const travel = Math.min(t, flight) + .43 * Math.min(bounce, flight * .3)
      const h = bounce ? bounce * (lift * .3 - 9.8 * bounce) : t * (lift - 9.8 * t)
      const radius = Math.hypot(debris.position.x + dx * travel, debris.position.z + dz * travel)
      const s = scale * (1 - phase(t, .64, 1)) * (1 - phase(radius, TERRACE_RADIUS - .12, TERRACE_RADIUS))
      piece.position.set(dx * travel, Math.max(h, 0) + s * .42, dz * travel)
      piece.rotation.set(5 * travel + i, angle, travel * 9)
      piece.scale.set(s, s * .64, s * 1.4)
      piece.updateMatrix()
      debris.setMatrixAt(i, piece.matrix)
      debris.setColorAt(i, color.copy(hot).lerp(stone, phase(t, 0, flight)))
    })
    debris.instanceMatrix.needsUpdate = true
    debris.instanceColor!.needsUpdate = true
  }
  return { veins, debris, dust, land, update }
}
