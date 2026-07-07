'use strict';
/**
 * wireline — find code that is BUILT but never WIRED.
 *
 * runWireline(root, cfg?) → {
 *   entries    : string[]   entry files used (relative)
 *   reachable  : number     files provably reachable
 *   orphans    : string[]   source files NO entry point reaches (built-not-wired)
 *   opaque     : string[]   files with dynamic require/import — closure not provable
 *   declared   : [{ name, file, status: 'ok'|'missing'|'unwired' }]
 * }
 */
const path = require('path');
const { reachableFrom, listSourceFiles, DEFAULT_IGNORE } = require('./scan');
const { entryFiles, checkDeclared } = require('./boundaries');

function runWireline(root, cfg) {
  const c = cfg || {};
  root = path.resolve(root);
  const entries = entryFiles(root, c);
  const { files: reachable, opaqueFiles } = reachableFrom(entries, root + path.sep);
  const all = listSourceFiles(root, c.ignore ? (rel) => DEFAULT_IGNORE(rel) || c.ignore.some((p) => new RegExp(p).test(rel)) : undefined);
  const rel = (p) => path.relative(root, p).replace(/\\/g, '/');
  const orphans = all.filter((f) => !reachable.has(f)).map(rel).sort();
  const declared = checkDeclared(root, c.declared || [], reachable);
  return {
    entries: entries.map(rel).sort(),
    reachable: reachable.size,
    orphans,
    opaque: opaqueFiles.map(rel).sort(),
    declared
  };
}

module.exports = {
  runWireline,
  ...require('./scan'),
  ...require('./boundaries')
};
