import * as THREE from 'three'

// 只把岸景、旗门和天空放进反射层，排除艇内模型、喷溅和水面自身。
export class RiverReflection {
  readonly target: THREE.WebGLRenderTarget
  readonly projection = new THREE.Matrix4()
  readonly camera = new THREE.PerspectiveCamera(78, 2, 0.1, 320)
  private readonly waterline = new THREE.Vector4()
  private readonly corner = new THREE.Vector4()
  private readonly lastEye = new THREE.Vector3()
  private readonly maxTravel: number
  private lastTime = -Infinity

  constructor(scene: THREE.Scene, lowPower: boolean) {
    this.target = new THREE.WebGLRenderTarget(lowPower ? 192 : 352, lowPower ? 112 : 192)
    this.maxTravel = lowPower ? 0.39 : 0.56
    this.camera.layers.set(1)
    scene.traverse((object) => {
      if (object instanceof THREE.Mesh) object.layers.enable(1)
    })
  }

  update(eye: THREE.PerspectiveCamera, time: number, force = false) {
    const mirror = this.camera
    // 波面每帧更新。仅在视点移动很小的相邻帧复用反射图和它原来的投影矩阵。
    if (!force && time >= this.lastTime && time - this.lastTime < 1 / 30 - 1e-6 &&
        Math.abs(eye.rotation.y - mirror.rotation.y) < 0.009 &&
        eye.position.distanceToSquared(this.lastEye) < this.maxTravel ** 2) return false
    this.lastTime = time
    this.lastEye.copy(eye.position)
    mirror.position.copy(eye.position)
    mirror.position.y *= -1
    // 反射采样按世界方向投影，宽视锥为偏转的波面法线留出余量。
    mirror.rotation.set(0.46, eye.rotation.y, 0, 'YXZ')
    mirror.aspect = THREE.MathUtils.clamp(eye.aspect * 1.42, 1.2, 3.2)
    mirror.updateMatrixWorld()
    mirror.updateProjectionMatrix()

    // 以水面作为斜近裁剪面，避免镜像视点先看到浸没在水下的岩石底部。
    const plane = this.waterline.set(0, 1, 0, 0).applyMatrix4(this.projection.copy(mirror.matrixWorld).transpose())
    const far = this.corner.set(Math.sign(plane.x), Math.sign(plane.y), 1, 1)
      .applyMatrix4(mirror.projectionMatrixInverse)
    plane.multiplyScalar(2 / plane.dot(far))
    const e = mirror.projectionMatrix.elements
    e[2] = plane.x
    e[6] = plane.y
    e[10] = plane.z + 1
    e[14] = plane.w
    mirror.projectionMatrixInverse.copy(mirror.projectionMatrix).invert()
    this.projection.multiplyMatrices(mirror.projectionMatrix, mirror.matrixWorldInverse)
    return true
  }

  render(renderer: THREE.WebGLRenderer, scene: THREE.Scene) {
    const previous = renderer.getRenderTarget()
    renderer.setRenderTarget(this.target)
    try {
      renderer.render(scene, this.camera)
    } finally {
      renderer.setRenderTarget(previous)
    }
  }
}
