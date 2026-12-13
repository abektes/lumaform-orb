// Patterns that keep their shape, and phases whose wrap cannot be seen.
//
// Both bugs this guards against look fine for the first few seconds, which is
// how they shipped in 0.3.0: eight engines averaged two rotations and smeared
// into stripes within a minute, and nine jumped whenever a wrapped phase was
// used at a fraction of its rate. Node cannot run the shaders, so this reads
// them: every use of a phase must land on a whole turn when the phase wraps.
import { readFileSync, readdirSync } from 'node:fs';
import { TAU } from '../src/core/phase.js';
import { LONG_PERIOD } from '../src/core/surface-motion.js';

let failures = 0;
function ok(name, condition, extra = '') {
  console.log(`${condition ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`);
  if (!condition) failures++;
}

const whole = (x) => Math.abs(x - Math.round(x)) < 1e-6;
const PERIODS = { undefined: TAU, LONG_PERIOD, TAU };

// uniform name -> period, for phases set from the tracker.
function phasePeriods(source) {
  const out = new Map();
  const call = /uniforms\.(u\w+Phase)\.value\s*=\s*phaseTracker\.phase\(\s*'\w+',\s*([^,;]+?)(?:,\s*([^,;]+?))?\s*\);/g;
  for (const [, uniform, , period] of source.matchAll(call)) {
    out.set(uniform, PERIODS[period] ?? Number(period));
  }
  return out;
}

// Every problem with how a shader reads one phase, as text.
function wrapFaults(source) {
  const faults = [];
  const shader = source.replace(/\/\/.*$/gm, '');
  for (const [uniform, period] of phasePeriods(source)) {
    if (uniform === 'uDitherPhase') continue; // noise by design, reseeded every frame
    // Counted in turns: a phase that wraps at a whole number feeds a lattice.
    const turns = whole(period / TAU) ? period / TAU : period;
    for (const line of shader.split('\n')) {
      if (!line.includes(uniform) || /uniform float|\{ value:|\.value/.test(line)) continue;
      // Noise has no period, so a phase may reach it only through noiseLoop().
      const bare = line.replace(/noiseLoop\([^()]*(?:\([^()]*\))?[^()]*\)/g, '');
      if (/\bv?noise\(|\bfbm\(/.test(bare) && bare.includes(uniform)) {
        faults.push(`${uniform} offsets noise directly: ${line.trim()}`);
      }
      // driftSphere halves what it is given, and so does `(a - b) * 0.5`.
      const halved = /driftSphere\(/.test(line) || new RegExp(`\\([^()]*${uniform}[^()]*\\) \\* 0\\.5`).test(line);
      if (halved && !whole(turns / 2)) faults.push(`${uniform} is halved but wraps on an odd turn: ${line.trim()}`);
      const uses = line.matchAll(new RegExp(`${uniform}\\s*\\*\\s*(centi\\(|\\(([^()]*)\\)|[\\d.]+)`, 'g'));
      for (const [, factor, inner] of uses) {
        if (factor === 'centi(') {
          if (!whole(turns / 100)) faults.push(`${uniform} needs LONG_PERIOD for centi(): ${line.trim()}`);
          continue;
        }
        // (a + i * b) inside a loop: whole for every i when a and b both are.
        const numbers = inner ? inner.match(/\d+\.\d+/g) ?? [] : [factor];
        if (inner && /[rR]and|\bh\d/.test(inner) && !/floor/.test(inner)) {
          faults.push(`${uniform} has a random multiplier outside centi(): ${line.trim()}`);
        } else if (!numbers.every((n) => whole(Number(n) * turns))) {
          faults.push(`${uniform} * ${factor} does not close: ${line.trim()}`);
        }
      }
    }
  }
  return faults;
}

// --- the checker catches what shipped ---

const sample = (rate, glsl) => `
  material.uniforms.uFlowPhase.value = phaseTracker.phase('flow', ${rate});
  ${glsl}`;
ok('flags a fractional multiplier on a TAU phase', wrapFaults(sample('1', 'sin(x + uFlowPhase * 0.8)')).length === 1);
ok('accepts it over LONG_PERIOD', wrapFaults(sample('1, LONG_PERIOD', 'sin(x + uFlowPhase * 0.8)')).length === 0);
ok('accepts a whole multiplier on a TAU phase', wrapFaults(sample('1', 'sin(x + uFlowPhase * 3.0)')).length === 0);
ok('flags noise offset by a phase', wrapFaults(sample('1, LONG_PERIOD', 'vnoise(vec3(q, uFlowPhase * 0.5))')).length === 1);
ok('accepts noise on a loop', wrapFaults(sample('1, LONG_PERIOD', 'vnoise(vec3(q, 0.0) + noiseLoop(uFlowPhase * 0.23))')).length === 0);
ok('flags a random multiplier', wrapFaults(sample('1, LONG_PERIOD', 'sin(uFlowPhase * (0.7 + cellRand))')).length === 1);
ok('accepts it through centi()', wrapFaults(sample('1, LONG_PERIOD', 'sin(uFlowPhase * centi(0.7 + cellRand))')).length === 0);

ok('flags a TAU phase handed to driftSphere', wrapFaults(sample('1', 'vec3 q = driftSphere(d, uFlowPhase, 0.0);')).length === 1);
ok('accepts a long one', wrapFaults(sample('1, LONG_PERIOD', 'vec3 q = driftSphere(d, uFlowPhase, 0.0);')).length === 0);

// --- every engine ---

const dir = new URL('../src/engines/', import.meta.url);
let checked = 0;
for (const file of readdirSync(dir).filter((f) => f.endsWith('-engine.js'))) {
  const source = readFileSync(new URL(file, dir), 'utf8');
  ok(`${file} does not average two rotations`, !/mix\(\s*layerA\s*,\s*layerB/.test(source));
  // A ball's pattern has to come from all of the surface point. Reading only
  // two of its axes is a flat picture projected onto the front: cells stretch
  // into slivers at the edge and the far side is a mirror image.
  if (/vec2 intersectSphere\(/.test(source)) {
    ok(`${file} wraps its pattern round the ball`,
      !/vec2\(\s*dot\(p, tX\)\s*,\s*dot\(p, tY\)\s*\)/.test(source) && !/driftSphere\([^;]*\)\.xy\b/.test(source));
  }
  if (!phasePeriods(source).size) continue;
  checked++;
  const faults = wrapFaults(source);
  ok(`${file} wraps every phase on a whole turn`, faults.length === 0, faults.join(' | '));
}
ok('read the phases of the engines that have them', checked >= 22, `${checked} engines`);

// --- wraps the rule above cannot see ---

// These reach a lattice or a colour sweep through other terms, so the period
// each one needs is stated here with its reason.
const period = (file, uniform) => phasePeriods(readFileSync(new URL(file, dir), 'utf8')).get(uniform);
ok('truchet flips wrap on an even slot', period('truchet-weave-engine.js', 'uFlipPhase') === 2);
ok('nacre bands wrap on a whole number of hue turns', whole(period('nacre-engine.js', 'uFlowPhase') * 55 / 89));
ok('veil wraps where 1, 0.85 and 0.7 are all whole',
  [1, 0.85, 0.7].every((k) => whole(period('prism-veil-engine.js', 'uShiftPhase') * k)));

console.log(failures ? `\n${failures} failure(s)` : '\nall passed');
process.exit(failures ? 1 : 0);
