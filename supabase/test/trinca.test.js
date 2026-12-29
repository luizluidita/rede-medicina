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
test('mapa: seis fases seguidas por tema, cada uma num lugar do corpo; estrelas; e a carta nova vem antes da repetida', () => {
  assert.deepStrictEqual([1, 6, 7, 12, 13, 19, 24, 25].map(T.themeOf), [0, 0, 1, 1, 2, 3, 3, 0]); assert.strictEqual(new Set(T.WORLDS.flatMap(w => w.places)).size, 4 * T.LEG);
  assert.deepStrictEqual([[0, 0], [3, 0], [4, 0], [9, 1]].map(a => T.starsOf(...a)), [2, 2, 3, 1]);
  const seen = {}; for (let i = 0; i < 8; i++) { const f = T.fact(0, 0, seen); assert.ok(!seen[T.key(0, 0, f.n)]); seen[T.key(0, 0, f.n)] = 1; }
});
// Joga uma fase: "esperto" escolhe, entre as jogadas possíveis, a que mais ajuda no objetivo. Devolve se venceu
function stage(n, smart) {
  const L = T.phase(n), w = rnd(4), c = Array(6).fill(0), want = [0, 1]; let g = T.deal(n, w), left = L.moves, got = 0; const has = f => g.some(f);
  const done = () => (L.m === 'junte' ? got >= L.need : L.m === 'pedido' ? want.every(t => c[t] >= L.need) : L.m === 'limpe' ? !has(q => q.x === 2 || q.l) : !has(q => q.p));
  assert.strictEqual(g.filter(q => (L.m === 'limpe' ? q.x === 2 || q.l : q.p)).length, L.m === 'limpe' || L.m === 'resgate' ? L.need : 0, 'objetivo no tabuleiro'); assert.strictEqual(g.filter(q => q.b).length, 1, 'uma caixa');
  while (left-- > 0) {
    const all = T.moves(g); assert.ok(all.length); let m = all[rnd(all.length)];
    if (Math.random() < smart) { let top = -1; for (const x of all) { T.sw(g, x[0], x[1]); const r = T.power(g, x[0], x[1]) || T.blast(g, x); let v = r.dead.size + r.made.length * 3 + r.hits.length * 8 + r.boxes.length * 5; for (const i of r.dead) { if (L.m === 'pedido' && want.includes(g[i].t)) v += 3; if (L.m === 'resgate') for (let y = i - 7; y >= 0; y -= 7) if (g[y].p) v += 6; } T.sw(g, x[0], x[1]); if (v > top) { top = v; m = x; } } }
    T.sw(g, m[0], m[1]); const box = []; let first = true;
    for (let k = 0; ; k++) {
      assert.ok(k < 200, 'a reação acaba'); let r = first && T.power(g, m[0], m[1]) || T.blast(g, first ? m.slice(0, 2) : []); first = false;
      if (!r) { const ex = T.exits(g); if (ex.length) { g = T.drop(g, new Set(ex), [], L.k).g; continue; } if (!box.length) break; const z = T.surprise(g, box.shift(), T.BOXES[rnd(6)][0]); left += z.more || 0; g = z.g || g; if (!z.r) continue; r = z.r; }
      box.push(...r.boxes); assert.ok([...r.dead].every(i => !g[i].p && !g[i].x), 'paciente não explode'); for (const i of r.dead) c[g[i].t]++; got += r.dead.size + r.hits.filter(i => g[i].l || g[i].hp < 2).length * 3;
      const old = g; g = T.drop(g, r.dead, r.made, L.k, r.hits).g; assert.strictEqual(new Set(g.map(q => q.id)).size, T.N); assert.ok(g.every((q, i) => q.t < L.k && (old[i].x === 1) === (q.x === 1)), 'fora do tabuleiro continua fora');
    }
    if (done()) return 1; T.stem(g, L.k); T.box(g); assert.ok(!T.runs(g).length && !T.squares(g).length, 'a troca da célula-tronco não estoura sozinha'); if (!T.moves(g).length) g = T.mix(g) || T.fresh(L.k, g.map(q => (q.x || q.p ? q : null)));
  }
  return 0;
}
test('resposta certa resolve metade do que falta, e vence quando falta 1', () => {
  const c = s => ({ got: 0, saved: 0, tally: Array(6).fill(0), want: [0, 1], ...s }), J = { m: 'junte', need: 100 }, P = { m: 'pedido', need: 15 };
  assert.strictEqual(T.cure([], J, c({ got: 41 })).got, 71); assert.strictEqual(T.cure([], J, c({ got: 99 })).got, 100); assert.deepStrictEqual(T.cure([], P, c({ tally: [4, 20, 1, 0, 0, 0] })).tally, [10, 20, 1, 0, 0, 0]);
  for (const n of [3, 7, 15, 4, 12]) { const L = T.phase(n), g = T.deal(n, T.themeOf(n)), at = T.cure(g, L, c()).at; assert.strictEqual(new Set(at).size, Math.ceil(L.need / 2)); assert.ok(at.every(i => (L.m === 'limpe' ? g[i].x === 2 || g[i].l : g[i].p))); }
  for (const w of [0, 1, 2, 3]) for (let n = 4; n < 41; n += 4) assert.ok(!T.exits(T.deal(n, w)).length, 'nenhum paciente começa já na saída');
});
test('voltas: cada uma tem prêmio e aperta um pouco; doenças só nas voltas pares', () => {
  assert.deepStrictEqual([1, 24, 25, 48, 49].map(T.lapOf), [0, 0, 1, 1, 2]); const need = n => T.phase(n).need, W = require('../../giro-dados.js').WEAR; assert.ok(need(49) > need(25) && need(25) > need(21) && need(97) === need(145)); assert.strictEqual(W.length, 8); assert.ok(W.every(w => ['cp', 'ht', 'ct'].includes(w[1])));
  assert.strictEqual(T.ILLS.length, T.TURN); T.ILLS.forEach((d, i) => { assert.ok(d.name && d.fact && d.fact.length < 125 && ['vírus', 'bactéria', 'parasita', 'fungo', 'pedra da vesícula'].includes(d.kind), d.name); assert.strictEqual(d.g, i); });
});
test('dificuldade: começo fácil, depois aperta, e jogar bem ajuda', () => {
  const pc = (n, s) => { let v = 0; for (let i = 0; i < 40; i++) v += stage(n, s); return v / 40; }, a = [1, 2, 3, 4, 7, 10, 13, 16].map(n => [n, pc(n, 0), pc(n, 1)]);
  console.log('fase, chance ao acaso, chance do esperto: ' + a.map(x => x.join(' ')).join(' | ')); assert.ok(a[0][1] > .9 && a[1][2] > .8 && a[2][2] > .8); assert.ok(a.reduce((t, x) => t + x[2] - x[1], 0) > .8); assert.ok(a[7][2] < .9);
});
test('4 juntas criam a peça de choque, na direção da troca; ela limpa a linha ou a coluna', () => {
  const g = Array.from({ length: T.N }, (_, i) => ({ t: [0, 1, 2, 3][(i % 7 + Math.floor(i / 7) * 2) % 4], s: 0, id: i + 1 })); assert.strictEqual(T.blast(g), null);
  for (const i of [21, 22, 23, 24]) g[i] = { ...g[i], t: 5 }; let r = T.blast(g, [22, 15]); assert.deepStrictEqual(r.made, [[22, 5, 5]]); assert.deepStrictEqual(T.blast(g, [22, 23]).made, [[22, 5, 1]]); assert.strictEqual(r.dead.size, 4);
  g[24] = { ...g[24], t: 4 }; g[22].s = 1; assert.strictEqual(T.blast(g).dead.size, 7); g[22].s = 5; r = T.blast(g); assert.strictEqual(r.dead.size, 10); assert.strictEqual(r.fired.length, 1);
});

test('tabuleiros: 7 x 8, colunas sem buraco no meio; placa quebra com explosão ao lado, e a casa se abre', () => {
  for (const [k, m] of Object.entries(T.MAPS)) { assert.strictEqual(m.length, T.H, k); assert.ok(m.every(l => l.length === T.W), k); for (let x = 0; x < T.W; x++) assert.match(m.map(l => l[x]).join(''), /^\.*X{3,}\.*$/, `${k}, coluna ${x}`); }
  assert.ok(T.FORMS.every(f => f.every(k => T.MAPS[k])));
  for (let n = 1; n < 30; n++) for (let w = 0; w < 4; w++) assert.strictEqual(T.board(n, w).filter(q => q && q.x === 2).length, T.fatN(n, w));
  const g = Array.from({ length: T.N }, (_, i) => ({ t: [0, 1, 2, 3][(i % 7 + Math.floor(i / 7) * 2) % 4], s: 0, id: i + 1 })); g[52] = { t: -54, x: 2, hp: 2, s: 0, id: -53 }; for (const i of [44, 45, 46]) g[i] = { ...g[i], t: 5 };
  let r = T.blast(g); assert.deepStrictEqual(r.hits, [52]); let d = T.drop(g, r.dead, r.made, 6, r.hits).g; assert.strictEqual(d[52].hp, 1); assert.deepStrictEqual(T.tryMove(d, 52, 45), []); g[52].hp = 1; d = T.drop(g, r.dead, r.made, 6, r.hits).g; assert.ok(!d[52].x && d[52].t >= 0);
});
test('especiais trocadas entre si: linha e coluna, todas da peça, e o tabuleiro inteiro', () => {
  const mk = () => Array.from({ length: T.N }, (_, i) => ({ t: [0, 1, 2, 3][(i % 7 + Math.floor(i / 7) * 2) % 4], s: 0, id: i + 1 })), n = t => mk().filter(q => q.t === t).length;
  let g = mk(); assert.strictEqual(T.power(g, 24, 25), null); g[24].s = 1; g[25].s = 5; let r = T.power(g, 24, 25); assert.ok(r.dead.size === 14 || r.dead.size === 15); assert.strictEqual(r.fired.length, 2);
  g = mk(); g[24].s = 2; r = T.power(g, 24, 25); assert.strictEqual(r.dead.size, n(g[25].t) + 1); assert.ok(r.dead.has(24)); g[25].s = 1; assert.ok(T.power(g, 24, 25).dead.size > r.dead.size * 2);
  g[25].s = 2; assert.strictEqual(T.power(g, 24, 25).dead.size, T.N); assert.ok(T.moves(g).some(m => m[0] === 24 && m[1] === 25), 'a troca vale mesmo sem alinhar 3');
  g = mk(); assert.strictEqual(T.arm(g, 3).length, 3); assert.strictEqual(g.filter(q => q.s === 1 || q.s === 5).length, 3); assert.deepStrictEqual([0, 1, 3, 5, 9].map(T.streak), [0, 1, 2, 3, 3]);
});
test('peças que ajudam: L ou T dá cápsula, quadrado dá ambulância, 5 em linha dá coringa; cada uma faz o que promete', () => {
  const mk = () => Array.from({ length: T.N }, (_, i) => ({ t: [0, 1, 2, 3][(i % 7 + Math.floor(i / 7) * 2) % 4], s: 0, id: i + 1 })), put = (...l) => { const g = mk(); l.forEach(i => { g[i] = { ...g[i], t: 5 }; }); return g; }, made = g => T.blast(g).made.map(m => (m[2] === 5 ? 1 : m[2]));
  assert.deepStrictEqual([made(put(21, 22, 23)), made(put(21, 22, 23, 24)), made(put(21, 22, 23, 24, 25)), made(put(21, 22, 23, 28, 35)), made(put(16, 23, 30, 22, 24)), made(put(16, 17, 23, 24))], [[], [1], [2], [3], [3], [4]]);
  let g = put(16, 17, 23); g[25] = { ...g[25], t: 5 }; assert.ok(T.moves(g).some(m => m[0] === 24 && m[1] === 25), 'fechar um quadrado vale como jogada');
  g = put(21, 22, 23); g[23].s = 3; assert.strictEqual(T.blast(g).dead.size, 25, 'cápsula: 5 x 5 em volta');
  g = put(21, 22, 23); g[23].s = 4; g[55] = { ...g[55], l: 1 }; for (let k = 0; k < 20; k++) { const r = T.blast(g); assert.strictEqual(r.fired[0][2][0], 55, 'a ambulância vai à peça presa'); assert.deepStrictEqual(r.hits, [55]); assert.ok(r.dead.has(54) && r.dead.has(48)); }
  const pair = (a, b) => { const q = mk(); q[24].s = a; q[25].s = b; return T.power(q, 24, 25); }; assert.strictEqual(pair(3, 3).dead.size, 6 * 5, '5 x 5 em volta de cada uma'); assert.ok(pair(1, 3).dead.size > pair(1, 1).dead.size); assert.strictEqual(pair(4, 4).fired.length, 3); assert.strictEqual(pair(4, 1).fired.filter(f => f[1] === 4).length, 3); for (const s of [1, 3, 4]) assert.ok(pair(2, s).fired.length > 5);
});
test('peça presa: não se arrasta, solta ao combinar e continua no tabuleiro', () => {
  const g = Array.from({ length: T.N }, (_, i) => ({ t: [0, 1, 2, 3][(i % 7 + Math.floor(i / 7) * 2) % 4], s: 0, id: i + 1 })); for (const i of [21, 22, 23]) g[i] = { ...g[i], t: 5 }; g[22].l = 1;
  assert.deepStrictEqual(T.tryMove(g, 22, 29), []); const r = T.blast(g); assert.deepStrictEqual([[...r.dead].sort(), r.hits], [[21, 23], [22]]); const d = T.drop(g, r.dead, r.made, 6, r.hits).g; assert.ok(d[22].id === 23 && !d[22].l && d[22].t === 5);
  for (let n = 1; n < 20; n++) for (let w = 0; w < 4; w++) for (let k = 0; k < 5; k++) { const b = T.deal(n, w); assert.strictEqual(b.filter(q => q.l).length, T.lockN(n, w)); assert.ok(T.moves(b).length > (T.lockN(n, w) ? 2 : 0) && !T.squares(b).length); assert.ok(!(T.lockN(n, w) && T.fatN(n, w)), 'um obstáculo por fase'); }
  g.forEach(q => { q.l = 1; }); const all = T.blast(g); assert.ok(!all.dead.size && !all.made.length);
});
test('surpresas: o glóbulo come só as iguais, a transfusão troca uma peça por outra, o vento leva três linhas; o paciente sobrevive a tudo', () => {
  for (let n = 0; n < 40; n++) for (const [k] of T.BOXES) {
    const g = T.deal(4, rnd(4)), z = T.surprise(g, g.findIndex(q => q.b), k), p = g.filter(q => q.p).length; assert.strictEqual(p, 2);
    if (k === 'corre') { assert.ok(z.path.length > 4 && z.path.every(i => g[i].t === z.t)); assert.strictEqual(new Set(z.path).size, z.path.length); }
    if (k === 'tinta') { assert.ok(z.at.length && z.g.filter(q => q.t === z.g[z.at[0]].t).length > z.at.length); }
    if (k === 'vento') assert.ok(z.r.dead.size >= 6); if (k === 'frota') assert.strictEqual(z.r.fired.length, 4); if (k === 'mais') assert.strictEqual(z.more, 3); if (k === 'kit') assert.strictEqual(g.filter(q => q.s).length, 3);
    if (z.r) for (const i of z.r.dead) assert.ok(!g[i].p);
  }
  const g = T.deal(4, 0), i = g.findIndex(q => q.p), low = [...Array(8).keys()].map(y => y * 7 + i % 7).filter(c => g[c].x !== 1).pop(); assert.deepStrictEqual(T.exits(g), []); T.sw(g, i, low); assert.deepStrictEqual(T.exits(g), [low]);
});
test('medalhas e missões: graus crescentes, três missões diferentes por dia', () => {
  for (const m of T.MEDALS) { assert.ok(m[3][0] < m[3][1] && m[3][1] < m[3][2], m[1]); assert.ok(T.WORLDS[m[4][0]].pieces[m[4][1]]); assert.deepStrictEqual([0, ...m[3]].map(v => T.grade(m, v)), [0, 1, 2, 3]); }
  assert.strictEqual(T.MEDALS.find(m => m[0] === 'card')[3][2], T.WORLDS.flatMap(w => w.clues.flat()).length, 'o ouro do Colecionador é ter todas as cartas');
  const all = new Set(); for (let d = 20000; d < 20016; d++) { const m = T.missions(d); assert.strictEqual(new Set(m.map(x => x[1])).size, 3); m.forEach(x => all.add(x[0].replace(/\d/, ''))); } assert.strictEqual(all.size, 8);
  for (let d = 20000; d < 20016; d++) T.missions(d, 1, false).forEach(m => { assert.ok(!/^(card|w[1-3])$/.test(m[0]), 'missão impossível: ' + m[1]); }); // começo do jogo e voltas das doenças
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
