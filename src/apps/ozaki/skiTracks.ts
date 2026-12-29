import * as THREE from 'three'
import { crevasses, gapLength } from './routes'
import { ankleHeight, stance } from './skiContact'
import type { RunPose } from './motion'
import type { SetPiece } from './outdoors'
import { boardTrail, trailShader } from './boardTrail'

export function skiTracks(ctx: SetPiece) {
  const trace = boardTrail(ctx)
  const axis = new THREE.Vector3()
  const current = new THREE.Vector4()
  return (gear: THREE.Group, run: RunPose, contact: boolean, impact: number, edge: number) => {
    axis.set(stance,0,0).applyQuaternion(gear.quaternion)
    const half = axis.x+axis.z*run.drift/Math.max(1,run.speed)
    const cut = Math.sin(edge)*(ankleHeight+.014)-.055*Math.tanh(edge*10)
    const center = run.x+half*cut/stance
    const load = contact ? .58+impact*.55 : 0
    current.set(center-half,center+half,load*(1+.65*run.lean),load*(1-.65*run.lean))
    trace(run.meters,current)
  }
}

export const trackShader = /* glsl */`
  uniform sampler2D uSnowShade;
  uniform vec4 uGate;
  uniform vec4 uGateCast[2];
  float gateShade(vec2 p, vec4 axes) {
    vec2 pole = axes.xy, cloth = axes.zw;
    float h = clamp(dot(p,pole)/max(.001,dot(pole,pole)),0.,2.4);
    float shaft = 1.-smoothstep(.02,.088,length(p-h*pole));
    float det = pole.x*cloth.y-pole.y*cloth.x;
    if (abs(det)<.01) return shaft;
    vec2 local = vec2(p.x*cloth.y-p.y*cloth.x,p.y*pole.x-p.x*pole.y)/det;
    vec2 edge = abs(local-vec2(1.84,.57))-vec2(.46,.54);
    return max(.72*shaft,.81*(1.-smoothstep(-.055,.055,max(edge.x,edge.y))));
  }
  float snowShadow(vec3 p) {
    vec2 uv = (vec2(p.x,-p.z)+20.)/vec2(40.,1280.);
    float shade = texture2D(uSnowShade,uv).r;
    vec2 at = p.xz-uGate.xz;
    if (uGate.w>0. && abs(at.y)<3.6 && abs(abs(at.x)-uGate.y)<4.) {
      float left = gateShade(at+vec2(uGate.y,0.),uGateCast[0]);
      float right = gateShade(at-vec2(uGate.y,0.),uGateCast[1]);
      shade = max(shade,uGate.w*max(left,right));
    }
    return shade;
  }
  float iceRim(float d) {
    vec3 at = abs(vec3(d)-vec3(${crevasses.map(n => (n+gapLength*.5).toFixed(2)).join(',')}));
    float away = min(at.x,min(at.y,at.z))-${(gapLength*.5).toFixed(2)};
    return 1.-smoothstep(.04,1.26,away);
  }

  ${trailShader}
  void carve(inout vec3 snow, inout vec3 n, float grain) {
    vec4 pair = sampleTrail(-vPoint.z);
    if (pair.z+pair.w <= 0.) return;
    vec2 dx = vec2(vPoint.x)-pair.xy;
    vec2 cut = abs(dx);
    vec2 weight = min(vec2(1.),pair.zw);
    vec2 core = 1.-smoothstep(vec2(.039),vec2(.079),cut);
    vec2 edge = 1.-smoothstep(vec2(.0),vec2(.04),abs(cut-.087));
    float furrow = dot(weight,core);
    float ridge = dot(weight,edge);
    snow *= 1.-furrow*.29+ridge*(.11+.16*grain);
    float slope = dot(sign(dx)*weight,edge-.49*core);
    n = normalize(mix(n,vec3(0.,.945,-.328),furrow*.48)-vec3(.51*slope,0.,0.));
  }
`
