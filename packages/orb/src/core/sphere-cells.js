// Ways to divide a sphere into cells, for engines whose pattern is made of them.
//
// The obvious routes both fail on a ball. A grid projected onto the front
// stretches into slivers at the edge, and latitude/longitude pinches at the
// poles. Which of these two fits depends on what a cell has to do:
//
//   - fibonacci*: round things, evenly spaced, no grid (beads, radar returns)
//   - cube*:      square tiles that must meet edge to edge (pixels, Truchet)
export const SPHERE_CELLS_GLSL = /* glsl */ `
      const float GOLDEN = 0.61803398875;

      // Points for one per 1 / density squared of surface.
      float fibonacciCount(float density) { return 12.566371 * density * density; }

      // Point id of n, on a spiral around y. Position depends smoothly on n, so
      // a modulated density slides the points instead of reshuffling them.
      vec3 fibonacciPoint(float id, float n) {
        float a = 6.2831853 * fract(id * GOLDEN);
        float y = 1.0 - (2.0 * id + 1.0) / n;
        float s = sqrt(max(1.0 - y * y, 0.0));
        return vec3(s * cos(a), y, s * sin(a));
      }

      // The lattice cell around d, so only four points need measuring (Keinert
      // et al., "Spherical Fibonacci Mapping"). Near any latitude the spiral is
      // a grid spanned by two consecutive Fibonacci steps, returned in steps.
      vec2 fibonacciCell(vec3 d, float n, out vec2 steps) {
        float k = max(2.0, floor(log(n * 7.0248147 * max(1.0 - d.y * d.y, 1e-6)) / 0.96242365));
        float f = pow(1.61803398875, k) / 2.2360679775;
        steps = floor(vec2(f, f * 1.61803398875) + 0.5);
        vec2 dy = 2.0 * steps / n;
        vec2 da = 6.2831853 * (fract((steps + 1.0) * GOLDEN) - GOLDEN);
        mat2 inv = mat2(dy.y, -dy.x, da.y, -da.x) / (dy.y * da.x - dy.x * da.y);
        return floor(inv * vec2(atan(d.z, d.x), d.y - 1.0 + 1.0 / n));
      }

      // The id of one of the cell's four corners, i = 0..3.
      float fibonacciId(vec2 cell, vec2 steps, float i, float n) {
        vec2 corner = cell + vec2(mod(i, 2.0), floor(i * 0.5));
        return clamp(dot(steps, corner), 0.0, floor(n) - 1.0);
      }

      // Two random values per point (Hoskins). Neighbours on the spiral differ
      // by a fixed step, which a weaker hash turns into visible patches.
      vec2 hash21(float p) {
        vec3 p3 = fract(vec3(p) * vec3(0.1031, 0.1030, 0.0973));
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.xx + p3.yz) * p3.zy);
      }

      // Where d falls on a cube wrapped around the sphere: xy in 0..1 across the
      // face, z the face, 0..5. Spaced by angle, which keeps the squares within
      // about a third of each other in area; a plain cube map's vary fivefold.
      vec3 cubeFace(vec3 d) {
        vec3 a = abs(d);
        vec2 uv;
        float face;
        if (a.z >= a.x && a.z >= a.y) { uv = d.xy / a.z; face = d.z > 0.0 ? 0.0 : 1.0; }
        else if (a.y >= a.x) { uv = d.xz / a.y; face = d.y > 0.0 ? 2.0 : 3.0; }
        else { uv = d.yz / a.x; face = d.x > 0.0 ? 4.0 : 5.0; }
        return vec3(atan(uv) * 0.63661977 + 0.5, face);
      }

      // The inverse: the direction of a point on a face.
      vec3 cubeDirection(vec3 at) {
        vec2 uv = tan((at.xy - 0.5) * 1.5707963);
        float side = mod(at.z, 2.0) < 0.5 ? 1.0 : -1.0;
        if (at.z < 1.5) return normalize(vec3(uv, side));
        if (at.z < 3.5) return normalize(vec3(uv.x, side, uv.y));
        return normalize(vec3(side, uv));
      }
`;
