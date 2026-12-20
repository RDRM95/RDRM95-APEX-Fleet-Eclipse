import { eclipseEnabled } from './eclipse';

export type EclipseSurface = 'plates' | 'casting' | 'carapace' | 'enamel';
type Shader = { vertexShader: string; fragmentShader: string };

/** A material can survive a quality change between two WebGL contexts. Keep
 * the damage, construction and inspection programs on the same recipe. */
export function hullProgramKey(base: string): string {
  return eclipseEnabled() ? base + '|eclipse-alloy-1' : base;
}

// One render unit is 100 m on the authored hull. The yard fits each class
// into a one-unit volume, and Reaper limbs have additional model scales.
// Convert the physical coating depth to view units before taking its slope.
// No time, camera position or instance index enters the material patterns.
const ALLOY = /* glsl */ `
varying vec3 vPlatePos;
varying float vCoatingScale;
vec2 ecPick(vec2 cell) {
  vec3 p = fract(cell.xyx * vec3(.1031, .1030, .0973));
  p += dot(p, p.yzx + 33.33);
  return fract((p.xx + p.yz) * p.zy);
}
float ecNoise(vec2 p) {
  vec2 i = floor(p), t = fract(p);
  t = t * t * (3.0 - 2.0 * t);
  return mix(mix(ecPick(i).x, ecPick(i + vec2(1., 0.)).x, t.x),
             mix(ecPick(i + vec2(0., 1.)).x, ecPick(i + 1.).x, t.x), t.y) - .5;
}
// Analytic coverage keeps a groove from widening to a full pixel as the
// camera pulls back. All widths and filter radii use the same coordinates.
float ecLine(float d, float radius, float pixel) {
  float w = max(pixel * .62, .0001);
  return (1. - smoothstep(radius - w, radius + w, abs(d))) * min(1., 1.65 * radius / w);
}
`;

// A plate broadside and fine inspection share a single set of cells. Keep
// the low frequencies as the hull recedes. The smaller anti-slip tread,
// broken paint, ventilation louvres and captive fasteners fade separately.
const PLATES = /* glsl */ `
  vec3 dir = abs(vPlateNormal);
  vec2 plane = dir.x > max(dir.y, dir.z) ? vPlatePos.zy :
               dir.y > dir.z ? vPlatePos.zx : vPlatePos.xy;
  vec2 g = plane * vec2(4., 8.5);
  vec2 footprint = fwidth(g);
  float pixels = max(footprint.x, footprint.y);
  float plates = 1. - smoothstep(.14, .48, pixels);
  float detail = 1. - smoothstep(.028, .125, pixels);
  float micro = 1. - smoothstep(.009, .042, pixels);
  if (plates > 0.) {
    // Vary the arrangement of longitudinal strakes. Derivatives above
    // precede these discontinuities across the sides of each panel.
    vec2 row = ecPick(vec2(floor(g.y), 21.35));
    g.x = g.x * (.65 + row.x * .62) + row.y;
    vec2 cell = floor(g), f = fract(g);
    vec2 pick = ecPick(cell);
    vec2 inset = min(f, 1. - f) * vec2(2.125, 1.);
    float d = min(inset.x, inset.y);
    float aa = max(.003, pixels);
    float seam = ecLine(d, .0175, aa);
    float lip = ecLine(d - .046, .012, aa);
    float grime = 1. - smoothstep(.0, .21, d);
    float exposed = 0.;
    float recess = 0.;
    float marking = 0.;
    float paint = 1.0;
    plRelief += .00088 * smoothstep(.0, .055, d) * plates;
    if (detail > 0.) {
      // Bevelled access covers, some with a heat exchanger under the grille.
      vec2 q = vec2(pick.y > .5 ? f.x : 1. - f.x, f.y);
      vec2 p = abs(q - vec2(.246, .49)) * vec2(2.125, 1.);
      float door = max(max(p.x - .31, p.y - .288), (p.x + p.y - .526) * .707);
      float cover = smoothstep(.675, .832, pick.x) * detail;
      float well = cover * (1. - smoothstep(-aa, aa, door));
      float surround = cover * ecLine(door, .012, aa);
      float intake = ecLine(fract(q.x * 15.) - .5, .235, footprint.x * 15.) *
                     (1. - smoothstep(.009, .03, footprint.x)) * step(.62, pick.y);
      float fin = well * intake * (1. - smoothstep(-.13, -.03, door));
      // A smaller flush port sits on a different set of panels.
      float port = length((q - vec2(.794, .36)) * vec2(2.125, 1.));
      float ring = ecLine(port - .107, .021, aa) * step(.832, pick.y) * detail;
      vec2 pin = inset - vec2(.078, .079);
      float stud = ecLine(length(pin), .023, aa) * micro;
      float clips = ecLine(abs(f.x - .5) - .33, .036, footprint.x)
                  * ecLine(inset.y - .051, .019, footprint.y) * micro;
      recess = max(surround, ring) + .54 * well + fin + .85 * stud;
      plRelief += .00054 * (clips - recess);
      exposed = max(lip, clips + stud * .55);
      paint += .20 * clips - .46 * max(ring, surround) - .14 * well - .62 * fin - .69 * stud;
      // Short warning chevrons beside selected hatches, cut into the paint.
      vec2 decal = abs(q - vec2(.502, .51)) - vec2(.039, .193);
      marking = cover * step(.80, pick.y) * micro *
        (1. - smoothstep(-aa, aa, max(decal.x, decal.y))) *
        ecLine(fract(6. * (q.y + q.x)) - .5, .245, 6. * (footprint.x + footprint.y));
    }
    float tone = (pick.x - .5) * uPlating.y * 2.17;
    ecCavity = min(.87, (.33 * seam + .23 * recess + .09 * grime) * plates);
    paint += tone + .16 * lip - uPlating.x * 1.66 * seam - .09 * grime;
    diffuseColor.rgb *= mix(1., max(.11, paint), plates);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.64, .286, .058), marking * .82);
    roughnessFactor += plates * (uPlating.z * (pick.y - .57) + .083 * grime - .17 * exposed);
    metalnessFactor += plates * (.25 * exposed + .07 * recess + .052);
  }
`;

// Follow the swept UVs authored into the mantle and hooked limbs. On the
// underside and central shell use symmetric hull-space folds instead.
const shell = (enamel: boolean) => /* glsl */ `
  float swept = step(.95, -vScute.x);
  float across = mix(abs(vPlatePos.x) + vPlatePos.y * .42, abs(vScute.y - .5) * 2., swept);
  float station = mix(vPlatePos.z * 2.56, (-vScute.x - 1.) * 5.0, swept);
  float rib = station - across * 1.71 + .35 * abs(across - .56);
  float pixels = fwidth(rib);
  float span = fwidth(across);
  float panel = 1. - smoothstep(.09, .46, pixels);
  float d = abs(fract(rib) - .5);
  float seam = panel * ecLine(d, .031, pixels);
  float bevel = panel * ecLine(d - .058, .017, pixels);
  float shoulder = abs(across - .69) - .018 * max(0., station - 2.6);
  float side = swept * (1. - smoothstep(.01, .13, span));
  float rail = side * ecLine(shoulder, .017, span);
  float ridge = side * ecLine(shoulder - .048, .009, span);
  // Rows of short inset vanes run back from each overlap. A broken double
  // filament follows the longer return, sharing the carapace's animation.
  float comb = 21. * across + .72 * rib;
  float tooth = abs(fract(comb) - .5);
  float sx = fwidth(comb);
  float mature = 1. - smoothstep(.035, .16, pixels);
  float slits = mature * (1. - smoothstep(.09, .43, sx)) *
    ecLine(tooth, .194, sx) * ecLine(d - .168, .061, pixels);
  float strand = mature * ecLine(d - .334, .006, pixels) *
    (.04 + .96 * smoothstep(.07, .28, abs(fract(across * 2.) - .5)));
  float cell = ecPick(vec2(floor(rib), 6.71)).x - .5;
  float trough = max(max(rail, seam * .85), slits * .44);
  float wear = max(ridge, bevel);
  ecCavity = .64 * trough;
  diffuseColor.rgb *= ${enamel ? 'vec3(.96, 1., 1.)' : 'vec3(.45, .50, .61)'}
    * (1. + .26 * cell * panel - .72 * trough + .51 * wear);
  roughnessFactor += .18 * trough - .082 * wear + .009 + .11 * cell * panel;
  metalnessFactor += .11 * wear - .13 * trough;
  plRelief += .00186 * (wear * .46 - trough + .53 * smoothstep(.0, .41, d) * panel);
  totalEmissiveRadiance += ${enamel ? 'vec3(.27, .168, .04)' : 'vec3(.034, .161, .314)'}
     * (strand * .36 + ridge * .27);
`;

// Smaller shrouds, spars and applied livery use pressed metal sheets.
// Their seams stay much finer and shallower than the structural armour.
// Leave luminous windows and drives on their own optical path.
const CASTING = /* glsl */ `
  vec3 dir = abs(vPlateNormal);
  vec2 plane = dir.x > max(dir.y, dir.z) ? vPlatePos.zy :
               dir.y > dir.z ? vPlatePos.zx : vPlatePos.xy;
  vec2 g = plane * vec2(5.5, 13.);
  vec2 span = fwidth(g);
  float aa = max(span.x, span.y);
  float masks = 1. - smoothstep(.12, .47, aa);
  if (masks > 0. && dot(emissive, emissive) < .01) {
    g.x += ecPick(vec2(17., floor(g.y))).x;
    vec2 batch = ecPick(floor(g));
    vec2 q = abs(fract(g) - .5);
    float rim = min((.5 - q.x) * 2.36, .5 - q.y);
    float join = ecLine(rim, .013, aa) * masks;
    float coat = (batch.x - .5) * masks;
    diffuseColor.rgb *= 1. + .135 * coat - .26 * join;
    ecCavity = .26 * join;
    roughnessFactor += .17 * (batch.y - .5) * masks + .065 * join;
    metalnessFactor += .13 * coat;
    plRelief -= .00019 * join;
  }
`;

// Low, rolling variations in the oxide film support the larger seams. The
// stretched second octave follows the machining direction on each part.
// Use continuous value noise to avoid square speckle on polished castings.
const FILM = /* glsl */ `
  vec2 uv = vec2(vPlatePos.x * .71 + vPlatePos.y, vPlatePos.z - vPlatePos.x * .24);
  vec2 pixels = fwidth(uv);
  float visible = 1. - smoothstep(.018, .09, max(pixels.x, pixels.y));
  float fine = 1. - smoothstep(.22, .64, max(pixels.x * 68., pixels.y * 7.));
  if (visible > 0. && dot(emissive, emissive) < .01) {
    float oxide = ecNoise(uv * vec2(8.4, 2.7));
    float brush = ecNoise(uv * vec2(68., 7.) + 5.4) * fine;
    float wash = visible * (.43 * oxide + .82 * brush);
    diffuseColor.rgb *= vec3(.968, .978, .988) + wash * vec3(.24, .162, .091);
    roughnessFactor += .25 * wash - .046 * visible;
    metalnessFactor += .07 * visible - .04 * wash;
    plRelief += .00053 * wash;
  }
`;

const SLOPE = /* glsl */ `
{
  vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition);
  vec3 tx = cross(dy, normal), ty = cross(normal, dx);
  float det = dot(dx, tx);
  vec2 slope = vec2(dFdx(plRelief), dFdy(plRelief)) * vCoatingScale;
  vec3 grad = (tx * slope.x + ty * slope.y) * sign(det) / max(1.e-12, abs(det));
  vec3 n = normal - grad * min(1., .33 / max(.001, length(grad)));
  if (gl_FrontFacing) normal = n / max(length(n), .0001);
}
`;

// Occlude room or planet bounce in recesses, without extinguishing a
// powered optic or any of the heat in the independent damage layer.
const OCCLUSION = /* glsl */ `
reflectedLight.indirectDiffuse *= 1. - ecCavity;
reflectedLight.indirectSpecular *= 1. - ecCavity;
reflectedLight.directSpecular *= 1. - .67 * ecCavity;
`;

// In the orthographic yard all incident view rays are parallel. Keep the
// reflected limb stable in world space through camera rolls in battle.
const RIM = /* glsl */ `
if (gl_FrontFacing) {
  vec3 eye = isOrthographic ? vec3(0.,0.,1.) : vViewPosition / max(length(vViewPosition), .0001);
  float edge = 1. - clamp(dot(normal, eye), 0., 1.);
  vec3 reflection = reflect(-eye, normal);
  vec3 bounce = reflection * mat3(viewMatrix);
  float limb = 1. - smoothstep(.006, .058 + .44 * roughnessFactor, abs(bounce.y - .12));
  vec3 tint = mix(vec3(.031, .044, .073), vec3(.178, .29, .47), smoothstep(-.83, .68, bounce.y));
  tint += vec3(.25, .345, .414) * limb;
  // The battle rig points a hemisphere at the planet. Its phase,
  // visible area and air colour also tint the specular return here.
  #if NUM_HEMI_LIGHTS > 0
    float phase = dot(reflection, hemisphereLights[0].direction);
    float disk = smoothstep(.6 - roughnessFactor, .82, phase);
    tint += hemisphereLights[0].skyColor * (.34 * disk);
  #endif
  outgoingLight += tint * (edge * edge * (.48 + .52 * edge)) *
    (.24 + metalnessFactor) * (1. - .68 * roughnessFactor) * (1. - ecCavity);
}
`;

/** Close opaque hulls retain Three's direct, shadow, IBL and tone mapping
 * paths. No extra geometry, textures or draw calls. The fleet variant
 * stays on the lighter original program. */
export function applyEclipseHull(shader: Shader, surface: EclipseSurface): void {
  if (!shader.fragmentShader.includes('#include <roughnessmap_fragment>')) return;
  const plated = surface === 'plates';
  const scute = surface === 'carapace' || surface === 'enamel';
  const extra = scute ? 'varying vec2 vScute;' : 'varying vec3 vPlateNormal;';
  const vertex = scute ? 'vScute = uv;' : 'vPlateNormal = objectNormal;';
  const layers = plated ? PLATES : scute ? shell(surface === 'enamel') : CASTING;
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>
varying vec3 vPlatePos;
varying float vCoatingScale;
${extra}`)
    .replace('#include <begin_vertex>', `#include <begin_vertex>
vPlatePos = transformed;
vCoatingScale = length(modelViewMatrix[0].xyz);
${vertex}`);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>
${ALLOY}
${extra}
${plated ? 'uniform vec3 uPlating;' : ''}`)
    .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
float ecCavity = 0.;
float plRelief = 0.;
{
  ${layers}
}
{
  ${FILM}
}
roughnessFactor = clamp(roughnessFactor, .205, 1.);
metalnessFactor = clamp(metalnessFactor, 0., .94);`)
    .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${SLOPE}`)
    .replace('#include <aomap_fragment>', `#include <aomap_fragment>\n${OCCLUSION}`)
    .replace('#include <opaque_fragment>', `${RIM}\n#include <opaque_fragment>`);
}
