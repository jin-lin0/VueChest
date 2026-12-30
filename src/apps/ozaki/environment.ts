import * as THREE from 'three'
import cliff from './assets/cliff.jpg'
import current from './assets/current.png'
import divide from './assets/divide.png'
import fir from './assets/fir.png'
import foam from './assets/foam.jpg'
import hypalon from './assets/hypalon.png'
import schist from './assets/schist.jpg'
import sprig from './assets/sprig.png'

export interface Textures {
  sky: THREE.Texture
  cliff: THREE.Texture
  stone: THREE.Texture
  waves: THREE.Texture
  foam: THREE.Texture
  rubber: THREE.Texture
  trees: THREE.Texture
  sprig: THREE.Texture
}

// 相邻两关共用同一张贴图时移交所有权。只保留当前场景用到的资源。
export class StageMaps {
  private readonly pending: Promise<THREE.Texture>[] = []
  private readonly textures = new Map<string, THREE.Texture>()

  constructor(private previous?: StageMaps,
    private readonly loader: Pick<THREE.TextureLoader,'load'> = new THREE.TextureLoader()) {}

  readonly load = (url: string, color = false) => {
    const loaded = this.textures.get(url)
    if (loaded) return loaded
    const shared = this.previous?.textures.get(url)
    if (shared) {
      this.previous!.textures.delete(url)
      this.textures.set(url,shared)
      return shared
    }
    let texture!: THREE.Texture
    this.pending.push(new Promise((resolve,reject) => {
      texture = this.loader.load(url,resolve,undefined,reject)
    }))
    texture.wrapS = THREE.RepeatWrapping
    texture.wrapT = color ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping
    if (color) texture.colorSpace = THREE.SRGBColorSpace
    this.textures.set(url,texture)
    return texture
  }

  async upload(renderer: THREE.WebGLRenderer, active: () => boolean) {
    this.previous = undefined
    const images = await Promise.all(this.pending)
    this.pending.length = 0
    if (!active()) return
    // 让解码、着色器编译并行。大图上传之间交还主线程，保持加载动画和退出按钮响应。
    await Promise.all(images.map(texture => (texture.image as HTMLImageElement).decode()))
    let start = performance.now()
    for (const texture of images) {
      if (!active()) return
      renderer.initTexture(texture)
      if (performance.now()-start > 6) {
        await new Promise(resolve => setTimeout(resolve,0))
        start = performance.now()
      }
    }
  }

  dispose() {
    this.textures.forEach(texture => texture.dispose())
    this.textures.clear()
  }
}

// 按关卡实际使用的贴图加载。实拍远景使用 sRGB，其余为线性法线、亮度或枝叶遮罩。
export function terrainMaps(load: StageMaps['load']): Textures {
  return {
    get sky() { return load(divide, true) },
    get rubber() {
      const rubber = load(hypalon)
      rubber.repeat.set(4, 1)
      rubber.anisotropy = 2
      return rubber
    },
    get cliff() { return load(cliff) },
    get stone() { return load(schist) },
    get waves() { return load(current) },
    get foam() { return load(foam) },
    get trees() {
      const texture = load(fir)
      texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping
      return texture
    },
    get sprig() {
      const texture = load(sprig)
      texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping
      return texture
    },
  }
}

export function disposeScene(scene: THREE.Scene, textures: Iterable<THREE.Texture>) {
  const resources = new Set<THREE.BufferGeometry | THREE.Material | THREE.Texture>(textures)
  scene.traverse((object) => {
    if (object instanceof THREE.InstancedMesh) object.dispose()
    if (object instanceof THREE.SkinnedMesh) object.skeleton.dispose()
    if (!(object instanceof THREE.Mesh || object instanceof THREE.Points)) return
    resources.add(object.geometry)
    if (Array.isArray(object.material)) object.material.forEach((item) => resources.add(item))
    else resources.add(object.material)
  })
  resources.forEach((item) => item.dispose())
  scene.clear()
}

export function hash(seed: number) {
  const value = Math.sin(seed * 53.114 + 4.3) * 43758.545
  return value - Math.floor(value)
}

export const sunDirection = new THREE.Vector3(0.272, 0.366, -0.89)
export const riverFogRange = 196

// 远景来自预计算的山脊和实拍天空，水平覆盖 ±100°，仰角 -8° 到 59°。
export const atmosphere = /* glsl */`
  const vec3 sunlight = vec3(${sunDirection.toArray().join(', ')});
  const vec3 haze = vec3(0.408, 0.548, 0.617);

  vec3 aerial(vec3 color, vec3 ray) {
    float depth = length(ray);
    float mist = smoothstep(0.0, ${riverFogRange.toFixed(1)}, depth);
    float glow = pow(max(0.0, dot(ray / max(depth, 0.01), sunlight)), 12.0);
    return mix(color, haze + vec3(0.26, 0.18, 0.085) * glow, mist);
  }
`

export const outputColor = /* glsl */`
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
`

// 以行号裁掉镜头外的静态网格，无需逐帧重建或上传顶点。
export function visibleRows(geometry: THREE.BufferGeometry, start: number, end: number, columns: number) {
  const stride = columns * 6
  geometry.setDrawRange(start * stride, (end - start) * stride)
}

export function gridIndex(columns: number, rows: number, stride = 1, across = 1) {
  const Index = (columns + 1) * (rows + 1) > 65535 ? Uint32Array : Uint16Array
  const index = new Index(Math.ceil(columns/across) * Math.ceil(rows / stride) * 6)
  for (let i = 0, k = 0; i < rows; i += stride) {
    for (let j = 0; j < columns; j += across) {
      const a = i * (columns + 1) + j
      const b = a + (columns + 1) * Math.min(rows-i,stride)
      const step = Math.min(across,columns-j)
      index[k++] = a
      index[k++] = a + step
      index[k++] = b
      index[k++] = b
      index[k++] = a + step
      index[k++] = b + step
    }
  }
  return new THREE.BufferAttribute(index, 1)
}

export function grid(columns: number, rows: number) {
  const geometry = new THREE.BufferGeometry()
  const count = (columns + 1) * (rows + 1)
  const position = new THREE.BufferAttribute(new Float32Array(count * 3), 3)
  geometry.setAttribute('position', position)
  geometry.setIndex(gridIndex(columns, rows))
  return { geometry, position }
}
