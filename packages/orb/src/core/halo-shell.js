import * as THREE from 'three';

// The thin atmosphere around a shaded ball: a rim that brightens towards the
// edge, then fades out just beyond it.
//
// It was copied into thirteen engines as a fixed-size shell, brightest at its
// own outer edge and cut off there. When the ball breathed in, the shell stayed
// behind as a hard coloured ring. So the engine calls fit() every frame with
// the radius it is about to draw, and the light ends at nothing.

// How far past the ball the glow reaches, as a fraction of its radius.
const REACH = 0.09;

export function createHaloShell({ color, strength }) {
  const material = new THREE.ShaderMaterial({
    uniforms: {
      glowColor: { value: new THREE.Color(color) },
      glowStrength: { value: strength },
      uRadius: { value: 1 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vPosition;
      varying vec3 vCenter;
      void main() {
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        vPosition = mvPosition.xyz;
        vCenter = (modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 glowColor;
      uniform float glowStrength;
      uniform float uRadius;
      varying vec3 vPosition;
      varying vec3 vCenter;
      void main() {
        // How close this line of sight passes to the centre, in ball radii: 1 is
        // exactly the ball's outline, at any camera distance or angle.
        float b = length(cross(vCenter, normalize(vPosition))) / uRadius;

        // Over the ball: the fresnel rim of a shell 3% larger than it.
        float facing = sqrt(1.0 - pow(min(b, 1.0) / 1.03, 2.0));
        float rim = pow(1.0 - facing, 3.0) * (1.0 - smoothstep(0.82, 1.0, facing));

        // Past it: the same light, falling to nothing.
        float out01 = clamp((b - 1.0) / ${REACH.toFixed(2)}, 0.0, 1.0);
        gl_FragColor = vec4(glowColor, rim * (1.0 - out01) * (1.0 - out01) * glowStrength);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.FrontSide,
  });

  // Slightly larger than the glow, so its polygon edge falls where there is none.
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1 + REACH + 0.01, 48, 48), material);
  mesh.renderOrder = 1;

  return {
    mesh,
    set({ color: nextColor, strength: nextStrength } = {}) {
      if (nextColor) material.uniforms.glowColor.value.set(nextColor);
      if (nextStrength !== undefined) material.uniforms.glowStrength.value = nextStrength;
    },
    // The ball's radius this frame, breathing and pulse included.
    fit(radius) {
      mesh.scale.setScalar(radius);
      material.uniforms.uRadius.value = radius;
    },
    dispose() {
      mesh.geometry.dispose();
      material.dispose();
    },
  };
}
