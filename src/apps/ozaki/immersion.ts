import * as THREE from 'three'
import { hash, outputColor } from './environment'
import type { RunPose } from './motion'
import { crags, mesh, patch, type SetPiece } from './outdoors'
import { landings } from './routes'

// 先沿入水方向减速，没过脚尖后再逐渐拉平。粒子按产生时的弧长留在身后。
const drag = .39, straight = 2.8, radius = 3.24
export function swimPath(p: THREE.Vector3, run: RunPose, t: number) {
  const distance = Math.log1p(drag*run.speed*t)/drag
  const turn = Math.max(0,distance-straight)/radius
  const drift = distance/Math.max(1,run.speed)
  p.set(run.drift*drift,-Math.min(distance,straight)-radius*Math.sin(turn),
    -run.vertical*drift-radius*(1-Math.cos(turn)))
  return turn
}

export function immersion(ctx: SetPiece, athlete: THREE.Group, stone: THREE.ShaderMaterial) {
  const { scene, camera, sunlight } = ctx
  const divisions = ctx.lowPower ? 58 : 94
  const floor = mesh(scene,patch(divisions,divisions,(p,i,j) => {
    const x = 46*(i/divisions-.5), z = 46*(.5-j/divisions)
    const ridge = crags(.24*x,.22*z)
    const radius = Math.hypot(x,z)+3.4*(ridge-.5)
    const shelf = THREE.MathUtils.smoothstep(radius,7,18)
    const ledge = Math.sin(2.7*radius+3*ridge)
    const y = -13.5+8.9*shelf+(ridge-.5)*(3.5+3*shelf)+.55*shelf*ledge
    p.set(x+landings[7].x,y,z-landings[7].y)
  }),stone,'basin-floor')
  const clock = { value: 0 }, impactSpeed = { value: 0 }
  const drift = new THREE.Vector2()
  const uniforms = { ...ctx.uniforms, uAge: clock, uImpact: impactSpeed, uSlip: { value: drift } }
  // 水面下从任意方向看向同一个折射窗口。波面扰动天光，向深水方向逐渐吸收暖色。
  const water = mesh(scene,new THREE.SphereGeometry(1,32,16),new THREE.ShaderMaterial({
    uniforms, side: THREE.BackSide, depthWrite: false,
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
      uniform float uTime;
      uniform sampler2D uWater;
      uniform vec3 uSun;
      uniform float uSurfaceDistance;
      void main(){
        vec3 d = normalize(vRay);
        if (uSurfaceDistance>0. && d.y>.0) discard;
        vec2 p = d.xz / max(.24,d.y) * .51;
        vec3 a = texture2D(uWater,p + uTime*vec2(.049,.021)).rgb;
        vec3 b = texture2D(uWater,p*2.7 - uTime*vec2(.032,.085)).rgb;
        vec3 n = normalize(d+vec3(a.r+b.g-1.,0.,a.g+b.r-1.)*.19);
        vec3 light = -refract(-uSun,vec3(0.,1.,0.),.75);
        float sun = max(0.,dot(n,light));
        float window = smoothstep(.62,.708,n.y);
        float scatter = pow(max(0.,dot(light,d)),3.);
        // 从太阳的折射方向投影波纹。相机下沉时，亮带向水面收束。
        vec2 q = d.xz-light.xz*d.y/light.y;
        vec2 uv = q/(.1+length(q));
        float band = texture2D(uWater,uv*.69+uTime*.037).b;
        float streaks = smoothstep(.22,.84,band)*scatter;
        vec3 body = mix(vec3(.001,.014,.035), vec3(.009,.179,.203),smoothstep(-.78,.86,d.y));
        body += vec3(.041,.29,.31)*(.51*scatter+.97*streaks);
        body += window*(.39+a.b*.65)*vec3(.13,.48,.52);
        body += vec3(.71,.91,.78)*(pow(sun,24.)*.53+pow(sun,182.)*2.45);
        gl_FragColor = vec4(body,1.);
        ${outputColor}
      }
    `,
  }),'underwater')
  water.frustumCulled = false
  water.renderOrder = 6
  const count = ctx.lowPower ? 500 : 1100
  const seeds = new THREE.BufferAttribute(new Float32Array(count*3),3)
  for (let i=0;i<count;i++) seeds.setXYZ(i,hash(i+17),hash(i+2127),hash(i+77))
  const bubbles = new THREE.Points(new THREE.BufferGeometry().setAttribute('position',seeds),
    new THREE.ShaderMaterial({
      uniforms, transparent:true, depthWrite:false,
      vertexShader: /* glsl */`
        uniform float uAge, uPixels, uImpact;
        uniform vec2 uSlip;
        uniform vec4 uSplash;
        varying vec2 vAlpha;
        void main(){
          // 每颗气泡都有固定的脱离时刻，入水瞬间的气泡最密集，之后沿游动轨迹上浮。
          float t = 1.48*position.y*position.y;
          float age = uAge-t;
          if (age<0.) {
            gl_Position = vec4(2.,2.,2.,1.);
            gl_PointSize = 1.;
            vAlpha = vec2(0.);
            return;
          }
          float distance = log(1.+${drag}*uImpact*t)/${drag};
          float curve = max(0.,distance-${straight})/${radius};
          float depth = min(distance,${straight})+${radius}*sin(curve);
          float angle = position.x*6.283 + age*(position.z-.5)*2.;
          float force = uSplash.w;
          float radius = .113+.198*position.z*force + (.22+.54*position.x)*age;
          vec3 p = vec3(cos(angle)*radius,min(-.03,.48-depth+age*(.34+position.z)),sin(angle)*radius);
          p.xz += uSlip*distance;
          p.z -= ${radius}*(1.-cos(curve));
          p.xz += .048*age*vec2(sin(7.*age+angle),cos(9.*age-angle));
          vec4 eye = modelViewMatrix*vec4(p,1.);
          float large = step(.86,position.z);
          float size = mix(.008+.052*position.z,.19+.39*age,large);
          vAlpha = vec2((1.-smoothstep(.83,2.,age))*smoothstep(-.05,.12,age)*min(1.,force+.18),large);
          gl_Position = projectionMatrix*eye;
          gl_PointSize = clamp(size*uPixels*projectionMatrix[1][1]/max(.1,-2.*eye.z),1.,112.);
        }
      `,
      fragmentShader: /* glsl */`
        varying vec2 vAlpha;
        void main(){
          vec2 uv = gl_PointCoord*2.-1.;
          float r = length(uv);
          float rim = smoothstep(.47,.86,r);
          float sparkle = max(0.,1.-3.1*length(uv+vec2(.35,.48)));
          float alpha = mix((.29+.57*rim+sparkle)*(1.-smoothstep(.79,1.,r)),
            .124*(1.-smoothstep(0.,1.,r)),vAlpha.y);
          gl_FragColor = vec4(vec3(.61,1.08,1.19)+sparkle,alpha*vAlpha.x);
          ${outputColor}
        }
      `,
    }))
  bubbles.name = 'entry-bubbles'
  bubbles.frustumCulled = false
  bubbles.renderOrder = -2
  scene.add(bubbles)

  // 同一个相机、骨架和光源。越过水面时只换可见层，水下无需再画整片海崖。
  const layer = 3
  athlete.traverse(o => o.layers.enable(layer))
  scene.traverse(o => { if (o instanceof THREE.Light) o.layers.enable(layer) })
  for (const object of [water,bubbles,floor]) object.layers.enable(layer)
  const sky = sunlight.color.clone()
  const blue = new THREE.Color(0x83f4ff)
  return (hit: THREE.Vector3,run: RunPose,t: number,level: number) => {
    const height = camera.position.y-level
    ctx.uniforms.uSurfaceDistance.value = height
    const under = t>0 && height < 0
    camera.layers.set(under ? layer : 0)
    // 先从水面上透过波纹看到水底，镜头越过波面后再停绘水上的地形。
    floor.visible = bubbles.visible = water.visible = t>0
    sunlight.color.copy(sky)
    if (t<=0) return
    sunlight.color.lerp(blue,.91*(1-THREE.MathUtils.smoothstep(height,-1.2,.35)))
    bubbles.position.copy(hit)
    drift.set(run.drift,-run.vertical).multiplyScalar(1/Math.max(1,run.speed))
    clock.value = t
    impactSpeed.value = run.speed
  }
}
