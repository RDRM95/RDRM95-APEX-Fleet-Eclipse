// World-space rays: aim with the camera, never with the viewport.
// The procedural colours are display-referred in both the HDR and direct paths.
import { eclipseAtmosphere } from './eclipseAtmosphere';
import { outerGalaxy } from './outerGalaxy';
import { SCENE_COLOUR_GLSL } from '../sceneColour';

export const globeVertex = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec3 ray;
uniform mat3 toSky;
void main() {
  vec4 world = modelMatrix * vec4(position,1.);
  ray = toSky*(world.xyz-cameraPosition);
  gl_Position = projectionMatrix*viewMatrix*world;
  #include <logdepthbuf_vertex>
}
`;

export const skyVertex = /* glsl */ `
varying vec3 ray;
uniform mat3 toSky;
void main() {
  ray = toSky*position;
  vec4 projected = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.);
  gl_Position = projected.xyww;
}
`

export const skyFragment = /* glsl */ `
varying vec3 ray;
${SCENE_COLOUR_GLSL}
#ifdef ORBIT_GLOBE
  #include <logdepthbuf_pars_fragment>
#endif
uniform sampler2D noiseMap, earthMap, moonMap;
uniform bool mapped;
uniform mat3 terrestrial, lunar;
uniform float companionRadius;
uniform vec3 air, shore, terrain, water, ice, axisOfGlobe;
uniform float sea, clouds, seed;
uniform vec3 planet, sun, moon, companion;
uniform float radius, moonRadius, spin;
uniform int region;
const mat2 turn = mat2(.819,.574,-.574,.819);

${outerGalaxy}

vec3 galaxy(vec3 v) {
  // Dust curtains viewed edge-on, looking along a warped stellar disc.

  vec3 axis = normalize(vec3(.17, .976, -.125));
  vec3 u = normalize(cross(axis, vec3(0.,0.,1.)));
  vec3 w = cross(u,axis);
  vec3 p = vec3(dot(v,u), dot(v,axis), dot(v,w));
  // Each octave winds an integer number of times around the stellar disc.
  // Derive the footprint from the ray rather than atan's discontinuity.
  float lod = log2(max(1e-5,length(dFdx(v))*512.));
#ifdef ECLIPSE_ORBIT
  vec3 polarBase = vec3(.004,.009,.018);
  vec3 polarTint = vec3(.011,.017,.032);
#else
  vec3 polarBase = vec3(.014,.03,.060);
  vec3 polarTint = vec3(.024,.048,.073);
#endif
  if(abs(p.y)>.79) {
    vec4 polar = texture2D(noiseMap,p.xz*.677);
    return polarBase + polarTint*polar.b;
  }
  float lon = atan(p.x, -p.z)*.15915494;
  float lat = p.y+.15*p.z;
  vec4 a = textureLod(noiseMap,vec2(lon*5.+.20,lat*.72),lod-.27);
  vec4 b = textureLod(noiseMap, vec2(6.,4.)*lon+turn*vec2(.404,lat*1.27)+.19*(a.xy-.5),lod+.5);
#ifdef ORBIT_LITE
  vec4 c = b, d = a;
#else
  vec4 c = textureLod(noiseMap, vec2(lon*22.+1.41,lat*3.8)+.23*(b.yx-.5)+a.xy*.17,lod+2.);
  vec4 d = textureLod(noiseMap, vec2(59.,41.)*lon+turn*vec2(4.65,lat*12.)+c.xy*.26,lod+3.84);
#endif
  float bulk = p.y -.155*(a.x-.5) + .092*(b.x-.5);
  float optical = bulk + .05*(c.x-.5) + .013*(d.x-.5);
  float veil = exp(-8.*abs(bulk));
  float strip = exp(-20.*abs(optical));
  float dust = a.y*.5 + b.y*.26 + c.y*.16 + d.y*.08 + c.z*.12 + d.z*.06;
  float lane = smoothstep(.31,.7,dust);
  float darkness = exp(-48.*abs(optical + .055*(b.g-.5) + .031*(d.r-.5))) * lane;
  float wisps = smoothstep(.22,.82, .46*a.r+.27*b.b+.17*c.r+.1*d.b);
  float luminous = (.24 + .96*wisps) * (veil*.36 + strip*.96);
  luminous *= (1.-.67*lane) * (1.-.98*darkness);
  float glints = max(0., textureLod(noiseMap,vec2(lon*33.,lat*5.6),lod+2.24).a-.62);
  vec3 cold = region==2?vec3(.12,.48,.48):vec3(.11,.29,.465);
  vec3 hot = region==1?vec3(.80,.27,.06):(region==2?vec3(.43,.25,.57):vec3(.47,.32,.25));
  vec3 light = mix(cold,hot, smoothstep(.30,.71,b.x*.25+a.r*.75));
  vec3 bg = vec3(.007,.015,.035) + vec3(.02,.054,.09) * (wisps+.33*c.g) * (.52+veil);
  bg += luminous * (light + vec3(.19,.24,.32)*glints);
  bg += .073*strip*lane*(1.-darkness)*vec3(.92,.62,.51);
#ifdef ECLIPSE_ORBIT
  float inner = exp(-3.16*(1.-dot(p,normalize(vec3(.22,.0,.975)))));
  float deep = 1.-smoothstep(.25,.58,abs(p.y));
  // The distant bulge lies behind the foreground dust lanes. Keep the high
  // latitudes clear of diffuse blue fog, with only fine, dim stellar grains.
  float extinction = exp(-1.8*lane-2.9*darkness);
  vec4 dustCloud = textureLod(noiseMap,vec2(lon*34.,lat*7.)+.085*d.gr,lod+2.83);
  float plume = pow(max(0.,dustCloud.g*(1.-dustCloud.r)),1.48);
  float halo = exp(-10.2*abs(optical+.04));
  bg *= vec3(.59,.54,.49)+vec3(.36)*strip;
  bg += vec3(.99,.68,.46) * extinction*halo*inner*(.11+.27*plume);
  bg += vec3(.48,.65,.86) * luminous*(.18+.86*plume)*deep;
  bg += vec3(.34,.25,.17)*lane*(1.-darkness)*halo*plume*deep;
#endif
  if(abs(p.y)>.64) {
    vec4 polar = textureLod(noiseMap,p.xz*.677,lod-.56);
    bg=mix(bg,polarBase + polarTint*polar.b,smoothstep(.64,.79,abs(p.y)));
  }
  if (region==7) bg += vec3(.19,.055,.31)*(.38+wisps)*(.4+.6*b.y);
  return bg;
}

// NASA's maps place zero longitude at the horizontal centre. Correct
// derivatives at the date line so the mip sampler never blurs an entire seam.
vec2 chartUV(vec3 p, float rotation) {
  float lon = dot(p.xz,p.xz)<1e-12 ? 0. : atan(p.x,p.z);
  return .5 + vec2((lon-rotation)*.15915494, asin(clamp(p.y,-1.,1.))*.31830989);
}
vec3 atlas(sampler2D chart, vec2 uv) {
  vec2 u = dFdx(uv), v = dFdy(uv);
  u.x -= round(u.x);
  v.x -= round(v.x);
  return textureGrad(chart,uv,u,v).rgb;
}

${eclipseAtmosphere}

vec3 surface(vec3 n, vec3 v, float limb) {
  vec3 x = normalize(cross(vec3(0.,1.,0.),axisOfGlobe));
  vec3 y = cross(axisOfGlobe,x);
  vec2 uv = vec2(dot(n,x*cos(spin)-axisOfGlobe*sin(spin)),dot(n,y))+vec2(seed,-seed*.71);
  vec4 macro = texture2D(noiseMap, uv*.67 + .21);
  vec4 ridge = texture2D(noiseMap, turn*uv*2.9 + .16*macro.rg);
  vec4 detail = texture2D(noiseMap, uv*14.3 + .22*ridge.gr);
  float rock = .54*macro.r + .18*ridge.g + .18*macro.b + .10*detail.b;
  float altitude = rock - sea;
  float land = smoothstep(-.007,.009,altitude);
  vec3 ocean = mix(water*.71,water*vec3(1.8,2.1,1.58),smoothstep(-.13,.01,altitude));
  vec3 soil = mix(shore, terrain, .45*macro.g+.23*ridge.g+.32*detail.b);
  soil = mix(soil,ice,smoothstep(.82,.98,abs(dot(n,y))+.14*ridge.g));

  if (region==0 && mapped) {
    vec3 blueMarble = atlas(earthMap,chartUV(terrestrial*n,spin));
    float blue = blueMarble.b-max(blueMarble.g,blueMarble.r);
    land = 1.-smoothstep(-.004,.026,blue);
    soil = min(vec3(.86),blueMarble*vec3(1.07,1.19,1.17)+vec3(.025,.04,.046));
    ocean = vec3(.012,.066,.148)+blueMarble*vec3(.48,.78,1.46);
  }
  if (region==1) {
    // Palaven's metallic highlands and copper coastal plains.
    soil *= vec3(1.2,.88,.69);
    ocean *= vec3(.75,1.07,1.45);
  }
  if (region==2) {
    // Cool-silver continents and a broad shallow sea on Thessia.
    soil *= vec3(.84,.98,1.16);
    ocean *= vec3(.52,1.04,1.12);
  }
  if (region==3) {
    // The red-brown equatorial band and asymmetric nitrogen ice plains of Pluto.
    vec3 face = normalize(vec3(.487,.575,-.658));
    vec3 east = normalize(cross(vec3(0.,1.,0.),face));
    vec3 local = vec3(dot(n,east),dot(n,cross(face,east)),dot(n,face));
    float lon = local.x*cos(spin)-local.z*sin(spin);
    // Project across a second axis to break up polar stretching.
    float facing = local.z*cos(spin)+local.x*sin(spin);
    vec3 cracks = texture2D(noiseMap,vec2(lon,facing)*1.76+.066*ridge.gr).rgb;
    vec3 micro = texture2D(noiseMap,vec2(lon,local.y)*4.71+.039*cracks.rb).rgb;
    float relief = .47*cracks.r + .53*micro.b;
    vec2 basin = vec2(lon,local.y) + .149*(ridge.rg-.5) + .098*(cracks.gb-.5) + .041*(micro.gr-.5);
    basin.x += .068;
    float lhs = length(vec2(basin.x+.135+.295*basin.y,basin.y)*vec2(1.31,.856));
    float rhs = length(vec2(basin.x-.091-.635*basin.y,basin.y-.065)*vec2(.975,1.21));
    float plain = 1.-smoothstep(.205,.261,lhs);
    float frost = max(plain,(1.-smoothstep(.129,.34,rhs))*(.37+.64*cracks.g));
    frost *= smoothstep(.62,.8,facing);
    float dark = 1.-smoothstep(.095,.24,abs(basin.y+.142-.18*ridge.g+.082*macro.r));
    soil = mix(vec3(.253,.114,.075),vec3(.905,.814,.732),mix(rock,relief,.58)+.21*local.y-dark*(.138+.341*cracks.b));
    soil *= .706+.604*relief;
    soil = mix(soil,vec3(.913,.815,.731)*(.746+.246*relief+.159*cracks.b),frost);
    land = 1.;
  }
  if (region==4) soil *= vec3(1.07,.94,.79);
  if (region==5) soil *= vec3(.78,1.21,.85);

#ifdef ECLIPSE_ORBIT
  if (region!=3) return eclipseSurface(n,v,soil,ocean,land,uv,ridge,detail,altitude);
#endif
  // Two wind scales advect the cirrus field, with a second, detached cloud
  // layer and shadow sample. Frequencies above the pixel footprint mip out.
  vec2 flow = turn * uv * vec2(1.1,1.8) + spin*vec2(-.73,.12);
  vec4 wind = texture2D(noiseMap, .89*flow -.2 - .16*macro.gr);
  vec2 storm = flow + .21*wind.rg + .064*wind.gb + .024*ridge.rb;
  vec4 weather = texture2D(noiseMap, storm*1.87);
#ifdef ORBIT_LITE
  vec4 stratus = wind, cirrus = detail;
#else
  vec4 stratus = texture2D(noiseMap, turn*storm*6.18 + .04*weather.gr);
  vec4 cirrus = texture2D(noiseMap, storm*23.77 + .029*stratus.gb);
#endif
  float cloud = .42*weather.r + .16*stratus.r + .16*weather.b + .115*stratus.b + .095*cirrus.r + .05*cirrus.b;
  float cover = smoothstep(.474,.685,cloud);
  cover *= clouds;
  float shadow = .6*stratus.b + .4*weather.r;
  float cosine = dot(n,sun);
  float day = smoothstep(-.091,.086,cosine);
  float grazing = pow(max(0.,1.-clamp(-dot(n,v),0.,1.)),2.);
  float dusk = exp(-abs(cosine)*12.);
  float edge = exp(-limb*9.);
  float insolation = min(1., .087 + day*(.17+.84*sqrt(max(0.,cosine))) + .13*edge);
  vec3 waterLight = vec3(.45,.61,.83) * pow(max(0.,dot(reflect(v,n), sun)), 28.);
  vec3 albedo = mix(ocean + waterLight, soil, land) * (1.-.3*shadow);
  vec3 white = mix(vec3(.26,.385,.53),vec3(.936,.956,1.),.49*stratus.g + .51*cirrus.b);
  albedo = mix(albedo, white, .89*cover);
  vec3 rgb = albedo * insolation;
  rgb += vec3(.62,.239,.058)*dusk*(.12+.42*cover);
  rgb += air*(.08+.13*day)*grazing;
  if (region==3) return rgb;
  rgb += vec3(.011,.021,.052) + air*.264*edge;

  // Small ports of light cluster near coasts on the night side.
  float city = smoothstep(.45,.815, (ridge.r+detail.r)*.5 + detail.g*.20) * exp(-abs(altitude)*10.);
  float street = smoothstep(.53,.945, texture2D(noiseMap, uv*3.48).a);
  vec3 glow = region==1?vec3(1.,.288,.086):vec3(1.,.71,.365);
  if (region==0 && mapped) {
    rgb += vec3(.021,.05,.102)*(1.-land)*(1.-day);
    city *= smoothstep(.058,.133,soil.g)*(1.-smoothstep(.29,.5,soil.r));
  }
  if (region==1) {
    float fires = smoothstep(.52,.72,macro.g*.5+ridge.b*.3+detail.r*.2);
    rgb += vec3(1.,.135,.028)*fires*fires*land*(1.-day*.89)*(1.-cover*.49);
  }
  rgb += glow * city * (street+.052) * (1.-day) * (1.-cover*.78) * land;
  return rgb;
}

float crater(vec2 uv,vec2 light) {
  vec4 sampleCell = textureLod(noiseMap, (floor(uv)+.5)/512., 0.);
  float r = sampleCell.a;
  vec2 dx = fract(uv)-.5 + .36*(fract(vec2(57.,16.)*r)-.5);
  float size = .047+.239*r*r;
  float dist = length(dx)/size;
  // Shaded bowl and thin ejecta ridge. Rotate the light lobe with the sun.
  float slope = dot(dx,light)/size;
  float bowl = 1.-smoothstep(.64,1.02,dist);
  float rim = 1.-smoothstep(.0,.24,abs(dist-1.03));
  float contrast = smoothstep(.12,.68,fract(27.*r));
  return contrast*((-.044-.183*slope)*bowl + (.055+.098*slope)*rim);
}

vec3 satellite(vec3 v, vec3 center, float r, bool companionBody) {
  float d = dot(v,center);
  vec3 n = normalize(v*(d-sqrt(max(0.,d*d+r*r-1.)))-center);
  // Solar phase from the same incident direction as the hulls. The
  // Lommel-Seeliger term gives airless regolith its soft, nearly flat limb.
  float mu = max(0.,-dot(v,n)), mu0 = max(0.,dot(n,sun));
  float bounce = .028+.05*max(0.,dot(n,planet));
  float lit = sqrt(max(0.,.28*mu0 + .72*mu0/max(.01,mu0+mu)));
  if (region==0 && mapped) {
    vec3 maria = atlas(moonMap,chartUV(lunar*n,0.));
    vec3 grain = texture2D(noiseMap,n.xy*3.92+n.z*.77).rgb;
    vec3 lunarAlbedo = max(vec3(.075),maria*1.48-.322);
    return vec3(.006,.011,.018) + lunarAlbedo*(bounce+lit*1.23)*(.927+.133*grain.b);
  }
  vec3 x = normalize(cross(vec3(0.,1.,0.),center));
  vec3 y = cross(center,x);
  vec2 uv = vec2(dot(n,x),dot(n,y));
  vec2 light = vec2(dot(sun,x),dot(sun,y));
  vec4 rock = texture2D(noiseMap,.87*uv);
  float hill = rock.r*.48+rock.b*.28+texture2D(noiseMap,3.7*uv).b*.24;
  vec2 worn = uv + (rock.gb-.5)*.016;
  hill += crater(worn*2.7,light)+crater(turn*worn*5.3,turn*light)+crater(worn*13.,light);
  vec3 stone = vec3(.73,.74,.81);
  if (region==1) {
    // Menae has colder, rougher regolith than the smaller, rust-rich Nanus.
    stone = companionBody ? vec3(.89,.604,.411) : vec3(.65,.71,.832);
    float fissure = abs(rock.g-.52+sin(uv.x*11.)*.087);
    hill *= 1.-.31*exp(-fissure*55.);
  }
  return vec3(.008,.014,.023) + stone*(bounce+1.37*lit)*max(.08,hill);
}

void main() {
  vec3 v = normalize(ray);
  float facing = dot(v,planet);
  float disc = sqrt(max(0.,1.-radius*radius));
  float h = radius>0. ? (disc-facing)/radius : 10.;
  float ds = distance(v,sun);
  float airDist = abs(h)*(.634/max(.1,radius));
  vec3 rgb;

#ifdef ORBIT_GLOBE
    #include <logdepthbuf_fragment>
    vec3 n = normalize(v*(facing-sqrt(max(0.,facing*facing+radius*radius-1.)))-planet);
    rgb = surface(n,v,airDist);
#else
    if (region == 8 || region == 9) {
      gl_FragColor = blendedOut(outerGalaxy(v),1.);
      return;
    }
    rgb = galaxy(v);
    if(dot(v,moon)>sqrt(max(0.,1.-moonRadius*moonRadius))) rgb = satellite(v,moon,moonRadius,false);
    if(region==1 && dot(v,companion)>sqrt(max(0.,1.-companionRadius*companionRadius))) rgb = satellite(v,companion,companionRadius,true);
#endif

#ifdef ECLIPSE_ORBIT
  rgb = eclipseHorizon(rgb,v,facing,ds);
#else
  float twilight = exp(-6.7*ds);
  float halo = exp(-airDist * (h<0.?39.:82.));
  float line = exp(-airDist * (h<0.?175.:530.));
  float optical = .32+.68*max(0.,dot(sun,normalize(v-disc*planet))*.55+.45);
  if(region==3) optical*=.12;
  rgb += optical*(air*(halo + .27*exp(-airDist*17.)) + line*vec3(.72,.865,1.));
  rgb += twilight*halo*vec3(.87,.473,.188);
  rgb += twilight*vec3(.172,.112,.04);
  float haze = .42*exp(-10.*ds) + .47*exp(-27.*ds) + .94*exp(-73.*ds);
  float streak = .28*exp(-9.*ds - 450.*abs(v.y-sun.y));
  rgb += vec3(1.,.667,.305) * (haze + streak);
  rgb += vec3(1.,.884,.632)*(1.-smoothstep(.008,.011,ds))*smoothstep(-.002,.002,h);
  // Compress the atmosphere shoulder while retaining the white sun core.
  rgb = min(vec3(.63),rgb) + .37*(1.-exp(-2.55*max(rgb-.63,vec3(0.))));
  rgb += vec3(.58,.82,.955) * exp(-ds*110.);
#endif
  // Sub-byte dither to keep long gradients from banding on 8-bit displays.
  float grain = fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5;
  gl_FragColor = blendedOut(rgb+grain/255.,1.);
}
`
