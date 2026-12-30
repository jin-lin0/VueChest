import * as THREE from 'three'
import type { CanyonLight } from './canyonLight'
import { clamp, distance, rapids, riverCenter, riverWidth, standingWave } from './course'
import { atmosphere, grid, gridIndex, outputColor, visibleRows, type Textures } from './environment'
import type { RunPose } from './motion'
import { reefs } from './reefs'
import type { RiverReflection } from './reflection'

const columns = 48
const spacing = 0.48
const start = -12
const rows = Math.ceil((distance + 210 - start) / spacing)

// 急流里河床产生弯曲的驻波，行进波从上面越过。座舱与水面共用波形。
export function swell(x: number, d: number, time: number) {
  const a = d * 1.12 + x * 0.49 - time * 2.85
  const b = d * 2.28 - x * 0.77 - time * 4.4
  const rough = rapids(d)
  const standing = Math.sin(d * 0.86 + 0.62 * Math.sin(x * 0.69 + d * 0.19))
  return (0.064 + rough * 0.17) * (0.68 * Math.sin(a) + 0.32 * Math.sin(b)) +
    rough * 0.145 * (standing + 0.42 * standing ** 2 - 0.21) + standingWave(x, d, rough)
}

// 水面和礁石喷溅共用波形。返回浪高、水平法线分量和破浪强度。
export const waveShader = /* glsl */`
  vec4 riverWave(float x, float d, vec2 energy, float time, float range) {
    // 切入粗网格前先衰减短波，浪高与反射法线同步过渡。
    float chop = 0.32 * (1.0 - smoothstep(14.0, 24.0, range));
    float fade = 1.0 - smoothstep(18.0, 65.0, range);
    float a = d * 1.12 + x * 0.49 - time * 2.85;
    float b = d * 2.28 - x * 0.77 - time * 4.4;
    float amp = 0.064 + energy.x * 0.17 + energy.y * 0.115;
    float crest = 0.68 * sin(a) + chop * sin(b);
    float bend = x * 0.69 + d * 0.19;
    float phase = d * 0.86 + 0.62 * sin(bend);
    float standing = sin(phase);
    float height = energy.x * 0.145 * (standing + 0.42 * standing * standing - 0.21);
    float da = 0.68 * cos(a) * amp;
    float db = chop * cos(b) * amp;
    vec2 slope = vec2(-0.49 * da + 0.77 * db, 1.12 * da + 2.28 * db);
    vec2 gradient = vec2(0.0, 0.86) + 0.62 * cos(bend) * vec2(-0.69, 0.19);
    slope += gradient * (energy.x * 0.145 * cos(phase) * (1.0 + 0.84 * standing));
    return vec4(crest * amp + height, slope, crest + height * 3.2) * fade;
  }
`

export function rockFoam(edge: number) {
  return 1 - Math.abs(edge - 0.22) * 0.64
}

function riverbed() {
  const { geometry, position } = grid(columns, rows)
  const flow = new THREE.BufferAttribute(new Uint8Array(position.count * 4), 4, true)
  const roller = new THREE.BufferAttribute(new Int16Array(position.count * 3), 3, true)
  for (let row = 0; row <= rows; row++) {
    const d = start + row * spacing
    const center = riverCenter(d)
    const width = riverWidth(d) + 0.78
    const rough = rapids(d)
    const nearby = reefs.filter((r) => d >= r.at - 6 && d <= r.at + 16)
    for (let col = 0; col <= columns; col++) {
      const index = row * (columns + 1) + col
      const bank = 2 * col / columns - 1
      const x = bank * width
      let foam = 0
      let shadow = 0
      for (const rock of nearby) {
        const z = d - rock.at
        const dx = x - rock.x
        // 迎水面泡沫贴合礁石的世界坐标，下游尾迹随河道转弯。
        const edge = Math.hypot(center + x - rock.center - rock.slope * z, z * 0.85) - rock.radius
        const wake = Math.abs(dx) - rock.radius * 0.65 - z * 0.074
        foam = Math.max(foam, rockFoam(edge),
          z > 0 ? (0.77 - 0.3 * Math.abs(wake)) * (1 - z / 16) : 0)
        shadow = Math.max(shadow, 1 - Math.max(0, edge) * 0.42)
      }
      position.setXYZ(index, center + x, 0, -d)
      const px = center + x
      roller.setXYZ(index, standingWave(px, d, rough),
        standingWave(px - .5, d, rough) - standingWave(px + .5, d, rough),
        standingWave(px, d + .5) - standingWave(px, d - .5))
      flow.setXYZW(index, Math.abs(bank), rough, foam, shadow)
    }
  }
  geometry.setAttribute('flow', flow)
  geometry.setAttribute('roller', roller)
  return geometry
}

// 三段水面复用同一份顶点。切换行对齐到较稀一段的整行，两边引用完全相同的顶点。
function waterMeshes(scene: THREE.Scene, material: THREE.Material) {
  const near = riverbed()
  near.computeBoundingSphere()
  function add(name: string, stride: number) {
    const geometry = stride === 1 ? near : new THREE.BufferGeometry()
      .setAttribute('position', near.getAttribute('position'))
      .setAttribute('flow', near.getAttribute('flow'))
      .setAttribute('roller', near.getAttribute('roller'))
      .setIndex(gridIndex(columns, rows, stride))
    geometry.boundingSphere = near.boundingSphere
    const surface = new THREE.Mesh(geometry, material)
    surface.name = name
    surface.frustumCulled = false
    // 先让艇和岸石写深度，遮住的水面无需执行反射与泡沫着色。
    surface.renderOrder = 2
    scene.add(surface)
    return geometry
  }
  add('water', 1)
  const middle = add('water-mid', 2)
  const far = add('water-far', 6)
  return (d: number) => {
    const row = (d - start) / spacing
    const first = Math.ceil((row + 24 / spacing) / 2) * 2
    const second = Math.ceil((row + 66 / spacing) / 6) * 6
    visibleRows(near, Math.floor(row) - 10, first, columns)
    visibleRows(middle, first / 2, second / 2, columns)
    visibleRows(far, second / 6, Math.ceil((row + 202 / spacing) / 6), columns)
  }
}

export function createRiver(
  scene: THREE.Scene, textures: Textures, clock: THREE.IUniform<number>, light: CanyonLight,
  reflection: RiverReflection, blade: THREE.Vector4,
) {
  const boat = new THREE.Vector3()
  const heading = new THREE.Vector2()
  const up = new THREE.Vector3()
  const wake = { value: 0 }
  const boatSpace = /* glsl */`
    uniform vec3 uBoat;
    uniform vec2 uHeading;
    vec2 localXZ(vec2 offset) {
      return mat2(uHeading, vec2(-uHeading.y, uHeading.x)) * offset;
    }
  `
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: clock, uBoat: { value: boat }, uHeading: { value: heading },
      uUp: { value: up }, uWake: wake, uBlade: { value: blade },
      uFoam: { value: textures.foam },
      uSurface: { value: textures.waves }, uSky: { value: textures.sky },
      uReflection: { value: reflection.target.texture }, uMirror: { value: reflection.projection },
      uCanyon: { value: light.texture },
    },
    vertexShader: /* glsl */`
      attribute vec4 flow;
      attribute vec3 roller;
      uniform float uTime;
      uniform vec3 uUp;
      varying vec4 vFlow;
      varying vec3 vPoint;
      varying vec3 vWave;
      varying float vSun;
      ${light.shader}
      ${boatSpace}
      ${waveShader}
      void main() {
        vPoint = position;
        vFlow = flow;
        vWave = vec3(0.0);
        float range = cameraPosition.z - position.z;
        if (range < 65.0) {
          vec4 wave = riverWave(position.x, -position.z, flow.yz, uTime, range);
          float swell = 1. - smoothstep(32., 65., range);
          vPoint.y = wave.x + roller.x * swell;
          vWave = wave.yzw + vec3(roller.yz, 1.65 * roller.x) * swell;
        }
        // 把舱内水面限制在倾斜的艇底以下，沿气囊外缘过渡回原浪高。
        if (abs(vPoint.z - uBoat.z) < 2.0) {
          vec2 offset = vPoint.xz - uBoat.xz;
          vec2 edge = abs(localXZ(offset)) - vec2(0.48, 1.32);
          float rim = smoothstep(0.0, 0.39, max(edge.x, edge.y));
          float keel = uBoat.y - dot(offset, uUp.xz) / uUp.y;
          vPoint.y = mix(min(vPoint.y, keel), vPoint.y, rim);
        }
        vSun = exposureAt(vPoint);
        gl_Position = projectionMatrix * viewMatrix * vec4(vPoint, 1.0);
      }
    `,
    fragmentShader: /* glsl */`
      uniform float uTime;
      uniform float uWake;
      uniform vec4 uBlade;
      uniform vec3 uUp;
      uniform sampler2D uSurface;
      uniform sampler2D uFoam;
      uniform sampler2D uSky;
      uniform sampler2D uReflection;
      uniform mat4 uMirror;
      varying vec4 vFlow;
      varying vec3 vPoint;
      varying vec3 vWave;
      varying float vSun;
      ${atmosphere}
      ${boatSpace}
      void main() {
        vec3 ray = vPoint - cameraPosition;
        vec3 eye = normalize(ray);
        vec2 local = localXZ(vPoint.xz - uBoat.xz);
        float range = length(ray);
        float bank = smoothstep(0.71, 0.97, vFlow.x);
        float chaos = clamp(vFlow.y + vFlow.z * 0.85, 0.0, 1.0);
        vec2 uv = vec2(vPoint.x, -vPoint.z);
        vec3 broad = texture2D(uSurface, uv * vec2(0.088, 0.064) - vec2(0.015, 0.145) * uTime).rgb;
        vec2 crossFlow = vec2(uv.x + uv.y * 0.36, uv.y - uv.x * 0.42);
        vec2 eddy = broad.rg - 0.5;
        vec3 fine = texture2D(uSurface, crossFlow * vec2(0.256, 0.20) -
                             vec2(0.11, 0.385) * uTime + 0.065 * eddy).rgb;
        vec2 ripple = eddy * 0.31 + (fine.rg - 0.5) * 0.16;
        vec2 slope = vWave.xy + ripple * (0.6 + 0.78 * chaos);
        float paddle = 0.;
        if (uBlade.w > 0. && range < 4.) {
          vec2 offset = localXZ(vPoint.xz-uBlade.xz);
          offset.y = min(offset.y,0.) + max(offset.y,0.)*.55;
          float r = length(offset);
          paddle = (1.-smoothstep(.08,.48,r))*uBlade.w;
          slope += (vPoint.xz-uBlade.xz)*paddle*(2.3+1.4*sin(41.*r-16.*uTime));
        }
        vec3 normal = normalize(vec3(slope.x, 1.0, slope.y));
        vec3 reflected = reflect(eye, normal);
        float fresnel = 0.022 + 0.94 * pow(1.0 - clamp(dot(-eye, normal), 0.0, 1.0), 5.0);

        // 平水反射与岸景对齐，陡浪扰动采样方向。超出镜像视锥时逐渐过渡到天光。
        vec3 direction = mix(vec3(eye.x, -eye.y, eye.z), reflected, 0.64);
        vec3 origin = cameraPosition * vec3(1.0, -1.0, 1.0);
        vec4 clip = uMirror * vec4(origin + 22.0 * direction, 1.0);
        vec2 projected = clip.xy / max(0.001, clip.w);
        vec3 shore = texture2D(uReflection, 0.5 + 0.5 * projected).rgb;
        float outside = smoothstep(0.87, 1.0, max(abs(projected.x), abs(projected.y)));
        vec2 skyUV = vec2(0.5 + 0.32 * reflected.x, 0.119 + 0.905 * reflected.y);
        vec3 sky = texture2D(uSky, skyUV).rgb * 1.5;
        vec3 reflection = mix(shore, sky, outside);
        reflection = mix(vec3(0.014, 0.066, 0.078), reflection, smoothstep(-0.02, 0.045, direction.y));
        float flash = pow(max(0.0, dot(reflected, sunlight)), 420.0);
        // 背光薄浪透出青绿色，背坡和深水保留较暗的底色。
        float crest = smoothstep(0.18, 1.13, vWave.z);
        float scatter = crest * max(0.0, dot(eye, sunlight)) * vSun;
        vec3 body = mix(vec3(0.004, 0.037, 0.054), vec3(0.028, 0.189, 0.185),
                        clamp(0.30 + 0.24 * vWave.z + 0.14 * chaos + normal.z, 0.0, 1.0));
        body += vec3(0.035, 0.27, 0.21) * scatter;
        body *= mix(vec3(0.46, 0.64, 0.76), vec3(1.16, 1.05, 0.92), vSun);
        vec3 color = mix(body, reflection, fresnel) + vec3(3.6, 2.65, 1.46) * flash * vSun;
        float keel = dot(vPoint - uBoat, uUp);
        float contact = smoothstep(-0.31, 0.02, keel);
        float boatShadow = (1.0 - smoothstep(0.68, 1.32, length(local * vec2(1.0, 0.52)))) *
                           smoothstep(-1.1, -0.03, keel);
        color *= 1.0 - 0.60 * max(boatShadow, max(vFlow.w, bank * 0.85));

        // 泡沫在岩石迎水面、回流、破碎浪峰和艇首两侧产生。
        float bow = 1.0 - smoothstep(0.05, 0.61, abs(length(local * vec2(1.0, 0.47)) - 0.96));
        float turbulence = max(max(vFlow.z, bank * 0.84), max(bow * contact * uWake, 1.24*paddle));
        float breaking = crest * (0.16 + 0.71 * chaos);
        float froth = max(turbulence, breaking) + vFlow.y * 0.16;
        float lace = broad.b * 0.56 + fine.b * 0.44;
        // 在驻波背面拉长泡带，岩石和艇首附近被搅碎的气泡随水流离开。
        vec2 drift = uv * vec2(.31,.19) - uTime * vec2(.031,.52) + .14*eddy;
        vec3 cells = texture2D(uFoam, drift).rgb;
        float nearFoam = 1. - smoothstep(7.,42.,range);
        float holes = (.24*(cells.g-.5)+.11*(cells.r-.5))*nearFoam;
        float density = lace + 0.54 * froth + holes;
        float foam = smoothstep(0.87, 1.035, density);
        float aerated = smoothstep(0.63, 0.99, density) * min(froth, 1.0);
        color += vec3(0.064, 0.143, 0.116) * aerated * (0.52 + 0.48 * vSun);
        vec3 bubbles = mix(vec3(0.24, 0.43, 0.45), vec3(1.28, 1.34, 1.31), fine.b);
        bubbles *= 1.+nearFoam*(cells.r-.5)*.54;
        bubbles *= mix(vec3(0.44, 0.57, 0.68), vec3(1.14, 1.06, 0.94), vSun);
        color = mix(color, bubbles, foam * (0.96 - 0.40 * smoothstep(22.0, 90.0, range)));
        gl_FragColor = vec4(aerial(color, ray), 1.0);
        ${outputColor}
      }
    `,
  })
  const updateRows = waterMeshes(scene, material)
  return (run: RunPose, raft: THREE.Group) => {
    heading.set(Math.cos(raft.rotation.y), Math.sin(raft.rotation.y))
    boat.copy(raft.position)
    up.set(0, 1, 0).applyQuaternion(raft.quaternion)
    wake.value = clamp(run.speed / 16, 0, 1)
    updateRows(run.meters)
  }
}
