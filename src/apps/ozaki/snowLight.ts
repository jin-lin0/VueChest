import * as THREE from 'three'
import { hash, outputColor } from './environment'
import { air, type SetPiece } from './outdoors'
import { clamp, skiRocks, skiSlope } from './routes'

// 雪道外侧的松树和石块只投射一次。按沿坡日照方向将不同高度的轮廓压到同一张遮蔽图。
export function snowLight(ctx: SetPiece) {
  const width = ctx.lowPower ? 64 : 128
  const height = width*32
  const scale = width/40
  const shade = new Uint8Array(width*height)
  const sun = ctx.sunlight.position
  const texture = new THREE.DataTexture(shade,width,height,THREE.RedFormat)
  texture.minFilter = texture.magFilter = THREE.LinearFilter
  texture.needsUpdate = true
  ctx.generated.push(texture)
  ctx.uniforms.uSnowShade = {value:texture}

  function imprint(x: number, d: number, h: number, radius: number, strength: number) {
    const distance = h/(sun.y+sun.z*skiSlope(d))
    const cx = (20+x-sun.x*distance)*scale-.5
    const cy = (20+d+sun.z*distance)*scale-.5
    const r = radius*scale
    const blur = .64+h*.08
    const extent = r+blur
    const low = Math.max(0,Math.ceil(cx-extent)), high = Math.min(width-1,Math.floor(cx+extent))
    for (let i=Math.max(0,Math.ceil(cy-extent));i<=Math.min(height-1,cy+extent);i++) {
      for (let j=low;j<=high;j++) {
        const span = Math.sqrt((i-cy)**2+(j-cx)**2)
        const amount = clamp((extent-span)/(blur*2),0,1)
        const k = i*width+j
        shade[k] = Math.max(shade[k],255*amount*strength)
      }
    }
  }
  for (const rock of skiRocks) {
    imprint(rock.x,rock.at,0,rock.radius*1.08,.82)
    imprint(rock.x,rock.at,.68*rock.radius,rock.radius,.98)
  }

  function pine(i: number,x: number,d: number,h: number,base: number) {
    if (x<-13 || d>1275) return
    const seed = hash(i+45)
    for (let j=0;j<14;j++) {
      const t = (j+1)/15
      const width = .19*h*(1-t)*(.7+.46*hash(i*15+j))
      imprint(x+.43*width*Math.sin(j*2.9+seed*6),d,base+t*h,.16+width,.96)
    }
  }
  // 人物进入树影时，以腰部沿光线投到雪面的位置采样，离地后影子仍不会粘在脚下。
  function expose(x: number,d: number,above: number) {
    const length = (above+.92)/(sun.y+sun.z*skiSlope(d))
    const u = (20+x-sun.x*length)*scale-.5
    const v = (20+d+sun.z*length)*scale-.5
    const i = Math.floor(u), j = Math.floor(v)
    if (i<0 || i>=width-1 || j<0 || j>=height-1) return
    const k = j*width+i
    const mix = THREE.MathUtils.lerp
    const shadow = mix(mix(shade[k],shade[k+1],u-i),mix(shade[k+width],shade[k+width+1],u-i),v-j)
    const transmission = 1-.76*shadow/255
    ctx.sunlight.intensity *= transmission
    ctx.uniforms.uExposure.value *= transmission
  }
  return {pine,expose}
}

// 冰壁上沿与雪板滑过的最后一排雪面共边，深处逐渐吸收红光，裂纹沿层理延伸。
export function glacialIce(ctx: SetPiece) {
  return new THREE.ShaderMaterial({
    uniforms:ctx.uniforms,
    side:THREE.DoubleSide,
    vertexShader: /* glsl */`
      varying vec3 vPoint;
      varying vec3 vN;
      varying float vDepth;
      attribute float belowLip;
      void main(){
        vDepth=belowLip;
        vPoint=position;
        vN=normal;
        gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
      }
    `,
    fragmentShader: /* glsl */`
      varying vec3 vPoint;
      varying vec3 vN;
      varying float vDepth;
      uniform sampler2D uStone;
      uniform sampler2D uFine;
      ${air}
      void main(){
        vec2 p=vec2(vPoint.x+.19*vPoint.y,vPoint.y);
        vec3 rock=texture2D(uStone,p*vec2(.18,.077)).rgb;
        vec3 fissure=texture2D(uFine,p*vec2(.32,.59)+rock.rg*.052).rgb;
        float grain=.58*rock.b+.42*fissure.b;
        float crack=smoothstep(.22,.44,grain);
        float strata=sin(14.*p.y+1.6*p.x+4.*grain);
        vec3 n=normalize((gl_FrontFacing?vN:-vN)+vec3(rock.rg-.5,0.)*.74);
        float key=max(0.,dot(n,uSun));
        float rim=1.-smoothstep(.02,.76,vDepth+.54*(grain-.5));
        float depth=max(0.,vDepth+.32*strata);
        vec3 ice=mix(vec3(.008,.045,.098),vec3(.038,.44,.59),exp(-.39*depth));
        ice*=.64+.16*strata+.49*grain+.31*key;
        ice=mix(ice,vec3(.64,.79,.92)*(.48+.84*grain),rim);
        ice*=mix(.36,1.,crack);
        ice+=vec3(.26,.64,.72)*pow(max(0.,dot(reflect(normalize(vPoint-cameraPosition),n),uSun)),41.);
        gl_FragColor=vec4(mist(ice,vPoint),1.);
        ${outputColor}
      }
    `,
  })
}
