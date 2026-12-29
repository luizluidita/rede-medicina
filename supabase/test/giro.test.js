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
    const L = G.phase(n); assert.ok(G.lines(G.grown(G.deal(L, 0, 'win').cs)).length); const z = G.deal(L, 0, 'none'); assert.equal(G.lines(z.cs).length + z.mv, 0);
    const { cs, mv } = G.deal(L, 0, 'luck'); assert.equal(G.lines(cs).length, 0); const s = G.solve(cs, mv)[0]; assert.equal(s.n, mv);
    assert.ok(G.lines(cs.map((c, k) => G.nudge(c, s.d[k], -1 - k))).length, 'empurrar como a dica manda forma linha');
  }
});
// Joga a fase inteira; quem joga acerta 8 de cada 10 empurrões, dobra a cada 'sabe' de 1 e acerta 'q' de 1 nas perguntas que valem giro
const play = (n, extra = 0, sabe = .8, q = .6) => {
  const L = G.phase(n), dobra = t => (got < L.need && Math.random() < sabe ? t : 0); let got = 0, run = 0, fora = 0, left = L.spins + extra;
  while (left > 0 && got < L.need) { left--;
    const o = G.fate(L); let t = 0;
    if (o === 'win') for (let cs = G.grown(G.deal(L, 0, o).cs), m = 1; ; m = Math.min(3, m + 1)) { const ls = G.lines(cs); if (!ls.length) break; t += G.points(ls, 0) * m; if (got + t >= L.need) break; cs = G.fall(L, cs, casas(cs)); }
    else if (o === 'luck' && Math.random() < .8) t = 1;
    if (!t) { run = 0; if (++fora % G.EVERY === 0 && Math.random() < q) left++; continue; } got += t; got += dobra(t); if (++run === 3 && got < L.need) { run = 0; const p = G.party(0).pts; got += p; got += dobra(p); }
  }
  return got >= L.need;
};
const casas = cs => { const h = {}; G.lines(cs).forEach(l => l.cells.forEach((r, c) => { h[c + '.' + r] = [c, r]; })); const b = G.bigAt(cs); if (b >= 0) [1, 2, 3].forEach(r => { h[b + '.' + r] = [b, r]; }); return Object.values(h); };
test('Boneca gigante: só aparece em giro que acerta, e enche a coluna', () => {
  let n = 0; for (let i = 0; i < 1500; i++) for (const o of ['win', 'luck', 'none']) { const { cs } = G.deal(G.phase(1 + i % 20), 0, o), b = G.bigAt(cs); if (o !== 'win') { assert.ok(!cs.flat().includes(W)); continue; } if (b < 0) continue; n++; assert.ok(G.grown(cs)[b].slice(1, 4).every(x => x === W)); assert.ok(G.lines(G.grown(cs)).length); }
  assert.ok(n > 200 && n < 420, 'gigantes: ' + n);
});
test('cascata: tira só o que acertou, desce o resto na ordem e repete de vez em quando', () => {
  let again = 0; for (let i = 0; i < 3000; i++) {
    const L = G.phase(1 + i % 20), cs = G.grown(G.deal(L, 0, 'win').cs), h = casas(cs), nx = G.fall(L, cs, h); nx.forEach((c, k) => { assert.equal(c.length, 5); assert.ok(!c.includes(W)); const old = cs[k].filter((_, r) => !h.some(x => x[0] === k && x[1] === r)); assert.deepEqual(c.slice(5 - old.length), old); }); if (G.lines(nx).length) again++;
  }
  assert.ok(again > 240 && again < 900, 'cascatas: ' + again);
});
test('pergunta que dobra: uma por curiosidade, curta, com duas respostas diferentes', () => {
  const all = new Set(); THEMES.forEach((t, i) => t.facts.forEach((f, o) => { assert.equal(G.DATA.ASK[i][o].length, f.length); for (const [q, a, b] of G.DATA.ASK[i][o]) { assert.ok(q.length <= 62 && /[?:]$/.test(q), q); assert.ok(a && b && a !== b && a.length <= 23 && b.length <= 23, q); assert.ok(!all.has(q)); all.add(q); } })); assert.equal(all.size, 96);
});
test('pergunta que vale giro: 20 por tema, sem repetir, quatro respostas diferentes que cabem na tela', () => {
  const all = new Set(), Q = G.DATA.QUEST; assert.equal(Q.length, THEMES.length);
  for (const t of Q) { assert.equal(t.length, 20); for (const [q, a, x, y, z, why] of t) { assert.ok(q.length <= 62 && /[?:]$/.test(q), q); const o = [a, x, y, z]; assert.equal(new Set(o).size, 4, q); assert.ok(o.every(v => v && v.length <= 23), q); assert.ok(why.length <= 85 && why.endsWith('.'), why); assert.ok(!all.has(q)); all.add(q); } }
});
test('difícil sem ser impossível: a maioria dos giros não dá nada, o começo é acessível e o fim é raro', () => {
  let last = null; for (let n = 1; n <= G.TOTAL; n++) { const L = G.phase(n); assert.ok(L.win + L.luck <= .4 && L.luck <= .1); if (last) assert.ok(L.win <= last.win && L.time <= last.time && L.k >= last.k); last = L; }
  const rate = (n, x) => { let w = 0; for (let i = 0; i < 3000; i++) w += play(n, x); return w / 3000; };
  const a = rate(1), z = rate(G.TOTAL), z2 = rate(G.TOTAL, 2); assert.ok(a > .55 && a < .78, 'fase 1: ' + a); assert.ok(z > .05 && z < .2, 'última: ' + z); assert.ok(z2 > .09, 'última com 2 giros a mais: ' + z2); let sem = 0; for (let i = 0; i < 3000; i++) sem += play(1, 0, 0); assert.ok(sem / 3000 < a - .2, 'ler e responder ajuda: ' + sem / 3000);
  const r = (n, q) => { let w = 0; for (let i = 0; i < 3000; i++) w += play(n, 0, q < .3 ? .5 : .8, q); return w / 3000; }; for (const n of [1, 10, 20]) assert.ok(r(n, 1) > r(n, .25) * 1.5, 'saber pesa na fase ' + n);
  assert.equal(last.th, THEMES.length - 1); assert.ok(last.time >= 7); assert.deepEqual([3, 1, 0].map(G.stars), [3, 2, 1]);
});
test('Festa da Boneca sempre fecha linha e a tela final é a soma das rodadas', () => {
  for (let i = 0; i < 20000; i++) { const f = G.party(i % 6), hit = f.steps.flat(); assert.ok(f.ls.every(l => l.cells.every((r, c) => f.g[(r - 1) * 3 + c] != null)), 'linha sem casa vazia'); assert.ok(f.ls.length && f.pts >= 1 && f.pts <= 5); assert.equal(new Set(hit).size, hit.length); assert.equal(hit.length, f.g.filter(x => x != null).length); }
});
test('conteúdo: 4 temas de 6 peças, 4 curiosidades curtas cada, sem repetir; figurinhas e fotos existem', () => {
  const heads = new Set(); assert.equal(THEMES.length, 4);
  for (const t of THEMES) { assert.equal(t.pieces.length, 6); assert.equal(t.art.length, 6); assert.equal(t.facts.length, 6); for (const f of t.facts.flat()) { assert.ok(f[0].length <= 30, f[0]); assert.ok(f[1].length <= 125, f[1]); assert.ok(!heads.has(f[0]), f[0]); heads.add(f[0]); } }
  assert.equal(heads.size, 96); assert.equal(new Set(STICKERS.map(s => s.name)).size, STICKERS.length); assert.deepEqual(STICKERS.map(s => s.own).filter(x => x !== undefined), [0, 1, 2, 3, 'fim', 'hosp']);
  for (const p of PHOTOS) assert.ok(fs.existsSync(path.join(__dirname, '../../giro', p[0] + '.webp')), p[0]);
});

test('figurinhas: 19 nomes diferentes, desenho sem erro e nome antigo ainda reconhecido', () => {
  const { STICKERS, WAS } = require('../../giro-dados.js'), n = STICKERS.map(f => f.name);
  assert.equal(new Set(n).size, 19); for (const f of STICKERS) assert.doesNotMatch(f.art, /undefined|NaN|\[object/, f.name);
  assert.equal(WAS['Capi cientista'], 'Doutora cientista'); for (const k in WAS) { assert.ok(n.includes(WAS[k])); assert.ok(!n.includes(k)); }
});

test('paciente: um por fase, melhora com os pontos e só tem alta com a fase vencida', () => {
  const { PATIENTS, patient } = G.DATA; assert.equal(PATIENTS.length, G.TOTAL); assert.equal(new Set(PATIENTS.map(p => p[0])).size, G.TOTAL);
  for (let i = 0; i < G.TOTAL; i++) for (let v = 0; v < 4; v++) assert.doesNotMatch(patient(i, v), /undefined|NaN|\[object/, `${i} ${v}`);
  for (let n = 1; n <= G.TOTAL; n++) { const { need } = G.phase(n); let a = 0; for (let p = 0; p <= need + 5; p++) { const h = G.health(p, need); assert.ok(h >= a); assert.equal(h === 3, p >= need); a = h; } }
});

test('hospital: cada parte pede mais estrelas, uma por dia, e dá para terminar com 2 estrelas em cada fase', () => {
  const { HOSP, hospital } = G.DATA, N = HOSP.length, st = n => Object.fromEntries(Array.from({ length: n }, (_, i) => [i + 1, 2]));
  HOSP.forEach((h, i) => assert.ok(!i || h[0] > HOSP[i - 1][0], h[1])); assert.ok(HOSP[N - 1][0] <= G.TOTAL * 2);
  for (let n = 0; n <= N; n++) { const d = hospital(n); assert.doesNotMatch(d, /undefined|NaN|\[object/); assert.equal((d.match(/data-p=/g) || []).length, Math.min(N, n + 1)); }
  assert.deepEqual(G.site({}, 0, '', 'a'), { full: false, miss: 1, wait: false, can: false });
  assert.ok(G.site(st(1), 0, '', 'a').can); assert.equal(G.site(st(2), 1, 'a', 'a').wait, true); assert.equal(G.site(st(2), 1, 'a', 'b').can, true);
  let n = 0; for (let d = 0; d < 40; d++) if (G.site(st(20), n, String(d - 1), String(d)).can) n++; assert.equal(n, N); assert.deepEqual(G.site(st(20), N, '', 'z'), { full: true, miss: 0, wait: false, can: false });
});
