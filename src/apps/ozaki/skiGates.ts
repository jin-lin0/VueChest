import * as THREE from 'three'
import { batch } from './equipment'
import { outputColor } from './environment'
import type { RunPose } from './motion'
import type { SetPiece } from './outdoors'
import { riskLines, skiFloor, skiSlope, stages } from './routes'
import type { SnowSurface } from './skiContact'

// 杆座埋在雪面下。判定线沿雪板中心量取，给板刃和底座各留一段净空。
const buried = .18
const margin = .14
const gates = [...stages[5].marks,...riskLines[5]]
const smooth = THREE.MathUtils.smoothstep

// 擦杆时先收近该侧的手臂，杖尾跟上后再放开。按预计穿越位置选侧，避免变向时突然换手。
export function clearPost(run: RunPose) {
  for (const mark of gates) {
    const ahead = mark.at-run.meters
    if (Math.abs(ahead)>7) continue
    const path = run.x+run.drift*ahead/Math.max(run.speed,1)-mark.x
    const offset = Math.sign(path)*(mark.radius+margin)-path
    return Math.sign(offset)*(1-smooth(Math.abs(offset),.35,.95))*
      (1-smooth(Math.abs(ahead),1.4,7))*(1-smooth(run.y-skiFloor(run.meters),.4,1.2))
  }
  return 0
}

function gateMesh(ctx: SetPiece) {
  const parts = batch()
  const tube = (bottom: number, top: number, radius: number, color: number) =>
    parts.add(new THREE.CylinderGeometry(radius,radius,top-bottom,10)
      .translate(0,(top+bottom)*.5,0),color)
  tube(0,2.58,.038,0xffffff)
  tube(0,.31,.061,0x131f2a)
  tube(.73,1.18,.039,0xfdf9ea)
  for (const h of [.32,.39,.46,1.57,2.49]) tube(h,h+.036,.047,0x202b36)
  tube(2.54,2.605,.048,0x111b23)
  // 旗面另用一段 UV 区间。靠旗杆的一边缝紧，外缘随风起伏。
  const cloth = new THREE.PlaneGeometry(1.08,.91,ctx.lowPower ? 8 : 14,6).translate(.57,2.05,0)
  const uv = cloth.getAttribute('uv')
  for (let i=0;i<uv.count;i++) uv.setX(i,uv.getX(i)+2)
  parts.add(cloth,0xffffff)
  const material = new THREE.ShaderMaterial({
    uniforms: ctx.uniforms, vertexColors:true, side:THREE.DoubleSide,
    vertexShader: /* glsl */`
      uniform float uTime;
      uniform vec3 uSun;
      uniform float uFlagWind;
      varying vec3 vTint;
      varying vec3 vPoint;
      varying vec2 vUv;
      varying float vLight;
      void main(){
        vec3 p = position;
        vec3 n = normal;
        vUv = uv;
        vTint = instanceColor;
        if (uv.x>1.) {
          float u = uv.x-2.;
          float phase = instanceMatrix[3].z*.63 + uv.y*.81 + u*7.4 - uTime*6.1*uFlagWind;
          float fold = sin(phase)*.081 + sin(phase*1.94)*.019;
          p.z += u*(.08+fold);
          p.y -= u*u*(.067+.023*cos(phase));
          n.x = -(.08+fold+u*(.60*cos(phase)+.273*cos(phase*1.94)));
        } else {
          if(color.b<.99) vTint = color;
        }
        vLight = abs(dot(normalize(mat3(instanceMatrix)*n),uSun));
        vPoint = (instanceMatrix*vec4(p,1.)).xyz;
        gl_Position = projectionMatrix*viewMatrix*vec4(vPoint,1.);
      }
    `,
    fragmentShader: /* glsl */`
      uniform vec3 uFog;
      uniform float uExposure;
      varying vec3 vPoint;
      varying vec2 vUv;
      varying vec3 vTint;
      varying float vLight;
      void main(){
        vec3 c = vTint;
        if (vUv.x>1.) {
          vec2 uv = vUv-vec2(2.,0.);
          float stripe = abs(uv.y-.5);
          if (c.g>.4) {
            float chevron = abs(uv.x-.21-stripe*.84);
            c *= .024+.976*smoothstep(.088,.11,chevron);
          } else {
            c = mix(vec3(.96,.94,.86),c,smoothstep(.14,.16,stripe));
          }
          vec2 hem = min(uv,1.-uv);
          c *= .63+.37*smoothstep(.012,.024,min(hem.x,hem.y));
        }
        float distanceToEye = length(vPoint-cameraPosition);
        c *= vec3(.59,.68,.79)+vec3(1.53,1.31,1.04)*vLight*(.35+.65*uExposure);
        gl_FragColor = vec4(mix(c,uFog,smoothstep(16.,174.,distanceToEye)),1.);
        ${outputColor}
      }
    `,
  })
  const flags = new THREE.InstancedMesh(parts.mesh(material).geometry,material,gates.length*2)
  flags.name = 'ski-gates'
  flags.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  // 整批会随里程前移，不能复用 Three.js 首帧缓存的包围球。
  flags.frustumCulled = false
  ctx.scene.add(flags)
  return flags
}

export function skiGates(ctx: SetPiece) {
  const wind = {value:1}
  const lane = new THREE.Vector4()
  const cast = [new THREE.Vector4(),new THREE.Vector4()]
  ctx.uniforms.uFlagWind = wind
  ctx.uniforms.uGate = {value:lane}
  ctx.uniforms.uGateCast = {value:cast}
  const flags = gateMesh(ctx)
  const mount = new THREE.Object3D()
  const sun = ctx.sunlight.position
  const tint = new THREE.Color()
  const axis = new THREE.Vector3()

  function plant(surface: SnowSurface) {
    const posts = gates.flatMap((mark,i) => [-1,1].map((side,j) => {
      const x = mark.x+side*(mark.radius+margin)
      const y = surface(x,mark.at)-buried
      const color = i>=stages[5].marks.length ? 0xffbe0c : i%2 ? 0x1262c2 : 0xef3411
      return {mark,x,y,side,j,color,index:-1,angle:0,hit:0,at:-1}
    }))
    // 编译着色器前分配实例色。旗面在 174 米处完全融入雾色。
    flags.setColorAt(0,tint)
    flags.instanceColor!.setUsage(THREE.DynamicDrawUsage)
    flags.count = 0

    return (run: RunPose,reduced: boolean) => {
      wind.value = reduced ? 0 : 1
      lane.w = 0
      let count = 0
      for (const post of posts) {
        const {mark,x,y,side,j} = post
        const ahead = mark.at-run.meters
        if (ahead < -12 || ahead > 174) {
          post.at = post.index = -1
          continue
        }
        const index = count++
        const speed = Math.max(run.speed,1)
        // 在杆所在的截面预测肩和板尖的横向位置。越线后保留这次冲量，回正时不跟着人移动。
        let angle = 0
        if (ahead>2 || ahead< -20) post.at = -1
        else if (ahead>=-speed*.11 && post.at<0) {
          const offset = x-run.x-run.drift*ahead/speed
          const reach = .72+.29*Math.sign(offset)*run.lean
          const contact = 1-smooth(Math.abs(offset),.18,reach+.13)
          angle = Math.sign(offset || side)*contact*(1-smooth(ahead,.26,1.62))*
            (1-smooth(run.y-skiFloor(run.meters),1.35,2.4))
          if (ahead<=0) {
            post.at = run.seconds+ahead/speed
            post.hit = angle
          }
        }
        if (post.at>=0) {
          const age = Math.max(0,run.seconds-post.at-.065)
          angle = post.hit*Math.exp(-9*age)*(reduced ? 1 : Math.cos(21*age))
        }
        if (Math.abs(angle)<.001) angle = 0
        if (index!==post.index || angle!==post.angle) {
          if (index!==post.index) {
            flags.setColorAt(index,tint.set(post.color))
            flags.instanceColor!.needsUpdate = true
            post.index = index
          }
          mount.position.set(x,y,-mark.at)
          mount.rotation.set(0,j ? 0 : Math.PI,0)
          if (angle) {
            axis.set(-.46*Math.sign(angle),0,-.888).normalize()
            mount.rotateOnWorldAxis(axis,angle)
          }
          mount.updateMatrix()
          flags.setMatrixAt(index,mount.matrix)
          flags.instanceMatrix.needsUpdate = true
          post.angle = angle
        }
        if (ahead< -5 || ahead>31) continue
        lane.set(mark.x,mark.radius+margin,-mark.at,smooth(ahead,-5,-2)*(1-smooth(ahead,19,31)))
        const slope = skiSlope(mark.at)
        const k = index*16
        const m = flags.instanceMatrix.array
        // 用和杆身相同的矩阵将杆轴与旗面横轴沿阳光投到当地坡面。
        const along = (m[k+5]+slope*m[k+6])/(sun.y+slope*sun.z)
        const across = (m[k+1]+slope*m[k+2])/(sun.y+slope*sun.z)
        cast[j].set(m[k+4]-sun.x*along,m[k+6]-sun.z*along,m[k]-sun.x*across,m[k+2]-sun.z*across)
      }
      flags.count = count
    }
  }
  return {plant}
}
