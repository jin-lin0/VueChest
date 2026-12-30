import * as THREE from 'three'
import { airborne, hoops, vapor } from './atmosphere'
import { athlete } from './athlete'
import { hash, outputColor } from './environment'
import { grotto, meadow } from './landing'
import { terrainBands } from './visibility'
import { island } from './island'
import { bedrock, mesh, patch, type SetPiece, type View } from './outdoors'
import { approach, heelTarget, landings, shaftRadius, shaftX, shaftY, stages } from './routes'
import { canopyYaw } from './parachute'
import { palms } from './palms'
import { riskMarkers } from './risk'

// 预先求每四行地形的包围盒。最终机位确定后只裁掉首尾不可见的行，保持一次绘制。
function trimTerrain(terrain: THREE.Mesh, columns: number, floor: number) {
  const geometry = terrain.geometry
  const p = geometry.getAttribute('position')
  const rows = p.count/(columns+1)-1
  const sections: THREE.Box3[] = []
  const point = new THREE.Vector3()
  const index = geometry.index!
  const offsets = [0]
  let used = 0
  for (let row=0;row<rows;row+=4) {
    const box = new THREE.Box3()
    const last = Math.min(rows,row+4)*columns*6
    // 不透明海面之下的三角形不进入索引。保留横跨水线的整个三角形，避免潮线出现裂口。
    for (let i=row*columns*6;i<last;i+=3) {
      if (p.getY(index.getX(i))<floor && p.getY(index.getX(i+1))<floor && p.getY(index.getX(i+2))<floor) continue
      for (let j=i;j<i+3;j++) {
        const vertex = index.getX(j)
        box.expandByPoint(point.fromBufferAttribute(p,vertex))
        index.setX(used++,vertex)
      }
    }
    offsets.push(used)
    sections.push(box)
  }
  geometry.setIndex(new THREE.BufferAttribute(index.array.slice(0,used),1))
  const frustum = new THREE.Frustum()
  const transform = new THREE.Matrix4()
  const visible = (section: THREE.Box3) => !section.isEmpty() && frustum.intersectsBox(section)
  terrain.onBeforeRender = (_,__,camera) => {
    frustum.setFromProjectionMatrix(transform.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
    const start = sections.findIndex(visible)
    if (start<0) return geometry.setDrawRange(0,0)
    let last = sections.length-1
    while (last>start && !visible(sections[last])) last--
    geometry.setDrawRange(offsets[start],offsets[last+1]-offsets[start])
  }
}

export function beacon(ctx: SetPiece, stage: 1 | 2 | 7, height: number) {
  const landing = landings[stage]
  const ring = new THREE.ShaderMaterial({
    uniforms: ctx.uniforms, transparent: true, depthWrite: false,
    defines: stage===7 ? {} : { DROP: 1 },
    vertexShader: /* glsl */`
      varying vec2 v;
      void main() {
        v = position.xy;
        gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.);
      }
    `,
    fragmentShader: /* glsl */`
      uniform float uTime;
      #ifdef DROP
        uniform vec3 uTarget;
      #endif
      varying vec2 v;
      void main(){
        float r = length(v);
        float scale = max(fwidth(r),.015);
        float band = 1.-smoothstep(.055,.055+scale,abs(r-.94));
        float core = 1.-smoothstep(.14,.14+scale,r);
        float pulse = 1.-smoothstep(.023,.023+scale,abs(r-fract(uTime*.55)*.81));
        float stripe = step(.5,fract(atan(v.x,v.y)*1.91));
        vec3 paint = mix(vec3(2.1,.157,.008),vec3(1.9,1.98,1.98),stripe);
        float opacity = clamp(band+core+pulse*.55,0.,1.);
        #ifdef DROP
          opacity *= smoothstep(30.,53.,length(cameraPosition-vec3(uTarget.x,0.,uTarget.y)));
        #endif
        gl_FragColor = vec4(mix(paint,vec3(1.8,.64,.025),core),opacity);
        ${outputColor}
      }
    `,
  })
  const disc = mesh(ctx.scene,new THREE.PlaneGeometry(2.18,2.18),ring,'landing')
  disc.position.set(landing.x,height,-landing.y)
  disc.scale.setScalar(landing.radius)
  disc.rotation.x = -Math.PI/2
  disc.renderOrder = 5
}

function atoll(ctx: SetPiece) {
  const fronds = palms(ctx)
  const { ground, columns, seaLevel, branches } = island(ctx)
  trimTerrain(ground,columns,seaLevel)
  vapor(ctx,79,.57,0xfff7e6,(i,p,size) => {
    const angle=hash(i+371)*6.283
    const r = 240+hash(i+945)**1.1*1250
    p.set(r*Math.cos(angle), 180+hash(i+97)*1120,r*Math.sin(angle))
    const w = Math.min(298,r*.68)*(.86+hash(i+738)*.66)
    size.set(w,w*(.59+.47*hash(i+28)))
  })
  beacon(ctx,1,.093)
  return (altitude: number) => {
    fronds(altitude)
    branches.visible = altitude<156
  }
}

function cenote(ctx: SetPiece) {
  const { scene } = ctx
  const stone = bedrock(ctx,'cave',11)
  const height = stages[2].length
  const wall = patch(124,325,(p,c,r) => {
    const d = r*1.5-40
    const a = c*2*Math.PI/124
    const dx = Math.cos(a), dy = Math.sin(a)
    const radius = shaftRadius(d,a)
    p.set(shaftX(d)+dx*radius, height-d, -shaftY(d)-dy*radius)
  })
  const shaft = terrainBands(mesh(scene,wall,stone,'shaft'),124,ctx.lowPower ? 5 : 3)
  vapor(ctx,86,.27,0xadffff,(i,p,size) => {
    const d = hash(i+35)*height
    const a = hash(i+341)*6.283
    p.set(shaftX(d)+Math.cos(a)*20,height-d,-shaftY(d)+Math.sin(a)*20)
    size.set(16+hash(i+952)*17,8+hash(i+86)*20)
  })
  grotto(ctx)
  const bounce = new THREE.PointLight(0x56eaff,520,58)
  bounce.position.set(4,11,2)
  scene.add(bounce)
  beacon(ctx,2,.034)
  const rain = airborne(ctx,'rain')
  return (d: number,reduced: boolean) => {
    const row = (d+40)/1.5
    shaft(row-19,row+(ctx.lowPower ? 33 : 51),row+164)
    rain.value = reduced ? .1 : .41+.35*THREE.MathUtils.smoothstep(d,340,410)
  }
}

export function freefall(ctx: SetPiece): View {
  const { camera, stage } = ctx
  const cave = stage === 2
  const target = landings[cave ? 2 : 1]
  ctx.uniforms.uTarget = { value: new THREE.Vector3(target.x,-target.y,target.radius) }
  ctx.uniforms.uSpotRadius = { value:heelTarget.radius }
  const pilot = athlete(ctx)
  ctx.uniforms.uFeet = { value: pilot.root.position }
  const shaft = cave ? cenote(ctx) : null
  const vegetation = cave ? null : atoll(ctx)
  const grass = cave ? null : meadow(ctx)
  const risks = riskMarkers(ctx.scene,stage,ctx.uniforms.uTime)
  const marker = ctx.scene.getObjectByName('landing')!
  const rings = hoops(ctx,true)
  let contact: number | undefined
  return (run,time,intro,reduced) => {
    const { meters:d, lean, x, y, pitch } = run
    const altitude = stages[stage].length - d
    vegetation?.(altitude)
    if (grass) grass.visible = altitude<28
    if (shaft) {
      shaft(d,reduced)
      const light = .28+.41*THREE.MathUtils.smoothstep(altitude,30,430)+.11*Math.sin(.084*altitude+.12*x)
      ctx.uniforms.uExposure.value = light
      ctx.sunlight.intensity = .59+light*1.72
    }
    marker.visible = altitude>24 || Math.hypot(x-target.x,y-target.y)>12
    rings(d)
    risks(d)
    if (run.phase !== 'won' || altitude > 0) contact = undefined
    else if (contact === undefined || time < contact) contact = time
    const age = contact === undefined ? 0 : reduced ? approach.settle : Math.min(approach.settle,time-contact)
    const lift = THREE.MathUtils.smoothstep(pitch,.22,.96)
    pilot.root.rotation.set(-1.38*(1-lift),canopyYaw(lean,altitude),
      -.45*lean*(1-lift),'YZX')
    if (run.rotation%360) pilot.root.rotateY(THREE.MathUtils.degToRad(run.rotation))
    pilot.pose(run,time,0,age)
    const height = altitude+pilot.root.position.y
    pilot.root.position.set(x,height,-y)
    const settle = reduced ? 0 : THREE.MathUtils.smoothstep(age,0,1.6)
    const landscape = Math.min(camera.aspect,1)
    const rush = reduced ? 0 : run.riser*(1-settle)
    // 绳索绷紧时向斜后方让出整幅伞翼，重新进场前收回。低空和减少动态效果下保留近景。
    const reveal = reduced ? 0 : THREE.MathUtils.smoothstep(pitch,.03,.765)*
      (1-THREE.MathUtils.smoothstep(run.seconds-run.deployAt,cave ? 1.15 : 1.75,cave ? 2.55 : 3.15))*
      THREE.MathUtils.smoothstep(altitude,16,36)
    // 竖屏自由落体时贴近人物，离开最后一个环后再拉远给着陆区留出横向视野。
    const landingView = cave ? 0 : 1-THREE.MathUtils.smoothstep(altitude,245,360)
    const above = 3.52 + (.67+3.69*landingView*(1-pitch))*(1-landscape) + intro*2.7-.33*rush
    // 追踪点在身前，俯视坐标朝向与平面指示盘一致。开伞后移到伞衣下方。
    camera.position.set(x-.29*lean+intro*landscape*1.9-2.48*landscape*settle-(cave ? .77 : 1.29)*landscape*reveal,
      altitude+.98+above*(1-.23*pitch)-1.79*settle+5.95*reveal,
      -y+1.06+1.32*pitch+intro*1.46+.43*rush+(4.99+2.97*(1-landscape))*reveal)
    const lead = cave ? .22 : 1.45
    camera.lookAt(x,altitude+.98-2.55+2.37*settle+.88*reveal,-y-THREE.MathUtils.lerp(lead,.49,pitch)-.31*rush)
    if (!reduced) camera.rotateZ(-.068*lean*(1-settle))
  }
}
