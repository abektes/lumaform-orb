import { TAU } from './phase.js';

// Motion shared by the engines that paint a pattern on a sphere.
//
// A phase wrapped at TAU is seamless only where it is used whole. `phase * 0.35`
// lands 0.35 of a turn away at the wrap, and noise sampled at a wrapped phase
// never lands back at all; nine engines visibly jumped every 5 to 60 seconds.
// Two rules keep the wrap invisible, and surface-motion.test.mjs checks both:
//
//   - a fractional multiplier needs LONG_PERIOD, and at most two decimals
//     (pass a per-cell random one through centi())
//   - noise is never offset by a phase directly, only by noiseLoop()
export const LONG_PERIOD = TAU * 100;

export const SURFACE_MOTION_GLSL = /* glsl */ `
      // Rounds a multiplier to two decimals, so it closes over LONG_PERIOD.
      float centi(float m) { return floor(m * 100.0 + 0.5) / 100.0; }

      // A closed path through noise space, starting at the origin. Travels at
      // 1.5 units per radian: to replace an offset of phase * k, loop at k / 1.5.
      vec3 noiseLoop(float a) { return 1.5 * vec3(cos(a) - 1.0, 0.0, sin(a)); }

      vec2 spin2(vec2 v, float a) {
        float c = cos(a), s = sin(a);
        return vec2(v.x * c - v.y * s, v.x * s + v.y * c);
      }

      // Two counter-moving layers without averaging them. The mean of two
      // rotations is not a rotation: it shrinks as they separate and flattens
      // to a line at half a turn, which smeared these patterns into stripes
      // within 20 to 40 seconds. Composing them keeps every distance.
      vec3 driftSphere(vec3 d, float drift, float counter) {
        d.xy = spin2(d.xy, drift * 0.5);
        d.zx = spin2(d.zx, counter * 0.5);
        return d;
      }

      // The same for a pattern that reads only xy. A full turn about y would
      // fold the far side over the near one, so this layer sways instead.
      vec2 driftPlane(vec3 d, float drift, float counter) {
        d.zx = spin2(d.zx, 0.35 * sin(counter));
        return spin2(d.xy, drift * 0.5);
      }
`;
