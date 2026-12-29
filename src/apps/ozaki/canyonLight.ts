import * as THREE from 'three'
import { clamp } from './course'
import { sunDirection } from './environment'

// 顺光线向上游扫描两岸剖面。每前进一排，光线横移一格，下降 dy 米。
// 存的是阴影上沿的高度，波峰和岩顶仍能露出阴影。全程只计算一次。
export function canyonLight(walls: THREE.BufferGeometry[], strips: number, start: number, spacing: number) {
  const width = 256
  const dx = spacing * sunDirection.x / -sunDirection.z
  const dy = spacing * sunDirection.y / -sunDirection.z
  const profiles = walls.map((wall) => wall.getAttribute('position'))
  const rows = profiles[0].count / (strips + 1)
  const horizon = new Float32Array(width + 1).fill(-2)
  const heights = new Uint8Array(width * rows)
  for (let row = rows - 1; row >= 0; row--) {
    for (let i = 0; i < width; i++) {
      horizon[i] = Math.max(-2, horizon[i + 1] - dy)
      heights[row * width + i] = Math.min(255, Math.round((horizon[i] + 2) * 6))
    }
    for (const profile of profiles) {
      let j = row * (strips + 1)
      for (let end = j + strips; j < end; j++) {
        const a = profile.getX(j) / dx + width / 2
        const b = profile.getX(j + 1) / dx + width / 2
        const y = profile.getY(j)
        const slope = (profile.getY(j + 1) - y) / (b - a)
        const last = Math.min(width - 1, Math.floor(Math.max(a, b)))
        for (let i = Math.max(0, Math.ceil(Math.min(a, b))); i <= last; i++) {
          horizon[i] = Math.max(horizon[i], y + (i - a) * slope)
        }
      }
    }
  }

  const texture = new THREE.DataTexture(heights, width, rows, THREE.RedFormat)
  texture.minFilter = texture.magFilter = THREE.LinearFilter
  texture.needsUpdate = true
  const shader = /* glsl */`
    uniform sampler2D uCanyon;
    float exposureAt(vec3 point) {
      vec2 cell = vec2(point.x / ${dx} + ${width / 2}.0, (-point.z - (${start}.0)) / ${spacing});
      float height = texture2D(uCanyon, (cell + 0.5) / vec2(${width}.0, ${rows}.0)).r * 42.5 - 2.0;
      return smoothstep(-1.0, 1.2, point.y - height);
    }
  `
  // 艇身使用 Three.js 的材质，在 CPU 上双线性采样同一张图。
  function sample(x: number, d: number, y: number) {
    const u = clamp(x / dx + width / 2, 0, width - 1)
    const v = clamp((d - start) / spacing, 0, rows - 1)
    const col = Math.min(width - 2, Math.floor(u))
    const row = Math.min(rows - 2, Math.floor(v))
    const i = row * width + col
    const a = THREE.MathUtils.lerp(heights[i], heights[i + 1], u - col)
    const b = THREE.MathUtils.lerp(heights[i + width], heights[i + width + 1], u - col)
    const height = THREE.MathUtils.lerp(a, b, v - row) / 6 - 2
    return THREE.MathUtils.smoothstep(y - height, -1, 1.2)
  }
  return { texture, shader, sample }
}

export type CanyonLight = ReturnType<typeof canyonLight>
