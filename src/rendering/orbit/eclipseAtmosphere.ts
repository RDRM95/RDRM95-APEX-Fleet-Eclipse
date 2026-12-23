// Render-only atmosphere. Distances are normalised to the globe radius so
// the battle, Shipyard and operation lenses can share the same cloud deck.
export const eclipseAtmosphere = /* glsl */ `
#ifdef ECLIPSE_ORBIT
uniform sampler2D cityMap;

// Positive travel from unit surface point n towards the eye or the sun to
// intersect a spherical shell at altitude h. This remains finite at the limb.
vec3 atHeight(vec3 n, vec3 dir, float h) {
  float mu = max(0.,dot(n,dir));
  return n + dir * (sqrt(max(0.,mu*mu + h*(2. + h))) - mu);
}

vec3 weatherFrame(vec3 p) {
  // Differential rotation shears weather fronts without sliding the ground.
  vec3 q = terrestrial*p;
  float a = spin*(1.11+.08*q.y*q.y);
  q.xz = mat2(cos(a),sin(a),-sin(a),cos(a))*q.xz;
  return q;
}

// Mix oblique projections of the same 3D point. No longitude wrap, lattice
// discontinuities or polar singularities. The last octave erodes cloud edges.
float weatherAt(vec3 p, float h, float lod) {
  vec3 q = weatherFrame(p);
  vec2 a = vec2(q.x+.59*q.z, q.y-.27*q.z) + vec2(.4+seed,.57);
  vec2 b = vec2(q.z-.81*q.x, q.y+.44*q.x) + vec2(.37,seed);
  vec4 large = textureLod(noiseMap,a*vec2(1.34,2.16),lod+1.);
  vec4 wind = textureLod(noiseMap,turn*b*2.6+.11*(large.rg-.5),lod+1.6);
  vec2 front = a+vec2(.17,.09)*(wind.rg-.5)+.065*(large.gr-.5);
  vec4 deck = textureLod(noiseMap,front*3.85,lod+2.24);
  vec4 broken = textureLod(noiseMap,turn*b*13.4+.094*deck.rg+.043*front,lod+3.98);
  vec4 mist = textureLod(noiseMap,front*41.7+.068*broken.rg+.08*h,lod+5.71);
  float w = .29*large.g+.17*wind.r+.26*deck.r+.14*broken.b+.14*mist.b;
  float vertical = abs(h-.42);
  return smoothstep(.483,.717,w-.43*vertical*vertical) * clouds;
}

vec3 eclipseSurface(vec3 n, vec3 v, vec3 soil, vec3 ocean, float land, vec2 uv,
                    vec4 ridge, vec4 detail, float altitude) {
  float incidence = dot(n,sun);
  float day = smoothstep(-.053,.098,incidence);
  float dusk = exp(-13.*abs(incidence+.014));
  float radial = clamp(-dot(v,n),0.,1.);
  float grazing = pow(max(0.,1.-radial),2.);
  float insolation = .026 + day*(.09+.93*sqrt(max(0.,incidence)));
  float lod = log2(max(.0001,512.*max(length(dFdx(n)),length(dFdy(n)))));
  float shadow = weatherAt(atHeight(n,sun,.0014),.36,lod);
  float forward = max(0.,dot(v,sun));
  float reflection = clamp(dot(reflect(v,n),sun),0.,1.);
  // The solar glitter path narrows away from the horizon. The sea has
  // distinct roughness at distance and calm specular flecks at close range.
  float glitter = mix(.57,1.12,detail.g) * (.43*pow(max(0.,reflection),41.)+.73*pow(max(0.,reflection),244.));
  vec3 seaLight = ocean * mix(vec3(.55,.68,.77),vec3(.83,1.,1.),ridge.b);
  seaLight += vec3(1.,.91,.74)*glitter;
  vec3 ground = mix(seaLight,soil*vec3(.89,.95,1.),land);
  ground *= insolation * (1. - .68*shadow);
  ground += air*(.026 + .148*grazing);
  ground += vec3(.007,.017,.043)*(1.-day)*(1.-land);
  bool burning = region==1 || region==14;
  vec3 cityTint = burning ? vec3(1.,.29,.08) :
    (region==2 || region==13 ? vec3(.415,.87,1.) : vec3(1.,.65,.26));
  float city;
  if(region==0 && mapped) {
    vec2 cityUV = chartUV(terrestrial*n,spin);
    float grid = atlas(cityMap,cityUV,vec2(1.),1.).r;
    float street = textureLod(noiseMap,cityUV*vec2(37.,19.),lod+2.).a;
    float glow = textureLod(cityMap,cityUV,max(3.,lod+1.6)).r;
    city = .18*glow + grid*(.31+1.45*street);
    cityTint = mix(cityTint, vec3(.83,.92,1.),smoothstep(.55,.92,street)*.78);
  } else {
    float coast = exp(-abs(altitude)*10.);
    city = smoothstep(.45,.81,.5*(ridge.r+detail.r)+.20*detail.g) * coast
           * (.07+smoothstep(.53,.945,texture2D(noiseMap,uv*3.48).a));
  }
  // Match the surface populations of the standard path. Keep the bright
  // Illium coast distinct from the sparse outposts on the colder worlds.
  if (region==13) city = min(1.,city*1.87+.12*ridge.b);
  if (region==4 || region==10 || region==15) city *= .18;
  if (burning) {
    float fires = smoothstep(.52,.73,ridge.b*.52+detail.r*.48);
    ground += vec3(1.,.135,.028)*fires*fires*land*(1.-day*.89);
  }
  float lights = city*land*(1.-smoothstep(-.152,.013,incidence));
  ground += cityTint*lights;

  // Back-to-front integration. Denser lower layers lie in the shadow of the
  // cloud itself, with a hotter forward-scattering edge on the upper deck.
  float optical = 0.;
  for(int i=0;i<5;++i) {
    float h = (float(i)+.5)*.2;
    vec3 p = atHeight(n,-v,.00028+.00286*h);
    float density = weatherAt(p,h,lod);
    float alpha = 1.-exp(-density*.69/max(.42,radial));
    float mu = dot(normalize(p),sun);
    float sunlit = smoothstep(-.085,.12,mu);
    vec3 scatter = mix(vec3(.33,.48,.66),vec3(.98,1.,1.),clamp(h*1.37-.43*density+.22,0.,1.));
    vec3 light = scatter*(.102+sunlit*(.19+.92*sqrt(max(0.,mu))));
    light += sunlit*.22*pow(max(0.,forward),12.);
    light += vec3(.84,.29,.064)*exp(-14.*abs(mu+.025))*(.21+.37*h);
    ground = mix(ground,light,alpha);
    optical += density;
  }
  // The last light reaches the stratosphere beyond the surface terminator.
  // Lower decks conceal street detail but catch diffuse light beneath.
  ground += cityTint*lights*(.17*min(1.,optical));
  ground += vec3(.97,.335,.084)*dusk*(.089+.078*optical);
  ground += air*(1.-day)*smoothstep(-.27,-.033,incidence)*(.047+.087*grazing);
  vec3 scatter = vec3(.054,.085,.13) + air*.53;
  return mix(ground, scatter*(.38+day), .05+.58*grazing);
}

// The shared solar visibility already accounts for both moons and the
// companion. Evaluate it once per camera, not three times per fragment.
vec3 eclipseHorizon(vec3 rgb, vec3 v, float facing, float ds, float disc) {
  rgb += limbLight(v,facing);
  float visibility = sunVisibility;
  float glare = .17*exp(-6.7*ds)+.42*exp(-10.*ds)+.47*exp(-27.*ds)+.94*exp(-73.*ds);
  float streak = .23*exp(-9.*ds - 450.*abs(v.y-sun.y));
  rgb += vec3(1.,.673,.337) * (glare+streak) * visibility;
  rgb += vec3(1.,.884,.632)*(1.-smoothstep(.008,.011,ds))*disc;
  rgb = min(vec3(.63),rgb) + .37*(1.-exp(-2.55*max(rgb-.63,vec3(0.))));
  return rgb + vec3(.58,.82,.955) * exp(-ds*110.) * visibility;
}
#endif
`
