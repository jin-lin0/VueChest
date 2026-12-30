import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { outputColor } from './environment'
import { air, mesh, patch, type SetPiece } from './outdoors'
import { castShadow } from './shadow'
import { surface } from './surf'

const columns = (lowPower: boolean) => lowPower ? 32 : 48

// 从尾到头放样。中段留出平整的站位，内凹的板底向两侧圆边过渡。
function blank(lowPower: boolean) {
  const outline = new THREE.CatmullRomCurve3([
    [.001,.062,1.01],[.092,.058,.978],[.154,.044,.874],[.236,.019,.63],
    [.276,.002,.43],[.291,0,.09],[.288,0,-.18],[.266,.001,-.45],
    [.226,.017,-.72],[.154,.059,-.94],[.062,.122,-1.109],[.001,.18,-1.19],
  ].map(([x,y,z])=>new THREE.Vector3(x,y,z)))
  const rows = lowPower ? 55 : 88, cols = columns(lowPower)
  const profile = outline.getPoints(rows)
  const hull = patch(cols,rows,(p,i,j)=>{
    const {x:width,y:rocker,z} = profile[j]
    const angle = i*2*Math.PI/cols
    const u = Math.sin(angle)
    const t = Math.abs(u)
    const rail = Math.max(0,(t-.76)/.24)
    const camber = Math.sqrt(Math.max(0,1-rail*rail))
    const thickness = THREE.MathUtils.smoothstep(width,0,.248)
    const top = .008+(.023+.033*thickness)*camber
    const bottom = .008-(.023+.046*thickness)*Math.abs(Math.cos(angle))+.005*(1-u*u)**4
    p.set(width*u,rocker+(Math.cos(angle)>=0 ? top : bottom),z)
  })
  // 板面的两列同位顶点共享切线，消除树脂高光沿中线的断层。
  const n = hull.getAttribute('normal')
  const v = new THREE.Vector3()
  for (let j=0;j<=rows;j++) {
    const a = j*(cols+1), b = a+cols
    v.set(n.getX(a)+n.getX(b),n.getY(a)+n.getY(b),n.getZ(a)+n.getZ(b)).normalize()
    n.setXYZ(a,v.x,v.y,v.z)
    n.setXYZ(b,v.x,v.y,v.z)
  }
  return hull
}

// 从板尾到板腰取实际截面。每行从板面中线绕一圈，正中一列是板底。
export function waterline(board: THREE.Mesh, lowPower: boolean) {
  const cols = columns(lowPower)
  const vertices = board.geometry.attributes.position
  const rows: number[] = []
  for (let start=0; vertices.getZ(start)>0; start+=cols+1) {
    if (vertices.getZ(start)<.82) rows.push(start+cols/2)
  }
  const wet = new THREE.Vector3(), dry = new THREE.Vector3()
  function depth(p: THREE.Vector3, index: number, center: THREE.Vector3, rotation: THREE.Quaternion, time: number) {
    p.fromBufferAttribute(vertices,index).applyQuaternion(rotation).add(center)
    return surface(p.x,-p.z,time)-p.y
  }
  return (p: THREE.Vector3, center: THREE.Vector3, rotation: THREE.Quaternion, side: number, tail: number, time: number) => {
    // 翘起的板尾可能已经离水，沿同侧向板腰找仍有吃水的截面。
    let i = Math.floor(tail*rows.length)
    let below = depth(wet,rows[i],center,rotation,time)
    while (below<=0 && i<rows.length-1) {
      i = Math.ceil((i+rows.length-1)/2)
      below = depth(wet,rows[i],center,rotation,time)
    }
    if (below<=0) return false
    let a = 0, b = cols/2
    const row = rows[i]
    let above = -depth(dry,row-side*b,center,rotation,time)
    if (above<=0) return false
    while (b-a>1) {
      const column = (a+b)>>1
      const d = depth(p,row-side*column,center,rotation,time)
      if (d>0) {
        below = d
        a = column
        wet.copy(p)
      } else {
        above = -d
        b = column
        dry.copy(p)
      }
    }
    p.lerpVectors(wet,dry,below/(below+above))
    p.y = surface(p.x,-p.z,time)
    return true
  }
}

// 鞋底在板面坐标的最低点为 76 mm。防滑垫顶面压到鞋底下方，边缘倒角，尾端留出脚挡。
function traction(rear: boolean) {
  const cols = 16
  const section = [
    [-1,.187,.063],[-.97,.199,.074],[-.85,.209,.0757],[-.62,.209,.0757],
    [.75,.209,.0757],[.87,.205,.0757],[.96,.197,.074],[1,.18,.063],
  ]
  return patch(cols,section.length-1,(p,i,j)=>{
    const [t,width,height] = section[j]
    const u = 2*i/cols-1
    const kick = rear && j ? .028*THREE.MathUtils.smoothstep(-t,.62,1) : 0
    p.set(width*u,height+kick-.015*Math.abs(u)**32,(rear ? .353 : -.353)-.176*t)
  })
}

// 后掠的水翼截面，侧鳍向外倾斜并向板头内收。
function fin(side: number) {
  return patch(16,12,(p,i,j)=>{
    const a = i*Math.PI/8, t = j/12
    const chord = (.076-.038*t)*Math.sqrt(1-t**4)
    const sweep = .043*t+.052*t*t
    const z = sweep+chord*Math.sin(a)
    const foil = .11*chord*Math.cos(a)*(1-.43*Math.sin(a))
    p.set(side*(.139+.025*t+z*.08)+foil,(side ? -.028 : -.005)-.151*t,(side ? .486 : .707)+z)
  })
}

export function surfboard(ctx: SetPiece) {
  const parts = [blank(ctx.lowPower),traction(false),traction(true),fin(-1),fin(1),fin(0)]
  for (const [i,part] of parts.entries()) {
    const count = part.getAttribute('position').count
    const region = i===0 ? 0 : i<3 ? 1 : 2
    part.setAttribute('region',new THREE.BufferAttribute(new Uint8Array(count).fill(region),1))
  }
  const material = new THREE.ShaderMaterial({
    uniforms: ctx.uniforms,
    vertexShader: /* glsl */`
      attribute float region;
      varying float vPart;
      varying vec3 vLocal;
      varying vec3 vPoint;
      varying vec3 vNormal;
      void main() {
        vPart = region;
        vLocal = position;
        vPoint = (modelMatrix*vec4(position,1.)).xyz;
        vNormal = mat3(modelMatrix)*normal;
        gl_Position = projectionMatrix*viewMatrix*vec4(vPoint,1.);
      }
    `,
    fragmentShader: /* glsl */`
      varying float vPart;
      varying vec3 vLocal;
      varying vec3 vPoint;
      varying vec3 vNormal;
      uniform float uExposure;
      uniform sampler2D uWater;
      ${air}
      ${castShadow}
      float band(float x, float halfWidth) {
        float edge = max(.0005,.5*fwidth(x));
        return 1.-smoothstep(halfWidth-edge,halfWidth+edge,abs(x));
      }
      void main() {
        vec2 p = vLocal.xz;
        float rail = abs(p.x)+.125*p.y*p.y;
        vec3 n = normalize(vNormal);
        vec3 eye = normalize(cameraPosition-vPoint);
        vec3 grain = texture2D(uWater,p*1.32).rgb-.5;
        vec3 carbon = vec3(.012,.029,.04);
        vec3 orange = vec3(.92,.095,.014);
        vec3 base = vec3(.92,.87,.73);
        float resin = 1.;
        if (vPart<.5) {
          base = mix(base,vec3(.51,.258,.091),band(p.x,.004));
          base = mix(base,orange,smoothstep(.246,.252,rail));
          base = mix(base,carbon,band(rail-.233,.005));
          base = mix(base,orange,band(p.y-.43*abs(p.x)+.812,.037));
          base = mix(base,carbon,band(p.y-.43*abs(p.x)+.753,.009));
          base *= 1.+.079*grain.b;
        } else if (vPart<1.5) {
          // 泡棉的菱形开槽随屏幕足迹消隐，腾空和远景不闪烁。
          vec2 diamond = vec2(p.x+p.y,p.x-p.y)*34.;
          vec2 ridge = abs(fract(diamond)-.5);
          float detail = 1.-smoothstep(.21,.72,length(fwidth(diamond)));
          float cut = detail*smoothstep(.32,.48,max(ridge.x,ridge.y));
          float split = band(abs(p.x)-.073,.003);
          base = carbon*(1.28-.72*cut-.81*split+.38*grain.b);
          base += vec3(.38,.134,.016)*band(p.y-.493,.009);
          resin = .14;
        } else {
          base = mix(carbon,orange,1.-smoothstep(-.154,-.119,vLocal.y));
        }
        vec3 bead = vec3(grain.r,grain.b,grain.g);
        n = normalize(n+.066*(bead-n*dot(bead,n)));
        float lit = uExposure*(1.-.94*athleteShade(vPoint+.019*n));
        float sun = max(0.,dot(n,uSun))*lit;
        vec3 ambient = mix(vec3(.047,.26,.28),vec3(.72,.86,1.),n.y*.5+.5);
        vec3 color = base*(ambient+sun*vec3(2.52,1.56,.97));
        float rim = pow(1.-clamp(dot(n,eye),0.,1.),4.);
        vec3 reflected = reflect(-eye,n);
        vec3 film = mix(vec3(.021,.27,.285),panorama(reflected),smoothstep(-.14,.12,reflected.y));
        color = mix(color,film,resin*(.045+.77*rim));
        color += lit*resin*pow(max(0.,dot(reflected,uSun)),178.)*vec3(7.,4.2,2.7);
        gl_FragColor = vec4(mist(color,vPoint),1.);
        ${outputColor}
      }
    `,
  })
  return mesh(ctx.scene,mergeGeometries(parts),material,'board')
}
