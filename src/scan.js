'use strict';
/**
 * wireline/scan — static module-reference scanning + transitive reachability.
 *
 * Handles both module systems from source text:
 *   CJS: require('./x')                      (literal specifiers only)
 *   ESM: import x from './x' · import './x' · export { y } from './x'
 *        · import('./x') with a literal
 * Dynamic requires/imports with computed arguments make a file OPAQUE — its
 * closure can't be proven complete, and the report says so rather than
 * pretending. Honesty over false precision: an unreachable verdict you can't
 * trust is worse than none.
 */
const fs = require('fs');
const path = require('path');

const EXTS = ['.js', '.mjs', '.cjs', '.json'];

function isRel(s) { return s === '.' || s === '..' || s.startsWith('./') || s.startsWith('../'); }

function resolveSpec(fromFile, spec) {
  const base = path.resolve(path.dirname(fromFile), spec);
  const cands = [base];
  for (const e of EXTS) cands.push(base + e);
  for (const e of EXTS) cands.push(path.join(base, 'index' + e));
  for (const c of cands) { try { if (fs.statSync(c).isFile()) return c; } catch (e) {} }
  return null;
}

/* scanModuleRefs(file) → { specs: string[], dynamic: boolean } */
function scanModuleRefs(file) {
  let src; try { src = fs.readFileSync(file, 'utf8'); } catch (e) { return { specs: [], dynamic: false }; }
  const specs = []; let m;
  const cjs = /require\(\s*(['"])([^'"]+)\1\s*\)/g;
  while ((m = cjs.exec(src))) if (isRel(m[2])) specs.push(m[2]);
  const esm = /(?:^|\n)\s*(?:import|export)\s[^;'"]*?from\s*(['"])([^'"]+)\1/g;
  while ((m = esm.exec(src))) if (isRel(m[2])) specs.push(m[2]);
  const bare = /(?:^|\n)\s*import\s*(['"])([^'"]+)\1/g;
  while ((m = bare.exec(src))) if (isRel(m[2])) specs.push(m[2]);
  const dyn = /import\(\s*(['"])([^'"]+)\1\s*\)/g;
  while ((m = dyn.exec(src))) if (isRel(m[2])) specs.push(m[2]);
  const dynamic = /require\(\s*[^'")\s]/.test(src) || /import\(\s*[^'")\s]/.test(src);
  return { specs, dynamic };
}

/* reachableFrom(entryFiles, rootPrefix) → { files:Set, opaqueFiles:string[] } */
function reachableFrom(entryFiles, rootPrefix) {
  const seen = new Set(); const stack = [...entryFiles]; const opaqueFiles = [];
  while (stack.length) {
    const f = stack.pop();
    if (!f || seen.has(f)) continue; seen.add(f);
    const { specs, dynamic } = scanModuleRefs(f);
    if (dynamic) opaqueFiles.push(f);
    for (const s of specs) {
      const r = resolveSpec(f, s);
      if (r && r.startsWith(rootPrefix) && !seen.has(r)) stack.push(r);
    }
  }
  return { files: seen, opaqueFiles };
}

const DEFAULT_IGNORE = (rel) =>
  /(^|\/)(node_modules|\.git|tests?|test|__tests__|scripts|docs?|examples?|coverage|dist|build)\//.test(rel) ||
  /\.(test|spec)\.(js|mjs|cjs)$/.test(rel) ||
  /\.(md|json|lock|yml|yaml|txt)$/i.test(rel) ||
  /(^|\/)\./.test(rel);

/* listSourceFiles(root, ignore?) → absolute paths of wireable source files */
function listSourceFiles(root, ignore) {
  const ig = ignore || DEFAULT_IGNORE;
  const out = [];
  (function walk(dir) {
    let ents;
    try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return; }
    for (const ent of ents) {
      const p = path.join(dir, ent.name);
      const rel = path.relative(root, p).replace(/\\/g, '/');
      if (ig(rel + (ent.isDirectory() ? '/' : ''))) continue;
      if (ent.isDirectory()) walk(p);
      else if (/\.(js|mjs|cjs)$/.test(ent.name)) out.push(p);
    }
  })(root);
  return out;
}

module.exports = { scanModuleRefs, resolveSpec, reachableFrom, listSourceFiles, DEFAULT_IGNORE };
