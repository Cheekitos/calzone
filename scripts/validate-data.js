#!/usr/bin/env node
// Validates data/*.json against the rules index.html relies on. Stat names, tiers and
// qualities are read from index.html so there is no second copy to keep in sync.
'use strict';
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const FILES = ['data/artifacts.json', 'data/prices.json', 'data/equipment.json'];

const problems = [];
const bad = (msg) => problems.push(msg);

// Same merged shape index.html's loadGameData() builds.
const data = {};
for (const f of FILES) {
  let obj;
  try { obj = JSON.parse(fs.readFileSync(path.join(root, f), 'utf8')); }
  catch (e) { console.error(f + ': ' + e.message); process.exit(1); }
  for (const k of Object.keys(obj)) if (k !== 'updated') {
    if (k in data) bad(f + ': "' + k + '" is also defined in another data file');
    data[k] = obj[k];
  }
}
data.priceBandEdges = data.bandEdges; delete data.bandEdges;
data.armorBrOverride = {};
if (Array.isArray(data.armors)) for (const a of data.armors) if (a && 'brOverride' in a) data.armorBrOverride[a.name] = a.brOverride;

// Reference sets pulled from index.html
function block(name) {
  const m = html.match(new RegExp('const ' + name + '\\s*= \\{([^\\n]*)\\};')) ||   // one-liner
            html.match(new RegExp('const ' + name + '\\s*= \\{([\\s\\S]*?)\\n\\};'));
  if (!m) throw new Error('cannot find ' + name + ' in index.html');
  return m[1];
}
const STAT_NAMES = new Set([...block('STAT_META').matchAll(/^\s*"([^"]+)":/gm)].map(m => m[1]));
const QUALITIES = [...block('QUALITY_LABELS').matchAll(/(\d+):/g)].map(m => m[1]);
const CONTAINER_TIERS = new Set([...block('CONTAINER_TIER_META').matchAll(/^\s*(\w+):/gm)].map(m => m[1]));
const ARMOR_TIERS = new Set([...block('ARMOR_TIER_META').matchAll(/^\s*(\w+):/gm)].map(m => m[1]));
if (STAT_NAMES.size < 10 || QUALITIES.length !== 6 || !CONTAINER_TIERS.size || !ARMOR_TIERS.size) {
  throw new Error('reference tables from index.html look wrong: ' +
    JSON.stringify({stats: STAT_NAMES.size, qualities: QUALITIES, CONTAINER_TIERS: [...CONTAINER_TIERS], ARMOR_TIERS: [...ARMOR_TIERS]}));
}

// Helpers
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
function checkStatMap(where, obj) {
  if (!isObj(obj)) { bad(where + ': expected an object of stat -> value'); return; }
  for (const k of Object.keys(obj)) {
    if (!STAT_NAMES.has(k)) bad(where + ': unknown stat "' + k + '" (would be silently ignored)');
    if (!isNum(obj[k])) bad(where + ': "' + k + '" must be a number');
  }
}
function checkUnique(where, items) {
  const seen = new Set();
  items.forEach((it, i) => {
    if (!it || typeof it.name !== 'string' || !it.name.trim()) { bad(where + '[' + i + ']: missing name'); return; }
    if (seen.has(it.name)) bad(where + ': duplicate name "' + it.name + '"');
    seen.add(it.name);
  });
  return seen;
}

// Top level
for (const k of ['artifacts', 'containers', 'armors']) if (!Array.isArray(data[k])) bad('"' + k + '" must be an array');
for (const k of ['artifactCosts', 'priceBandEdges', 'armorBrOverride']) if (!isObj(data[k])) bad('"' + k + '" must be an object');
if (problems.length) { report(); }

// Artifacts
const artifactNames = checkUnique('artifacts', data.artifacts);
data.artifacts.forEach((a, i) => {
  const where = 'artifacts[' + i + '] "' + (a.name || '?') + '"';
  if (!isObj(a.tooltip)) { bad(where + ': missing tooltip'); return; }
  for (const part of ['main', 'add']) {
    const stats = a.tooltip[part];
    if (!isObj(stats)) { bad(where + ': tooltip.' + part + ' must be an object'); continue; }
    for (const k of Object.keys(stats)) {
      if (!STAT_NAMES.has(k)) bad(where + ' ' + part + ': unknown stat "' + k + '" (would be silently ignored)');
      const r = stats[k];
      if (!Array.isArray(r) || r.length !== 2 || !r.every(isNum)) bad(where + ' ' + part + ': "' + k + '" must be [min, max]');
      else if (r[0] > r[1]) bad(where + ' ' + part + ': "' + k + '" has min > max');
    }
  }
  const costs = data.artifactCosts[a.name];
  if (!isObj(costs)) { bad(where + ': no entry in artifactCosts'); return; }
  for (const q of QUALITIES) if (!isNum(costs[q]) || costs[q] < 0) bad(where + ': artifactCosts missing/invalid quality ' + q);
  for (const q of Object.keys(costs)) if (!QUALITIES.includes(q)) bad(where + ': artifactCosts has unknown quality "' + q + '"');
});
for (const n of Object.keys(data.artifactCosts)) if (!artifactNames.has(n)) bad('artifactCosts: "' + n + '" is not an artifact');

// Price bands
for (const q of QUALITIES) {
  const e = data.priceBandEdges[q];
  if (!Array.isArray(e) || e.length !== 3 || !e.every(isNum)) { bad('priceBandEdges[' + q + '] must be three numbers'); continue; }
  if (!(e[0] < e[1] && e[1] < e[2])) bad('priceBandEdges[' + q + '] must be ascending');
}
for (const q of Object.keys(data.priceBandEdges)) if (!QUALITIES.includes(q)) bad('priceBandEdges: unknown quality "' + q + '"');

// Containers
checkUnique('containers', data.containers);
data.containers.forEach((c, i) => {
  const where = 'containers[' + i + '] "' + (c.name || '?') + '"';
  if (!CONTAINER_TIERS.has(c.tier)) bad(where + ': unknown tier "' + c.tier + '"');
  if (!Number.isInteger(c.slots) || c.slots < 1) bad(where + ': slots must be a positive integer');
  if (!isNum(c.protection)) bad(where + ': protection must be a number');
  if (!isNum(c.effectiveness)) bad(where + ': effectiveness must be a number');
  checkStatMap(where + ' bonus', c.bonus);
});

// Armors
const armorNames = checkUnique('armors', data.armors);
data.armors.forEach((a, i) => {
  const where = 'armors[' + i + '] "' + (a.name || '?') + '"';
  if (!ARMOR_TIERS.has(a.tier)) bad(where + ': unknown tier "' + a.tier + '"');
  if (!isNum(a.br)) bad(where + ': br must be a number');
  checkStatMap(where + ' bonus', a.bonus);
});
for (const n of Object.keys(data.armorBrOverride)) {
  if (!isNum(data.armorBrOverride[n])) bad('armors "' + n + '": brOverride must be a number');
}

report();

function report() {
  if (problems.length) {
    console.error('data/: ' + problems.length + ' problem(s)');
    for (const p of problems) console.error('  - ' + p);
    process.exit(1);
  }
  console.log('data/ OK: ' + data.artifacts.length + ' artifacts, ' + data.containers.length +
    ' containers, ' + data.armors.length + ' armors, ' + STAT_NAMES.size + ' known stats');
}
