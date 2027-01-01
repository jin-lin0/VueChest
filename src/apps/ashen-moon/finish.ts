import { complexion } from './complexion'

// Pack the artist's surface choice into the spare byte alongside RGB.
export const finish = { lacquer: 0, gold: 1, leather: 2, cord: 3, cane: 4, ivory: 5, eye: 6, edge: 7, silk: 8, skin: 9, hair: 10 } as const
export const paint = (rgb: number, surface: keyof typeof finish) => rgb | (finish[surface] << 24)

// Use the same palette and draw call across the entire joint. The contour
// of the temper line is measured from the cutting edge on both blade faces.
export const armourShader = `
  uniform bool fineDetail;
  uniform float rival;
  flat varying int surfaceId;
  const int SKIN_ID = ${finish.skin};
  const int HAIR_ID = ${finish.hair};
  const int EYE_ID = ${finish.eye};
  ${complexion}
  bool portrait() {
    return surfaceId == SKIN_ID || surfaceId == HAIR_ID ||
           (surfaceId == EYE_ID && rival < .5);
  }

  void finishSurface(inout vec3 albedo, inout float polish, inout vec3 specular,
                     inout float emission, float grain) {
    if (surfaceId == ${finish.gold}) {
      specular = vec3(1.,.84,.51);
      polish = .97;
      albedo *= .85+.24*grain;
    } else if (surfaceId == ${finish.leather}) {
      polish = .1;
      albedo *= .83+.34*grain;
    } else if (surfaceId == ${finish.cord}) {
      polish = .045;
      albedo *= .74+.51*grain;
    } else if (surfaceId == ${finish.silk}) {
      polish = .16;
      specular = vec3(1.,.66,.48);
      albedo *= .82+.36*grain;
      if (fineDetail) {
        // Keep the twill attached to the neck. Fade it below the pixel scale.
        float yarn = dot(local,vec3(86.,153.,-68.));
        float resolve = 1.-smoothstep(.23,.5,fwidth(yarn));
        albedo *= 1.+.105*resolve*sin(6.28318*yarn);
      }
    } else if (surfaceId == ${finish.cane}) {
      polish = .22;
      if (fineDetail) {
        // Narrow courses outside the brass binding. Filter the rings and
        // the alternating weave independently at grazing angles.
        float radius = length(local.xz);
        float ring = radius>.203 ? (radius-.203)/.007 : (radius-.194)/.017;
        float pixel = fwidth(ring);
        float reed = 1.-smoothstep(.035,.13+.5*pixel,abs(fract(ring+.5)-.5));
        float rib = atan(local.z,local.x)*15.2789;
        float resolve = 1.-smoothstep(.25,.85,max(pixel,fwidth(rib)));
        float plait = sin(3.14159*ring)*sin(3.14159*rib);
        albedo *= 1.+resolve*.27*plait+(.44*reed-.07)*(1.-smoothstep(.15,.72,pixel));
      }
    } else if (surfaceId == ${finish.ivory}) {
      polish = .14;
      albedo *= vec3(.92,.85,.74)+grain*.18;
    } else if (surfaceId == EYE_ID && rival > .5) {
      // The demon mask retains its glowing lenses.
      vec2 lens = vec2(abs(local.x)-.057, local.y-.026);
      float radius = length(lens);
      float focus = 1.-smoothstep(.008,.045,radius);
      emission = 1.12+.61*focus;
      polish = .08;
      if (fineDetail) {
        float pixel = max(fwidth(lens.x),fwidth(lens.y));
        float resolve = 1.-smoothstep(.002,.008,pixel);
        float iris = 1.-smoothstep(.002,.002+pixel,abs(radius-.007));
        float pupil = 1.-smoothstep(.002,.002+pixel,radius);
        albedo *= 1.-resolve*(.56-.38*focus+.8*pupil);
        albedo += resolve*iris*vec3(.39,.31,.23);
      }
    } else if (surfaceId == ${finish.edge}) {
      float across = abs(local.x)/.015;
      float wave = .41+.11*sin(local.z*33.+sin(local.z*18.))+.044*sin(local.z*79.);
      float aa = clamp(fwidth(across)*.6,.01,.47);
      float bevel = 1.-smoothstep(wave-aa,wave+aa,across);
      float line = 1.-smoothstep(.03,.07+aa,abs(across-wave));
      emission = .19+.6*bevel+.37*line;
      albedo = mix(albedo*.74,albedo,bevel)+vec3(.18,.21,.24)*line;
      polish = .94;
    } else {
      polish *= .68+.29*grain;
    }
  }
`

// Keep the bright core in the optical flare, with headroom for detail in
// the nearby metal, brocade and wet stone even during simultaneous hits.
export const highlightShader = `
  vec3 rollOff(vec3 color) {
    vec3 excess = max(color-.69,0.);
    return color-excess*excess/(excess+.31);
  }
`
