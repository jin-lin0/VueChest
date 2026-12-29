import * as THREE from 'three'
import { outputColor } from './environment'
import type { RunPose } from './motion'
import { clamp } from './routes'

const vertex = /* glsl */`
  varying vec2 vUv;
  void main() {
    vUv = position.xy * .5 + .5;
    gl_Position = vec4(position.xy,0.,1.);
  }
`

// 在线性空间收集超过漫反射白的高光。小图的金字塔同时提供近处光晕和大范围散射。
const depthRange = /* glsl */`
  uniform sampler2D uDepth;
  uniform vec2 uClip;
  float distanceAt(vec2 uv) {
    return uClip.x / max(1.e-6, 1. - texture2D(uDepth, uv).r * uClip.y);
  }
`

const highlights = /* glsl */`
  varying vec2 vUv;
  uniform sampler2D uScene;
  uniform vec2 uTexel;
  uniform vec4 uSun;
  ${depthRange}
  // 以挡住天空的崖壁、林梢和浪唇形成光束。在 1/4 尺寸的高光图中共用 alpha 通道。
  float shafts(){
    if (uSun.z <= 0.) return 0.;
    vec2 ray = uSun.xy - vUv;
    float r = length(ray*vec2(uTexel.y/uTexel.x,1.));
    float phase = 1. / (1.+r*r*9.);
    vec2 stepUv = ray * (.052/max(1.,r*1.9));
    float jitter = fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))));
    vec2 sampleUV = vUv + stepUv*jitter;
    float openSky = 0.;
    for(int i=0; i<16; i++){
      vec2 edge = min(sampleUV,1.-sampleUV);
      float weight = smoothstep(0.,.03,min(edge.x,edge.y));
      openSky += weight * smoothstep(.52*uSun.w,uSun.w,distanceAt(sampleUV));
      sampleUV += stepUv;
    }
    return openSky * (.0625*uSun.z) * phase;
  }
  void main(){
    vec2 t = uTexel * 1.12;
    vec3 a = texture2D(uScene,vUv+t).rgb + texture2D(uScene,vUv-t).rgb;
    vec3 b = texture2D(uScene,vUv+vec2(t.x,-t.y)).rgb + texture2D(uScene,vUv+vec2(-t.x,t.y)).rgb;
    vec3 c = min(vec3(9.),(a+b)*.25);
    float y = dot(c,vec3(.2126,.7152,.0722));
    gl_FragColor = vec4(c * smoothstep(.85,2.15,y),shafts());
  }
`

const develop = /* glsl */`
  varying vec2 vUv;
  uniform sampler2D uScene;
  uniform sampler2D uLight;
  ${depthRange}
  uniform mat4 uReproject;
  uniform vec2 uTexel;
  uniform vec3 uBalance;
  uniform float uShutter;
  uniform float uWet;
  uniform float uTime;
  uniform float uGlow;

  vec2 hash2(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * vec3(.1031,.1030,.0973));
    q += dot(q,q.yzx+33.33);
    return fract((q.xx+q.yz)*q.zy);
  }

  // 玻璃边缘的残水随重力向下滑，只改变水珠正下方的折射方向。
  vec3 droplet(vec2 uv,float scale) {
    vec2 p = uv * vec2(uTexel.y/uTexel.x,1.) * scale;
    vec2 grid = floor(p);
    vec2 seed = hash2(grid);
    float t = fract(uTime*(.27+.26*seed.y)+seed.x);
    vec2 q = fract(p)-.24-seed*.52;
    q.y += (t*t-.48)*.19;
    q.y *= .83;
    float r = .037+.135*seed.y*seed.y;
    float a = (1.-smoothstep(r*.58,r,length(q))) * smoothstep(.01,.1,t) * (1.-smoothstep(.65,1.,t));
    return vec3(q*a,a);
  }

  void main(){
    vec2 xy = vUv*2.-1.;
    float edge = dot(xy,xy);
    vec2 uv = vUv;
    float glint = 0.;
    if(uWet>.005 && edge>.28){
      vec3 drops = droplet(uv,8.7) + droplet(uv,18.4)*.55;
      float wet = uWet*smoothstep(.28,.87,edge);
      uv += drops.xy*wet*.136;
      glint = max(0.,drops.y-drops.x*.47)*wet;
    }
    vec3 c = texture2D(uScene,uv).rgb;
    // 由深度还原本帧像素在上一机位中的位置。只在外围沿运动方向曝光，保留中央路标和人物。
    if(uShutter>0. && edge>.16) {
      float z = texture2D(uDepth,uv).r;
      vec4 last = uReproject*vec4(uv*2.-1.,z*2.-1.,1.);
      vec2 travel = (last.xy/max(last.w,.01)-uv*2.+1.)*.5;
      float l = max(length(travel),.00001);
      travel *= min(uShutter,.021/l) * smoothstep(.16,1.12,edge);
      vec3 tail = texture2D(uScene,uv+travel*.23).rgb+texture2D(uScene,uv+travel*.57).rgb+
        texture2D(uScene,uv+travel).rgb;
      c = c*.49 + tail*.17;
    }
    vec4 glow = textureLod(uLight,uv,1.1)*.54 + textureLod(uLight,uv,2.7)*.31 +
      textureLod(uLight,uv,4.2)*.15;
    float scattering = glow.a * smoothstep(4.,38.,distanceAt(uv));
    float luma = dot(c,vec3(.2126,.7152,.0722));
    c *= mix(vec3(.91,1.025,1.085),uBalance,smoothstep(.045,.91,luma));
    c += vec3(1.,.74,.45)*scattering;
    c += glow.rgb*uGlow + vec3(.008,.012,.015) + glint*vec3(1.36,1.48,1.62);
    c *= 1.-.17*smoothstep(.19,1.72,edge);
    gl_FragColor = vec4(c,1.);
    ${outputColor}
  }
`

export class ActionLens {
  private readonly depth = new THREE.DepthTexture(1,1,THREE.UnsignedIntType)
  readonly frame = new THREE.WebGLRenderTarget(1,1,{
    type: THREE.HalfFloatType, samples: 2, depthTexture: this.depth,
  })
  private readonly light = new THREE.WebGLRenderTarget(1,1,{
    type: THREE.HalfFloatType, generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter, depthBuffer: false,
  })
  private readonly camera = new THREE.OrthographicCamera()
  private readonly previous = new THREE.Matrix4()
  private readonly projectedSun = new THREE.Vector3()
  private readonly uniforms = {
    uClip: { value: new THREE.Vector2() }, uSun: { value: new THREE.Vector4() },
    uTexel: { value: new THREE.Vector2() }, uReproject: { value: new THREE.Matrix4() },
    uBalance: { value: new THREE.Vector3() }, uShutter: { value: 0 }, uTime: { value: 0 },
    uWet: { value: 0 }, uGlow: { value: 0 }, uScene: { value: this.frame.texture },
    uLight: { value: this.light.texture }, uDepth: { value: this.depth },
  }
  private readonly extract = this.pass(highlights)
  private readonly finish = this.pass(develop)
  private readonly triangle = new THREE.Mesh(new THREE.BufferGeometry(),this.extract)
  private lastTime = -Infinity

  constructor() {
    this.triangle.geometry.setAttribute('position',new THREE.Float32BufferAttribute([-1,-1,0,3,-1,0,-1,3,0],3))
    this.triangle.frustumCulled = false
  }

  private pass(fragmentShader: string) {
    return new THREE.ShaderMaterial({
      uniforms: this.uniforms, vertexShader: vertex, fragmentShader, depthTest: false, depthWrite: false,
    })
  }

  prepare(renderer: THREE.WebGLRenderer) {
    this.triangle.material = this.extract
    renderer.setRenderTarget(this.light)
    renderer.compile(this.triangle,this.camera)
    renderer.setRenderTarget(null)
    this.triangle.material = this.finish
    renderer.compile(this.triangle,this.camera)
  }

  resize(width: number, height: number) {
    this.frame.setSize(width,height)
    this.light.setSize(Math.max(1,width>>2),Math.max(1,height>>2))
    this.uniforms.uTexel.value.set(1/width,1/height)
    this.lastTime = -Infinity
  }

  render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera,
    sun: THREE.Vector3, run: RunPose, time: number, reduced: boolean) {
    const u = this.uniforms
    const dt = time - this.lastTime
    this.lastTime = time
    const moving = !reduced && run.phase === 'running' && dt>0 && dt<.085 && run.seconds>.15
    u.uShutter.value = moving ? Math.min(.65,.006/dt) * clamp(run.speed/18,0,1) : 0
    u.uTime.value = time
    const ocean = run.stage === 3 || run.stage === 7
    const snow = run.stage === 4 || run.stage === 5
    u.uGlow.value = ocean ? .104 : snow ? .044 : .074
    if (ocean) u.uBalance.value.set(1.13,1.01,.88)
    else if (snow) u.uBalance.value.set(1.035,1.01,.99)
    else u.uBalance.value.set(1.075,1.015,.94)
    let wet = 0
    if (run.stage === 0) wet = .13+run.cooldown*1.81 + Math.max(0,run.immunity-1.2)*1.8
    if (run.stage === 3) wet = .25 + .57*Math.abs(run.lean) + .24*(1-run.charge)
    if (run.stage === 7 && run.phase === 'won') wet = THREE.MathUtils.smoothstep(camera.position.y,0,1.2)
    u.uWet.value = reduced ? 0 : clamp(wet,0,1)
    renderer.setRenderTarget(this.frame)
    try {
      renderer.render(scene,camera)
      const dir = this.projectedSun.copy(sun).transformDirection(camera.matrixWorldInverse)
      const strength = run.stage === 0 ? .32 : run.stage === 3 ? .46 : snow ? .21 : 0
      const visible = strength * THREE.MathUtils.smoothstep(-dir.z,.21,.59)
      u.uClip.value.set(camera.near,1-camera.near/camera.far)
      if (visible) {
        dir.applyMatrix4(camera.projectionMatrix)
        u.uSun.value.set(.5+.5*dir.x,.5+.5*dir.y,visible,snow ? 710 : 155)
      } else u.uSun.value.z = 0
      u.uReproject.value.copy(this.previous).multiply(camera.matrixWorld).multiply(camera.projectionMatrixInverse)
      this.previous.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
      this.triangle.material = this.extract
      renderer.setRenderTarget(this.light)
      renderer.render(this.triangle,this.camera)
    } finally {
      renderer.setRenderTarget(null)
    }
    this.triangle.material = this.finish
    renderer.render(this.triangle,this.camera)
  }

  dispose() {
    this.frame.dispose()
    this.light.dispose()
    this.triangle.geometry.dispose()
    this.extract.dispose()
    this.finish.dispose()
  }
}
