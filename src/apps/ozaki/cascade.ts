import * as THREE from 'three'
import { vapor } from './atmosphere'
import { hash, outputColor } from './environment'
import { air, crags, mesh, patch, type SetPiece } from './outdoors'

const channels = [
  { angle:-1.01, radius:34, height:97, throw:7.3 },
  { angle:-2.34, radius:31, height:89, throw:6.4 },
]

export const falls = channels.map(c => new THREE.Vector2(Math.cos(c.angle),Math.sin(c.angle))
  .multiplyScalar(c.radius-c.throw))

// 岩壁在瀑口后收进，水帘从同一条岩唇飞出，避免直接穿过突出的岩层。
export function seaCliff(a: number, v: number) {
  let r = 27+11*crags(a*7,v*8)+4*Math.sin(a*5.2)
  let top = 87+crags(a*4,63)*20
  for (const channel of channels) {
    const d = Math.abs(a-channel.angle)
    if (d>.24) continue
    const edge = THREE.MathUtils.smoothstep(d,.138,.24)
    const arch = THREE.MathUtils.smoothstep(1-v,0,.23)
    r = THREE.MathUtils.lerp(channel.radius+(r-27)*arch*.6,r,edge)
    top = THREE.MathUtils.lerp(channel.height,top,edge)
  }
  return { x:r*Math.cos(a), y:-4+v*(top+4), z:r*Math.sin(a) }
}

export function cascades(ctx: SetPiece) {
  for (const [index,channel] of channels.entries()) {
    const {angle,height,radius} = channel
    const sheet = patch(28,80,(p,i,j) => {
      const t = j/80
      const a = angle+(i/28-.5)*(.184+.05*t)
      const r = radius-.08-t*(channel.throw+.38*Math.cos(i*2.1))
      p.set(r*Math.cos(a),height+.065-(height+.39)*t*t,r*Math.sin(a))
    })
    waterfall(ctx,sheet,28,80,height+.39)
    const base = falls[index]
    vapor(ctx,33,.48,0xe1feff,(i,p,size) => {
      p.set(base.x+hash(i+37)*9-4.5,hash(i+72)*9,base.y+hash(i+87)*6-3)
      size.set(7+hash(i+2)*8,6+hash(i+19)*8)
    })
  }
}

export function waterfall(ctx: SetPiece, sheet: THREE.BufferGeometry, width: number, rows: number, drop: number) {
  // 横坐标跟随每一股水流，纵坐标是从瀑口落下的秒数。底部的水纹随重力加速拉长。
  const flow = new THREE.BufferAttribute(new Float32Array((width+1)*(rows+1)*2),2)
  const duration = Math.sqrt(2*drop/9.81)
  for (let j=0;j<=rows;j++) for (let i=0;i<=width;i++) flow.setXY(j*(width+1)+i,i/width,j*duration/rows)
  sheet.setAttribute('flow',flow)
  mesh(ctx.scene,sheet,new THREE.ShaderMaterial({
    uniforms:ctx.uniforms,defines:ctx.stage===2 ? { UNDERGROUND:1 } : {},
    transparent:true,depthWrite:false,side:THREE.DoubleSide,forceSinglePass:true,
    vertexShader: /* glsl */`
      attribute vec2 flow;
      uniform float uTime;
      varying vec2 vFlow;
      varying vec3 vPoint;
      void main(){
        vFlow = flow;
        float t = flow.y-uTime;
        float ripple = sin(t*11.4+flow.x*29.)+.38*sin(t*17.1-flow.x*20.);
        vPoint = position-normal*.043*flow.y*ripple;
        gl_Position = projectionMatrix*viewMatrix*vec4(vPoint,1.);
      }
    `,
    fragmentShader: /* glsl */`
      varying vec3 vPoint;
      varying vec2 vFlow;
      uniform sampler2D uWater;
      ${air}
      void main(){
        float travel = vFlow.y-uTime;
        float atomized = smoothstep(.35,4.1,vFlow.y);
        vec2 uv = vec2(vFlow.x+sin(travel*4.7)*.009*atomized,travel);
        vec3 rope = texture2D(uWater,uv*vec2(1.34,.18)).rgb;
        float misting = texture2D(uWater,uv*vec2(3.41,.73)+.11*rope.rg).b;
        float stream = .69*rope.b+.31*misting;
        float edge = smoothstep(0.,.084,min(vFlow.x,1.-vFlow.x));
        float gaps = smoothstep(.09,.5,stream+.13*edge-.19*atomized);
        vec3 color = mix(vec3(.052,.25,.24),vec3(1.34,1.48,1.52),stream+.28*atomized);
        float back = max(0.,dot(normalize(vPoint-cameraPosition),uSun));
        color += vec3(.96,.61,.24)*pow(back,6.)*misting;
        #ifdef UNDERGROUND
          color *= vec3(.33,.54,.65)*(.6+.53*smoothstep(.3,6.,vPoint.y));
        #endif
        gl_FragColor = vec4(mist(color,vPoint),gaps*edge*(.94-.21*atomized));
        ${outputColor}
      }
    `,
  }),'waterfall')
}
