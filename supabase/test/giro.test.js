'use strict';
// Regras e conteúdo do Giro Vital (giro.js e giro-dados.js), sem tela.
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
const G = require('../../giro.js'), { THEMES, STICKERS, PHOTOS } = G.DATA, W = G.WILD;

test('linhas: 3 iguais no meio, em cima, embaixo e nas diagonais; a Boneca vale por qualquer peça', () => {
  const b = (a, c, d) => [[9, ...a, 9], [8, ...c, 8], [7, ...d, 7]];
  assert.equal(G.lines(b([0, 1, 2], [3, 1, 4], [5, 1, 0])).length, 1);
  assert.deepEqual(G.lines(b([0, 1, 2], [3, 0, 4], [5, 1, 0]))[0].cells, [1, 2, 3]);
  assert.equal(G.lines(b([0, 1, 2], [3, W, 4], [5, 1, 1]))[0].s, 1);
  assert.equal(G.lines(b([0, 1, 2], [3, 4, 5], [1, 0, 3])).length, 0);
  assert.equal(G.points([{ s: 1 }, { s: 2 }], 2), 3, 'a peça da fase vale 2');
});
test('o giro para como foi sorteado: 3 iguais, empurrão da sorte com encaixe ou nada', () => {
  for (let n = 1; n <= G.TOTAL; n++) for (let i = 0; i < 60; i++) {
    const L = G.phase(n); assert.ok(G.lines(G.deal(L, 0, 'win').cs).length); const z = G.deal(L, 0, 'none'); assert.equal(G.lines(z.cs).length + z.mv, 0);
    const { cs, mv } = G.deal(L, 0, 'luck'); assert.equal(G.lines(cs).length, 0); const s = G.solve(cs, mv)[0]; assert.equal(s.n, mv);
    assert.ok(G.lines(cs.map((c, k) => G.nudge(c, s.d[k], -1 - k))).length, 'empurrar como a dica manda forma linha');
  }
});
// Joga a fase inteira; quem joga acerta 8 de cada 10 empurrões
const play = (n, extra = 0) => {
  const L = G.phase(n); let got = 0, run = 0;
  for (let i = 0; i < L.spins + extra && got < L.need; i++) { const o = G.fate(L); if (o === 'win') got += G.points(G.lines(G.deal(L, 0, o).cs), 0); else if (o === 'luck' && Math.random() < .8) got++; else { run = 0; continue; } if (++run === 3 && got < L.need) { run = 0; got += G.party(0).pts; } }
  return got >= L.need;
};
test('difícil sem ser impossível: a maioria dos giros não dá nada, o começo é acessível e o fim é raro', () => {
  let last = null; for (let n = 1; n <= G.TOTAL; n++) { const L = G.phase(n); assert.ok(L.win + L.luck <= .4 && L.luck <= .1); if (last) assert.ok(L.win <= last.win && L.time <= last.time && L.k >= last.k); last = L; }
  const rate = (n, x) => { let w = 0; for (let i = 0; i < 3000; i++) w += play(n, x); return w / 3000; };
  const a = rate(1), z = rate(G.TOTAL), z2 = rate(G.TOTAL, 2); assert.ok(a > .55 && a < .78, 'fase 1: ' + a); assert.ok(z > .05 && z < .2, 'última: ' + z); assert.ok(z2 > .09, 'última com 2 giros a mais: ' + z2);
  assert.equal(last.th, THEMES.length - 1); assert.ok(last.time >= 7); assert.deepEqual([3, 1, 0].map(G.stars), [3, 2, 1]);
});
test('Festa da Boneca sempre fecha linha e a tela final é a soma das rodadas', () => {
  for (let i = 0; i < 2000; i++) { const f = G.party(i % 6), hit = f.steps.flat(); assert.ok(f.ls.length && f.pts >= 1 && f.pts <= 5); assert.equal(new Set(hit).size, hit.length); assert.equal(hit.length, f.g.filter(x => x != null).length); }
});
test('conteúdo: 4 temas de 6 peças, 4 curiosidades curtas cada, sem repetir; figurinhas e fotos existem', () => {
  const heads = new Set(); assert.equal(THEMES.length, 4);
  for (const t of THEMES) { assert.equal(t.pieces.length, 6); assert.equal(t.art.length, 6); assert.equal(t.facts.length, 6); for (const f of t.facts.flat()) { assert.ok(f[0].length <= 30, f[0]); assert.ok(f[1].length <= 125, f[1]); assert.ok(!heads.has(f[0]), f[0]); heads.add(f[0]); } }
  assert.equal(heads.size, 96); assert.equal(new Set(STICKERS.map(s => s.name)).size, STICKERS.length); assert.deepEqual(STICKERS.map(s => s.own).filter(x => x !== undefined), [0, 1, 2, 3, 'fim']);
  for (const p of PHOTOS) assert.ok(fs.existsSync(path.join(__dirname, '../../giro', p[0] + '.webp')), p[0]);
});

test('figurinhas: 18 nomes diferentes, desenho sem erro e nome antigo ainda reconhecido', () => {
  const { STICKERS, WAS } = require('../../giro-dados.js'), n = STICKERS.map(f => f.name);
  assert.equal(new Set(n).size, 18); for (const f of STICKERS) assert.doesNotMatch(f.art, /undefined|NaN|\[object/, f.name);
  assert.equal(WAS['Capi cientista'], 'Doutora cientista'); for (const k in WAS) { assert.ok(n.includes(WAS[k])); assert.ok(!n.includes(k)); }
});
