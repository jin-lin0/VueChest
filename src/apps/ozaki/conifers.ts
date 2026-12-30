import * as THREE from 'three'
import type { CanyonLight } from './canyonLight'
import { atmosphere, hash, outputColor, riverFogRange, sunDirection, type Textures } from './environment'
import { air, type SetPiece } from './outdoors'

// 两片树冠在同一根中轴上折起。按树梢宽度收窄顶边，减少轮廓外的透明像素。
function crown(low: boolean) {
  const points: number[] = [], coords: number[] = [], indices: number[] = []
  const sides = low ? [-1,1] : [-1,0,1]
  for (let plane=0;plane<2;plane++) {
    for (const s of sides) {
      const i = points.length/3
      for (const height of [0,1]) {
        const x = s*(height ? .129 : .434)
        const z = low ? 0 : Math.abs(x)*.36
        if (plane) points.push(-z,height,x)
        else points.push(x,height,z)
        coords.push(.5+x,height)
      }
      if (s!==-1) indices.push(i-2,i,i-1,i,i+1,i-1)
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(points,3))
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(coords,2))
  geometry.setIndex(indices)
  return geometry
}

// 近处从主干向外展开轮生枝，侧梢下垂，枝端向上。负 v 标识树皮，u 大于 1 标识枝叶。
function boughs(low: boolean) {
  const points: number[] = [], coords: number[] = [], indices: number[] = []
  const sides = low ? 5 : 7
  for (let i=0;i<=sides;i++) {
    const a = i*Math.PI*2/sides, x = Math.cos(a), z = Math.sin(a)
    points.push(.032*x,-.04,.032*z,.006*x,.92,.006*z)
    coords.push(i/sides,-2,i/sides,-1)
    const k = i*2
    if (i) indices.push(k-2,k-1,k,k,k-1,k+1)
  }
  const count = low ? 11 : 21
  for (let i=0;i<count;i++) {
    const h = .145+.78*i/count, a = i*2.4+.29*hash(i+302)
    const x = Math.cos(a), z = Math.sin(a)
    const length = (.055+.436*(1-h))*(.82+.25*hash(i+93))
    const base = points.length/3
    const sweep = .33+.13*hash(i+18)
    for (const [r,w,drop] of [[0,0,0],[.38,-1,.26],[.45,0,.117],[.38,1,.26],
      [.81,-.6,.18],[1,0,.04],[.81,.6,.18]]) {
      const span = w*sweep
      points.push(length*(r*x-span*z),h-length*drop,length*(r*z+span*x))
      coords.push(2.5+w*.5*(i%2 ? -1 : 1),r)
    }
    indices.push(base,base+1,base+2,base,base+2,base+3,
      base+1,base+4,base+2,base+2,base+4,base+5,
      base+2,base+5,base+6,base+2,base+6,base+3)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(points,3))
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(coords,2))
  geometry.setIndex(indices)
  return geometry
}

interface RiverBank {
  light: CanyonLight
  clock: THREE.IUniform<number>
  maps: Textures
  lowPower: boolean
}

export function conifers(site: SetPiece | RiverBank, count: number) {
  const river = 'light' in site
  const { lowPower: low, maps } = site
  const range = river ? (low ? 28 : 44) : (low ? 54 : 91)
  const material = new THREE.ShaderMaterial({
    uniforms: {
      ...(river ? {
        uSun: {value:sunDirection}, uTime:site.clock, uCanyon: {value:site.light.texture}, uRange: {value:riverFogRange},
      } : site.uniforms),
      uFir: {value:maps.trees}, uSprig: {value:maps.sprig}, uBark: {value:maps.stone},
      uBoughRange: {value:range},
    },
    defines: river ? { RIVER: 1 } : site.stage===5 ? { FROST: 1 } : {},
    side: THREE.DoubleSide,
    vertexShader: /* glsl */`
      uniform float uTime;
      uniform vec3 uSun;
      uniform float uBoughRange;
      uniform float uRange;
      varying vec2 vUv;
      varying vec3 vPoint;
      varying vec3 vSpecies;
      varying vec4 vLight;
      ${river ? site.light.shader : ''}
      void main() {
        vec3 root = instanceMatrix[3].xyz;
        float d = distance(root,cameraPosition);
        bool detail = uv.y<0. || uv.x>1.;
        // 整株在同一距离结束淡出。包围球仍与边界相交时，避免亚像素小三角形留下亮点。
        if (d >= (detail ? uBoughRange : uRange)) {
          gl_Position = vec4(2.,2.,2.,1.);
          return;
        }
        float fade = smoothstep(.59,1.,d/uBoughRange);
        vec3 local = position;
        if (uv.y<0.) local.xz *= 1.-fade;
        vec3 offset = mat3(instanceMatrix)*local;
        float h = clamp(position.y,0.,1.);
        float phase = dot(root.xz,vec2(.17,.21));
        float gust = sin(uTime*1.37+phase)+.41*sin(2.7*uTime-phase*2.);
        float sway = (.058+.071*gust)*h*h;
        // 主干与冠层一起弯曲。小枝再随风上抬，根部不移动。
        vPoint = root+offset+vec3(sway,0.,.31*sway);
        if (uv.x>1.) vPoint.y += .04*uv.y*sin(phase+uTime*2.3+offset.x*1.7);
        #ifdef RIVER
          float sun = exposureAt(vPoint);
        #else
          float sun = mix(instanceColor.r,instanceColor.g,min(1.,2.*h));
          sun = mix(sun,instanceColor.b,max(0.,2.*h-1.));
        #endif
        vec3 radial = normalize(vec3(offset.x,uv.y<0. ? .001 : .61,offset.z));
        float light = .28+.72*max(0.,dot(radial,uSun));
        // 在雾中逐渐稀疏树冠，避免河岸或山坡分段切换时整片林子闪现。
        fade += smoothstep(.84,1.,d/uRange);
        vLight = vec4(light*sun,fade,h,.5+.5*sin(4.71*phase));
        vUv = uv;
        float index = mod(floor(abs(root.z)),3.);
        vSpecies = vec3(float(index==0.),float(index==1.),float(index==2.));
        gl_Position = projectionMatrix*viewMatrix*vec4(vPoint,1.);
      }
    `,
    fragmentShader: /* glsl */`
      varying vec2 vUv;
      varying vec3 vPoint;
      varying vec3 vSpecies;
      varying vec4 vLight;
      uniform sampler2D uFir;
      uniform sampler2D uSprig;
      uniform sampler2D uBark;
      ${river ? atmosphere : air}
      void main() {
        float h = vLight.z;
        float fade = vLight.y;
        vec3 color;
        if (vUv.y<0.) {
          float bark = texture2D(uBark,vec2(vUv.x*2.,vPoint.y*.35)).b;
          color = mix(vec3(.046,.026,.017),vec3(.24,.15,.077),bark);
        } else {
          bool branch = vUv.x>1.;
          float leaf = branch ? texture2D(uSprig,vUv-vec2(2.,0.)).r :
            dot(texture2D(uFir,vUv).rgb,vSpecies);
          float coverage = smoothstep(.029,.23,length(fwidth(vUv)));
          float cut = mix(.153,.069,coverage);
          // 近处让立体枝条透出，远处只保留整株轮廓。
          if (leaf<cut+(branch ? fade : max(fade-1.,.14*(1.-fade)*(1.-h)))) discard;
          vec3 tint = mix(vec3(.009,.046,.039),vec3(.064,.116,.054),vLight.w);
          color = tint*(.32+leaf*(.79+1.17*h)+coverage*.31);
          #ifdef FROST
            float snow = smoothstep(.35,.86,leaf+.13*h+.071*vLight.w);
            color = mix(color,vec3(.66,.8,.89),snow);
          #endif
        }
        color *= mix(vec3(.29,.44,.61),vec3(1.63,1.39,1.02),vLight.x)*(.6+.52*h);
        #ifdef RIVER
          gl_FragColor = vec4(aerial(color,vPoint-cameraPosition),1.);
        #else
          gl_FragColor = vec4(mist(color,vPoint),1.);
        #endif
        ${outputColor}
      }
    `,
  })
  const trees = new THREE.InstancedMesh(crown(low),material,count)
  const detail = new THREE.InstancedMesh(boughs(low),material,count)
  trees.name = river ? 'river-pines' : 'fir-crowns'
  detail.name = river ? 'river-pine-boughs' : 'fir-boughs'
  return { trees, detail, range }
}
