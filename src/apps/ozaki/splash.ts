import * as THREE from 'three'
import { hash, outputColor } from './environment'
import type { RunPose } from './motion'
import { mesh, patch, type SetPiece } from './outdoors'
import { swell } from './surf'

export const poolColumns = (lowPower: boolean) => lowPower ? 92 : 120

// 海面网格在靶区加密。先定位所在四边形，再按实际索引对三角形内的波高插值。
export function basinSampler(grid: THREE.BufferGeometry, lowPower: boolean) {
  const p = grid.getAttribute('position')
  const stride = poolColumns(lowPower)+1
  const rows = p.count/stride
  const elevation = (i: number,time: number) => p.getY(i)+swell(p.getX(i),-p.getZ(i),time)
  return (x: number,z: number,time: number) => {
    let col=0,row=0
    for (let n=stride-1; n-col>1;) {
      const mid = (col+n)>>1
      if (x<p.getX(mid)) n=mid
      else col=mid
    }
    for (let n=rows-1; n-row>1;) {
      const mid = (row+n)>>1
      if (z>p.getZ(mid*stride)) n=mid
      else row=mid
    }
    const i = row*stride+col
    const u = (x-p.getX(i))/(p.getX(i+1)-p.getX(i))
    const v = (z-p.getZ(i))/(p.getZ(i+stride)-p.getZ(i))
    const a = elevation(i+1,time), b = elevation(i+stride,time)
    return u+v<1 ? a*u+b*v+elevation(i,time)*(1-u-v)
      : a*(1-v)+b*(1-u)+elevation(i+stride+1,time)*(u+v-1)
  }
}

export function entrySplash(ctx: SetPiece) {
  const count = ctx.lowPower ? 400 : 880
  const geometry = new THREE.BufferGeometry()
  const velocity = new THREE.BufferAttribute(new Float32Array(3*count),3)
  const grain = new THREE.BufferAttribute(new Float32Array(2*count),2)
  for (let i=0; i<count; i++) {
    const a = 2 * Math.PI * hash(i+483)
    const v = .58 + 2.62 * hash(i+21)
    velocity.setXYZ(i,Math.cos(a)*v,2.22+4.13*hash(i+136)-v*.38,Math.sin(a)*v)
    grain.setXY(i,hash(i+352),hash(i+419))
  }
  geometry.setAttribute('position',velocity)
  geometry.setAttribute('grain',grain)
  const splash = new THREE.Vector4()
  ctx.uniforms.uSplash = { value:splash }
  const mist = new THREE.Points(geometry,new THREE.ShaderMaterial({
    uniforms: ctx.uniforms, transparent: true, depthWrite: false,
    vertexShader: /* glsl */`
      uniform vec4 uSplash;
      uniform float uPixels;
      attribute vec2 grain;
      varying float vAlpha;
      void main() {
        float t = max(0.,uSplash.z-grain.y*.15);
        vec3 point = t*position*uSplash.w;
        point.y -= 4.905*t*t;
        vec4 eye = modelViewMatrix*vec4(point,1.);
        float vapor = step(.63,grain.x);
        float size = mix(.028+grain.x*.083,.13+.57*t,vapor);
        vAlpha = min(1.,uSplash.w)*mix(.97,.31,vapor)*smoothstep(0.,.06,t)*(1.-smoothstep(.51,1.,uSplash.z));
        gl_Position = projectionMatrix * eye;
        gl_PointSize = clamp(size*uPixels*projectionMatrix[1][1] / max(1., -2.*eye.z),1.,88.);
      }
    `,
    fragmentShader: /* glsl */`
      varying float vAlpha;
      void main() {
        vec2 p = 2.*gl_PointCoord-1.;
        gl_FragColor = vec4(1.4,1.63,1.68,vAlpha*(1.-smoothstep(0.,1.,dot(p,p))));
        ${outputColor}
      }
    `,
  }))
  mist.name = 'entry-splash'
  mist.renderOrder = 7
  ctx.scene.add(mist)
  const crest = patch(80,10,(p,c,r) => {
    const angle = c*Math.PI/40
    p.set(Math.cos(angle),r/10,Math.sin(angle))
  })
  const crown = mesh(ctx.scene,crest,new THREE.ShaderMaterial({
    uniforms:ctx.uniforms, transparent:true, depthWrite:false, side:THREE.DoubleSide,
    vertexShader: /* glsl */`
      uniform vec4 uSplash;
      varying vec3 vPoint;
      varying vec3 vSheet;
      void main() {
        float angle = atan(position.z,position.x);
        float arc = position.y;
        float teeth = .5+.26*sin(13.*angle)+.17*sin(23.*angle+.64)+.07*sin(35.*angle+1.);
        float t = uSplash.z;
        float force = uSplash.w;
        float tip = (2.6+teeth*3.1)*t*force - 4.905*t*t;
        float radius = .136+force*t*(.59+arc*arc*(1.43+.7*teeth));
        vec3 p = vec3(radius*position.x,mix(-.17,max(-.06,tip),arc),radius*position.z);
        vSheet = vec3(position.xz,arc);
        vPoint = (modelMatrix*vec4(p,1.)).xyz;
        gl_Position = projectionMatrix*viewMatrix*vec4(vPoint,1.);
      }
    `,
    fragmentShader: /* glsl */`
      varying vec3 vPoint;
      varying vec3 vSheet;
      uniform sampler2D uWater;
      uniform vec4 uSplash;
      uniform vec3 uSun;
      void main() {
        vec2 uv = vSheet.xy*1.17 + vSheet.z*vec2(.14,.42);
        vec3 a = texture2D(uWater,uv-vec2(.14,1.14)*uSplash.z).rgb;
        vec3 n = normalize(vec3(vSheet.x,-.13-vSheet.z,vSheet.y)+.83*(a-.5));
        vec3 ray = normalize(vPoint-cameraPosition);
        float rim = pow(1.-abs(dot(n,ray)),2.);
        float shimmer = pow(max(0.,dot(reflect(ray,n),uSun)),29.);
        float broken = smoothstep(.24,.64,a.b+.38*(1.-vSheet.z));
        float alpha = (.32+.36*rim+.19*a.b)*broken*smoothstep(0.,.03,uSplash.z);
        vec3 water = mix(vec3(.045,.39,.42),vec3(1.3,1.64,1.56),rim+a.b*.48);
        gl_FragColor = vec4(water+vec3(2.6,1.81,.93)*shimmer,alpha);
        ${outputColor}
      }
    `,
  }),'entry-crown')
  crown.frustumCulled = false
  crown.renderOrder = 6
  return (hit: THREE.Vector3, t: number, entered: boolean, run: RunPose) => {
    mist.visible = crown.visible = entered && t<.94
    const tilt = Math.abs(Math.sin(run.rotation*Math.PI/180))
    const force = (.94+.79*tilt)*(1-.59*run.seal)
    splash.set(hit.x,hit.z,entered ? t : -1,force)
    mist.position.copy(hit)
    crown.position.copy(hit)
  }
}
