'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { runWireline } = require('../src/index');
const { scanModuleRefs } = require('../src/scan');

function fixture() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wire-'));
  const F = (rel, body) => {
    const p = path.join(tmp, rel);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, body);
  };
  F('package.json', JSON.stringify({ main: 'index.js', bin: { app: 'bin/cli.js' } }));
  F('index.js', "const a = require('./lib/a');\nmodule.exports = a;\n");
  F('bin/cli.js', "import { helper } from '../lib/esm-helper.mjs';\nrequire('./cli-util');\n");
  F('bin/cli-util.js', 'module.exports = 1;\n');
  F('lib/a.js', "export { z } from './b.mjs';\n");
  F('lib/b.mjs', "import('./c.js').then(() => {});\nexport const z = 1;\n");
  F('lib/c.js', 'module.exports = 3;\n');
  F('lib/esm-helper.mjs', 'export const helper = 1;\n');
  F('lib/orphan.js', 'module.exports = "built but never wired";\n');
  F('lib/dynamic.js', 'const m = require(process.env.MOD);\nmodule.exports = m;\n');
  F('test/x.test.js', "require('../lib/orphan');\n");
  F('README.md', '# x\n');
  return tmp;
}

test('reachability walks CJS require, ESM import/export-from, and literal dynamic import', () => {
  const tmp = fixture();
  const r = runWireline(tmp);
  assert.deepEqual(r.entries, ['bin/cli.js', 'index.js']);
  assert.ok(r.reachable >= 6);
  assert.ok(!r.orphans.includes('lib/c.js'), 'literal import() target is reachable');
  assert.ok(!r.orphans.includes('lib/esm-helper.mjs'));
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('built-not-wired: the orphan is found; tests do NOT count as wiring', () => {
  const tmp = fixture();
  const r = runWireline(tmp);
  assert.ok(r.orphans.includes('lib/orphan.js'), 'a test require must not disguise an unwired file');
  assert.ok(r.orphans.includes('lib/dynamic.js'), 'unreferenced dynamic file is still an orphan');
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('declared-vs-detected: ok / missing / unwired are three different lies', () => {
  const tmp = fixture();
  const r = runWireline(tmp, { declared: [
    { name: 'api', file: 'lib/a.js' },
    { name: 'ghost', file: 'lib/ghost.js' },
    { name: 'dead', file: 'lib/orphan.js' }
  ] });
  const by = Object.fromEntries(r.declared.map((d) => [d.name, d.status]));
  assert.equal(by.api, 'ok');
  assert.equal(by.ghost, 'missing');
  assert.equal(by.dead, 'unwired');
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('opacity is reported, never hidden', () => {
  const tmp = fixture();
  const r = runWireline(tmp, { entries: ['lib/dynamic.js'] });
  assert.ok(r.opaque.includes('lib/dynamic.js'));
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('scanner shapes: import, export-from, bare import, literal import()', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'scan-'));
  const p = path.join(tmp, 'x.js');
  fs.writeFileSync(p, "import a from './a';\nimport './side';\nexport { b } from './b';\nconst c = import('./c');\nconst d = require('./d');\n");
  const { specs, dynamic } = scanModuleRefs(p);
  assert.deepEqual(specs.sort(), ['./a', './b', './c', './d', './side']);
  assert.equal(dynamic, false);
  fs.rmSync(tmp, { recursive: true, force: true });
});
