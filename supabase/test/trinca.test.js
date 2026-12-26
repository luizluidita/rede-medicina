'use strict';
// Plantão de Três: conteúdo, tabuleiro, dificuldade das fases (trinca.js) e a pergunta que devolve ao jogo (trinca.sql, num banco próprio ao lado do TEST_DB).
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path'), { Client } = require('pg');
const T = require('../../trinca.js');
const rnd = n => Math.floor(Math.random() * n);

test('temas: seis peças, com textos completos, curtos e sem repetir', () => {
  for (const X of T.WORLDS) {
    const l = X.clues.flat(); for (const k of ['pieces', 'fact', 'col', 'clues', 'art']) assert.strictEqual(X[k].length, 6, X.name + ' ' + k); assert.strictEqual(new Set(l.map(c => c[1])).size, l.length); assert.strictEqual(new Set(X.col).size, 6);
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
    const L = T.phase(n); let g = T.fresh(L.k), got = 0, left = L.moves; T.arm(g, T.streak(n - 1)); if (n > 60) return n;
    while (left-- && got < L.need) {
      const all = T.moves(g); assert.ok(all.length); let m = all[rnd(all.length)];
      if (Math.random() < smart) { let top = -1; for (const x of all) { T.sw(g, x[0], x[1]); const r = T.power(g, x[0], x[1]) || T.blast(g, x), v = r.dead.size + r.made.length * 3; T.sw(g, x[0], x[1]); if (v > top) { top = v; m = x; } } }
      T.sw(g, m[0], m[1]); let r, c = 0; while ((r = !c && T.power(g, m[0], m[1]) || T.blast(g, c ? [] : m.slice(0, 2)))) { c++; got += r.dead.size; g = T.drop(g, r.dead, r.made, L.k).g; assert.strictEqual(new Set(g.map(q => q.id)).size, T.N); assert.ok(g.every(q => q.t < L.k)); }
      if (!T.moves(g).length) g = T.mix(g) || T.fresh(L.k);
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

test('especiais trocadas entre si: 3 linhas e 3 colunas, todas da peça, e o tabuleiro inteiro', () => {
  const mk = () => Array.from({ length: T.N }, (_, i) => ({ t: [0, 1, 2, 3][(i % 7 + Math.floor(i / 7) * 2) % 4], s: 0, id: i + 1 })), n = t => mk().filter(q => q.t === t).length;
  let g = mk(); assert.strictEqual(T.power(g, 24, 25), null); g[24].s = g[25].s = 1; let r = T.power(g, 24, 25); assert.strictEqual(r.dead.size, 3 * 7 + 3 * 5); assert.ok(r.fired.length >= 2);
  g = mk(); g[24].s = 2; r = T.power(g, 24, 25); assert.strictEqual(r.dead.size, n(g[25].t) + 1); assert.ok(r.dead.has(24)); g[25].s = 1; assert.ok(T.power(g, 24, 25).dead.size > r.dead.size * 2);
  g[25].s = 2; assert.strictEqual(T.power(g, 24, 25).dead.size, T.N); assert.ok(T.moves(g).some(m => m[0] === 24 && m[1] === 25), 'a troca vale mesmo sem alinhar 3');
  g = mk(); assert.strictEqual(T.arm(g, 3).length, 3); assert.strictEqual(g.filter(q => q.s === 1).length, 3); assert.deepStrictEqual([0, 1, 3, 5, 9].map(T.streak), [0, 1, 2, 3, 3]);
});
test('medalhas e missões: graus crescentes, três missões diferentes por dia', () => {
  for (const m of T.MEDALS) { assert.ok(m[3][0] < m[3][1] && m[3][1] < m[3][2], m[1]); assert.ok(T.WORLDS[m[4][0]].art[m[4][1]]); assert.deepStrictEqual([0, ...m[3]].map(v => T.grade(m, v)), [0, 1, 2, 3]); }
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
  // Ranking
  const ago = (u, s) => db.query('update trinca_runs set at = _now() - $2 * 1000 where user_id = $1', [u, s]); assert.deepStrictEqual(await as(ana, 'trinca_save', 1, 10), { ok: false }, 'sem partida começada');
  await as(ana, 'trinca_start'); await as(bia, 'trinca_start'); assert.strictEqual((await as(ana, 'trinca_save', 9, 100)).ok, false, 'rápido demais'); await ago(ana, 600); await ago(bia, 600);
  assert.strictEqual((await as(ana, 'trinca_save', 2, 9e6)).ok, false, 'pontos demais'); assert.deepStrictEqual(await as(ana, 'trinca_save', 5, 9000), { ok: true, pos: 1 }); assert.deepStrictEqual(await as(bia, 'trinca_save', 6, 4000), { ok: true, pos: 1 });
  assert.strictEqual((await as(ana, 'trinca_save', 3, 20000)).pos, 2, 'fase vale mais que pontos, e a pior não apaga a melhor'); let k = await as(ana, 'trinca_rank', false); assert.deepStrictEqual(k.list.map(x => [x.pos, x.far, x.pts, x.me]), [[1, 6, 4000, false], [2, 5, 9000, true]]);
  await db.query("update trinca_best set week = week - 7 where user_id = $1", [bia]); assert.strictEqual((await as(ana, 'trinca_rank', false)).list.length, 1); assert.strictEqual((await as(ana, 'trinca_rank', true)).list.length, 2);
  await as(bia, 'game_visible', false); k = await as(bia, 'trinca_rank', true); assert.strictEqual(k.hidden, true); assert.deepStrictEqual(k.list.map(x => x.user.id), [ana], 'quem saiu do ranking do quiz não aparece');
  await db.query('begin'); await db.query('set local role authenticated'); await assert.rejects(db.query('select _trinca_rank(null, null)'), /permission denied/); await db.query('rollback');
});
