import * as THREE from 'three'
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { canyonLight, type CanyonLight } from './canyonLight'
import { clamp, distance, gateRadius, gates, rapids, riverCenter, riverWidth } from './course'
import { riskMarkers } from './risk'
import { atmosphere, grid, hash, outputColor, visibleRows, type Textures } from './environment'
import { crown, reefs } from './reefs'

const start = -16
const length = distance + 220
const spacing = 1.4
const steps = Math.ceil((length - start) / spacing)
const stoneRange = 112

function createSky(texture: THREE.Texture) {
  const material = new THREE.ShaderMaterial({
    uniforms: { panorama: { value: texture } },
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: /* glsl */`
      varying vec3 vRay;
      void main() {
        vRay = position;
        gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
      }
    `,
    fragmentShader: /* glsl */`
      uniform sampler2D panorama;
      varying vec3 vRay;
      ${atmosphere}
      void main() {
        vec3 ray = normalize(vRay);
        float u = 0.5 + atan(ray.x, -ray.z) / radians(200.0);
        float v = (asin(ray.y) + radians(8.0)) / radians(67.0);
        vec3 sky = texture2D(panorama, vec2(u, v)).rgb * 1.48;
        float sun = max(0.0, dot(sunlight, ray));
        sky += vec3(1.0, 0.77, 0.49) * (pow(sun, 114.0) * 0.36 + pow(sun, 1500.0));
        gl_FragColor = vec4(mix(haze, sky, smoothstep(0.0, 0.22, ray.y)), 1.0);
        ${outputColor}
      }
    `,
  })
  const sky = new THREE.Mesh(new THREE.SphereGeometry(246, 24, 14), material)
  sky.renderOrder = 5
  return sky
}

function stoneMaterial(textures: Textures, light: CanyonLight, wall: boolean) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uRock: { value: wall ? textures.cliff : textures.stone },
      uGrain: { value: wall ? textures.stone : textures.cliff },
      uScale: { value: wall ? 1 / 12.65 : 1 / 2.42 },
      uCanyon: { value: light.texture },
    },
    vertexShader: /* glsl */`
      varying vec3 vPoint;
      varying vec3 vNormal;
      varying float vSun;
      ${light.shader}
      void main() {
        vec4 p = vec4(position, 1.0);
        vNormal = normal;
        #ifdef USE_INSTANCING
          p = instanceMatrix * p;
          float range = cameraPosition.z - instanceMatrix[3].z;
          p.y -= 4.5 * smoothstep(79.0, ${stoneRange}.0, range);
          mat3 m = mat3(instanceMatrix);
          mat3 cofactor = mat3(cross(m[1], m[2]), cross(m[2], m[0]), cross(m[0], m[1]));
          vNormal = normalize(cofactor * vNormal);
        #endif
        vPoint = p.xyz;
        vSun = exposureAt(vPoint);
        gl_Position = projectionMatrix * viewMatrix * p;
      }
    `,
    fragmentShader: /* glsl */`
      varying vec3 vPoint;
      varying vec3 vNormal;
      varying float vSun;
      uniform sampler2D uRock;
      uniform sampler2D uGrain;
      uniform float uScale;
      ${atmosphere}
      // 按岩面朝向在三个固定投影之间过渡。把每张法线图的切向分量转回世界空间。
      vec4 mineral(sampler2D map, vec3 p, vec3 n) {
        vec3 w = n * n;
        w *= w;
        w /= w.x + w.y + w.z;
        vec3 x = texture2D(map, p.zy).rgb - vec3(0.5, 0.5, 0.0);
        vec3 y = texture2D(map, p.xz).rgb - vec3(0.5, 0.5, 0.0);
        vec3 z = texture2D(map, p.xy).rgb - vec3(0.5, 0.5, 0.0);
        return vec4(0.0, x.g, x.r, x.b) * w.x + vec4(y.r, 0.0, y.g, y.b) * w.y +
               vec4(z.r, z.g, 0.0, z.b) * w.z;
      }
      void main() {
        vec3 ray = vPoint - cameraPosition;
        vec3 n = normalize(vNormal);
        vec3 p = vPoint;
        p.y += 0.16 * p.x - 0.11 * p.z;
        vec4 stone = mineral(uRock, p * uScale, n);
        float grain = texture2D(uGrain, vec2(p.z - 0.63 * p.x, p.y + 0.52 * p.x) * 0.37).b;
        float ledge = smoothstep(0.48, 0.95, n.y);
        vec3 bump = stone.xyz - n * dot(stone.xyz, n);
        n = normalize(n + 1.52 * bump);
        float dry = smoothstep(0.06, 0.76, vPoint.y + (grain - 0.5) * 0.46);
        float moss = ledge * smoothstep(0.8, 3.3, vPoint.y) * smoothstep(0.27, 0.84, grain);
        float strata = stone.w * (0.48 + 0.95 * grain);
        vec3 granite = mix(vec3(0.026, 0.036, 0.042), vec3(0.49, 0.437, 0.348), strata * strata);
        granite = mix(granite, vec3(0.076, 0.117, 0.048) * strata, moss) * (0.31 + 0.69 * dry);
        float light = max(0.0, dot(n, sunlight));
        float height = smoothstep(0.0, 14.0, vPoint.y);
        vec3 reflected = reflect(normalize(ray), n);
        float sheen = pow(max(0.0, dot(reflected, sunlight)), 55.0);
        vec3 ambient = vec3(0.34, 0.48, 0.61) * (0.65 + 0.26 * n.y + 0.32 * height + 0.18 * vSun);
        vec3 sun = vec3(1.65, 1.29, 0.88) * light * vSun;
        vec3 sky = vec3(0.034, 0.058, 0.073) * smoothstep(0.05, 0.70, reflected.y);
        vec3 color = granite * (ambient + sun) + sheen * vSun * (0.67 - 0.64 * dry) + sky * (1.0 - dry);
        gl_FragColor = vec4(aerial(color, ray), 1.0);
        ${outputColor}
      }
    `,
  })
}

// 高度和进深分开变化，在急流段收窄，两段急流之间露出远山。
function escarpment(d: number, side: number) {
  const ridge = 0.48 + 0.31 * Math.sin(0.041 * d + 2 * side) + 0.20 * Math.sin(d * 0.073 - side)
  return 5 + 22 * ridge + rapids(d) * 11
}

const wallProfile = [
  [-0.62, -0.94], [0, 0], [0.42, 0.035], [1.32, 0.066], [2.65, 0.11],
  [3.4, 0.18], [3.68, 0.26], [4.1, 0.37], [4.36, 0.52], [5.67, 0.62],
  [6.15, 0.75], [7.54, 0.84], [9.2, 0.87], [12.3, 0.97], [16.2, 1.0], [28, 0.76],
]
const strips = wallProfile.length - 1

function cliff(side: number) {
  const { geometry, position } = grid(strips, steps)
  for (let row = 0; row <= steps; row++) {
    const d = start + row * spacing
    const height = escarpment(d, side)
    const offset = Math.sin(d * 0.42 + side) + 0.52 * Math.sin(d * 0.9) + hash(row) - 0.5
    for (let i = 0; i <= strips; i++) {
      const col = side === 1 ? i : strips - i
      const [x, y] = wallProfile[col]
      const seed = row * 31 + col * 19 + side
      const variation = Math.min(1, Math.max(0, y) * 4)
      const depth = x + (offset * 1.17 + hash(seed) - 0.5) * variation
      const h = y < 0 ? y : y * height + variation * (hash(seed + 33) - 0.45) * 1.72
      position.setXYZ(row * (strips + 1) + i,
        riverCenter(d) + side * (riverWidth(d) + depth), h, -d + variation * (hash(seed + 3) - 0.5))
    }
  }
  geometry.computeVertexNormals()
  return geometry
}

function stones(material: THREE.Material, obstacles: boolean) {
  // 岩石按世界坐标采样纹理，可以跨 UV 接缝共享顶点和法线。
  const polyhedron = new THREE.IcosahedronGeometry(1, obstacles ? 3 : 1)
  polyhedron.deleteAttribute('uv')
  polyhedron.deleteAttribute('normal')
  const geometry = mergeVertices(polyhedron)
  const vertices = geometry.getAttribute('position')
  for (let i = 0; i < vertices.count; i++) {
    const x = vertices.getX(i)
    const y = vertices.getY(i)
    const z = vertices.getZ(i)
    const rough = 0.99 + 0.055 * Math.sin(6 * x + 8 * z) + 0.036 * Math.sin(9 * y - z * 4)
    if (obstacles && y >= 0) {
      // 把半球的经线展开，让迎水面向水线倾斜，保留各处不同的凹陷和棱角。
      const scale = Math.acos(Math.min(1, y)) * 2 / Math.PI / Math.max(0.001, Math.hypot(x, z))
      const dx = x * scale * rough + 0.075 * y
      const dz = z * scale * rough
      vertices.setXYZ(i, dx, crown(dx * dx + dz * dz) - 0.035 * hash(i), dz)
    } else {
      vertices.setXYZ(i, x * rough + 0.11 * y, Math.min(0.79 + z * 0.2, y * rough), z * rough)
    }
  }
  geometry.computeVertexNormals()
  const count = obstacles ? reefs.length : 624
  const mesh = new THREE.InstancedMesh(geometry, material, count)
  const transform = new THREE.Object3D()
  for (let i = 0; i < count; i++) {
    if (obstacles) {
      const { at, center, radius, slope } = reefs[i]
      transform.matrix.makeRotationY(hash(i + 88) * Math.PI * 2)
      transform.matrix.premultiply(new THREE.Matrix4().set(
        radius, 0, -slope * radius / 0.85, center,
        0, radius, 0, 0,
        0, 0, radius / 0.85, -at,
        0, 0, 0, 1,
      ))
    } else {
      const d = start + (i + hash(i)) / count * (length - start)
      const s = i % 2 ? 1 : -1
      const r = 0.22 + 2.25 * hash(i + 27) ** 2
      transform.position.set(riverCenter(d) + s * (riverWidth(d) + r * 0.82 + hash(i + 7)), 0.08, -d)
      transform.scale.set(r, r * (0.5 + hash(i + 3)), r * 1.28)
      transform.rotation.set(hash(i + 81), 4 * hash(i + 12), hash(i + 21))
      transform.updateMatrix()
    }
    mesh.setMatrixAt(i, transform.matrix)
  }
  return mesh
}

function forest(texture: THREE.Texture, light: CanyonLight) {
  const count = 1080
  const geometry = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0)
  const material = new THREE.ShaderMaterial({
    uniforms: { uTrees: { value: texture }, uCanyon: { value: light.texture } },
    vertexShader: /* glsl */`
      varying vec2 vUv;
      varying vec3 vPoint;
      varying vec3 vSpecies;
      varying float vSun;
      ${light.shader}
      void main() {
        vPoint = (instanceMatrix * vec4(position, 1.0)).xyz;
        vSun = exposureAt(vPoint);
        vUv = uv;
        float species = mod(floor(abs(instanceMatrix[3].z)), 3.0);
        vSpecies = species < 1.0 ? vec3(1, 0, 0) : (species < 2.0 ? vec3(0, 1, 0) : vec3(0, 0, 1));
        gl_Position = projectionMatrix * viewMatrix * vec4(vPoint, 1.0);
      }
    `,
    fragmentShader: /* glsl */`
      uniform sampler2D uTrees;
      varying vec2 vUv;
      varying vec3 vPoint;
      varying vec3 vSpecies;
      varying float vSun;
      ${atmosphere}
      void main() {
        float needles = dot(texture2D(uTrees, vUv).rgb, vSpecies);
        if (needles < 0.16) discard;
        vec3 ray = vPoint - cameraPosition;
        vec3 color = mix(vec3(0.008, 0.028, 0.032), vec3(0.127, 0.183, 0.098),
                         needles * (0.34 + 0.63 * vUv.y));
        color *= mix(vec3(0.46, 0.62, 0.75), vec3(1.22, 1.03, 0.81), vSun);
        gl_FragColor = vec4(aerial(color, ray), 1.0);
        ${outputColor}
      }
    `,
  })
  const trees = new THREE.InstancedMesh(geometry, material, count)
  const tree = new THREE.Object3D()
  for (let i = 0; i < count; i++) {
    const side = i % 2 ? 1 : -1
    const d = (i + hash(i)) / count * length
    const ledge = hash(i + 71) < 0.24
    const y = escarpment(d, side)
    const h = (ledge ? 3.1 : 5.6) + 8 * hash(i + 5) ** 2
    const x = ledge ? 2.45 : 9.5 + 11 * hash(i + 34)
    tree.position.set(riverCenter(d) + side * (riverWidth(d) + x), ledge ? 0.068 * y : 0.82 * y - 1, -d)
    tree.rotation.set(0, -side * (0.24 + 0.37 * hash(i + 36)), (hash(i + 8) - 0.5) * 0.14)
    tree.scale.set(h * (0.36 + 0.16 * hash(i + 17)), h, 1)
    tree.updateMatrix()
    trees.setMatrixAt(i, tree.matrix)
  }
  return trees
}

// 石块在远景逐渐隐入水下，树冠则保留到雾层末端。主视图和倒影共用可见区间。
function streamInstances(mesh: THREE.InstancedMesh, range: number) {
  const transforms = mesh.instanceMatrix.array.slice()
  const total = mesh.count
  mesh.frustumCulled = false
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  let section = -1
  return (d: number) => {
    const next = Math.floor(d / 16)
    if (section === next) return
    section = next
    let first = 0
    while (first < total && -transforms[first * 16 + 14] < section * 16 - 12) first++
    let end = first
    while (end < total && -transforms[end * 16 + 14] < (section + 1) * 16 + range) end++
    mesh.count = end - first
    mesh.instanceMatrix.array.set(transforms.subarray(first * 16, end * 16))
    mesh.instanceMatrix.clearUpdateRanges()
    mesh.instanceMatrix.addUpdateRange(0, mesh.count * 16)
    mesh.instanceMatrix.needsUpdate = true
  }
}

function markers(scene: THREE.Scene, clock: THREE.IUniform<number>, light: CanyonLight) {
  const canyon = { value: light.texture }
  const paintLight = /* glsl */`
    ${light.shader}
    vec3 paintLight(vec3 point) {
      return mix(vec3(0.58, 0.71, 0.86), vec3(1.1, 1.04, 0.93), exposureAt(point));
    }
  `
  const posts = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.074, 0.086, 4.1, 10),
    new THREE.ShaderMaterial({
      uniforms: { uCanyon: canyon },
      vertexShader: /* glsl */`
        varying vec3 vPoint;
        varying vec3 vLight;
        ${paintLight}
        void main() {
          vPoint = (instanceMatrix * vec4(position, 1.0)).xyz;
          vLight = paintLight(vPoint) * (0.6 + 0.4 * normal.x);
          gl_Position = projectionMatrix * viewMatrix * vec4(vPoint, 1.0);
        }
      `,
      fragmentShader: /* glsl */`
        varying vec3 vPoint;
        varying vec3 vLight;
        ${atmosphere}
        void main() {
          float stripe = step(0.5, fract(vPoint.y * 1.35));
          vec3 paint = mix(vec3(1.24, 1.18, 0.97), vec3(1.35, 0.076, 0.007), stripe);
          gl_FragColor = vec4(aerial(paint * vLight, vPoint - cameraPosition), 1.0);
          ${outputColor}
        }
      `,
    }), (gates.length + 1) * 2)
  const flags = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1, 12, 3), new THREE.ShaderMaterial({
    uniforms: { uTime: clock, uFinish: { value: distance }, uCanyon: canyon },
    side: THREE.DoubleSide,
    vertexShader: /* glsl */`
      varying vec3 vPoint;
      varying vec3 vLight;
      varying vec2 vUv;
      varying float vFinish;
      uniform float uTime;
      uniform float uFinish;
      ${paintLight}
      void main() {
        vPoint = (instanceMatrix * vec4(position, 1.0)).xyz;
        vFinish = step(uFinish - 0.5, -vPoint.z);
        vUv = uv;
        float loose = mix(mod(float(gl_InstanceID), 2.0) < 0.5 ? 1.0 - uv.x : uv.x,
                          sin(uv.x * 3.14159), vFinish);
        float ripple = sin(loose * 8.0 - uTime * 4.0 + vPoint.z);
        vPoint.z -= loose * (0.34 + ripple * 0.12);
        vPoint.y += loose * (ripple * 0.065 - 0.08 - 0.27 * vFinish);
        vLight = paintLight(vPoint);
        gl_Position = projectionMatrix * viewMatrix * vec4(vPoint, 1.0);
      }
    `,
    fragmentShader: /* glsl */`
      varying vec3 vPoint;
      varying vec3 vLight;
      varying vec2 vUv;
      varying float vFinish;
      ${atmosphere}
      void main() {
        float stripe = smoothstep(0.09, 0.1, abs(vUv.x - 0.5));
        vec3 paint = mix(vec3(1.18, 1.10, 0.90), vec3(1.36, 0.10, 0.006), stripe);
        float check = mod(floor(vUv.x * 54.0) + floor(vUv.y * 3.0), 2.0);
        paint = mix(paint, vec3(0.012 + check * 1.4), vFinish);
        gl_FragColor = vec4(aerial(paint * vLight, vPoint - cameraPosition), 1.0);
        ${outputColor}
      }
    `,
  }), gates.length * 2 + 1)
  const piece = new THREE.Object3D()
  for (let i = 0; i <= gates.length; i++) {
    const finish = i === gates.length
    const at = finish ? distance : gates[i].at
    const x = riverCenter(at) + (finish ? 0 : gates[i].x)
    const half = finish ? riverWidth(at) : gateRadius
    for (let j = 0; j < 2; j++) {
      const s = j ? 1 : -1
      piece.position.set(x + s * half, 1.83, -at)
      piece.scale.setScalar(1)
      piece.updateMatrix()
      posts.setMatrixAt(2 * i + j, piece.matrix)
      if (finish && j === 1) break
      piece.position.set(finish ? x : x + s * (half + 0.74), 3.39, -at)
      piece.scale.set(finish ? half * 2 : 1.48, 0.86, 1)
      piece.updateMatrix()
      flags.setMatrixAt(2 * i + j, piece.matrix)
    }
  }
  posts.name = 'poles'
  flags.name = 'flags'
  scene.add(posts, flags)
}

export function createLandscape(scene: THREE.Scene, textures: Textures, clock: THREE.IUniform<number>) {
  const sky = createSky(textures.sky)
  const walls = [cliff(-1), cliff(1)]
  const light = canyonLight(walls, strips, start, spacing)
  const cliffFace = stoneMaterial(textures, light, true)
  for (const geometry of walls) {
    const wall = new THREE.Mesh(geometry, cliffFace)
    wall.frustumCulled = false
    scene.add(wall)
  }
  const trees = forest(textures.trees, light)
  const rock = stoneMaterial(textures, light, false)
  const gravel = stones(rock, false)
  const obstacles = stones(rock, true)
  obstacles.name = 'rocks'
  const streams = [
    streamInstances(gravel, stoneRange), streamInstances(obstacles, stoneRange), streamInstances(trees, 210),
  ]
  scene.add(sky, gravel, obstacles, trees)
  markers(scene, clock, light)
  riskMarkers(scene,0,clock,()=>0)
  function update(camera: THREE.Camera, d: number) {
    sky.position.copy(camera.position)
    const first = clamp(Math.floor((d - 10 - start) / spacing), 0, steps)
    const last = clamp(Math.ceil((d + 205 - start) / spacing), first, steps)
    for (const wall of walls) visibleRows(wall, first, last, strips)
    for (const update of streams) update(d)
  }
  return { light, update }
}
