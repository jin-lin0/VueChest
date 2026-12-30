import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { grid, outputColor } from './environment'
import { air, mesh, type SetPiece } from './outdoors'
import type { RunPose } from './motion'
import type { rig } from './suit'
import { castShadow } from './shadow'

// 三片翼面沿手臂和双腿的骨骼中心线缝合。气室和滚边共用一张网格，图案跟随裁片坐标。
export function wingFabric(ctx: SetPiece, root: THREE.Group, limbs: ReturnType<typeof rig>['limbs']) {
  const cols = ctx.lowPower ? 24 : 36, rows = ctx.lowPower ? 12 : 18
  const count = (cols+1)*(rows+1)
  const panels = [-1,1,0].map(side => {
    const { geometry } = grid(cols,rows)
    const cuts = new THREE.BufferAttribute(new Float32Array(count*3),3)
    for (let i=0; i<count; i++) cuts.setXYZ(i,(i%(cols+1))/cols,Math.floor(i/(cols+1))/rows,side)
    geometry.setAttribute('cut',cuts)
    return geometry
  })
  const geometry = mergeGeometries(panels)
  const position = geometry.getAttribute('position') as THREE.BufferAttribute
  position.setUsage(THREE.DynamicDrawUsage)
  ctx.uniforms.uFold = { value: 0 }
  const cloth = mesh(root,geometry,new THREE.ShaderMaterial({
    uniforms: ctx.uniforms, side: THREE.DoubleSide,
    vertexShader: /* glsl */`
      attribute vec3 cut;
      varying vec3 vCut;
      varying vec3 vPoint;
      void main(){
        vCut = cut;
        vPoint = (modelMatrix*vec4(position,1.)).xyz;
        gl_Position = projectionMatrix*viewMatrix*vec4(vPoint,1.);
      }
    `,
    fragmentShader: /* glsl */`
      varying vec3 vCut;
      varying vec3 vPoint;
      uniform float uExposure;
      uniform sampler2D uFine;
      uniform float uFold;
      ${air}
      ${castShadow}
      float stripe(float x,float size){
        float aa = max(.0002,fwidth(x)*.5);
        return 1.-smoothstep(size-aa,size+aa,abs(x));
      }
      void main(){
        float t = vCut.x, f = vCut.y;
        float hem = min(1.-t,1.-f);
        float tail = 1.-abs(vCut.z);
        float rib = t*9.;
        float cell = fract(rib);
        float visible = 1.-smoothstep(.21,.72,fwidth(rib));
        float grain = texture2D(uFine,vCut.xy*1.7).b;
        vec3 n = normalize(cross(dFdx(vPoint),dFdy(vPoint)));
        // 用裁片横向的曲率补足网格之间的气室弧度。排气时布面变平，斜向褶痕加深。
        vec3 along = dFdy(vPoint)*dFdx(t)-dFdx(vPoint)*dFdy(t);
        vec3 across = cross(along,n);
        across *= inversesqrt(max(dot(across,across),1.e-15));
        float tension = smoothstep(0.,.14,min(t,f))*smoothstep(0.,.11,hem);
        float crease = sin(f*59.+t*98.+grain*1.4);
        float slope = mix(1.-2.*cell,crease*.81,uFold);
        n = normalize(n - across*slope*visible*tension*.26);
        vec3 view = normalize(cameraPosition-vPoint);
        vec3 panel = mix(vec3(.56,.044,.007),vec3(.94,.179,.008),smoothstep(.44,.82,t));
        float chevron = f-.205-.094*t;
        panel = mix(panel,vec3(.93,.91,.76),stripe(chevron,.036));
        panel = mix(panel,vec3(.97,.4,.019),stripe(chevron-.083,.016));
        panel = mix(panel,vec3(.011,.022,.043),1.-smoothstep(.021,.043,hem));
        float seam = stripe(min(cell,1.-cell),.048)*visible;
        float tape = stripe(hem-.023,.004);
        panel *= (.85+.27*grain+.057*crease*uFold)*(1.-.39*seam);
        panel += vec3(.2,.22,.21)*tape;
        float ambient = (.39+.61*smoothstep(0.,.23,t))*mix(1.,.76,tail);
        float against = max(0.,-dot(n,uSun));
        float sun = uExposure*(1.-.92*athleteShade(vPoint+n*sign(dot(n,uSun))*.022));
        vec3 diffuse = .66*vec3(.77,.87,1.)*ambient + vec3(2.4,1.97,1.66)*sun*
          (max(0.,dot(n,uSun))+.37*against);
        float sheen = pow(max(0.,dot(n,normalize(view+uSun))),28.);
        float edge = pow(1.-clamp(dot(n,view),0.,1.),3.);
        vec3 color = panel*diffuse + sun*(sheen+.6*edge)*vec3(.17,.15,.136);
        gl_FragColor = vec4(mist(color,vPoint),1.);
        ${outputColor}
      }
    `,
  }),'wingsuit')
  cloth.frustumCulled = false
  const inner = new THREE.Vector3(), outer = new THREE.Vector3(), bend = new THREE.Vector3()
  const arch = new Float32Array(cols+1)
  const elbow = .31/.58
  const weights = new Float32Array(cols+1)
  for (let i=0; i<=cols; i++) {
    const t = i/cols
    arch[i] = Math.sin(Math.PI*t)*(.088+.012*Math.sin(t*18*Math.PI))
    weights[i] = Math.min(t/elbow,(1-t)/(1-elbow))
  }
  function legAt(index: number, f: number, out: THREE.Vector3) {
    const leg = limbs[index].leg
    if (f<.5) return out.lerpVectors(leg.start,leg.joint,f*2)
    return out.lerpVectors(leg.joint,leg.reach,2*f-1)
  }
  return (run: RunPose, time: number, folded: number) => {
    ctx.uniforms.uFold.value = folded
    const pressure = THREE.MathUtils.clamp(Math.hypot(run.speed,run.vertical,run.drift)/41,.61,1.12)
    for (let panel=0; panel<3; panel++) {
      const tail = panel===2
      const { arm, leg, side } = limbs[tail ? 0 : panel]
      // 位移由肘关节相对肩腕连线的偏差决定，整片翼面共用，沿翼弦向后衰减。
      bend.lerpVectors(arm.start,arm.reach,elbow).subVectors(arm.joint,bend)
      const load = pressure*(tail ? .52-.26*folded : (1+side*run.lean*.18)*(1-.69*folded))
      for (let j=0; j<=rows; j++) {
        const f = j/rows
        if (tail) {
          legAt(0,f,inner)
          legAt(1,f,outer)
        } else {
          if (f<1/3) inner.lerpVectors(arm.start,leg.start,f*3)
          else legAt(panel,(f*3-1)/2,inner)
          outer.lerpVectors(arm.reach,leg.reach,f)
        }
        const tension = load*Math.min(1,5*f,4*(1-f))
        const ripple = tail ? 0 : .01*pressure*Math.sin(time*17-f*14+side)*Math.sin(Math.PI*f)
        const falloff = tail ? 0 : (1-f)**3
        outer.sub(inner)
        outer.z += ripple
        for (let i=0; i<=cols; i++) {
          const t = i/cols
          const weight = weights[i]*falloff
          const k = panel*count+j*(cols+1)+i
          position.setXYZ(k,inner.x+outer.x*t+bend.x*weight,inner.y+outer.y*t+bend.y*weight,
            inner.z+outer.z*t+bend.z*weight+arch[i]*tension)
        }
      }
    }
    position.needsUpdate = true
  }
}
