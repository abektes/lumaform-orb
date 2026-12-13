// A transparent snapshot has to reach the passes that decide alpha.
//
// It used to clear the scene background and the clear colour, which stopped
// mattering when the backdrop moved into its own pass: every "transparent" PNG
// came out fully opaque. Switching that pass alone is not enough either. Glow
// carries no alpha, so an engine made only of light saved as an empty image.
import * as THREE from 'three';
import { createBackgroundPass, createFinishPass, STORABLE_LIGHT_COVERAGE } from '@lumaform/orb/internal';
import { captureMethods } from '../src/core/studio-capture.js';

let failures = 0;
function ok(name, condition, extra = '') {
  console.log(`${condition ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`);
  if (!condition) failures++;
}

// Real passes, fake GPU: `seen` is what the composer would have drawn with.
function fakeStudio({ global = {}, encode = () => 'data:,' } = {}) {
  const background = createBackgroundPass();
  const finish = createFinishPass();
  background.set({ background: '#030304', transparent: !!global.transparentBg });
  finish.set(global, { transparent: !!global.transparentBg });
  const alpha = () => ({
    opaque: background.pass.material.uniforms.uOpaque.value,
    coverage: finish.pass.material.uniforms.uLightCoverage.value,
    finishEnabled: finish.pass.enabled,
    setting: finish.settings.lightCoverage,
  });
  const studio = {
    seen: null,
    alpha,
    background,
    finish,
    isRecordingClip: false,
    scene: new THREE.Scene(),
    camera: new THREE.PerspectiveCamera(),
    activeEngine: null,
    framedDistance: 9,
    renderer: {
      getSize: (v) => v.set(800, 600),
      getPixelRatio: () => 1,
      setPixelRatio() {},
      setSize() {},
      getClearColor: (c) => c,
      getClearAlpha: () => 0,
      setClearColor() {},
      domElement: { toDataURL: () => encode() },
    },
    composer: {
      _width: 800, _height: 600, _pixelRatio: 1,
      setPixelRatio() {},
      setSize() {},
      render() { studio.seen = alpha(); },
    },
    refitCamera() {},
    updateFinishFrame() {},
    renderToDataURL: captureMethods.renderToDataURL,
  };
  return studio;
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

{
  const studio = fakeStudio();
  const before = studio.alpha();
  studio.renderToDataURL({ transparent: true });
  ok('a transparent snapshot drops the backdrop', studio.seen.opaque === 0);
  ok('glow gets enough alpha to be stored', studio.seen.coverage === STORABLE_LIGHT_COVERAGE && studio.seen.finishEnabled);
  ok('the live view is put back afterwards', same(studio.alpha(), before));

  studio.renderToDataURL({});
  ok('an ordinary snapshot is untouched', same(studio.seen, before));
}

{
  const studio = fakeStudio({ global: { transparentBg: true, lightCoverage: 0.6 } });
  const before = studio.alpha();
  studio.renderToDataURL({ transparent: true });
  ok('a higher lightCoverage the user chose is kept', studio.seen.coverage === 0.6);
  ok('a live transparent view stays transparent', same(studio.alpha(), before) && before.opaque === 0);
}

{
  const studio = fakeStudio({ encode: () => { throw new Error('tainted canvas'); } });
  const before = studio.alpha();
  let threw = false;
  try { studio.renderToDataURL({ transparent: true }); } catch { threw = true; }
  ok('a failed encode still puts the live view back', threw && same(studio.alpha(), before));
}

console.log(failures ? `\n${failures} failure(s)` : '\nall passed');
process.exit(failures ? 1 : 0);
