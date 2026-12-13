// Controls that do something, and clicks that are answered.
//
// Six disc engines once had an Edge Softness slider that nothing read, and
// Auris counted clicks without ever showing one. Both look wired up: the
// uniform is declared and set, the pulse decays. Only what happens at the far
// end tells, so this follows each one there.
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import * as engines from '../src/engines/index.js';
import { ENGINE_CATALOG, getDefaultEngineParams } from '../src/engine-catalog.js';

let failures = 0;
function ok(name, condition, extra = '') {
  console.log(`${condition ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`);
  if (!condition) failures++;
}

const sourceOf = (file) => readFileSync(new URL(`../src/engines/${file}`, import.meta.url), 'utf8');

// --- every uniform a shader declares, it reads ---

// Leftovers no control depends on: there is none, or the engine uses its value
// in JS. Nothing a slider sets belongs here.
const KNOWN = {
  caustics: ['uRimColor'],
  nebula: ['uFractalWarpSpeed'],
  aqueous: ['uBreatheSpeed'],
  quantum: ['uPointer'],
  singularity: ['uPointer'],
};

for (const { id, file } of ENGINE_CATALOG) {
  const unread = new Set();
  for (const [shader] of sourceOf(file).matchAll(/`[^`]*`/g)) {
    const code = shader.replace(/\/\/.*$/gm, '');
    for (const [, name] of code.matchAll(/uniform\s+\w+\s+(\w+)/g)) {
      if (code.match(new RegExp(`\\b${name}\\b`, 'g')).length < 2) unread.add(name);
    }
  }
  const known = KNOWN[id] ?? [];
  const fresh = [...unread].filter((name) => !known.includes(name));
  ok(`${id}: every uniform is read`, fresh.length === 0, fresh.join(', '));
  const fixed = known.filter((name) => !unread.has(name));
  ok(`${id}: the known list is current`, fixed.length === 0, fixed.length ? `remove ${fixed.join(', ')}` : '');
}

// --- a click on Auris shows, then passes ---

{
  const scene = new THREE.Scene();
  const renderer = { getSize: (v) => v.set(800, 600), getPixelRatio: () => 1 };
  const params = { ...getDefaultEngineParams('auris'), rotSpeedX: 0, rotSpeedY: 0, rotSpeedZ: 0 };
  const engine = engines.auris({ scene, camera: new THREE.PerspectiveCamera(), renderer, params });
  const step = (delta) => engine.update({ time: 0, delta, pointer: new THREE.Vector2() });
  const look = () => {
    let light = 0;
    scene.traverse((o) => { light = o.material?.uniforms?.uLightIntensity?.value ?? light; });
    return { size: scene.children[0].scale.x, light };
  };

  step(0);
  const rest = look();
  engine.onPulse();
  step(0);
  const clicked = look();
  ok('auris swells and brightens on a click', clicked.size > rest.size && clicked.light > rest.light);
  step(3);
  const after = look();
  ok('and settles back', Math.abs(after.size - rest.size) < 1e-3 && Math.abs(after.light - rest.light) < 1e-3);

  // It used to hang a small ball out along the light, a leftover from tuning.
  ok('auris draws only the solid', scene.children.length === 1, `${scene.children.length} objects`);
  engine.dispose();
  ok('auris disposes cleanly', scene.children.length === 0);
}

// --- wire colour and glow answer at once ---

// Star Polytope never read its glow. Auris baked both into its vertices, so a
// slider, or a preset of the same shape, left the old colour on screen.
for (const [id, extra] of [['polytope', {}], ['auris', { archetype: 'nested_hex' }]]) {
  const scene = new THREE.Scene();
  const renderer = { getSize: (v) => v.set(800, 600), getPixelRatio: () => 1 };
  const engine = engines[id]({
    scene, camera: new THREE.PerspectiveCamera(), renderer, params: { ...getDefaultEngineParams(id), ...extra },
  });
  const wire = () => {
    let color;
    scene.traverse((o) => { if (o.isLine2) color = o.material.color.clone(); });
    return color;
  };
  engine.setParams({ wireColor: '#ff0000' });
  const red = wire();
  ok(`${id}: the wire takes a new colour`, red.r > 0 && red.g === 0 && red.b === 0);
  engine.setParams({ wireGlow: 0.5 });
  const dim = wire().r;
  engine.setParams({ wireGlow: 3.5 });
  ok(`${id}: and its glow`, Math.abs(wire().r / dim - 7) < 1e-6, `${dim} to ${wire().r}`);
  engine.dispose();
}

// --- the solids turn as one ---

// A pattern turned without its solid slides over it. So the turn belongs to the
// ray, before the march, for a shape that shows it; a ring turned about its own
// axis only has to be measured after the tilt that its shape was given.
{
  const box = sourceOf('led-box-engine.js');
  const march = box.indexOf('map(ro + rd * t, size)');
  ok('ledbox turns the view before it marches',
    box.indexOf('ro.xz = spin * ro.xz') > 0 && box.indexOf('rd.xz = spin * rd.xz') < march);
  ok('and nothing after it', !box.slice(march).includes('uSpinPhase)'));

  const torus = sourceOf('quant-torus-engine.js');
  const tilt = torus.indexOf('q.yz = rot2(uTilt) * q.yz');
  ok('quanttorus tilts, then turns about its own axis',
    tilt > 0 && torus.indexOf('q.xz = rot2(uSpinPhase) * q.xz') > tilt);
}

console.log(failures ? `\n${failures} failure(s)` : '\nall passed');
process.exit(failures ? 1 : 0);
