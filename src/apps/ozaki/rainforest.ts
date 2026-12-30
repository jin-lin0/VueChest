import * as THREE from 'three'
import grove from './assets/grove.png'
import { hash, outputColor } from './environment'
import { air, crags, type SetPiece } from './outdoors'
import { landings } from './routes'

// 俯视始终保留起伏的林冠。近处加上分叉的枝叶和收细的树干，共用树根、风相和光照。
function treeGeometry(close: boolean, lowPower: boolean) {
  const vertices: number[] = [], coords: number[] = [], indices: number[] = []
  function vertex(x: number, y: number, z: number, u: number, v: number) {
    vertices.push(x,y,z)
    coords.push(u,v)
  }
  if (!close) {
    // 保持投影贴图的完整范围，标准档在冠缘增加高低交错的侧梢。
    vertex(.032,1,-.046,.532,.546)
    const sides = lowPower ? 4 : 8
    for (let i=0; i<sides; i++) {
      const a = i*Math.PI*2/sides-Math.PI*.75
      const u = .5+THREE.MathUtils.clamp(Math.cos(a)*Math.SQRT1_2,-.5,.5)
      const v = .5+THREE.MathUtils.clamp(Math.sin(a)*Math.SQRT1_2,-.5,.5)
      const h = .43+.19*hash(i+11)+(lowPower ? .08 : i%2*.17)
      vertex(u-.5,h,.5-v,u,v)
      indices.push(0,i+1,(i+1)%sides+1)
    }
  } else {
    for (let i=0; i<5; i++) {
      const a = i*Math.PI*2/5
      vertex(.025*Math.cos(a),-.07,.025*Math.sin(a),i/5,-2)
      vertex(.009*Math.cos(a)+.027,.78,.009*Math.sin(a),i/5,-1)
      const j = 2*i, k = (j+2)%10
      indices.push(j,j+1,k,k,j+1,k+1)
    }
    const arms = lowPower ? 4 : 6
    for (let i=0; i<arms; i++) {
      const a = 2.4*i+.21*hash(i+39), x = Math.cos(a), z = Math.sin(a)
      const h = .24+.31*i/arms
      const stem = .027*(h+.07)/.85
      const reach = .23+.11*hash(i+65)
      const width = .27+.14*hash(i+170)
      // 侧枝从树皮生长到叶簇内部，斜视时可从叶间看到逐渐收细的木质分叉。
      if (!lowPower) {
        const wood = vertices.length/3
        for (let k=0;k<3;k++) {
          const s = Math.cos(k*2.0944), y = Math.sin(k*2.0944)
          vertex(stem-.014*s*z,h+.014*y,.014*s*x,k/3,-1.54)
          vertex(stem+.77*reach*x-.004*s*z,h+.24+.004*y,.77*reach*z+.004*s*x,k/3,-1.13)
          const j = wood+2*k, n = wood+(2*k+2)%6
          indices.push(j,j+1,n,n,j+1,n+1)
        }
      }
      const start = vertices.length/3
      vertex(stem,h,0,.5,0)
      for (const side of [-1,1]) {
        vertex(stem+.19*x-side*width*z,h+.12,.19*z+side*width*x,(side+1)/2,.16)
        vertex(stem+reach*x-side*.31*z,h+.42,reach*z+side*.31*x,(side+1)/2,1)
      }
      vertex(stem+.27*x,h+.5,.27*z,.5,1)
      indices.push(start,start+1,start+2,start,start+2,start+5,
        start,start+5,start+4,start,start+4,start+3)
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setIndex(indices)
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3))
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(coords,2))
  return geometry
}

export function rainforest(ctx: SetPiece, height: (x: number,z: number) => number) {
  const atlas = ctx.load(grove)
  atlas.wrapS = atlas.wrapT = THREE.ClampToEdgeWrapping
  const size = ctx.lowPower ? 448 : 768
  // R 为地表遮蔽，G 为林冠海拔（米）。枝叶和地面只共用这一张静态遮蔽图。
  const shade = new Uint8Array(size*size*2)
  const shadows = new THREE.DataTexture(shade,size,size,THREE.RGFormat)
  ctx.uniforms.uForest = { value: shadows }
  const material = new THREE.ShaderMaterial({
    uniforms: { ...ctx.uniforms, uGrove: { value: atlas } },
    defines: ctx.lowPower ? {} : { CANOPY_DETAIL: 1 },
    side: THREE.DoubleSide,
    vertexShader: /* glsl */`
      uniform float uTime;
      uniform vec3 uSun;
      uniform sampler2D uForest;
      uniform sampler2D uShore;
      uniform vec2 uExtent;
      uniform float uSeaLevel;
      varying vec2 vLeaf;
      varying vec3 vLight;
      varying vec3 vPoint;
      varying vec3 vSpecies;
      varying vec3 vColor;
      void main() {
        vec3 root = instanceMatrix[3].xyz;
        float species = mod(floor(abs(root.x*1.7+root.z)),3.);
        vSpecies = vec3(float(species==0.),float(species==1.),float(species==2.));
        vLeaf = uv;
        // 俯视图的 RGB 分别记录太阳方位相差 120° 时的叶层受光。
        // 将太阳换到树冠局部空间，再插值三个方向，树转向后依然向阳。
        vec2 sun = normalize(vec2(dot(normalize(instanceMatrix[0].xyz),uSun),
          dot(normalize(instanceMatrix[2].xyz),uSun)));
        vLight = max(vec3(0.),vec3(1.)+2.*vec3(sun.x,-.5*sun.x+.866*sun.y,-.5*sun.x-.866*sun.y));
        vLight /= dot(vLight,vec3(1.));
        vec3 offset = mat3(instanceMatrix)*position;
        float gust = sin(dot(root.xz,vec2(.094,.069))+uTime*1.55);
        float bend = .19*gust+.072*sin(offset.z*1.6-uTime*3.2);
        // 侧梢错开高度，避免相邻树的剪影都是同一个尖顶。
        #ifndef BRANCH
          offset.y += (1.-position.y)*.21*instanceMatrix[1].y*
            sin(dot(root.xz,vec2(2.63,.79))+position.x*6.+position.z*4.);
        #endif
        offset.x += bend*position.y*position.y;
        offset.z += .11*bend*position.y;
        vPoint = root+offset;
        // 沿日照方向采样上游树冠。高树背阴侧、相邻矮树和林隙受到不同程度的遮挡。
        vec2 shadowUV = .5+vPoint.xz/1152.;
        float over = 255.*texture2D(uForest,shadowUV+7.*uSun.xz/1152.).g-vPoint.y-7.*uSun.y;
        #ifdef CANOPY_DETAIL
          over = max(over,255.*texture2D(uForest,shadowUV+16.*uSun.xz/1152.).g-vPoint.y-16.*uSun.y);
        #endif
        float ridge = uSeaLevel+255.*texture2D(uShore,.5+vPoint.xz/uExtent).g;
        float openSky = 1.-.81*smoothstep(-1.9,3.3,max(over,ridge-vPoint.y));
        float warm = .48+.26*sin(root.x*.064+root.z*.035)+.105*species+.12*sin(root.z*3.47);
        vec3 leaf = mix(vec3(.023,.096,.044),vec3(.167,.224,.043),clamp(warm*warm,0.,1.));
        vec3 radial = normalize(vec3(offset.x,instanceMatrix[1].y*(position.y-.42),offset.z));
        float light = clamp(.12+.92*dot(radial,uSun),0.,1.);
        vColor = leaf*(.58+.45*position.y)*(vec3(.29,.44,.58)+vec3(1.69,1.49,1.11)*light*openSky);
        float rim = pow(max(0.,dot(normalize(root-cameraPosition),uSun)),5.);
        vColor += vec3(.235,.208,.028)*rim*position.y*openSky;
        gl_Position = projectionMatrix*viewMatrix*vec4(vPoint,1.);
      }
    `,
    fragmentShader: /* glsl */`
      uniform sampler2D uGrove;
      uniform sampler2D uFine;
      varying vec2 vLeaf;
      varying vec3 vLight;
      varying vec3 vPoint;
      varying vec3 vSpecies;
      varying vec3 vColor;
      ${air}
      void main() {
        vec3 color;
        #ifdef BRANCH
          float range = distance(cameraPosition,vPoint);
          if (range>138.) discard;
        #endif
        if (vLeaf.y<0.) {
          vec2 wood = vec2(vPoint.x+.62*vPoint.z,vPoint.y);
          float bark = texture2D(uFine,wood*vec2(2.2,.27)).b;
          color = vec3(.12,.072,.036)*(.19+.75*bark);
        } else {
          #ifdef BRANCH
            vec2 tile = vec2(1.,0.);
          #else
            vec2 tile = vec2(vSpecies.y,1.-vSpecies.z);
          #endif
          vec2 uv = (tile+vLeaf)*.5;
          // 限制过小的远景纹素串到邻格。细节已小于屏幕像素时保留林冠的明暗和外形。
          float footprint = max(length(dFdx(vLeaf)),length(dFdy(vLeaf)));
          float coverage = smoothstep(.036,.25,footprint);
          vec3 sampleLight = texture2D(uGrove,uv,-.62).rgb;
          #ifdef BRANCH
            float leaf = dot(sampleLight,vSpecies);
            if (leaf<mix(.14,.078,coverage)+smoothstep(68.,137.,range)) discard;
            color = vColor*(.31+leaf*leaf*1.95+.32*coverage);
          #else
            float leaf = dot(sampleLight,vLight);
            float density = dot(sampleLight,vec3(.33333));
            float edge = smoothstep(.34,.51,length(vLeaf-.5));
            if (density<mix(.083,.058,coverage)+edge*coverage*.19) discard;
            // 保留受光叶梢与下层枝条的反差，避免纹理缩小时整株只剩一个平均色。
            float lobe = max(0.,leaf-.34);
            color = vColor*(.19+leaf*(.69+1.84*leaf)+.97*lobe+.19*coverage);
          #endif
        }
        gl_FragColor = vec4(mist(color,vPoint),1.);
        ${outputColor}
      }
    `,
  })
  const branches = new THREE.ShaderMaterial({
    uniforms: material.uniforms, side: THREE.DoubleSide, defines: { BRANCH: 1 },
    vertexShader: material.vertexShader, fragmentShader: material.fragmentShader,
  })
  const target = landings[1]
  const sun: THREE.Vector3 = ctx.uniforms.uSun.value
  const density = size/1152
  function stamp(x: number,z: number,r: number,strength: number,top = 0) {
    const u = x*density+size/2-.5, v = z*density+size/2-.5, radius = r*density
    for (let j=Math.ceil(v-radius);j<=v+radius;j++) {
      for (let i=Math.ceil(u-radius);i<=u+radius;i++) {
        const alpha = 1-THREE.MathUtils.smoothstep((i-u)**2+(j-v)**2,.08*radius*radius,radius*radius)
        const k = (j*size+i)*2
        shade[k] = Math.max(shade[k],strength*alpha)
        if (top) shade[k+1] = Math.max(shade[k+1],Math.min(255,top-r*(1-alpha)))
      }
    }
  }
  const tree = new THREE.Object3D()
  const spacing = ctx.lowPower ? 9 : 7.6
  const cols = Math.ceil(1030/spacing), rows = Math.ceil(702/spacing)
  const crowns = new THREE.InstancedMesh(treeGeometry(false,ctx.lowPower),material,cols*rows)
  const detail = new THREE.InstancedMesh(treeGeometry(true,ctx.lowPower),branches,Math.ceil(290/spacing)**2)
  crowns.count = detail.count = 0
  for (let i=0;i<rows*cols;i++) {
    const seed = i*19
    const x = (i%cols-cols/2+hash(seed))*spacing
    const z = (Math.floor(i/cols)-rows/2+hash(seed+1))*spacing
    const d = Math.hypot(x-target.x,z+target.y)
    const y = height(x,z)
    if (y<.8 || d<29+5*hash(seed+2)) continue
    const slope = Math.abs(height(x+3,z)-y)+Math.abs(height(x,z-3)-y)
    if (slope>4.4 || crags(x*.021,z*.021)+.29*hash(seed+3)<.39+.034*slope) continue
    // 同片树林有共同的主冠层高度，低矮的幼树填补林隙，少量高树穿出上层。
    const growth = crags(x*.035+9,z*.035)
    const h = 4.1+6.5*growth+9.2*hash(seed+4)**1.36
    const width = (.82+.43*hash(seed+5))*h
    tree.position.set(x,y-.34,z)
    tree.scale.set(width,h,width*(.8+hash(seed+6)*.37))
    tree.rotation.y = hash(seed+7)*6.283
    tree.updateMatrix()
    crowns.setMatrixAt(crowns.count++,tree.matrix)
    if (d<134) detail.setMatrixAt(detail.count++,tree.matrix)
    stamp(x,z,width*.35,142,y+h)
    // 让林隙保留日照。树冠向下投影为几簇有高差的阴影，避免一棵树一个圆斑。
    // 先落到树根高度，再按坡面高度修正投影长度。
    const length = .73*h/sun.y
    const slopeHeight = height(x-length*sun.x,z-length*sun.z)-y
    const cast = length*THREE.MathUtils.clamp(1-slopeHeight/(.73*h),.54,1.6)
    const shadeX = x-cast*sun.x, shadeZ = z-cast*sun.z
    stamp(shadeX,shadeZ,width*.31,217)
    for (let j=0;j<5;j++) {
      const a = tree.rotation.y-2.4*j
      const r = width*(.18+.14*hash(seed+8+j))
      stamp(shadeX+r*Math.cos(a),shadeZ-r*Math.sin(a),width*(.18+.08*hash(seed+13+j)),239)
    }
  }
  shadows.magFilter = THREE.LinearFilter
  shadows.minFilter = THREE.LinearMipmapLinearFilter
  shadows.generateMipmaps = true
  shadows.needsUpdate = true
  ctx.generated.push(shadows)
  crowns.name = 'forest-crowns'
  detail.name = 'forest-branches'
  ctx.scene.add(crowns,detail)
  ctx.scenery.include(crowns,.4)
  ctx.scenery.include(detail,.4,138)
  return detail
}
