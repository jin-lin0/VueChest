// Pack the artist's surface choice into the spare byte alongside RGB.
export const finish = { lacquer: 0, gold: 1, leather: 2, cord: 3, cane: 4, ivory: 5, eye: 6, edge: 7, silk: 8 } as const
export const paint = (rgb: number, surface: keyof typeof finish) => rgb | (finish[surface] << 24)

// Use the same palette and draw call across the entire joint. The contour
// of the temper line is measured from the cutting edge on both blade faces.
export const armourShader = `
  uniform bool fineDetail;
  uniform float rival;
  flat varying int surfaceId;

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
        // The spokes intersect concentric reeds, alternating over and under.
        float ring = length(local.xz)*49.;
        float rib = atan(local.z,local.x)*15.2789;
        float resolve = 1.-smoothstep(.2,.65,max(fwidth(ring),fwidth(rib)));
        float plait = sin(3.14159*ring)*sin(3.14159*rib);
        albedo *= 1.+resolve*(.29*plait-.14*cos(6.28318*ring));
      }
    } else if (surfaceId == ${finish.ivory}) {
      polish = .14;
      albedo *= vec3(.92,.85,.74)+grain*.18;
    } else if (surfaceId == ${finish.eye}) {
      // The two lenses share a mirrored local frame. Blend the iris back
      // into a single glint when it becomes too small to resolve in combat.
      vec2 lens = vec2(abs(local.x)-.057, local.y-.026);
      float radius = length(lens);
      float focus = 1.-smoothstep(.008,.045,radius);
      emission = 1.12+.61*focus;
      polish = .08;
      if (fineDetail) {
        float pixel = max(fwidth(lens.x),fwidth(lens.y));
        float resolve = 1.-smoothstep(.002,.008,pixel);
        if (rival > .5) {
          float iris = 1.-smoothstep(.002,.002+pixel,abs(radius-.007));
          float pupil = 1.-smoothstep(.002,.002+pixel,radius);
          albedo *= 1.-resolve*(.56-.38*focus+.8*pupil);
          albedo += resolve*iris*vec3(.39,.31,.23);
        } else {
          // Shade under the sloping lid. Both eyes reflect the same light,
          // so only the lid follows the mirrored coordinate.
          float lid = smoothstep(-.004,.006,lens.y-.15*lens.x);
          float rim = 1.-smoothstep(.0007,.0007+pixel,abs(radius-.0075));
          float pupil = 1.-smoothstep(.002,.002+pixel,radius);
          vec2 reflection = vec2(sign(local.x)*lens.x,lens.y)-vec2(-.003,.0025);
          float glint = 1.-smoothstep(.001,.001+pixel,length(reflection));
          albedo *= (1.-resolve*(.38*lid+.36*rim))*(1.-.96*resolve*pupil);
          albedo += resolve*glint*vec3(.4,.44,.47);
        }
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
