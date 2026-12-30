import * as THREE from 'three'
import { grid, hash, outputColor, type Textures } from './environment'
import horizon from './assets/horizon.jpg'
import coast from './assets/swell.jpg'
import alpine from './assets/summits.jpg'
import strata from './assets/strata.jpg'
import powder from './assets/powder.jpg'
import type { RunPose } from './motion'
import type { Stage } from './routes'
import { Scenery } from './visibility'
import { castShadow } from './shadow'
import { trackShader } from './skiTracks'

export type View = (pose: RunPose, time: number, intro: number, reduced: boolean) => void
export type LoadMap = (url: string, color?: boolean) => THREE.Texture

export interface SetPiece {
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  maps: Textures
  load: LoadMap
  generated: THREE.Texture[]
  scenery: Scenery
  uniforms: Record<string, THREE.IUniform>
  sunlight: THREE.DirectionalLight
  stage: Stage
  lowPower: boolean
  model?: THREE.Group
}

export function createOutdoors(stage: Stage, maps: Textures, load: LoadMap, lowPower: boolean): SetPiece {
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(76, 1, 0.055, stage === 1 ? 5200 : 2400)
  const ocean = stage === 3 || stage === 7
  const mountain = stage === 4 || stage === 5 || stage === 6
  const sun = ocean ? new THREE.Vector3(-0.385, 0.106, -0.917) : new THREE.Vector3(0.44, 0.69, -0.57)
  const fog = stage === 2 ? 0x527985 : ocean ? 0xf4cba0 : stage === 5 ? 0xbbdbec : 0x98bcd2
  const range = [190, 5700, 245, 475, 940, 475, 480, 235][stage]
  scene.fog = new THREE.FogExp2(fog, 1.25 / range)
  const sunlight = new THREE.DirectionalLight(ocean ? 0xffbd7c : 0xffe3bb, stage === 2 ? 1.6 : 3.25)
  sunlight.position.copy(sun)
  scene.add(camera, sunlight, new THREE.HemisphereLight(0xd5eaff, 0x50717e, stage === 2 ? 1.05 : 1.85))
  const uniforms = {
    uTime: { value: 0 }, uPixels: { value: 1 },
    uExposure: { value: 1 },
    uDeck: { value: new THREE.Vector3(0, -500, 0) },
    uSun: { value: sun.normalize() }, uFog: { value: new THREE.Color(fog) }, uRange: { value: range },
    uPanorama: { value: load(ocean ? coast : mountain ? alpine : horizon, true) },
    uStone: { value: stage === 6 || stage === 2 || stage === 7 ? load(strata) : maps.cliff },
    uFine: { value: maps.stone }, uPowder: { value: stage === 5 ? load(powder) : maps.waves },
    uWater: { value: maps.waves },
  }
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 18), new THREE.ShaderMaterial({
    uniforms, depthWrite: false, side: THREE.BackSide,
    vertexShader: /* glsl */`
      varying vec3 vRay;
      void main() {
        vRay = position;
        vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.);
        gl_Position = p.xyww;
      }
    `,
    fragmentShader: /* glsl */`
      varying vec3 vRay;
      ${air}
      void main() {
        vec3 dir = normalize(vRay);
        vec3 color = panorama(dir);
        gl_FragColor = vec4(mix(uFog, color, smoothstep(-0.36, -0.065, dir.y)), 1.);
        ${outputColor}
      }
    `,
  }))
  sky.renderOrder = 5
  sky.frustumCulled = false
  scene.add(sky)
  return { stage, camera, scene, maps, uniforms, lowPower, load, sunlight, generated: [], scenery: new Scenery() }
}

// 远景保留实拍的天光和峰线，近景按视线长度和逆光强度衰减。
export const air = /* glsl */`
  uniform sampler2D uPanorama;
  uniform vec3 uSun;
  uniform vec3 uFog;
  uniform float uRange;
  uniform float uTime;
  vec3 panorama(vec3 d) {
    float angle = atan(d.x, -d.z) - atan(uSun.x, -uSun.z);
    float v = 0.2 + asin(clamp(d.y, -1., 1.)) * 0.509296;
    vec3 sky = texture2D(uPanorama, vec2(0.598 + angle * 0.159155, max(0.001, v))).rgb;
    float sun = max(0., dot(uSun, d));
    return sky * 1.16 + vec3(1.0, 0.76, 0.47) * (0.22 * pow(sun, 22.) + 1.45 * pow(sun, 680.));
  }
  vec3 mist(vec3 color, vec3 point) {
    vec3 ray = point - cameraPosition;
    float facing = max(0., dot(normalize(ray), uSun));
    float fog = 1. - exp(-1.9 * dot(ray, ray) / (uRange * uRange));
    return mix(color, uFog + vec3(0.48, 0.28, 0.15) * pow(facing, 9.), fog);
  }
`

// 水面折射后的日光沿同一方向投到潜水服和水底。入射深度和回到镜头的水程分别吸收红光。
export const waterLight = /* glsl */`
  uniform sampler2D uWater;
  vec3 belowSurface(vec3 color, vec3 point, vec3 normal) {
    vec3 light = -refract(-uSun,vec3(0.,1.,0.),.75);
    float depth = max(0.,-.13-point.y);
    vec2 p = (point.xz+light.xz*depth/light.y)*.135;
    vec3 a = texture2D(uWater,p+uTime*vec2(.067,.024)).rgb;
    vec3 b = texture2D(uWater,1.44*p+.17*a.rg-uTime*vec2(.031,.047)).rgb;
    float line = abs(a.r+b.g-1.)+.39*abs(a.g+b.r-1.);
    float caustic = (1.-smoothstep(.016,.14,line))*(.28+.72*a.b);
    float facing = max(dot(normal,light),0.);
    vec3 illumination = exp(-vec3(.254,.061,.037)*depth);
    color *= illumination*(vec3(.63,.85,.91)+facing*(.33+1.56*caustic));
    color += vec3(.024,.21,.23)*illumination*caustic*(.15+facing);
    float path = distance(point,cameraPosition)*depth/max(.01,depth+max(0.,cameraPosition.y+.13));
    vec3 scatter = mix(vec3(.008,.177,.192),vec3(.001,.025,.066),smoothstep(0.,18.,depth));
    return mix(scatter,color,exp(-vec3(.175,.079,.063)*path));
  }
`

export function patch(cols: number, rows: number, point: (p: THREE.Vector3, col: number, row: number) => void) {
  const { position, geometry } = grid(cols, rows)
  const p = new THREE.Vector3()
  for (let row = 0; row <= rows; row++) {
    for (let col = 0; col <= cols; col++) {
      point(p, col, row)
      position.setXYZ(row * (cols + 1) + col, p.x, p.y, p.z)
    }
  }
  geometry.computeVertexNormals()
  return geometry
}

export function mesh<G extends THREE.BufferGeometry, M extends THREE.Material>(
  scene: THREE.Object3D, geometry: G, material: M, name = '',
) {
  const object = new THREE.Mesh(geometry, material)
  object.name = name
  scene.add(object)
  return object
}

// 多尺度连续噪声只在构造静态地形时取样，法线和纹理由 GPU 随视角计算。
export function noise(x: number, z: number) {
  const a = Math.floor(x)
  const b = Math.floor(z)
  let u = x - a
  let v = z - b
  u *= u * (3 - 2 * u)
  v *= v * (3 - 2 * v)
  const i = a + b * 547
  return (hash(i) * (1 - u) + hash(i + 1) * u) * (1 - v) +
    (hash(i + 547) * (1 - u) + hash(i + 548) * u) * v
}

export function crags(x: number, z: number) {
  return noise(x, z) * 0.55 + noise(x * 2.25, z * 2.25) * 0.26 +
    noise(x * 4.93, z * 4.93) * 0.13 + noise(x * 9.68, z * 9.68) * 0.06
}

// 地表与草叶共用同一套世界坐标。高空的低分辨率 mip 层也不能把边缘颜色带到林外。
export const palmShadow = /* glsl */`
  uniform sampler2D uPalms;
  uniform vec3 uPalmMap;
  float palmShade(vec2 point) {
    vec2 uv = (point-uPalmMap.xy)*uPalmMap.z;
    float edge = max(abs(uv.x),abs(uv.y));
    return texture2D(uPalms,.5+uv).r*(1.-smoothstep(.475,.5,edge));
  }
`

type Finish = 'alpine' | 'snow' | 'limestone' | 'cave' | 'island' | 'atoll' | 'wet'

export function bedrock(ctx: SetPiece, finish: Finish, scale = 9, terrainShadow = false) {
  const climbing = ctx.stage === 6 && finish === 'limestone'
  return new THREE.ShaderMaterial({
    vertexColors: climbing,
    uniforms: { ...ctx.uniforms, uScale: { value: 1 / scale } },
    defines: { [finish.toUpperCase()]: 1, ...(terrainShadow ? { TERRAIN_SHADOW: 1 } : {}),
      ...(finish==='atoll' || (ctx.stage===2 && finish==='limestone') ? { LANDING: 1 } : {}),
      ...(climbing ? { CLIMB: 1 } : {}) },
    side: THREE.DoubleSide,
    vertexShader: /* glsl */`
      varying vec3 vPoint;
      varying vec3 vN;
      #ifdef CLIMB
        varying vec3 vRock;
      #endif
      #ifdef TERRAIN_SHADOW
        attribute float sunExposure;
        varying float vSun;
      #endif
      void main() {
        #ifdef CLIMB
          vRock = color;
        #endif
        #ifdef TERRAIN_SHADOW
          vSun = sunExposure;
        #endif
        vec4 p = vec4(position, 1.);
        vec3 n = normal;
        #ifdef USE_INSTANCING
          p = instanceMatrix * p;
          mat3 m = mat3(instanceMatrix);
          n = m * (n / vec3(dot(m[0],m[0]),dot(m[1],m[1]),dot(m[2],m[2])));
        #endif
        vPoint = (modelMatrix * p).xyz;
        vN = normalize(mat3(modelMatrix) * n);
        gl_Position = projectionMatrix * viewMatrix * vec4(vPoint, 1.);
      }
    `,
    fragmentShader: /* glsl */`
      varying vec3 vPoint;
      varying vec3 vN;
      uniform sampler2D uStone;
      uniform sampler2D uFine;
      uniform sampler2D uPowder;
      #ifdef CAVE
        uniform sampler2D uWater;
      #endif
      uniform float uScale;
      #ifdef TERRAIN_SHADOW
        varying float vSun;
      #endif
      #ifdef CLIMB
        uniform vec3 uLeft;
        uniform vec3 uRight;
        varying vec3 vRock;
      #endif
      #ifdef LANDING
        uniform vec3 uTarget;
        uniform vec3 uFeet;
        uniform float uSpotRadius;
      #endif
      #if defined(CLIMB) || defined(SNOW) || defined(LANDING) || (defined(ALPINE) && defined(TERRAIN_SHADOW))
        ${castShadow}
      #endif
      #ifdef SNOW
        ${trackShader}
      #endif
      #ifdef ATOLL
        uniform sampler2D uForest;
        ${palmShadow}
      #endif
      ${air}
      #ifdef WET
        ${waterLight}
      #endif
      void main() {
        vec3 ray = vPoint - cameraPosition;
        vec3 n = normalize(vN) * (gl_FrontFacing ? 1. : -1.);
        vec3 w = n * n;
        w *= w;
        w /= max(dot(w, vec3(1.)), 0.001);
        vec3 p = vPoint * uScale;
        p.y += 0.12 * p.x - 0.17 * p.z;
        #ifdef CAVE
          // 岩层缓慢错位，避免竖井里整面石纹按相同高度重复。
          vec2 seam = vec2(vPoint.x+.47*vPoint.z,vPoint.y);
          vec3 bedding = texture2D(uFine,seam*vec2(.012,.023)).rgb;
          p.y += .32*bedding.b+.13*sin(vPoint.x*.25+vPoint.y*.11);
          p.xz += .12*bedding.rg;
        #endif
        vec3 x = texture2D(uStone, p.zy).rgb - vec3(.5,.5,0.);
        vec3 y = texture2D(uStone, p.xz).rgb - vec3(.5,.5,0.);
        vec3 z = texture2D(uStone, p.xy).rgb - vec3(.5,.5,0.);
        vec3 strata = x*w.x + y*w.y + z*w.z;
        vec3 micro = texture2D(uFine, vec2(p.z + p.x * 0.72, p.y - p.x * 0.32) * 3.9).rgb;
        vec3 bump = vec3(0., x.g, x.r)*w.x + vec3(y.r,0.,y.g)*w.y + vec3(z.r,z.g,0.)*w.z;
        float grain = strata.b * (0.64 + 0.74 * micro.b);
        float ledge = n.y;
        vec3 base = mix(vec3(.022,.028,.032),vec3(.49,.39,.27),grain*grain);
        #ifdef CLIMB
          // 近处的石粒与斜向层理沿各自的投影方向扰动法线，和岩缝共用采样。
          vec3 pores = texture2D(uFine,vec2(p.x+.47*p.z,p.y-.62*p.z)*18.).rgb;
          vec2 joint = vec2(vPoint.x+.31*vPoint.y,vPoint.y+.15*vPoint.x);
          vec3 seam = texture2D(uStone,joint*vec2(.31,1.05)+.012*micro.xy).rgb;
          float nearRock = 1.-smoothstep(1.7,4.8,length(ray));
          vec2 grit = (pores.rg-.5)*(.44*nearRock);
          bump += vec3(grit.x+.12*grit.y,grit.y,.47*grit.x-.79*grit.y);
          bump.xy += .36*(seam.rg-.5);
        #endif
        vec3 normal = normalize(n + 1.25 * (bump - n * dot(bump, n)));
        float cover = 0.;
        float light = 1.;
        float wet = 0.;
        #if defined(ALPINE) || defined(SNOW)
          cover = smoothstep(.33,.76,ledge + 0.5*(micro.b-.5) + 0.5*(grain-.5));
          #ifdef SNOW
            vec3 s = texture2D(uPowder, vPoint.xz * .29).rgb;
            cover = smoothstep(.08,.58,ledge + 0.36*(grain-.5));
            vec3 glitter = normalize(n + vec3(s.x-.5, 0., s.y-.5)*.55);
            vec2 snowUv = vec2(vPoint.x-.24*vPoint.z,vPoint.z);
            vec3 drift = texture2D(uPowder,snowUv*vec2(.132,.033)+s.rg*.043).rgb;
            float dune = sin(4.2*snowUv.x+2.3*drift.r+.31*vPoint.z);
            glitter.x += .064*dune*(.38+drift.g);
            normal = normalize(mix(normal,glitter,cover));
            base = mix(base,mix(vec3(.21,.31,.43),vec3(.68,.77,.86),s.b),cover);
            base *= .81+.19*drift.b+.052*dune;
            float crystal = smoothstep(.78,.94,s.x)*smoothstep(.55,.88,drift.g);
            base += vec3(1.,1.12,1.33)*crystal*(1.-smoothstep(4.,19.,length(ray)));
            float lip = iceRim(-vPoint.z+.21*(grain-.5));
            base = mix(base,vec3(.12,.41,.58)*(.71+.49*grain),lip*(.55+.33*micro.b));
            carve(base,normal,grain);
            float shade = snowShadow(vPoint);
            light = (.65+.35*smoothstep(.15,.72,texture2D(uFine,vPoint.xz*.015).b))*(1.-.9*shade);
            base *= 1.-.1*shade;
          #else
            float seam = vPoint.y+.21*vPoint.x-.11*vPoint.z;
            float band = texture2D(uFine,vec2(vPoint.x+.73*vPoint.z,seam)*vec2(.013,.092)).b;
            float split = smoothstep(.28,.64,band+.21*(grain-.5));
            base *= mix(vec3(.39,.46,.56),vec3(1.15,1.03,.92),split);
            cover *= smoothstep(.19,.64,band+.32*ledge);
            base = mix(base,vec3(.67,.83,.94)*(.7+.5*micro.b),cover);
          #endif
        #elif defined(CAVE)
          float shaft = smoothstep(.18,.85,bedding.b+.26*ledge+.19*micro.b);
          float calcite = texture2D(uFine,seam*vec2(.19,.016)+.062*bedding.rg).b;
          float seep = smoothstep(.34,.68,calcite+.12*micro.b);
          float strataLight = .79+.21*sin(53.*p.y+4.3*grain);
          vec2 channel = vec2(dot(vPoint.xz,vec2(.68,-.73)),vPoint.y);
          vec3 flutes = texture2D(uFine,channel*vec2(.74,.043)+.057*bedding.gr).rgb;
          float groove = smoothstep(.42,.75,flutes.b+.15*micro.b);
          float drips = texture2D(uWater,channel*vec2(.41,.081)+vec2(.0,.12*uTime)+.04*flutes.rg).b;
          vec3 side = normalize(vec3(n.z,.01,-n.x));
          normal = normalize(normal+side*(flutes.r-.5)*(.44+seep));
          float opening = dot(vPoint,vec3(.81,.58,-.44));
          float spill = pow(max(0.,sin(.127*opening+.92*bedding.r)),12.);
          strataLight *= .66+.34*groove;
          seep = max(seep,groove*drips);
          light = .21+1.57*shaft*(.22+.78*smoothstep(30.,430.,vPoint.y));
          light *= .66+.62*spill+.28*groove;
          wet = .22+.78*seep;
          base *= strataLight;
          base = mix(base,vec3(.29,.225,.165)*grain,.67*seep);
          base = mix(base,vec3(.027,.083,.029)*grain,smoothstep(.42,.87,ledge));
        #elif defined(ISLAND) || defined(ATOLL)
          float fleck = texture2D(uFine,vPoint.xz*.061+micro.rg*.073).b;
          float soil = vPoint.y+2.7*(grain-.5)+2.*(fleck-.5);
          float forest = smoothstep(-1.7,3.5,soil) * smoothstep(.53,.88,ledge);
          vec3 understory = mix(vec3(.011,.031,.015),vec3(.09,.163,.037),fleck*grain*1.54);
          base = mix(base,understory,forest);
          float beach = (1.-smoothstep(-2.,.72,soil))*smoothstep(.78,.97,ledge);
          wet = 1.-smoothstep(-4.,-2.65,soil);
          base = mix(base,vec3(.68,.53,.32)*(.65+.63*grain),beach);
          #ifdef ATOLL
            vec2 lawn = vPoint.xz-uTarget.xy;
            float meadow = 1.-smoothstep(18.,45.,length(lawn) + 7.*(grain-.5));
            float blade = texture2D(uFine,lawn*1.34).b;
            float dry = smoothstep(.19,.77,texture2D(uStone,lawn*.061).b);
            vec3 grass = mix(vec3(.043,.091,.022),vec3(.34,.39,.112),.53*micro.b+.25*grain+.36*blade);
            grass = mix(grass,vec3(.38,.283,.088)*(.58+.81*blade),.35*dry);
            base = mix(base,grass,meadow);
            float canopy = texture2D(uForest,.5+vPoint.xz/1152.).r;
            canopy = max(canopy,palmShade(vPoint.xz));
            light *= 1.-.93*canopy;
            base *= 1.-.4*canopy;
          #endif
        #elif defined(LIMESTONE)
          base = mix(vec3(.039,.029,.025),vec3(.68,.435,.23),grain*grain);
          base *= .8 + .32*micro.b;
          light *= .53 + .47 * smoothstep(-.12,.35,normal.z + .37*normal.y);
        #else
          wet = 1.-smoothstep(.3,6.,vPoint.y);
          base = mix(base,vec3(.04,.092,.032)*grain, smoothstep(.29,.87,ledge));
        #endif
        #if defined(CAVE)
          base *= vec3(1.56,1.83,1.86);
        #endif
        #if defined(LIMESTONE)
          base *= 1.32;
        #endif
        vec3 reflected = reflect(normalize(ray),normal);
        #ifdef TERRAIN_SHADOW
          light *= vSun;
        #endif
        float flash = pow(max(0.,dot(reflected,uSun)),62.);
        float sun = max(0., dot(normal,uSun));
        vec3 ambient = vec3(.30,.43,.59)*(.64+.36*normal.y)*(.51+.49*light);
        vec3 direct = vec3(1.67,1.37,1.09)*sun*light;
        #ifdef LIMESTONE
          direct += vec3(1.21,.88,.66) * max(0.,dot(normal,normalize(vec3(-1.,.65,.5)))) * light;
        #endif
        #ifdef LANDING
          #ifdef LIMESTONE
            float edge = smoothstep(7.4,9.8,length(vPoint.xz-uTarget.xy)+.48*micro.b);
            wet = max(edge,.18*(1.-smoothstep(.19,.36,micro.b)));
            base = mix(base,vec3(.07,.105,.096)*grain,.71*edge);
          #endif
          vec2 target = (vPoint.xz-uTarget.xy)/uTarget.z;
          float radial = length(target);
          float aa = max(.001,fwidth(radial));
          float weather = clamp(.9+.54*(micro.b-.5)+.38*(grain-.5),.35,1.);
          float stripe = step(.5,fract(atan(target.x,target.y)*1.91));
          float ring = 1.-smoothstep(.036,.036+aa,abs(radial-.96));
          float bull = 1.-smoothstep(.012,.012+aa,abs(radial-.228));
          float mark = uSpotRadius/uTarget.z;
          float dotMark = 1.-smoothstep(mark-aa*.5,mark+aa*.5,radial);
          float near = 1.-smoothstep(30.,53.,length(ray));
          vec3 paint = mix(vec3(1.,.095,.003),vec3(1.,.97,.89),stripe*ring);
          paint = mix(paint,vec3(1.,.47,.024),max(bull,dotMark));
          paint = mix(paint,vec3(.97,.91,.72),1.-smoothstep(.023,.023+aa*uTarget.z,abs(radial-mark)*uTarget.z));
          base = mix(base,paint,near*weather*max(max(ring,bull),dotMark));
          vec2 foot = vPoint.xz-uFeet.xz;
          float sole = length((vec2(abs(foot.x),foot.y)-vec2(.13,-.12))*vec2(1.,.61));
          ambient *= 1.-.79*(1.-smoothstep(.043,.25,sole))*(1.-smoothstep(.91,1.36,uFeet.y));
        #endif
        #if defined(CLIMB) || defined(SNOW) || defined(LANDING) || (defined(ALPINE) && defined(TERRAIN_SHADOW))
          float athlete = athleteShade(vPoint);
          direct *= 1.-.88*athlete;
          flash *= 1.-athlete;
          ambient *= 1.-.16*athlete;
        #endif
        #ifdef CLIMB
          float crack = 1.-smoothstep(.08,.32,seam.b+.21*(pores.b-.5));
          vec3 patches = texture2D(uFine,joint*.38+.023*pores.rg).rgb;
          float lichen = smoothstep(.58,.79,patches.b+.23*(pores.b-.5)+.14*ledge);
          base = mix(base,vec3(.125,.126,.055)*(.58+pores.b),.62*lichen);
          base *= mix(vec3(.74,.83,.96),vec3(1.09,1.02,.92),smoothstep(.22,.74,seam.b));
          base *= (1.-.68*crack)*(.76+.42*pores.b);
          // 近处留下四道断续的粉印，低于像素分辨率后合回一整片磨痕。
          float gold = step(.5,vRock.b);
          float across = vRock.b-gold;
          float fingers = abs(fract(across/.022+.27*(pores.r-.5))-.5);
          float detail = (1.-smoothstep(.038,.056,abs(across)))*(1.-smoothstep(.002,.009,fwidth(across)));
          float printMask = 1.-.51*detail*smoothstep(.19,.48,fingers);
          float smear = smoothstep(.12,.82,vRock.g*printMask+.65*(pores.b-.5)+.34*(micro.b-.5));
          vec3 chalk = mix(vec3(.9,.85,.76),vec3(1.6,.86,.03),gold);
          base = mix(base,chalk,.9*smear*smoothstep(0.,.21,vRock.g));
          direct *= vRock.r;
          ambient *= .47+.53*vRock.r;
          float contact = min(length(vPoint-uLeft),length(vPoint-uRight));
          direct *= .24+.76*smoothstep(.044,.155,contact);
          ambient *= .38+.62*smoothstep(.025,.104,contact);
        #endif
        #ifdef CAVE
          direct += vec3(.34,.48,.5) * max(0.,normal.y) * light;
          // 池底反光只照亮近水处，湿痕在暗部保留小面积的高光。
          float pool = 1.-smoothstep(-.4,8.5,vPoint.y);
          float wave = texture2D(uWater,seam*.13+vec2(.01,.045)*uTime).b;
          float reflection = 1.-smoothstep(.014,.12,abs(wave-.5+.12*bedding.r));
          ambient += vec3(.024,.42,.35)*pool*(.76+reflection)*(.91-.35*normal.y);
          ambient += vec3(.28,.52,.61)*spill*shaft;
          flash += .39*groove*seep*smoothstep(.58,.88,drips)*smoothstep(.15,.73,reflected.y);
        #endif
        vec3 color = base * (ambient + direct) * (1.-.56*wet);
        color += vec3(1.,.81,.59)*flash*light*(.08+.84*wet+.22*cover);
        color += wet * vec3(.025,.064,.068)*smoothstep(-.1,.68,reflected.y);
        #ifdef WET
          if (vPoint.y<-.13) color = belowSurface(base*(.61+1.2*grain),vPoint,normal);
          else color = mist(color,vPoint);
        #else
          color = mist(color,vPoint);
        #endif
        gl_FragColor = vec4(color,1.);
        ${outputColor}
      }
    `,
  })
}

export function boulders(ctx: SetPiece, count: number, material: THREE.Material,
  place: (object: THREE.Object3D, index: number) => void, range = Infinity) {
  const geometry = new THREE.IcosahedronGeometry(1, 1)
  const pos = geometry.getAttribute('position')
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i)
    const f = .86 + .28 * noise(x * 4 + z, y * 5 - x)
    pos.setXYZ(i, x * f + .11 * y, Math.min(y * f, .77 + .13 * x), z * f)
  }
  geometry.computeVertexNormals()
  const stones = new THREE.InstancedMesh(geometry, material, count)
  const o = new THREE.Object3D()
  for (let i = 0; i < count; i++) {
    o.rotation.set(hash(i) * 0.7, hash(i + 95) * 6, hash(i + 71) * 0.44)
    place(o, i)
    o.updateMatrix()
    stones.setMatrixAt(i, o.matrix)
  }
  ctx.scene.add(stones)
  ctx.scenery.include(stones,0,range)
  return stones
}
