// Patterns are sampled on the undistorted cut of the fabric. Neither the
// width of a gold thread nor the crescent depends on the cloth's tessellation.
export const brocade = `
  varying vec2 panel;
  uniform float rival;

  float stitch(float d, float width) {
    float aa = max(.0001, .64 * fwidth(d));
    return 1. - smoothstep(width-aa, width+aa, abs(d));
  }

  vec3 embroider(vec3 dye, float thread) {
    float hem = min(.5-abs(panel.y-.5), (1.-panel.x)*1.8);
    vec3 silk = dye * (.74 + .37*thread);
    vec3 wire = mix(vec3(.56,.26,.09),vec3(1.,.85,.53),thread);
    #ifdef MANTLE
      // A double guard stripe, linked diamonds and a small central seal.
      float lozenge = abs(fract(panel.x*16.)-.5)*.077+abs(hem-.073);
      float gold = max(stitch(hem-.04,.009), stitch(hem-.106,.003));
      gold = max(gold,stitch(lozenge-.026,.005));
      vec2 p = vec2(panel.y-.5,(.435-panel.x)*2.32);
      float r = length(p);
      float circle = max(stitch(r-.273,.007),stitch(r-.296,.003));
      float notch = abs(p.y)+abs(p.x);
      circle *= smoothstep(.278,.32,notch);
      vec2 moon = p+vec2(.029,.009);
      float lunar = max(length(moon)-.209,.183-length(moon-vec2(.077,.068)));
      float star = abs(p.x-.067)+.61*abs(p.y-.075);
      float crest = max(stitch(star,.032),1.-smoothstep(-.007,.007,lunar));
      // Opposing pairs of swept horns around a lozenge.
      vec2 horn = vec2(abs(p.x),p.y);
      float prong = abs(horn.x-.083-2.17*horn.y*horn.y);
      float taper = max(0.,.044-.89*horn.y*horn.y);
      float horns = stitch(prong,taper)*(1.-smoothstep(.18,.218,abs(p.y)));
      float boss = max(horns,stitch(abs(p.x)+.52*abs(p.y),.043));
      gold = max(gold,max(circle,mix(crest,boss,rival)));
      // Nested wave arcs fade away under the emblem.
      vec2 tile = vec2(panel.y*5.,panel.x*10.);
      float row = floor(tile.y);
      vec2 q = vec2(fract(tile.x+row*.5)-.5, fract(tile.y)*.52);
      float arc = length(q);
      float waves = max(stitch(arc-.48,.014),stitch(arc-.37,.014));
      silk += vec3(.095,.085,.06)*waves*smoothstep(.31,.37,r)*smoothstep(.1,.14,hem);
    #else
      float gold = .76*stitch(hem-.074,.016);
    #endif
    return mix(silk,wire,gold);
  }
`
