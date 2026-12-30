'use strict';
// Ronda Vital: labirintos e textos. Não precisa de banco.
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
const R = require('../../ronda.js'), D = require('../../ronda-dados.js'), ROOT = path.join(__dirname, '..', '..');

test('os seis labirintos se ligam por inteiro, sem beco sem saída, e são iguais dos dois lados', () => {
  assert.equal(R.SEEDS.length, D.FASES.length);
  for (const s of R.SEEDS) {
    const L = R.maze(s), ok = (x, y) => R.livre(L, x, y), viz = (x, y) => R.DIRS.map(([a, b]) => [R.wrap(x + a), y + b, x + a]).filter(([, b, c]) => ok(c, b)), seen = new Set([R.INI[1] * R.W + R.INI[0]]), q = [R.INI];
    while (q.length) { const [x, y] = q.shift(); for (const [a, b] of viz(x, y)) if (!seen.has(b * R.W + a)) { seen.add(b * R.W + a); q.push([a, b]); } }
    assert.equal(seen.size, L.open.size);
    for (const f of L.open) { const x = f % R.W, y = Math.floor(f / R.W); assert.ok(viz(x, y).length >= 2, `beco em ${x},${y}`); if (x < 13) assert.ok(ok(12 - x, y)); }
    for (const [x, y] of [R.INI, R.PORTA, [0, 0], [12, 0], [0, 20], [12, 20]]) assert.ok(ok(x, y));
    for (let y = 9; y < 14; y++) for (let x = 3; x < 10; x++) assert.ok(!ok(x, y), 'lugar do órgão');
  }
});

test('cada fase tem 4 vilões com nome e perguntas completas, sem repetir', () => {
  const qs = D.FASES.flatMap(f => f.q); assert.equal(new Set(qs.map(q => q.q)).size, qs.length);
  for (const f of D.FASES) { assert.equal(f.g.length, 4); assert.equal(f.n.length, 4); assert.ok(f.q.length >= 12); assert.ok(f.e.length >= 12); for (const e of f.e) { assert.ok(e.t && e.d.length <= 200, e.t); assert.ok(!e.t.includes('?')); } }
  for (const q of qs) { assert.equal(new Set(q.a).size, 3); assert.ok(q.w); }
});

test('músicas, sons e desenhos existem', () => {
  for (const f of ['ronda-arte.webp', 'ronda-premios.webp', 'ronda-sons.mp3', ...Object.keys(D.VOLTA).map(k => `ronda-${k}.mp3`)]) assert.ok(fs.statSync(path.join(ROOT, f)).size > 1e4, f);
});
