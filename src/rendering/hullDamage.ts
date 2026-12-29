import { hullProgramKey } from './eclipseHull';
import * as THREE from 'three';
import { PLATING_KEY, applyPlating, platingOf } from './plating';
import { applySurface } from './finish';

/**
 * Hull-space damage shared by plating, close fittings, articulated armour
 * and their wreck sections. Scars perturb the surface normal, roughness and
 * emissive response. A surviving hull always writes solid depth. Only an
 * actual separation plane can remove a fragment, with the section sealed
 * by the fracture geometry in wrecks.ts.
 */
export const MAX_WOUNDS = 8;
const CARAPACE_SURFACE_LIMIT = .068, CARAPACE_ENTRY_LIMIT = .076, CARAPACE_EXIT_LIMIT = .092;

export interface HullDamageUniforms {
  /** World to the hull's own frame: wounds and cuts are places on the hull, wherever it has gone since. */
  uHullInverse: { value: THREE.Matrix4 };
  /** Each wound: where (hull frame), and how wide. A width of zero is no wound. */
  uWounds: { value: THREE.Vector4[] };
  /** How hot each wound's rim is, 0 to 1. */
  uWoundHeat: { value: number[] };
  /**
   * The way the blow that made each wound was going (hull frame, a unit vector) and how far it ploughed on (the same
   * units as the width). A round that strikes square bores a round hole; one that strikes at a slant leaves a furrow
   * drawn out along its path. A zero length is a plain round hole.
   */
  uWoundWay: { value: THREE.Vector4[] };
  /** xyz points out of the impacted face. w marks a confirmed entry (-1)
   * or exit (+1). Unpaired gouges have zero w. */
  uWoundFace: { value: THREE.Vector4[] };
  /** Two cuts, each a plane in the hull frame (normal, distance): what is on the negative side is left out. A zero normal is no cut. */
  uCutA: { value: THREE.Vector4 };
  uCutB: { value: THREE.Vector4 };
  /** How ragged a cut is (the depth of its teeth), how far in from it the plating glows, and how hot. */
  uCutRough: { value: number };
  uCutEdge: { value: number };
  uCutHeat: { value: number };
  /** Heat front expanding from a catastrophic internal failure. */
  uBurn: { value: THREE.Vector4 };
  uBurnHeat: { value: number };
  /** Final cooling and carbonisation, 0 to 1. */
  uCrumble: { value: number };
  /** How scorched the hull is, 0 to 1. On a Reaper, only round its wounds. */
  uChar: { value: number };
  /** Residual heat under damaged panels. */
  uInner: { value: number };
  /** Features of the hull's raggedness for each unit of its length: set from the hull's size. */
  uGrain: { value: number };
  /** How far the hull's own lights (windows, drives, seams) have gone out, 0 to 1: a wreck has none. */
  uDead: { value: number };
  uOrganic: { value: number };
}

export interface HullDamage {
  uniforms: HullDamageUniforms;
  /** Materials made for this hull: disposed with it. */
  materials: THREE.Material[];
  /** The widest a wound may grow: blows on one place widen one hole, but a hole is not the ship. */
  maxWound: number;
}

export function createHullDamage(lengthUnits: number, organic = false): HullDamage {
  return {
    materials: [],
    maxWound: lengthUnits * (organic ? CARAPACE_EXIT_LIMIT : .16),
    uniforms: {
      uHullInverse: { value: new THREE.Matrix4() },
      uWounds: { value: Array.from({ length: MAX_WOUNDS }, () => new THREE.Vector4(0, 0, 0, 0)) },
      uWoundHeat: { value: new Array<number>(MAX_WOUNDS).fill(0) },
      uWoundWay: { value: Array.from({ length: MAX_WOUNDS }, () => new THREE.Vector4(0, 0, 1, 0)) },
      uWoundFace: { value: Array.from({ length: MAX_WOUNDS }, () => new THREE.Vector4(0, 0, 0, 0)) },
      uCutA: { value: new THREE.Vector4(0, 0, 0, 0) },
      uCutB: { value: new THREE.Vector4(0, 0, 0, 0) },
      uCutRough: { value: lengthUnits * 0.01 },
      uCutEdge: { value: lengthUnits * 0.018 },
      uCutHeat: { value: 0 },
      uBurn: { value: new THREE.Vector4(0, 0, 0, 0) },
      uBurnHeat: { value: 0 },
      uCrumble: { value: 0 },
      uChar: { value: 0 },
      uInner: { value: 0 },
      // About fourteen teeth along the hull's length, whatever its size.
      uGrain: { value: 14 / Math.max(0.05, lengthUnits) },
      uDead: { value: 0 },
      uOrganic: { value: organic ? 1 : 0 },
    },
  };
}

/** Copy one hull's damage to another set of uniforms, all but its cuts: a section of a wreck starts as the ship was. */
export function copyHullDamage(from: HullDamage, to: HullDamage): void {
  const a = from.uniforms, b = to.uniforms;
  a.uWounds.value.forEach((w, i) => b.uWounds.value[i].copy(w));
  b.uWoundHeat.value = [...a.uWoundHeat.value];
  a.uWoundWay.value.forEach((w, i) => b.uWoundWay.value[i].copy(w));
  a.uWoundFace.value.forEach((w, i) => b.uWoundFace.value[i].copy(w));
  b.uBurn.value.copy(a.uBurn.value); b.uBurnHeat.value = a.uBurnHeat.value;
  b.uChar.value = a.uChar.value; b.uInner.value = a.uInner.value; b.uCrumble.value = a.uCrumble.value;
  b.uDead.value = a.uDead.value; b.uOrganic.value = a.uOrganic.value;
  to.maxWound = from.maxWound;
  b.uCutRough.value = a.uCutRough.value; b.uCutEdge.value = a.uCutEdge.value; b.uCutHeat.value = a.uCutHeat.value; b.uGrain.value = a.uGrain.value;
}

/** Plating that can be opened: lit, opaque. A glow or a light (unlit, see-through, added to the picture) is not plating. */
export const isPlating = (material: THREE.Material): boolean =>
  (material as THREE.MeshStandardMaterial).isMeshStandardMaterial === true && !material.transparent;

const DECLARE = /* glsl */`
uniform vec4 uWounds[${MAX_WOUNDS}];
uniform float uWoundHeat[${MAX_WOUNDS}];
uniform vec4 uWoundWay[${MAX_WOUNDS}];
uniform vec4 uWoundFace[${MAX_WOUNDS}];
uniform vec4 uCutA;
uniform vec4 uCutB;
uniform float uCutRough;
uniform float uCutEdge;
uniform float uCutHeat;
uniform vec4 uBurn;
uniform float uBurnHeat;
uniform float uCrumble;
uniform float uChar;
uniform float uInner;
uniform float uGrain;
uniform float uDead;
uniform float uOrganic;
varying vec3 vHullPos;
varying vec3 vHullView;
float hdHash(vec3 p) { p = fract(p * 0.3183099 + vec3(0.71, 0.113, 0.419)); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float hdNoise(vec3 x) {
  vec3 i = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hdHash(i), hdHash(i + vec3(1.0, 0.0, 0.0)), f.x), mix(hdHash(i + vec3(0.0, 1.0, 0.0)), hdHash(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
             mix(mix(hdHash(i + vec3(0.0, 0.0, 1.0)), hdHash(i + vec3(1.0, 0.0, 1.0)), f.x), mix(hdHash(i + vec3(0.0, 1.0, 1.0)), hdHash(i + vec3(1.0, 1.0, 1.0)), f.x), f.y), f.z);
}
// Width is in cell units. Fade sub-pixel structure before the line becomes
// a full cell wide. Derivatives are taken before any branching in OPEN.
float hdRib(float station, float width, float pixel) {
  float aa = max(.002, pixel * .54);
  return (1.0 - smoothstep(width - aa, width + aa, abs(fract(station) - .5)))
       * (1.0 - smoothstep(.19, .74, pixel));
}
// What a cut leaves of this fragment: discards it on the far side; returns how near the torn edge it is, 0 to 1.
// The teeth belong to the plane, not to the side kept: the section on the other side of the same cut (the same
// plane, turned round) is torn along exactly the same line, so two sections fit where they parted.
float hdCut(vec4 cut, float n) {
  if (dot(cut.xyz, cut.xyz) < 0.5) return 0.0;
  float turned = cut.x + cut.y * 1.7 + cut.z * 2.9 >= 0.0 ? 1.0 : -1.0;
  float side = dot(cut.xyz, vHullPos) + cut.w + turned * (n - 0.5) * uCutRough;
  if (side < 0.0) discard;
  return 1.0 - smoothstep(0.0, uCutEdge, side);
}
`;

// Keep the procedural grain fixed to the ship under every camera and LOD.
// Broad scorching stays cheap. Only material close to a scar receives the
// higher frequency metal striations and subsurface fissures.
const OPEN = /* glsl */`
float hdGlow = 0.0;
float hdChar = 0.0;
float hdRelief = 0.0;
float hdMetal = 0.0;
float hdCavity = 0.0;
float hdSteel = 0.0;
float hdEdge = 0.0;
{
  // Geometric orientation also protects narrow vanes whose entire
  // thickness can fit inside an ordinary surface mark.
  vec3 facet = cross(dFdx(vHullPos),dFdy(vHullPos));
  float grazing = -.08 * length(facet);
  vec3 p = vHullPos * uGrain;
  float pixel = max(length(dFdx(p)), length(dFdy(p)));
  float chips = 1.0 - smoothstep(.024, .12, pixel);
  float fine = 1.0 - smoothstep(.009, .044, pixel);
  float n = .5;
  if (uOrganic < .5 || uBurn.w > 0. || uCutHeat > 0. ||
      dot(uCutA.xyz,uCutA.xyz) > .5 || dot(uCutB.xyz,uCutB.xyz) > .5)
    n = hdNoise(p) * 0.7 + hdNoise(p * 3.7) * 0.3;
  // A Reaper's soot is confined to its struck plate. A radial mask
  // around an impact also covered undamaged panels behind the armour.
  if (uOrganic < .5) {
    float soot = hdNoise(p * vec3(0.9, 0.9, 0.33) + 5.1) * 0.6 + n * 0.4;
    hdChar = smoothstep(1.0 - uChar * 1.02, 1.08 - uChar * 0.62, soot) * min(1.0, 0.5 + uChar);
  }
  float edge = max(hdCut(uCutA, n), hdCut(uCutB, n));
  float exposed = edge;
  float heat = edge * uCutHeat;
  float lip = 0.0;
  float breach = 0.0;
  float strikeSize = 0.0;
  float mantle = 0.0;
  float temper = 0.0;
  vec3 facing = vec3(0.0);
  float nearest = 2.0;
  vec3 radial = vec3(0.0), rake = vec3(0.0);
  float stamp = 0.;
  if (uBurn.w > 0.0) {
    float d = length(vHullPos - uBurn.xyz) / max(uBurn.w, 0.00001) + (n - 0.5) * 0.46;
    float front = 1.0 - smoothstep(0.0, 0.28, abs(d - 0.89));
    float bed = 1.0 - smoothstep(0.75, 1.15, d);
    heat = max(heat, uBurnHeat * (0.32 * bed + 0.52 * front));
    exposed = max(exposed, bed);
    hdChar = max(hdChar, 1.0 - smoothstep(1.05, 1.52, d));
  }
  for (int i = 0; i < ${MAX_WOUNDS}; i++) {
    vec4 w = uWounds[i];
    if (w.w <= 0.0) continue;
    vec3 rel = vHullPos - w.xyz;
    vec4 way = uWoundWay[i];
    // Keep the furrow tangent to the plating. A long, head-on shot must
    // not paint the opposite side of a thin hull from the inside.
    vec4 face = uWoundFace[i];
    float depth = dot(rel, face.xyz);
    if (abs(depth) > .42*w.w || dot(facet,face.xyz) < grazing) continue;
    vec3 tangent = way.xyz - face.xyz * dot(way.xyz, face.xyz);
    float extent = min(way.w, 1.28 * w.w);
    float along = clamp(dot(rel, tangent), -0.16 * extent, extent);
    rel += 1.65 * depth * face.xyz - tangent * along;
    float taper = 1.0 + 0.54 * max(0.0, along) / w.w;
    float d = length(rel) * taper / w.w;
    if (d > 2.1) continue;
    // Keep the dominant strike normal. Its pressure-cell frame and all
    // torn edges are hull-locked, even on a sharply angled plate.
    // On the carapace the outer stain can span several scales, but
    // the exposed interior belongs to one face of the struck plate.
    d = max(d * mix(1.16 + (n - .5) * .95, 1.56, uOrganic), abs(depth) / w.w * 4.15);
    if (d < nearest) {
      nearest = d;
      facing = face.xyz;
      mantle = face.w;
      radial = vHullPos - w.xyz;
      rake = tangent;
      stamp = float(i);
      strikeSize = w.w * uGrain;
    }
    temper = max(temper, uWoundHeat[i] * (1.0 - smoothstep(.76, 1.52, d)));
  }
  hdChar = max(hdChar, max(edge * .91, uCrumble * .85));
  if (exposed > .001 || nearest < 1.79) {
    // The centre, normal and incoming direction move with the struck
    // hinge. Express the chips in that frame too. The cut plane above
    // stays hull-relative so both halves of a wreck continue to match.
    if (uOrganic > .5 && nearest < 1.79) {
      if (dot(facing,facing) < .5) facing = vec3(0.,0.,1.);
      if (dot(rake,rake) < .00001)
        rake = abs(facing.x) > .9 ? vec3(0.,1.,0.) : vec3(1.,0.,0.);
      vec3 across = cross(facing,rake);
      across /= max(.0001,length(across));
      radial = vec3(dot(radial,cross(across,facing)),dot(radial,across),dot(radial,facing));
      p = radial * uGrain + stamp * vec3(.53, 3.79, 2.11);
      n = hdNoise(p) * .7 + hdNoise(p * 3.7) * .3;
    }
    // Three scales of hammering split the return lip into facets. The
    // coating stays opaque, even when the cell beneath it is incandescent.
    float scale = hdNoise(p * vec3(6.4, 7.2, 6.3) + 4.17);
    float flake = .5;
    float grit = .5;
    if (chips > .001) flake = mix(.5, hdNoise(p * 18.65 + 3.8), chips);
    if (fine > .001) grit = mix(.5, hdNoise(p * 49.5 + 1.9), fine);
    float rough = .31 * (scale - .5) + .26 * (flake - .5) + .13 * (grit - .5);
    // Shallow hits plough a hot channel through surface laminate.
    // Only a deep impact should reveal several rows of the interior.
    float depthScale = max(abs(mantle), smoothstep(.36, 1.82, strikeSize) * .68);
    vec3 an = abs(facing);
    float d = nearest * (1. + (n - .5) * .46 * uOrganic) + rough * mix(1., .51, uOrganic);
    // A penetrator compresses the entry. On the way out one edge
    // shears along the round's rake. The opposite lip stays dark.
    float edgeHeat = 1.;
    if (uOrganic > .5 && mantle > .5) {
      vec2 dir = radial.xy / max(.00001, length(radial.xy));
      float peel = smoothstep(-.6,.8, dir.x + .4 * dir.y + .9 * (scale - .5));
      float split = dir.y * (3. - 4. * dir.y * dir.y);
      float fold = smoothstep(.12,.97, split + 1.25 * (n - .5));
      d *= 1.13 - .32 * peel - .24 * fold * (.35 + .65 * chips);
      edgeHeat = .33 + .64 * peel + .47 * fold;
    }
    float feather = min(.19, pixel * 1.5);
    float shell = 1.0 - smoothstep(.52 - feather, .62 + feather, d);
    float scorched = 1.0 - smoothstep(.73, 1.43, d - .34 * rough);
    float torn = 1.0 - smoothstep(.026, .123 + feather, abs(d - .55));
    // Exit petals catch the light. An entry compresses its lip inwards.
    breach = abs(mantle) * shell;
    lip = torn * (1.0 + .39 * mantle);
    hdChar = max(hdChar, scorched);
    exposed = max(exposed, shell);
    float inner = 1.0 - smoothstep(.24, .53, d);
    float wall = 1.0 - smoothstep(.026, .122 + feather, abs(d - .426));
    // A second layer behind the torn surface. The shift is bounded at
    // grazing angles to keep a rib behind its own armour, never in space.
    vec3 view = vHullView / max(.00001, length(vHullView));
    vec3 recessed = p - (view - facing * dot(view, facing))
                     * (.022 + depthScale * .076) * inner * (1. - uOrganic);
    vec2 deck = uOrganic > .5 || an.z > max(an.x, an.y) ? recessed.xy :
      an.x > an.y ? recessed.zy : recessed.zx;
    float truss, cable, fire;
    if (uOrganic > .5) {
      // Lapped mantle fibres and finer conducting bundles follow the spine.
      float strand = deck.y * 9.8 + sin(deck.x * 5.7 + deck.y * 1.3) * .63
                     + rough * .81 + (n - .5) * 1.36;
      float vane = deck.x * 6.1 - 1.5 * abs(deck.y) + .22 * sin(strand);
      truss = hdRib(vane, .108, pixel * 7.) * (.51 + .46 * scale);
      float fibre = hdRib(strand, .092, pixel * 12.);
      float nerve = hdRib(strand * 2.43 + .19 * sin(vane * 2.3), .073, pixel * 28.);
      cable = fibre + nerve * .48;
      fire = (fibre * .83 + nerve) * smoothstep(.24, .78, .62 * flake + .38 * scale)
           * (.96 - .65 * truss);
    } else {
      // Bent longitudinal spars over recessed, staggered pressure decks.
      vec2 q = deck * vec2(5.6, 19.4) + rough * vec2(.42, 1.12);
      float bank = floor((q.y + .5) * .333);
      q.x += hdHash(vec3(bank, .17, 2.19)) + .13 * sin(q.y);
      float rail = hdRib(q.y, .089, pixel * 19.);
      float spar = hdRib(q.x, .064, pixel * 6.);
      float brace = hdRib(q.x + .5 * q.y, .041, pixel * 13.);
      float cell = hdHash(vec3(floor(q + .5), 2.19));
      float warp = smoothstep(.21, .72, .55 * scale + .45 * flake);
      truss = max(spar, rail) * (.12 + .88 * warp) + .48 * brace * step(.59, cell);
      cable = hdRib(q.y * 1.9 + sin(q.x) * .27, .056, pixel * 34.);
      fire = (1.0 - min(1.0, truss)) * (smoothstep(.71, .98, cell) *
               (.22 + .84 * warp) + .47 * cable) * chips;
    }
    // Blackened voids are occluded by webs of cut metal and hot seams.
    // Even a cooled puncture keeps the deck structure in reflected light.
    float fuel = smoothstep(.24, .84, scale * .43 + flake * .37 + grit * .2);
    float fillet = 1.0 - smoothstep(.006, .055 + feather * .38, abs(scale + .49 * rough - .49));
    float crust = smoothstep(.26, .73, flake + .48 * (grit - .5));
    // Ordinary impacts leave gouged, folded material in the centre.
    // The deeper channels reveal the internal layers instead.
    float depthFade = max(depthScale, edge);
    float shallow = shell * (1. - depthScale);
    float scoring = hdRib(deck.y * 24. + deck.x * 1.9 + .84 * rough + scale, .117, pixel * 26.);
    float laminate = shallow * (.07 + .36 * crust + .34 * scoring) * (.47 + .72 * flake);
    hdEdge = max(edge, lip) * (.14 + .77 * crust);
    hdCavity = exposed;
    hdSteel = laminate + exposed * (.72 * truss + .29 * cable) * (.16 + grit * .91) * depthFade;
    hdMetal = clamp(hdEdge * .65 + hdSteel * .48 + wall * crust * .18, 0., 1.);
    hdRelief = (.042 * hdEdge - exposed * (.055 + .015 * flake) + .024 * hdSteel
      - .062 * breach + .014 * (grit - .5) * scorched) / uGrain;
    float ignition = max(heat, temper);
    float fracture = (fillet * .53 + .018) * exposed * (.17 + fuel);
    float rim = max(edge, max(torn * .42, wall)) * (.07 + .92 * crust) * (.18 + .85 * fuel);
    float bed = exposed * (fire * depthFade + .22 * fracture + .035 * fuel) * (.49 + .34 * breach)
              + laminate * fuel * .37;
    float ember = min(1.0, uInner * .28);
    hdGlow = clamp((ignition * (rim + bed + fracture) + ember * (bed + fracture + rim * .24))
                    * (1.0 - uCrumble), 0., 1.43);
    if (uOrganic > .5 && nearest < 1.79) {
      // Hot armour curls around a carbon-black puncture. Keep most of
      // the light on its lip, including after the finer fibres fade out.
      float hollow = inner * abs(mantle);
      hdSteel *= 1. - .86 * hollow;
      hdMetal *= 1. - .96 * hollow;
      float border = max(torn * (.72 + .16 * mantle), .27 * wall);
      float incandescent = border * (.19 + .75 * crust + .41 * fuel);
      // A bright narrow lip, followed by a dark fracture. At low
      // heat the hot area recedes faster than the charcoal stain.
      float band = 1. - smoothstep(.024, .115 + .4 * feather, abs(d - .55));
      float hot = (temper * (.32 + .68 * temper) + .22 * ember)
                * incandescent * (.38 + .62 * band) * edgeHeat;
      hdGlow = min(1.36, max(heat * exposed, hot) * (1. - uCrumble) + hdGlow * (.22 - .2 * hollow));
    }
  }
}
`;

const PAINT = /* glsl */`
// Apply after the factory coating so a torn cell cannot inherit pristine
// hull paint or a bright window from the original material.
vec3 hdOxide = mix(vec3(.023,.021,.028), vec3(.027,.016,.023), uOrganic);
vec3 hdAlloy = mix(vec3(.32,.28,.25), vec3(.24,.17,.19), uOrganic);
vec3 hdBed = hdOxide * (1. - .66 * hdCavity) + hdMetal * hdAlloy;
diffuseColor.rgb = mix(diffuseColor.rgb, hdBed, max(hdChar * .986, hdCavity));
if (!gl_FrontFacing) diffuseColor.rgb *= .36;
`;

// Screen derivatives recover a gradient in the surface tangent plane without
// requiring tangent attributes on any of the procedural meshes.
const RELIEF = /* glsl */`
{
  vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition);
  vec3 tx = cross(dy, normal), ty = cross(normal, dx);
  float det = dot(dx, tx);
  vec3 slope = (tx * dFdx(hdRelief) + ty * dFdy(hdRelief)) * sign(det) / max(1.0e-10, abs(det));
  vec3 adjusted = normal - slope * min(0.40, 0.62 / max(0.001, length(slope))) * (1. - .46 * uOrganic);
  normal = adjusted / max(.0001, length(adjusted));
  roughnessFactor = mix(roughnessFactor, 0.91 - hdMetal * 0.45, hdChar);
  metalnessFactor *= 1.0 - 0.68 * hdChar;
}
`;

const LIGHT = /* glsl */`
totalEmissiveRadiance *= (1.0 - max(hdChar, hdCavity)) * (1.0 - uDead);
totalEmissiveRadiance += vec3(.033,.041,.055) * (hdSteel + .38 * hdEdge) * (1. - uCrumble);
vec3 hdEmber = mix(vec3(1.0, .104, .006), vec3(.99, .024, .005), uOrganic);
vec3 hdHot = mix(vec3(1.0, 0.78, 0.45), vec3(1.0, 0.35, 0.14), uOrganic);
totalEmissiveRadiance += mix(hdEmber, hdHot, smoothstep(.54, 1.18, hdGlow)) * hdGlow * 2.06;
`;

/** The one program every patched material of a given base material compiles to. */
const PROGRAM_KEY = 'hull-damage-4';

/**
 * Give a material the hull's damage. The material must be this hull's own (a clone): its shader is changed and it
 * is drawn from both sides to cover thin fins and armour panels.
 */
export function patchHullMaterial<T extends THREE.Material>(material: T, damage: HullDamage): T {
  material.side = THREE.DoubleSide;
  // Close fittings can be borrowed from a decal pass. A damaged copy
  // blocks light behind the plating even if the donor did not write depth.
  material.depthWrite = true;
  // A hull's plating (plating.ts) is part of its material's shader, which a copy of the material does not carry: it is put back here.
  const plating = platingOf(material);
  const surface = material.userData.atlasSurface;
  const key = plating ? `${PROGRAM_KEY}|${PLATING_KEY}` : surface ? `${PROGRAM_KEY}|${surface}` : PROGRAM_KEY;
  material.customProgramCacheKey = () => hullProgramKey(key);
  material.onBeforeCompile = (shader) => {
    if (plating) applyPlating(shader, plating);
    else applySurface(shader, surface);
    Object.assign(shader.uniforms, damage.uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform mat4 uHullInverse;\nvarying vec3 vHullPos;\nvarying vec3 vHullView;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
#ifdef USE_INSTANCING
  vHullPos = (uHullInverse * modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
#else
  vHullPos = (uHullInverse * modelMatrix * vec4(transformed, 1.0)).xyz;
#endif
  vHullView = (uHullInverse * vec4(cameraPosition, 1.0)).xyz - vHullPos;`);
    let fragment = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${DECLARE}`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n${OPEN}`);
    fragment = fragment.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${PAINT}\n${RELIEF}`);
    // Unlit materials have no emission channel.
    if (fragment.includes('#include <emissivemap_fragment>')) fragment = fragment.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${LIGHT}`);
    shader.fragmentShader = fragment;
  };
  material.needsUpdate = true;
  damage.materials.push(material);
  return material;
}

/**
 * Give every mesh of plating under `root` its own patched copy of its material (one copy for each distinct
 * material), all sharing `damage`. Returns the copies, by the material each was made from.
 */
export function damageHull(root: THREE.Object3D, damage: HullDamage, each?: (mesh: THREE.Mesh, copy: THREE.Material, original: THREE.Material) => void): Map<THREE.Material, THREE.Material> {
  const copies = new Map<THREE.Material, THREE.Material>();
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || Array.isArray(mesh.material) || !(mesh.material as THREE.Material).isMaterial) return;
    const original = mesh.material as THREE.Material;
    if (!isPlating(original)) return;
    let copy = copies.get(original);
    if (!copy) { copy = patchHullMaterial(original.clone(), damage); copies.set(original, copy); }
    mesh.material = copy;
    each?.(mesh, copy, original);
  });
  return copies;
}

/** Keep the hull's frame up to date: call each frame, with the hull's world matrix current, for a hull that is drawn with damage. */
export function followHull(damage: HullDamage, hull: THREE.Object3D): void {
  damage.uniforms.uHullInverse.value.copy(hull.matrixWorld).invert();
}

// A dramatic exit needs both a severe loss of actual hull and a chord
// through the central mass. Ignore rays that only clip a wing, a single
// skin, or two points on the same side of the model.
export const CORE_STRIKE_FRACTION = .28;

export function crossesCore(entry: THREE.Vector3, exit: THREE.Vector3, length: number): boolean {
  if (length <= 0 || entry.distanceToSquared(exit) < .035 * .035 * length * length) return false;
  // Scale the longitudinal coordinate down for the elongated citadel.
  const dx = exit.x-entry.x, dy = exit.y-entry.y, dz = .28*(exit.z-entry.z);
  const t = -(entry.x*dx + entry.y*dy + .28*entry.z*dz) / (dx*dx + dy*dy + dz*dz);
  if (t < .1 || t > .9) return false;
  const x = entry.x + dx*t, y = entry.y + dy*t, z = .28*entry.z + dz*t;
  return x*x + y*y + z*z < .072 * .072 * length * length;
}

const WOUND = new THREE.Vector3();
/**
 * Open a wound at `at` (hull frame) of the given width. A wound close to one already there widens that one (two
 * rounds through one hole are one larger hole); with every place taken, the smallest wound gives way if the new
 * one is larger. `way` (hull frame) is the way the blow was going and `reach` how far it ploughed on: the hole is
 * drawn out along it. Returns which wound it is, or −1 when it was not kept.
 */
export function addWound(damage: HullDamage, at: THREE.Vector3, width: number, heat = 1, way?: THREE.Vector3,
                         reach = 0, face?: THREE.Vector3, side: -1 | 0 | 1 = 0, protect = -1): number {
  const faces = damage.uniforms.uWoundFace.value;
  const wounds = damage.uniforms.uWounds.value, heats = damage.uniforms.uWoundHeat.value, ways = damage.uniforms.uWoundWay.value;
  const organic = damage.uniforms.uOrganic.value > .5;
  // A burst in the same plate should reveal detail there. Limit surface
  // scoring separately so the largest marks still belong to penetrations.
  let limit = damage.maxWound;
  if (organic) {
    if (side <= 0) limit *= (side < 0 ? CARAPACE_ENTRY_LIMIT : CARAPACE_SURFACE_LIMIT) / CARAPACE_EXIT_LIMIT;
    width = Math.min(limit, width * (side < 0 ? .58 : .72));
    reach = Math.min(reach, width * (side ? .42 : 1.15));
  }
  const furrow = way && way.lengthSq() > 1e-10 ? Math.min(Math.max(0, reach), Math.max(damage.maxWound, 0) * 1.5) : 0;
  let free = -1, smallest = -1;
  for (let i = 0; i < MAX_WOUNDS; i++) {
    if (i === protect) continue; // retain the entry while placing its exit
    const w = wounds[i];
    if (w.w <= 0) { if (free < 0) free = i; continue; }
    const f = faces[i];
    // Close points on opposite sides of a narrow spar are separate scars.
    const opposite = face && f.x * face.x + f.y * face.y + f.z * face.z < -.1;
    const merge = (w.w + width) * (organic ? .32 : .7);
    const separate = organic && side && f.w && f.w !== side;
    if (!opposite && !separate && WOUND.set(w.x, w.y, w.z).distanceToSquared(at) < merge * merge) {
      // The same hole, larger: its area grows by the new round's, and it is hot again. It keeps the longer furrow.
      w.w = Math.min(Math.max(limit, w.w), Math.sqrt(w.w * w.w + width * width));
      heats[i] = Math.max(heats[i], heat);
      // Preserve an existing through-hole's centre, orientation and
      // silhouette when a later volley catches its rim.
      if (organic && f.w) return i;
      if (face && (side || f.lengthSq() < 1e-8)) {
        f.set(face.x,face.y,face.z,side);
        if (side) w.set(at.x,at.y,at.z,w.w);
      }
      if (organic && side) ways[i].w = 0;
      if (furrow > ways[i].w) { WOUND.copy(way!).normalize(); ways[i].set(WOUND.x, WOUND.y, WOUND.z, furrow); }
      return i;
    }
    // Retain both ends of a confirmed channel. A narrow penetrator can
    // still displace broad surface scratches when the pool is full.
    if (organic && f.w) continue;
    if (smallest < 0 || w.w < wounds[smallest].w) smallest = i;
  }
  const slot = free >= 0 ? free : smallest >= 0 && ((organic && side) || wounds[smallest].w < width) ? smallest : -1;
  if (slot < 0) return -1;
  wounds[slot].set(at.x, at.y, at.z, Math.min(width, Math.max(damage.maxWound, 0)));
  heats[slot] = heat;
  if (face) faces[slot].set(face.x,face.y,face.z,side);
  else faces[slot].set(0,0,0,0);
  if (furrow > 0) { WOUND.copy(way!).normalize(); ways[slot].set(WOUND.x, WOUND.y, WOUND.z, furrow); } else ways[slot].set(0, 0, 1, 0);
  return slot;
}

/** Wounds cool: each rim's heat falls toward `floor` (a hull still burning inside keeps a dull glow at its wounds). */
export function coolWounds(damage: HullDamage, dt: number, floor = 0, seconds = 5): void {
  const heats = damage.uniforms.uWoundHeat.value, k = Math.exp(-Math.max(0, dt) * 3 / seconds);
  for (let i = 0; i < MAX_WOUNDS; i++) if (heats[i] > floor) heats[i] = floor + (heats[i] - floor) * k;
}

export const woundCount = (damage: HullDamage): number => damage.uniforms.uWounds.value.reduce((n, w) => n + (w.w > 0 ? 1 : 0), 0);

export function disposeHullDamage(damage: HullDamage): void {
  for (const material of damage.materials) material.dispose();
  damage.materials.length = 0;
}
