import * as THREE from 'three';

/**
 * The codex view of the Citadel (MEIMG-007) shows short, tapered white
 * tracks with cool blue-violet shoulders. Keep the APEX colour code at
 * the edge. A narrow spindle and wake share one draw with a small
 * end-on cue, visible only when the track collapses along the line of sight.
 * Spent main rounds cool briefly in the same batch at their confirmed contact.
 */
export function projectileBatch(bolt: THREE.BufferGeometry, capacity: number): THREE.InstancedMesh {
  const p = bolt.getAttribute('position');
  const n = p.count;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([
    ...p.array,
    // Across the wake, from tail to nose. The shader faces it toward the eye.
    -1, 0, -.5, 1, 0, -.5, 1, 0, .5, -1, 0, .5,
    // End-on coverage when the track is foreshortened to a point.
    -1, -1, .46, 1, -1, .46, 1, 1, .46, -1, 1, .46,
  ], 3));
  const layer = new Float32Array(n + 8);
  layer.fill(1, n, n + 4);
  layer.fill(2, n + 4);
  geometry.setAttribute('layer', new THREE.BufferAttribute(layer, 1));
  geometry.setAttribute('cooling',
    new THREE.InstancedBufferAttribute(new Float32Array(capacity),1).setUsage(THREE.DynamicDrawUsage));
  geometry.setIndex([
    ...bolt.index!.array,
    n, n+1, n+2, n, n+2, n+3,
    n+4, n+5, n+6, n+4, n+6, n+7,
  ]);
  const material = new THREE.ShaderMaterial({
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true,
    vertexShader: /* glsl */`
      #include <common>
      #include <logdepthbuf_pars_vertex>
      attribute float layer;
      attribute float cooling;
      varying vec3 vTint;
      varying vec4 vTrack;
      varying float spent;
      void main() {
        mat4 frame = modelViewMatrix * instanceMatrix;
        float width = length(frame[0].xyz);
        float weight = smoothstep(.17, 1.15, width);
        vec3 centre = frame[3].xyz + frame[2].xyz * position.z;
        float depth = max(.001, -centre.z);
        // Bound both sub-pixel flicker at fleet scale and glare when riding
        // the round. A light tracer stays finer than a main-battery shot.
        float focal = projectionMatrix[1][1];
        float radius = clamp(width * .60, depth * mix(.005, .011, weight) / focal, depth * .026 / focal);
        float age = .5 - position.z;
        float span = max(.001, length(frame[2].xyz));
        float head = min(.42, 5. * width / span);
        if (layer < .5) {
          // Keep the solid core narrow and wholly behind the simulated tip.
          // It must not make a second, bright shoulder at long range.
          centre += frame[2].xyz * age * (1. - head);
          centre += mat3(frame) * vec3(position.xy, 0.) * min(.41, depth * .014 / (width * focal));
        } else {
          vec3 across = cross(frame[2].xyz, -frame[3].xyz);
          float area = dot(across, across);
          if (layer < 1.5) {
            across *= inversesqrt(max(1.e-12, area));
            centre += across * position.x * radius;
          } else {
            // A broadside track carries no camera-facing flare. Only the
            // remnant of a track shorter than two widths needs help.
            float projected = sqrt(area / max(.00001, dot(frame[3].xyz,frame[3].xyz)));
            float axial = 1. - smoothstep(.16, 1.05, projected / radius);
            centre += frame[2].xyz * (age - head * .2);
            centre.xy += position.xy * radius * (.38 * axial);
          }
        }
        vTrack = vec4(position.x, layer < 1.5 ? age : position.y, layer, weight);
        vTint = instanceColor;
        spent = cooling;
        gl_Position = projectionMatrix * vec4(centre, 1.);
        #include <logdepthbuf_vertex>
      }
    `,
    fragmentShader: /* glsl */`
      #include <common>
      #include <logdepthbuf_pars_fragment>
      varying vec3 vTint;
      varying vec4 vTrack;
      varying float spent;
      void main() {
        #include <logdepthbuf_fragment>
        float t = vTrack.y;
        float heavy = vTrack.w;
        float power = mix(.72, 1., heavy);
        // The hard front leaves first. Only the dimmer trail cools in place.
        float hot = 1.-smoothstep(.0,.39,spent);
        float cool = 1.-smoothstep(.03,1.,spent);
        vec3 light;
        float opacity;
        if (vTrack.z < .5) {
          light = mix(vTint, vec3(.87,.99,1.), .95);
          opacity = hot * (.57 - .26 * t) * (1. - smoothstep(.1, 1., t));
        } else if (vTrack.z < 1.5) {
          // At Earth the head is an elongated white slash, followed
          // by ice blue and a hairline indigo wake. No hot motor disc.
          float edge = smoothstep(0.,.034,t);
          float line = 1.-smoothstep(.073,.42,t);
          float fade = (1.-smoothstep(.21,1.,t)) * edge;
          float r2 = vTrack.x * vTrack.x;
          float width = mix(.182,.058,smoothstep(.03,.75,t));
          float footprint = min(.62, fwidth(vTrack.x)*.38);
          float span = width + footprint;
          float strand = exp2(-r2 / (span*span)) * sqrt(max(.0,width/span));
          float veil = exp2(-r2*5.7) * (.16 + .18*heavy);
          float spine = exp2(-r2/(span*span*.54));
          float flash = line * hot;
          // Preserve the special tint on green-white lances and heavy
          // payloads. Ordinary APEX amber is confined to the muzzle.
          float special = step(.62,vTint.b);
          vec3 tint = mix(vec3(.071,.47,1.),vTint,special*.86);
          vec3 shadow = mix(vec3(.052,.072,.61),vTint,special*.36);
          vec3 field = mix(shadow,tint,(1.-smoothstep(.16,.72,t))*(.38+.62*hot));
          // Opposing blue folds in the mass field open behind the
          // leading edge and draw back to a hairline as the wake cools.
          // Both fade into the same strand at fleet viewing distances.
          float bow = smoothstep(.018,.28,t)*(1.-smoothstep(.18,.84,t));
          float fold = abs(vTrack.x)-(.112+.27*bow + .19*spent);
          float sigma = .074+.21*footprint;
          float sheath = exp2(-fold*fold/(sigma*sigma)) * bow * heavy
                       * (1.-smoothstep(.07,.29,footprint));
          light = mix(field,vec3(1.13,1.3,1.6),spine*hot*(1.-smoothstep(.045,.28,t)));
          opacity = power * fade * cool *
            (strand*(.60+.92*flash)+veil*(.50+.50*flash)+.27*sheath);
        } else {
          float r2 = dot(vTrack.xy, vTrack.xy);
          light = mix(vTint, vec3(.80, .92, 1.), .69);
          opacity = power * hot * .59 * exp2(-r2 * 8.);
        }
        gl_FragColor = vec4(light, opacity);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const mesh = new THREE.InstancedMesh(geometry, material, capacity);
  mesh.name = 'Mass accelerator trails';
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  // Supply the attribute even if the first frame has no shots.
  mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3).setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.count = 0;
  return mesh;
}

/**
 * How long a piercing round's lance is drawn: `full` at most, and no longer than the way the round has flown
 * (`speed` in render units a second; its age is read from what is left of the life it was fired with).
 */
export function railStreak(full: number, speed: number, ttl: number | undefined, weapon: { range?: number; projectileSpeed?: number }): number {
  if (ttl === undefined || !weapon.range || !weapon.projectileSpeed) return full;
  const flown = Math.max(0, (weapon.range * 1.6) / weapon.projectileSpeed + 0.5 - ttl) * speed;
  return Math.max(0.05, Math.min(full, flown));
}
