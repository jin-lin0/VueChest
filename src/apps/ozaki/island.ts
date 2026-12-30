import * as THREE from 'three'
import { hash, outputColor } from './environment'
import { air, bedrock, crags, mesh, noise, patch, type SetPiece } from './outdoors'
import { landings } from './routes'
import { rainforest } from './rainforest'

const columns = 192, rows = 144, spacing = 6
const seaLevel = -4
const smooth = THREE.MathUtils.smoothstep

// 日光从 +X、-Z 照入。沿网格逐排传递山脊投影的上沿，每排只需保留上一排的高度。
// R 为原来的浅滩深度，G 是阴影上沿相对海面的高度，林梢越过这个高度后重新受光。
function islandLight(ctx: SetPiece, terrain: THREE.BufferGeometry) {
  const width = columns+1
  const p = terrain.getAttribute('position')
  const sun: THREE.Vector3 = ctx.uniforms.uSun.value
  const across = sun.x/-sun.z, drop = spacing*sun.y/-sun.z
  const horizon = new Float32Array(width+1).fill(seaLevel)
  const surface = new Uint8Array(p.count*2)
  const exposure = new THREE.BufferAttribute(new Uint8Array(p.count),1,true)
  for (let r=rows;r>=0;r--) {
    for (let c=0;c<width;c++) {
      const at = r*width+c
      const y = p.getY(at)
      const line = THREE.MathUtils.lerp(horizon[c],horizon[c+1],across)-drop
      horizon[c] = Math.max(y,line,seaLevel)
      const texel = 2*((rows-r)*width+c)
      surface[texel] = THREE.MathUtils.clamp(Math.round(128+4*(y-seaLevel)),0,255)
      surface[texel+1] = THREE.MathUtils.clamp(Math.round(line-seaLevel),0,255)
      exposure.setX(at,.13+.87*smooth(y-line,-4,1))
    }
  }
  terrain.setAttribute('sunExposure',exposure)
  const shore = new THREE.DataTexture(surface,width,rows+1,THREE.RGFormat)
  shore.magFilter = shore.minFilter = THREE.LinearFilter
  shore.needsUpdate = true
  ctx.generated.push(shore)
  ctx.uniforms.uShore = { value: shore }
  ctx.uniforms.uExtent = { value: new THREE.Vector2(width*spacing,(rows+1)*spacing) }
  ctx.uniforms.uSeaLevel = { value: seaLevel }
}

// 远岛沿几条断续的山脊出水。所有岛共用一批顶点，外圈下沉到水线以下。
function archipelago(ctx: SetPiece) {
  const sides = ctx.lowPower ? 20 : 32
  const rings = ctx.lowPower ? 5 : 8
  const count = 26
  const positions: number[] = [], indices: number[] = []
  const bounds: THREE.Box3[] = []
  const vertex = new THREE.Vector3()
  for (let i=0;i<count;i++) {
    const group = Math.floor(i/4), angle = group*2.4+.23*(i%4)+.13*hash(19*i)
    const d = 880+hash(group+82)*1290+126*hash(i+8)
    const x = Math.sin(angle)*d, z = Math.cos(angle)*d
    const length = 95+hash(i+9)*244, width = length*(.32+.31*hash(91+i))
    const height = width*(.39+.77*hash(312+i))
    const a = .87+.44*hash(i+74)
    const start = positions.length/3
    const box = new THREE.Box3()
    bounds.push(box)
    for (let j=0;j<=rings;j++) {
      const r = j/rings
      for (let k=0;k<(j ? sides : 1);k++) {
        const t = 2*Math.PI*k/sides
        const radius = r*(.95+.17*Math.sin(3*t+i)+.12*Math.cos(5*t+r*2+i))
        const u = Math.cos(t)*radius, v = Math.sin(t)*radius
        const crag = crags(2.8*u+i,2.4*v-i)
        const rise = (1-r*r)*(.23+1.38*crag)
        const index = positions.length/3
        positions.push(x+length*u*Math.cos(a)-width*v*Math.sin(a),height*rise-11,
          z+length*u*Math.sin(a)+width*v*Math.cos(a))
        box.expandByPoint(vertex.fromArray(positions,index*3))
        if (!j) continue
        const next = k+1<sides ? index+1 : index-k
        if (j===1) indices.push(start,next,index)
        else indices.push(index-sides,next-sides,index,index,next-sides,next)
      }
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  const islands = mesh(ctx.scene,geometry,bedrock(ctx,'island',37),'archipelago')
  // 合并后的整体边界横跨整片海域，必须按岛判断俯视时是否还有远岛入镜。
  ctx.scenery.includeIslands(islands,bounds)
}

export function island(ctx: SetPiece) {
  const target = landings[1]
  const terrain = patch(columns,rows,(p,c,r) => {
    const x = (c-columns/2)*spacing, z = (rows/2-r)*spacing
    const d = Math.hypot(x-target.x,z+target.y)
    const hills = crags(.007*x,.007*z)
    const coast = crags(.009*x+31,.009*z-7)
    const inlet = smooth(Math.sin(x*.013+z*.008)+.9*coast,.6,1.36)
    const inland = 288+173*(coast-.5)-67*inlet-Math.hypot(x*.74,z*1.09)
    const reef = noise(.024*x,.024*z)
    const shelf = .137*inland + .0031*Math.min(0,inland)*Math.abs(inland)
    const peak = (Math.max(0,hills-.26)**1.45*221+6.7*reef)*smooth(d,36,178)
    const y = seaLevel + shelf*(1-smooth(inland,0,53))+(4+peak)*smooth(inland,0,53)
    p.set(x,y,z)
  })
  islandLight(ctx,terrain)
  // 与网格索引的对角线一致，地面陡峭时树根仍落在实际绘制的三角形上。
  const pos = terrain.getAttribute('position')
  const branches = rainforest(ctx,(x,z) => {
    const c = columns/2+x/spacing, r = rows/2-z/spacing
    const u = c%1, v = r%1, k = Math.floor(r)*(columns+1)+Math.floor(c)
    const b = k+columns+1
    return u+v<1 ? pos.getY(k)*(1-u-v)+pos.getY(k+1)*u+pos.getY(b)*v :
      pos.getY(b+1)*(u+v-1)+pos.getY(b)*(1-u)+pos.getY(k+1)*(1-v)
  })
  const ground = mesh(ctx.scene,terrain,bedrock(ctx,'atoll',24,true),'island')
  archipelago(ctx)
  const ocean = mesh(ctx.scene,new THREE.PlaneGeometry(7900,7900),new THREE.ShaderMaterial({
    uniforms: ctx.uniforms,
    vertexShader: /* glsl */`
      varying vec3 vPoint;
      void main() {
        vPoint = (modelMatrix*vec4(position,1.)).xyz;
        gl_Position = projectionMatrix*viewMatrix*vec4(vPoint,1.);
      }
    `,
    fragmentShader: /* glsl */`
      uniform sampler2D uWater;
      uniform sampler2D uShore;
      uniform vec2 uExtent;
      ${air}
      varying vec3 vPoint;
      void main(){
        vec2 p = vPoint.xz;
        vec3 swell = texture2D(uWater,p*.0026+uTime*vec2(.0013,-.002)).rgb;
        vec3 detail = texture2D(uWater,p*.032-uTime*vec2(.006,.011)).rgb;
        vec2 shore = 255.*texture2D(uShore,.5+p/uExtent).rg;
        float depth = max(0.,(128.-shore.r)*.25);
        float bottom = max(0.,depth+2.8*(swell.b-.5)+1.27*(detail.b-.5));
        float shoal = 1.-smoothstep(260.,635.,length(p*vec2(.74,1.09))+295.*(swell.b-.5));
        vec3 deep = mix(vec3(.004,.033,.083),vec3(.008,.196,.235),shoal);
        vec3 sand = vec3(.41,.81,.52)*(.68+.37*detail.b+.32*swell.b);
        vec3 color = mix(deep,sand,exp(-bottom*vec3(.31,.108,.125)));
        float phase = 2.25*depth+uTime*1.84+3.1*swell.b;
        float lines = (.5+.5*cos(phase))*(1.-smoothstep(.5,3.,fwidth(phase)));
        float wash = exp(-depth*.31)*(.31+.62*lines+.25*swell.b);
        float foam = smoothstep(.68,1.08,detail.b+wash);
        color = mix(color,vec3(.89,1.12,1.06),foam);
        vec3 normal = normalize(vec3(swell.r+detail.g-1.,2.6,swell.g+detail.r-1.));
        vec3 ray = normalize(vPoint-cameraPosition);
        vec3 sky = reflect(ray,normal);
        float fresnel = pow(1.-clamp(dot(-ray,normal),0.,1.),4.);
        color += vec3(.67,.89,1.)*(.043*detail.b+.29*fresnel);
        color += vec3(1.,.89,.69)*pow(max(0.,dot(sky,uSun)),96.);
        color *= mix(vec3(1.),vec3(.35,.49,.66),smoothstep(.25,4.,shore.g));
        gl_FragColor = vec4(mist(color,vPoint),1.);
        ${outputColor}
      }
    `,
  }),'sea')
  ocean.rotation.x = -Math.PI/2
  ocean.position.y = seaLevel
  return { ground, columns, seaLevel, branches }
}
