#!/usr/bin/env node
'use strict';
/* wireline CLI
 *   wireline scan  [--root .] [--json]         report built-not-wired files
 *   wireline check [--root .] [--json]         scan + declared-vs-detected; exit 1 on findings
 * Config: wireline.json at root — { entries: [], declared: [{name,file}], ignore: [] }
 */
const fs = require('fs');
const path = require('path');
const { runWireline } = require('../src/index');

const args = process.argv.slice(2);
const cmd = args[0];
const opt = (name) => { const i = args.indexOf('--' + name); return i === -1 ? null : (args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : true); };
const root = path.resolve(opt('root') || '.');

let cfg = {};
try { cfg = JSON.parse(fs.readFileSync(path.join(root, opt('config') || 'wireline.json'), 'utf8')); } catch (e) {}

if (cmd !== 'scan' && cmd !== 'check') {
  console.log('wireline — find code that is BUILT but never WIRED\n');
  console.log('  wireline scan  [--root <dir>] [--json]     report unreachable source files');
  console.log('  wireline check [--root <dir>] [--json]     scan + declared boundaries; exit 1 on findings');
  process.exit(cmd ? 1 : 0);
}

const r = runWireline(root, cfg);
if (args.includes('--json')) { console.log(JSON.stringify(r, null, 2)); }
else {
  console.log('entries (' + r.entries.length + '): ' + (r.entries.join(', ') || 'NONE — add package.json main/bin/exports or wireline.json entries'));
  console.log('reachable files: ' + r.reachable);
  if (r.opaque.length) console.log('\nopaque (dynamic require/import — closure not provable):\n  ' + r.opaque.join('\n  '));
  console.log('\nbuilt-not-wired (' + r.orphans.length + '):' + (r.orphans.length ? '\n  ' + r.orphans.join('\n  ') : ' none'));
  const bad = r.declared.filter((d) => d.status !== 'ok');
  if (r.declared.length) {
    console.log('\ndeclared boundaries: ' + (r.declared.length - bad.length) + '/' + r.declared.length + ' ok');
    bad.forEach((d) => console.log('  ' + d.status.toUpperCase() + '  ' + d.name + ' -> ' + d.file));
  }
}

if (cmd === 'check') {
  const bad = r.declared.filter((d) => d.status !== 'ok');
  const findings = r.orphans.length + bad.length;
  if (!r.entries.length) { console.error('\nCHECK FAILED: no entry points found — nothing can be proven'); process.exit(1); }
  if (findings) { console.error('\nCHECK FAILED: ' + r.orphans.length + ' built-not-wired file(s), ' + bad.length + ' broken declared boundarie(s)'); process.exit(1); }
  console.log('\nCHECK OK — everything built is wired, everything declared is live');
}
