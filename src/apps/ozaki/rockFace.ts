import * as THREE from 'three'
import { hash, outputColor } from './environment'
import { batch } from './equipment'
import { bedrock, crags, mesh, patch, type SetPiece } from './outdoors'
import { clamp, climbRate, gripX, holds, lockOff, riskLines, summit } from './routes'

const smooth = THREE.MathUtils.smoothstep
export const rim = summit(holds.length)+.28

function face(x: number, y: number) {
  const edge = clamp((Math.abs(x)-1.31+.082*Math.sin(y*2.1+x))/.93,0,1)
  return .29*crags(x*1.3,y*1.2) + .072*Math.sin(6.2*y+x*1.14) - edge**2*3.5
}

export function rimDepth(x: number) {
  return face(x,rim)
}

const palmOffset = .034
const ledges = [{ at:0,x:0 },...holds,...riskLines[6]].map((step,i) => {
  const x = gripX(step.x), y = summit(step.at)
  const alt = i>holds.length
  const width = alt ? .096 : .176+.079*hash(i+14)
  const tilt = Math.atan(.014*Math.sin(i*27.1)/width)
  const z = face(x,y)
  const palm = new THREE.Vector3(x,y-palmOffset,z+.145)
  return { x, y, z, alt, width, tilt, palm, step }
})
const alternates = new Map(ledges.filter(l=>l.alt).map(l=>[l.step.at,l]))

export function ledgeAt(at: number, lateral: number) {
  const other = alternates.get(at)
  return other?.step.x===lateral ? other : ledges[at]
}

// 顶点色依次存储岩缝遮蔽、镁粉厚度和横向距离（险线加 1）。只在进场时烘焙。
function bake(geometry: THREE.BufferGeometry, cap: boolean) {
  const p = geometry.getAttribute('position')
  const shade = new THREE.BufferAttribute(new Float32Array(3*p.count),3)
  for (let i=0;i<p.count;i++) {
    const x=p.getX(i), y=p.getY(i)
    let light=1
    if (!cap && Math.abs(x)<1.68) {
      for (const step of ledges) {
        const drop = step.y-y
        if (drop<-.08 || drop>.32) continue
        const dx = Math.abs(x-step.x-Math.max(0,drop)*.94)
        light = Math.min(light, .18+.82*smooth(dx,step.width*.32,step.width+.047)
          + .82*smooth(drop,.073,.29) + .64*smooth(-drop,0,.08))
      }
    }
    shade.setXYZ(i,light,0,0)
  }
  geometry.setAttribute('color',shade)
}

export function rockFace(ctx: SetPiece) {
  const { scene,scenery } = ctx
  const wall = bedrock(ctx,'limestone',3.8)
  const cols=120, rows=195
  const cliff = patch(cols,rows,(p,c,r) => {
    const x=(c-60)*.087, y=rim-(rows-r)*.082
    p.set(x,y,face(x,y))
  })
  bake(cliff,false)
  scenery.includeSections(mesh(scene,cliff,wall,'face'),cols*2*5)
  const cap = patch(cols,56,(p,c,r) => {
    const x=(c-60)*.087, d=r*(.071+r*.002)
    const ragged = crags(x*1.6,d*1.5)-.5
    const outer = smooth(d+Math.abs(x)*.84,.72,2.1)
    const far = Math.max(0,d+.37*Math.abs(x)-2.4+ragged)
    // 崖口与正面共用顶点，支撑手掌的区域留平，背坡逐渐落入云海。
    p.set(x,rim+(ragged*.81-.67*far*far)*outer*smooth(d,0,.37),rimDepth(x)-d)
  })
  bake(cap,true)
  scenery.includeSections(mesh(scene,cap,wall,'summit'),cols*2*4)
  const gold = batch(), rock = batch()
  const ridge = [[-.117,-.02],[-.058,.087],[-.02,.114],[.02,.123],
    [.036,.12],[.037,.11],[.027,.101],[.006,.093],[.011,.071],[.056,-.057]]
  // 普通岩台和险线按高度合批，原序号仍决定碎边和粉印。
  const layers = [...ledges.entries()].sort(([,a],[,b])=>a.y-b.y)
  for (const [i,{x,y,z,width,alt,tilt}] of layers) {
    const cos = Math.cos(tilt), sin = Math.sin(tilt)
    // 握持区按手宽留出。小岩台缩短的是两侧的碎边，指腹下的截面与普通岩台一致。
    const edge = Math.max(.32,.065/width)
    const block = patch(24,ridge.length-1,(p,c,r) => {
      const u=(c-12)/12
      const taper=smooth(Math.abs(u),edge,1)
      const [h,d]=ridge[r]
      const fracture = Math.sin(i*2.49+c*.73+.07*r)
      const chip = smooth(Math.abs(u),edge,.94)*(.45+.55*fracture)
      const across = width*u+.014*(hash(c+r*25+i)-.5)*taper
      const up = h*(1-.61*taper)+.026*taper*Math.sin(c*.81+i)-.018*chip+palmOffset
      p.set(x+across*cos-up*sin,y-palmOffset+across*sin+up*cos,
        z+d-taper*(.15+.041*hash(c+i))-.026*chip)
    })
    rock.add(block,0xffffff)
    const color = block.getAttribute('color')
    for (let j=0;j<color.count;j++) {
      const u = (j%25-12)/12, row = Math.floor(j/25)
      const spread = smooth(Math.abs(u),.22,.96)
      const powder = smooth(row,1,4)*(1-smooth(row,5,8))*(1-spread)
      color.setXYZ(j,.29+.71*smooth(row,0,2)*(1-smooth(row,5,8)),
        powder*(.67+.37*hash(j+397*i)),Number(alt)+width*u)
    }
    if (alt) {
      const mark = (dx: number, dy: number, dz: number): [number,number,number] =>
        [x+dx*cos-dy*sin,y-palmOffset+dx*sin+dy*cos,z+dz]
      gold.cord([mark(-.046,.034,.119),mark(0,.004,.109),mark(.046,.034,.119)],.005,0xffbd15)
    }
  }
  const holdsMesh = rock.mesh(wall)
  holdsMesh.name = 'holds'
  const goldMesh = gold.mesh(new THREE.MeshBasicMaterial({vertexColors:true}))
  goldMesh.name = 'risk-line'
  scene.add(holdsMesh,goldMesh)

  scenery.includeSections(holdsMesh,24*(ridge.length-1)*2)
  scenery.includeSections(goldMesh,goldMesh.geometry.index!.count/(3*alternates.size))
}

// 一次抓握只生成一团粉尘。用模拟时间计算飞散和沉降，暂停或切窗不会积压粒子。
export function chalkDust(ctx: SetPiece) {
  const count = ctx.lowPower ? 42 : 96
  const geometry = new THREE.BufferGeometry()
  const seeds = new THREE.BufferAttribute(new Float32Array(count*3),3)
  for (let i=0;i<count;i++) seeds.setXYZ(i,hash(i),hash(i+178),hash(i+345))
  geometry.setAttribute('position',seeds)
  const age = { value:0 }, impact = { value:0 }
  const dust = new THREE.Points(geometry,new THREE.ShaderMaterial({
    uniforms:{uAge:age,uImpact:impact,uPixels:ctx.uniforms.uPixels},transparent:true,depthWrite:false,
    vertexShader: /* glsl */`
      uniform float uAge;
      uniform float uImpact;
      uniform float uPixels;
      varying float vOpacity;
      void main() {
        float t = max(0.,uAge-.044*position.y);
        float spray = (.78+.56*uImpact)*(1.-exp(-7.*t));
        float fine = step(.35,position.z);
        vec3 p = vec3((position.x-.5)*(.095+.34*spray)-.21*t,
          .056+position.y*.089*spray-mix(4.35,.69,fine)*t*t, .112*position.z*spray);
        vec4 view = modelViewMatrix*vec4(p,1.);
        float size = mix(.008,.039*t+.013,fine);
        gl_PointSize = clamp(uPixels*size*projectionMatrix[1][1]/max(.18,-2.*view.z),1.,24.);
        gl_Position = projectionMatrix*view;
        vOpacity = smoothstep(0.,.04,t)*(1.-smoothstep(.085,.225,uAge))*mix(.85,.26,fine)*(.78+.42*uImpact);
      }
    `,
    fragmentShader: /* glsl */`
      varying float vOpacity;
      void main() {
        vec2 p = 2.*gl_PointCoord-1.;
        gl_FragColor = vec4(1.13,.99,.76,vOpacity*(1.-smoothstep(.07,1.,dot(p,p))));
        ${outputColor}
      }
    `,
  }))
  dust.name='chalk'
  dust.frustumCulled=false
  ctx.scene.add(dust)
  return (at: number,anchor: number,lift: number,reduced: boolean,leap: number) => {
    age.value=(lift-lockOff.grip)/climbRate
    impact.value=leap
    dust.visible=at>0 && !reduced && age.value>=0 && lift<1
    if (dust.visible) {
      const ledge = ledgeAt(at,anchor)
      dust.position.copy(ledge.palm)
      dust.rotation.z = ledge.tilt
    }
  }
}
