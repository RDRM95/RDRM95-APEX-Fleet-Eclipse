// World-space rays: aim with the camera, never with the viewport.
// The procedural colours are display-referred in both the HDR and direct paths.
import { limbGLSL } from './depth';
import { eclipseAtmosphere } from './eclipseAtmosphere';
import { solSurface } from './sol';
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
  // A small far-plane margin keeps clipped skybox triangles intact under
  // MSAA. The backdrop never writes depth and sits behind all terrain.
  gl_Position = vec4(projected.xy,projected.w*.999998,projected.w);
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
uniform vec3 planet, sun, moon, companion, cluster;
uniform vec2 shell;
uniform float radius, moonRadius, spin, sunVisibility;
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
  // Emission behind the lane and cool reflection in front. Both layers
  // use the existing dust tile. No extra sky pass or noise fetches.
  float alignment = dot(v,cluster);
  if (alignment>.815) {
    float radius2 = 1.-alignment;
    float cavity = exp(-35.*radius2);
    float knot = smoothstep(.25,.73,.41*c.r+.32*d.b+.27*b.g);
    float screenDust = clamp(.74*darkness+.34*lane,0.,1.);
    vec3 clouds = region==7 ? vec3(.52,.115,.69) : vec3(.57,.153,.21);
    bg += clouds * cavity * (.076+.28*knot) * (1.-screenDust);
    bg += vec3(.42,.675,1.) * (.043+.29*wisps) * exp(-157.*radius2) * (1.-.55*lane);
    bg += vec3(.21,.31,.55) * (.13+knot*.8)*cavity*screenDust*(1.-darkness)*.45;
  }
  if (region==7) bg += vec3(.144,.041,.249)*(.38+wisps)*(.4+.6*b.y);
  return bg;
}

// NASA's maps place zero longitude at the horizontal centre. Correct
// derivatives at the date line so the mip sampler never blurs an entire seam.
vec2 chartUV(vec3 p, float rotation) {
  float lon = dot(p.xz,p.xz)<1e-12 ? 0. : atan(p.x,p.z);
  return .5 + vec2((lon-rotation)*.15915494, asin(clamp(p.y,-1.,1.))*.31830989);
}
vec4 atlas(sampler2D chart, vec2 uv, vec2 tiles, float footprint) {
  vec2 u = dFdx(uv), v = dFdy(uv);
  u.x -= round(u.x);
  v.x -= round(v.x);
  return textureGrad(chart,uv*tiles,u*tiles*footprint,v*tiles*footprint);
}

${limbGLSL}
${eclipseAtmosphere}
float crater(vec2 uv,vec2 light);

vec3 surface(vec3 n, vec3 v, float limb) {
  // The terrestrial map and cloud deck share the same geographic pole.
  vec3 axis = region==0 ? transpose(terrestrial)[2] : axisOfGlobe;
  vec3 x = region==0 ? transpose(terrestrial)[0] : normalize(cross(vec3(0.,1.,0.),axis));
  vec3 y = cross(axis,x);
  vec3 east = x*cos(spin)-axis*sin(spin);
  vec3 depth = axis*cos(spin)+x*sin(spin);
  vec2 uv = vec2(dot(n,east),dot(n,y))+vec2(seed,-seed*.71);
  // Different projections for the main land masses and the smaller ranges.
  // This breaks the east/west mirror and keeps detail at a grazing angle.
  float farSide = 1.+dot(n,depth);
  vec4 macro = texture2D(noiseMap,(uv+vec2(.093,-.13)*farSide)*.67 + .21);
  vec2 crossUV = uv + vec2(-.54,.41)*farSide;
  vec2 ranges = turn*crossUV*2.9 + .16*macro.rg;
  vec4 ridge = texture2D(noiseMap,ranges);
  vec4 detail = texture2D(noiseMap, (uv+vec2(.32,.67)*farSide)*14.3 + .14*ridge.gr);
  float rock = .54*macro.r + .18*ridge.g + .18*macro.b + .10*detail.b;
  float altitude = rock - sea;
  float land = smoothstep(-.008,.008,altitude);
  float latitude = abs(dot(n,y));
  float cosine = dot(n,sun);
  float noon = sqrt(max(0.,cosine));
  float day = smoothstep(-.058,.094,cosine);
  float mountain = smoothstep(.44,.73,.49*ridge.g+.27*macro.b+.24*detail.r);
  float climate = .52*macro.g+.21*mountain+.27*detail.b;
  float high = smoothstep(.245,.81,climate);
  float shelf = smoothstep(-.086,.01,altitude);
  vec3 ocean = mix(water*.68,water*vec3(1.13,2.18,1.78),shelf*shelf);
  vec3 soil = mix(shore*.82,terrain,high);
  float polar = smoothstep(.83,1.02,latitude+.14*ridge.g);
  vec3 tangent = sun-n*cosine;
  vec2 offset = vec2(dot(tangent,east),dot(tangent,y)) + vec2(-.54,.41)*dot(tangent,depth);

  vec2 geographic = vec2(0.);
  if (region==0 && mapped) {
    geographic = chartUV(terrestrial*n,spin);
    vec3 blueMarble = atlas(earthMap,geographic,vec2(1.),1.).rgb;
    float blue = blueMarble.b-max(blueMarble.g,blueMarble.r);
    land = 1.-smoothstep(-.004,.026,blue);
    soil = min(vec3(.91),blueMarble*vec3(1.04,1.19,1.15)+vec3(.019,.037,.041));
    ocean = vec3(.012,.071,.126)+blueMarble*vec3(.46,1.,1.12);
  } else if (region==1) {
    // Palaven: oxide-rich lowlands, exposed silver ridges and dark inland seas.
    soil = mix(vec3(.38,.19,.112),vec3(.88,.59,.337),high);
    soil = mix(soil,vec3(.72,.72,.68),mountain*mountain);
    ocean *= vec3(.76,.92,1.16);
  } else if (region==2) {
    // Thessia's silvery highlands stand above wide, turquoise shallows.
    soil = mix(vec3(.112,.346,.33),vec3(.75,.8,.94),.32*high+.68*mountain);
    ocean *= vec3(.53,1.12,1.04);
  }
  if (region==3) {
    // The red-brown equatorial band and asymmetric nitrogen ice plains of Pluto.
    vec3 face = normalize(vec3(.487,.575,-.658));
    vec3 right = normalize(cross(vec3(0.,1.,0.),face));
    vec3 local = vec3(dot(n,right),dot(n,cross(face,right)),dot(n,face));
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
    // No cloud shadow, atmosphere or city lights on Pluto.
    return max(vec3(.018,.012,.011),soil)*(.045+noon);
  }
  if (region==4 || region==10) {
    // Rannoch's stratified uplands and Tuchanka's broken, dusty badlands.
    float strata = .69*macro.b+.19*ridge.r+.12*detail.g;
    float plateau = smoothstep(.36,.44,strata)+smoothstep(.54,.57,strata)+smoothstep(.645,.7,strata);
    soil *= .81+.107*plateau+.13*mountain;
    if (region==10) {
      float ash = 1.-smoothstep(.27,.47,macro.g*.74+ridge.b*.26);
      soil = mix(soil,vec3(.265,.225,.207),ash*.78);
    }
  } else if (region==5) {
    // Sur'Kesh: river valleys cutting through the rainforest canopy.
    float valley = abs(.69*macro.g+.23*ridge.r+.08*detail.g-.53);
    soil = mix(vec3(.052,.176,.137),vec3(.46,.655,.29),high);
    soil *= .62+.38*smoothstep(.002,.042,valley);
  } else if (region==11 || region==12) {
    // Lowland crops, darker wooded uplands. Horizon has mauve vegetation.
    soil = mix(soil,shore*.71,mountain*.59);
  } else if (region==13) {
    soil = mix(soil,vec3(.32,.143,.25),mountain*.63);
  } else if (region==14) {
    soil *= vec3(.94,.87,.91);
  } else if (region==15) {
    // Noveria: turquoise pack ice and deep blue fractures.
    float rift = abs(.73*macro.r+.22*ridge.g+.05*detail.r-.49);
    soil = mix(vec3(.41,.604,.72),mix(soil,ice,.47),smoothstep(.0,.059,rift));
    ocean = mix(ocean,vec3(.38,.67,.774),shelf);
  }
  if (region!=0) soil = mix(soil,ice,polar);
#ifndef ORBIT_LITE
  // Estimate slope in the direction of the light from a second sample of
  // the same mipmapped ridge field. Earth's chart already has shaded relief.
  if (region!=0) {
    vec2 uphill = texture2D(noiseMap,ranges + turn*offset*.008).gb;
    float relief = dot(ridge.gb-uphill,vec2(.53,.69));
    soil *= 1.+clamp(relief,-.29,.235);
    if (region==10) soil *= 1.+crater(turn*uv*3.4,turn*offset)*1.43;
  }
#endif

#ifdef ECLIPSE_ORBIT
  if (region!=3) return eclipseSurface(n,v,soil,ocean,land,uv,ridge,detail,altitude);
#endif
  // Two wind scales advect the cirrus field, with a second, detached cloud
  // layer and shadow sample. Frequencies above the pixel footprint mip out.
  vec2 flow = turn * crossUV * vec2(.91,1.48) + spin*vec2(-.73,.12);
  vec4 wind = texture2D(noiseMap, .89*flow -.2 - .16*macro.gr);
  // Turbulence on two projections breaks up stretched cloud bands near
  // the poles without a date-line seam or extra noise lookups.
  vec2 storm = flow + .27*wind.rg + .064*wind.gb + .031*ridge.rb
    + .119*(macro.gr-.5) + .017*(detail.rg-.5);
  vec4 weather = texture2D(noiseMap, storm*1.87);
#ifdef ORBIT_LITE
  vec4 stratus = wind, cirrus = detail, projected = weather;
#else
  vec4 stratus = texture2D(noiseMap, turn*storm*6.18 + .04*weather.gr);
  vec4 cirrus = texture2D(noiseMap, storm*23.77 + .029*stratus.gb);
  // Offset the cloud deck toward the sun to sample the cast shadow.
  vec4 projected = texture2D(noiseMap, storm*1.87 + turn*offset*vec2(.91,1.48)*(.008/(.38+noon)));
#endif
  float fine = .17*stratus.r + .12*stratus.b + .09*cirrus.r + .04*cirrus.b;
  float cloud = .42*weather.r + .16*weather.b + fine;
  // Thin the deck where its projection becomes nearly edge-on, keeping
  // the same opacity for its cast shadow and night-time light occlusion.
  float projectedArea = abs(dot(n,.54*east-.41*y+depth));
  float density = clouds*(.52+.48*smoothstep(.0,.34,projectedArea));
  float cover = min(1.,smoothstep(.454,.655,cloud)*density);
  float shadow = smoothstep(.467,.61,.42*projected.r + .16*projected.b + fine)*density;
  float mu = clamp(-dot(n,v),0.,1.);
  float grazing = (1.-mu)*(1.-mu);
  float dusk = exp(-abs(cosine)*15.);
  float edge = exp(-limb*9.);
  float insolation = .047 + day*(.164+.852*noon);
  float reflection = max(0.,dot(reflect(v,n),sun));
  vec3 waterLight = vec3(.81,.8,.72) * (.22*pow(max(0.,reflection),28.)+.39*pow(max(0.,reflection),105.));
  vec3 albedo = mix(ocean + waterLight, soil, land) * (1.-.39*shadow);
  vec3 white = mix(vec3(.47,.59,.7),vec3(1.06,1.08,1.1),.4*stratus.g+.34*cirrus.b+.26*cover);
  albedo = mix(albedo, white, .94*cover);
  vec3 rgb = albedo * insolation;
  rgb += vec3(.82,.32,.085)*dusk*(.053+.37*cover);
  rgb += air*(.055+.18*day)*grazing;
  rgb += vec3(.008,.016,.038) + air*(.129+.136*day)*edge;

  // Small ports of light cluster near coasts on the night side.
  float city = smoothstep(.45,.815, (ridge.r+detail.r)*.5 + detail.g*.20) * exp(-abs(altitude)*10.);
  vec2 streets = (uv+vec2(.35,-.54)*farSide)*2.93 + .052*macro.rg;
  vec4 zones = region==0 && mapped ? atlas(noiseMap,geographic,vec2(9.,5.),1.) : texture2D(noiseMap,streets);
  float street = smoothstep(.53,.945,zones.a);
  vec3 glow = vec3(1.,.71,.365);
  if (region==0 && mapped) {
    rgb += vec3(.017,.038,.072)*(1.-land)*(1.-day);
    // Synthetic settlement clusters favour temperate ground; never use
    // the procedural coastline mask on the mapped continents.
    city = smoothstep(.38,.75,dot(zones.rgb,vec3(.42,.37,.21)))
      * smoothstep(.065,.154,soil.g)*(1.-smoothstep(.25,.47,soil.r));
  } else if (region==1 || region==14) {
    float fires = smoothstep(.53,.73,macro.g*.5+ridge.b*.3+detail.r*.2);
    rgb += vec3(1.,.135,.028)*fires*fires*land*(1.-day*.91)*(1.-cover*.61);
    glow = vec3(1.,.312,.072);
  } else if (region==2 || region==13) {
    glow = vec3(.415,.87,1.);
    if (region==13) city = min(1.,city*1.85+.22*mountain);
  } else if (region==4 || region==10 || region==15) {
    city *= .18;
  }
  rgb += glow * city * (street+.079) * (1.-day) * (1.-cover*.78) * land;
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
  if (region==16 && mapped && companionBody) {
    vec3 land = atlas(earthMap,chartUV(terrestrial*n,spin),vec2(1.),1.).rgb;
    // Weather, then a bright marine haze: from the Moon, Earth is mostly blue and white.
    vec2 w = chartUV(terrestrial*n,spin);
    vec4 front = atlas(noiseMap,w,vec2(3.,2.),1.), wisp = atlas(noiseMap,w+.03*front.rg,vec2(9.,5.),1.);
    float cloud = smoothstep(.47,.72,.62*front.r+.38*wisp.b);
    land = mix(land*1.45+vec3(.012,.035,.075),vec3(.93,.95,.97),.86*cloud);
    return land*(.02+1.1*lit)+vec3(.16,.40,.95)*pow(max(0.,1.-mu),3.)*(.03+1.2*lit);
  }
  if ((region==0 || region==16) && mapped) {
    vec3 local = lunar*n;
    vec2 uv = chartUV(local,0.);
    vec3 maria = atlas(moonMap,uv,vec2(1.),1.).rgb;
#ifndef ORBIT_LITE
    // High-pass the native image against a wider mip footprint to retain
    // crater rims in a small disc. Never add fictional impacts to Luna.
    vec3 broad = atlas(moonMap,uv,vec2(1.),3.5).rgb;
    maria += .36*(maria-broad);
#endif
    vec3 grain = texture2D(noiseMap,local.xy*3.92+local.z*.77).rgb;
    vec3 lunarAlbedo = max(vec3(.075),maria*1.48-.322);
    return vec3(.006,.011,.018) + lunarAlbedo*(bounce+lit*1.23)*(.927+.133*grain.b);
  }
  vec3 up = abs(center.y)>.9999 ? vec3(0.,0.,1.) : vec3(0.,1.,0.);
  vec3 x = normalize(cross(up,center));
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

${solSurface}

void main() {
  vec3 v = normalize(ray);
  float facing = dot(v,planet);
  float disc = sqrt(max(0.,1.-radius*radius));
  float h = radius>0. ? (disc-facing)/radius : 10.;
  float ds = distance(v,sun);
  float airDist = abs(h)*(.634/max(.1,radius));
  vec3 rgb;
  float source = smoothstep(-.002,.002,h);

#ifdef ORBIT_GLOBE
    #include <logdepthbuf_fragment>
    vec3 n = normalize(v*(facing-sqrt(max(0.,facing*facing+radius*radius-1.)))-planet);
    #ifdef SOL_SYSTEM
      rgb = region==16 ? satellite(v,planet,radius,false) : solSurface(n,v);
    #else
      rgb = surface(n,v,airDist);
    #endif
#else
    if (region == 8 || region == 9) {
      gl_FragColor = blendedOut(outerGalaxy(v),1.);
      return;
    }
    rgb = galaxy(v);
    if(moonRadius>0. && dot(v,moon)>sqrt(max(0.,1.-moonRadius*moonRadius))) {
      rgb = satellite(v,moon,moonRadius,region==16);
      source = 0.;
    }
    if(region==1 && dot(v,companion)>sqrt(max(0.,1.-companionRadius*companionRadius))) {
      rgb = satellite(v,companion,companionRadius,true);
      source = 0.;
    }
#endif

#ifdef ECLIPSE_ORBIT
  rgb = eclipseHorizon(rgb,v,facing,ds,source);
#else
  float twilight = exp(-6.7*ds)*sunVisibility;
  rgb += limbLight(v,facing);
  rgb += twilight*vec3(.172,.112,.04);
  float haze = .42*exp(-10.*ds) + .47*exp(-27.*ds) + .94*exp(-73.*ds);
  float streak = .28*exp(-9.*ds - 450.*abs(v.y-sun.y));
  rgb += vec3(1.,.667,.305) * (haze + streak)*sunVisibility;
  rgb += vec3(1.,.884,.632)*(1.-smoothstep(.008,.011,ds))*source;
  // Compress the atmosphere shoulder while retaining the white sun core.
  rgb = min(vec3(.63),rgb) + .37*(1.-exp(-2.55*max(rgb-.63,vec3(0.))));
  rgb += vec3(.58,.82,.955) * exp(-ds*110.)*sunVisibility;
#endif
#ifdef ARCTURUS
  // An orange giant with a granular photosphere. Anchor it to the actual
  // directional key so the station's silhouette matches the light source.
  float corona = exp(-6.8*ds);
  rgb += vec3(.72,.215,.055)*corona;
  if(ds<.074) {
    vec2 uv = vec2(dot(v-sun,normalize(vec3(.75,0.,.55))), v.y-sun.y);
    float grain = texture2D(noiseMap,uv*62.).b;
    float limb = smoothstep(.041,.072,ds);
    rgb = mix(rgb,vec3(1.,.82,.5)*(.87+.29*grain)-limb*vec3(.09,.29,.27),
              1.-smoothstep(.071,.073,ds));
  }
#endif
  // Sub-byte dither to keep long gradients from banding on 8-bit displays.
  float grain = fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5;
  gl_FragColor = blendedOut(rgb+grain/255.,1.);
}
`
