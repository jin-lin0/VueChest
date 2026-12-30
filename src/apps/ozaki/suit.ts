import * as THREE from 'three'
import { clone } from 'three/addons/utils/SkeletonUtils.js'
import { outputColor } from './environment'
import { air, waterLight, type SetPiece } from './outdoors'
import { castShadow } from './shadow'

// 发际线沿头骨走向收至耳后。在绑定空间给同一片头皮加厚，鬓角随皮肤一起变形。
const scalp = /* glsl */`
  #ifdef NEOPRENE
    float hairline(vec3 p) {
      float x = abs(p.x);
      float temple = smoothstep(.043,.072,x);
      float front = smoothstep(-.062,.103,-p.z);
      float line = .635+.125*front+.024*temple;
      line += .009*sin(75.*p.x+.6)*front + .039*temple*exp(-2400.*(p.z+.025)*(p.z+.025));
      line -= .042*temple*exp(-4800.*(p.z+.059)*(p.z+.059));
      return p.y-line;
    }
  #endif
`

// 裁片、拉链和缝线都用绑定姿态坐标，弯曲时跟随皮肤，不沿身体滑动。
// 顶点色保存离线计算的环境遮蔽，动态光只需按一次太阳方向和天光着色。
function suitMaterial(ctx: SetPiece, flex: THREE.Vector4) {
  const wetsuit = ctx.stage === 3 || ctx.stage === 7
  return new THREE.ShaderMaterial({
    uniforms: { ...ctx.uniforms, uFlex: { value: flex }, uTextile: { value: ctx.maps.rubber } }, vertexColors: true,
    defines: { ...(wetsuit ? { NEOPRENE: 1 } : { SHELL: 1 }), ...(ctx.stage===7 ? { DIVE: 1 } : {}) },
    vertexShader: /* glsl */`
      #include <skinning_pars_vertex>
      ${scalp}
      uniform float uTime;
      varying vec3 vRest;
      varying vec3 vNormalWorld;
      varying vec3 vPoint;
      varying float vAO;
      void main(){
        vRest = position;
        vAO = color.r;
        vec3 transformed = position;
        vec3 objectNormal = normal;
        #ifdef NEOPRENE
          if (position.y>.61) {
            float growth = smoothstep(-.01,.027,hairline(position));
            float locks = sin(position.x*373.+position.z*86.+position.y*48.);
            float volume = .004+.009*smoothstep(.716,.827,position.y)+.0018*locks;
            transformed += growth*(normal*volume+vec3(.002,.001,.004));
          }
        #else
          float width = (1.-smoothstep(.69,.8,abs(position.x))) *
            (1.-smoothstep(.48,.57,position.y))*smoothstep(-.84,-.7,position.y);
          // 裤腿、袖管有少量迎风余量。腕封、颈口与鞋底保持原位。
          float limb = smoothstep(.19,.35,abs(position.x));
          float along = mix(position.y,abs(position.x),limb);
          float puff = .5+.5*sin(60.*along + 21.*position.z - 14.*uTime);
          transformed += normal * width * (.009+.004*puff);
        #endif
        #include <skinbase_vertex>
        #include <skinnormal_vertex>
        #include <skinning_vertex>
        vNormalWorld = mat3(modelMatrix)*objectNormal;
        vec4 p = modelMatrix*vec4(transformed,1.);
        vPoint = p.xyz;
        gl_Position = projectionMatrix*viewMatrix*p;
      }
    `,
    fragmentShader: /* glsl */`
      varying vec3 vRest;
      varying vec3 vNormalWorld;
      varying vec3 vPoint;
      varying float vAO;
      uniform float uExposure;
      uniform vec4 uFlex;
      uniform sampler2D uFine;
      uniform sampler2D uTextile;
      ${air}
      #ifdef DIVE
        ${waterLight}
      #endif
      ${castShadow}
      ${scalp}
      float seam(float v, float radius) {
        float edge = max(.001, fwidth(v)*.6);
        return 1.-smoothstep(radius-edge,radius+edge,abs(v));
      }
      void main(){
        vec3 p = vRest;
        vec3 n = normalize(vNormalWorld);
        vec3 eye = normalize(cameraPosition-vPoint);
        float x = abs(p.x), y = p.y;
        float arm = smoothstep(.18,.24,x)*smoothstep(.3,.41,y);
        float q = mix(.5-y,x,arm);
        vec2 uv = vec2(q, p.z+x*.76+y*.5);
        vec3 grain = texture2D(uFine,uv*1.6).rgb;
        float weft = grain.b-.5;
        float cuff = smoothstep(.744,.749,x);
        float collar = smoothstep(.565,.573,y);
        float face = smoothstep(.582,.61,y);
        float boot = 1.-smoothstep(-.802,-.789,y);
        vec3 graphite = vec3(.008,.013,.022);
        vec3 blue = vec3(.021,.045,.072);
        vec3 fire = vec3(.83,.091,.016);
        vec3 silver = vec3(.75,.78,.7);
        vec3 panel = mix(graphite,blue,smoothstep(-.032,.018,p.z));
        float side = x-.113-.115*y+.108*p.z;
        float shoulder = y-.358-.42*x;
        float band = x + .18*p.z;
        float waist = y - .044 - .18*x;
        float join = seam(side,.0025)*smoothstep(-.05,.06,y)*(1.-arm);
        float zip = seam(p.x,.006)*smoothstep(.035,.088,y)*smoothstep(.05,.084,p.z);
        #ifdef NEOPRENE
          panel = mix(panel,vec3(.043,.073,.085),step(0.,shoulder));
          panel = mix(panel,graphite,step(.31,band));
          panel = mix(panel,vec3(.015,.09,.101),seam(band-.329,.026));
          panel = mix(panel,fire,.89*seam(band-.372,.008));
          panel = mix(panel,graphite,zip);
          panel += zip*vec3(.064,.071,.075)*seam(p.x,.002);
          panel += join * vec3(.038,.052,.061);
          float dart = y+.076+1.45*abs(x-.073)+.33*p.z;
          panel *= 1.-.36*seam(dart,.003)*smoothstep(.01,.054,p.z);
          float skin = max(cuff,face);
        #else
          vec3 outer = mix(fire,vec3(.47,.037,.007),smoothstep(.0,.014,side)*(1.-arm));
          outer = mix(outer,graphite,step(.451,band));
          outer = mix(outer,silver,seam(band-.421,.016));
          outer = mix(outer,fire,seam(band-.645,.055));
          outer *= 1.-.55*join;
          panel = mix(panel,outer,smoothstep(-.005,.004,waist));
          panel = mix(panel,blue,seam(waist,.024));
          panel = mix(panel,graphite,max(collar,cuff));
          float wrist = x+.13*p.z;
          panel = mix(panel,blue,seam(wrist-.737,.018));
          panel = mix(panel,silver,seam(wrist-.727,.003));
          panel = mix(panel,fire,seam(y+.607,.021)*smoothstep(.066,.128,x));
          float skin = face*(1.-smoothstep(.648,.685,y))*(1.-smoothstep(-.095,-.048,p.z));
        #endif
        float knee = seam(y+.426+p.z*.21,.078)*smoothstep(.005,.046,-p.z);
        panel = mix(panel,graphite,max(knee,boot));
        // 脚底朝向跟拍镜头时可见分区橡胶底和交错的排水槽。
        float sole = 1.-smoothstep(-.942,-.925,y);
        float lug = p.z+.58*abs(x-.104);
        float tread = smoothstep(-.17,.18,sin(lug*247.))*(1.-smoothstep(.01,.04,fwidth(lug)));
        panel = mix(panel,vec3(.021,.023,.028)*(.51+.78*tread),sole);
        float chin = 1.-smoothstep(.616,.654,y-.012*sin(x*77.));
        vec3 complexion = mix(vec3(.46,.202,.107),vec3(.104,.051,.034),chin*face*.65);
        float mouth = y-.635+.005*smoothstep(.01,.028,x);
        float lips = (1.-smoothstep(.016,.028,x))*smoothstep(.104,.12,-p.z);
        complexion = mix(complexion,vec3(.28,.063,.042),.68*seam(mouth,.005)*lips);
        complexion *= 1.-.64*seam(mouth,.0016)*lips;
        #ifdef NEOPRENE
          // 眼睑、眉弓、鼻翼按面部截面着色，避开耳廓和后脑。
          float front = smoothstep(.068,.098,-p.z);
          float socket = length(vec2((x-.032)*.78,y-.699));
          float cheek = length(vec2(x-.044,y-.669));
          complexion += vec3(.077,-.012,-.006)*(1.-smoothstep(.004,.031,cheek))*front;
          complexion *= 1.-.45*(1.-smoothstep(.006,.023,socket))*front;
          float span = (x-.033)/.019;
          float lid = y-.699-.0017*span;
          float blink = smoothstep(.0,.087,abs(mod(uTime+1.,3.7)-1.85));
          float opening = max(0.,1.-span*span)*blink;
          float whites = seam(lid,.004*opening)*smoothstep(0.,.33,opening)*front;
          float iris = 1.-smoothstep(.004,.007,length(vec2(x-.032,lid)));
          complexion = mix(complexion,mix(vec3(.39,.31,.23),vec3(.022,.013,.009),iris),whites);
          float gleam = length(vec2(p.x-sign(p.x)*.032+.002,lid-.0016));
          complexion += whites*iris*(1.-smoothstep(.0004,.0018,gleam))*vec3(.72,.84,.89);
          float brow = seam(y-.716+.0034*span*span,.004)*(1.-smoothstep(.81,1.4,abs(span)));
          float lash = seam(lid-.0038*opening,.0016)*(1.-smoothstep(.84,1.08,abs(span)));
          float nostril = 1.-smoothstep(.001,.005,length(vec2(x-.009,y-.656)));
          complexion *= 1.-.89*max(max(brow,lash),nostril)*front;
          vec2 strand = vec2(p.x+.53*p.z+.32*y,y-.45*p.z);
          float tuft = sin(247.*strand.x+2.*sin(92.*strand.y));
          float hair = smoothstep(-.004,.005,hairline(p)+.003*tuft+.007*weft);
          vec3 pigment = mix(vec3(.008,.005,.004),vec3(.04,.02,.011),.5+.3*tuft+.41*weft);
          complexion = mix(complexion,pigment,hair);
        #endif
        panel = mix(panel,complexion,skin);
        // 肘弯与膝窝的布料堆叠。按世界空间的表面梯度扰动法线，转身时褶痕跟随衣片。
        vec2 weave = texture2D(uTextile,uv*vec2(4.6,3.7)).rg-.5;
        float elbow = (x-.50)+.28*p.z;
        float fold = mix(y+.437+.21*p.z,elbow,arm);
        float bunch = 1.-smoothstep(.033,.176,abs(fold));
        float cloth = (1.-skin)*(1.-max(boot,cuff));
        float phase = 148.*fold+3.8*sin(41.*p.z+q*16.)+weft*1.8;
        // 左右肘膝独立。弯曲时内侧压出密褶，外侧受拉，放松时只留下细小余褶。
        vec2 flex = mix(uFlex.zw,uFlex.xy,arm);
        float bend = mix(flex.x,flex.y,step(0.,p.x));
        float inside = smoothstep(-.07,.05,mix(p.z,.451-y,arm));
        float density = .35+bend*(1.4*inside-.27);
        float wrinkle = density*bunch*(sin(phase)+.41*sin(phase*1.74+uv.y*24.));
        float height = wrinkle * cloth * (.00134+.001*arm) + .0012*sole*tread;
        vec3 dx = dFdx(vPoint), dy = dFdy(vPoint);
        vec3 r1 = cross(dy,n), r2 = cross(n,dx);
        float det = dot(dx,r1);
        vec3 detail = (r1*dFdx(height) + r2*dFdy(height)) * sign(det)/max(abs(det),.000001);
        vec3 bump = vec3(weave.x,weft,weave.y);
        n = normalize(n-clamp(detail,vec3(-.36),vec3(.36))+.19*(bump-dot(bump,n)*n));
        panel *= 1.+.31*weft+.11*wrinkle*cloth;
        #ifdef SHELL
          float pack = 1.-smoothstep(.138,.211,x);
          pack *= smoothstep(.025,.089,p.z)*smoothstep(-.01,.075,y)*(1.-smoothstep(.445,.527,y));
          panel *= 1.-.54*pack;
        #endif
        float exposure = uExposure*(1.-.89*athleteShade(vPoint+.021*n));
        float scatter = .09+.2*skin;
        float wrap = clamp(dot(n,uSun)*(1.-scatter)+scatter,0.,1.);
        float rim = pow(1.-clamp(dot(n,eye),0.,1.),3.);
        #ifdef NEOPRENE
          vec3 ground = vec3(.077,.233,.254);
        #else
          vec3 ground = vec3(.22,.285,.37);
        #endif
        vec3 sky = mix(ground,vec3(.69,.835,1.03),.5+.5*n.y);
        vec3 sun = vec3(2.53,2.01,1.59);
        vec3 shade = sky*(.72+.28*uExposure) + sun*(wrap*exposure);
        vec3 h = normalize(eye+uSun);
        #ifdef NEOPRENE
          float shine = mix(.37,.114,skin)*(1.-.58*hair);
        #else
          float shine = .076;
        #endif
        vec3 spec = pow(max(0.,dot(n,h)),53.)*sun*shine*exposure;
        spec += rim*(.085*sky + sun*.245*wrap*exposure);
        #ifdef NEOPRENE
          // 水膜在掠射角映出同一片天空，皮肤和潜水服的粗糙度不同。
          vec3 reflected = reflect(-eye,n);
          vec3 film = mix(ground,panorama(reflected),smoothstep(-.24,.11,reflected.y));
          spec += film*(.017+.28*rim)*mix(1.,.34,skin);
          // 湿发的高光沿发绺拉长，侧逆光时保留发际轮廓。
          spec += hair*sun*exposure*wrap*pow(max(0.,dot(n,h)),13.)*(.061+.026*tuft);
          skin *= 1.-hair;
        #else
          spec += sky*cloth*.047*pow(max(0.,1.-dot(n,eye)),2.);
        #endif
        spec += skin*vec3(.32,.083,.037)*max(0.,-dot(n,uSun))*uExposure;
        vec3 color = (panel*shade+spec)*vAO*vAO;
        #ifdef DIVE
          if (vPoint.y<-.13) color = belowSurface(color,vPoint,n);
        #endif
        gl_FragColor = vec4(mist(color,vPoint),1.);
        ${outputColor}
      }
    `,
  })
}

const down = new THREE.Vector3(0,-1,0)
const identity = new THREE.Quaternion()

// 让四指沿圆弧包住握把，指腹原有的弯曲随收紧逐渐展平，避免指尖穿过杆心。
// 只在手势变化时更新指节所在的小段缓冲，深度通道和主画面共用同一套变形。
function handGrip(skin: THREE.SkinnedMesh) {
  const source = skin.geometry
  const geometry = skin.geometry = source.clone()
  const rest = source.getAttribute('position'), normal = source.getAttribute('normal')
  const p = geometry.getAttribute('position') as THREE.BufferAttribute
  const n = geometry.getAttribute('normal')
  const packed = n instanceof THREE.InterleavedBufferAttribute ? n.data : n
  const stride = packed instanceof THREE.InterleavedBuffer ? packed.stride : packed.itemSize
  const axis = new THREE.Vector3()
  function hand(side: number) {
    const fingers: number[] = []
    for (let i=0;i<rest.count;i++) {
      if (side*rest.getX(i)>.845 && rest.getZ(i)>=-.056) fingers.push(i)
    }
    const first = fingers[0], count = fingers[fingers.length-1]-first+1
    let previous = -1
    return (amount: number) => {
      if (amount===previous) return
      previous = amount
      const radius = .036
      for (const i of fingers) {
        const reach = side*rest.getX(i)-.845
        const angle = amount*reach/radius
        const sin = Math.sin(angle), cos = Math.cos(angle)
        const along = amount ? radius*sin/amount : reach
        const depth = amount ? radius*(cos-1)/amount : 0
        const offset = rest.getY(i)-.407-radius+.021*amount*THREE.MathUtils.smoothstep(reach,.015,.108)
        p.setX(i,side*(.845+along+offset*sin))
        p.setY(i,.407+radius+depth+offset*cos)
        // 法线来自量化的 Int8。旋转后先归一化，避免再次量化放大误差。
        axis.fromBufferAttribute(normal,i).normalize()
        n.setXYZ(i,axis.x*cos+side*axis.y*sin,axis.y*cos-side*axis.x*sin,axis.z)
      }
      p.addUpdateRange(3*first,3*count)
      packed.addUpdateRange(stride*first,stride*count)
      p.needsUpdate = packed.needsUpdate = true
    }
  }
  const left = hand(-1), right = hand(1)
  function grip(l: number, r: number) {
    left(l)
    right(r)
  }
  grip(1,1)
  return grip
}

// 两段骨骼用余弦定理定位肘或膝。目标在可及范围外时限制伸展，不缩放骨骼。
// 关节处的辅助骨跟随一半的局部旋转，深屈膝时仍能保留护膝和袖管的厚度。
function chain(bone: (name: string) => THREE.Bone, arm: boolean, side: number, flex: THREE.Vector4) {
  const suffix = side === 1 ? 'R' : 'L'
  const upper = bone((arm ? 'shoulder' : 'hip')+suffix)
  const lower = bone((arm ? 'elbow' : 'knee')+suffix)
  const end = bone((arm ? 'wrist' : 'ankle')+suffix)
  const top = bone((arm ? 'deltoid' : 'seat')+suffix)
  const mid = bone((arm ? 'sleeve' : 'pad')+suffix)
  const axis = arm ? new THREE.Vector3(side,0,0) : down
  const a = lower.position.length(), b = end.position.length()
  const channel = (arm ? 0 : 2) + (side>0 ? 1 : 0)
  const to = new THREE.Vector3(), bend = new THREE.Vector3(), delta = new THREE.Vector3()
  const inverse = new THREE.Quaternion()
  const joint = new THREE.Vector3(), reach = new THREE.Vector3()
  const start = new THREE.Vector3()
  function solve(origin: THREE.Vector3, parent: THREE.Quaternion, target: THREE.Vector3, pole: THREE.Vector3) {
    start.copy(upper.position).applyQuaternion(parent).add(origin)
    to.copy(target).sub(start)
    const distance = THREE.MathUtils.clamp(to.length(), Math.abs(a-b)+.001, a+b-.00015)
    flex.setComponent(channel,((a+b)**2-distance**2)/(4*a*b))
    to.normalize()
    const along = (a*a - b*b + distance*distance) / (2*distance)
    bend.copy(pole).addScaledVector(to,-pole.dot(to)).normalize()
    joint.copy(start).addScaledVector(to,along).addScaledVector(bend,Math.sqrt(Math.max(0,a*a-along*along)))
    reach.copy(start).addScaledVector(to,distance)
    inverse.copy(parent).invert()
    delta.copy(joint).sub(start).applyQuaternion(inverse).normalize()
    upper.quaternion.setFromUnitVectors(axis,delta)
    top.quaternion.slerpQuaternions(identity,upper.quaternion,.5)
    inverse.multiplyQuaternions(parent,upper.quaternion).invert()
    delta.copy(reach).sub(joint).applyQuaternion(inverse).normalize()
    lower.quaternion.setFromUnitVectors(axis,delta)
    mid.quaternion.slerpQuaternions(identity,lower.quaternion,.5)
    end.quaternion.identity()
  }
  function orient(q: THREE.Quaternion) {
    end.quaternion.copy(lower.quaternion).invert().multiply(inverse).multiply(q)
  }
  return { solve, orient, reach, joint, end, start }
}

export function rig(ctx: SetPiece) {
  if (!ctx.model) throw new Error('缺少运动员模型')
  const model = clone(ctx.model)
  const skin = model.getObjectByName('suit') as THREE.SkinnedMesh
  const grip = ctx.stage === 5 || ctx.stage === 1 || ctx.stage === 2 ? handGrip(skin) : undefined
  const flex = new THREE.Vector4(0,0,0,0)
  skin.material = suitMaterial(ctx,flex)
  skin.frustumCulled = false
  const bone = (name: string) => skin.skeleton.getBoneByName(name)!
  const spine = bone('spine'), head = bone('head'), hips = bone('hips')
  const limbs = [-1,1].map(side => ({
    side, arm: chain(bone,true,side,flex), leg: chain(bone,false,side,flex),
  }))
  return { model, spine, head, hips, limbs, grip }
}
