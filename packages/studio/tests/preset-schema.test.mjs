// Every built-in preset must fit the schema of the engine it names.
//
// Loading a preset writes its params straight to the store, with none of the
// cleaning an imported file gets. 34 colours once shipped as "'#ffd166'", with
// quotes inside the string; three.js could not parse them and seven engines'
// default presets came up solid white.
import { ENGINE_CATALOG, ENGINE_PARAM_DEFINITIONS } from '@lumaform/orb';
import { PRESET_LIBRARY } from '../src/presets/preset-library.js';

let failures = 0;
function ok(name, condition, extra = '') {
  console.log(`${condition ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`);
  if (!condition) failures++;
}

const HEX = /^#[0-9a-f]{6}$/i;

function fault(def, value) {
  if (!def) return 'is not a parameter of this engine';
  if (def.type === 'color') return HEX.test(value) ? null : 'is not a #rrggbb colour';
  if (def.type === 'select') return def.options.includes(value) ? null : `is not one of ${def.options.join(', ')}`;
  if (def.type === 'boolean') return typeof value === 'boolean' ? null : 'is not a boolean';
  if (typeof value !== 'number' || !Number.isFinite(value)) return 'is not a number';
  return value >= def.min && value <= def.max ? null : `is outside ${def.min} to ${def.max}`;
}

ok('there are presets to check', PRESET_LIBRARY.length > 0);

for (const preset of PRESET_LIBRARY) {
  const defs = ENGINE_PARAM_DEFINITIONS[preset.engine];
  const faults = defs
    ? Object.entries(preset.params)
      .map(([key, value]) => [key, value, fault(defs[key], value)])
      .filter(([, , why]) => why)
      .map(([key, value, why]) => `${key} ${JSON.stringify(value)} ${why}`)
    : ['names an engine that does not exist'];
  const { background } = preset.global ?? {};
  if (background !== undefined && !HEX.test(background)) faults.push(`background ${JSON.stringify(background)} is not a colour`);
  ok(`${preset.engine}: ${preset.name}`, faults.length === 0, faults.join('; '));
}

// The name the studio shows for a fresh engine has to lead somewhere.
for (const { id, defaultPreset } of ENGINE_CATALOG) {
  ok(`${id}'s default preset exists`,
    PRESET_LIBRARY.some((p) => p.engine === id && p.name === defaultPreset), defaultPreset);
}

console.log(failures ? `\n${failures} failure(s)` : '\nall passed');
process.exit(failures ? 1 : 0);
