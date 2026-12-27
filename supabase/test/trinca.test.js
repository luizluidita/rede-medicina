'use strict';
// Plantão de Três: conteúdo, tabuleiro, dificuldade das fases (trinca.js) e a pergunta que devolve ao jogo (trinca.sql, num banco próprio ao lado do TEST_DB).
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path'), { Client } = require('pg');
const T = require('../../trinca.js');
const rnd = n => Math.floor(Math.random() * n);

test('temas: seis peças, com textos completos, curtos e sem repetir', () => {
  for (const X of T.WORLDS) {
    const l = X.clues.flat(); for (const k of ['pieces', 'fact', 'col', 'clues']) assert.strictEqual(X[k].length, 6, X.name + ' ' + k); assert.strictEqual(new Set(l.map(c => c[1])).size, l.length); assert.strictEqual(new Set(X.col).size, 6);
    for (const c of l) { assert.strictEqual(c.length, 4); assert.ok(c[0] >= 1 && c[0] <= 4); assert.ok(c[1].length <= 60, c[1]); assert.ok(c[2].length <= 40, c[2]); assert.ok(c[3].length <= 110, c[3]); }
    X.clues.forEach((a, o) => a.forEach(c => assert.ok(!c[1].toLowerCase().includes(X.pieces[o].slice(2)), 'a pergunta entrega o nome: ' + c[1])));
  }
});
test('o tema muda a cada fase, e a carta nova vem antes da repetida', () => {
  assert.deepStrictEqual([1, 2, 3, 4, 5].map(n => T.themeOf(2, n)), [2, 3, 0, 1, 2]);
  const seen = {}; for (let i = 0; i < 8; i++) { const f = T.fact(0, 0, seen); assert.ok(!seen[T.key(0, 0, f.n)]); seen[T.key(0, 0, f.n)] = 1; }
});
// Joga até perder, sem perguntas: "esperto" escolhe, entre as jogadas possíveis, a que estoura mais peças
function game(smart) {
  for (let n = 1; ; n++) {
    const L = T.phase(n), w = T.themeOf(0, n); let g = T.deal(n, w), got = 0, left = L.moves; T.arm(g, T.streak(n - 1)); if (n > 60) return n;
    while (left-- && got < L.need) {
      const all = T.moves(g); assert.ok(all.length); let m = all[rnd(all.length)];
      if (Math.random() < smart) { let top = -1; for (const x of all) { T.sw(g, x[0], x[1]); const r = T.power(g, x[0], x[1]) || T.blast(g, x), v = r.dead.size + r.made.length * 3 + r.hits.length * 2; T.sw(g, x[0], x[1]); if (v > top) { top = v; m = x; } } }
      T.sw(g, m[0], m[1]); let r, c = 0; while ((r = !c && T.power(g, m[0], m[1]) || T.blast(g, c ? [] : m.slice(0, 2)))) { c++; got += r.dead.size + r.hits.filter(i => g[i].l || g[i].hp < 2).length * 3; const old = g; g = T.drop(g, r.dead, r.made, L.k, r.hits).g; assert.strictEqual(new Set(g.map(q => q.id)).size, T.N); assert.ok(g.every((q, i) => q.t < L.k && (old[i].x === 1) === (q.x === 1)), 'fora do tabuleiro continua fora'); }
      if (!T.moves(g).length) g = T.mix(g) || T.fresh(L.k, g.map(q => (q.x ? q : null)));
    }
    if (got < L.need) return n;
  }
}
test('dificuldade: quem joga ao acaso para cedo, quem pensa vai mais longe, e ninguém joga para sempre', () => {
  const med = s => Array.from({ length: 41 }, () => game(s)).sort((a, b) => a - b)[20], a = med(0), b = med(.5), c = med(1);
  console.log(`fase em que a partida acaba (mediana): ao acaso ${a}, médio ${b}, esperto ${c}`); assert.ok(a >= 3 && a <= 8); assert.ok(c > a); assert.ok(c <= 14);
});
test('4 juntas criam a peça de choque; ela limpa a linha e a coluna', () => {
  const g = Array.from({ length: T.N }, (_, i) => ({ t: [0, 1, 2, 3][(i % 7 + Math.floor(i / 7) * 2) % 4], s: 0, id: i + 1 })); assert.strictEqual(T.blast(g), null);
  for (const i of [21, 22, 23, 24]) g[i] = { ...g[i], t: 5 }; let r = T.blast(g, [22]); assert.deepStrictEqual(r.made, [[22, 5, 1]]); assert.strictEqual(r.dead.size, 4);
  g[24] = { ...g[24], t: 4 }; g[22].s = 1; r = T.blast(g); assert.strictEqual(r.dead.size, 14); assert.strictEqual(r.fired.length, 1);
});

test('tabuleiros: 7 x 8, colunas sem buraco no meio; placa quebra com explosão ao lado, e a casa se abre', () => {
  for (const [k, m] of Object.entries(T.MAPS)) { assert.strictEqual(m.length, T.H, k); assert.ok(m.every(l => l.length === T.W), k); for (let x = 0; x < T.W; x++) assert.match(m.map(l => l[x]).join(''), /^\.*X{3,}\.*$/, `${k}, coluna ${x}`); }
  assert.ok(T.FORMS.every(f => f.every(k => T.MAPS[k])));
  for (let n = 1; n < 30; n++) for (let w = 0; w < 4; w++) assert.strictEqual(T.board(n, w).filter(q => q && q.x === 2).length, T.fatN(n, w));
  const g = Array.from({ length: T.N }, (_, i) => ({ t: [0, 1, 2, 3][(i % 7 + Math.floor(i / 7) * 2) % 4], s: 0, id: i + 1 })); g[52] = { t: -54, x: 2, hp: 2, s: 0, id: -53 }; for (const i of [44, 45, 46]) g[i] = { ...g[i], t: 5 };
  let r = T.blast(g); assert.deepStrictEqual(r.hits, [52]); let d = T.drop(g, r.dead, r.made, 6, r.hits).g; assert.strictEqual(d[52].hp, 1); assert.deepStrictEqual(T.tryMove(d, 52, 45), []); g[52].hp = 1; d = T.drop(g, r.dead, r.made, 6, r.hits).g; assert.ok(!d[52].x && d[52].t >= 0);
});
test('especiais trocadas entre si: 3 linhas e 3 colunas, todas da peça, e o tabuleiro inteiro', () => {
  const mk = () => Array.from({ length: T.N }, (_, i) => ({ t: [0, 1, 2, 3][(i % 7 + Math.floor(i / 7) * 2) % 4], s: 0, id: i + 1 })), n = t => mk().filter(q => q.t === t).length;
  let g = mk(); assert.strictEqual(T.power(g, 24, 25), null); g[24].s = g[25].s = 1; let r = T.power(g, 24, 25); assert.strictEqual(r.dead.size, 3 * 7 + 3 * 5); assert.strictEqual(r.fired.length, 1);
  g = mk(); g[24].s = 2; r = T.power(g, 24, 25); assert.strictEqual(r.dead.size, n(g[25].t) + 1); assert.ok(r.dead.has(24)); g[25].s = 1; assert.ok(T.power(g, 24, 25).dead.size > r.dead.size * 2);
  g[25].s = 2; assert.strictEqual(T.power(g, 24, 25).dead.size, T.N); assert.ok(T.moves(g).some(m => m[0] === 24 && m[1] === 25), 'a troca vale mesmo sem alinhar 3');
  g = mk(); assert.strictEqual(T.arm(g, 3).length, 3); assert.strictEqual(g.filter(q => q.s === 1).length, 3); assert.deepStrictEqual([0, 1, 3, 5, 9].map(T.streak), [0, 1, 2, 3, 3]);
});
test('peças que ajudam: L ou T dá cápsula, quadrado dá ambulância, 5 em linha dá coringa; cada uma faz o que promete', () => {
  const mk = () => Array.from({ length: T.N }, (_, i) => ({ t: [0, 1, 2, 3][(i % 7 + Math.floor(i / 7) * 2) % 4], s: 0, id: i + 1 })), put = (...l) => { const g = mk(); l.forEach(i => { g[i] = { ...g[i], t: 5 }; }); return g; }, made = g => T.blast(g).made.map(m => m[2]);
  assert.deepStrictEqual([made(put(21, 22, 23)), made(put(21, 22, 23, 24)), made(put(21, 22, 23, 24, 25)), made(put(21, 22, 23, 28, 35)), made(put(16, 23, 30, 22, 24)), made(put(16, 17, 23, 24))], [[], [1], [2], [3], [3], [4]]);
  let g = put(16, 17, 23); g[25] = { ...g[25], t: 5 }; assert.ok(T.moves(g).some(m => m[0] === 24 && m[1] === 25), 'fechar um quadrado vale como jogada');
  g = put(21, 22, 23); g[23].s = 3; assert.strictEqual(T.blast(g).dead.size, 25, 'cápsula: 5 x 5 em volta');
  g = put(21, 22, 23); g[23].s = 4; g[55] = { ...g[55], l: 1 }; for (let k = 0; k < 20; k++) { const r = T.blast(g); assert.strictEqual(r.fired[0][2][0], 55, 'a ambulância vai à peça presa'); assert.deepStrictEqual(r.hits, [55]); assert.ok(r.dead.has(54) && r.dead.has(48)); }
  const pair = (a, b) => { const q = mk(); q[24].s = a; q[25].s = b; return T.power(q, 24, 25); }; assert.strictEqual(pair(3, 3).dead.size, 6 * 7, 'a borda corta uma coluna'); assert.ok(pair(1, 3).dead.size > pair(1, 1).dead.size); assert.strictEqual(pair(4, 4).fired.length, 3); assert.ok(pair(4, 1).dead.size >= 14); for (const s of [1, 3, 4]) assert.ok(pair(2, s).fired.length > 5);
});
test('peça presa: não se arrasta, solta ao combinar e continua no tabuleiro', () => {
  const g = Array.from({ length: T.N }, (_, i) => ({ t: [0, 1, 2, 3][(i % 7 + Math.floor(i / 7) * 2) % 4], s: 0, id: i + 1 })); for (const i of [21, 22, 23]) g[i] = { ...g[i], t: 5 }; g[22].l = 1;
  assert.deepStrictEqual(T.tryMove(g, 22, 29), []); const r = T.blast(g); assert.deepStrictEqual([[...r.dead].sort(), r.hits], [[21, 23], [22]]); const d = T.drop(g, r.dead, r.made, 6, r.hits).g; assert.ok(d[22].id === 23 && !d[22].l && d[22].t === 5);
  for (let n = 1; n < 20; n++) for (let w = 0; w < 4; w++) for (let k = 0; k < 5; k++) { const b = T.deal(n, w); assert.strictEqual(b.filter(q => q.l).length, T.lockN(n, w)); assert.ok(T.moves(b).length > (T.lockN(n, w) ? 2 : 0) && !T.squares(b).length); assert.ok(!(T.lockN(n, w) && T.fatN(n, w)), 'um obstáculo por fase'); }
  g.forEach(q => { q.l = 1; }); const all = T.blast(g); assert.ok(!all.dead.size && !all.made.length);
});
test('medalhas e missões: graus crescentes, três missões diferentes por dia', () => {
  for (const m of T.MEDALS) { assert.ok(m[3][0] < m[3][1] && m[3][1] < m[3][2], m[1]); assert.ok(T.WORLDS[m[4][0]].pieces[m[4][1]]); assert.deepStrictEqual([0, ...m[3]].map(v => T.grade(m, v)), [0, 1, 2, 3]); }
  assert.strictEqual(T.MEDALS.find(m => m[0] === 'card')[3][2], T.WORLDS.flatMap(w => w.clues.flat()).length, 'o ouro do Colecionador é ter todas as cartas');
  const all = new Set(); for (let d = 20000; d < 20016; d++) { const m = T.missions(d); assert.strictEqual(new Set(m.map(x => x[1])).size, 3); m.forEach(x => all.add(x[0].replace(/\d/, ''))); } assert.strictEqual(all.size, 8);
});

// ---------- Banco ----------
const base = process.env.TEST_DB || 'postgres://postgres:postgres@localhost/mtest', url = base.replace(/\/([^/?]+)(\?|$)/, '/$1_trinca$2'), name = new URL(url).pathname.slice(1);
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
let db, ana, bia;
async function as(uid, fn, ...a) {
  await db.query('begin');
  try { await db.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: uid || '' })]); await db.query('set local role authenticated'); const r = await db.query(`select public.${fn}(${a.map((_, i) => '$' + (i + 1)).join(',')}) r`, a); await db.query('commit'); return r.rows[0].r; } catch (e) { await db.query('rollback'); throw e; }
}
const one = async (q, a) => (await db.query(q, a)).rows[0];
test('pergunta do banco', async t => {
  const a = new Client({ connectionString: base }); await a.connect(); await a.query(`drop database if exists "${name}"`); await a.query(`create database "${name}"`); await a.end();
  db = new Client({ connectionString: url }); await db.connect(); t.after(() => db.end());
  for (const f of ['test/stubs.sql', 'schema.sql', 'trinca.sql', 'trinca.sql']) await db.query(read(f));
  await db.query(`delete from game_questions; insert into game_questions(id, kind, topic, level, subject, q, options, answer, explain)
    select s || l || i, 'abcd', s, l, s, 'Pergunta ' || s || l || i, '["certa","b","c","d"]', 0, 'Porque sim' from unnest(array['Anatomia','Gastroenterologia','Imunologia']) s, unnest(array['facil','media','dificil']) l, generate_series(1, 3) i`);
  const signup = async n => (await db.query('insert into auth.users(email, raw_user_meta_data) values ($1, $2) returning id', [n + '@t.com', { name: n, adult: true, accept_terms: true }])).rows[0].id; ana = await signup('ana'); bia = await signup('bia');
  const q = await as(ana, 'trinca_ask', 1, 0); assert.deepStrictEqual(Object.keys(q).sort(), ['options', 'subject', 'text'], 'a certa não sai antes da resposta'); assert.strictEqual(q.subject, 'Gastroenterologia'); assert.match(q.text, /facil/); assert.strictEqual(q.options.length, 4);
  assert.deepStrictEqual(await as(ana, 'trinca_ask', 0, 5), q, 'sem responder, volta a mesma');
  await assert.rejects(as(ana, 'trinca_answer', 9), /inválida/); await assert.rejects(as(bia, 'trinca_answer', 0), /de novo/);
  const right = q.options.indexOf('certa'), bad = (right + 1) % 4, r = await as(ana, 'trinca_answer', bad); assert.deepStrictEqual(r, { opt: bad, right, ok: false, explain: 'Porque sim' });
  assert.strictEqual((await as(ana, 'trinca_answer', right)).ok, false, 'vale a primeira resposta');
  const q2 = await as(ana, 'trinca_ask', 3, 1); assert.strictEqual(q2.subject, 'Imunologia'); assert.match(q2.text, /media/); assert.strictEqual((await as(ana, 'trinca_answer', q2.options.indexOf('certa'))).ok, true);
  assert.match((await as(ana, 'trinca_ask', 3, 9)).text, /dificil/); assert.strictEqual((await one('select count(*)::int c from game_seen where user_id = $1', [ana])).c, 3);
  await as(ana, 'trinca_answer', 0); await db.query("insert into game_seen select $1, 'x' || i, _now() from generate_series(1, 100) i", [ana]); assert.deepStrictEqual(await as(ana, 'trinca_ask', 0, 0), {}, 'máximo do dia');
  await db.query('begin'); await db.query('set local role anon'); await assert.rejects(db.query('select trinca_ask(0, 0)'), /permission denied/); await db.query('rollback'); await db.query('begin'); await db.query('set local role authenticated'); await assert.rejects(db.query('select * from trinca_asks'), /permission denied/); await db.query('rollback');
  assert.strictEqual((await one('select count(*)::int c from game_wallets')).c, 0, 'não mexe em rodadas');
});
