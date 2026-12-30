import * as THREE from 'three'
import { riverCenter } from './course'
import { batch } from './equipment'
import { outputColor } from './environment'
import { riskLines, stages, type Stage } from './routes'

const gold = 0xffc015, charcoal = 0x201a15

function pennant(parts: ReturnType<typeof batch>, s: number, edge: number, base: number, at: number) {
  const pole = new THREE.CylinderGeometry(.045,.063,3.15,8)
  parts.add(pole.translate(edge,base+.92,-at),charcoal)
  const cloth = new THREE.PlaneGeometry(.76,1.31,7,9)
  const p = cloth.getAttribute('position')
  const uv = cloth.getAttribute('uv')
  for (let i=0; i<p.count; i++) {
    const u = p.getX(i)+.38
    const offset = u*(.65+.35*Math.abs(p.getY(i)))
    p.setXYZ(i,edge+s*offset,base+1.83+p.getY(i),-at-.25*offset)
    uv.setX(i,uv.getX(i)+2)
  }
  cloth.computeVertexNormals()
  parts.add(cloth,gold)
  for (const h of [.54,.72,.9]) {
    parts.add(new THREE.CylinderGeometry(.067,.067,.11,8).translate(edge,base+h,-at),gold)
  }
}

// 冲浪的险线绑在浮球上。每对旗面左右镜像，浮球和旗杆共用变换。
export function floatingFlags(time: THREE.IUniform<number>) {
  const parts = batch()
  pennant(parts,1,0,0,0)
  parts.add(new THREE.SphereGeometry(.32,18,12).scale(1,.91,1),gold)
  parts.add(new THREE.TorusGeometry(.31,.022,6,24).rotateX(Math.PI/2).translate(0,.046,0),charcoal)
  const mesh = parts.mesh(riskMaterial(time,74,true))
  const flags = new THREE.InstancedMesh(mesh.geometry,mesh.material,2*riskLines[3].length)
  flags.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  flags.name = 'risk-line'
  return flags
}

// 空中用金黑相间的窄环，地面用朝内的双箭旗。每一项的全部险线合并绘制。
export function riskMarkers(scene: THREE.Scene, stage: Stage, time: THREE.IUniform<number>,
  height?: (x: number, d: number) => number) {
  const parts = batch()
  const fall = stage === 1 || stage === 2 || stage === 7
  for (const { x, y, at, radius } of riskLines[stage]) {
    if (!height) {
      for (let i=0; i<12; i++) {
        const ring = new THREE.TorusGeometry(radius*1.048,radius*.048,6,9,Math.PI/6)
        ring.rotateZ(i*Math.PI/6)
        if (fall) ring.rotateX(-Math.PI/2).translate(x,stages[stage].length-at,-y)
        else ring.translate(x,y,-at)
        parts.add(ring,i%3 ? gold : charcoal)
      }
      continue
    }
    for (const s of [-1,1]) {
      const edge = x+s*radius+(stage===0 ? riverCenter(at) : 0)
      const base = height(edge,at)
      pennant(parts,s,edge,base,at)
    }
  }
  const range = fall ? 360 : stage === 4 ? 310 : 129
  const markers = parts.mesh(riskMaterial(time,range,!!height))
  markers.name = 'risk-line'
  scene.add(markers)
  // 金环按里程有序。为跟拍镜头的后移保留余量，跳过着色器整环丢弃的区间。
  const lines = riskLines[stage]
  const stride = markers.geometry.index!.count/lines.length
  return (meters: number) => {
    let first = 0
    while (first<lines.length && lines[first].at<meters-38) first++
    let end = first
    while (end<lines.length && lines[end].at<meters+range+38) end++
    markers.visible = end>first
    markers.geometry.setDrawRange(first*stride,(end-first)*stride)
  }
}

function riskMaterial(time: THREE.IUniform<number>, range: number, flags: boolean) {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: time, uRange: { value: range } },
    side: THREE.DoubleSide, vertexColors: true,
    defines: flags ? { PENNANT: 1 } : {},
    vertexShader: /* glsl */`
      varying vec3 vColor;
      varying vec2 vUv;
      varying vec3 vPoint;
      varying float vLight;
      uniform float uTime;
      void main(){
        vColor = color;
        vUv = uv;
        vPoint = position;
        vLight = .73 + .35*abs(normal.z) + .2*normal.y;
        #ifdef PENNANT
          if (uv.x>1.) {
            float t = uv.x-2.;
            vPoint.z += .115*t*sin(position.y*4.+t*6.-uTime*6.);
          }
        #endif
        #ifdef USE_INSTANCING
          if (gl_InstanceID % 2 == 0) vPoint.x = -vPoint.x;
          vPoint = (instanceMatrix*vec4(vPoint,1.)).xyz;
        #endif
        gl_Position = projectionMatrix*viewMatrix*vec4(vPoint,1.);
      }
    `,
    fragmentShader: /* glsl */`
      varying vec3 vColor;
      varying vec2 vUv;
      varying vec3 vPoint;
      varying float vLight;
      uniform float uRange;
      void main(){
        float d = length(cameraPosition-vPoint)/uRange;
        if (d>=1.) discard;
        vec3 c = vColor * vLight;
        #ifdef PENNANT
          if(vUv.x>1.){
            float stripe = abs(vUv.x-2.26-abs(vUv.y-.5)*.72);
            c *= .04+.96*smoothstep(.085,.105,stripe);
          }
        #endif
        c *= vec3(2.75,1.86,.83);
        gl_FragColor = vec4(mix(c,vec3(.48,.57,.65),smoothstep(.42,1.,d)),1.);
        ${outputColor}
      }
    `,
  })
}
