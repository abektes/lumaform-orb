import * as THREE from 'three';
import { createPhaseTracker, decay } from '../core/phase.js';
import { LONG_PERIOD, SURFACE_MOTION_GLSL } from '../core/surface-motion.js';
import { SPHERE_CELLS_GLSL } from '../core/sphere-cells.js';

// Truchet Weave — a Truchet tiling of glowing arcs that re-threads itself.
//
// Every cell holds one of the two classic Truchet quarter-circle pairs,
// chosen by a stable per-cell bit; the glow runs along each arc (the
// distance field gives crisp lines, the arc angle gives the pulse a
// direction to travel). On a slow wrapped slot clock, cells flip their
// orientation — the weave quietly re-threads.
//
// Original code; the tiling is Sébastien Truchet's, 1704.

const FRAME_RADIUS = 2.5;
const BASE_RADIUS = 2.15;

export function createTruchetWeaveEngine({ scene, camera, params }) {
  const currentParams = {
    radius: BASE_RADIUS,
    edgeFade: 0.18,
    colorArc: '#5eead4',
    colorCell: '#0b1220',
    colorFlow: '#fde68a',
    arcGlow: 1.3,
    arcWidth: 1.1,
    cellScale: 9.0,
    flipRate: 0.22,
    flowRate: 0.8,
    gain: 1.0,
    contrast: 1.1,
    light: 0.75,
    rim: 0.3,
    haloStrength: 0.18,
    driftSpin: 0.1,
    counterSpin: -0.07,
    breatheRate: 0.35,
    breatheAmp: 0.06,
    ...params,
  };

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uFlipPhase: { value: 0.0 },
      uFlowPhase: { value: 0.0 },
      uDriftPhase: { value: 0.0 },
      uCounterPhase: { value: 0.0 },
      uBreathePhase: { value: 0.0 },
      uDitherPhase: { value: 0.0 },
      uPulse: { value: 0.0 },
      cameraWorldMatrix: { value: camera.matrixWorld },
      cameraProjectionMatrixInverse: { value: camera.projectionMatrixInverse },
      uColorArc: { value: new THREE.Color(currentParams.colorArc) },
      uColorCell: { value: new THREE.Color(currentParams.colorCell) },
      uColorFlow: { value: new THREE.Color(currentParams.colorFlow) },
      uRimColor: { value: new THREE.Color(currentParams.colorFlow) },
      uRadius: { value: currentParams.radius },
      uEdgeFade: { value: currentParams.edgeFade },
      uArcGlow: { value: currentParams.arcGlow },
      uArcWidth: { value: currentParams.arcWidth },
      uCellScale: { value: currentParams.cellScale },
      uGain: { value: currentParams.gain },
      uContrast: { value: currentParams.contrast },
      uLight: { value: currentParams.light },
      uRim: { value: currentParams.rim },
      uBreatheAmp: { value: currentParams.breatheAmp },
      uPointer: { value: new THREE.Vector2(0, 0) },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = vec4(position, 1.0); }
    `,
    fragmentShader: `
      uniform float uFlipPhase;
      uniform float uFlowPhase;
      uniform float uDriftPhase;
      uniform float uCounterPhase;
      uniform float uBreathePhase;
      uniform float uDitherPhase;
      uniform float uPulse;
      uniform vec3 uColorArc;
      uniform vec3 uColorCell;
      uniform vec3 uColorFlow;
      uniform vec3 uRimColor;
      uniform float uRadius;
      uniform float uEdgeFade;
      uniform float uArcGlow;
      uniform float uArcWidth;
      uniform float uCellScale;
      uniform float uGain;
      uniform float uContrast;
      uniform float uLight;
      uniform float uRim;
      uniform float uBreatheAmp;
      uniform vec2 uPointer;

      uniform mat4 cameraWorldMatrix;
      uniform mat4 cameraProjectionMatrixInverse;

      varying vec2 vUv;
${SURFACE_MOTION_GLSL}${SPHERE_CELLS_GLSL}
      float hash13(vec3 p3) {
        p3 = fract(p3 * 0.1131);
        p3 += dot(p3, p3.zyx + 19.19);
        return fract((p3.x + p3.y) * p3.z);
      }

      vec3 toOklab(vec3 c) {
        c = max(c, vec3(0.0));
        float l = pow(dot(c, vec3(0.4122214708, 0.5363325363, 0.0514459929)), 1.0 / 3.0);
        float m = pow(dot(c, vec3(0.2119034982, 0.6806995451, 0.1073969566)), 1.0 / 3.0);
        float s = pow(dot(c, vec3(0.0883024619, 0.2817188376, 0.6299787005)), 1.0 / 3.0);
        return vec3(
          0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
          1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
          0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s);
      }

      vec3 fromOklab(vec3 lab) {
        float l3 = lab.x + 0.3963377774 * lab.y + 0.2158037573 * lab.z;
        float m3 = lab.x - 0.1055613458 * lab.y - 0.0638541728 * lab.z;
        float s3 = lab.x - 0.0894841775 * lab.y - 1.2914855480 * lab.z;
        float L = l3 * l3 * l3;
        float M = m3 * m3 * m3;
        float S = s3 * s3 * s3;
        return vec3(
          dot(vec3(L, M, S), vec3(4.0767416621, -3.3077115913, 0.2309699292)),
          dot(vec3(L, M, S), vec3(-1.2684380046, 2.6097574011, -0.3413193965)),
          dot(vec3(L, M, S), vec3(-0.0041960863, -0.7034186147, 1.7076147010)));
      }

      vec3 oklabMix(vec3 a, vec3 b, float t) {
        return fromOklab(mix(toOklab(a), toOklab(b), clamp(t, 0.0, 1.0)));
      }

      vec2 intersectSphere(vec3 ro, vec3 rd, float r) {
        float b = dot(ro, rd);
        float c = dot(ro, ro) - r * r;
        float h = b * b - c;
        if (h < 0.0) return vec2(0.0);
        h = sqrt(h);
        return vec2(-b - h, -b + h);
      }

      void main() {
        vec2 ndc = (vUv - 0.5) * 2.0;
        vec4 clipPos = vec4(ndc, -1.0, 1.0);
        vec4 viewPos = cameraProjectionMatrixInverse * clipPos;
        vec3 rd = normalize((cameraWorldMatrix * vec4(viewPos.xyz, 0.0)).xyz);
        vec3 ro = cameraPosition;

        float breathe = 1.0 + uBreatheAmp * cos(uBreathePhase) + uPulse * 0.05;
        float radius = uRadius * breathe;

        vec2 hit = intersectSphere(ro, rd, radius);
        if (hit.y <= 0.0) { gl_FragColor = vec4(0.0); return; }

        vec3 p = normalize(ro + rd * hit.x);
        vec3 pole = normalize(vec3(uPointer.x * 0.35, uPointer.y * 0.35, 1.0));
        vec3 tX = normalize(cross(pole, vec3(0.0, 1.0, 0.0) + vec3(0.001)));
        vec3 tY = cross(pole, tX);
        vec3 domain = vec3(dot(p, tX), dot(p, tY), dot(p, pole));

        // Square tiles wrapped round the ball on the six faces of a cube. Every
        // tile edge has an arc end at its midpoint, so the weave runs straight
        // across from one face to the next. A face holds a whole number of tiles,
        // so density moves in steps, and is a geometry parameter for that reason.
        float n = max(2.0, floor(uCellScale * 1.5707963 + 0.5));
        vec3 at = cubeFace(driftSphere(domain, uDriftPhase, uCounterPhase));
        vec2 id = clamp(floor(at.xy * n), 0.0, n - 1.0);
        vec2 f = at.xy * n - id;
        float cellRand = hash21(id.x + (id.y + at.z * n) * n).x;

        // Orientation: a stable bit, flipped when the slot clock passes.
        // Only the slot's parity matters, so the flip phase wraps at 2. At 1 every
        // cell that had flipped snapped back together.
        float slot = floor(uFlipPhase + cellRand * 0.61);
        float bit = mod(floor(cellRand * 13.0) + floor(slot), 2.0);

        // The two valid Truchet pairs: arcs through (0,0)+(1,1) or
        // (1,0)+(0,1). Distance to whichever pair this cell's bit chose.
        vec2 cA = bit < 0.5 ? vec2(0.0) : vec2(1.0, 0.0);
        vec2 cB = bit < 0.5 ? vec2(1.0) : vec2(0.0, 1.0);
        float d1 = abs(length(f - cA) - 0.5);
        float d2 = abs(length(f - cB) - 0.5);
        float d = min(d1, d2);
        vec2 cc = d1 < d2 ? cA : cB;

        float w = 0.055 * uArcWidth;
        float line = 1.0 - smoothstep(w * 0.45, w, d);
        float halo = 1.0 - smoothstep(w, w * 3.2, d);

        // Flow: the arc's own angle drives a pulse travelling along it.
        float arcAng = atan(f.y - cc.y, f.x - cc.x);
        float pulse = 0.55 + 0.45 * sin(arcAng * 2.0 - uFlowPhase * 3.0 + cellRand * 6.2831853);

        vec3 lin1 = max(uColorArc, vec3(0.0));
        vec3 col = uColorCell * (0.7 + 0.3 * halo * 0.3);
        col = oklabMix(col, lin1 * (0.55 + 0.45 * pulse), line);
        col = oklabMix(col, uColorFlow * (0.5 + 0.5 * pulse), line * halo * pow(pulse, 3.0) * 0.65);
        col += lin1 * line * uArcGlow * 0.3 * pulse;

        vec3 lightDir = normalize(vec3(0.55, 0.65, 0.55));
        float lambert = clamp(dot(p, lightDir), 0.0, 1.0);
        float fresnel = pow(1.0 - clamp(dot(p, -rd), 0.0, 1.0), 2.6);
        float terminator = 0.3 + 0.7 * lambert;
        col *= terminator * uLight;
        col += uRimColor * fresnel * uRim;
        col += lin1 * uPulse * 0.15;

        col *= uGain;
        col = (col - 0.5) * uContrast + 0.5;

        float dither = hash13(vec3(gl_FragCoord.xy, uDitherPhase * 371.0));
        col += (dither - 0.5) * (1.0 / 255.0) * 3.0;

        float rimDist = 1.0 - fresnel;
        float edge = smoothstep(0.0, uEdgeFade, rimDist);
        gl_FragColor = vec4(max(col, vec3(0.0)), edge);
      }
    `,
    transparent: true,
    depthWrite: false,
  });

  const haloMaterial = new THREE.ShaderMaterial({
    uniforms: {
      glowColor: { value: new THREE.Color(currentParams.colorArc) },
      glowStrength: { value: currentParams.haloStrength },
    },
    vertexShader: `
      varying vec3 vNormal;
      varying vec3 vViewPosition;
      void main() {
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vViewPosition = -mvPosition.xyz;
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: `
      uniform vec3 glowColor;
      uniform float glowStrength;
      varying vec3 vNormal;
      varying vec3 vViewPosition;
      void main() {
        vec3 normal = normalize(vNormal);
        vec3 viewDir = normalize(vViewPosition);
        float fresnel = pow(1.0 - max(dot(viewDir, normal), 0.0), 3.0);
        float innerFade = smoothstep(1.0, 0.82, max(dot(viewDir, normal), 0.0));
        gl_FragColor = vec4(glowColor, fresnel * innerFade * glowStrength);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.FrontSide,
  });

  const haloMesh = new THREE.Mesh(
    new THREE.SphereGeometry(BASE_RADIUS * 1.03, 48, 48),
    haloMaterial
  );
  haloMesh.renderOrder = 1;
  scene.add(haloMesh);

  const fullScreenQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  fullScreenQuad.frustumCulled = false;
  fullScreenQuad.renderOrder = 0;
  scene.add(fullScreenQuad);

  let pulseValue = 0;
  const phaseTracker = createPhaseTracker();

  function applyParams(nw) {
    Object.assign(currentParams, nw);
    if (nw.radius !== undefined) {
      material.uniforms.uRadius.value = nw.radius;
      haloMesh.scale.setScalar(nw.radius / BASE_RADIUS);
    }
    if (nw.edgeFade !== undefined) material.uniforms.uEdgeFade.value = nw.edgeFade;
    if (nw.arcGlow !== undefined) material.uniforms.uArcGlow.value = nw.arcGlow;
    if (nw.arcWidth !== undefined) material.uniforms.uArcWidth.value = nw.arcWidth;
    if (nw.cellScale !== undefined) material.uniforms.uCellScale.value = nw.cellScale;
    if (nw.gain !== undefined) material.uniforms.uGain.value = nw.gain;
    if (nw.contrast !== undefined) material.uniforms.uContrast.value = nw.contrast;
    if (nw.light !== undefined) material.uniforms.uLight.value = nw.light;
    if (nw.rim !== undefined) material.uniforms.uRim.value = nw.rim;
    if (nw.breatheAmp !== undefined) material.uniforms.uBreatheAmp.value = nw.breatheAmp;
    if (nw.colorArc) {
      material.uniforms.uColorArc.value.set(nw.colorArc);
      haloMaterial.uniforms.glowColor.value.set(nw.colorArc);
    }
    if (nw.colorCell) material.uniforms.uColorCell.value.set(nw.colorCell);
    if (nw.colorFlow) material.uniforms.uColorFlow.value.set(nw.colorFlow);
    if (nw.haloStrength !== undefined) haloMaterial.uniforms.glowStrength.value = nw.haloStrength;
  }

  return {
    frame: { radius: 2.5 },

    update({ time, delta, pointer }) {
      pulseValue = decay(pulseValue, 5.0, delta);
      phaseTracker.advance(time);

      material.uniforms.uFlipPhase.value = phaseTracker.phase('flip', currentParams.flipRate, 2.0);
      material.uniforms.uFlowPhase.value = phaseTracker.phase('flow', currentParams.flowRate);
      material.uniforms.uDriftPhase.value = phaseTracker.phase('drift', currentParams.driftSpin, LONG_PERIOD);
      material.uniforms.uCounterPhase.value = phaseTracker.phase('counter', currentParams.counterSpin, LONG_PERIOD);
      material.uniforms.uBreathePhase.value = phaseTracker.phase('breathe', currentParams.breatheRate);
      material.uniforms.uDitherPhase.value = phaseTracker.phase('dither', 9.7);
      material.uniforms.uPulse.value = pulseValue;
      material.uniforms.uPointer.value.copy(pointer);

      material.uniforms.cameraWorldMatrix.value.copy(camera.matrixWorld);
      material.uniforms.cameraProjectionMatrixInverse.value.copy(camera.projectionMatrixInverse);
    },

    setParams: applyParams,
    onPulse() { pulseValue = 1.0; },

    dispose() {
      scene.remove(fullScreenQuad);
      scene.remove(haloMesh);
      material.dispose();
      haloMaterial.dispose();
      fullScreenQuad.geometry.dispose();
      haloMesh.geometry.dispose();
    },
  };
}
