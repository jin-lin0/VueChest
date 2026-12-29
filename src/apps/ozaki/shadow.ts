import * as THREE from 'three'
import type { SetPiece } from './outdoors'

// 仅画近景运动员和器材。跳伞时光源空间还要覆盖整幅伞翼和落地后的伞绳。
export class AthleteShadow {
  readonly camera: THREE.OrthographicCamera
  readonly target: THREE.WebGLRenderTarget
  private readonly depth = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide, colorWrite: false })
  private readonly center = new THREE.Vector3()
  private readonly direction: THREE.Vector3
  private readonly matrix = new THREE.Matrix4()
  private readonly scene: THREE.Scene
  private readonly canopy: boolean
  private warmed = false

  constructor(ctx: SetPiece) {
    this.canopy = ctx.stage === 1 || ctx.stage === 2
    const size = ctx.lowPower ? 128 : 256
    const span = this.canopy ? 5.9 : 1.8
    const far = this.canopy ? 42 : ctx.stage===4 ? 32 : 14
    this.camera = new THREE.OrthographicCamera(-span,span,span,-span,.1,far)
    this.scene = ctx.scene
    this.direction = ctx.stage === 6 ? new THREE.Vector3(-1,.68,.59).normalize() : ctx.uniforms.uSun.value
    // 用硬件深度比较保留厘米级的衣褶和器材间隙，避免把整个深度范围量化到 8 位。
    const depth = new THREE.DepthTexture(size,size,THREE.UnsignedIntType)
    depth.compareFunction = THREE.LessEqualCompare
    depth.magFilter = depth.minFilter = THREE.LinearFilter
    this.target = new THREE.WebGLRenderTarget(size,size,{ format: THREE.RedFormat, depthTexture: depth })
    this.camera.layers.set(2)
    ctx.uniforms.uCastDepth = { value: depth }
    ctx.uniforms.uCastScale = { value: new THREE.Vector3(1/size,1/(far-.1),.5/span) }
    ctx.uniforms.uCastMatrix = { value: this.matrix }
  }

  render(renderer: THREE.WebGLRenderer, focus: THREE.Object3D) {
    const { scene, camera } = this
    focus.getWorldPosition(this.center)
    // 首帧预热深度程序，高空时投影矩阵把地表完全移出采样范围。
    if (this.canopy && this.center.y > 22 && this.warmed) {
      this.matrix.makeTranslation(0,10000,0)
      return
    }
    // 俯卧时隐藏的伞翼使用独立的形变和绳束深度程序。只在首个离屏通道预热，
    // 此时地面在光源视锥之外，主画面仍按当前开伞进度绘制。
    const wing = this.canopy && !this.warmed ? focus.getObjectByName('canopy') : undefined
    const visible = wing?.visible
    if (this.canopy) {
      this.center.y += 1.36
      this.center.z -= 1.15
    }
    camera.position.copy(this.center).addScaledVector(this.direction,this.canopy ? 9 : 3)
    camera.lookAt(this.center)
    camera.updateMatrixWorld()
    this.matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
    const target = renderer.getRenderTarget()
    const material = scene.overrideMaterial
    scene.overrideMaterial = this.depth
    renderer.setRenderTarget(this.target)
    try {
      if (wing) wing.visible = true
      renderer.render(scene,camera)
      this.warmed = true
    } finally {
      if (wing) wing.visible = visible!
      renderer.setRenderTarget(target)
      scene.overrideMaterial = material
    }
  }

  dispose() {
    this.depth.dispose()
    this.target.dispose()
  }
}

// 半影随投影距离增大。近处偏移用世界单位，远处遮挡在深度边缘逐渐淡出。
export const castShadow = /* glsl */`
  uniform highp sampler2DShadow uCastDepth;
  uniform vec3 uCastScale;
  uniform mat4 uCastMatrix;
  float athleteShade(vec3 point) {
    vec3 p = (uCastMatrix * vec4(point,1.)).xyz * .5 + .5;
    if(any(lessThan(p,vec3(0.))) || any(greaterThan(p,vec3(1.)))) return 0.;
    float texel = uCastScale.x;
    float spread = max(0.,p.z/uCastScale.y-3.1)*.005*uCastScale.z;
    vec3 delta = vec3(.78,.36,0.)*(texel+spread);
    vec3 ortho = vec3(delta.y,-delta.x,0.);
    p.z -= (.006+.66*texel/uCastScale.z)*uCastScale.y;
    float light = texture(uCastDepth,p+delta)+texture(uCastDepth,p-delta)
      +texture(uCastDepth,p+ortho)+texture(uCastDepth,p-ortho);
    return (1.-.25*light) * (1.-smoothstep(.47,.96,p.z));
  }
`
