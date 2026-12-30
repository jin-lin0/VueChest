import * as THREE from 'three'
import { airborne, vapor } from './atmosphere'
import { athlete } from './athlete'
import { cascades, falls, seaCliff } from './cascade'
import { diver } from './diver'
import { beacon } from './descent'
import { gridIndex, hash, outputColor, visibleRows } from './environment'
import { buoys } from './buoys'
import { surfboard } from './surfboard'
import { air, bedrock, boulders, crags, mesh, patch, type SetPiece, type View } from './outdoors'
import { clamp, foamLine, riskLines, stages } from './routes'
import { spindrift } from './spindrift'
import { boardTrail, trailShader } from './boardTrail'
import { breakerProfile, curl, shoulderHeight, surface, surfBurst, waveHeight, windWaves } from './surf'
import { edgeSpray } from './wake'
import { immersion, swimPath } from './immersion'
import { castShadow } from './shadow'
import { poolLevel, shoreMap, shoreSpan } from './shore'
import { basinSampler, entrySplash, poolColumns } from './splash'
import { riskMarkers } from './risk'

function breakers(ctx: SetPiece, surf: boolean) {
  return new THREE.ShaderMaterial({
    uniforms: ctx.uniforms,
    defines: surf ? { SURF: 1 } : ctx.stage===7 ? { POOL: 1 } : {},
    transparent: ctx.stage===7, forceSinglePass: ctx.stage===7,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */`
      varying vec3 vP;
      varying vec3 vN;
      varying float vFoam;
      uniform float uTime;
      attribute float foam;
      #ifdef SURF
        attribute vec4 flow;
        varying vec4 vFlow;
      #endif
      void main(){
        vN = normal;
        vec3 p = position;
        float a = p.z*.75 + uTime*1.72 + p.x*.42;
        float b = p.x*.57 + uTime*2.63 - p.z*.31;
        p.y += .068*sin(a) + .044*sin(b);
        #ifdef POOL
          vN = normalize(vec3(-.068*.42*cos(a)-.044*.57*cos(b),1.,-.068*.75*cos(a)+.044*.31*cos(b)));
        #endif
        #ifdef SURF
          vFlow = flow;
          vec2 slope = .068*vec2(.42,.75)*cos(a) + .044*vec2(.57,-.31)*cos(b);
          float waveTime = uTime;
          ${windWaves}
          vN = normalize(normal-vec3(slope.x,0.,slope.y)*normal.y);
          // 浪唇向外抛出，薄水帘沿切线破碎。可滑行区域只叠加与板底相同的行波。
          float lip = smoothstep(.12,.96,flow.y);
          float phase = p.z*.43+uTime*1.84;
          float roll = .54*sin(phase)+.29*sin(2.6*phase+p.z*.32)+.17*sin(p.z*3.8+uTime*4.);
          p.x -= lip*(.54+.36*flow.w)*roll;
          p.y += lip*(.38*roll+.43*sin(p.z*.32+uTime*2.15))*(1.-flow.z*lip);
          p += vN*lip*lip*(.21*sin(a-b+flow.x*.91)+.16*sin(3.*b+a*1.8));
        #endif
        vP = p;
        vFoam = foam;
        gl_Position = projectionMatrix * viewMatrix * vec4(vP,1.);
      }
    `,
    fragmentShader: /* glsl */`
      uniform sampler2D uWater;
      uniform vec3 uDeck;
      #if defined(POOL) || defined(SURF)
        uniform sampler2D uFoam;
      #endif
      #ifdef POOL
        uniform vec4 uSplash;
        uniform vec2 uFalls[2];
        uniform float uSurfaceDistance;
        uniform sampler2D uShore;
      #endif
      varying vec3 vP;
      varying vec3 vN;
      varying float vFoam;
      ${air}
      #ifdef SURF
        varying vec4 vFlow;
        uniform vec4 uBuoys[2];
        ${trailShader}
        ${castShadow}
      #endif
      void main(){
        vec3 ray = normalize(vP-cameraPosition);
        vec2 p = vec2(vP.x+vP.y*.72,vP.z);
        #ifdef SURF
          // 沿浪面弧长搬运泡沫，翻到背光面时纹理仍朝浪唇流动。
          float lip = vFlow.y;
          float cover = vFlow.z;
          p.x = vFlow.x - uTime*3.2;
          p.y += .37*sin(p.x*.42+.74*vP.z) + .16*sin(1.41*vP.z+uTime*1.87);
        #endif
        vec3 a = texture2D(uWater,p*.075+vec2(.06,-.27)*uTime).rgb;
        vec3 b = texture2D(uWater,p*.219-vec2(-.11,.164)*uTime).rgb;
        vec3 c = texture2D(uWater,p*.66+vec2(.21,-.41)*uTime).rgb;
        vec3 n = normalize(vN)*(gl_FrontFacing ? 1. : -1.);
        vec3 ripple = vec3(.47*(a.r-.5)+.28*(b.g-.5),.26*(a.g-.5),.53*(a.g-.5)+.38*(c.r-.5));
        #ifdef POOL
          vec2 offset = vP.xz-uSplash.xy;
          float radius = length(offset);
          float t = uSplash.z;
          float front = radius-3.25*t;
          float impact = smoothstep(0.,.053,t)*(1.-smoothstep(.31,.94,t))*uSplash.w;
          float ring = 1.-smoothstep(.08,.64,abs(front));
          ripple.xz += offset/max(.01,radius)*ring*cos(front*17.)*.51*impact;
        #endif
        #ifdef SURF
          // 水帘沿弧线拉长，细流在下落时同时改变局部反光和透光。
          float sheet = smoothstep(.33,.84,lip);
          vec3 rivulet = texture2D(uWater,p*vec2(.057,.83)+.096*b.gr).rgb;
          ripple.z += sheet*.39*(rivulet.g-.5);
          ripple -= dot(n,ripple)*n;
          ripple *= mix(.52,1.12,sheet);
        #endif
        n = normalize(n+ripple);
        float fresnel = .048+.952*pow(1.-max(0.,dot(-ray,n)),4.4);
        vec3 reflected = reflect(ray,n);
        float glitter = pow(max(0.,dot(reflected,uSun)),152.);
        vec3 sky = panorama(vec3(reflected.x,abs(reflected.y),reflected.z));
        float crest = smoothstep(-1.,8.,vP.y);
        float light = .48+.52*max(dot(n,uSun),0.);
        vec3 deep = mix(vec3(.002,.035,.077),vec3(.011,.32,.275),a.b);
        vec3 body = mix(deep,vec3(.054,.64,.5)*(.55+b.b*.65),crest);
        vec3 color = body*light + vec3(.03,.18,.16)*pow(max(dot(ray,uSun),0.),4.)*crest;
        color = mix(color,sky*(.65+.35*light),fresnel*.91) + vec3(4.2,2.6,1.05)*glitter;
        float streak = .46*a.b + .32*b.b + .22*c.b;
        #if defined(POOL) || defined(SURF)
          vec2 advection = p*vec2(.17,.24)+.12*(b.rg-.5);
          #ifdef SURF
            advection.y -= uTime*.19;
          #else
            advection += vec2(.037,.095)*uTime;
          #endif
          vec3 cells = texture2D(uFoam,advection).rgb;
          float nearFoam = 1.-smoothstep(8.,62.,length(vP-cameraPosition));
          streak += nearFoam*(.23*(cells.g-.5)+.09*(cells.r-.5));
        #endif
        float roil = smoothstep(.72,.97,streak + .62*vFoam);
        #ifdef POOL
          vec2 samplePoint = vP.xz+2.45*(a.rg-.5);
          float d = min(distance(samplePoint,uFalls[0]),distance(samplePoint,uFalls[1]));
          float white = 1.-smoothstep(2.2,9.5,d+2.3*(b.b-.5));
          float wave = sin(d*3.2-uTime*5.3+a.b*3.);
          roil = max(roil,smoothstep(.53,.94,streak+(.57+.13*wave)*white));
          color *= .73+.27*smoothstep(5.,16.,d);
          float fan = (1.-smoothstep(1.4,7.7,d))*(.51+.49*wave);
          roil = max(roil,fan*smoothstep(.28,.73,cells.g+.28*cells.r));
          vec2 beach = vP.xz+.29*(a.rg-.5)+.12*(b.rg-.5);
          float shore = texture2D(uShore,.5+beach/${shoreSpan}.).r;
          float backwash = .5+.5*sin(shore*13.-uTime*3.6+3.4*a.b);
          float pool = smoothstep(5.,21.,length(vP.xz-vec2(3.5,-8.)));
          color *= mix(vec3(.46,.72,.86),vec3(1.),pool);
          color += vec3(.018,.14,.095)*pool*(.38+.71*a.b);
          color *= 1.-.62*shore;
          float wash = shore*(.49+.19*backwash+.19*cells.g);
          roil = max(roil,smoothstep(.69,1.06,streak+wash));
          float plume = 1.-smoothstep(.07,.24+max(0.,t)*2.1,radius);
          roil = max(roil,clamp(impact*(plume+.43*ring)*smoothstep(.14,.7,streak),0.,1.));
        #endif
        vec3 froth = mix(vec3(.19,.38,.49),vec3(1.82,1.59,1.24),streak*light + .22*crest);
        #ifdef SURF
          // 薄水帘断成不规则的水舌，逆光从空隙透过，封筒的撞水带保持连续。
          float fringe = smoothstep(.919,.998,lip)*(1.-.86*cover)*nearFoam;
          float breakup = .41*rivulet.b+.32*cells.b+.27*c.b;
          if (breakup < .56*fringe) discard;
          float back = pow(max(0.,dot(ray,uSun)),3.);
          float lace = smoothstep(.22,.95,.72*rivulet.b+.28*a.b);
          float shade = cover*(1.-.74*sheet);
          // 水越薄，逆光的青绿越亮。筒内反射的是对侧深水，只在掠射角留出天光。
          vec3 tint = mix(vec3(.003,.064,.105),vec3(.018,.32,.26),crest);
          vec3 transmit = vec3(.018,.56,.43)*(.22+1.25*back)*(.16+.84*lace);
          vec3 curtain = tint*(.46+.7*lace)+transmit+sky*(.035+.19*fresnel);
          float edgeLight = fringe*(1.-smoothstep(.0,.125,breakup-.56*fringe));
          curtain += vec3(.96,1.39,1.18)*edgeLight*(.35+back);
          color = mix(color,curtain,.82*sheet);
          color *= mix(vec3(1.),vec3(.18,.46,.63),shade);
          // 白沫集中在破碎边沿和撞水带。帘内只留随水流下坠的细丝。
          froth = mix(vec3(.11,.34,.45),vec3(1.39,1.56,1.53),.51*streak+.24*light+.16*crest);
          froth *= mix(vec3(1.),vec3(.34,.64,.78),shade);
          float strands = smoothstep(.66,.96,.72*rivulet.b+.28*c.b+.06*vFlow.w+.23*(cells.b-.5));
          froth *= 1.+nearFoam*.61*(cells.r-.5);
          roil = max(roil,strands*(.10+.32*sheet));
          vec3 offset = vP - uDeck;
          if (offset.z > .10 && offset.z < 6. && lip < .01) {
            vec4 path = sampleTrail(-vP.z);
            float dx = vP.x-path.x;
            float width = .16+.28*offset.z+(.28-streak)*.17;
            float rail = abs(abs(dx)-width);
            float wake = 1.-smoothstep(.047,.16+offset.z*.14,rail);
            wake *= path.z*(.84-.48*sign(dx)*path.y)*smoothstep(.13,.69,streak);
            float churn = (1.-smoothstep(.12,width+.26,abs(dx)))*(.21+.36*path.w)*streak;
            roil = max(roil,clamp(wake+churn*path.z,0.,1.)*smoothstep(.1,.71,offset.z)*(1.-smoothstep(1.6,6.,offset.z)));
          }
          color = mix(color,froth,roil);
          float contact = 1.-smoothstep(.08, .88, length(offset*vec3(1.32,.86,.45)));
          color *= (1.-.65*contact)*(1.-.39*athleteShade(vP));
          // 标球压暗水线，拍水时向外推出两圈破碎的白沫。
          if (abs(vP.z-uBuoys[0].y)<1.55 && lip<.01) {
            for (int i=0;i<2;i++) {
              vec4 buoy = uBuoys[i];
              float r = length(vP.xz-buoy.xy);
              float ring = .5+.5*cos(r*18.-uTime*5.+2.6*streak);
              float scatter = smoothstep(.3,.82,streak+.35*buoy.z);
              float foam = (.14+.56*ring+.41*buoy.z)*scatter*(1.-smoothstep(.32,1.38,r));
              color = mix(color,froth,clamp(foam,0.,1.)*buoy.w);
              color *= 1.-.56*buoy.w*(1.-smoothstep(.26,.58,r));
            }
          }
        #else
          color = mix(color,froth,roil);
        #endif
        float opacity = 1.;
        #ifdef POOL
          // 随镜头入水逐渐看清水下的人和岩床，掠射角保留反光，白沫比清水更晚消退。
          if (t>0.) {
            float through = smoothstep(0.,.15,t)*(1.-smoothstep(3.,9.,radius));
            float veil = max(fresnel,.83*roil);
            opacity = mix(1.,.28+.72*veil,through);
            opacity *= smoothstep(.025,.92,uSurfaceDistance);
          }
        #endif
        gl_FragColor = vec4(mist(color,vP),opacity);
        ${outputColor}
      }
    `,
  })
}

function basin(ctx: SetPiece) {
  const far = ctx.stage === 3
  const cols = far ? 32 : poolColumns(ctx.lowPower), rows = far ? 48 : ctx.lowPower ? 98 : 128
  const grid = patch(cols,rows,(p,c,r) => {
    const x = 2*c/cols - 1, z = 1 - 2*r/rows
    if (far) p.set(600*x,-.38,870*z-300)
    else p.set(x*(29+450*x*x),poolLevel,z*(40+450*z*z))
  })
  grid.setAttribute('foam',new THREE.BufferAttribute(new Float32Array(grid.getAttribute('position').count),1))
  const surface = mesh(ctx.scene,grid,breakers(ctx,false),'basin')
  if (!far) surface.renderOrder = -1
  return surface
}

function tube(ctx: SetPiece) {
  const cols = 80, rows = 1940, start = -12, spacing = .4
  const foam = new THREE.BufferAttribute(new Float32Array((cols+1)*(rows+1)),1)
  const flow = new THREE.BufferAttribute(new Float32Array(foam.count*4),4)
  const last = new THREE.Vector3()
  let arc = 0
  let profile = breakerProfile(start)
  const wave = patch(cols,rows,(p,c,r) => {
    const d = start + r*spacing
    if (!c) profile = breakerProfile(d)
    const { center, w, cover, energy, impactX, wash } = profile
    const i = r*(cols+1)+c
    if (c <= 46) {
      const dx = w*(c-28)/18
      const x = dx - Math.max(0,13-c)**2*.23
      const white = .046+.15*Math.max(0,-dx/w)+.86*wash*Math.exp(-.38*(x-impactX)**2)
        +.36*shoulderHeight(x,d)
      p.set(center+x,waveHeight(x,d),-d)
      foam.setX(i,white)
      arc = x
      flow.setXYZW(i,arc,0,cover,energy)
    } else {
      const t = (c-46)/34
      const lip = profile.lip(t)
      p.set(lip.x,lip.y,-d)
      arc += p.distanceTo(last)
      foam.setX(i,.046+(.82+.16*energy)*t**(8+12*cover))
      flow.setXYZW(i,arc,t,cover,energy)
    }
    last.copy(p)
  })
  wave.setAttribute('foam',foam)
  wave.setAttribute('flow',flow)
  const material = breakers(ctx,true)
  mesh(ctx.scene,wave,material,'barrel')
  // 远端与近景共用同一排顶点，按 4 行步长切换，避免卷浪里出现透光裂缝。
  const far = new THREE.BufferGeometry()
  for (const [key,value] of Object.entries(wave.attributes)) far.setAttribute(key,value)
  far.setIndex(gridIndex(cols, rows, 4))
  mesh(ctx.scene,far,material,'barrel-far')
  vapor(ctx,177,.40,0xdaf4f6,(i,p,size) => {
    const d = i*4.2
    const { lip,cover } = breakerProfile(d)
    const spray = lip(.982)
    p.set(spray.x,spray.y+.16,-d)
    size.set(5+hash(i+341)*4-cover*2.8,2.4+hash(i+86)*1.8-cover*1.35)
  })
  return (d: number) => {
    const row = (d-start)/spacing
    const seam = Math.ceil((row+100)/4)
    visibleRows(wave, Math.floor(row)-24, seam*4, cols)
    visibleRows(far, seam, Math.ceil((row+540)/4), cols)
  }
}

export function surfing(ctx: SetPiece): View {
  const { camera } = ctx
  ctx.uniforms.uFoam = { value:ctx.maps.foam }
  const trace = boardTrail(ctx)
  const track = new THREE.Vector4()
  const update = tube(ctx)
  basin(ctx)
  const spray = spindrift(ctx)
  boulders(ctx,47,bedrock(ctx,'island',19),(o,i) => {
    const w = 10+hash(i+33)*53
    o.position.set(-110-hash(i+832)*247,0,-hash(i+73)*910)
    o.scale.set(w,w*hash(i+79)*1.55, w*1.5)
  })
  const deck = surfboard(ctx)
  const orientation = new THREE.Quaternion()
  const airborneAngles = new THREE.Euler()
  const rider = athlete(ctx)
  deck.add(rider.root)
  const trailSpray = edgeSpray(ctx,deck)
  ctx.uniforms.uDeck = { value: deck.position }
  const updateBuoys = buoys(ctx)
  const wash = vapor(ctx,28,.51,0xe0f2f7,(i,p,size) => {
    p.set(hash(i+522)*2-1,hash(i+613)*.99,-hash(i+74)*5.4)
    size.set(3.8,2.4)
  })
  return (run,time,intro,reduced) => {
    const { x,meters:d,lean } = run
    update(d)
    updateBuoys(run,time)
    const offset = x-foamLine(d)
    const height = surface(x,d,time)
    const incline = Math.atan((surface(x+.25,d,time)-surface(x-.25,d,time))*2)
    const pitch = Math.atan(.5*(surface(x,d+1,time)-surface(x,d-1,time)))
    // 先屈膝压低重心，再在出弯时伸展，不在按键那一帧瞬移到最低点。
    const age = 1.26-run.cooldown
    const push = .41*THREE.MathUtils.smoothstep(age,0,.135)*(1-THREE.MathUtils.smoothstep(age,.135,.48))
    const land = Math.max(0,run.seconds-run.landingTime)
    const sink = land<.55 ? run.landingForce*THREE.MathUtils.smoothstep(land,0,.112)*
      (1-THREE.MathUtils.smoothstep(land,.112,.55)) : 0
    const air = THREE.MathUtils.smoothstep(run.y,0,1.45)
    const twist = THREE.MathUtils.degToRad(run.rotation)
    // 板底中段吃水，两端保持翘曲。沿速度方向换刃，先把斜面法线换到板面坐标。
    const roll = Math.atan(Math.tan(incline)*Math.cos(pitch))-.13*lean
    const level = waveHeight(offset,d)
    deck.position.set(x,THREE.MathUtils.lerp(height,level,air)+run.y+.043-.007*Math.abs(lean)+.014*push-.018*sink,-d)
    deck.rotation.set(pitch+.023+.079*push,0,roll,'XZY')
    deck.rotateY(-run.pitch*.84-twist)
    // 起跳时板头抬起，甩尾带动板刃倾斜。落水前重新对齐脚下的坡面。
    if (air>0) {
      airborneAngles.set(.08+.058*run.vertical,-run.pitch-twist,.12*twist,'YXZ')
      deck.quaternion.slerp(orientation.setFromEuler(airborneAngles),air)
    }
    const cover = curl(d)
    const burst = Math.sin(Math.PI*run.burst/surfBurst.duration)
    const exposure = 1-.74*cover
    ctx.uniforms.uExposure.value = exposure
    ctx.sunlight.intensity = 3.25*exposure
    const contact = run.y<=0
    trace(d,track.set(x,lean,contact ? clamp(.61+push+sink+Math.abs(lean)*.29,0,1) : 0,run.tuck))
    rider.pose(run,time,Math.min(1.15,push*2.2+.84*run.effort+.91*sink+.47*air))
    trailSpray(deck,run,contact,.16+push+sink+.7*burst,reduced)
    wash.position.set(x,height-.42,-d+1.42+run.charge*7.4)
    wash.scale.x = 1+4*(1-run.charge)
    wash.visible = run.charge < .78
    spray(d,reduced)
    const drop = reduced ? 0 : run.crouch*.45+push*.25+.13*sink
    const lift = run.y*(reduced ? .81 : .54)
    const trail = 3.42 + intro*1.46 + .33*run.y - (reduced ? 0 : push*.34+run.crouch*.35+.31*burst)
    const follow = .5*level+.25*(waveHeight(offset,d-3)+waveHeight(offset,d+3))
    const eye = Math.max(x-.66-intro*1.6*Math.min(1,camera.aspect),foamLine(d-trail)-4.34)
    const rush = reduced ? 0 : THREE.MathUtils.smoothstep(run.speed,12,21)
    const chop = reduced ? 0 : (.04*rush+.06*cover)*Math.sin(time*7.6+d*.06)
    const water = surface(eye,d-trail,time)
    const heave = .48*(height-level)
    camera.position.set(eye,Math.max(follow+heave+1.82-drop+lift+chop,water+.95),-d+trail)
    camera.lookAt(x+.13*run.speed*run.pitch,follow+heave+1.05+intro*.85-.72*drop+.94*run.y+chop*.75,-d-7)
    if (!reduced) camera.rotateZ(lean*-.106+incline*.14)
  }
}

export function plunge(ctx: SetPiece): View {
  const { scene,camera } = ctx
  ctx.uniforms.uFoam = { value:ctx.maps.foam }
  ctx.uniforms.uFalls = { value:falls }
  ctx.uniforms.uSurfaceDistance = { value:stages[7].length }
  const splash = entrySplash(ctx)
  const cliffs = bedrock(ctx,'wet',12)
  // 伸出海面的岩台。起跳时鞋底踩在崖沿，镜头随身体离开岩台，随后俯冲。
  const ledge = patch(48,64,(p,c,r) => {
    const u = (c-24)/24
    const lip = .029 + u*u*1.35 + .07*Math.sin(17*u)*THREE.MathUtils.smoothstep(Math.abs(u),.09,.18)
    const v = r/64
    const x = u*(1.95+v*6.2)
    const detail = crags(x,9*v)
    const drop = Math.max(0,12-r)
    const stance = THREE.MathUtils.smoothstep(Math.abs(x),.21,.76)
    const roughness = Math.min(2,Math.abs(x)*.36+Math.abs(r-12)*.06)
    p.set(x,stages[7].length-.9*drop + (detail-.5)*roughness*Math.max(stance,Math.min(1,Math.abs(r-12)*.5-.5)),
      lip + Math.max(0,r-12)*.62 + drop*(.36+.53*detail))
  })
  mesh(scene,ledge,cliffs,'takeoff')
  // 马蹄形海蚀崖留出正前方海面。
  const cols = ctx.lowPower ? 112 : 160, rows = ctx.lowPower ? 58 : 88
  const wall = mesh(scene,patch(cols,rows,(p,i,j) => {
    const a = -2.71 + i/cols*5.26
    const v = j/rows
    const point = seaCliff(a,v)
    p.set(point.x,point.y,point.z)
  }),cliffs,'sea-cliff')
  const rocks = boulders(ctx,170,cliffs,(o,i) => {
    const a = hash(i+97)*Math.PI*2
    const d = 14+17*hash(i+32)
    const radius = 1.25+hash(i+182)*3.47
    o.position.set(2+Math.cos(a)*d,-.7,-7+Math.sin(a)*d)
    for (const base of falls) {
      if (Math.hypot(o.position.x-base.x,o.position.z-base.y)<radius*1.2+3.9) o.position.y -= radius*1.6
    }
    o.scale.set(radius, radius*(.38+hash(i+388)), radius)
  })
  const shore = shoreMap(wall,rocks,ctx.lowPower)
  ctx.generated.push(shore)
  ctx.uniforms.uShore = { value:shore }
  const level = basinSampler(basin(ctx).geometry,ctx.lowPower)
  cascades(ctx)
  beacon(ctx,7,.04)
  riskMarkers(scene,7,ctx.uniforms.uTime)
  const hoop = scene.getObjectByName('risk-line')!
  const pilot = diver(ctx)
  const mist = airborne(ctx,'rain')
  const hit = new THREE.Vector3(), path = new THREE.Vector3()
  let impact: number | undefined
  let lift = 0
  const submerge = immersion(ctx,pilot.root,cliffs)
  const goal = scene.getObjectByName('landing')!
  return (run,time,intro,reduced) => {
    const { x,y,meters,rotation } = run
    const h = stages[7].length-meters
    const t = clamp(meters/18,0,1)
    const tilt = t*t*(3-2*t)
    const entered = run.phase === 'won'
    hoop.visible = meters < riskLines[7][0].at + 1.2
    goal.visible = !entered
    if (!entered || reduced) impact = undefined
    const age = impact === undefined ? 0 : clamp(time-impact,0,2.25)
    const turn = swimPath(path,run,age)
    const align = THREE.MathUtils.smoothstep(age,.03,.51)
    const angle = rotation*Math.PI/180
    pilot.root.rotation.set(angle-Math.atan2(Math.sin(angle-Math.PI),Math.cos(angle-Math.PI))*align+turn,
      THREE.MathUtils.degToRad(run.twist),-run.lean*.14*(1-run.seal)*(1-align),'ZXY')
    pilot.pose(run,time,age,h)
    if (h<4 && run.deployed && impact===undefined) {
      lift = (h-pilot.contact(level,hit,time))*(1-THREE.MathUtils.smoothstep(h,0,4))
      if (entered && !reduced) impact = time
    }
    if (h<4 && run.deployed) pilot.root.position.y += lift
    pilot.root.position.add(path)
    splash(hit,age,impact!==undefined,run)
    const narrow = Math.min(camera.aspect,1)
    const depart = THREE.MathUtils.smoothstep(run.seconds,.03,1.15)
    camera.up.set(0,1,-(1-depart))
    const trail = THREE.MathUtils.lerp(.36,2.03+.32*tilt,depart)
    const side = reduced ? 0 : 1.58*Math.sin(Math.PI*THREE.MathUtils.smoothstep(meters,0,81))
    const back = (1.31+intro*1.65)*(1-tilt)+.95*tilt+side*.51
    const above = 3.31+tilt*1.03-.25*side+intro*1.1
    camera.position.set(x-back*narrow,h+above,-y+trail)
    camera.lookAt(x+.24*(1-tilt),h-.44,-y-.48)
    if (age>0) {
      // 机位沿弧线越过水面，保持与人物的距离，避免从正上方直线穿向侧面时突然加速。
      const follow = THREE.MathUtils.smoothstep(age,0,1.54)
      const focus = pilot.root.position
      const dx = back*narrow
      const dz = trail+.48
      const horizontal = Math.hypot(dx,dz)
      const yaw = THREE.MathUtils.lerp(Math.atan2(dx,dz),1.42,follow)
      const elevation = THREE.MathUtils.lerp(Math.atan2(above+.44,horizontal),-.35,follow)
      const distance = THREE.MathUtils.lerp(Math.hypot(horizontal,above+.44),2.62+.52*(1-narrow),follow)
      const range = distance*Math.cos(elevation)
      const px = THREE.MathUtils.lerp(x+path.x,focus.x,follow)
      const py = THREE.MathUtils.lerp(path.y-.44,focus.y+.08,follow)
      const pz = THREE.MathUtils.lerp(-y+path.z-.48,focus.z+.01,follow)
      camera.position.set(px-range*Math.sin(yaw),py+distance*Math.sin(elevation),pz+range*Math.cos(yaw))
      camera.lookAt(px,py,pz)
    }
    submerge(hit,run,age,age>0 ? level(camera.position.x,camera.position.z,time) : 0)
    mist.value = reduced ? .08 : .27+.45*tilt
  }
}
