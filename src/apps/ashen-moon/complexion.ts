// All portrait details live in millimetres in head space. Keep the dark
// accents readable through the moving shadow of the brim, and filter the
// smaller ones as the camera pulls back.
export const complexion = `
  uniform mat4 modelMatrix;
  float bell(float x) { return exp(-x*x); }

  // Unwrap in millimetres around the cheeks, with the seam under the hair.
  vec2 skinUV(vec3 p) {
    return vec2(92.*atan(p.x,p.z),p.y);
  }

  vec3 cornea(vec3 white, vec2 p, float pixel, float diffuse, vec3 view, vec3 halfLight) {
    // A slight glance in the same direction in both eyes.
    vec2 uv = p - vec2(sign(p.x)*32.+1.25,15.35);
    float r = length(uv);
    float iris = 1.-smoothstep(5.4-pixel,5.9+pixel,r);
    float pupil = 1.-smoothstep(2.1-pixel,2.7+pixel,r);
    // The iris falls into shadow at the lash line and the outer limbus.
    // Filter the radial fibres separately from the broad amber crescent.
    float amber = bell((r-3.9)/1.28)*(1.-smoothstep(-3.,2.6,uv.y));
    if (fineDetail && pixel<.8 && r>1.) {
      float angle = atan(uv.y,uv.x);
      float fibres = sin(31.*angle+.7*r)+.55*sin(53.*angle-1.7*r);
      amber *= 1.+.21*fibres*(1.-smoothstep(.2,.8,pixel));
    }
    vec3 brown = vec3(.12,.079,.059)+amber*vec3(.34,.18,.062);
    brown *= 1.-.48*smoothstep(4.45,5.5,r);
    float corner = smoothstep(7.,15.,abs(abs(p.x)-32.));
    vec3 sclera = white*vec3(.62,.66,.73)*(.85+.2*diffuse-.32*corner);
    // Warm the lacrimal lake at the nasal corner only.
    sclera *= mix(vec3(.94,.58,.54),vec3(1.),smoothstep(17.,22.,abs(p.x)));
    vec3 eye = mix(sclera,brown,iris);
    eye = mix(eye,vec3(.027,.022,.031),pupil);
    // The lid mesh follows the socket. Give the clear layer over the iris
    // its own spherical normal, in the same world frame as the sky key.
    const float radius = 7.8;
    vec3 dome = vec3(uv,sqrt(max(1.,radius*radius-r*r)));
    vec3 n = normalize(mat3(modelMatrix)*dome);
    vec3 delta = radius*(n-halfLight);
    // Broaden a subpixel glint and attenuate it by its filtered width.
    // Fade at the limbus and when even the pupil becomes unresolved.
    float cap = 1.-smoothstep(4.5,5.9,r);
    float footprint = pixel*pixel;
    float reflection = exp(-dot(delta,delta)/(.74+footprint))*inversesqrt(1.+.8*footprint)*cap;
    reflection *= 1.-smoothstep(2.5,5.,pixel);
    float sky = smoothstep(.02,.72,reflect(-view,n).y)*cap;
    return eye + vec3(.65,.84,1.)*(.072*sky/(1.+.19*pixel)+.96*reflection);
  }

  vec3 complexion(vec3 tint, vec3 n, vec3 view, float ao, float grain) {
    vec3 p = local*1000.;
    float u = abs(p.x), y = p.y;
    float pixel = clamp(.55*length(fwidth(p.xy)),.2,5.);
    float detail = 1.-smoothstep(.55,2.1,pixel);
    vec3 key = normalize(vec3(-.8,.56,.32));
    float diffuse = dot(n,key);
    vec3 halfLight = normalize(view+key);
    if (surfaceId == EYE_ID) return cornea(tint,p.xy,pixel,diffuse,view,halfLight);

    float rim = pow(1.-clamp(dot(n,view),0.,1.),3.);
    float sheen = pow(max(0.,dot(n,halfLight)),25.);
    vec3 cool = vec3(.44,.73,.92);
    float moon = max(0.,dot(n,sunDirection))*ao;

    if (surfaceId == HAIR_ID) {
      float strand = sin(2.45*p.x+.62*p.y+1.18*p.z+grain*9.);
      return tint*(.58+.32*diffuse+.18*detail*strand)
        + cool*(.1*rim+.065*sheen+.22*moon);
    }

    // Soft sky key and warm bounce from below. Avoid the sharp horizon
    // reflection of the armour and wrap the red channel into the terminator.
    vec3 light = vec3(.28,.23,.23)+vec3(.66,.68,.72)*max(0.,.31+.69*diffuse);
    light += vec3(.15,.063,.042)*max(0.,-n.y);
    light += cool*moon*.46;
    float shade = 1.-.52*smoothstep(21.,80.,y);
    shade *= .71+.29*smoothstep(-102.,-67.,y);
    if (p.z>46.) {
      vec3 baseSkin = tint;
      // Eye sockets, tear trough, cheek flush and a gently broken brow edge.
      float socket = bell((u-31.)/20.)*bell((y-20.)/12.);
      float flush = bell((u-43.)/18.)*bell((y+8.)/16.);
      tint *= mix(vec3(1.),vec3(.82,.66,.61),socket);
      tint *= mix(vec3(1.),vec3(1.05,.92,.93),flush);
      float arch = 31.+.22*(u-12.)-.59*max(0.,u-40.)+sign(p.x)*.61;
      float strands = sin(.95*u-1.4*y+.024*u*u+3.*grain);
      float width = (2.9+.66*bell((u-23.)/10.))*(1.-smoothstep(37.,56.,u));
      float brow = (1.-smoothstep(width-.9-pixel,width+1.1+pixel,
                     abs(y-arch)+detail*(grain-.5+.48*strands)))
                   *smoothstep(8.,15.,u)*(1.-smoothstep(49.,55.,u));
      tint = mix(tint,vec3(.103,.067,.062)*(.85+.52*grain+.3*detail*strands),brow);

      float nostril = length(vec2((u-10.)*.49,y+31.3-.29*(u-10.)));
      tint = mix(tint,vec3(.18,.073,.056),1.-smoothstep(1.1-.4*pixel,2.3+.55*pixel,nostril));
      tint *= 1.-.22*bell((y+33.)/3.7)*bell(u/17.);

      // A narrow shadow follows the upper lip. Let the cheeks keep their
      // softer falloff instead of darkening the whole lower face.
      float fold = u-17.+.48*(y+28.);
      tint *= 1.-.072*bell(fold/3.3)*bell((y+39.)/14.);
      float seam = y+53.-1.3*bell((u-8.)/6.)+1.5*bell((u-24.)/5.);
      float roll = (seam>0. ? 5.+1.7*bell((u-6.)/4.) : 7.)*(1.-smoothstep(9.,26.,u));
      float ends = 1.-smoothstep(21.,27.,u);
      float lip = ends*(1.-smoothstep(roll-1.-pixel,roll+1.+pixel,abs(seam)));
      // The upper lip turns away from the sky. Catch a soft highlight
      // on the fuller lower lip, away from the shadow of the seam.
      float lower = smoothstep(-1.,3.,-seam);
      vec3 vermilion = mix(vec3(.64,.32,.27),vec3(.77,.415,.35),lower);
      tint = mix(tint,vermilion*(.92+.08*grain),lip);
      tint *= 1.-.69*ends*bell(seam/(1.+.42*pixel));
      float jaw = smoothstep(52.,83.,-y)*(.55+.45*smoothstep(18.,42.,u));
      tint *= 1.-jaw*(.12+detail*.17*grain);
      // Fade the stubble out before the side of the jaw turns into the neck.
      float face = smoothstep(46.,67.,p.z);
      tint = mix(baseSkin,tint,face);
      sheen *= mix(1.,.64+lip*lower,face);
    }
    if (fineDetail && detail>0.) {
      // Turn the finer pattern across the tint and offset it locally so
      // the small noise tile never repeats in straight rows on the cheek.
      vec2 uv = mat2(.86,-.51,.51,.86)*skinUV(p)+vec2(3.9,2.6)*(grain-.5);
      float pores = texture2D(noiseMap,uv*.16).r;
      tint *= 1.+((grain-.5)*.083+(pores-.5)*.12)*detail;
    }
    return tint*light*shade+vec3(.94,.85,.77)*sheen*.088*shade+cool*(.074+moon*.11)*rim;
  }
`
