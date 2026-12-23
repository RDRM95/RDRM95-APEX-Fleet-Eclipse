/**
 * External view of a dusty barred spiral, and a second view from within its
 * central stellar population. Ray directions are fixed in world space. Input
 * is the existing periodic noise tile with mip levels, output is display RGB.
 */
export const outerGalaxy = /* glsl */ `
mat2 ogRotation(float a) {
  float c = cos(a), s = sin(a);
  return mat2(c, s, -s, c);
}

// One world-space frame for each vista. The two axes on the sky span the
// apparent major and minor axes. The planet and ship cameras are free to roll.
vec3 ogFrame(vec3 rayDir, vec3 centre) {
  vec3 east = normalize(cross(centre, vec3(0.,1.,0.)));
  return vec3(dot(rayDir,east),dot(rayDir,cross(east,centre)),dot(rayDir,centre));
}

// Looking into the galactic centre from the Collector station. A hot,
// near-infrared stellar ridge behind two foreground extinction layers.
vec3 ogNucleus(vec3 direction) {
  vec3 p = ogFrame(direction, normalize(vec3(1350.,-350.,610.)));
  vec2 q = ogRotation(.31) * p.xy;
  float lod = log2(max(1.e-5, length(dFdx(direction))*512.));
  vec3 pole = vec3(.024,.016,.056);
  if (abs(q.y)>.988) return pole;
  // Integer turns make each noise octave repeat across the longitude seam,
  // avoiding both a seam and the stretching of a flat sky projection.
  vec2 sheet = vec2(atan(q.x,p.z)*.15915494,asin(clamp(q.y,-1.,1.))+.13*p.z);
  vec4 n = textureLod(noiseMap, sheet*vec2(5.,.78)+vec2(.512,.27), lod-.4);
  vec4 w = textureLod(noiseMap, sheet*vec2(10.,2.86) + n.gb*.21+vec2(.474,0.), lod+1.4);
#ifdef ORBIT_LITE
  vec4 k = w;
  vec4 h = n;
#else
  vec4 k = textureLod(noiseMap, sheet*vec2(27.,8.76)+w.rg*.16+vec2(.32,0.), lod+2.85);
  vec4 h = textureLod(noiseMap, sheet*vec2(104.,23.)+.083*k.gr+.042*w.rg+vec2(.115,0.), lod+4.22);
#endif
  float reach = .22 + .78*smoothstep(-.6,.95,p.z);
  float r = length(vec3(q.x*.65,q.y*1.54,1.-p.z));
  float glow = exp(-2.2*r);
  float y = q.y + .14*(n.x-.53) + .055*(w.r-.5) + .023*(k.b-.5);
  float ridge = exp(-5.9*abs(y));
  float column = .38*n.y + .27*w.b + .2*k.r + .15*h.g;
  float dust = smoothstep(.42,.679,column);
  float veil = exp(-6.3*abs(y+.081+.16*(w.r-.5)));
  float trans = exp(-2.72*dust*(veil+.24));
  float filaments = smoothstep(.284,.757,.28*n.b+.42*w.r+.2*k.g+.1*h.b);
  vec3 gas = mix(vec3(.35,.086,.21),vec3(1.,.495,.19), filaments);
  vec3 light = vec3(.021,.014,.041) + vec3(.086,.036,.107)*w.b;
  light += gas * (.21+.79*filaments)*ridge*reach;
  light += vec3(1.,.78,.52)*(.62*glow + .235*ridge*glow);
  light += vec3(.35,.52,.98)*filaments*exp(-5.1*abs(y-.26))*reach*.5;
  // Deeply embedded red filaments behind the nearer obscuring lane.
  // Hot knots on our side of the dust carry a colder line of reflected light.
  float cloudEdge = dust*(1.-dust)*4.;
  float lace = smoothstep(.39,.78,.48*k.g+.31*h.b+.21*n.g);
  light += vec3(.61,.095,.044)*ridge*reach*lace*(.27+.65*glow);
  light *= trans;
  light += vec3(.167,.28,.54)*cloudEdge*lace*veil*reach*.44;
  light += vec3(.92,.214,.062)*cloudEdge*veil*reach*.18;
  float d = distance(direction,normalize(vec3(1350.,-350.,610.)));
  light += vec3(1.,.62,.26)*exp(-d*10.)*(.22+.65*trans);
  light += vec3(1.,.849,.624)*exp(-d*61.)*1.86;
  return mix(light, pole, smoothstep(.8,.988,abs(q.y)));
}

// Sub-pixel clusters are integrated using their angular footprint. Their
// positions stay attached to the galaxy as the spectator changes lenses.
float ogClusters(vec2 grid, float pixel) {
  vec3 h = fract(floor(grid).xyx * vec3(.1031,.1030,.0973));
  h += dot(h,h.yzx+33.33);
  vec3 pick = fract((h.xxy+h.yzz)*h.zyx);
  vec2 offset = fract(grid)-.5-.68*(pick.xy-.5);
  float width = .0054 + .013*pick.z*pick.z;
  float area = width + .18*pixel*pixel;
  return exp(-dot(offset,offset)/area) * (width/area) * smoothstep(.36,.93,pick.z);
}

vec3 outerGalaxy(vec3 direction) {
  if (region == 9) return ogNucleus(direction);
  vec3 p = ogFrame(direction, normalize(vec3(.45,-.26,.85)));
  vec3 bg = vec3(.005,.009,.022) + vec3(.008,.016,.032)*smoothstep(-.07,1.,p.z);
  float dither = fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5;
  bg += vec3(dither/255.);
  // Intersect the ray with a receding, inclined disc. The near rim is wider
  // than its far counterpart. Separate spherical bulge and flattened bar
  // projections give the core height above the spiral and its dust lanes.
  vec2 plane = ogRotation(-.27)*p.xy/max(.47,p.z);
  float h = 1. - 1.14*plane.y;
  vec2 disk = vec2(plane.x,plane.y/.425) / max(.15,h*.516);
  float r = length(disk);
  float angular = length(plane);
  // Evaluate derivatives before per-pixel control flow. A fragment quad
  // straddling the cull plane still has a well-defined footprint.
  float pixel = max(length(dFdx(plane)), length(dFdy(plane)));
  float lod = log2(max(1.e-5, max(length(dFdx(disk)), length(dFdy(disk))) * 512.));
  if (p.z < .47) return bg;
  bg += vec3(.078,.056,.069)*exp(-6.2*angular);
  if (r > 1.86) return bg;

  // Wind a Cartesian turbulence field instead of sampling an angular
  // texture. No branch cut runs through the arms at longitude +/- pi.
  float phase = 2.94 * log(max(.7,(r+.093)/.343)) - .22;
  vec2 armUV = ogRotation(phase)*disk;
  vec4 broad = textureLod(noiseMap,armUV*.47+vec2(.31,.102),lod-1.);
  vec4 grain = textureLod(noiseMap,disk*1.09+broad.xy*.126,lod+.52);
  vec4 knots = textureLod(noiseMap,armUV*2.04+grain.yz*.145,lod+1.67);
  vec4 sparks = textureLod(noiseMap,plane*1.94+.74,log2(max(.001,pixel*910.)));
#ifdef ORBIT_LITE
  vec4 fil = knots;
  float clusters = 0.;
#else
  vec4 fil = textureLod(noiseMap,disk*6.35+.048*knots.gb+.05*grain.xy,lod+2.41);
  float clusters = ogClusters(plane*143.4,pixel*143.4);
#endif
  float structure = .21*broad.b+.26*grain.g+.28*knots.r+.25*fil.b;
  float clouds = smoothstep(.31,.684,structure);
  float disturbance = .17*(broad.g-.48)+.155*(grain.r-.5)+.084*(knots.g-.5)+.048*(fil.r-.5);
  float radius = r + .13*(broad.b-.5) + .082*(grain.g-.5);
  float edge = 1.-smoothstep(.49,1.36,radius);
  float taper = smoothstep(.117,.32,radius);
  float width = .046 + .175*r;
  float mainArm = (armUV.y + disturbance) / width;
  float spur = (armUV.x + disturbance*.92 + .12*armUV.y) / (width*.83);
  float mass = exp(-abs(mainArm)*1.42) + .55*exp(-abs(spur)*1.4);
  float dust = .47*broad.r + .21*grain.b + .16*knots.b + .16*fil.g;
  float lane = exp(-2.68*abs(mainArm+.57*sign(armUV.x)))+.53*exp(-2.4*abs(spur-.51*sign(armUV.y)));
  float extinction = smoothstep(.36,.695,dust);
  float stars = smoothstep(.625,.928,sparks.a)+.43*smoothstep(.64,.94,fil.a);
  float formation = smoothstep(.466,.718,.42*knots.b+.23*grain.r+.35*fil.r);
  float nursery = formation * formation * smoothstep(.28,.64,clouds);

  vec3 warm = vec3(.91,.684,.462);
  vec3 icy = mix(vec3(.264,.401,.792),vec3(.632,.818,1.),clouds);
  vec3 tint = mix(warm, icy, smoothstep(.16,.7,radius));
  float old = exp(-2.26*r) * (.44+.12*clouds);
  float young = taper * mass * (.19+.68*clouds);
  vec3 discLight = edge*(tint*old + icy*young);
  discLight += vec3(.94,.114,.26)*edge*nursery*taper*(.092+mass*.78);
  discLight += vec3(.69,.824,1.)*stars*edge*(old*.52+young*.93);
  // Separate the blue arm from its red star-forming edge. Foreground
  // dust obscures the old population, leaving just a thin illuminated seam.
  float seam = extinction*(1.-extinction)*4.*lane*edge;
  discLight += vec3(1.,.174,.127)*seam*formation*(.093+.54*young);
  discLight *= exp(-extinction*(.72+1.35*lane)*taper);
  discLight += vec3(.205,.35,.68)*seam*stars*(.147+young);
  discLight += vec3(.69,.846,1.)*clusters*edge*(.071+old*.25+young*1.36);

  vec2 major = ogRotation(-.22)*disk;
  float bar = length(major*vec2(3.38,10.3));
  float core = length(plane*vec2(12.4,17.1));
  vec3 bulge = warm * (.56*exp(-bar*.96) + .435*exp(-core*.67));
  bulge += vec3(1.,.91,.712) * .84*exp(-core*2.8);
  float fringe = exp(-34.*abs(plane.y+.031+disturbance*.3));
  // Several thin, broken clouds against the bright near face of the bulge.
  float gaps = smoothstep(.21,.83,.56*fil.g+.44*grain.r);
  bulge *= exp(-fringe*extinction*(1.17+1.94*gaps));
  return bg + (discLight + bulge) * (1.-smoothstep(1.25,1.86,r));
}
`;
