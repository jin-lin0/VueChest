import * as THREE from 'three'
import { moonlight, shadowShader } from './moonlight'
import { impact, impactShader } from './impact'
import { armourShader, highlightShader } from './finish'
import { brocade } from './brocade'

export type Point = [number, number, number]
export type Ring = [y: number, width: number, depth: number, x?: number, z?: number]
export const TAU = Math.PI * 2
export const saturate = (v: number) => Math.max(0, Math.min(v, 1))
export function seeded(seed: number) {
  return () => (seed = seed * 16807 % 2147483647) / 2147483647
}

// Bake decorative details into the same mesh as the articulated part they belong to.
export class Carving {
  private positions: number[] = []
  private colors: number[] = []
  private solid: number[] = []
  private fine: number[] = []
  private indices = this.solid

  private vertex(p: Point, color: number) {
    this.colors.push((color>>16)&255,(color>>8)&255,color&255,color>>>24)
    return this.positions.push(...p)/3-1
  }

  // Keep a single draw range. Tiny fittings don't affect the silhouette of
  // the shadow, or resolve in the rippled reflection and lower quality tiers.
  ornament(build: () => void) {
    const previous = this.indices
    this.indices = this.fine
    build()
    this.indices = previous
  }

  tri(a: Point, b: Point, c: Point, color: number) {
    this.indices.push(this.vertex(a,color),this.vertex(b,color),this.vertex(c,color))
  }

  quad(a: Point, b: Point, c: Point, d: Point, color: number) {
    const i = this.vertex(a,color), j = this.vertex(b,color)
    const k = this.vertex(c,color), l = this.vertex(d,color)
    this.indices.push(i,j,k,i,k,l)
  }

  private cap(points: Point[], color: number) {
    const ids = points.map(p => this.vertex(p,color))
    for (let i=2;i<ids.length;i++) this.indices.push(ids[0],ids[i-1],ids[i])
  }

  // Join closed sections with shared normals. Leave the ends open for
  // bindings which disappear into another surface.
  wrap(rings: Point[][], color: number) {
    this.bands(rings.map(points => ({ points, color })))
  }

  // Smooth across dye changes without splitting the normal at every fold.
  bands(rings: { points: Point[], color: number }[], closed = true) {
    let previous: number[] = []
    for (const {points,color} of rings) {
      const next = points.map(p => this.vertex(p,color))
      const spans = closed ? previous.length : previous.length-1
      for (let i=0;i<spans;i++) {
        const j = (i+1)%previous.length
        this.indices.push(previous[i],previous[j],next[j],previous[i],next[j],next[i])
      }
      previous = next
    }
  }

  sweep(rings: Point[][], color: number) {
    this.wrap(rings,color)
    this.cap(rings[0].slice().reverse(),color)
    this.cap(rings[rings.length-1],color)
  }

  // Share normals around round sections, but split them at the lip of each
  // plate and along hard flutes. A pointed end has just one triangle per side.
  loft(rows: Ring[], color: number, sides = 16, start = 0, end = TAU, flute = 0) {
    function vertex([y, w, d, x = 0, z = 0]: Ring, i: number): Point {
      const t = start + (end - start) * i / sides
      const scale = i % 2 ? 1 - flute : 1
      return [x + w * Math.sin(t) * scale, y, z + d * Math.cos(t) * scale]
    }
    const round = sides >= 12 && flute < .04
    const closed = Math.abs(end-start-TAU)<1e-6
    for (let j = 1; j < rows.length; j++) {
      const lo = rows[j - 1], hi = rows[j]
      const bottom = !lo[1] && !lo[2], top = !hi[1] && !hi[2]
      let a = 0, d = 0, firstA = 0, firstD = 0
      for (let i = 0; i < sides; i++) {
        if (!i || !round) {
          firstA = a = this.vertex(vertex(lo,i),color)
          firstD = d = this.vertex(vertex(hi,i),color)
        }
        const wrap = round && closed && i===sides-1
        const b = bottom ? a : wrap ? firstA : this.vertex(vertex(lo,i+1),color)
        const c = top ? d : wrap ? firstD : this.vertex(vertex(hi,i+1),color)
        if (!bottom) this.indices.push(a,b,c)
        if (!top) this.indices.push(a,c,d)
        a=b
        d=c
      }
    }
  }

  rod(a: Point, b: Point, width: number, color: number, tip = width, sides = 7) {
    const dir = new THREE.Vector3().fromArray(b).sub(new THREE.Vector3().fromArray(a)).normalize()
    const u = new THREE.Vector3(0,1,0)
    if (Math.abs(dir.y) > 0.95) u.set(1,0,0)
    u.cross(dir).normalize()
    const v = new THREE.Vector3().crossVectors(dir,u)
    function rim(p: Point, radius: number): Point[] {
      return Array.from({length:sides},(_,i) => {
        const x = Math.sin(TAU*i/sides)*radius, y = Math.cos(TAU*i/sides)*radius
        return [p[0]+x*u.x+y*v.x,p[1]+x*u.y+y*v.y,p[2]+x*u.z+y*v.z]
      })
    }
    const start = rim(a,width), end = tip ? rim(b,tip) : []
    for (let i = 0; i < sides; i++) {
      const j = (i+1)%sides
      if (tip) this.quad(start[i],end[i],end[j],start[j],color)
      else this.tri(start[i],b,start[j],color)
    }
    this.cap(start,color)
    if (tip) this.cap(end.reverse(),color)
  }

  box(x: number,y: number,z: number,w: number,h: number,d: number,color: number) {
    const a = w/2, b = h/2, c = d/2
    this.loft([[y-b,0,0,x,z],[y-b,a*Math.SQRT2,c*Math.SQRT2,x,z],
      [y+b,a*Math.SQRT2,c*Math.SQRT2,x,z],[y+b,0,0,x,z]],color,4,Math.PI/4,Math.PI/4+TAU)
  }

  geometry() {
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(this.positions,3))
    geometry.setAttribute('color',new THREE.Uint8BufferAttribute(this.colors,4,true))
    geometry.setIndex(this.solid.concat(this.fine))
    geometry.computeVertexNormals()
    return geometry
  }

  mesh(material: THREE.ShaderMaterial, shape: 'rigid'|'deforming' = 'rigid') {
    const geometry = this.geometry()
    if (material.defines.ARMOR && shape==='rigid') {
      // Accumulate area-weighted normals at full precision first. WebGL
      // expands signed normalized shorts before the vertex shader runs.
      const normal = geometry.getAttribute('normal')
      const packed = Int16Array.from(normal.array, v => Math.round(v*32767))
      geometry.setAttribute('normal',new THREE.BufferAttribute(packed,3,true))
    }
    const mesh = new THREE.Mesh(geometry,material)
    const base = this.solid.length, total = base + this.fine.length
    if (total!==base) {
      mesh.onBeforeRender = renderer => {
        const full = material.uniforms.fineDetail.value && !renderer.getRenderTarget()
        mesh.geometry.setDrawRange(0,full ? total : base)
      }
    }
    return mesh
  }
}

export function lightRig(noise: THREE.Texture) {
  const light = moonlight()
  const contact = impact()
  const uniforms = {
    ...light.uniforms,
    fineDetail: { value: true },
    windTime: { value: 0 },
    noiseMap: { value: noise },
    hero: { value: new THREE.Vector3() },
    boss: { value: new THREE.Vector3() },
    blade: { value: new THREE.Vector3() },
    ember: { value: new THREE.Vector3() },
    fire: { value: 0 },
    ice: { value: 0 },
    ...contact.uniforms,
    veil: { value: 0 },
  }

  // The palette is authored in display space. Keep the weave and brushed
  // highlights in object space so they stay attached as a joint rotates.
  function surface(metal: number, glow = 0, kind: 'armor'|'scenery'|'foliage'|'mantle'|'scarf' = 'armor', enemy = false) {
    const fabric = kind === 'mantle' || kind === 'scarf'
    return new THREE.ShaderMaterial({
      uniforms: { ...uniforms, metal: {value: metal}, glow: {value: glow}, hit: {value: 0}, rival: {value: Number(enemy)} },
      defines: { [kind.toUpperCase()]: 1, FABRIC: fabric, SCENERY: kind==='scenery'||kind==='foliage' },
      side: THREE.DoubleSide,
      vertexShader: `
        #ifdef FOLIAGE
          uniform float windTime;
        #endif
        #ifdef FABRIC
          varying vec2 panel;
          uniform vec3 dye;
        #else
          attribute vec4 color;
          #ifdef ARMOR
            flat varying int surfaceId;
          #endif
        #endif
        varying vec3 pigment, pos, norm, local;
        void main(){
          #ifdef FABRIC
            panel = uv;
            pigment = dye;
          #else
            pigment = color.rgb;
            #ifdef ARMOR
              surfaceId = int(color.a*255.+.5);
            #endif
          #endif
          local = position;
          vec4 world = modelMatrix * vec4(position,1.);
          #ifdef FOLIAGE
            // A slow gust crosses the grove. A second, shorter wave bends
            // the leaf tips without moving the trunks or the inner canopy.
            float gust = dot(world.xz,vec2(.59,.31))-windTime*1.24;
            float flutter = dot(world.xyz,vec3(3.4,5.7,-1.6))-windTime*4.9;
            float sway = smoothstep(1.9,4.6,local.y)*(.7+.3*sin(gust*.42));
            world.xyz += sway*(vec3(.13,.042,.068)*sin(gust)+vec3(.014,.029,-.018)*sin(flutter));
          #endif
          pos = world.xyz;
          norm = normalize(mat3(modelMatrix)*normal);
          gl_Position = projectionMatrix * viewMatrix * world;
        }`,
      fragmentShader: `
        varying vec3 pigment, pos, norm, local;
        uniform vec3 hero, boss, blade, ember;
        ${impactShader}
        uniform sampler2D noiseMap;
        uniform float fire, ice, glow, metal, hit, veil;
        ${shadowShader}
        ${highlightShader}
        #ifdef ARMOR
          ${armourShader}
        #endif
        #ifdef FABRIC
          ${brocade}
        #endif
        // Fade only foreground obstructions along the two camera-to-fighter rays.
        float cover(vec3 point) {
          vec3 ray = point - cameraPosition;
          vec3 v = pos - cameraPosition;
          float t = dot(ray, v) / dot(ray, ray);
          return (1. - smoothstep(.94, 1., t)) *
            (1. - smoothstep(1.22, 1.95, length(v - ray*t)));
        }
        void main() {
          float grain = fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00583))));
          vec3 n = normalize(gl_FrontFacing ? norm : -norm);
          vec3 eye = normalize(cameraPosition-pos);
          vec3 moon = sunDirection;
          float ao = 1.;
          float rough = .5;
          vec3 albedo = pigment;
          vec3 frost = vec3(.49,.85,1.);
          vec3 specular = frost;
          float polish = metal, emission = glow;
          #ifdef SCENERY
            if (cameraPosition.y > 0. && max(cover(hero),cover(boss)) > grain) discard;
          #else
            ao = visibility(pos + n * .013, .74);
            #ifdef FABRIC
              vec2 weave = panel;
            #else
              vec2 weave = vec2(local.x + local.z*.67, local.y - local.z*.34);
            #endif
            rough = texture2D(noiseMap, weave * vec2(3., 19.)).r;
            #ifdef FABRIC
              albedo = embroider(pigment,rough);
            #else
              finishSurface(albedo,polish,specular,emission,rough);
            #endif
            n = normalize(n + (rough-.5) * vec3(.08, .21, .05));
          #endif
          float edge = pow(1.-clamp(dot(n,eye),0.,1.),3.);
          float key = max(0.,dot(moon,n)) * ao;
          float fill = .5+.5*dot(n,normalize(vec3(-.65,.75,.42)));
          float gloss = pow(max(0.,dot(n,normalize(eye+moon))),18.+rough*42.+polish*24.) * ao;
          vec3 warm = vec3(1.,.32,.105);
          float blue = ice/(.45+dot(pos-blade,pos-blade));
          float red = fire/(.45+dot(pos-ember,pos-ember));
          vec3 light = vec3(.23,.30,.39) + fill * .55 + frost * key * .89;
          vec3 base = albedo * (light + emission + .27*(rough-.5)) + vec3(.01,.02,.04);
          #ifdef FOLIAGE
            float canopy = smoothstep(2.2,4.7,local.y);
            float through = pow(max(0.,dot(-eye,moon)),3.);
            base *= .72+.22*canopy;
            base += vec3(.47,.115,.014)*through*(.24+.76*canopy);
          #endif
          base += specular * (gloss*.85*polish + edge*(.105+.28*polish)*(.4+key));
          base += warm * pow(max(0.,dot(n,normalize(vec3(-1.,.1,-.28)))),4.)*.21;
          #ifdef ARMOR
            // Blue sky above the horizon, a narrow warm band reflected from
            // the lanterns below it. Keep dark leather and cord matte.
            vec3 refl = reflect(-eye,n);
            float horizon = 1.-smoothstep(.016,.24,abs(refl.y-.14));
            float rim = smoothstep(.03,.93,dot(refl,moon));
            vec3 band = mix(warm*.46,specular,smoothstep(-.25,.28,refl.y));
            base *= .76 + .18*ao;
            base += (band*horizon*.32 + specular*rim*rim*.34) * polish * (.37+.63*ao);
            base += pow(max(0.,1.-abs(dot(eye,n))),2.) * frost * (.086+key*.18);
          #endif
          base += (red*warm + blue*frost) * (.21+edge*.8+albedo*.27);
          #ifndef SCENERY
            for (int i=0;i<impactCount;i++) {
              vec3 delta = impactPoint[i]-pos;
              float bounce = max(0.,dot(n,normalize(delta)));
              base += impactColor[i]*(.075+.39*bounce+edge*.11)/(.37+dot(delta,delta));
            }
            vec3 crown = hero + vec3(0.,1.42,0.) - pos;
            float facing = max(0.,dot(n,normalize(crown)));
            base += veil * vec3(.27,.72,1.)*(.44*facing+.47*edge)/(.84+dot(crown,crown));
          #endif
          base += hit * vec3(.54,.37,.24) + flash * .032 + (grain-.5) * .024;
          float depth = distance(pos,cameraPosition);
          float mist = smoothstep(9.,44.,depth)*.88;
          #ifdef SCENERY
            mist += (1.-mist) * smoothstep(10.,25.,depth) * .41 * (1.-smoothstep(-3.,3.,pos.y));
          #endif
          base = mix(base,vec3(.20,.37,.48),mist);
          #ifdef SCENERY
            base *= 1.-veil*vec3(.57,.49,.34);
            #ifdef FOLIAGE
              base = rollOff(base);
            #endif
          #else
            base = rollOff(base);
          #endif
          gl_FragColor = vec4(base,1.);
        }`,
    })
  }
  function cloth(cape: boolean, enemy: boolean) {
    const mat = surface(cape ? .22 : .1, cape ? .04 : .21, cape ? 'mantle' : 'scarf', enemy)
    const dye = cape ? (enemy ? [.46,.062,.046] : [.081,.143,.235])
      : (enemy ? [.87,.27,.055] : [.96,.074,.035])
    mat.uniforms.dye = { value: new THREE.Vector3(...dye) }
    return mat
  }
  return { uniforms, surface, cloth, light, contact, scenery: (metal: number, glow = 0) => surface(metal, glow, 'scenery') }
}
export type Rig = ReturnType<typeof lightRig>
