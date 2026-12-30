import * as THREE from 'three'
import { conifers } from './conifers'
import { glacialIce, snowLight } from './snowLight'
import { skiContact, snowColumns, snowSurface } from './skiContact'
import { skiTracks } from './skiTracks'
import { skiGates } from './skiGates'
import { arches, archProfile, archX, archY } from './arches'
import { terrainBands } from './visibility'
import { airborne, hoops, vapor } from './atmosphere'
import { athlete } from './athlete'
import { gridIndex, hash, outputColor } from './environment'
import { batch, gearMaterial } from './equipment'
import { air, bedrock, boulders, crags, mesh, noise, patch, type SetPiece, type View } from './outdoors'
import { crevasses, gapLength, skiCenter, skiFloor, skiHalfWidth, skiRocks, skiSlope, stages, streamLevel, streamWidth, streamX, valleyFir, wingCenter, wingFloor, wingWall, wingWidth } from './routes'
import { edgeSpray } from './wake'
import { riskMarkers } from './risk'
import { castShadow } from './shadow'

function woodland(ctx: SetPiece, count: number, sun: ReturnType<typeof ridgeLight>['sample'],
  plant: (i: number, p: THREE.Vector3) => number) {
  const { trees,detail,range } = conifers(ctx,count)
  const tree = new THREE.Object3D(), light = new THREE.Color()
  let placed = 0
  for (let i=0;i<count;i++) {
    const h = plant(i,tree.position)
    if (!h) continue
    const { x,y,z } = tree.position
    // 翼装碰撞以树根的正上方为锥顶。雪道树冠可以随树干稍微倾斜。
    tree.scale.set(.52*h,h,.52*h)
    tree.rotation.set(0,hash(i+671)*Math.PI,ctx.stage===4 ? 0 : .115*(hash(i+611)-.5))
    tree.updateMatrix()
    // 记录树根、半高、树尖三个高度的受光，山脊投影穿过树冠时不会整棵忽明忽暗。
    light.setRGB(sun(x,y,z),sun(x,y+.5*h,z),sun(x,y+h,z))
    for (const mesh of [trees,detail]) {
      mesh.setMatrixAt(placed,tree.matrix)
      mesh.setColorAt(placed,light)
    }
    placed++
  }
  trees.count = detail.count = placed
  ctx.scene.add(trees,detail)
  ctx.scenery.include(trees,.22,{fromRoot:ctx.uniforms.uRange.value})
  ctx.scenery.include(detail,.22,{fromRoot:range})
}

// 将迎光山脊投影到垂直于横轴的平面。每隔一米保存一次遮挡轮廓，
// 让运动员和地形同时进出阴影，无需逐帧再画一遍整座山。
function ridgeLight(ctx: SetPiece, ridge: THREE.BufferGeometry, length: number) {
  const sun = ctx.sunlight.position
  const slope = sun.y / sun.x, along = sun.z / sun.x
  const heights = new Float32Array(length + 1600).fill(-Infinity)
  const pos = ridge.getAttribute('position')
  const axis = (x: number, z: number) => 600 - z + along * x
  const raw = new Float32Array(heights.length).fill(-Infinity)
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    const at = Math.round(axis(x, pos.getZ(i)))
    if (at >= 0 && at < raw.length) raw[at] = Math.max(raw[at], pos.getY(i) - slope*x)
  }
  for (let i = 3; i < heights.length - 3; i++) {
    for (let j = i-3; j <= i+3; j++) heights[i] = Math.max(heights[i], raw[j])
  }
  // 低分辨率的远山只影响半影，平滑山脊采样在高速下造成的阶跃。
  raw.set(heights)
  for (let i = 4; i < heights.length - 4; i++) {
    let height = 0
    for (let j = -4; j <= 4; j++) height += (5 - Math.abs(j)) * raw[i+j]
    heights[i] = height / 25
  }
  // 沿下坡方向积分一段半影，避免窄岩脊的稀疏采样在高速飞行时产生闪光。
  // 使用空间距离而非帧间插值，让相同位置在不同刷新率及暂停恢复时保持相同亮度。
  const ski = ctx.stage === 5
  const span = ski ? 6 : 17
  function sample(x: number, y: number, z: number) {
    const t = axis(x,z), i = Math.floor(t)
    const level = y - slope*x
    let sum = 0
    for (let j = -span; j <= span; j++) {
      const shade = THREE.MathUtils.lerp(heights[i+j],heights[i+j+1],t-i)
      const gap = level - (ski ? .35 : .32)*j - shade
      const sun = !Number.isFinite(gap) ? 1 : THREE.MathUtils.smoothstep(gap,ski ? -5 : -14,ski ? 4 : 14)
      sum += (span+1-Math.abs(j))*sun
    }
    return sum/((span+1)*(span+1))
  }
  const strength = ctx.sunlight.intensity
  function bake(geometry: THREE.BufferGeometry) {
    const points = geometry.getAttribute('position')
    const light = new THREE.BufferAttribute(new Uint8Array(points.count),1,true)
    for (let i = 0; i < points.count; i++) light.setX(i,sample(points.getX(i),points.getY(i),points.getZ(i)))
    geometry.setAttribute('sunExposure',light)
  }
  return { bake, sample, update(x: number,y: number,d: number) {
    const exposure = .12+.88*sample(x,y,-d)
    ctx.sunlight.intensity = strength*exposure
    ctx.uniforms.uExposure.value = exposure
  } }
}

// 在净空边界外继续抬升山脊。谷底、峡壁、雪道和碰撞共用里程和中心线。
function pass(ctx: SetPiece, ski: boolean) {
  const length = stages[ctx.stage].length
  const center = ski ? skiCenter : wingCenter
  const floor = ski ? skiFloor : wingFloor
  const half = ski ? () => skiHalfWidth : wingWidth
  const cols = ski ? 40 : 58, rows = ski ? 400 : 820
  const start = -32, reach = ski ? 480 : 940, spacing = (length + reach - start)/rows
  const surface = bedrock(ctx,'alpine',ski ? 12 : 32)
  const sides = [-1,1].map((s) => {
    const wall = patch(cols,rows,(p,c,r) => {
      const d = start + r*spacing
      if (!ski && c <= 34) {
        const h = (c - 1) * 100 / 33
        p.set(center(d) + s * wingWall(d, h, s), floor(d) + h, -d)
        return
      }
      const u = ski ? c / cols : (c - 34) / (cols - 34)
      const ridges = crags(d*.032+s*12,u*13)
      const summit = crags(d*.008,13*s)
      const height = ski ? 15+summit*117 : 78+summit*180
      const raise = Math.sin(Math.PI*u*.87) * height * (.62+1.01*ridges)
      const radius = (ski ? half(d) - .42 : wingWall(d, 100, s)) + u*(ski ? 26 : 43) +
        u*u*(ski ? 135 : 230) + ridges*ridges*16*Math.min(1,6*u)
      p.set(center(d) + s*radius, floor(d) + (ski ? -1.6 : 100) + raise, -d)
    })
    const ridge = mesh(ctx.scene,wall,surface,'ridge')
    return { wall, show: terrainBands(ridge,cols,ctx.lowPower ? 5 : 3) }
  })
  const ledges = bedrock(ctx,'alpine',ski ? 5 : 13)
  boulders(ctx,ctx.lowPower ? 175 : 270,ledges,(stone,i) => {
    const d = (length+240)*hash(i+811)
    const r = ski ? 1.2+hash(i)*4.5 : 2.7+hash(i)*9
    const s = i%2 ? -1 : 1
    const edge = ski ? half(d) : wingWall(d, 100, s)
    stone.position.set(center(d)+s*(edge+r*1.2),floor(d)+(ski ? 0 : 100)+r*(.05+hash(i+296)*.63),-d)
    stone.scale.set(r, r*(.7+hash(i+776)*1.15), r*1.42)
  },ctx.uniforms.uRange.value)
  vapor(ctx,50,.36,0xdbeafa,(i,p,size) => {
    const d = hash(i+27)*(length + 440)
    const s = i%2 === 0 ? -1 : 1
    p.set(center(d)+s*half(d)*1.42,floor(d)+8+hash(i+701)*(ski ? 45 : 160),-d)
    size.set(125+hash(i+657)*113,20+hash(i+912)*51)
  })
  const light = ridgeLight(ctx,sides[1].wall,length)
  return { bake: light.bake, sample: light.sample, sides, start, spacing, cols, update(x: number,y: number,d: number) {
    light.update(x,y,d)
    const row = (d-start)/spacing
    const near = (ski ? 104 : 175)*(ctx.lowPower ? .68 : 1)
    for (const side of sides) side.show(row-22/spacing,row+near/spacing,row+reach/spacing)
  } }
}

// 交界处使用河道的同一对顶点，水面与谷底同时沿着山谷下降。
function glacier(ctx: SetPiece, bake: (geometry: THREE.BufferGeometry) => void) {
  const spacing = 2.2, start = -22, rows = 1120
  const floorCols = 46, waterCols = 10
  const floor = patch(floorCols,rows,(p,i,j) => {
    const d = j*spacing+start
    const mid = streamX(d)
    const width = streamWidth(d)
    const side = Math.sign(i-23)
    const t = (Math.abs(i-23)-3)/20
    if (t<=0) {
      p.set(mid+width*(i-23)/3,streamLevel(d)+5*t,-d)
      return
    }
    const limit = wingCenter(d)+side*(wingWidth(d)+6)
    const bank = mid+side*width
    const x = bank+(limit-bank)*t*(.48+.52*t)
    const h = crags(x*.18,d*.11)
    const rise = THREE.MathUtils.smoothstep(t,0,.19)
    p.set(x,streamLevel(d)+(.23+.87*h)*rise,-d)
  })
  bake(floor)
  const valley = mesh(ctx.scene,floor,bedrock(ctx,'alpine',11,true),'valley')
  const banks = terrainBands(valley,floorCols,ctx.lowPower ? 6 : 4)
  const channel = new THREE.BufferAttribute(new Float32Array(2*(waterCols+1)*(rows+1)),2)
  const creek = patch(waterCols,rows,(p,i,j) => {
    const d = j*spacing+start
    const across = i*2/waterCols-1
    const x = across*streamWidth(d)
    const ripple = .086*Math.sin(x*2+d)*Math.cos(.59*d)*(1-across*across)
    p.set(streamX(d)+x,streamLevel(d)+ripple,-d)
    channel.setXY(j*(waterCols+1)+i,x,across)
  })
  bake(creek)
  creek.setAttribute('channel',channel)
  const river = mesh(ctx.scene,creek,new THREE.ShaderMaterial({
    uniforms:ctx.uniforms,
    vertexShader: /* glsl */`
      attribute vec2 channel;
      attribute float sunExposure;
      varying vec3 vPoint;
      varying vec3 vStream;
      varying vec3 vNormal;
      void main() {
        vStream = vec3(channel,sunExposure);
        vPoint = position;
        vNormal = normal;
        gl_Position = projectionMatrix * viewMatrix * vec4(position,1.);
      }
    `,
    fragmentShader: /* glsl */`
      varying vec3 vPoint;
      varying vec3 vNormal;
      varying vec3 vStream;
      uniform sampler2D uWater;
      uniform vec3 uDeck;
      ${air}
      ${castShadow}
      void main() {
        vec2 p = vec2(vStream.x,vPoint.z);
        vec3 current = texture2D(uWater,p*vec2(.14,.065)+vec2(.022,.32)*uTime).rgb;
        vec3 spray = texture2D(uWater,p*vec2(.39,.27)+current.rg*.24+vec2(-.06,1.82)*uTime).rgb;
        float shore = smoothstep(.52,.99,abs(vStream.y));
        float reef = texture2D(uWater,p*vec2(.12,.16)).b;
        float aerated = smoothstep(.57,.83,.32*current.b+.29*spray.b+.39*reef+.27*shore);
        vec3 n = normalize(vNormal+vec3(current.r-.5,0.,spray.g-.5)*.59);
        vec3 ray = normalize(vPoint-cameraPosition);
        vec3 reflected = reflect(ray,n);
        float fresnel = .036+.83*pow(1.-clamp(dot(n,-ray),0.,1.),4.);
        float glow = pow(max(0.,dot(reflected,uSun)),86.)*vStream.z;
        vec3 base = mix(vec3(.008,.096,.104),vec3(.08,.33,.31),current.b+.3*shore);
        vec3 sky = mix(vec3(.11,.17,.22),panorama(reflected),smoothstep(.15,.58,reflected.y));
        // 翼尖掠溪时，双侧气流随离水高度衰减，横向尾迹沿溪水下游展开。
        vec3 wake = vPoint-uDeck;
        float ground = 1.-smoothstep(4.,13.,-wake.y);
        float wing = abs(abs(wake.x)-1.04-.13*wake.z-.31*(spray.b-.5));
        float wash = ground*smoothstep(-.6,1.6,wake.z)*(1.-smoothstep(2.,9.,wake.z));
        aerated = max(aerated,wash*(1.-smoothstep(.06,.56,wing))*(.24+.67*spray.b));
        vec3 water = mix(base,sky,fresnel);
        water = mix(water,vec3(.91,1.13,1.27)*(.58+.73*spray.b),aerated);
        float shadow = athleteShade(vPoint);
        water *= mix(vec3(.23,.36,.5),vec3(1.),vStream.z*(1.-.76*shadow));
        glow *= 1.-shadow;
        gl_FragColor = vec4(mist(water+glow*vec3(4.1,3.6,2.7),vPoint),1.);
        ${outputColor}
      }
    `,
  }),'glacial-stream')
  const channelRows = terrainBands(river,waterCols,ctx.lowPower ? 6 : 4)
  return (d: number) => {
    const row = (d-start)/spacing
    const seam = row+(ctx.lowPower ? 92 : 162)/spacing
    banks(row-22/spacing,seam,row+900/spacing)
    channelRows(row-22/spacing,seam,row+900/spacing)
  }
}

export function wingsuit(ctx: SetPiece): View {
  const { scene, camera } = ctx
  const walls = pass(ctx,false)
  const stone = bedrock(ctx,'alpine',9,true)
  const windows = arches.map(mark => {
    const cols = ctx.lowPower ? 80 : 144, rows = ctx.lowPower ? 20 : 32
    const geometry = patch(cols,rows,(p,c,r) => {
      const a = c*2*Math.PI/cols, b = r*2*Math.PI/rows
      const { radius, width, depth } = archProfile(mark,a)
      const d = mark.at+depth*Math.sin(b)
      const reach = radius+width*Math.cos(b)
      p.set(archX(mark,d)+reach*Math.cos(a),archY(mark,d)+reach*Math.sin(a),-d)
    })
    walls.bake(geometry)
    const sun = geometry.getAttribute('sunExposure')
    for (let i=0; i<sun.count; i++) {
      const outward = Math.cos(Math.floor(i/(cols+1))*2*Math.PI/rows)
      sun.setX(i,sun.getX(i)*(.11+.89*THREE.MathUtils.smoothstep(outward,-1,.2)))
    }
    // 环向和纵剖面的首尾点重合，跨接缝平均法线，消除岩面上的整圈高光折线。
    const normals = geometry.getAttribute('normal')
    const n = new THREE.Vector3(), other = new THREE.Vector3()
    function weld(i: number,j: number) {
      n.fromBufferAttribute(normals,i).add(other.fromBufferAttribute(normals,j)).normalize()
      normals.setXYZ(i,n.x,n.y,n.z)
      normals.setXYZ(j,n.x,n.y,n.z)
    }
    for (let r=0;r<=rows;r++) weld(r*(cols+1),r*(cols+1)+cols)
    for (let c=0;c<=cols;c++) weld(c,rows*(cols+1)+c)
    const near = geometry.index!
    const far = gridIndex(cols,rows,ctx.lowPower ? 2 : 4,ctx.lowPower ? 2 : 3)
    const index = new Uint16Array(near.count+far.count)
    index.set(near.array)
    index.set(far.array,near.count)
    geometry.setIndex(new THREE.BufferAttribute(index,1))
    const arch = mesh(scene,geometry,stone,'rock-window')
    return (along: number) => {
      arch.visible = along > -48 && along < 920
      if (along>260) geometry.setDrawRange(near.count,far.count)
      else geometry.setDrawRange(0,near.count)
    }
  })
  const risks = riskMarkers(scene,4,ctx.uniforms.uTime)
  const rings = hoops(ctx,false)
  const pilot = athlete(ctx)
  ctx.uniforms.uDeck.value = pilot.root.position
  const valley = glacier(ctx,walls.bake)
  woodland(ctx,1000,walls.sample,(i,p) => {
    const tree = valleyFir(i)
    p.set(tree.x,wingFloor(tree.d)-1,-tree.d)
    return tree.height
  })
  const snow = airborne(ctx,'snow')
  return (run,time,intro,reduced) => {
    const { meters:d, x, y, lean } = run
    rings(d)
    risks(d)
    walls.update(x,y,d)
    let framing = 0
    for (let i=0; i<arches.length; i++) {
      const mark = arches[i]
      const along = mark.at-d
      windows[i](along)
      if (Math.abs(along)>55) continue
      const across = Math.hypot(x-archX(mark,d),y-archY(mark,d))
      if (!reduced) framing = (1-THREE.MathUtils.smoothstep(Math.abs(along),7,55))*
        (1-THREE.MathUtils.smoothstep(across,10,26))
      const shade = 1-.88*(1-THREE.MathUtils.smoothstep(across,10,17))*
        (1-THREE.MathUtils.smoothstep(Math.abs(along),2,16))
      ctx.sunlight.intensity *= shade
      ctx.uniforms.uExposure.value *= shade
    }
    valley(d)
    pilot.pose(run,time)
    pilot.root.position.set(x,y,-d)
    // 先朝向相对气流，再围绕肩胯纵轴滚转。大幅压弯时头脚连线仍指向航迹。
    const forward = Math.max(30,run.speed)
    const glide = Math.atan2(run.vertical,Math.hypot(forward,run.drift))
    const folded = THREE.MathUtils.smoothstep(run.tuck,0,1)
    const incidence = .12+.067*run.pitch-.077*folded
    pilot.root.rotation.set(-Math.PI/2+glide+incidence,-Math.atan2(run.drift,forward),0,'YXZ')
    pilot.root.rotateY(lean*(.89-.12*folded))
    const k = reduced ? 0 : 1
    const bank = lean*k
    const panoramic = Math.min(1,camera.aspect)
    const skim = reduced ? 0 : 1-THREE.MathUtils.smoothstep(y-wingFloor(d),8,31)
    // 高位越肩跟拍，使穿窗时双翼、溪床和出口分开，避免沿纵轴把身形压成一点。
    const trail = 3.2 + 2.6*(1-panoramic) + intro*1.9 - .26*skim - .58*framing
    const eyeY = y + 1.51 + trail*.31 + intro*.33 - .29*skim + (1-panoramic)*1.65 + .55*framing
    const eyeD = d - trail
    camera.position.set(x-bank*.42-intro*panoramic*1.5, eyeY, -eyeD)
    camera.lookAt(x+.18*run.drift,y-7.2+run.pitch*2.4-9*framing,-d-27)
    camera.rotateZ(-bank*.153)
    snow.value = reduced ? 0 : .36
  }
}

function gapMarkers(ctx: SetPiece) {
  const black = 0x102c44
  const flags = batch()
  const fabric = gearMaterial({roughness:.64,side:THREE.DoubleSide})
  for (const start of crevasses) {
    for (const s of [-1,1]) {
      const x = skiCenter(start)+s*10
      for (let j=0;j<6;j++) flags.add(new THREE.CylinderGeometry(.12,.12,.46,8)
        .translate(x,skiFloor(start)+.16+j*.46,-start), j%2 ? black : 0xffb824)
    }
  }
  const markers = flags.mesh(fabric)
  markers.name = 'gap-markers'
  ctx.scene.add(markers)
  const stride = markers.geometry.index!.count/crevasses.length
  return (d: number) => {
    let first = 0, end = 0
    for (const at of crevasses) {
      if (at<d-12) first++
      if (at<d+470) end++
    }
    markers.visible = end>first
    markers.geometry.setDrawRange(first*stride,(end-first)*stride)
  }
}

// 沿坡埋入雪层，保留棱面和岩顶积雪。只绕坡面法线旋转，避免倾斜实例把石角伸进滑行路线。
function snowRocks(ctx: SetPiece) {
  const shape = new THREE.IcosahedronGeometry(1,ctx.lowPower ? 4 : 7)
  const points = shape.getAttribute('position')
  for (let i=0;i<points.count;i++) {
    const x = points.getX(i), y = points.getY(i), z = points.getZ(i)
    const r = .81+.16*crags(x*3.2+y,z*3.2-y)
    points.setXYZ(i,x*r,Math.min(y*r,.68+.13*x+.08*z),z*r)
  }
  shape.computeVertexNormals()
  const stones = new THREE.InstancedMesh(shape,bedrock(ctx,'alpine',3),skiRocks.length)
  stones.name = 'ski-rocks'
  const pose = new THREE.Object3D()
  for (const [i,rock] of skiRocks.entries()) {
    pose.position.set(rock.x,skiFloor(rock.at)+.12,-rock.at)
    pose.rotation.set(Math.atan(skiSlope(rock.at)),hash(i+95)*6,0)
    pose.scale.setScalar(rock.radius)
    pose.updateMatrix()
    stones.setMatrixAt(i,pose.matrix)
  }
  ctx.scene.add(stones)
  ctx.scenery.include(stones,0,ctx.uniforms.uRange.value)
}

// 雪道两侧山壁与雪面相交。沿树根所在的那一排向下求交，保留最上层的着地点。
function bankHeight(walls: ReturnType<typeof pass>) {
  const { sides, start, spacing, cols } = walls
  const ray = new THREE.Ray()
  ray.direction.set(0,-1,0)
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), hit = new THREE.Vector3()
  return (x: number,d: number,side: number) => {
    const wall = sides[side].wall
    const position = wall.getAttribute('position'), index = wall.index!
    const begin = Math.floor((d-start)/spacing)*cols*6
    ray.origin.set(x,600,-d)
    let y = -Infinity
    for (let i=begin;i<begin+cols*6;i+=3) {
      a.fromBufferAttribute(position,index.getX(i))
      b.fromBufferAttribute(position,index.getX(i+1))
      c.fromBufferAttribute(position,index.getX(i+2))
      if (ray.intersectTriangle(a,b,c,false,hit)) y = Math.max(y,hit.y)
    }
    return y
  }
}

export function slalom(ctx: SetPiece): View {
  const { scene, camera } = ctx
  const walls = pass(ctx,true)
  const tracks = skiTracks(ctx)
  const shade = snowLight(ctx)
  const flags = skiGates(ctx)
  const snow = bedrock(ctx,'snow',8,true)
  const ice = glacialIce(ctx)
  const cols = snowColumns
  const slabs: THREE.BufferGeometry[] = []
  const slopes: ((d: number) => void)[] = []
  const snowHeight = (u: number,d: number) =>
    skiFloor(d)+.055*(noise(u*23,d*.7)-.5)+Math.abs(u)**9*1.9
  // 裂缝两缘独立建面，谷口没有连接三角形。
  let from = -26
  for (const to of [...crevasses,1560]) {
    const start = from
    const rows = Math.ceil((to-start)*1.4)
    const slab = patch(cols,rows,(p,i,j) => {
      const d = start + j/rows*(to-start)
      const u = i/(cols*.5)-1
      p.set(skiCenter(d)+u*15,snowHeight(u,d),-d)
    })
    walls.bake(slab)
    const slope = terrainBands(mesh(scene,slab,snow,'snowfield'),cols,ctx.lowPower ? 6 : 4)
    const density = rows/(to-start)
    slopes.push(d=>slope((d-start-22)*density,(d-start+(ctx.lowPower ? 62 : 97))*density,(d-start+470)*density))
    slabs.push(slab)
    if (to < 1500) {
      const faces = [to,to+gapLength].map(edge => {
        const depth = new THREE.BufferAttribute(new Float32Array((cols+1)*17),1)
        const wall = patch(cols,16,(p,i,j) => {
          const u = i/(cols*.5)-1, dx = u*15
          const h = j*.29+j*j*.056
          const rough = .7*noise(dx*2,j*.15)+.3*noise(dx,j*.68)
          const offset = Math.min(1,h)*(rough-.5)*1.22
          p.set(skiCenter(edge)+dx,snowHeight(u,edge)-h,-edge+offset)
          depth.setX(j*(cols+1)+i,h)
        })
        wall.setAttribute('belowLip',depth)
        return mesh(scene,wall,ice,'rift')
      })
      const floor = mesh(scene,new THREE.BoxGeometry(38,1,12),new THREE.MeshBasicMaterial({color:0x061723}),'rift-floor')
      floor.position.set(skiCenter(to),skiFloor(to)-15,-to-gapLength/2)
      slopes.push(d => {
        const ahead = to-d
        // 两岸在雪道可见范围内同时出现。远处的缝底完全藏在近岸雪面后。
        faces[0].visible = faces[1].visible = ahead>=-gapLength-12 && ahead<=470
        floor.visible = faces[0].visible && ahead<42
      })
    }
    from = to+gapLength
  }
  slopes.push(gapMarkers(ctx))
  snowRocks(ctx)
  const surface = snowSurface(slabs)
  const bank = bankHeight(walls)
  woodland(ctx,460,walls.sample,(i,p) => {
    const d = hash(i+54)*1470
    if (crevasses.some(edge=>d>=edge-.55 && d<=edge+gapLength+.55)) return 0
    const x = skiCenter(d)+(i%2 ? 1 : -1)*(12.92+hash(i+21)*1.88)
    const y = Math.max(surface(x,d),bank(x,d,i%2))-.08
    p.set(x,y,-d)
    const height = 4+hash(i+2)*10
    shade.pine(i,x,d,height,y-skiFloor(d))
    return height
  })
  const updateGates = flags.plant(surface)
  const contact = skiContact(surface)
  const gear = contact.gear
  const rider = athlete(ctx,contact)
  gear.add(rider.root)
  scene.add(gear)
  const powder = edgeSpray(ctx,surface)
  const flecks = airborne(ctx,'snow')
  return (run,time,intro,reduced) => {
    const { meters:d, x, y, lean } = run
    const air = y-skiFloor(d)
    walls.update(x,y,d)
    shade.expose(x,d,air)
    updateGates(run,reduced)
    for (const show of slopes) show(d)
    const airborne = THREE.MathUtils.smoothstep(air, .02, .77)
    const edge = contact.fit(run,air)
    const impact = THREE.MathUtils.smoothstep(run.immunity, 1.13, 1.6)
    const age = Math.max(0,run.seconds-run.landingTime)
    const sink = age < .55 ? run.landingForce * THREE.MathUtils.smoothstep(age,0,.103) *
      (1-THREE.MathUtils.smoothstep(age,.103,.55)) : 0
    const recoil = reduced ? 0 : sink
    const pressure = impact+sink+.52*run.effort
    rider.pose(run,time,.84*airborne+.14*Math.abs(lean)+.73*sink+.4*run.effort)
    tracks(gear,run,air < .045,pressure,edge)
    powder(gear,run,air < .09,pressure,reduced)
    const grab = reduced ? 0 : run.pitch
    camera.position.set(x+(-intro*2.44-.24*lean+.53*grab)*Math.min(camera.aspect,1),
      y+2.37+intro*.48-.14*recoil-.24*grab,-d+3.59+intro*2.55-.29*grab)
    camera.lookAt(x+run.drift*.13, skiFloor(d+12)+.64+air*.7-.24*recoil,-d-12)
    if (!reduced) camera.rotateZ(-.058*lean + .032*impact*Math.sin(run.seconds*29))
    flecks.value = reduced ? 0 : .65
  }
}
