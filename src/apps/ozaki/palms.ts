import * as THREE from 'three'
import { hash, outputColor } from './environment'
import { air, type SetPiece } from './outdoors'
import { landings } from './routes'

// 沙滩内侧的椰林。叶柄沿弧线展开，叶尖下垂；同一批实例包含树干和整圈羽状叶。
export function palms(ctx: SetPiece) {
  const positions: number[] = [], coords: number[] = [], indices: number[] = []
  const fronds = ctx.lowPower ? 11 : 16
  const sides = 9
  function point(x: number, y: number, z: number, u: number, v: number) {
    positions.push(x,y,z)
    coords.push(u,v)
  }
  function quad(stride: number) {
    const n = positions.length/3-1
    indices.push(n-stride-1,n-1,n,n-stride-1,n,n-stride)
  }
  for (let j=0;j<=9;j++) {
    const t = j/9
    const r = .22-.106*t+.069*Math.exp(-18*t)
    for (let i=0;i<=sides;i++) {
      const a = Math.PI*2*i/sides
      point(.9*t*t+r*Math.cos(a),7.45*t-.15,r*Math.sin(a),i/sides,t-2)
      if (i && j) quad(sides+1)
    }
  }
  for (let i=0;i<fronds;i++) {
    const a = i*2.4, x = Math.cos(a), z = Math.sin(a)
    const high = i/(fronds-1)
    const length = 3.84-1.98*high**3+.36*hash(i+71)
    for (let j=0;j<=8;j++) {
      const t = j/8
      const along = t*length
      const arch = (1.68+2.37*high)*t-(4.1-2.2*high)*t*t
      const width = .037+.61*Math.sin(Math.PI*t)**.72
      for (let s=-1;s<=1;s++) {
        const f = t-.074*Math.abs(s)*Math.sin(Math.PI*t)
        point(.9+x*along-s*width*z,7.23+arch-.45*width*Math.abs(s),z*along+s*width*x,s,f)
        if (s!==-1 && j) quad(3)
      }
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3))
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(coords,2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  const material = new THREE.ShaderMaterial({
    uniforms:ctx.uniforms,side:THREE.DoubleSide,
    vertexShader: /* glsl */`
      uniform vec3 uSun;
      uniform float uTime;
      varying vec2 vLeaf;
      varying vec3 vPoint;
      varying float vSun;
      void main() {
        vec3 n = normalize(mat3(instanceMatrix)*normal);
        vLeaf = uv;
        vPoint = (instanceMatrix*vec4(position,1.)).xyz;
        float wind = sin(.58*vPoint.z+uTime*1.85)+.44*sin(vPoint.x*1.73-uTime*2.61);
        vPoint.x += wind*.12*max(0.,uv.y);
        vPoint.y += wind*.046*max(0.,uv.y);
        vSun = .21+.86*abs(dot(n,uSun));
        gl_Position = projectionMatrix*viewMatrix*vec4(vPoint,1.);
      }
    `,
    fragmentShader: /* glsl */`
      varying vec2 vLeaf;
      varying vec3 vPoint;
      varying float vSun;
      uniform sampler2D uFine;
      ${air}
      void main() {
        float grain = texture2D(uFine,vPoint.xz*.75+vPoint.y*vec2(.11,.46)).b;
        vec3 color;
        if (vLeaf.y<0.) {
          float knot = smoothstep(.66,.99,fract(30.*vLeaf.y+.17*grain));
          color = mix(vec3(.061,.039,.019),vec3(.35,.26,.14),grain)*(.79+.21*knot);
        } else {
          float across = abs(vLeaf.x);
          float tooth = (vLeaf.y-.054*across)*34.;
          float split = abs(fract(tooth)-.5);
          float coverage = 1.-smoothstep(.21,.67,fwidth(tooth));
          if (split<.24*across*coverage || across>.81+.38*grain) discard;
          float spine = 1.-smoothstep(.025,.12,across);
          color = mix(vec3(.012,.061,.015),vec3(.27,.41,.061),.69*grain+.29*vLeaf.y);
          color *= .74+.45*split+.31*spine;
        }
        gl_FragColor = vec4(mist(color*vSun,vPoint),1.);
        ${outputColor}
      }
    `,
  })
  const grove = new THREE.InstancedMesh(geometry,material,32)
  const target = landings[1], sun: THREE.Vector3 = ctx.uniforms.uSun.value
  const tree = new THREE.Object3D(), p = new THREE.Vector3()
  const size = 320, shade = new Uint8Array(size*size)
  // 沿树干、叶脉向草地投影。只在初始化时生成，边缘保留天空散射光。
  function stamp(radius: number) {
    const x = 160+5*(p.x-target.x-p.y*sun.x/sun.y)
    const y = 160+5*(p.z+target.y-p.y*sun.z/sun.y)
    const r = 5*radius
    for (let i=Math.floor(x-r);i<=x+r;i++) for (let j=Math.floor(y-r);j<=y+r;j++) {
      const k = j*size+i
      if (i<0 || i>=size || j<0 || j>=size) continue
      const alpha = 1-THREE.MathUtils.smoothstep((i-x)**2+(j-y)**2,.08*r*r,r*r)
      shade[k] = Math.max(shade[k],alpha*255)
    }
  }
  for (let i=0;i<grove.count;i++) {
    const a = Math.floor(i/4)*2.4+.51*hash(i+8)
    const r = 19.1+5.38*hash(i+74)
    const scale = .64+.68*hash(i+32)
    tree.position.set(target.x+r*Math.cos(a),0,-target.y+r*Math.sin(a))
    tree.scale.setScalar(scale)
    tree.rotation.y = hash(i+528)*Math.PI*2
    tree.updateMatrix()
    grove.setMatrixAt(i,tree.matrix)
    for (let t=0;t<=1;t+=.03125) {
      p.set(.9*t*t,7.45*t-.15,0).applyMatrix4(tree.matrix)
      stamp(.29*scale+.12)
    }
    for (let j=10*(sides+1)+1;j<positions.length/3;j+=3) {
      p.fromArray(positions,j*3).applyMatrix4(tree.matrix)
      stamp((.37+.49*Math.sin(Math.PI*coords[2*j+1]))*scale)
    }
  }
  grove.name = 'landing-palms'
  ctx.scene.add(grove)
  const texture = new THREE.DataTexture(shade,size,size,THREE.RedFormat)
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.magFilter = THREE.LinearFilter
  texture.generateMipmaps = true
  texture.needsUpdate = true
  ctx.generated.push(texture)
  ctx.uniforms.uPalms = { value:texture }
}
