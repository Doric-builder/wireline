'use strict';
/**
 * wireline/boundaries — where does this codebase legitimately BEGIN?
 *
 * Entry points are detected from package.json (main, bin, exports) and from a
 * config's `entries` list (globs not needed — name your doors). A barrel file
 * (exports.name = require('./x').name) counts through the normal closure walk.
 *
 * DECLARED boundaries are the other half: a `wireline.json` manifest listing
 * what the codebase is SUPPOSED to expose ({ name, file }). The check reports:
 *   missing  — declared, but the file doesn't exist (spec'd, never built)
 *   unwired  — the file exists but no entry point reaches it (BUILT-NOT-WIRED)
 *   ok       — declared, built, and reachable
 * The two failure shapes are different lies: "missing" is a promise nobody
 * kept; "unwired" is work nobody can use.
 */
const fs = require('fs');
const path = require('path');

function fromPackageJson(root) {
  const out = [];
  let pkg;
  try { pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')); } catch (e) { return out; }
  const add = (p) => {
    if (typeof p !== 'string' || !p) return;
    const abs = path.resolve(root, p);
    try { if (fs.statSync(abs).isFile()) out.push(abs); } catch (e) {}
  };
  add(pkg.main);
  if (typeof pkg.bin === 'string') add(pkg.bin);
  else if (pkg.bin && typeof pkg.bin === 'object') Object.values(pkg.bin).forEach(add);
  (function walkExports(x) {
    if (typeof x === 'string') add(x);
    else if (x && typeof x === 'object') Object.values(x).forEach(walkExports);
  })(pkg.exports);
  return out;
}

/* entryFiles(root, cfg?) → absolute entry paths (deduped). cfg.entries are
   paths relative to root. */
function entryFiles(root, cfg) {
  const c = cfg || {};
  const out = new Set(fromPackageJson(root));
  (c.entries || []).forEach((p) => {
    const abs = path.resolve(root, p);
    try { if (fs.statSync(abs).isFile()) out.add(abs); } catch (e) {}
  });
  return [...out];
}

/* checkDeclared(root, declared, reachableSet) →
     [{ name, file, status: 'ok'|'missing'|'unwired' }] */
function checkDeclared(root, declared, reachableSet) {
  return (declared || []).map((d) => {
    const abs = path.resolve(root, d.file || '');
    let exists = false;
    try { exists = fs.statSync(abs).isFile(); } catch (e) {}
    if (!exists) return { name: d.name, file: d.file, status: 'missing' };
    return { name: d.name, file: d.file, status: reachableSet.has(abs) ? 'ok' : 'unwired' };
  });
}

module.exports = { entryFiles, checkDeclared, _fromPackageJson: fromPackageJson };
