import * as THREE from 'three'
import { seeded, TAU, type Rig } from './geometry'

// A small tile of band-limited, periodic value noise. All materials share it.
export function makeNoise() {
  const rand=seeded(43621), size=512
  const values=new Float32Array(size*size)
  for(let n=4;n<=size;n*=2){
    const grid=Float32Array.from({length:n*n},()=>rand()-.5)
    const at=(x:number,y:number)=>grid[(y%n)*n+(x%n)]
    const weight=Math.pow(4/n,.76)
    for(let i=0;i<values.length;i++){
      const x=(i%size)*n/size, y=Math.floor(i/size)*n/size
      const j=Math.floor(x), k=Math.floor(y)
      const s=x-j,t=y-k, u=s*s*(3-2*s),v=t*t*(3-2*t)
      values[i]+=((1-u)*((1-v)*at(j,k)+v*at(j,k+1))+u*((1-v)*at(j+1,k)+v*at(j+1,k+1)))*weight
    }
  }
  const data=Uint8Array.from(values,v=>Math.max(0,Math.min(255,128+v*172)))
  const texture=new THREE.DataTexture(data,size,size,THREE.RedFormat)
  texture.wrapS=texture.wrapT=THREE.RepeatWrapping
  texture.magFilter=THREE.LinearFilter
  texture.minFilter=THREE.LinearMipmapLinearFilter
  texture.generateMipmaps=true
  texture.needsUpdate=true
  return texture
}

// Ink silhouettes on the distant skyline. Width in pixels per radian is constant.
function ridgeTexture() {
  const canvas = document.createElement('canvas')
  canvas.width=4096
  canvas.height=1024
  const ctx=canvas.getContext('2d')!
  const rand=seeded(1392)
  const w=canvas.width
  const peaks=['#678fa0','#456d82','#2a5068','#152f47']
  for(let layer=0;layer<4;layer++){
    const frequency=16-layer*3
    const phase=rand()*TAU
    const height=(x:number)=>{
      const a=TAU*x/w
      const low=Math.sin(a*frequency+phase)+.57*Math.cos(3*a*frequency+phase)+.24*Math.sin(a*74+phase)
      const base=526+layer*38-low*(36+layer*9)
      const rough=Math.sin(a*155+phase)*5+Math.sin(a*331+phase)*3+Math.sin(a*921)*2
      return base+rough+rand()*3
    }
    const tone=peaks[layer]
    ctx.fillStyle=tone
    ctx.beginPath()
    ctx.moveTo(0,1024)
    for(let x=0;x<=w;x++) ctx.lineTo(x,height(x))
    ctx.lineTo(w,1024)
    ctx.fill()
    for(let x=0;x<w;x+=2){
      const y=height(x)
      const size=(.2+rand())*(layer+1)*4.3
      ctx.fillStyle=tone
      ctx.beginPath()
      ctx.moveTo(x-size*.23,y+6)
      ctx.lineTo(x,y-size)
      ctx.lineTo(x+size*.29,y+5)
      ctx.fill()
      ctx.fillStyle=rand()<.5?'#bbefff10':'#0011291c'
      ctx.fillRect(x,y+rand()*19,rand()*4,rand()*64)
      if(rand()<.033){
        ctx.fillStyle='#ffbe72ab'
        ctx.fillRect(x,y+rand()*28,1+rand(),1.1)
      }
    }
    const haze=ctx.createLinearGradient(0,455+layer*29,0,631+layer*34)
    haze.addColorStop(0,'#b6f2ff00')
    haze.addColorStop(1,'#a1c6d9ec')
    ctx.globalCompositeOperation='source-atop'
    ctx.fillStyle=haze
    ctx.fillRect(0,0,w,1024)
    ctx.globalCompositeOperation='source-over'
  }
  const tex=new THREE.CanvasTexture(canvas)
  tex.wrapS=THREE.RepeatWrapping
  return tex
}

// Two banks of mist between the ledges and the distant towers. Draw the far
// bank first. World-space sampling has no azimuth seam as the camera orbits.
export function mountainMist(rig: Rig) {
  const { noiseMap, windTime, veil, sunDirection } = rig.uniforms
  const material = new THREE.ShaderMaterial({
    uniforms: { noiseMap, windTime, veil, sunDirection },
    transparent: true, depthWrite: false, side: THREE.BackSide,
    vertexShader: `
      varying vec3 point;
      varying float layer;
      void main() {
        layer = float(gl_InstanceID);
        point = (modelMatrix*instanceMatrix*vec4(position,1.)).xyz;
        gl_Position = projectionMatrix*viewMatrix*vec4(point,1.);
      }`,
    fragmentShader: `
      uniform sampler2D noiseMap;
      uniform float windTime, veil;
      uniform vec3 sunDirection;
      varying vec3 point;
      varying float layer;
      void main() {
        vec2 wind = windTime*vec2(.009,.004);
        vec2 p = point.xz*.031 - wind*(.62+.38*layer);
        float bank = texture2D(noiseMap,p).r;
        float y = point.y-.62+.5*layer+(bank-.5)*2.7;
        vec2 fold = vec2(.046,-.16)*y;
        float billow = texture2D(noiseMap,p*2.4+fold+bank*.14).r;
        float wisp = texture2D(noiseMap,p*5.+fold*2.6+wind+billow*.12).r;
        float density = .46*bank+.34*billow+.2*wisp;
        float edge = 1.-smoothstep(.48,3.65,abs(y));
        float opacity = edge*smoothstep(.19,.79,density-.072*y)*(.68-.19*layer);
        vec3 view = normalize(point-cameraPosition);
        float silver = pow(max(0.,dot(view,normalize(sunDirection*vec3(1.,.23,1.)))),5.);
        vec3 haze = mix(vec3(.135,.257,.36),vec3(.48,.75,.87),density+.22*silver);
        haze *= 1.-veil*vec3(.57,.49,.34);
        gl_FragColor = vec4(haze,opacity);
      }`,
  })
  const mesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(1,1,12,80,1,true),material,2)
  const scale = new THREE.Matrix4()
  mesh.setMatrixAt(0,scale.makeScale(20.8,1,20.8))
  mesh.setMatrixAt(1,scale.makeScale(13.8,1,13.8))
  mesh.renderOrder = -1
  return mesh
}

export function makeSky(noise: THREE.Texture, veil: THREE.IUniform<number>) {
  const ridges=ridgeTexture()
  const material=new THREE.ShaderMaterial({
    side: THREE.BackSide,depthWrite:false,
    uniforms:{noiseMap:{value:noise},ridges:{value:ridges},time:{value:0},moonX:{value:.205},veil},
    vertexShader:`
      varying vec3 ray;
      void main(){
        ray=position;
        vec4 clip=projectionMatrix*viewMatrix*vec4(cameraPosition + position,1.);
        gl_Position=clip.xyww;
      }`,
    fragmentShader:`
      varying vec3 ray;
      uniform sampler2D noiseMap, ridges;
      uniform float time, moonX, veil;
      float n(vec2 p) { return texture2D(noiseMap,p).r; }
      float hash(vec2 p){return fract(52.982*fract(dot(p,vec2(.06711,.00583))));}
      void main() {
        vec3 d=normalize(ray);
        float a=atan(d.x,-d.z)/6.2831853+.5;
        float h=asin(d.y);
        vec2 uv=vec2(a,.5+h*.63662);
        vec2 p=vec2(a*3.,h*1.64);
        vec2 wind=vec2(time*.003,0.);
        float f=n(p+wind);
        float g=n(p*3.-wind*.6+f*.12);
        float cloud=f*.54+g*.32+n(p*10.+wind*.8)*.14;
        vec3 moon=normalize(vec3(moonX,.19,-1.));
        float r=length(d-moon);
        vec3 sky=mix(vec3(.38,.67,.81),vec3(.018,.046,.113),smoothstep(-.15,.51,h));
        sky+=vec3(.25,.42,.47)*exp(-r*4.3);
        sky+=vec3(.35,.52,.55)*exp(-abs(r-.129)*17.);
        float stars=step(.9986,hash(floor(p*1150.)))*smoothstep(.03,.4,h);
        sky+=stars*.8;
        vec2 detail=(d.xy-moon.xy)*3.;
        float sea=n(detail)*.5+n(detail*3.)*.32+n(detail*10.)*.18;
        vec3 lunar=vec3(.89,1.,1.)+(.48-sea)*vec3(.42,.21,.12);
        lunar+=vec3(.15,.1,.15)*smoothstep(.115,.129,r);
        sky=mix(sky,lunar,1.-smoothstep(.128,.130,r));
        float shroud=smoothstep(.49,.84,cloud+.12*(1.-smoothstep(.0,.13,h)));
        vec3 silver=mix(vec3(.033,.084,.159),vec3(.46,.71,.85),clamp(1.-r*1.7-cloud*.48,0.,1.));
        sky=mix(sky,silver,shroud*.93);
        sky+=vec3(.35,.53,.63)*exp(-r*4.)*smoothstep(.4,.55,cloud)*(1.-shroud);
        vec4 ridge=texture2D(ridges,uv);
        vec3 mountains=ridge.rgb*(.73+.33*g)+vec3(.22,.38,.42)*exp(-r*5.1);
        sky=mix(sky,mountains,ridge.a);
        sky+=vec3(.25,.34,.38)*smoothstep(.45,.81,cloud)*(1.-smoothstep(-.06,.09,h));
        sky=mix(sky,vec3(.047,.10,.18),1.-smoothstep(-.6,-.115,h));
        sky*=1.-veil*vec3(.65,.55,.37);
        gl_FragColor=vec4(sky+(hash(gl_FragCoord.xy)-.5)*.018,1.);
      }`
  })
  const mesh=new THREE.Mesh(new THREE.SphereGeometry(80,40,24),material)
  mesh.frustumCulled=false
  mesh.renderOrder=-100
  return {mesh,ridges}
}
