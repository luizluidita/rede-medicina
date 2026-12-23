'use strict';
// Regras do jogo de quiz (rodada sozinho, duelo, XP, ligas). Usa um banco próprio, criado ao lado do TEST_DB.
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
const { Client } = require('pg');
const base = process.env.TEST_DB || 'postgres://postgres:postgres@localhost/mtest', url = base.replace(/\/([^/?]+)(\?|$)/, '/$1_jogo$2'), name = new URL(url).pathname.slice(1);
const S = path.join(__dirname, '..'), read = f => fs.readFileSync(path.join(S, f), 'utf8');
let db, c2, ana, bia, caio, dora;
const L = JSON.parse(read('../quiz/prontos.json')), byId = new Map(L.map(x => [x.id, x]));

async function as(uid, fn, ...a) { return on(db, uid, fn, ...a); }
async function on(c, uid, fn, ...a) {
  await c.query('begin');
  try {
    await c.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: uid })]); await c.query('set local role authenticated');
    const r = await c.query(`select public.${fn}(${a.map((_, i) => '$' + (i + 1)).join(',')}) r`, a); await c.query('commit'); return r.rows[0].r;
  } catch (e) { await c.query('rollback'); throw e; }
}
const signup = async (n, meta = { adult: true, accept_terms: true }) => (await db.query('insert into auth.users(email, raw_user_meta_data) values ($1, $2) returning id', [n.toLowerCase() + '@j.com', { name: n, ...meta }])).rows[0].id;
const one = async (q, a) => (await db.query(q, a)).rows[0];
const rejects = (p, re) => assert.rejects(p, e => re.test(e.message));
const begin = id => db.query('update game_players set starts_at = _now() - 1 where round_id = $1 and starts_at is not null and done_at is null', [id]);
// Alternativa certa na ordem que a pessoa vê.
async function right(id, pos) { const { x } = await one('select qs->$2::int x from game_rounds where id = $1', [id, pos]); return x.ord.indexOf(byId.get(x.id).answer); }
async function play(uid, id, hits, n = 99, age = 0) { // acerta as "hits" primeiras e erra o resto
  let s = await as(uid, 'game_state', id);
  for (let i = s.pos; i < Math.min(s.n, n); i++) {
    s = await as(uid, 'game_next', id, i); const ok = await right(id, i);
    if (age) await db.query('update game_players set asked_at = asked_at - $3::int where round_id = $1 and user_id = $2', [id, uid, age]);
    s = await as(uid, 'game_answer', id, i, i < hits ? ok : (ok + 1) % s.q.options.length);
  }
  return s;
}
test.before(async () => {
  const a = new Client({ connectionString: base }); await a.connect();
  await a.query(`drop database if exists "${name}"`); await a.query(`create database "${name}"`); await a.end();
  db = new Client({ connectionString: url }); await db.connect(); c2 = new Client({ connectionString: url }); await c2.connect();
  for (const f of ['test/stubs.sql', 'schema.sql', 'jogo-perguntas.sql', 'jogo.sql', 'schema.sql']) await db.query(read(f)); // rodar de novo não pode quebrar
  [ana, bia, caio, dora] = [await signup('Ana'), await signup('Bia'), await signup('Caio'), await signup('Dora')];
});
test.after(async () => { await db.end(); await c2.end(); });

test('perguntas do banco iguais às de quiz/prontos.json e arquivos gerados em dia', async () => {
  const { perguntas, jogo } = require('../gera-jogo.js');
  assert.strictEqual(read('jogo-perguntas.sql'), perguntas(), 'rode: node supabase/gera-jogo.js'); assert.strictEqual(read('jogo.sql'), jogo(), 'rode: node supabase/gera-jogo.js');
  const r = (await db.query('select * from game_questions where active')).rows; assert.strictEqual(r.length, L.length);
  for (const q of r) { const x = byId.get(q.id); assert.deepStrictEqual([q.kind, q.topic, q.sem, q.q, q.options, q.answer, q.explain, q.img], [x.kind, x.topic || '', x.sem || null, x.q, x.options, x.answer, x.explain, x.img || '']); }
});

test('tabelas e funções internas fechadas para o app', async () => {
  for (const t of ['game_questions', 'game_rounds', 'game_players', 'game_answers', 'game_stats', 'game_weeks']) {
    await db.query('begin'); await db.query('set local role authenticated'); await rejects(db.query('select * from public.' + t), /permission denied/); await db.query('rollback');
  }
  await rejects(as(ana, '_game_finish', 1, ana, false), /permission denied/); await rejects(as(null, 'game_home'), /Entre na sua conta/);
});

test('rodada sozinho: sem gabarito antes, relógio do banco, repetir não muda nada', async () => {
  let s = await as(ana, 'game_solo', 'Coração'); const id = s.id;
  assert.strictEqual(s.n, 10); assert.ok(!s.q); assert.ok(s.starts_in > 2500); assert.strictEqual((await as(ana, 'game_solo', 'Coração')).id, id, 'dois toques, uma rodada');
  assert.ok(!(await as(ana, 'game_next', id, 0)).q, 'antes da contagem não entrega'); await begin(id);
  s = await as(ana, 'game_next', id, 0); assert.ok(s.q.left > 19500); assert.ok(!/explain|right|"answer"/.test(JSON.stringify(s))); const text = s.q.text;
  await db.query('update game_players set asked_at = asked_at - 8000 where round_id = $1', [id]);
  for (const f of [as(ana, 'game_next', id, 0), as(ana, 'game_state', id)]) { const x = await f; assert.strictEqual(x.q.text, text); assert.ok(x.q.left < 12100, 'recarregar não volta o relógio'); }
  const ok = await right(id, 0); await rejects(as(ana, 'game_answer', id, 0, 9), /inválida/);
  s = await as(ana, 'game_answer', id, 0, ok); assert.ok(s.res.ok); assert.strictEqual(s.res.right, ok); assert.ok(s.res.explain); assert.ok(s.points > 790 && s.points < 820, s.points);
  const again = await as(ana, 'game_answer', id, 0, (ok + 1) % 2); assert.strictEqual(again.points, s.points); assert.strictEqual(again.res.opt, ok, 'a primeira vale'); assert.strictEqual(again.pos, 1);
  assert.strictEqual((await as(ana, 'game_answer', id, 1, 0)).pos, 1, 'não responde o que não foi entregue');
  await rejects(as(bia, 'game_state', id), /não encontrada/); await rejects(as(bia, 'game_answer', id, 1, 0), /não encontrada/);
  // tempo esgotado: conta como erro e zera a sequência
  await as(ana, 'game_next', id, 1); await db.query('update game_players set asked_at = asked_at - 22000 where round_id = $1', [id]);
  s = await as(ana, 'game_answer', id, 1, await right(id, 1)); assert.strictEqual(s.res.ok, false); assert.strictEqual(s.res.opt, null); assert.strictEqual(s.combo, 0); assert.strictEqual(s.pos, 2);
  s = await play(ana, id, 10); assert.ok(s.done); assert.strictEqual(s.hits, 9); assert.strictEqual(s.best, 8); assert.strictEqual(s.review.length, 10);
  assert.strictEqual(s.xp, Math.round(s.points / 100) + 10); assert.strictEqual(s.stats.xp, s.xp); assert.strictEqual(s.stats.streak, 1);
  assert.deepStrictEqual([...s.medals].sort(), ['combo5', 'estreia', 'raio']);
  const xp = s.xp; assert.strictEqual((await as(ana, 'game_answer', id, 9, 0)).stats.xp, xp, 'repetir a última não soma de novo');
});

test('pontos: de 1000 a 500 pela rapidez, mais 100 por acerto seguido até 500', async () => {
  const s0 = await as(bia, 'game_solo', ''); await begin(s0.id);
  let s = await play(bia, s0.id, 10); assert.deepStrictEqual(s.review.map(x => x.points - 1000), [0, 100, 200, 300, 400, 500, 500, 500, 500, 500]);
  assert.ok(s.medals.includes('perfeita') && s.medals.includes('combo10')); assert.strictEqual(s.xp, Math.round(s.points / 100) + 30);
  const s1 = await as(bia, 'game_solo', 'Tecido muscular'); assert.strictEqual(s1.n, 8); await begin(s1.id); s = await play(bia, s1.id, 1, 1, 19990); assert.strictEqual(s.points, 500);
  // abrir outra encerra a primeira, sem XP
  const before = (await as(bia, 'game_home')).me.xp; await db.query('update game_rounds set created_at = created_at - 5000'); await as(bia, 'game_solo', ''); assert.strictEqual((await as(bia, 'game_home')).me.xp, before);
  assert.strictEqual((await one('select status from game_rounds where id = $1', [s1.id])).status, 'quit'); await rejects(as(bia, 'game_solo', 'Não existe'), /poucas perguntas/);
});

test('sorteio: não repete enquanto houver inéditas; verdadeiro ou falso mantém a ordem', async () => {
  const ids = new Set();
  for (let k = 0; k < 2; k++) { const s = await as(caio, 'game_solo', 'Coração'); await begin(s.id); await play(caio, s.id, 0); (await one('select qs from game_rounds where id = $1', [s.id])).qs.forEach(q => ids.add(q.id)); }
  assert.strictEqual(ids.size, 20);
  for (const { qs } of (await db.query('select qs from game_rounds')).rows) for (const q of qs) if (byId.get(q.id).kind === 'vf') assert.deepStrictEqual(q.ord, [0, 1]);
  assert.strictEqual((await as(caio, 'game_home')).me.xp, 0, 'rodada sem acerto não dá XP');
});

test('sorteio por nível: completa com outros níveis antes de repetir; quem viu há mais tempo volta primeiro; ordem muda', async () => {
  const u = await signup('Nivel'), lvl = q => byId.get(q.id).level, count = f => L.filter(f).length;
  const round = async (...a) => { await db.query('update game_rounds set created_at = created_at - 5000'); const s = await as(u, 'game_solo', ...a); await begin(s.id); return [s, (await one('select qs from game_rounds where id = $1', [s.id])).qs]; };
  let [s, l] = await round('', 'dificil'); assert.strictEqual(l.length, 10); assert.ok(l.every(q => lvl(q) === 'dificil')); assert.match(s.theme_name, /Difícil/);
  [, l] = await round('Cardiologia', 'facil'); assert.strictEqual(l.length, 10); assert.strictEqual(l.filter(q => lvl(q) === 'facil').length, count(x => x.topic === 'Cardiologia' && x.level === 'facil'));
  // 3º semestre tem 32 perguntas e só 10 difíceis: três rodadas sem repetir nenhuma
  const ids = new Set(); for (let k = 0; k < 3; k++) { [s, l] = await round('sem:3', 'dificil'); l.forEach(q => ids.add(q.id)); await play(u, s.id, 0); } assert.strictEqual(ids.size, 30);
  // Coração tem 24: na terceira rodada, 4 inéditas e 6 da primeira (nunca da segunda)
  const c = []; for (let k = 0; k < 3; k++) { [s, l] = await round('Coração'); c.push(l.map(q => q.id)); await play(u, s.id, 0); } assert.strictEqual(c[2].filter(x => c[1].includes(x)).length, 0); assert.strictEqual(c[2].filter(x => c[0].includes(x)).length, 6);
  const o = new Set(); for (let k = 0; k < 5; k++) { [s, l] = await round('Tecido muscular', 'xyz'); assert.strictEqual(s.level, ''); o.add(l.map(q => q.id).join()); } assert.ok(o.size > 2);
  const t = (await as(u, 'game_home')).themes, g = k => t.find(x => x.k === k); assert.strictEqual(g('').n, L.length); assert.deepStrictEqual(g('Cardiologia').lv, Object.fromEntries(['facil', 'media', 'dificil'].map(v => [v, count(x => x.topic === 'Cardiologia' && x.level === v)])));
  assert.strictEqual(g('Variadas').n, count(x => !x.topic)); assert.strictEqual(g('sem:3').n, count(x => x.sem === 3));
});

test('duelo ao vivo: começam juntos, veem o progresso, um vence, revanche única', async () => {
  let a = await as(ana, 'game_challenge', bia, 'Coração'); const id = a.id;
  assert.strictEqual((await as(ana, 'game_challenge', bia, '')).id, id); assert.strictEqual((await as(bia, 'game_challenge', ana, '')).id, id, 'um duelo aberto por dupla');
  assert.strictEqual((await as(bia, 'game_home')).open[0].rival.user.name, 'Ana'); assert.strictEqual((await as(bia, 'ping')).duels, 1); assert.strictEqual((await as(ana, 'ping')).duels, 0);
  assert.match(JSON.stringify(await as(bia, 'notices_list')), /desafiou você/);
  await as(ana, 'game_peek', id); const b = await as(bia, 'game_go', id); a = await as(ana, 'game_peek', id);
  assert.ok(b.starts_in > 4000 && Math.abs(b.starts_in - a.starts_in) < 500); const st = (await db.query('select starts_at from game_players where round_id = $1', [id])).rows; assert.strictEqual(st[0].starts_at, st[1].starts_at);
  await begin(id); await play(ana, id, 3, 3); const p = await as(bia, 'game_peek', id); assert.strictEqual(p.rival.answered, 3); assert.ok(p.rival.points > 3000); assert.strictEqual(p.rival.ghost, false); assert.strictEqual(p.rival.hits, null);
  const qa = await as(ana, 'game_next', id, 3), qb = await as(bia, 'game_next', id, 0); assert.ok(qa.q && qb.q); await play(bia, id, 5); a = await play(ana, id, 9);
  assert.strictEqual(a.status, 'done'); assert.strictEqual(a.result, 'win'); const bb = await as(bia, 'game_state', id); assert.strictEqual(bb.result, 'loss'); assert.ok(a.medals.includes('vitoria'));
  assert.strictEqual(a.xp, Math.round(a.points / 100) + 30); assert.deepStrictEqual([a.stats.wins, bb.stats.losses], [1, 1]);
  const qa1 = a.review.map(x => x.text + x.options), qb1 = bb.review.map(x => x.text + x.options); assert.deepStrictEqual(qa1, qb1, 'mesmas perguntas e mesma ordem');
  const r1 = await as(bia, 'game_rematch', id); assert.strictEqual((await as(ana, 'game_peek', id)).rematch, r1.id); const r2 = await as(ana, 'game_rematch', id); assert.strictEqual(r2.id, r1.id); assert.ok(r2.started);
  await as(ana, 'game_quit', r1.id);
  await begin(r1.id); const f = await play(bia, r1.id, 0); assert.strictEqual(f.result, 'win', 'quem saiu perde'); assert.strictEqual(f.xp, 0, 'sem acerto não ganha XP de vitória');
});

test('duelo em horários diferentes: placar do outro acompanha a mesma altura; empate; avisos', async () => {
  let a = await as(ana, 'game_challenge', caio, ''); const id = a.id; await db.query('update game_players set seen_at = 0 where round_id = $1', [id]);
  await as(ana, 'game_go', id); await begin(id); a = await play(ana, id, 0); assert.ok(a.done); assert.strictEqual(a.status, 'live'); assert.strictEqual(a.result, '');
  assert.match(JSON.stringify(await as(caio, 'notices_list')), /já jogou, é a sua vez/);
  let c = await as(caio, 'game_go', id); assert.ok(c.rival.ghost); assert.strictEqual(c.rival.answered, 0); await begin(id); c = await play(caio, id, 0, 4); assert.strictEqual(c.rival.answered, 4); assert.strictEqual(c.rival.done, true);
  await db.query('update game_players set seen_at = 0 where round_id = $1 and user_id = $2', [id, ana]); c = await play(caio, id, 0); assert.strictEqual(c.result, 'draw');
  assert.match(JSON.stringify(await as(ana, 'notices_list')), /empatou o duelo/);
});

test('abandono nunca prende o outro; prazo, recusa e cancelamento', async () => {
  let a = await as(ana, 'game_challenge', dora, ''), id = a.id; await as(dora, 'game_go', id); await begin(id); await play(dora, id, 2, 2); a = await play(ana, id, 6);
  assert.strictEqual(a.status, 'live'); await db.query('update game_players set seen_at = seen_at - 61000, done_at = done_at - 6000, starts_at = starts_at - 90000 where round_id = $1', [id]);
  assert.strictEqual((await as(ana, 'game_peek', id)).result, 'win'); assert.strictEqual((await as(dora, 'game_state', id)).done, true);
  // recusar
  a = await as(ana, 'game_challenge', dora, ''); await rejects(as(caio, 'game_go', a.id), /não encontrada/); await db.query('update game_players set seen_at = 0 where round_id = $1', [a.id]);
  assert.strictEqual((await as(dora, 'game_decline', a.id)).status, 'declined'); assert.match(JSON.stringify(await as(ana, 'notices_list')), /não quis o duelo/); await rejects(as(ana, 'game_go', a.id), /encerrado/);
  // cancelar some do sino de quem foi chamado
  a = await as(ana, 'game_challenge', dora, ''); assert.strictEqual((await as(ana, 'game_decline', a.id)).status, 'cancelled'); assert.ok(!JSON.stringify(await as(dora, 'notices_list')).includes('jogo/' + a.id)); await rejects(as(dora, 'game_go', a.id), /cancelado/);
  // vencer o prazo de 48 h depois de um jogar
  a = await as(ana, 'game_challenge', dora, ''); await as(ana, 'game_go', a.id); await begin(a.id); await play(ana, a.id, 1);
  await db.query('update game_rounds set expires_at = _now() - 1 where id = $1', [a.id]); await as(ana, 'ping'); assert.strictEqual((await as(ana, 'game_state', a.id)).status, 'expired'); await rejects(as(dora, 'game_go', a.id), /prazo/);
  await rejects(as(ana, 'game_challenge', dora, ''), /várias vezes/); // já foram 3 sem jogo hoje
});

test('limites do convite: 5 abertos, conta suspensa, a si mesmo, sem termos', async () => {
  const l = []; for (let i = 0; i < 6; i++) l.push(await signup('Extra' + i)); const zed = await signup('Zed'), novo = await signup('Novo', {});
  for (const u of l.slice(0, 5)) await as(zed, 'game_challenge', u, ''); await rejects(as(zed, 'game_challenge', l[5], ''), /5 desafios/);
  await rejects(as(zed, 'game_challenge', zed, ''), /outra pessoa/); await rejects(as(ana, 'game_challenge', novo, ''), /não pode ser desafiado/); await rejects(as(novo, 'game_home'), /18 anos/);
  await db.query('update profiles set banned = true where id = $1', [zed]); assert.strictEqual((await as(l[0], 'ping')).duels, 0); assert.strictEqual((await as(l[0], 'game_home')).open.length, 0); await rejects(as(ana, 'game_challenge', zed, ''), /não pode ser desafiado/);
});

test('toques ao mesmo tempo: uma resposta só; aceitar e "jogar agora" juntos não travam', async () => {
  let s = await as(dora, 'game_solo', ''); await begin(s.id); await as(dora, 'game_next', s.id, 0);
  const [x, y] = await Promise.all([as(dora, 'game_answer', s.id, 0, 0), on(c2, dora, 'game_answer', s.id, 0, 1)]); assert.deepStrictEqual([x.res.opt, x.points, x.pos], [y.res.opt, y.points, y.pos]);
  s = await as(caio, 'game_challenge', dora, ''); const [g, h] = await Promise.all([as(caio, 'game_go', s.id), on(c2, dora, 'game_go', s.id)]); assert.ok(g.started && h.started); await begin(s.id);
  // os dois respondem ao mesmo tempo até o fim
  const run = async (c, u) => { for (let i = 0; i < 10; i++) { await on(c, u, 'game_next', s.id, i); await on(c, u, 'game_answer', s.id, i, 0); } }; await Promise.all([run(db, caio), run(c2, dora)]);
  assert.strictEqual((await as(caio, 'game_state', s.id)).status, 'done');
});

test('dias seguidos, limite diário no ranking e virada de liga uma vez só', async () => {
  const u = await signup('Lia'), st = () => one('select * from game_stats where user_id = $1', [u]), solo = async h => { const s = await as(u, 'game_solo', ''); await begin(s.id); await db.query('update game_rounds set created_at = 0 where id = $1', [s.id]); return play(u, s.id, h); };
  await solo(5); await db.query("update game_stats set last_day = last_day - 1, streak = 6 where user_id = $1", [u]); let s = await solo(5); assert.strictEqual(s.stats.streak, 7); assert.ok(s.medals.includes('dias7'));
  await db.query("update game_stats set last_day = last_day - 2 where user_id = $1", [u]); assert.strictEqual((await as(u, 'game_home')).me.streak, 0); await solo(5); assert.strictEqual((await st()).streak, 1);
  await db.query('update game_stats set day_rounds = 10 where user_id = $1', [u]); const w = () => one('select xp from game_weeks where user_id = $1', [u]), w0 = (await w()).xp; s = await solo(5); assert.strictEqual(s.counted, false); assert.strictEqual((await w()).xp, w0); assert.ok(s.xp > 0);
  const h = await as(u, 'game_home'); assert.ok(h.rank.some(x => x.me)); assert.ok(h.rank.every((x, i) => !i || h.rank[i - 1].xp >= x.xp)); assert.ok(h.week_left > 0 && h.week_left <= 7 * 86400000);
  await db.query('truncate game_weeks'); await db.query("insert into game_weeks select _game_week() - 7, u.id, u.x, 1 from (values ($1::uuid, 500), ($2::uuid, 90)) u(id, x)", [u, ana]); await db.query("update settings set value = (_game_week() - 7)::text where key = 'game_week'");
  const [r] = await Promise.all([as(u, 'game_home'), on(c2, bia, 'game_home')]);
  assert.strictEqual((await st()).league, 1); assert.deepStrictEqual([(await as(u, 'game_home')).me.note.to, r.rank.length], [1, 0]); assert.strictEqual((await as(ana, 'game_home')).me.league, 0, 'menos de 100 XP não sobe');
  await as(u, 'game_home'); assert.strictEqual((await st()).league, 1);
});

test('apagar a conta leva o jogo junto', async () => {
  await db.query('delete from notices where user_id = $1', [dora]); await db.query('delete from auth.users where id = $1', [dora]);
  assert.strictEqual((await one('select count(*)::int c from game_players where user_id = $1', [dora])).c, 0); await as(caio, 'game_home');
});

// ---------- Falhas achadas na revisão: não podem voltar ----------
const P = (id, u) => one('select * from game_players where round_id = $1 and user_id = $2', [id, u]);
const R = id => one('select * from game_rounds where id = $1', [id]);
const notes = async u => JSON.stringify(await as(u, 'notices_list'));
const duel = async () => { const n = Math.random().toString(36).slice(2, 7), a = await signup('A' + n), b = await signup('B' + n); return [a, b, (await as(a, 'game_challenge', b, '')).id]; };

test('quem saiu da sala de espera não é puxado para o duelo; quem sumiu na contagem joga depois', async () => {
  let [a, b, id] = await duel(); await as(a, 'game_leave', id); await as(b, 'game_go', id); assert.strictEqual((await P(id, a)).starts_at, null); await begin(id); await play(b, id, 2);
  assert.match(await notes(a), /já jogou. É a sua vez/); assert.strictEqual((await as(a, 'ping')).duels, 1);
  [a, b, id] = await duel(); await as(b, 'game_go', id); assert.ok((await P(id, a)).starts_at); // fechou o app sem avisar
  await begin(id); await play(b, id, 2); await db.query('update game_players set starts_at = starts_at - 80000, seen_at = seen_at - 70000 where round_id = $1', [id]); await db.query('update game_players set done_at = done_at - 6000 where round_id = $1 and user_id = $2', [id, b]);
  await as(b, 'game_peek', id); const p = await P(id, a); assert.strictEqual(p.starts_at, null); assert.strictEqual(p.done_at, null); assert.strictEqual((await R(id)).status, 'live'); assert.match(await notes(a), /É a sua vez/);
  await as(a, 'game_go', id); await begin(id); assert.strictEqual((await play(a, id, 5)).result, 'win');
});

test('duelo em horários diferentes não fecha por 1 minuto fora; prazo de meia hora', async () => {
  const [a, b, id] = await duel(); await as(a, 'game_leave', id); await as(b, 'game_go', id); await begin(id); await play(b, id, 1);
  await db.query('update game_players set done_at = done_at - 7200000 where round_id = $1 and user_id = $2', [id, b]); await as(a, 'game_go', id); const p = await P(id, a); assert.strictEqual(p.limit_at - p.starts_at, 1800000);
  await begin(id); await play(a, id, 1, 1); await db.query('update game_players set seen_at = seen_at - 65000 where round_id = $1 and user_id = $2', [id, a]); const s = await as(a, 'game_state', id); assert.strictEqual(s.done, false); assert.strictEqual(s.pos, 1);
});

test('avisos: o resultado prometido chega; recusar, desistir e cancelar avisam só quem deve', async () => {
  let [a, b, id] = await duel(); await as(b, 'game_go', id); await begin(id); await play(a, id, 1); await as(a, 'game_leave', id); await play(b, id, 2); assert.match(await notes(a), /venceu o duelo contra você/);
  await db.query("insert into settings values ('push_url','http://x') on conflict (key) do update set value = excluded.value");
  [a, b, id] = await duel(); for (const u of [a, b]) await as(u, 'push_on', 'https://fcm.googleapis.com/fcm/send/' + u, 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', 'BTBZMqHH6r4Tts7J_aSIgg', false);
  const pushed = async u => (await db.query('select * from push_queue where user_id = $1', [u])).rows;
  await as(a, 'game_go', id); await begin(id); await play(a, id, 1, 1); await as(b, 'game_decline', id); assert.strictEqual((await pushed(b)).length, 0, 'quem recusa não é chamado para jogar'); assert.strictEqual((await R(id)).status, 'declined'); assert.ok((await P(id, a)).done_at);
  assert.strictEqual((await pushed(a)).length, 0, 'com a partida na tela não vibra'); assert.match(await notes(a), /não quis/);
  [a, b, id] = await duel(); await as(a, 'game_leave', id); await as(b, 'game_go', id); await begin(id); await play(b, id, 1, 1); await as(b, 'game_quit', id); assert.strictEqual((await R(id)).status, 'cancelled'); assert.match(await notes(a), /saiu antes do fim/);
});

test('limite de 30 desafios por dia, mesmo cancelando', async () => {
  const [a, b, id] = await duel(); await as(a, 'game_decline', id); await db.query("insert into game_rounds(kind, qs, n, status, owner_id, created_at, expires_at) select 'duel', '[]', 10, 'cancelled', $1, _now(), 0 from generate_series(1, 29)", [a]);
  await rejects(as(a, 'game_challenge', b, ''), /30 desafios/);
});

test('conta apagada no meio do duelo encerra a partida do outro', async () => {
  const [a, b, id] = await duel(); await as(b, 'game_go', id); await begin(id); await play(a, id, 2, 2); await db.query('delete from auth.users where id = $1', [b]); await db.query('delete from profiles where id = $1', [b]);
  await as(a, 'ping'); assert.strictEqual((await R(id)).status, 'expired'); const s = await as(a, 'game_state', id); assert.ok(s.done && s.xp > 0); assert.strictEqual(s.rival.user.name, 'Conta apagada');
});

test('ping não espera nem prende uma rodada em uso, e fecha no máximo uma por vez', async () => {
  const [a, b, id] = await duel(), c = await signup('Terceiro'), id2 = (await as(a, 'game_challenge', c, '')).id;
  for (const [i, o] of [[id, b], [id2, c]]) { await as(a, 'game_go', i); await as(o, 'game_go', i); await begin(i); await play(a, i, 1, 1); await play(o, i, 1, 1); } await db.query('update game_players set limit_at = 1 where round_id = any($1)', [[id, id2]]);
  await c2.query('begin'); await c2.query('select 1 from game_rounds where id = $1 for update', [id]);
  assert.ok('calls' in await as(a, 'ping')); assert.strictEqual((await R(id2)).status, 'done'); assert.strictEqual((await R(id)).status, 'live'); await c2.query('rollback');
  await db.query("update game_rounds set status = 'live' where id = $1", [id2]); await db.query('update game_players set done_at = null, limit_at = 1 where round_id = $1', [id2]);
  await as(a, 'ping'); assert.deepStrictEqual([(await R(id)).status, (await R(id2)).status], ['done', 'live']); await as(a, 'ping'); assert.strictEqual((await R(id2)).status, 'done');
});

test('todos os convites ao vivo aparecem no ping, não só o último', async () => {
  const [a, b, id] = await duel(), c = await signup('Outro'), id2 = (await as(c, 'game_challenge', b, '')).id; assert.deepStrictEqual((await as(b, 'ping')).calls.map(x => x.id), [id2, id]);
  await as(c, 'game_decline', id2); await as(a, 'game_leave', id); assert.deepStrictEqual((await as(b, 'ping')).calls, []);
});

test('nível escolhido vem antes dos outros, avisa quando mistura e o placar do aviso tem separador', async () => {
  const u = await signup('Mista'), v = await signup('Misto'), lv = q => byId.get(q.id).level;
  const s = await as(u, 'game_solo', 'Cardiologia', 'dificil'), l = (await one('select qs from game_rounds where id = $1', [s.id])).qs.map(lv);
  assert.strictEqual(s.mixed, true); const n = l.filter(x => x === 'dificil').length; assert.ok(n > 0 && n < 10); assert.ok(l.slice(0, n).every(x => x === 'dificil'));
  const t = await as(v, 'game_solo', '', 'dificil'); assert.strictEqual(t.mixed, false);
  const d = await as(u, 'game_challenge', v, ''); await as(v, 'game_go', d.id); await begin(d.id); await play(v, d.id, 9); await as(u, 'game_go', d.id); await begin(d.id); await play(u, d.id, 1);
  assert.match(JSON.stringify(await as(v, 'notices_list')), /Placar: \d+\.\d{3}/);
});
