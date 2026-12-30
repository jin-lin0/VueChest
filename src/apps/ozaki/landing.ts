import * as THREE from 'three'
import { vapor } from './atmosphere'
import { waterfall } from './cascade'
import { hash, outputColor } from './environment'
import { air, bedrock, boulders, mesh, palmShadow, patch, type SetPiece } from './outdoors'
import { heelTarget, landings, shaftRadius, shaftX, shaftY, stages } from './routes'
import { castShadow } from './shadow'

// 落点周围的草簇一次提交。根部固定，风和下洗气流只弯曲叶尖。
export function meadow(ctx: SetPiece) {
  const target = landings[1]
  const count = ctx.lowPower ? 2000 : 4600
  const reach = ctx.lowPower ? 13 : 18
  const clump = new THREE.BufferGeometry()
  const positions: number[] = []
  for (let i=0; i<8; i++) {
    const a = 2.4*i, x = Math.cos(a), z = Math.sin(a)
    const r = .13*hash(i+91), h = .054+.105*hash(i+37)
    const w = .009+.011*hash(i+61)
    positions.push(x*r-z*w,-.006,z*r+x*w, x*r+z*w,-.006,z*r-x*w, x*(r+.06),h,z*(r+.06))
  }
  clump.setAttribute('position',new THREE.Float32BufferAttribute(positions,3))
  const grass = new THREE.InstancedMesh(clump,new THREE.ShaderMaterial({
    uniforms: { ...ctx.uniforms, uReach: { value: reach } }, side: THREE.DoubleSide,
    vertexShader: /* glsl */`
      uniform float uTime;
      uniform vec3 uFeet;
      uniform vec2 uGrassWind;
      uniform float uReach;
      ${palmShadow}
      varying vec3 vColor;
      varying vec3 vPoint;
      void main(){
        vec3 root = instanceMatrix[3].xyz;
        vec3 p = (instanceMatrix*vec4(position,1.)).xyz;
        float leaf = max(0.,position.y);
        float band = sin(dot(root.xz,vec2(.85,1.72))+uTime*2.7);
        float gust = sin(dot(root.xz,vec2(2.8,-3.1))+uTime*3.5);
        vec2 delta = root.xz-uFeet.xz;
        float wind = (1.-smoothstep(.6,3.,length(delta)))*(1.-smoothstep(.6,4.4,uFeet.y));
        float growth = 1.-smoothstep(.58*uReach,uReach,distance(root,cameraPosition));
        p.xz += growth*leaf*(uGrassWind*(.33+.25*band)+vec2(.13*gust,.0)+delta*wind*.59);
        // 根部留在地表下，远处先收短叶尖，再由视锥裁剪剔除整簇。
        p.y = mix(-.006,p.y*(1.-.88*wind),growth);
        vPoint = p;
        float shade = palmShade(root.xz);
        vec3 tip = mix(vec3(.21,.39,.089),vec3(.52,.44,.148),.53+.33*band+.14*gust);
        vColor = mix(vec3(.031,.054,.009),tip,leaf*5.9)*(.96+.16*gust);
        vColor *= mix(vec3(1.),vec3(.27,.39,.48),shade);
        gl_Position = projectionMatrix*viewMatrix*vec4(p,1.);
      }
    `,
    fragmentShader: /* glsl */`
      varying vec3 vColor;
      varying vec3 vPoint;
      ${castShadow}
      void main() {
        vec3 light = mix(vec3(1.),vec3(.29,.42,.56),athleteShade(vPoint));
        gl_FragColor = vec4(vColor*light,1.);
        ${outputColor}
      }
    `,
  }),count)
  const tuft = new THREE.Object3D()
  for (let i=0;i<count;i++) {
    const a = hash(i+305)*Math.PI*2, r = 17*hash(i+121)**.74
    tuft.position.set(target.x+r*Math.cos(a),0,-target.y+r*Math.sin(a))
    const paint = Math.abs(r/target.radius-.96)<.044 || Math.abs(r/target.radius-.228)<.018
    tuft.scale.setScalar((.45+hash(i+67))*(r<heelTarget.radius+.11 ? .035 : paint || r<1 ? .29 : 1))
    tuft.rotation.y = hash(i+728)*Math.PI*2
    tuft.updateMatrix()
    grass.setMatrixAt(i,tuft.matrix)
  }
  grass.name = 'meadow'
  ctx.scene.add(grass)
  ctx.scenery.include(grass,.33,reach)
  return grass
}

// 从渗水层沿洞壁法向抛出。按实际落差求飞行时间，水潭涟漪和飞沫共用入水点。
function spring(ctx: SetPiece, angle: number, height: number, width: number) {
  const d = stages[2].length-height
  const drop = height+.61
  const travel = 3.4*Math.sqrt(2*drop/9.81)
  const impact = new THREE.Vector2()
  const sheet = patch(16,40,(p,i,j) => {
    const t = j/40
    const a = angle+width*(i/16-.5)
    const r = shaftRadius(d,a)+.18-t*(travel+.36*Math.sin(i*.71))
    p.set(shaftX(d)+r*Math.cos(a),height-t*t*drop,-shaftY(d)-r*Math.sin(a))
    if (i===8 && j===40) impact.set(p.x,p.z)
  })
  waterfall(ctx,sheet,16,40,drop)
  vapor(ctx,ctx.lowPower ? 8 : 16,.28,0x95d6de,(i,p,size) => {
    const a = hash(i+8)*Math.PI*2
    p.set(impact.x+1.6*Math.cos(a),-.3+2.1*hash(i+6),impact.y+1.6*Math.sin(a))
    size.set(2+hash(i+1)*4,2+hash(i+13)*2)
  })
  return impact
}

// 洞底保持靶区平整。岩层、水边的回流和水面用同一条不规则岸线。
export function grotto(ctx: SetPiece) {
  const {scene} = ctx
  ctx.uniforms.uFalls = { value:[spring(ctx,.63,42,.144),spring(ctx,4.28,32,.093)] }
  const target = landings[2]
  const shoreline = (a: number) => 10.4+.92*Math.sin(3*a)+.51*Math.cos(7*a)+.46*Math.sin(13*a)+.28*Math.cos(25*a)
  const stone = bedrock(ctx,'limestone',4)
  const shelf = patch(144,16,(p,i,j) => {
    const a = i*Math.PI/72, edge = shoreline(a)
    const t = j/16
    const r = 7.44+(edge-7.44)*t
    const h = t*(.28*Math.sin(a*11+t*5)+.17*Math.sin(a*34-t*8))-.61*t**5
    p.set(r*Math.cos(a),h*(1-t**6)-.61*t**6,r*Math.sin(a))
  })
  const rim = mesh(scene,shelf,stone,'shelf')
  rim.position.set(target.x,0,-target.y)
  const pad = mesh(scene,new THREE.CircleGeometry(7.44,144),stone,'touchdown')
  pad.rotation.x = -Math.PI/2
  pad.position.copy(rim.position)
  const pool = patch(144,12,(p,i,j) => {
    const a = i*Math.PI/72
    const r = shoreline(a) + j*.49 + j*j*.18
    p.set(r*Math.cos(a),-.61,r*Math.sin(a))
  })
  const bank = new THREE.BufferAttribute(new Float32Array(145*13),1)
  for (let j=0;j<=12;j++) for (let i=0;i<=144;i++) bank.setX(145*j+i,j*.49+j*j*.18)
  pool.setAttribute('bank',bank)
  const water = mesh(scene,pool,new THREE.ShaderMaterial({
    uniforms: ctx.uniforms,
    vertexShader: /* glsl */`
      attribute float bank;
      varying float vBank;
      varying vec3 vPoint;
      void main() {
        vPoint = (modelMatrix*vec4(position,1.)).xyz;
        vBank = bank;
        gl_Position = projectionMatrix*viewMatrix*vec4(vPoint,1.);
      }
    `,
    fragmentShader: /* glsl */`
      uniform sampler2D uWater;
      uniform vec2 uFalls[2];
      varying float vBank;
      varying vec3 vPoint;
      ${air}
      void main(){
        vec3 a = texture2D(uWater,vPoint.xz*.11+uTime*vec2(.028,.016)).rgb;
        vec3 b = texture2D(uWater,vPoint.zx*.28-uTime*vec2(.037,.064)).rgb;
        vec2 rain = vPoint.xz-uFalls[0];
        vec2 spray = vPoint.xz-uFalls[1];
        vec2 delta = dot(rain,rain)<dot(spray,spray) ? rain : spray;
        float d = length(delta);
        float ripples = cos(5.6*d-7.3*uTime+1.8*b.b)*exp(-.3*d);
        vec2 normal = a.xy+b.yx-1.+delta/max(.1,d)*ripples;
        vec3 n = normalize(vec3(normal.x,2.6,normal.y));
        vec3 ray = normalize(vPoint-cameraPosition);
        float glint = max(0.,dot(reflect(ray,n),uSun));
        float shallow = exp(-.26*vBank);
        vec3 base = mix(vec3(.003,.027,.056),vec3(.022,.42,.37),shallow*(.58+.46*a.b));
        float caustic = 1.-smoothstep(.016,.093,abs(a.b-b.b));
        base += vec3(.056,.32,.24)*caustic*shallow;
        float wash = .34+.21*sin(uTime*3.4+vPoint.x)+.39*a.b;
        float foam = (1.-smoothstep(0.,wash,vBank))*smoothstep(.24,.74,b.b+.23*a.b);
        foam += (1.-smoothstep(.6,3.9,d+1.5*(b.b-.5)))*(.22+.65*a.b+.31*ripples);
        base += vec3(.64,.89,1.)*(foam+pow(glint,46.)+.23*pow(max(0.,1.+dot(ray,n)),3.));
        gl_FragColor = vec4(mist(base,vPoint),1.);
        ${outputColor}
      }
    `,
  }),'pool')
  water.position.copy(rim.position)
  boulders(ctx,81,stone,(o,i) => {
    const a = hash(i+32)*Math.PI*2
    const r = shoreline(a)+.18+hash(i+73)**2*8
    const s = Math.min(.25+hash(i+333)**3*1.24,(r-7.5)*.65)
    o.position.set(target.x+r*Math.cos(a),-.52,-target.y+r*Math.sin(a))
    o.scale.set(s,.59*s,1.18*s)
  })
}
