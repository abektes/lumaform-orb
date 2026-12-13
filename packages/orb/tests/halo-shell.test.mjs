// The halo stays on the ball.
//
// Thirteen engines once carried their own copy of it at a fixed size, so a ball
// that breathed in left its halo behind as a hard coloured ring. Each engine is
// run through a breath and a click here, checking the two radii every frame.
import * as THREE from 'three';
import * as engines from '../src/engines/index.js';
import { getDefaultEngineParams } from '../src/engine-catalog.js';
import { readFileSync, readdirSync } from 'node:fs';

let failures = 0;
function ok(name, condition, extra = '') {
  console.log(`${condition ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`);
  if (!condition) failures++;
}

const dir = new URL('../src/engines/', import.meta.url);
const sources = readdirSync(dir).filter((f) => f.endsWith('-engine.js'))
  .map((file) => ({ file, text: readFileSync(new URL(file, dir), 'utf8') }));
const withHalo = sources.filter(({ text }) => text.includes('createHaloShell('));
ok('found the engines with a halo', withHalo.length >= 13, `${withHalo.length}`);

const idOf = new Map([...readFileSync(new URL('index.js', dir), 'utf8')
  .matchAll(/as (\w+) \} from '\.\/([\w-]+\.js)'/g)].map(([, id, file]) => [file, id]));

for (const { file } of withHalo) {
  const id = idOf.get(file);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera();
  const params = getDefaultEngineParams(id);
  const engine = engines[id]({ scene, camera, params, pointerTracker: { pointer: new THREE.Vector2() } });

  const uniformsOf = (o) => o.material?.uniforms ?? {};
  const halo = scene.children.find((o) => uniformsOf(o).glowStrength);
  const ball = scene.children.find((o) => uniformsOf(o).uRadius && o !== halo);

  let apart = 0;
  let least = Infinity;
  let most = 0;
  let time = 0;
  for (let frame = 0; frame < 900; frame++) {
    if (frame === 450) engine.onPulse();
    if (frame === 600) engine.setParams({ radius: 1.5 });
    time += 1 / 30;
    engine.update({ time, delta: 1 / 30, pointer: new THREE.Vector2(), marchQuality: 1, fps: 60 });
    const radius = uniformsOf(ball).uRadius.value;
    apart = Math.max(apart, Math.abs(halo.scale.x - radius), Math.abs(uniformsOf(halo).uRadius.value - radius));
    if (frame < 450) { least = Math.min(least, radius); most = Math.max(most, radius); }
  }
  ok(`${id}: the halo is the ball's size on every frame`, apart < 1e-9, `off by ${apart}`);
  ok(`${id}: and the ball really was breathing`, most - least > 0.05, (most - least).toFixed(3));

  engine.dispose();
  ok(`${id}: dispose takes the halo out of the scene`, !scene.children.includes(halo));
}

console.log(failures ? `\n${failures} failure(s)` : '\nall passed');
process.exit(failures ? 1 : 0);
