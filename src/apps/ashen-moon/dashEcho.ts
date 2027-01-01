import * as THREE from 'three'
import type { DuelEvent, Fighter } from './duel'
import type { FighterView } from './fighterView'
import { seeded } from './geometry'

const copies = 3
const spacing = 1.5
const lifetime = .29

// Stratify by triangle area so a row of rivets doesn't get more light than
// the breastplate. Keep barycentric coordinates for the deforming fabric.
function surfaceSamples(mesh: THREE.Mesh, count: number, rand: () => number) {
  const { index, attributes: { position } } = mesh.geometry
  const id = (i: number) => index ? index.getX(i) : i
  const areas = new Float32Array((index?.count ?? position.count)/3)
  const face = new THREE.Triangle()
  let area = 0
  for (let i=0;i<areas.length;i++) {
    face.a.fromBufferAttribute(position,id(i*3))
    face.b.fromBufferAttribute(position,id(i*3+1))
    face.c.fromBufferAttribute(position,id(i*3+2))
    areas[i] = area += face.getArea()
  }
  let i = 0
  const samples = Array.from({length: count},(_,j) => {
    const target = area*(j+rand())/count
    while (i<areas.length-1 && areas[i]<target) i++
    const u = Math.sqrt(rand()), v = rand()*u
    return { a:id(3*i), b:id(3*i+1), c:id(3*i+2), u:1-u, v }
  })
  return { mesh, position, samples }
}

export function dashEcho(actor: FighterView) {
  const rand = seeded(29773)
  const parts: ReturnType<typeof surfaceSamples>[] = []
  let size = 0
  actor.root.traverse(part => {
    if (!(part instanceof THREE.Mesh)) return
    const count = part===actor.trunk || part===actor.head ? 300 :
      part.geometry instanceof THREE.PlaneGeometry && part.material.defines.MANTLE ? 250 : 100
    parts.push(surfaceSamples(part,count,rand))
    size += count
  })

  const ages = new Float32Array(copies).fill(1)
  const geometry = new THREE.BufferGeometry()
  const points = new THREE.BufferAttribute(new Float32Array(copies*size*3),3).setUsage(THREE.DynamicDrawUsage)
  geometry.setAttribute('position',points)
  const material = new THREE.ShaderMaterial({
    transparent:true, depthWrite:false, blending:THREE.AdditiveBlending,
    uniforms:{ ages:{value:ages}, height:{value:1} },
    vertexShader:`
      uniform float ages[${copies}], height;
      varying vec3 light;
      void main() {
        float age=ages[gl_VertexID/${size}];
        float seed=fract(float(gl_VertexID)*.618034);
        float t=smoothstep(.08,.98,age);
        float swirl=seed*62.83+position.y*3.+t*4.;
        vec3 drift=vec3(cos(swirl)*.27,seed*.6-.09,sin(swirl)*.27);
        vec4 p=modelViewMatrix*vec4(position+t*t*drift,1.);
        float diameter=.024+.029*seed;
        gl_PointSize=clamp(diameter*height*projectionMatrix[1][1]*.5/max(.1,-p.z),1.,16.);
        float fade=1.-smoothstep(.04,.68+.32*seed,age);
        light=mix(vec3(.024,.44,1.),vec3(.64,.97,1.),pow(seed,5.))*fade;
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader:`
      varying vec3 light;
      void main() {
        vec2 p=gl_PointCoord*2.-1.;
        float r=dot(p,p);
        gl_FragColor=vec4(light,.53*exp(-3.7*r)*(1.-smoothstep(.72,1.,r)));
      }`,
  })
  const mesh = new THREE.Points(geometry,material)
  mesh.frustumCulled = mesh.visible = false
  mesh.onBeforeRender = renderer => {
    material.uniforms.height.value = renderer.getRenderTarget()?.height ?? renderer.domElement.height
  }

  const origin = new THREE.Vector2(), travel = new THREE.Vector2()
  const p = new THREE.Vector3(), corner = new THREE.Vector3()
  let next = 0, tracking = false
  function capture(slot: number, offset: number) {
    actor.root.updateWorldMatrix(true,true)
    let i = slot*size
    for (const {mesh,position,samples} of parts) {
      for (const {a,b,c,u,v} of samples) {
        p.fromBufferAttribute(position,a).multiplyScalar(u)
          .addScaledVector(corner.fromBufferAttribute(position,b),v)
          .addScaledVector(corner.fromBufferAttribute(position,c),1-u-v)
          .applyMatrix4(mesh.matrixWorld)
        points.setXYZ(i++,p.x-travel.x*offset,p.y,p.z-travel.y*offset)
      }
    }
    ages[slot] = 0
    points.needsUpdate = true
  }

  function clear() {
    tracking = mesh.visible = false
    next = 0
    ages.fill(1)
    geometry.setDrawRange(0,0)
  }

  function cast(event: DuelEvent) {
    clear()
    origin.set(event.x,event.z)
    tracking = true
  }

  function update(f: Fighter, dt: number, ending: boolean, enabled: boolean) {
    if (!tracking && !next) return
    if (!enabled || ending) return clear()
    for (let i=0;i<next;i++) ages[i]+=dt/lifetime
    if (f.move!=='dash') tracking = false
    if (tracking) {
      travel.set(f.x,f.z).sub(origin)
      const distance = travel.length()
      travel.normalize()
      // Never emit a stationary double. Measure real displacement, including
      // collisions with a nearby opponent and the edge of the terrace.
      while (next<copies && distance>=next*spacing+.95) {
        capture(next,distance-next*spacing)
        next++
      }
    }
    let first = 0
    while (first<next && ages[first]>=1) first++
    mesh.visible = first<next
    geometry.setDrawRange(first*size,(next-first)*size)
    if (!mesh.visible && !tracking) clear()
  }
  return {mesh,cast,update}
}
