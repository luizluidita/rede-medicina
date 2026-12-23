'use strict';
// Regras do jogo de quiz (rodada sozinho, duelo, XP, ligas). Usa um banco próprio, criado ao lado do TEST_DB.
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path'), { execSync } = require('node:child_process');
const { Client } = require('pg');
const base = process.env.TEST_DB || 'postgres://postgres:postgres@localhost/mtest', url = base.replace(/\/([^/?]+)(\?|$)/, '/$1_jogo$2'), name = new URL(url).pathname.slice(1);
const S = path.join(__dirname, '..'), read = f => fs.readFileSync(path.join(S, f), 'utf8');
let db, c2, ana, bia, caio, dora;
const { list: L, byId } = require('./banco.js'), { perguntas, jogo } = require('../gera-jogo.js');
// Tempo e peso de cada pergunta, contados aqui de novo para conferir os do banco.
const secs = x => { const b = { facil: 20, media: 15, dificil: 12 }[x.level] + Math.min(20, Math.ceil(Math.max(0, [...x.q, ...x.options.join('')].length - 120) / 18)); return ['pistas', 'foto'].includes(x.kind) ? Math.max(20, b) : b; };
const mult = x => ({ facil: 1, media: 1.5, dificil: 2 })[x.level], near = (a, b, d, m) => assert.ok(Math.abs(a - b) <= d, `${m || ''} ${a} x ${b}`);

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
  for (const q of [read('test/stubs.sql'), read('schema.sql'), perguntas(L), read('jogo.sql'), read('schema.sql')]) await db.query(q); // rodar de novo não pode quebrar
  [ana, bia, caio, dora] = [await signup('Ana'), await signup('Bia'), await signup('Caio'), await signup('Dora')];
});
test.after(async () => { await db.end(); await c2.end(); });

const git = cmd => execSync('git ' + cmd, { cwd: path.join(S, '..'), encoding: 'utf8', maxBuffer: 1 << 26 });
test('jogo.sql em dia, sem perguntas e sem desligar nenhuma; carregar de novo não duplica', async () => {
  const t = read('jogo.sql'); assert.strictEqual(t, jogo(), 'rode: node supabase/gera-jogo.js'); assert.ok(!/into public\.game_questions|active = false/.test(t));
  await db.query("insert into game_questions(id, kind, level, q, options, answer, active) values ('abcd-9999', 'abcd', 'facil', 'De outra carga', '[\"a\",\"b\"]', 0, true)"); await db.query(perguntas(L));
  assert.strictEqual((await one("select active from game_questions where id = 'abcd-9999'")).active, true); await db.query("delete from game_questions where id = 'abcd-9999'");
  const l = (await db.query('select * from game_questions where active')).rows; assert.strictEqual(l.length, L.length);
  for (const q of l) { const x = byId.get(q.id); assert.deepStrictEqual([q.kind, q.topic, q.sem, q.q, q.options, q.answer, q.explain, q.img], [x.kind, x.topic || '', x.sem || null, x.q, x.options, x.answer, x.explain, x.img || '']); if (x.img) assert.ok(fs.existsSync(path.join(S, '..', x.img)), x.img); }
});
// O repositório é público. Com BANCO=/caminho/perguntas.json (as verdadeiras), procura cada pergunta e explicação em todos os arquivos.
test('nenhum arquivo do repositório traz pergunta ou explicação do banco verdadeiro', { skip: !process.env.BANCO && 'só com BANCO' }, () => {
  const plain = t => t.normalize('NFC').toLowerCase().replace(/\\n|\s+/g, ' '), bad = [];
  // "Que estrutura é essa?" sozinha não entrega nada
  const need = L.flatMap(x => [...x.q.split('\n'), x.explain].map(t => [x.id, plain(t).trim()]).filter(t => t[1].length > 11 && t[1] !== 'que estrutura é essa?'));
  for (const f of new Set(git('ls-files -co --exclude-standard').split('\n').filter(Boolean))) {
    const p = path.join(S, '..', f); if (!fs.existsSync(p) || /\.(webp|png|ico|jpg|woff2?)$/.test(f)) continue; const t = plain(fs.readFileSync(p, 'utf8'));
    for (const [id, q] of need) if (t.includes(q)) bad.push(f + ' ' + id);
  }
  assert.deepStrictEqual(bad, []);
});

test('tabelas e funções internas fechadas para o app', async () => {
  for (const t of ['game_questions', 'game_rounds', 'game_players', 'game_answers', 'game_stats', 'game_weeks', 'game_seen', 'quiz_draws']) {
    await db.query('begin'); await db.query('set local role authenticated'); await rejects(db.query('select * from public.' + t), /permission denied/); await db.query('rollback');
  }
  await rejects(as(ana, '_game_finish', 1, ana, false), /permission denied/); await rejects(as(null, 'game_home'), /Entre na sua conta/);
});

test('rodada sozinho: sem gabarito antes, relógio do banco, repetir não muda nada', async () => {
  let s = await as(ana, 'game_solo', 'Coração'); const id = s.id;
  assert.strictEqual(s.n, 10); assert.ok(!s.q); assert.ok(s.starts_in > 2500); assert.strictEqual((await as(ana, 'game_solo', 'Coração')).id, id, 'dois toques, uma rodada');
  assert.ok(!(await as(ana, 'game_next', id, 0)).q, 'antes da contagem não entrega'); await begin(id);
  s = await as(ana, 'game_next', id, 0); const T = secs(byId.get((await R(id)).qs[0].id)) * 1000; assert.strictEqual(s.q.total, T); assert.ok(s.q.left > T - 500); assert.ok(!/explain|right|"answer"/.test(JSON.stringify(s))); const text = s.q.text;
  await db.query('update game_players set asked_at = asked_at - 8000 where round_id = $1', [id]);
  for (const f of [as(ana, 'game_next', id, 0), as(ana, 'game_state', id)]) { const x = await f; assert.strictEqual(x.q.text, text); assert.ok(x.q.left < T - 7900, 'recarregar não volta o relógio'); }
  const ok = await right(id, 0); await rejects(as(ana, 'game_answer', id, 0, 9), /inválida/);
  s = await as(ana, 'game_answer', id, 0, ok); assert.ok(s.res.ok); assert.strictEqual(s.res.right, ok); assert.ok(s.res.explain); near(s.points, 1000 - 500 * 7500 / (T - 500), 15);
  const again = await as(ana, 'game_answer', id, 0, (ok + 1) % 2); assert.strictEqual(again.points, s.points); assert.strictEqual(again.res.opt, ok, 'a primeira vale'); assert.strictEqual(again.pos, 1);
  assert.strictEqual((await as(ana, 'game_answer', id, 1, 0)).pos, 1, 'não responde o que não foi entregue');
  await rejects(as(bia, 'game_state', id), /não encontrada/); await rejects(as(bia, 'game_answer', id, 1, 0), /não encontrada/);
  // tempo esgotado: conta como erro e zera a sequência
  await as(ana, 'game_next', id, 1); await db.query('update game_players set asked_at = asked_at - 60000 where round_id = $1', [id]);
  s = await as(ana, 'game_answer', id, 1, await right(id, 1)); assert.strictEqual(s.res.ok, false); assert.strictEqual(s.res.opt, null); assert.strictEqual(s.combo, 0); assert.strictEqual(s.pos, 2);
  s = await play(ana, id, 10); assert.ok(s.done); assert.strictEqual(s.hits, 9); assert.strictEqual(s.best, 8); assert.strictEqual(s.review.length, 10);
  assert.strictEqual(s.xp, Math.round(s.points / 100) + 10); assert.strictEqual(s.stats.xp, s.xp); assert.strictEqual(s.stats.streak, 1);
  assert.deepStrictEqual([...s.medals].sort(), ['combo5', 'estreia', 'raio']);
  const xp = s.xp; assert.strictEqual((await as(ana, 'game_answer', id, 9, 0)).stats.xp, xp, 'repetir a última não soma de novo');
});

test('pontos: de 1000 a 500 pela rapidez, mais 100 por acerto seguido até 500, vezes o nível', async () => {
  const s0 = await as(bia, 'game_solo', ''); await begin(s0.id);
  let s = await play(bia, s0.id, 10); const qs = (await R(s0.id)).qs.map(x => byId.get(x.id)); s.review.forEach((x, i) => { assert.strictEqual(x.x, mult(qs[i])); near(x.points, mult(qs[i]) * (1000 + Math.min(i, 5) * 100), 4); });
  assert.ok(s.medals.includes('perfeita') && s.medals.includes('combo10')); assert.strictEqual(s.xp, Math.round(s.points / 100) + 30);
  await db.query('delete from game_seen where user_id = $1', [bia]); const s1 = await as(bia, 'game_solo', 'Tecido muscular'); assert.strictEqual(s1.n, 8); await begin(s1.id); { const x = byId.get((await R(s1.id)).qs[0].id); s = await play(bia, s1.id, 1, 1, secs(x) * 1000 - 10); near(s.points, 500 * mult(x), 2); }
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
  let [s, l] = await round('', 'dificil'); assert.strictEqual(l.length, 20); assert.ok(l.every(q => lvl(q) === 'dificil')); assert.match(s.theme_name, /Difícil/);
  [, l] = await round('Cardiologia', 'facil'); assert.strictEqual(l.length, 10, 'completa até 10'); assert.strictEqual(l.filter(q => lvl(q) === 'facil').length, count(x => x.topic === 'Cardiologia' && x.level === 'facil'));
  // 3º semestre tem 32 perguntas e só 10 difíceis: três rodadas sem repetir nenhuma
  const ids = new Set(); for (let k = 0; k < 3; k++) { [s, l] = await round('sem:3', 'dificil'); l.forEach(q => ids.add(q.id)); await play(u, s.id, 0); } assert.strictEqual(ids.size, 30);
  // Coração tem 24: na terceira rodada, 4 inéditas e 6 da primeira (nunca da segunda)
  const c = []; for (let k = 0; k < 3; k++) { [s, l] = await round('Coração'); c.push(l.map(q => q.id)); await play(u, s.id, 0); } assert.strictEqual(c[2].filter(x => c[1].includes(x)).length, 0); assert.strictEqual(c[2].filter(x => c[0].includes(x)).length, 6);
  const o = new Set(); for (let k = 0; k < 5; k++) { [s, l] = await round('Tecido muscular', 'xyz'); assert.strictEqual(s.level, ''); o.add(l.map(q => q.id).join()); } assert.ok(o.size > 2);
  for (const [v, n] of [['facil', 10], ['media', 15], ['dificil', 20]]) { [s, l] = await round('Farmacologia', v); const c = count(x => x.topic === 'Farmacologia' && x.level === v); if (c >= 10) assert.deepStrictEqual([l.length, l.every(q => lvl(q) === v), s.mixed], [Math.min(n, c), true, false]); }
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


// ---------- Preservar as perguntas ----------
const seen = async u => (await db.query('select qid from game_seen where user_id = $1', [u])).rows.map(x => x.qid).sort();
const rnd = (async (u, ...a) => { await db.query('update game_rounds set created_at = created_at - 5000 where owner_id = $1', [u]); const s = await as(u, 'game_solo', ...a); await begin(s.id); return [s, (await R(s.id)).qs.map(q => q.id)]; });
// Nada na resposta de uma função pode dizer qual é a certa antes da hora.
const clean = (o, id, m) => { const t = JSON.stringify(o); assert.ok(!/"(right|answer|correct|explain)":(?!"")/.test(t), m + t.slice(0, 300)); if (id) assert.ok(!t.includes(JSON.stringify(byId.get(id).explain).slice(1, -1)), m); };

test('abandonar gasta só a pergunta entregue; descanso de 30 dias; rodada curta; aviso quando repete', async () => {
  const u = await signup('Descanso'); let [s, l] = await rnd(u, 'Coração'); await play(u, s.id, 0, 2); await as(u, 'game_next', s.id, 2); await as(u, 'game_quit', s.id);
  assert.deepStrictEqual(await seen(u), l.slice(0, 3).sort());
  let [s2, l2] = await rnd(u, 'Coração'); assert.ok(l2.every(q => !l.slice(0, 3).includes(q))); assert.strictEqual(s2.repeats, false);
  // sobram 7 descansadas: rodada de 7, sem repetir. Sobram 4: completa até 10 com as mais antigas e avisa.
  const all = L.filter(x => x.topic === 'Coração').map(x => x.id), rest = async n => { await db.query('delete from game_seen where user_id = $1', [u]); await db.query('insert into game_seen select $1, q, _now() - 86400000::bigint * (1 + n) from unnest($2::text[]) with ordinality t(q, n) where n <= $3', [u, all, all.length - n]); };
  await rest(7); [s, l] = await rnd(u, 'Coração'); assert.deepStrictEqual([s.n, s.repeats, [...l].sort()], [7, false, all.slice(-7).sort()]);
  await rest(4); [s, l] = await rnd(u, 'Coração'); assert.deepStrictEqual([s.n, s.repeats], [10, true]); assert.ok(all.slice(-4).every(q => l.includes(q))); assert.ok(!l.includes(all[0]));
  assert.ok(!('seen' in s) && !JSON.stringify(s).includes(l[0]), 'não diz quais'); const t = (await as(u, 'game_home')).themes.find(x => x.k === 'Coração'); assert.deepStrictEqual([t.r, t.lr.facil + t.lr.media + t.lr.dificil], [4, 4]);
  await db.query('update game_seen set at = at - 2592000000 where user_id = $1', [u]); [s] = await rnd(u, 'Coração'); assert.deepStrictEqual([s.n, s.repeats], [10, false], 'passados 30 dias, voltam');
  // no duelo vale o que qualquer um dos dois viu
  const v = await signup('Descansado'); await rest(all.length); await db.query('insert into game_seen select $1, q, _now() from unnest($2::text[]) q', [v, all.slice(0, 10)]);
  const d = await as(u, 'game_challenge', v, 'Coração'); assert.ok((await R(d.id)).qs.every(q => !all.slice(0, 10).includes(q.id)));
});

test('sorteio para publicar: mesma pergunta ao reabrir, 3 trocas, 3 de graça depois de publicar, sem resposta', async () => {
  const u = await signup('Autora'), w = await signup('Leitor'), D = (...a) => as(u, 'quiz_draw', ...a), pub = (ref, x = {}) => as(u, 'create_post', { type: 'quiz', text: '', options: [], quiz: { kind: 'abcd', ref, hours: 6 }, ...x });
  let d = await D(); assert.deepStrictEqual([d.item, d.free, d.swaps], [null, true, 3], 'olhar não sorteia'); assert.strictEqual(d.bank.reduce((n, x) => n + x[4], 0), L.length);
  d = await D('Coração', 'facil', 'abcd', 'nova'); const a = d.item, x = byId.get(a.ref); assert.deepStrictEqual([x.topic, x.level, x.kind, d.swaps], ['Coração', 'facil', 'abcd', 3]); clean(d, a.ref);
  for (const q of [['', '', '', ''], ['Farmacologia', '', '', ''], ['', '', '', 'nova'], ['', '', '', 'abcd-0000']]) { const y = await D(...q); assert.deepStrictEqual([y.item.ref, y.swaps], [a.ref, 3], 'reabrir ou só mudar o filtro não gasta'); }
  const [p1, p2] = await Promise.all([D('Farmacologia', '', '', a.ref), on(c2, u, 'quiz_draw', 'Farmacologia', '', '', a.ref)]); assert.strictEqual(p1.item.ref, p2.item.ref); assert.strictEqual(byId.get(p1.item.ref).topic, 'Farmacologia'); assert.strictEqual((await D()).swaps, 2, 'dois toques, uma troca');
  await rejects(D('Coração', 'media', 'foto', p1.item.ref), /outra pergunta com este filtro/); assert.strictEqual((await D()).swaps, 2);
  d = p1; for (let i = 0; i < 2; i++) d = await D('', '', 'abcd', d.item.ref); assert.strictEqual(d.swaps, 0); await rejects(D('', '', '', d.item.ref), /3 trocas/);
  assert.strictEqual((await seen(u)).length, 4);
  // publicar: só a sorteada para ela, com o texto do banco
  await rejects(pub(a.ref), /não está mais sorteada/); await rejects(as(w, 'create_post', { type: 'quiz', options: [], quiz: { kind: 'abcd', ref: d.item.ref } }), /não está mais sorteada/);
  const p = await pub(d.item.ref, { text: 'texto trocado', quiz: { kind: 'vf', level: 'facil', explain: 'inventada', ref: d.item.ref, hours: 6 } }), b = byId.get(d.item.ref);
  assert.deepStrictEqual([p.text, p.quiz.level, p.quiz.kind, p.quiz.options.map(o => o.label), p.quiz.done], [b.q, b.level, b.kind, b.options, false]); clean(p, b.id);
  // quem publicou não vê a resposta em lugar nenhum enquanto vale, nem votando, denunciando ou moderando
  await rejects(as(u, 'vote', p.id, p.quiz.options[0].id), /não responde o próprio/);
  await db.query("update profiles set role = 'admin' where id = $1", [u]).catch(() => {}); await as(w, 'report_post', p.id, 'Outro motivo');
  for (const f of [['get_post', p.id], ['quiz_list', 'mine', null], ['quiz_list', 'open', null], ['feed', null], ['profile', u], ['admin_reports']]) { let o = null; try { o = await as(u, ...f); } catch (e) { if (!/does not exist|Apenas/.test(e.message)) throw e; } if (o) clean(Array.isArray(o) ? o.filter(y => (y.post || y).id === p.id) : o.posts ? o.posts.filter(y => y.id === p.id) : o, b.id, f[0]); }
  clean(await as(w, 'get_post', p.id), b.id); assert.ok((await seen(w)).length === 0); await as(w, 'vote', p.id, p.quiz.options[0].id); assert.deepStrictEqual(await seen(w), [b.id], 'respondida na Comunidade também descansa');
  // depois de publicar: mais 3 no dia, e acabou
  d = await D(); assert.deepStrictEqual([d.item, d.free, d.swaps], [null, true, 0]);
  for (let i = 0; i < 3; i++) { d = await D('', '', 'abcd', 'nova'); assert.ok(d.item); assert.notStrictEqual(d.item.ref, b.id); await pub(d.item.ref); }
  d = await D(); assert.deepStrictEqual([d.item, d.free, d.swaps], [null, false, 0]); await rejects(D('', '', '', 'nova'), /3 trocas/);
  await db.query('update quiz_draws set day = day - 1 where user_id = $1', [u]); d = await D('', '', '', 'nova'); assert.ok(d.item); assert.strictEqual(d.swaps, 3, 'dia novo');
  // apagar não mostra; quando o tempo acaba, mostra
  await as(u, 'delete_post', p.id); await rejects(as(u, 'get_post', p.id), /removida/); const q = (await as(u, 'quiz_list', 'mine', null)).posts; assert.ok(q.every(y => y.id !== p.id));
  await db.query('update posts set quiz_ends_at = 1 where user_id = $1', [u]); const e = await as(u, 'get_post', q[0].id); assert.ok(e.quiz.done && e.quiz.options.some(o => o.correct) && e.quiz.explain);
});

test('foto do banco exige a imagem; outra pessoa publicou a mesma: troca sem gastar; app antigo publica sem ganhar nada', async () => {
  const u = await signup('Foto'), v = await signup('Antigo'); let d = await as(u, 'quiz_draw', '', '', 'foto', 'nova'); const g = { type: 'quiz', options: [], quiz: { kind: 'foto', ref: d.item.ref } }; assert.match(d.item.img, /^quiz\//);
  await rejects(as(u, 'create_post', g), /foto/); assert.strictEqual((await as(u, 'quiz_draw')).item.ref, d.item.ref); assert.strictEqual((await as(u, 'create_post', { ...g, file: { path: 'z.webp', name: 'z.webp', size: 1, mime: 'image/webp' } })).file.name, 'quiz.webp');
  await db.query('update quiz_draws set qid = $2 where user_id = $1', [u, d.item.ref]); assert.deepStrictEqual((({ item, free, swaps }) => [item, free, swaps])(await as(u, 'quiz_draw')), [null, true, 3]);
  const x = L.find(y => y.kind === 'abcd'), o = await as(v, 'create_post', { type: 'quiz', text: x.q, options: x.options, quiz: { kind: 'abcd', level: x.level, answer: (x.answer + 1) % 4, explain: '', ref: x.id, hours: 24 } });
  assert.strictEqual(o.quiz.options.findIndex(y => y.correct), (x.answer + 1) % 4, 'vale o que a pessoa mandou, não o banco'); assert.strictEqual((await one('select quiz_ref r from posts where id = $1', [o.id])).r, ''); assert.ok(Array.isArray(await as(v, 'quiz_used')));
});

test('relógio de cada nível: o banco recusa depois do tempo dela, e o prazo do duelo acompanha', async () => {
  const u = await signup('Relogio'), [s, l] = await rnd(u, 'Farmacologia', 'dificil');
  for (const [i, late] of [[0, 1600], [1, 1000]]) { // 1,5 s de folga para a internet
    const T = secs(byId.get(l[i])) * 1000, n = await as(u, 'game_next', s.id, i); assert.deepStrictEqual([n.q.total, n.q.x], [T, 2]); await db.query('update game_players set asked_at = asked_at - $2::int where round_id = $1', [s.id, T + late]);
    const a = await as(u, 'game_answer', s.id, i, await right(s.id, i)); assert.strictEqual(a.res.ok, late < 1500); if (a.res.ok) assert.strictEqual(a.points, 1000);
  }
  for (const x of L) { const { t } = await one('select _game_secs(q.*) t from game_questions q where id = $1', [x.id]); assert.strictEqual(t, secs(x), x.id); }
  const v = await signup('Relogia'), d = await as(u, 'game_challenge', v, 'Farmacologia', 'dificil'); await as(u, 'game_state', d.id); await as(v, 'game_go', d.id); const p = await P(d.id, v);
  assert.strictEqual(p.limit_at - p.starts_at, (await R(d.id)).qs.reduce((n, q) => n + secs(byId.get(q.id)) * 1000 + 25000, 0));
});

test('Desafio Mestre: abre no nível 4, sem fáceis, acaba no 3º erro, 3 por dia, marca e medalha', async () => {
  const u = await signup('Mestra'); await rejects(as(u, 'game_master'), /nível 4/); await as(u, 'game_home'); await db.query('insert into game_stats(user_id, xp) values ($1, 599) on conflict (user_id) do update set xp = 599', [u]); await rejects(as(u, 'game_master'), /nível 4/); await db.query('update game_stats set xp = 600 where user_id = $1', [u]);
  let s = await as(u, 'game_master'); assert.strictEqual((await as(u, 'game_master')).id, s.id, 'dois toques, uma tentativa'); await begin(s.id);
  const l = (await R(s.id)).qs.map(q => byId.get(q.id).level); assert.deepStrictEqual([s.n, l.filter(x => x === 'facil').length, s.lives, s.mixed, s.theme_name], [30, 0, 3, false, 'Desafio Mestre']); assert.deepStrictEqual(l, [...l].sort().reverse(), 'médias antes das difíceis');
  s = await play(u, s.id, 15, 17); assert.deepStrictEqual([s.done, s.lives, s.hits], [false, 1, 15]); s = await play(u, s.id, 0, 18);
  assert.deepStrictEqual([s.done, s.status, s.lives, s.pos, s.stats.master], [true, 'done', 0, 18, 15]); assert.ok(s.medals.includes('mestre')); assert.strictEqual(s.xp, Math.round(s.points / 100) + 10); assert.strictEqual((await seen(u)).length, 18, 'só as entregues'); assert.strictEqual(s.review.length, 18);
  const old = () => db.query('update game_rounds set created_at = created_at - 4000 where owner_id = $1', [u]);
  await old(); s = await as(u, 'game_master'); await begin(s.id); s = await play(u, s.id, 2, 5); assert.deepStrictEqual([s.done, s.stats.master], [true, 15], 'a marca não baixa'); assert.strictEqual((await as(u, 'game_home')).master.left, 1);
  await old(); s = await as(u, 'game_master'); await as(u, 'game_quit', s.id); await old(); await rejects(as(u, 'game_master'), /3 tentativas/); assert.strictEqual((await as(u, 'game_home')).master.left, 0);
  await db.query('update game_rounds set created_at = created_at - 86400000 where owner_id = $1', [u]); await as(u, 'game_master'); assert.strictEqual((await as(u, 'game_solo', '', 'mestre')).level, '', 'não entra pela porta dos fundos');
  // com quase tudo visto, completa até 15 e avisa
  await db.query("insert into game_seen select $1, id, _now() - 1000 from game_questions on conflict do nothing", [u]); await old(); s = await as(u, 'game_master'); assert.deepStrictEqual([s.n, s.repeats], [15, true]);
});

test('atualizar o banco com partidas em andamento', async () => {
  const old = path.join(S, '..'); let main; try { main = execSync('git show origin/main:supabase/schema.sql', { cwd: old, encoding: 'utf8', maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'ignore'] }); } catch { return; }
  const n = name + '_v1', a = new Client({ connectionString: base }); await a.connect(); await a.query(`drop database if exists "${n}"`); await a.query(`create database "${n}"`);
  const c = new Client({ connectionString: url.replace('/' + name, '/' + n) }), keep = db; await c.connect(); db = c;
  try {
    for (const q of [read('test/stubs.sql'), main, perguntas(L)]) await c.query(q);
    const u = await signup('Vera'), v = await signup('Vitor'), s = await as(u, 'game_solo', 'Coração'), d = await as(u, 'game_challenge', v, ''); await as(u, 'game_peek', d.id); await as(v, 'game_go', d.id); await begin(s.id); await begin(d.id);
    await play(u, s.id, 2, 2); await as(u, 'game_next', s.id, 2); await play(u, d.id, 10); const x = L[0], post = await as(u, 'create_post', { type: 'quiz', text: x.q, options: x.options, quiz: { kind: x.kind, answer: x.answer, explain: x.explain, ref: x.id } }); await as(v, 'vote', post.id, post.quiz.options[0].id);
    for (let i = 0; i < 2; i++) await c.query(read('jogo.sql'));
    let e = await as(u, 'game_state', s.id); assert.ok(e.q.left > 15000 && e.q.total === 20000, 'a pergunta que já estava na tela continua com 20 s'); e = await play(u, s.id, 10); assert.ok(e.done && e.hits === 10); e = await play(v, d.id, 0); assert.strictEqual(e.status, 'done');
    const l = await seen(v); assert.ok(l.includes(x.id)); assert.ok((await seen(u)).length >= 12); clean(await as(u, 'get_post', post.id), x.id); assert.ok((await as(u, 'game_solo', 'Coração')).n >= 5);
  } finally { db = keep; await c.end(); await a.query(`drop database if exists "${n}"`); await a.end(); }
});
