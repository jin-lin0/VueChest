import * as THREE from 'three'
import { airborne, hoops, vapor } from './atmosphere'
import { athlete } from './athlete'
import { hash, outputColor, visibleRows } from './environment'
import { grotto, meadow } from './landing'
import { air, bedrock, boulders, crags, mesh, patch, type SetPiece, type View } from './outdoors'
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
  for (let row=0;row<rows;row+=4) {
    const box = new THREE.Box3()
    const last = (Math.min(rows,row+4)+1)*(columns+1)
    for (let i=row*(columns+1);i<last;i++) box.expandByPoint(point.fromBufferAttribute(p,i))
    // 海面或洞底水面完全遮住其下的岩层。
    box.min.y = Math.max(floor,box.min.y)
    sections.push(box)
  }
  const frustum = new THREE.Frustum()
  const transform = new THREE.Matrix4()
  const visible = (section: THREE.Box3) => !section.isEmpty() && frustum.intersectsBox(section)
  terrain.onBeforeRender = (_,__,camera) => {
    frustum.setFromProjectionMatrix(transform.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
    const start = sections.findIndex(visible)
    if (start<0) return geometry.setDrawRange(0,0)
    let last = sections.length-1
    while (last>start && !visible(sections[last])) last--
    visibleRows(geometry,start*4,Math.min(rows,(last+1)*4),columns)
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
  const { scene } = ctx
  palms(ctx)
  // 岸线取自实景网格的同一高度场，海面和地面还共用树冠投影。
  const pixels = new Uint8Array(211*211*2)
  const shore = new THREE.DataTexture(pixels,211,211,THREE.RGFormat)
  shore.magFilter = shore.minFilter = THREE.LinearFilter
  ctx.uniforms.uShore = { value: shore }
  ctx.generated.push(shore)
  const height = (x: number,z: number) => {
    const d = Math.hypot(x-10,z+12)
    const hills = crags(x*.006,z*.006)
    const cap = Math.min(1,Math.max(0,(d-34)/145))
    const surf = Math.max(0, Math.hypot(x*.72,z*1.12) - 210 - 250*hills)
    return cap*(Math.max(0,hills-.31)*185 + 9*crags(x*.051,z*.051)) - surf*1.15
  }
  const ground = patch(210,210,(p,c,r) => {
    const x=(c-105)*6.1, z=(105-r)*6.1
    const y = height(x,z)
    pixels[((210-r)*211+c)*2] = THREE.MathUtils.clamp(Math.round(128+3*(y+4)),0,255)
    p.set(x,y,z)
  })
  trimTerrain(mesh(scene,ground,bedrock(ctx,'atoll',31),'island'),210,-4)
  boulders(ctx,194, bedrock(ctx,'island',31), (o,i) => {
    const angle = hash(i+29)*6.283
    const r = 710+hash(i+2)*1550
    const size = 47+hash(i+614)**2*200
    o.position.set(r*Math.cos(angle),-size*.32,r*Math.sin(angle))
    o.scale.set(size*1.7,size*(.84+hash(i+271)*.72),size)
  })
  const ocean = mesh(scene,new THREE.PlaneGeometry(7900,7900),new THREE.ShaderMaterial({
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
      ${air}
      varying vec3 vPoint;
      void main(){
        vec2 p = vPoint.xz;
        vec3 swell = texture2D(uWater,p*.0026+uTime*.002).rgb;
        vec3 detail = texture2D(uWater,p*.022-uTime*.006).rgb;
        float shoals = 1.-smoothstep(280.,780.,length(p*vec2(.72,1.12)) + 270.*(swell.b-.5));
        float depth = .502-texture2D(uShore,.5+p/1287.1).r;
        float sand = 1.-smoothstep(.02,.46,depth+.11*(detail.b-.5));
        vec3 color = mix(vec3(.005,.047,.119),vec3(.018,.34,.382),shoals);
        color = mix(color,vec3(.152,.67,.49)*(.73+.38*detail.b),sand);
        float wash = .5+.5*sin(depth*54.+uTime*1.6+swell.b*4.);
        float foam = smoothstep(.53,.9,detail.b+.32*wash)* (1.-smoothstep(.035,.24,depth));
        color = mix(color,vec3(1.18,1.31,1.22),foam);
        vec3 normal = normalize(vec3(swell.r+detail.g-1.,2.6,swell.g+detail.r-1.));
        vec3 sky = reflect(normalize(vPoint-cameraPosition),normal);
        color += vec3(.84,.95,.96)*(.06*detail.b + pow(max(0.,dot(sky,uSun)),90.));
        gl_FragColor = vec4(mist(color,vPoint),1.);
        ${outputColor}
      }
    `,
  }),'sea')
  ocean.rotation.x = -Math.PI/2
  ocean.position.y = -4
  vapor(ctx,79,.57,0xfff7e6,(i,p,size) => {
    const angle=hash(i+371)*6.283
    const r = 240+hash(i+945)**1.1*1250
    p.set(r*Math.cos(angle), 180+hash(i+97)*1120,r*Math.sin(angle))
    const w = Math.min(298,r*.68)*(.86+hash(i+738)*.66)
    size.set(w,w*(.59+.47*hash(i+28)))
  })
  const canopy = new THREE.ShaderMaterial({
    uniforms: ctx.uniforms,
    vertexShader: /* glsl */`
      varying vec3 vPoint;
      varying float vLight;
      uniform vec3 uSun;
      uniform float uTime;
      void main() {
        vec3 n = normalize(mat3(instanceMatrix)*position);
        vPoint = (instanceMatrix*vec4(position,1.)).xyz;
        vPoint.x += .21*sin(uTime*1.7+vPoint.z*.47)*position.y;
        vLight = .12+.79*max(0.,dot(n,uSun))+.23*position.y;
        gl_Position = projectionMatrix*viewMatrix*vec4(vPoint,1.);
      }
    `,
    fragmentShader: /* glsl */`
      varying vec3 vPoint;
      varying float vLight;
      uniform sampler2D uFine;
      ${air}
      void main() {
        vec2 uv = vPoint.xz + vPoint.y*vec2(.42,-.39);
        vec3 clusters = texture2D(uFine,uv*.153).rgb;
        float leaf = texture2D(uFine,uv*.695+clusters.rg*.13).b;
        float crown = texture2D(uFine,uv*.016).b;
        float facing = abs(dot(normalize(cross(dFdx(vPoint),dFdy(vPoint))),normalize(vPoint-cameraPosition)));
        if (facing+.91*clusters.b+.45*leaf<.68) discard;
        vec3 base = mix(vec3(.003,.032,.014),vec3(.19,.35,.069),(.62*leaf+.38*clusters.b)*crown*1.8);
        gl_FragColor = vec4(mist(base*max(.09,vLight)*1.55,vPoint),1.);
        ${outputColor}
      }
    `,
  })
  // 相邻的树共用成簇的树冠。在陡坡上用网格三角形插值落地，避免林冠悬空。
  const crowns = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1,0),canopy,2880)
  const buffer = ground.getAttribute('position')
  const tree = new THREE.Object3D()
  let count = 0
  for (let i=0;i<960;i++) {
    const a=hash(i+382)*6.283, r=34+hash(i+67)**1.4*318
    const x=10+Math.sin(a)*r, z=-12+Math.cos(a)*r
    const c = 105+x/6.1, row = 105-z/6.1
    const u = c%1, v = row%1
    const k = Math.floor(row)*211+Math.floor(c)
    const y = u+v<1 ? buffer.getY(k)*(1-u-v)+buffer.getY(k+1)*u+buffer.getY(k+211)*v :
      buffer.getY(k+212)*(u+v-1)+buffer.getY(k+211)*(1-u)+buffer.getY(k+1)*(1-v)
    if (y < -.1) continue
    const h = 2.4+hash(i+31)*5.4
    for (let j=-1;j<=1;j++) {
      tree.position.set(x+j*h*.47,y+.49*h,z+(hash(i*7+j)-.5)*h)
      tree.scale.set(.81*h,(j===0 ? 1.06 : .83)*h,.72*h)
      tree.rotation.set(.23*j,hash(i+41)*6.28,-.2*j)
      tree.updateMatrix()
      crowns.setMatrixAt(count++,tree.matrix)
    }
    const sx = c-.6*h/6.1, sy = 210-row+.77*h/6.1
    for (let dx=-2;dx<=2;dx++) for (let dy=-2;dy<=2;dy++) {
      const cx = Math.round(sx)+dx, cy = Math.round(sy)+dy
      const shade = 1-THREE.MathUtils.smoothstep(Math.hypot(sx-cx,sy-cy)*6.1,h*.45,h*1.75)
      const n = 2*(cy*211+cx)+1
      pixels[n] = Math.max(pixels[n],shade*255)
    }
  }
  crowns.count = count
  crowns.name = 'canopy-forest'
  scene.add(crowns)
  shore.needsUpdate = true
  beacon(ctx,1,.093)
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
  trimTerrain(mesh(scene,wall,stone,'shaft'),124,-.61)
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
  airborne(ctx,'rain')
}

export function freefall(ctx: SetPiece): View {
  const { camera, stage } = ctx
  const cave = stage === 2
  const target = landings[cave ? 2 : 1]
  ctx.uniforms.uTarget = { value: new THREE.Vector3(target.x,-target.y,target.radius) }
  ctx.uniforms.uSpotRadius = { value:heelTarget.radius }
  const pilot = athlete(ctx)
  ctx.uniforms.uFeet = { value: pilot.root.position }
  if (cave) cenote(ctx)
  else atoll(ctx)
  const grass = cave ? null : meadow(ctx)
  riskMarkers(ctx.scene,stage,ctx.uniforms.uTime)
  const marker = ctx.scene.getObjectByName('landing')!
  const rings = hoops(ctx,true)
  let contact: number | undefined
  return (run,time,intro,reduced) => {
    const { meters:d, lean, x, y, pitch } = run
    const altitude = stages[stage].length - d
    if (grass) grass.visible = altitude<28
    if (cave) {
      const light = .28+.41*THREE.MathUtils.smoothstep(altitude,30,430)+.11*Math.sin(.084*altitude+.12*x)
      ctx.uniforms.uExposure.value = light
      ctx.sunlight.intensity = .59+light*1.72
    }
    marker.visible = altitude>24 || Math.hypot(x-target.x,y-target.y)>12
    rings(d)
    if (run.phase !== 'won') contact = undefined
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
