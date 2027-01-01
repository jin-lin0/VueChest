import * as THREE from 'three'
import { highlightShader } from './finish'
import { impactShader } from './impact'
import { shadowShader } from './moonlight'
import { seeded, TAU, type Rig } from './geometry'

export const TERRACE_RADIUS = 9.76

// Red encodes the stone albedo and green the inlaid bronze pattern.
function engravings() {
  const c=document.createElement('canvas')
  const size=2048
  const random=seeded(542)
  c.width=c.height=size
  const ctx=c.getContext('2d')!
  ctx.translate(size/2,size/2)
  const ring=(r:number,w:number)=>{
    ctx.beginPath()
    ctx.arc(0,0,r,0,TAU)
    ctx.lineWidth=w
    ctx.stroke()
  }
  ctx.fillStyle='#210000'
  ctx.fillRect(-1024,-1024,2048,2048)
  for(let j=-9;j<=8;j++)for(let i=-7;i<=7;i++){
    const x=i*166+(j%2)*83,y=j*119
    ctx.fillStyle='rgb('+Math.floor(127+random()*49)+',0,0)'
    ctx.fillRect(x+1,y+1,164,117)
    ctx.fillStyle='#ef0000'
    ctx.fillRect(x+1,y+1,164,1)
    ctx.fillRect(x+1,y+1,1,117)
    if(random()<.48){
      ctx.beginPath()
      let px=x+random()*166, py=y
      ctx.moveTo(px,py)
      const drift=17*random()-7
      for(let n=0;n<10+random()*10;n++){
        px+=drift+random()*16-8
        py+=random()*11
        ctx.lineTo(px,py)
      }
      ctx.lineWidth=random()*2
      ctx.strokeStyle='#420000'
      ctx.stroke()
    }
  }
  ctx.strokeStyle='#b9cd00'
  for(const r of [129,139,294,308,326,716,729,813,827,910,920]) ring(r,r===729||r===308?5:2)
  for(let i=0;i<48;i++){
    ctx.rotate(TAU/48)
    ctx.lineWidth=2
    ctx.beginPath()
    ctx.moveTo(-46,775)
    ctx.lineTo(0,739)
    ctx.lineTo(46,775)
    ctx.lineTo(0,802)
    ctx.closePath()
    ctx.stroke()
    ctx.fillStyle='#b6f800'
    ctx.fillRect(-6,766,12,12)
    for(let k=0;k<6;k++) ctx.fillRect(-48+k*18,830,2,k%3===0?23:11)
    if(i%3===0){
      ctx.beginPath()
      ctx.moveTo(0,288)
      ctx.quadraticCurveTo(102,175,0,145)
      ctx.quadraticCurveTo(-102,175,0,288)
      ctx.closePath()
      ctx.stroke()
    }
    if(i%6===0){
      ctx.beginPath()
      ctx.moveTo(-38,324)
      ctx.lineTo(0,423)
      ctx.lineTo(38,324)
      ctx.stroke()
      ctx.fillStyle='#c4bc00'
      ctx.fillRect(-2,426,4,286)
    }
  }
  const texture=new THREE.CanvasTexture(c)
  texture.anisotropy=4
  return texture
}

export function terrace(rig:Rig,noise:THREE.Texture) {
  const stone=engravings()
  const reflection=new THREE.WebGLRenderTarget(512,300,{depthBuffer:true})
  const mirror=new THREE.PerspectiveCamera()
  const direction=new THREE.Vector3()
  const matrix=new THREE.Matrix4()
  const material=new THREE.ShaderMaterial({
    uniforms:{ ...rig.uniforms,stone:{value:stone},noiseMap:{value:noise},mirrorMap:{value:reflection.texture},
      mirrorMatrix:{value:matrix},time:{value:0} },
    vertexShader:`
      varying vec3 pos;
      varying vec4 reflected;
      uniform mat4 mirrorMatrix;
      void main(){
        vec4 world=modelMatrix*vec4(position,1.);
        reflected=mirrorMatrix*world;
        pos=world.xyz;
        gl_Position=projectionMatrix*viewMatrix*world;
      }`,
    fragmentShader:`
      varying vec3 pos;
      varying vec4 reflected;
      uniform sampler2D stone, noiseMap, mirrorMap;
      uniform vec3 hero,boss,blade,ember;
      ${impactShader}
      ${shadowShader}
      ${highlightShader}
      uniform float time,fire,ice,veil;
      float n(vec2 p){return texture2D(noiseMap,p).r;}
      float contact(vec2 p,vec3 f){
        vec2 offset=p-f.xz;
        float fade=1.-smoothstep(1.3,2.1,f.y);
        return exp(-dot(offset,offset)*2.)*.32+exp(-dot(offset,offset)*7.)*.51*fade;
      }
      void main() {
        vec2 p=pos.xz;
        vec2 uv=reflected.xy/reflected.w*.5+.5;
        float detail=n(p*1.75);
        float dirt=n(p*.44);
        float wet=smoothstep(.23,.71,n(p*.14)+detail*.24);
        vec2 tile=texture2D(stone,p*.048828+.5+.00066*(detail-.5)).rg;
        vec2 ripple=vec2(n(p*.64+time*.005),detail)-.5;
        vec3 image=texture2D(mirrorMap,uv+ripple*vec2(.012,.045)*(1.3-wet*.6)).rgb;
        vec3 base=vec3(.09,.17,.25)*tile.r*(.45+.86*dirt+.79*detail);
        float fresnel=1.-normalize(cameraPosition-pos).y;
        float reflectivity=.08+fresnel*fresnel*.47;
        base+=image*(.3+.86*wet)*reflectivity*tile.r*1.45;
        base+=smoothstep(.63,.9,dirt*.55+detail*.65)*image*.38;
        base=mix(base,vec3(.85,.62,.31)*(.42+detail),tile.g*.65);
        float shadow = visibility(pos, 1.35);
        base *= mix(vec3(.42,.51,.61), vec3(1.), shadow);
        vec2 a=p-blade.xz,b=p-ember.xz;
        base+=vec3(.17,.63,.93)*ice/(1.4+dot(a,a))*detail;
        base+=vec3(1.,.27,.056)*fire/(1.4+dot(b,b))*detail;
        base*=max(.1,1.-contact(p,hero)-contact(p,boss));
        base*=1.-veil*vec3(.32,.23,.13);
        vec3 eye=normalize(cameraPosition-pos);
        for (int i=0;i<impactCount;i++) {
          vec3 centre=impactPoint[i];
          vec2 light=p-centre.xz;
          vec3 ray=normalize(pos-centre*vec3(1.,-1.,1.));
          float sheen=pow(max(0.,dot(eye,ray)),56.)*wet;
          float pool=(.14+detail*.7)/(.9+dot(light,light));
          base+=impactColor[i]*(pool+sheen*.72)*(.43+detail);
        }
        gl_FragColor=vec4(rollOff(base+flash*.024),1.);
      }`,
  })
  const mesh=new THREE.Mesh(new THREE.CircleGeometry(TERRACE_RADIUS,128),material)
  mesh.rotation.x=-Math.PI/2
  function reflect(renderer:THREE.WebGLRenderer,scene:THREE.Scene,camera:THREE.PerspectiveCamera) {
    mirror.copy(camera)
    mirror.position.y*=-1
    camera.getWorldDirection(direction)
    direction.y*=-1
    mirror.lookAt(direction.add(mirror.position))
    mirror.updateMatrixWorld()
    matrix.multiplyMatrices(mirror.projectionMatrix,mirror.matrixWorldInverse)
    mesh.visible=false
    renderer.setRenderTarget(reflection)
    renderer.render(scene,mirror)
    renderer.setRenderTarget(null)
    mesh.visible=true
  }
  return {mesh,reflection,reflect,stone}
}
