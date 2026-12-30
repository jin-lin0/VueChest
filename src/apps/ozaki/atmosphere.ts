import * as THREE from 'three'
import { hash, outputColor } from './environment'
import { air, type SetPiece } from './outdoors'
import { stages } from './routes'

// 用带深度测试的薄雾片构成体积不规则的云层。相机穿过时渐隐，远处仍保留山的轮廓。
export function vapor(ctx: SetPiece, count: number, opacity: number, color: number,
  position: (index: number, center: THREE.Vector3, size: THREE.Vector2) => void) {
  const material = new THREE.ShaderMaterial({
    uniforms: { ...ctx.uniforms, uColor: { value: new THREE.Color(color) }, uOpacity: { value: opacity } },
    transparent: true, depthWrite: false,
    vertexShader: /* glsl */`
      uniform float uTime;
      uniform float uRange;
      varying vec2 vUv;
      varying float vAlpha;
      varying vec2 vSeed;
      void main() {
        vUv = uv;
        vSeed = instanceMatrix[3].xz * .115;
        vec4 p = modelViewMatrix * instanceMatrix[3];
        vec2 scale = vec2(instanceMatrix[0].x, instanceMatrix[1].y);
        float range = -p.z;
        p.xy += position.xy * scale;
        p.x += sin(uTime*.17+vSeed.x)*.12*scale.x;
        vAlpha = smoothstep(0.,.22*scale.x,range) * (1.-smoothstep(.6,1.1,range/uRange));
        gl_Position = projectionMatrix * p;
      }
    `,
    fragmentShader: /* glsl */`
      uniform sampler2D uWater;
      uniform float uTime;
      uniform float uOpacity;
      uniform vec3 uColor;
      varying vec2 vUv;
      varying vec2 vSeed;
      varying float vAlpha;
      void main(){
        vec2 q = 2.*vUv-1.;
        vec2 uv = vUv + vSeed;
        float noise = .63 * texture2D(uWater,uv*.83+vec2(.012,-.022)*uTime).b
                    + .37 * texture2D(uWater,uv*2.31+vec2(-.036,-.011)*uTime).b;
        float fog = smoothstep(.04,.74,noise*1.63-dot(q,q)) * (1.-smoothstep(.35,1.,dot(q,q)));
        gl_FragColor = vec4(uColor * (.76 + .24*vUv.y + .26*noise), fog*uOpacity*vAlpha);
        ${outputColor}
      }
    `,
  })
  const layers = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), material, count)
  const p = new THREE.Vector3(), size = new THREE.Vector2(), matrix = new THREE.Matrix4()
  for (let i = 0; i < count; i++) {
    position(i, p, size)
    matrix.makeScale(size.x, size.y, 1).setPosition(p)
    layers.setMatrixAt(i, matrix)
  }
  layers.frustumCulled = false
  layers.renderOrder = 6
  ctx.scene.add(layers)
  return layers
}

export function airborne(ctx: SetPiece, type: 'snow' | 'rain' | 'dust') {
  const count = (type === 'snow' ? 1300 : 520) * (ctx.lowPower ? 0.5 : 1)
  const geometry = new THREE.BufferGeometry()
  const position = new THREE.BufferAttribute(new Float32Array(count * 3), 3)
  for (let i = 0; i < count; i++) position.setXYZ(i, hash(i), hash(i + 551), hash(i + 4559))
  geometry.setAttribute('position', position)
  const intensity = { value: 1 }
  const material = new THREE.ShaderMaterial({
    uniforms: { ...ctx.uniforms, uIntensity: intensity },
    transparent: true, depthWrite: false,
    defines: { [type.toUpperCase()]: 1 },
    vertexShader: /* glsl */`
      uniform float uPixels;
      uniform float uTime;
      uniform float uIntensity;
      varying float vAlpha;
      void main(){
        float s = position.x;
        float t = position.y;
        float r = position.z;
        // 在世界坐标中循环分布，镜头转动或侧滑时颗粒仍保持视差。
        vec3 fall = vec3(.75, -1.9, .25);
        float size = .009 + .033*s;
        float alpha = .84;
        #ifdef RAIN
          fall = vec3(.48,-13.,.24);
          size *= 1.6;
          alpha = .55;
        #endif
        #ifdef DUST
          fall = vec3(-.5, .17, -.08);
          size *= .6;
          alpha = .45;
        #endif
        vec3 relative = mod(position*30.+fall*uTime-cameraPosition+15.,30.)-15.;
        vec3 local = mat3(viewMatrix) * relative;
        alpha *= 1.-smoothstep(8.,15.,length(relative));
        vAlpha = alpha * uIntensity * smoothstep(.04,.8,-local.z);
        gl_PointSize = clamp(size*uPixels*projectionMatrix[1][1]/max(.35,-2.*local.z),1.,24.);
        gl_Position = projectionMatrix * vec4(local,1.);
      }
    `,
    fragmentShader: /* glsl */`
      varying float vAlpha;
      void main() {
        vec2 p = gl_PointCoord*2.-1.;
        #ifdef RAIN
          p.x *= 5.;
        #endif
        float fade = 1.-smoothstep(.08,1.,dot(p,p));
        gl_FragColor = vec4(.87, .94, 1., fade*vAlpha);
        ${outputColor}
      }
    `,
  })
  const points = new THREE.Points(geometry, material)
  points.frustumCulled = false
  points.renderOrder = 7
  points.name = type
  ctx.scene.add(points)
  return intensity
}

export function hoops(ctx: SetPiece, falling: boolean) {
  const { marks, length } = stages[ctx.stage]
  const material = new THREE.ShaderMaterial({
    uniforms: ctx.uniforms,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */`
      varying vec2 vUv;
      varying vec3 vPoint;
      varying vec3 vNormal;
      void main() {
        vUv = uv;
        vPoint = (instanceMatrix * vec4(position,1.)).xyz;
        vNormal = mat3(instanceMatrix) * normal;
        gl_Position = projectionMatrix * viewMatrix * vec4(vPoint,1.);
      }
    `,
    fragmentShader: /* glsl */`
      varying vec2 vUv;
      varying vec3 vPoint;
      varying vec3 vNormal;
      uniform sampler2D uFine;
      ${air}
      void main(){
        float segment = fract(vUv.x * 16.);
        float aa = min(.08,fwidth(vUv.x)*9.);
        float tape = smoothstep(.76-aa,.76+aa,segment)*(1.-smoothstep(.99-aa,1.,segment));
        vec3 paint = mix(vec3(1.9,.12,.009),vec3(1.14,1.06,.86),tape);
        float groove = min(abs(segment-.76),min(segment,1.-segment));
        paint *= .66+.34*smoothstep(.0,.012+aa,groove);
        vec3 weave = texture2D(uFine,vUv*vec2(96.,3.)).rgb;
        vec3 n = normalize(normalize(vNormal)+.12*(weave-.5));
        vec3 view = normalize(cameraPosition-vPoint);
        float flash = pow(max(0.,dot(reflect(-uSun,n),view)),32.);
        float glow = pow(max(0.,cos(vUv.x*12.566-uTime*3.)),9.);
        vec3 color = paint * (.54+.24*weave.b+.8*max(0.,dot(uSun,n))) + vec3(1.,.42,.058)*glow;
        color += flash*vec3(1.,.9,.76)*(.18+.68*tape);
        gl_FragColor = vec4(mist(color,vPoint),1.);
        ${outputColor}
      }
    `,
  })
  const rings = new THREE.InstancedMesh(new THREE.TorusGeometry(1.033,.033,8,96),material,marks.length)
  rings.name = 'course-rings'
  rings.frustumCulled = false
  rings.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  ctx.scene.add(rings)
  const objects = marks.map(({ at, x, y, radius }, i) => {
    const object = new THREE.Object3D()
    object.name = 'ring-' + i
    if (falling) {
      object.rotation.x = -Math.PI / 2
      object.position.set(x, length - at, -y)
    } else object.position.set(x, y, -at)
    object.scale.setScalar(radius)
    object.updateMatrix()
    object.matrixAutoUpdate = false
    rings.add(object)
    return object
  })
  let start = -1
  return (d: number) => {
    let first = 0
    while (first<marks.length && marks[first].at<=d-2) first++
    let end = first
    while (end<marks.length && marks[end].at<d+(falling ? 580 : 510)) end++
    if (start===first && rings.count===end-first) return
    start = first
    rings.count = end-first
    for (let i=first;i<end;i++) rings.setMatrixAt(i-first,objects[i].matrix)
    rings.instanceMatrix.needsUpdate = true
  }
}
