import { Vector2, Vector3 } from 'three'

// Relative scale height and optical column. These are art controls for the
// compressed globes, independent of the world-space size of the theatre.
export function scattering(region: number): Vector2 {
  switch (region) {
    case 3: case 16: case 20: return new Vector2(0,0) // Pluto, Luna, Charon
    case 4: return new Vector2(.74,.66) // Rannoch
    case 5: return new Vector2(1.21,1.08) // Sur'Kesh
    case 10: return new Vector2(.89,.77) // Tuchanka
    case 12: return new Vector2(1.14,.94) // Horizon
    case 15: return new Vector2(.84,.91) // Noveria
    case 17: return new Vector2(.59,.47) // Mars
    case 18: case 19: return new Vector2(.55,.82) // shallow relative to giant radius
    default: return new Vector2(1,1)
  }
}

// A local stellar association behind the near dust lane. Assign one bearing
// per system. Reuse the same directions at every Sol site and every quality.
export function stellarBearing(region: number): Vector3 {
  if (region===8 || region===9) return new Vector3() // looking out of the galaxy or into its nucleus
  if (region===6) return new Vector3(-.62,-.21,-.82).normalize()
  if (region===7) return new Vector3(-.28,-.14,-.96).normalize()
  if (region===21) return new Vector3(-.42,-.11,-.85).normalize()
  if (region===0 || region===3 || region>=16) return new Vector3(-.81,-.052,-.58).normalize()
  const angle = region * 2.39996323
  return new Vector3(Math.sin(angle),.11*Math.cos(angle)-.15*Math.sin(angle),Math.cos(angle)).normalize()
}

// Signed ray altitude at the tangent. Surface and sky use the same two
// scattering lobes, so a grazing camera never reveals a detached shell.
// Keep the expensive profile in a narrow interval around the actual limb.
export const limbGLSL = /* glsl */ `
vec3 limbLight(vec3 v, float facing) {
  if (radius<=0. || facing<=0. || shell.y<=0.) return vec3(0.);
  float r2 = radius*radius;
  float b2 = max(0.,1.-facing*facing);
  if (abs(b2-r2)>.39*r2) return vec3(0.);
  float span = sqrt(b2);
  float h = (span-radius)/(radius*shell.x);
  float mu = dot(v*facing-planet,sun)/span;
  float day = smoothstep(-.13,.34,mu);
  float upper = smoothstep(-.24,.21,mu);
  float dusk = exp(-11.*abs(mu+.057));
  float low = exp(-abs(h)*(h<0.?51.:142.));
  float high = exp(-abs(h)*(h<0.?23.:53.));
  float line = exp(-abs(h)*(h<0.?222.:530.));
  vec3 glow = air*(low*(.105+.59*day)+high*(.053+.17*upper));
  glow += mix(air,vec3(.84,.935,1.),.69)*line*(.067+.79*day);
  glow += vec3(1.,.364,.114)*dusk*(.25*low+.31*line+.14*high);
  // A thin, cool emissions layer above the unlit Earth. Its projected width
  // follows distance, fading from view once it falls below a pixel.
  if (region==0 && h>0. && mu<0.) {
    float arc = 1.-smoothstep(.0005,.0046,abs(h-.013));
    glow += vec3(.059,.225,.151)*arc*(1.-upper)*smoothstep(.15,.55,radius);
  }
  return glow*shell.y;
}
`
