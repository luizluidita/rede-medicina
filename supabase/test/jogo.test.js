'use strict';
// Regras do jogo de quiz (rodada sozinho, duelo, XP, ligas). Usa um banco próprio, criado ao lado do TEST_DB.
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path'), { execSync } = require('node:child_process');
const { Client } = require('pg');
const base = process.env.TEST_DB || 'postgres://postgres:postgres@localhost/mtest', url = base.replace(/\/([^/?]+)(\?|$)/, '/$1_jogo$2'), name = new URL(url).pathname.slice(1);
const S = path.join(__dirname, '..'), read = f => fs.readFileSync(path.join(S, f), 'utf8');
let db, c2, ana, bia, caio, dora;
const { list: L, byId } = require('./banco.js'), { perguntas, jogo } = require('../gera-jogo.js');
// Tempo e peso de cada pergunta, contados aqui de novo para conferir os do banco.
const secs = x => Math.min(45, Math.max(['pistas', 'foto'].includes(x.kind) ? 20 : 12, Math.ceil((x.q + ' ' + x.options.join(' ')).trim().split(/\s+/).length / 3 + { facil: 15, media: 12, dificil: 10 }[x.level])));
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
  let s = await as(uid, 'game_state', id); const log = [];
  for (let i = s.pos; i < Math.min(s.n, n); i++) {
    s = await as(uid, 'game_next', id, i); const ok = await right(id, i);
    if (age) await db.query('update game_players set asked_at = asked_at - $3::int where round_id = $1 and user_id = $2', [id, uid, age]);
    s = await as(uid, 'game_answer', id, i, i < hits ? ok : (ok + 1) % s.q.options.length); s.log = log; log.push(s.res);
  }
  return s;
}
test.before(async () => {
  const a = new Client({ connectionString: base }); await a.connect();
  await a.query(`drop database if exists "${name}"`); await a.query(`create database "${name}"`); await a.end();
  db = new Client({ connectionString: url }); await db.connect(); c2 = new Client({ connectionString: url }); await c2.connect();
  for (const q of [read('test/stubs.sql'), read('schema.sql'), perguntas(L), read('jogo.sql'), read('schema.sql')]) await db.query(q); // rodar de novo não pode quebrar
  // Estes testes jogam muitas rodadas no mesmo dia: toda carteira nasce cheia. Os das rodadas e fichas usam poor().
  await db.query("create function fat() returns trigger language plpgsql as $$ begin new.bonus := 1000; new.fichas := 1000; return new; end $$; create trigger fat before insert on game_wallets for each row execute function fat()");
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
  for (const t of ['game_questions', 'game_rounds', 'game_players', 'game_answers', 'game_stats', 'game_weeks', 'game_seen', 'quiz_draws', 'game_qstats', 'game_level_check', 'game_wallets', 'game_chests']) {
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
  s = await play(ana, id, 10); assert.ok(s.done); assert.strictEqual(s.hits, 9); assert.strictEqual(s.best, 8); assert.deepStrictEqual(s.review, [], 'sem gabarito no fim');
  assert.strictEqual(s.xp, Math.min(150, Math.round(s.points / 100) + 10)); assert.strictEqual(s.stats.xp, s.xp); assert.strictEqual(s.stats.streak, 1);
  assert.deepStrictEqual([...s.medals].sort(), ['combo5', 'estreia', 'raio']);
  const xp = s.xp; assert.strictEqual((await as(ana, 'game_answer', id, 9, 0)).stats.xp, xp, 'repetir a última não soma de novo');
});

test('pontos: de 1000 a 500 pela rapidez, mais 100 por acerto seguido até 500, vezes o nível', async () => {
  const s0 = await as(bia, 'game_solo', ''); await begin(s0.id);
  let s = await play(bia, s0.id, 10); const qs = (await R(s0.id)).qs.map(x => byId.get(x.id)); s.log.forEach((x, i) => { assert.strictEqual(x.x, mult(qs[i])); near(x.points, mult(qs[i]) * (1000 + Math.min(i, 5) * 100), 4); });
  assert.ok(s.medals.includes('perfeita') && s.medals.includes('combo10')); assert.strictEqual(s.xp, Math.min(150, Math.round(s.points / 100) + 30));
  await db.query('delete from game_seen where user_id = $1', [bia]); const s1 = await as(bia, 'game_solo', 'Tecido muscular'); assert.strictEqual(s1.n, Math.min(10, count('Tecido muscular', 'facil', 'media') + Math.min(3, count('Tecido muscular', 'dificil')))); await begin(s1.id); { const x = byId.get((await R(s1.id)).qs[0].id); s = await play(bia, s1.id, 1, 1, secs(x) * 1000 - 10); near(s.points, 500 * mult(x), 2); }
  // abrir outra encerra a primeira, sem XP
  const before = (await as(bia, 'game_home')).me.xp; await db.query('update game_rounds set created_at = created_at - 5000'); await as(bia, 'game_solo', ''); assert.strictEqual((await as(bia, 'game_home')).me.xp, before);
  assert.strictEqual((await one('select status from game_rounds where id = $1', [s1.id])).status, 'quit'); await rejects(as(bia, 'game_solo', 'Não existe'), /poucas perguntas/);
});

test('sorteio: não repete enquanto houver inéditas; verdadeiro ou falso mantém a ordem', async () => {
  const ids = new Set(); let n = 0;
  for (let k = 0; k < 2; k++) { const s = await as(caio, 'game_solo', 'Farmacologia'); await begin(s.id); await play(caio, s.id, 0); n += s.n; assert.strictEqual(s.repeats, false); (await R(s.id)).qs.forEach(q => ids.add(q.id)); }
  assert.strictEqual(ids.size, n);
  for (const { qs } of (await db.query('select qs from game_rounds')).rows) for (const q of qs) if (byId.get(q.id).kind === 'vf') assert.deepStrictEqual(q.ord, [0, 1]);
  assert.strictEqual((await as(caio, 'game_home')).me.xp, 0, 'rodada sem acerto não dá XP');
});

const LVS = ['facil', 'media', 'dificil'], lvl = q => byId.get(q.id || q).level, count = (t, ...v) => L.filter(x => (t.startsWith('sem:') ? 'sem:' + x.sem === t : t.startsWith('fase:') ? !!x.sem && (x.sem <= 5 ? 'fase:base' : 'fase:clin') === t : !t || x.topic === t) && (!v.length || v.includes(x.level))).length;
test('sorteio por nível: tamanho por tema, difíceis reservadas, ordem muda, a tela recebe o plano certo', async () => {
  const u = await signup('Nivel'), round = async (...a) => { await db.query('delete from game_seen where user_id = $1', [u]); await db.query('update game_rounds set created_at = created_at - 5000'); const h = (await as(u, 'game_home')).themes.find(x => x.k === a[0]), p = h.plan[a[1]] || h.plan[''], s = await as(u, 'game_solo', ...a); await begin(s.id); const { qs } = await R(s.id); assert.deepStrictEqual([p.n, p.rep], [qs.length, s.repeats], 'plano ' + a); if (LVS.includes(a[1])) assert.strictEqual(p.same, qs.filter(q => lvl(q) === a[1]).length); return [s, qs]; };
  for (const t of ['', 'fase:base', 'fase:clin', 'Farmacologia', 'Cardiologia', 'Tecido muscular', 'Coração']) for (const v of ['', ...LVS]) {
    const one = t && !t.startsWith('fase:'), size = one ? 10 : { facil: 10, media: 15, dificil: 20 }[v] || 10, own = v ? count(t, v) : 0, m = `${t} ${v}`, [s, l] = await round(t, v), n = k => l.filter(q => lvl(q) === k).length;
    if (!v) { assert.ok(n('dificil') <= 3, m); assert.strictEqual(l.length, Math.min(10, count(t, 'facil', 'media') + Math.min(3, count(t, 'dificil'))), m); }
    else if (v === 'dificil') { assert.strictEqual(n('facil'), 0, m); if (own >= 5) assert.deepStrictEqual([l.length, n(v)], [Math.min(size, own), l.length], m); else assert.deepStrictEqual([l.length, n(v)], [Math.min(10, own + count(t, 'media')), own], m); }
    else { assert.strictEqual(n('dificil'), 0, m); if (own >= 10) assert.deepStrictEqual([l.length, n(v)], [Math.min(size, own), l.length], m); else assert.deepStrictEqual([l.length, n(v)], [Math.min(10, count(t, 'facil', 'media')), own], m); }
    assert.strictEqual(s.mixed, !!v && n(v) < l.length, m); assert.strictEqual(new Set(l.map(q => q.id)).size, l.length);
  }
  const o = new Set(); for (let k = 0; k < 5; k++) { const [s, l] = await round('Tecido muscular', 'xyz'); assert.strictEqual(s.level, ''); o.add(l.map(q => q.id).join()); } assert.ok(o.size > 2);
  // Fácil gastou as fáceis e as médias: repete as mais antigas, nunca puxa difícil
  await db.query("insert into game_seen select $1, id, _now() - 1000 from game_questions where topic = 'Cardiologia' and level <> 'dificil' on conflict do nothing", [u]); await db.query('update game_rounds set created_at = created_at - 5000'); const s = await as(u, 'game_solo', 'Cardiologia', 'facil'); assert.strictEqual(s.repeats, true); assert.ok((await R(s.id)).qs.every(q => lvl(q) !== 'dificil'));
  const t = (await as(u, 'game_home')).themes, g = k => t.find(x => x.k === k); assert.strictEqual(g('').n, L.length); assert.deepStrictEqual(g('Cardiologia').lv, Object.fromEntries(LVS.map(v => [v, count('Cardiologia', v)])));
  assert.strictEqual(g('Variadas').n, L.filter(x => !x.topic).length); assert.deepStrictEqual(t.filter(x => /^(sem|fase):/.test(x.k)).map(x => [x.k, x.name, x.n]), [['fase:base', 'Início do curso', count('fase:base')], ['fase:clin', 'Clínico', count('fase:clin')]]);
  assert.ok((await as(u, 'game_solo', 'sem:4')).theme_name === '4º semestre', 'partida e revanche antigas, de um semestre só, continuam valendo');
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
  assert.strictEqual(a.xp, Math.min(150, Math.round(a.points / 100) + 30)); assert.deepStrictEqual([a.stats.wins, bb.stats.losses], [1, 1]);
  clean(bb, null, 'fim do duelo sem gabarito');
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

test('limites do convite: 3 abertos, conta suspensa, a si mesmo, sem termos', async () => {
  const l = []; for (let i = 0; i < 6; i++) l.push(await signup('Extra' + i)); const zed = await signup('Zed'), novo = await signup('Novo', {});
  for (const u of l.slice(0, 3)) await as(zed, 'game_challenge', u, ''); await rejects(as(zed, 'game_challenge', l[5], ''), /3 duelos abertos/);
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
  const s = await as(u, 'game_solo', 'Cardiologia', 'facil'), l = (await R(s.id)).qs.map(lv);
  assert.strictEqual(s.mixed, true); const n = l.filter(x => x === 'facil').length; assert.ok(n > 0 && n < 10); assert.ok(l.slice(0, n).every(x => x === 'facil'));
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
  const all = L.filter(x => x.topic === 'Coração' && x.level !== 'dificil').map(x => x.id), hard = L.filter(x => x.topic === 'Coração' && x.level === 'dificil').map(x => x.id), rest = async n => { await db.query('delete from game_seen where user_id = $1', [u]); await db.query('insert into game_seen select $1, q, _now() - 86400000::bigint * (1 + n) from unnest($2::text[]) with ordinality t(q, n) where n <= $3', [u, all, all.length - n]); await db.query('insert into game_seen select $1, q, _now() - 86400000 from unnest($2::text[]) q', [u, hard]); };
  await rest(7); [s, l] = await rnd(u, 'Coração'); assert.deepStrictEqual([s.n, s.repeats, [...l].sort()], [7, false, all.slice(-7).sort()]);
  await rest(4); [s, l] = await rnd(u, 'Coração'); assert.deepStrictEqual([s.n, s.repeats], [10, true]); assert.ok(all.slice(-4).every(q => l.includes(q))); assert.ok(!l.includes(all[0]));
  assert.ok(!('seen' in s) && !JSON.stringify(s).includes(l[0]), 'não diz quais'); const t = (await as(u, 'game_home')).themes.find(x => x.k === 'Coração'); assert.deepStrictEqual(t.plan[''], { n: 10, same: 10, rep: true });
  await db.query('update game_seen set at = at - 2592000000 where user_id = $1', [u]); [s] = await rnd(u, 'Coração'); assert.deepStrictEqual([s.n, s.repeats], [10, false], 'passados 30 dias, voltam');
  // no duelo vale o que qualquer um dos dois viu
  const v = await signup('Descansado'); await rest(all.length); await db.query('insert into game_seen select $1, q, _now() from unnest($2::text[]) q', [v, all.slice(0, 10)]);
  const d = await as(u, 'game_challenge', v, 'Coração'); assert.ok((await R(d.id)).qs.every(q => !all.slice(0, 10).includes(q.id)));
});

// Quiz do banco já publicado antes de 23/12: continua valendo até acabar.
async function bankPost(u, x, hours = 6) {
  const p = await as(u, 'create_post', { type: 'quiz', text: 'Pergunta provisória', options: x.options, quiz: { kind: 'abcd', level: x.level, answer: x.answer, explain: x.explain || 'porque sim', hours } });
  await db.query('update posts set quiz_ref = $2, text = $3 where id = $1', [p.id, x.id, x.q]); return p;
}

test('Comunidade só com pergunta escrita pela pessoa: nada de sorteio, código do banco ou cópia do jogo', async () => {
  const u = await signup('Autora'), x = L.find(y => y.kind === 'abcd' && y.q.length > 40), z = { kind: 'abcd', level: 'facil', answer: 0, explain: '', hours: 6 }, mk = (text, q = {}, o = ['a', 'b']) => as(u, 'create_post', { type: 'quiz', text, options: o, quiz: { ...z, ...q } });
  for (const a of [[], ['Coração', 'facil', 'abcd', 'nova'], ['', '', '', x.id]]) assert.deepStrictEqual(await as(u, 'quiz_draw', ...a), { swaps: 0, free: false, item: null, bank: [] });
  await rejects(as(u, 'create_post', { type: 'quiz', text: '', options: [], quiz: { kind: 'abcd', ref: x.id, hours: 6 } }), /só no jogo/); assert.strictEqual((await seen(u)).length, 0);
  await rejects(mk(x.q, {}, x.options), /é do jogo/); await rejects(mk('  ' + x.q.toUpperCase().replace(/ /g, '  ') + ' ?!'), /é do jogo/); await rejects(mk(x.q, { ref: x.id }, x.options), /é do jogo/);
  const p = await mk('Pergunta escrita por mim', { level: 'dificil', answer: 1 }); assert.deepStrictEqual([p.quiz.level, p.quiz.options.findIndex(o => o.correct)], ['dificil', 1]);
  const q = await mk('Outra pergunta minha', { ref: x.id }); assert.strictEqual((await one('select quiz_ref r from posts where id = $1', [q.id])).r, '');
});

test('quiz do banco já publicado: ninguém vê a resposta antes, responder descansa a pergunta, no fim mostra', async () => {
  const u = await signup('Autora'), w = await signup('Leitor'), b = L.find(y => y.kind === 'abcd' && y.level === 'dificil'), p = await bankPost(u, b);
  await rejects(as(u, 'vote', p.id, p.quiz.options[0].id), /não responde o próprio/);
  await db.query("update profiles set role = 'admin' where id = $1", [u]).catch(() => {}); await as(w, 'report_post', p.id, 'Outro motivo');
  for (const f of [['get_post', p.id], ['quiz_list', 'mine', null], ['quiz_list', 'open', null], ['feed', null], ['profile', u], ['admin_reports']]) { let o = null; try { o = await as(u, ...f); } catch (e) { if (!/does not exist|Apenas/.test(e.message)) throw e; } if (o) clean(Array.isArray(o) ? o.filter(y => (y.post || y).id === p.id) : o.posts ? o.posts.filter(y => y.id === p.id) : o, b.id, f[0]); }
  clean(await as(w, 'get_post', p.id), b.id); assert.ok((await seen(w)).length === 0); assert.ok((await as(w, 'vote', p.id, p.quiz.options[0].id)).quiz.my_vote); assert.deepStrictEqual(await seen(w), [b.id], 'respondida na Comunidade também descansa');
  await db.query('update posts set quiz_ends_at = 1 where id = $1', [p.id]); const e = await as(u, 'get_post', p.id); assert.ok(e.quiz.done && e.quiz.options.some(o => o.correct) && e.quiz.explain); assert.ok(Array.isArray(await as(w, 'quiz_used')));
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
  const l = (await R(s.id)).qs.map(q => byId.get(q.id).level); assert.deepStrictEqual([s.n, l.filter(x => x === 'facil').length, s.lives, s.mixed, s.theme_name], [30, 0, 3, false, 'Desafio Mestre']); assert.deepStrictEqual(l, [...l].sort().reverse(), 'médias antes das difíceis'); assert.strictEqual(l.filter(x => x === 'media').length, 5);
  s = await play(u, s.id, 15, 17); assert.deepStrictEqual([s.done, s.lives, s.hits], [false, 1, 15]); s = await play(u, s.id, 0, 18);
  assert.deepStrictEqual([s.done, s.status, s.lives, s.pos, s.stats.master], [true, 'done', 0, 18, 15]); assert.ok(s.medals.includes('mestre')); assert.strictEqual(s.xp, Math.min(500, Math.round(s.points / 100) + 10)); assert.ok(s.xp > 150, 'passa do limite da rodada normal'); assert.strictEqual((await seen(u)).length, 18, 'só as entregues'); 
  const old = () => db.query('update game_rounds set created_at = created_at - 4000 where owner_id = $1', [u]);
  await old(); s = await as(u, 'game_master'); await begin(s.id); s = await play(u, s.id, 2, 5); assert.deepStrictEqual([s.done, s.stats.master], [true, 15], 'a marca não baixa'); assert.strictEqual((await as(u, 'game_home')).master.left, 1);
  await old(); s = await as(u, 'game_master'); await as(u, 'game_quit', s.id); await old(); await rejects(as(u, 'game_master'), /3 tentativas/); assert.strictEqual((await as(u, 'game_home')).master.left, 0);
  await db.query('update game_rounds set created_at = created_at - 86400000 where owner_id = $1', [u]); await as(u, 'game_master'); assert.strictEqual((await as(u, 'game_solo', '', 'mestre')).level, '', 'não entra pela porta dos fundos');
  // com quase tudo visto, completa até 15 e avisa
  await db.query("insert into game_seen select $1, id, _now() - 86400000 from game_questions on conflict do nothing", [u]); await old(); s = await as(u, 'game_master'); assert.deepStrictEqual([s.n, s.repeats], [15, true]);
});

test('sequência no Mestre: x1, x1,5, x2, x2,5, x3 e volta ao x1 no erro; outros modos seguem com o bônus', async () => {
  const u = await signup('Sequente'); await as(u, 'game_home'); await db.query('insert into game_stats(user_id, xp) values ($1, 600) on conflict (user_id) do update set xp = 600', [u]);
  const id = (await as(u, 'game_master')).id; await begin(id); let s = await play(u, id, 6, 7); assert.strictEqual(s.streak, 1); s = await play(u, id, 99, 9); assert.strictEqual(s.streak, 1.5);
  const rows = (await db.query('select a.*, q.level, p.total_ms from game_answers a join game_questions q on q.id = a.qid join game_players p using (round_id, user_id) where a.round_id = $1 order by a.pos', [id])).rows, by = [1, 1.5, 2, 2.5, 3, 3, 0, 1, 1.5];
  rows.forEach((a, i) => { const lv = { media: 1.5, dificil: 2 }[a.level]; if (!by[i]) return assert.strictEqual(a.points, 0); assert.ok(a.points <= 1000 * lv * by[i] && a.points > 900 * lv * by[i], `${i}: ${a.points}`); });
  const n = await as(u, 'game_solo', ''); await begin(n.id); s = await play(u, n.id, 3, 3); assert.strictEqual(s.streak, null);
});

test('coroa de Mestre: 15 acertos, só na semana, sem rodada comprada', async () => {
  const u = await signup('Coroada'), wk = (await one('select _game_week()::text w')).w; await as(u, 'game_home'); await db.query('insert into game_stats(user_id, xp) values ($1, 600) on conflict (user_id) do update set xp = 600', [u]);
  const mine = async () => (await as(u, 'game_home')).rank.find(x => x.me).crown, go = async n => { await db.query('update game_rounds set created_at = created_at - 86400000 where owner_id = $1', [u]); const s = await as(u, 'game_master'); await begin(s.id); return play(u, s.id, n, n + 3); };
  await go(14); assert.strictEqual(await mine(), false); const s = await go(15); assert.strictEqual(await mine(), true); assert.ok(s.xp > 150 && s.xp <= 500);
  await db.query("update game_rounds set paid = 'bought' where id = $1", [s.id]); assert.strictEqual(await mine(), false, 'comprada não vale'); await db.query("update game_rounds set paid = 'bonus' where id = $1", [s.id]);
  assert.strictEqual((await one('select _game_crown($1, $2::date + 7) c', [u, wk])).c, false, 'na semana seguinte some');
  const v = await signup('Semcoroa'), n = await as(v, 'game_solo', ''); await begin(n.id); await play(v, n.id, 10); assert.strictEqual((await as(v, 'game_home')).rank.find(x => x.me).crown, false);
});

test('atualizar o banco com partidas em andamento', async () => {
  const old = path.join(S, '..'); let main; try { main = execSync('git show origin/main:supabase/schema.sql', { cwd: old, encoding: 'utf8', maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'ignore'] }); } catch { return; }
  const n = name + '_v1', a = new Client({ connectionString: base }); await a.connect(); await a.query(`drop database if exists "${n}"`); await a.query(`create database "${n}"`);
  const c = new Client({ connectionString: url.replace('/' + name, '/' + n) }), keep = db; await c.connect(); db = c;
  try {
    for (const q of [read('test/stubs.sql'), main, perguntas(L)]) await c.query(q);
    const u = await signup('Vera'), v = await signup('Vitor'), s = await as(u, 'game_solo', 'Coração'), d = await as(u, 'game_challenge', v, ''); await as(u, 'game_peek', d.id); await as(v, 'game_go', d.id); await begin(s.id); await begin(d.id);
    await play(u, s.id, 2, 2); const was = (await as(u, 'game_next', s.id, 2)).q; await play(u, d.id, 10); const x = L[0], post = await bankPost(u, x); await as(v, 'vote', post.id, post.quiz.options[0].id);
    for (let i = 0; i < 2; i++) await c.query(read('jogo.sql'));
    let e = await as(u, 'game_state', s.id); assert.ok(e.q.left > was.left - 8000 && e.q.total === was.total && e.q.text === was.text, 'a pergunta que já estava na tela continua igual'); e = await play(u, s.id, 10); assert.ok(e.done && e.hits === 10); e = await play(v, d.id, 0); assert.strictEqual(e.status, 'done');
    const l = await seen(v); assert.ok(l.includes(x.id)); assert.ok((await seen(u)).length >= 12); clean(await as(u, 'get_post', post.id), x.id); assert.ok((await as(u, 'game_solo', 'Coração')).n >= 5);
    const w = (await as(v, 'game_home')).wallet; assert.deepStrictEqual([w.of, w.left, w.fichas, w.chests, w.bonus], [3, 3, 2, [], 0], 'quem já jogava começa com 1 ficha e as rodadas do dia; o duelo antigo terminado agora deu a da partida');
  } finally { db = keep; await c.end(); await a.query(`drop database if exists "${n}"`); await a.end(); }
});

test('sem gabarito: a certa só da última respondida, e só por alguns minutos', async () => {
  const u = await signup('Colhe'), [s] = await rnd(u, ''); await play(u, s.id, 9, 4); const res = async i => (await as(u, 'game_answer', s.id, i, 0)).res;
  assert.ok((await res(3)).explain, 'reenvio da última funciona'); for (const i of [0, 1, 2, 4, 5]) assert.strictEqual(await res(i), null); await db.query('update game_answers set at = at - 601000 where user_id = $1', [u]); assert.strictEqual(await res(3), null);
  await as(u, 'game_next', s.id, 4); await db.query('update game_answers set at = _now() where user_id = $1', [u]); assert.strictEqual(await res(3), null, 'com outra na tela, não'); await play(u, s.id, 9);
  for (const f of [['game_state', s.id], ['game_next', s.id, 0], ['game_peek', s.id], ['game_home']]) clean(await as(u, ...f), null, f[0]); assert.strictEqual(await res(0), null); assert.ok((await res(9)).explain);
});

test('máximo de 100 perguntas por dia: soma tudo, não corta rodada começada, duelo espera até amanhã', async () => {
  const u = await signup('Cheia'), v = await signup('Vazio'), ids = L.map(x => x.id), fill = n => db.query('insert into game_seen select $1, q, _now() from unnest($2::text[]) q on conflict (user_id, qid) do update set at = excluded.at', [u, ids.slice(0, n)]);
  await fill(98); const [s] = await rnd(u, ''); assert.ok((await play(u, s.id, 3)).done, 'passa de 100 no meio e termina'); assert.ok((await seen(u)).length > 100);
  await db.query('update game_rounds set created_at = created_at - 5000'); await db.query('insert into game_stats(user_id, xp) values ($1, 900) on conflict (user_id) do update set xp = 900', [u]);
  for (const f of [['game_solo', ''], ['game_master'], ['game_challenge', v, '']]) await rejects(as(u, ...f), /100 perguntas hoje/);
  const d = await as(v, 'game_challenge', u, ''); let a = await as(u, 'game_state', d.id); assert.strictEqual(a.full, 100); await rejects(as(u, 'game_go', d.id), /100 perguntas hoje/); assert.strictEqual((await as(v, 'game_state', d.id)).full, null);
  await as(v, 'game_go', d.id); await begin(d.id); assert.ok((await play(v, d.id, 2)).done); assert.strictEqual((await R(d.id)).status, 'live');
  await db.query('update game_seen set at = at - 86400000 where user_id = $1', [u]); assert.strictEqual((await as(u, 'game_state', d.id)).full, null); assert.ok((await as(u, 'game_go', d.id)).started, 'no dia seguinte joga');
  // o prazo acabaria antes de amanhã: deixa jogar. E quem desafiou, se já encheu, não é puxado pelo aceite.
  await as(u, 'game_quit', d.id); await fill(100); const e = await as(v, 'game_challenge', u, ''); await db.query('update game_rounds set expires_at = _now() + 1000 where id = $1', [e.id]); assert.ok((await as(u, 'game_go', e.id)).started);
  const w = await signup('Wando'), x = await signup('Xica'), g = await as(w, 'game_challenge', x, ''); await as(w, 'game_peek', g.id); await db.query('insert into game_seen select $1, q, _now() from unnest($2::text[]) q', [w, ids.slice(0, 100)]); await as(x, 'game_go', g.id); assert.strictEqual((await P(g.id, w)).starts_at, null);
});

test('acerto real por pergunta: só a primeira vez, sem contas de teste; lista das que não combinam com o nível', async () => {
  await db.query('truncate game_qstats'); const st = async () => (await db.query('select coalesce(sum(tries), 0)::int t, coalesce(sum(hits), 0)::int h from game_qstats')).rows[0], u = await signup('Primeira');
  let [s, l] = await rnd(u, 'Tecido muscular'); await play(u, s.id, 3); assert.deepStrictEqual(await st(), { t: s.n, h: 3 }); await db.query('delete from game_seen where user_id = $1', [u]); await db.query('delete from game_answers where user_id = $1 and qid = $2', [u, l[0]]);
  let l2; [s, l2] = await rnd(u, 'Tecido muscular'); await play(u, s.id, 0); const t = await st(); assert.deepStrictEqual(t, { t: new Set([...l, ...l2]).size + l2.includes(l[0]), h: 3 }, 'repetida não conta');
  const d = await signup('Demo'); await db.query(`update auth.users set raw_app_meta_data = '{"demo":"alunos-20"}' where id = $1`, [d]); [s] = await rnd(d, 'Coração'); await play(d, s.id, 5); assert.deepStrictEqual(await st(), t);
  const f = await signup('Fugiu'); [s] = await rnd(f, 'Coração'); await as(f, 'game_next', s.id, 0); await db.query('update game_players set asked_at = asked_at - 600000 where round_id = $1', [s.id]); await as(f, 'game_next', s.id, 0); assert.deepStrictEqual(await st(), t, 'largou a tela: não é erro da pergunta');
  const [e, h] = ['facil', 'dificil'].map(v => L.find(x => x.level === v).id); await db.query("insert into game_qstats values ($1, 30, 6, 1), ($2, 30, 29, 1) on conflict (qid) do update set tries = 30, hits = excluded.hits", [e, h]);
  const c = (await db.query('select id, note from game_level_check')).rows; assert.deepStrictEqual(Object.fromEntries(c.map(x => [x.id, x.note.slice(0, 4) + x.note.slice(4, 12)])), { [e]: 'mais difícil', [h]: 'mais fácil q' });
});

test('furos fechados: moderação não vê antes, encerrado descansa para todos, combinar duelo não rende', async () => {
  const u = await signup('Autora'), v = await signup('Autor'), m = await signup('Moderadora'); await db.query("update profiles set role = 'mod' where id = $1", [m]);
  const x = L.find(y => y.kind === 'abcd'), ref = x.id, p = await bankPost(u, x, 1); await as(v, 'report_post', p.id, 'Outro');
  for (const f of [['get_post', p.id], ['admin_reports']]) { const o = await as(m, ...f), l = [].concat(o).filter(y => (y.post || y).id === p.id); assert.strictEqual(l.length, 1); clean(l, ref, f[0]); }
  const free = async () => (await db.query('select _game_rested(array[$1]::uuid[]) q', [m])).rows.some(x => x.q === ref); assert.strictEqual(await free(), false);
  await db.query('update posts set quiz_ends_at = _now() - 1000 where id = $1', [p.id]); assert.strictEqual(await free(), false, 'a resposta está na lista de encerrados'); await db.query('update posts set quiz_ends_at = _now() - 8 * 86400000::bigint where id = $1', [p.id]); assert.strictEqual(await free(), true);
  const n = []; for (let i = 0; i < 4; i++) { const d = await as(u, 'game_challenge', v, ''); await as(v, 'game_go', d.id); await begin(d.id); await play(u, d.id, 3); await play(v, d.id, 3); n.push((await db.query('select counted c from game_players where round_id = $1 and user_id = $2', [d.id, v])).rows[0].c); await db.query('update game_rounds set created_at = created_at - 5000'); }
  assert.deepStrictEqual(n, [true, true, true, false]);
});

// ---------- Rodadas do dia, fichas, ranking e baús ----------
// Carteira de verdade, sem o recheio dos outros testes. x = o que mudar nela.
async function poor(u, x = {}) { await as(u, 'game_home'); const w = { bonus: 0, bought: 0, fichas: 1, used: 0, ...x }, k = Object.keys(w); await db.query(`update game_wallets set ${k.map((n, i) => `${n} = $${i + 2}`)} where user_id = $1`, [u, ...k.map(n => w[n])]); }
const W = async u => (await as(u, 'game_home')).wallet, older = u => db.query('update game_rounds set created_at = created_at - 4000 where owner_id = $1', [u]);
const luck = v => db.query(`create or replace function _game_rnd() returns float language sql volatile as $$ select ${v}::float $$`);
const solo = async (u, hits, theme = '', level = '') => { await older(u); const s = await as(u, 'game_solo', theme, level); await begin(s.id); return play(u, s.id, hits); };
const nextDay = async (u, d = 1) => { await db.query('update game_wallets set day = day - $2::int, draw_day = draw_day - $2::int where user_id = $1', [u, d]); await db.query('update game_rounds set created_at = created_at - $2::int * 86400000::bigint where owner_id = $1', [u, d]); await db.query('update game_chests set created_at = created_at - $2::int * 86400000::bigint where user_id = $1', [u, d]); await db.query('update game_seen set at = at - $2::int * 86400000::bigint where user_id = $1', [u, d]); };
const paid = async u => (await db.query("select paid from game_rounds where owner_id = $1 and kind = 'solo' order by id", [u])).rows.map(x => x.paid);

test('rodadas do dia: 3, 2 e 1 conforme o nível no começo do dia; grátis, depois bônus, depois compradas; vira à meia-noite', async () => {
  await luck(0.99); const u = await signup('Conta'); await poor(u, { bonus: 1, bought: 1 }); let w = await W(u); assert.deepStrictEqual([w.of, w.free, w.left], [3, 3, 5]);
  const s = []; for (let i = 0; i < 5; i++) s.push(await solo(u, 3)); assert.deepStrictEqual(await paid(u), ['free', 'free', 'free', 'bonus', 'bought']); assert.deepStrictEqual(s.map(x => x.counted), [true, true, true, true, false]); assert.ok(s[4].xp > 0, 'comprada dá XP');
  assert.strictEqual((await one('select xp from game_weeks where user_id = $1', [u])).xp, s.slice(0, 4).reduce((a, x) => a + x.xp, 0), 'comprada não entra na semana');
  await older(u); await rejects(as(u, 'game_solo', ''), /Suas rodadas de hoje acabaram/); assert.strictEqual((await W(u)).left, 0);
  // subir de nível hoje não tira rodada; amanhã vale o nível novo
  await db.query('update game_stats set xp = 650 where user_id = $1', [u]); await nextDay(u); await as(u, 'game_home'); await db.query('update game_stats set xp = 5000 where user_id = $1', [u]); await solo(u, 1); assert.deepStrictEqual([(await W(u)).of, (await W(u)).left], [2, 1]);
  await nextDay(u); assert.strictEqual((await W(u)).of, 1);
  // Mestre gasta igual; largar no meio também gasta; quando não abre, não gasta
  const m = await as(u, 'game_master'); await as(u, 'game_quit', m.id); assert.strictEqual((await W(u)).left, 0); await older(u); await rejects(as(u, 'game_master'), /rodadas de hoje/);
  await nextDay(u); await rejects(as(u, 'game_solo', 'Não existe'), /poucas/); assert.strictEqual((await W(u)).left, 1);
});

test('última rodada e última ficha com dois aparelhos: só uma sai', async () => {
  const u = await signup('Dupla'), [x, y] = [await signup('Alvo1'), await signup('Alvo2')]; await poor(u, { used: 2 });
  let r = await Promise.allSettled([as(u, 'game_solo', 'Coração'), on(c2, u, 'game_solo', 'Farmacologia')]); assert.strictEqual(r.filter(z => z.status === 'fulfilled').length, 1); assert.match(r.find(z => z.status === 'rejected').reason.message, /rodadas de hoje/); assert.strictEqual((await W(u)).left, 0);
  r = await Promise.allSettled([as(u, 'game_challenge', x, ''), on(c2, u, 'game_challenge', y, '')]); assert.strictEqual(r.filter(z => z.status === 'fulfilled').length, 1); assert.match(r.find(z => z.status === 'rejected').reason.message, /sem fichas/); assert.strictEqual((await W(u)).fichas, 0);
});

test('fichas: gasta ao desafiar, volta em todo caminho em que o duelo não acontece, 1 por rodada e mais 1 por vitória', async () => {
  await luck(0.99); const [a, b, c] = [await signup('Ficha'), await signup('Fulano'), await signup('Beltrano')], f = async () => (await W(a)).fichas; await poor(a); await poor(b); await poor(c);
  const chal = async o => { const s = await as(a, 'game_challenge', o, ''); assert.strictEqual(await f(), 0); return s.id; };
  let id = await chal(b); assert.strictEqual((await as(a, 'game_challenge', b, '')).id, id, 'abrir o mesmo não cobra'); await rejects(as(a, 'game_challenge', c, ''), /sem fichas/); assert.strictEqual((await W(b)).fichas, 1, 'ser desafiado não custa');
  await as(b, 'game_decline', id); assert.strictEqual(await f(), 1, 'recusado'); await as(b, 'game_decline', id); assert.strictEqual(await f(), 1, 'uma vez só');
  id = await chal(b); await as(a, 'game_decline', id); assert.strictEqual(await f(), 1, 'cancelado');
  id = await chal(b); await db.query('update game_rounds set expires_at = 1 where id = $1', [id]); await as(b, 'ping'); assert.strictEqual(await f(), 1, 'venceu');
  id = await chal(c); await as(a, 'game_leave', id); await as(c, 'game_go', id); await begin(id); await as(c, 'game_quit', id); assert.strictEqual((await R(id)).status, 'cancelled'); assert.strictEqual(await f(), 1, 'o outro entrou e saiu antes');
  id = await chal(c); await db.query('delete from auth.users where id = $1', [c]); await as(a, 'ping'); assert.strictEqual(await f(), 1, 'conta apagada');
  // quem já jogou pode cancelar enquanto o outro não começa: mas gasta a ficha: jogar e cancelar não rende nada
  const d = await signup('Sicrano'); await poor(d); id = await chal(d); await as(a, 'game_go', id); await rejects(as(a, 'game_decline', id), /já começou/); await begin(id); await play(a, id, 2); assert.strictEqual(await f(), 0); const s = await as(a, 'game_decline', id); assert.strictEqual(s.status, 'cancelled'); assert.strictEqual(await f(), 0); assert.strictEqual((await as(d, 'ping')).duels, 0);
  // duelo até o fim: 1 para cada, mais 1 para quem venceu; revanche gasta de quem pede
  await poor(a); id = await chal(d); await as(d, 'game_go', id); await as(a, 'game_go', id); await begin(id); await play(a, id, 1); await play(d, id, 4); assert.deepStrictEqual([await f(), (await W(d)).fichas], [1, 3]);
  id = (await as(d, 'game_rematch', id)).id; assert.strictEqual((await W(d)).fichas, 2); await as(a, 'game_rematch', (await R(id)).rematch_of); assert.strictEqual(await f(), 1, 'aceitar a revanche não custa'); await as(a, 'game_quit', id);
  // máximo guardado, dia novo com zero, 3 abertos
  await poor(a, { fichas: 5 }); await solo(a, 1); assert.strictEqual(await f(), 5); await poor(a, { fichas: 0 }); await nextDay(a); assert.strictEqual(await f(), 1); await poor(a, { fichas: 5 });
  for (let i = 0; i < 3; i++) await as(a, 'game_challenge', await signup('Aberto' + i), ''); await rejects(as(a, 'game_challenge', await signup('Aberto3'), ''), /3 duelos abertos/); assert.strictEqual(await f(), 2);
  await poor(a, { fichas: 0 }); await solo(a, 0); assert.strictEqual(await f(), 1, 'toda rodada terminada dá 1'); await older(a); await as(a, 'game_quit', (await as(a, 'game_solo', '')).id); assert.strictEqual(await f(), 1, 'largar não dá');
});

test('fora do ranking: ninguém recebe lugar, nível, medalha ou dias; a semana segue somando; a liga não muda; dá para voltar', async () => {
  await luck(0); await db.query('truncate game_weeks'); const l = []; for (const n of ['Vis1', 'Vis2', 'Oculta', 'Vis3']) { const u = await signup(n); await poor(u); l.push(u); } const [v1, v2, o, v3] = l;
  for (const [u, h] of [[v1, 2], [v2, 4], [o, 3], [v3, 1]]) await solo(u, h, 'Coração', 'facil'); let h = await as(o, 'game_home'); assert.strictEqual(h.hidden, false); assert.strictEqual(h.would, null); assert.strictEqual(h.rank.length, 4); const lugar = h.rank.find(x => x.me).pos;
  assert.deepStrictEqual(await as(o, 'game_visible', false), { hidden: true }); h = await as(o, 'game_home'); assert.deepStrictEqual([h.hidden, h.would, h.rank.length, h.rank_lg.length], [true, lugar, 3, 3]); assert.ok(h.rank.every(x => !x.me && x.of === 3)); assert.deepStrictEqual(h.rank.map(x => x.pos), [1, 2, 3]);
  // o que chega aos outros: nada dela no ranking; no duelo só nome, foto e faculdade
  const d = await as(v1, 'game_challenge', o, ''); await as(o, 'game_go', d.id); await begin(d.id); await play(o, d.id, 3); const who = (await one('select username u from profiles where id = $1', [o])).u, nm = 'Oculta', walk = (x, f) => { if (x && typeof x === 'object') { f(x); Object.values(x).forEach(y => walk(y, f)); } };
  for (const u of [v1, v2]) for (const f of [['game_home'], ['game_calls'], ['ping'], ['notices_list'], ['list_users', 'all', nm], ['get_profile', o], ['feed'], ['ranking'], ['quiz_list', 'open'], ['list_conversations'], ...(u === v1 ? [['game_state', d.id], ['game_peek', d.id]] : [])]) {
    const r = await as(u, ...f); walk(r, x => { if ((x.user && x.user.id === o) || x.id === o || x.username === who) for (const k of ['level', 'league', 'xp', 'pos', 'medals', 'streak', 'hidden', 'would', 'wins']) assert.ok(!(k in x), f[0] + ' ' + k); });
  }
  for (const k of ['rank', 'rank_lg']) assert.ok(!JSON.stringify((await as(v2, 'game_home'))[k]).includes(o)); assert.ok(!('would' in await as(v1, 'game_peek', d.id)));
  // ganha XP, mas não baú; o fim diz o lugar só para ela
  const before = (await one('select xp from game_weeks where user_id = $1', [o])).xp; await nextDay(o); const s = await solo(o, 5, 'Coração', 'facil'); assert.ok((await one('select xp from game_weeks where user_id = $1', [o])).xp > before); assert.strictEqual(s.chest, ''); assert.strictEqual(typeof s.would, 'number');
  // virada: as que aparecem ocupam as 3 vagas, a que saiu fica onde está mesmo em 1º
  await db.query("update game_weeks set week = _game_week() - 7, xp = case user_id when $1 then 900 when $2 then 100 else 300 end", [o, v3]); await db.query("update settings set value = (_game_week() - 7)::text where key = 'game_week'"); await as(v1, 'game_home');
  const lg = async u => (await one('select league from game_stats where user_id = $1', [u])).league; assert.deepStrictEqual([await lg(v1), await lg(v2), await lg(v3), await lg(o)], [1, 1, 1, 0]);
  await as(o, 'game_visible', true); await solo(o, 2, 'Coração', 'facil'); h = await as(v2, 'game_home'); assert.ok(h.rank.some(x => x.user.id === o)); await rejects(as(null, 'game_visible', false), /Entre na sua conta/);
});

test('baú da sorte: uma vez por dia, na 1ª rodada grátis; chance pelo pódio e pelo que já tem; 3 por semana', async () => {
  await db.query('truncate game_weeks'); const top = []; for (let i = 0; i < 3; i++) { const t = await signup('Topo' + i); await poor(t); top.push(t); } await db.query('insert into game_weeks select _game_week(), x, 9000, 1 from unnest($1::uuid[]) x', [top]);
  const go = async (n, l, w = {}, sql) => { const u = await signup(n); await poor(u, w); if (sql) await db.query(sql, [u]); await luck(l); const s = await solo(u, 3); return [s.chest, u, s]; };
  // fora do pódio 35%, no pódio 70%, metade para quem já tem 4 fichas ou 3 rodadas extras
  for (const [n, l, w, sql, v] of [['B1', .34, {}, 0, 'lucky'], ['B2', .36, {}, 0, 'no'], ['B3', .69, {}, 'insert into game_weeks values (_game_week(), $1, 99999, 0)', 'lucky'], ['B4', .71, {}, 'insert into game_weeks values (_game_week(), $1, 99999, 0)', 'no'], ['B5', .18, { fichas: 4 }, 0, 'no'], ['B6', .17, { fichas: 4 }, 0, 'lucky'], ['B7', .18, { bonus: 2, bought: 1 }, 0, 'no'], ['B8', .34, { fichas: 3, bonus: 2 }, 0, 'lucky']]) assert.strictEqual((await go(n, l, w, sql))[0], v, n);
  const [, u, s0] = await go('Semana', 0); assert.ok(s0.chest_id); assert.strictEqual(s0.wallet.chests.length, 1); assert.strictEqual((await solo(u, 3)).chest, '', 'a segunda do dia não concorre');
  for (let i = 0; i < 2; i++) { await db.query('update game_wallets set draw_day = draw_day - 1, used = 0 where user_id = $1', [u]); assert.strictEqual((await solo(u, 1)).chest, 'lucky'); } await db.query('update game_wallets set draw_day = draw_day - 1, used = 0 where user_id = $1', [u]); const s = await solo(u, 1); assert.deepStrictEqual([s.chest, s.wallet.week, s.wallet.chests.length], ['max', 3, 3]);
  await nextDay(u, 7); assert.strictEqual((await solo(u, 1)).chest, 'lucky', 'semana nova');
  // largar não concorre nem gasta a vez; extra e duelo não concorrem
  const x = await signup('Larga'); await poor(x); await as(x, 'game_quit', (await as(x, 'game_solo', '')).id); assert.strictEqual((await solo(x, 2)).chest, 'lucky'); const y = await signup('SoExtra'); await poor(y, { used: 3, bonus: 1, bought: 1 }); assert.strictEqual((await solo(y, 2)).chest, ''); assert.strictEqual((await solo(y, 2)).chest, '', 'comprada nunca entra em sorteio');
});

test('baú da meta: 80% numa rodada extra, prêmio certo, uma vez por dia, fora do Mestre', async () => {
  await luck(0.99); const u = await signup('Meta'); await poor(u, { used: 3, bonus: 1, bought: 3 }); let s = await solo(u, 7, 'Farmacologia', 'facil'); assert.deepStrictEqual([s.n, s.paid, s.chest], [10, 'bonus', '']); s = await solo(u, 8, 'Farmacologia', 'media'); assert.deepStrictEqual([s.paid, s.chest, s.wallet.goal], ['bought', 'goal', false]);
  await poor(u, { used: 3, bought: 2, fichas: 2 }); const r = await as(u, 'game_open', s.chest_id); assert.deepStrictEqual([r.kind, r.prize], ['goal', { k: 'meta', rounds: 1, fichas: 1 }]); assert.deepStrictEqual([r.wallet.bonus, r.wallet.fichas], [1, 3]); assert.strictEqual((await solo(u, 10, 'Farmacologia', 'dificil')).chest, '', 'um por dia');
  const g = await signup('Gratis'); await poor(g); assert.strictEqual((await solo(g, 10)).chest, 'no', 'na grátis é só o sorteio');
});

test('abrir baú: chances da folha, uma vez só mesmo em paralelo, trocas quando não cabe, só o dono', async () => {
  const u = await signup('Abre'), mk = async (k = 'lucky') => (await one('insert into game_chests(user_id, kind, created_at) values ($1, $2, _now()) returning id', [u, k])).id, op = async (l, w) => { await poor(u, w); await luck(l); return as(u, 'game_open', await mk()); };
  const pz = (await W(u)).prizes; assert.strictEqual(pz.reduce((a, x) => a + x[1], 0), 100); let at = 0; for (const [k, p] of pz) { for (const l of [at + .001, at + p / 100 - .001]) assert.strictEqual((await op(l, { lives: 0, skins: [] })).prize.k, k); at += p / 100; }
  let r = await op(.1); assert.deepStrictEqual([r.prize, r.wallet.bonus], [{ k: 'rodada', rounds: 1 }, 1]); r = await op(.7); assert.strictEqual(r.wallet.bonus, 2); r = await op(.5); assert.strictEqual(r.wallet.fichas, 2);
  const xp = async () => (await as(u, 'game_home')).me.xp, x0 = await xp(); r = await op(.5, { fichas: 5 }); assert.deepStrictEqual(r.prize, { k: 'ficha', xp: 30 }); assert.strictEqual(await xp(), x0 + 30);
  r = await op(.8, { lives: 1 }); assert.strictEqual(r.wallet.lives, 2); r = await op(.8, { lives: 2 }); assert.deepStrictEqual([r.prize, r.wallet.lives], [{ k: 'vida', rounds: 1 }, 2]);
  await poor(u, { skins: [], skin: '' }); await luck(.9); const got = new Set(); for (let i = 0; i < 5; i++) got.add((await as(u, 'game_open', await mk())).prize.skin); assert.strictEqual(got.size, 5); r = await as(u, 'game_open', await mk()); assert.deepStrictEqual(r.prize, { k: 'tema', rounds: 1 });
  assert.strictEqual((await as(u, 'game_skin', 'oceano')).skin, 'oceano'); await rejects(as(ana, 'game_skin', 'oceano'), /não ganhou/); await rejects(as(u, 'game_skin', 'x'), /não ganhou/); assert.strictEqual((await as(u, 'game_skin', '')).skin, '');
  await poor(u); await luck(.1); const id = await mk(), [a, b] = await Promise.all([as(u, 'game_open', id), on(c2, u, 'game_open', id)]); assert.deepStrictEqual(a.prize, b.prize); assert.strictEqual((await W(u)).bonus, 1); await rejects(as(ana, 'game_open', id), /não encontrado/); assert.strictEqual((await W(u)).chests.length, 0);
  // a vida extra vale para a próxima tentativa no Mestre: o quarto erro é que acaba
  await poor(u, { lives: 1 }); await db.query('update game_stats set xp = 700 where user_id = $1', [u]); let s = await as(u, 'game_master'); assert.deepStrictEqual([s.lives, s.lives_max, (await W(u)).lives], [4, 4, 0]); await begin(s.id); s = await play(u, s.id, 0, 3); assert.deepStrictEqual([s.done, s.lives], [false, 1]); s = await play(u, s.id, 0, 4); assert.ok(s.done);
  await older(u); assert.strictEqual((await as(u, 'game_master')).lives, 3); await luck('random()');
});

test('rodadas compradas: chave própria, soma ao pagar uma vez só, estorno tira as que sobraram, fora do ranking', async () => {
  for (const f of ['produtos.sql', 'rodadas.sql', 'jogo.sql', 'produtos.sql', 'rodadas.sql']) await db.query(read(f));
  await luck(.99); const u = await signup('Compra'); await poor(u); assert.strictEqual((await as(u, 'game_home')).shop, null, 'desligada, o app não oferece');
  const S = (f, ...a) => one(`select ${f}(${a.map((_, i) => '$' + (i + 1)).join(',')}) r`, a).then(x => x.r), have = async () => (await W(u)).bought;
  await rejects(S('_sale_begin', 'rodadas_10', u), /não está ligada/); await db.query("insert into settings values ('app_sales', 'on') on conflict (key) do update set value = 'on'");
  assert.strictEqual((await as(u, 'game_home')).shop.price, 490); assert.strictEqual((await one('select _pay_online() v')).v, false, 'a loja dos alunos continua como estava');
  await rejects(as(u, '_sale_begin', 'rodadas_10', u), /permission|permiss/); await rejects(as(u, '_game_add', u, 5, 5, 5), /permission|permiss/);
  const buy = async n => { const b = await S('_sale_begin', 'rodadas_10', u), h = `p${b.payment_id}-${String(n).repeat(24)}`; await S('_sale_set_hash', b.payment_id, h); return h; }, tell = (h, paid, raw, amt = 490) => S('_sale_update', h, paid, false, amt, 'pix', JSON.stringify(raw));
  const h = await buy(1); assert.strictEqual(await have(), 0); await tell(h, true, { mp_id: '1' }, 100); assert.strictEqual(await have(), 0, 'valor menor não vale'); await tell(h, true, { mp_id: '1' }); await tell(h, true, { mp_id: '1' }); assert.strictEqual(await have(), 10);
  const h2 = await buy(2); await tell(h2, true, { mp_id: '2' }); assert.strictEqual(await have(), 20, 'pode comprar de novo');
  await poor(u, { used: 3, bought: 20 }); const wx = async () => (await one('select coalesce(sum(xp), 0)::int x from game_weeks where user_id = $1', [u])).x, x0 = await wx(), s = await solo(u, 8); assert.deepStrictEqual([s.paid, s.counted, s.chest, await wx()], ['bought', false, 'goal', x0]); assert.ok(s.xp > 0);
  await db.query('update game_wallets set bought = 14 where user_id = $1', [u]); await tell(h, false, { mp_id: '1', refunded_ids: ['1'] }); assert.strictEqual(await have(), 4); await tell(h2, false, { mp_id: '2', refunded_ids: ['2'] }); assert.strictEqual(await have(), 0, 'nunca fica negativo');
});

test('material sugerido no fim: só da matéria com mais erros, só anúncio aberto de outra pessoa', async () => {
  const u = await signup('Reforco'), v = await signup('Vende'), add = async (who, sub, st = 'active') => (await one("insert into listings(user_id, category, title, subject, price, status, created_at, updated_at) values ($1, 'resumo', 'Resumo ' || $2, $2, 1500, $3, _now(), _now()) returning id", [who, sub, st])).id;
  const ids = [await add(v, ' farmacologia '), await add(v, 'Farmacologia')]; await add(u, 'Farmacologia'); await add(v, 'Farmacologia', 'paused'); await add(v, 'Anatomia');
  let s = await solo(u, 4, 'Farmacologia', 'facil'); assert.deepStrictEqual(s.mats.map(m => m.id).sort(), ids.map(Number).sort()); assert.ok(!JSON.stringify(s.mats).includes(v), 'não diz quem vende');
  s = await solo(u, 9, 'Farmacologia', 'facil'); assert.deepStrictEqual(s.mats, [], 'um erro só não sugere nada');
});

test('Desafio Mestre: sair com a pergunta na tela custa a pergunta e uma vida já na primeira vez', async () => {
  const u = await signup('Pesquisa'); await as(u, 'game_home'); await db.query('insert into game_stats(user_id, xp) values ($1, 600) on conflict (user_id) do update set xp = 600', [u]);
  const id = (await as(u, 'game_master')).id; await begin(id); await play(u, id, 2, 2); const q = (await as(u, 'game_next', id, 2)); assert.strictEqual(q.lives, 3); const tries = async () => (await db.query('select tries from game_qstats where qid = $1', [(await R(id)).qs[2].id])).rows, t0 = await tries(); // outro teste pode ter respondido a mesma
  let s = await as(u, 'game_away', id, 2, 0); assert.deepStrictEqual([s.away, s.pos, s.lives, s.combo, s.res.ok, s.done], [1, 3, 2, 0, false, false]); s = await as(u, 'game_away', id, 2, 0); assert.deepStrictEqual([s.pos, s.lives], [3, 2], 'reenvio não tira outra vida');
  assert.deepStrictEqual(await tries(), t0, 'pergunta largada não conta na estatística dela');
  for (const i of [3, 4]) { await as(u, 'game_next', id, i); s = await as(u, 'game_away', id, i, s.away); } assert.deepStrictEqual([s.done, s.lives, s.hits], [true, 0, 2]);
});

test('sair do app com a pergunta na tela: avisa na primeira vez, perde a pergunta na segunda, reenvio não conta de novo', async () => {
  const u = await signup('Saiu'), [s] = await rnd(u, 'Farmacologia'), away = (...a) => as(u, 'game_away', s.id, ...a), raw = async () => one('select away, pos, combo, hits, points from game_players where round_id = $1', [s.id]);
  await as(u, 'game_next', s.id, 0); let a = await away(0, 0); assert.deepStrictEqual([a.away, a.pos, a.res, !!a.q], [1, 0, null, true]); clean(a);
  a = await away(0, 0); assert.deepStrictEqual([a.away, a.pos], [1, 0], 'mesmo envio de novo'); assert.ok((await as(u, 'game_answer', s.id, 0, await right(s.id, 0))).res.ok, 'depois do aviso ainda responde');
  await as(u, 'game_next', s.id, 1); a = await away(1, 1); assert.deepStrictEqual([a.away, a.pos, a.res.ok, a.res.opt, a.combo], [2, 2, false, null, 0]); assert.ok(a.res.explain);
  a = await away(1, 1); assert.deepStrictEqual([a.away, a.pos, a.res.ok], [2, 2, false], 'internet ruim repete sem perder outra');
  await as(u, 'game_next', s.id, 2); a = await away(1, 2); assert.strictEqual(a.pos, 2, 'saída de pergunta antiga não tira a atual'); a = await away(2, a.away); assert.strictEqual(a.pos, 3, 'da segunda em diante, sempre perde');
  assert.strictEqual((await raw()).hits, 1); await rejects(as(await signup('Outro'), 'game_away', s.id, 3, 0), /./);
});

test('dicas do Giro Vital: no máximo 10 por dia, não contam como vistas e voltam no quiz sozinho', async () => {
  await db.query('delete from reval_hints'); await db.query("insert into reval_hints values ('2025-1', 7, 0, 'Título inventado', 'Texto inventado'), ('2025-2', 8, 3, 'Outro título', 'Outro texto')");
  const u = await signup('Dica'), v = await signup('Sem dica'), l = []; for (let i = 0; i < 10; i++) l.push(await as(u, 'tip_next', 0));
  assert.deepStrictEqual([l[0].src, l[0].exam, l[0].n, l[0].id, l[0].a], ['reval', '2025/1', undefined, undefined, 'Título inventado'], 'a do tema vem primeiro'); assert.deepStrictEqual(l.map(x => x.src).join(' '), 'reval quiz quiz reval quiz quiz quiz quiz quiz quiz');
  assert.strictEqual(new Set(l.map(x => x.id || x.a)).size, 10, 'nenhuma repete'); assert.deepStrictEqual(await as(u, 'tip_next', 0), {}, 'máximo do dia');
  for (const t of l.filter(x => x.src === 'quiz')) { const q = await one('select * from game_questions where id = $1', [t.id]); assert.deepStrictEqual([t.q, t.a, t.d], [q.q, q.options[q.answer], q.explain]); }
  assert.strictEqual(+(await one('select count(*) from game_seen where user_id = $1', [u])).count, 0);
  const a = await as(u, 'tip_list'), b = await as(v, 'tip_list'); assert.deepStrictEqual([a.tips.length, b.tips], [10, []]);
  for (const t of ['game_tips', 'reval_hints']) { await db.query('begin'); await db.query('set local role authenticated'); await rejects(db.query('select * from ' + t), /permission denied/); await db.query('rollback'); }
  // no máximo 2 por rodada, e a resposta avisa que a pessoa já viu a dica
  const tips = l.filter(x => x.src === 'quiz').map(x => x.id);
  const s = await as(u, 'game_solo', ''), qs = (await one('select qs from game_rounds where id = $1', [s.id])).qs.map(x => x.id), hit = qs.filter(x => tips.includes(x)); assert.strictEqual(hit.length, 2, 'voltam 2 dicas por rodada');
  assert.strictEqual((await as(u, 'tip_list')).tips.length, 8, 'a lista esconde as da partida em andamento');
  await begin(s.id); for (let i = 0; i < qs.length; i++) { const r = await as(u, 'game_next', s.id, i); assert.ok(r.q.tip === undefined, 'não entrega antes'); const x = await as(u, 'game_answer', s.id, i, 0); assert.strictEqual((x.res || x).tip, tips.includes(qs[i])); }
  // dica nunca é de partida em andamento
  const w = await signup('Jogando'), z = await as(w, 'game_solo', ''), on = (await one('select qs from game_rounds where id = $1', [z.id])).qs.map(x => x.id); for (let i = 0; i < 10; i++) assert.ok(!on.includes((await as(w, 'tip_next', 2)).id));
  // nem no duelo nem no Desafio Mestre cai o que alguém ganhou como dica; depois de 30 dias, vale de novo
  const pick = async q => (await one(q)).x.map(y => y.id), T = new Set(tips), draw = async () => { let k = 0; for (let i = 0; i < 25; i++) for (const id of [...await pick(`select _game_pick('', '', array['${u}','${v}']::uuid[]) x`), ...await pick(`select _game_pick_master('${u}') x`)]) k += T.has(id); return k; };
  await db.query('delete from game_seen where user_id = $1', [u]); assert.strictEqual(await draw(), 0, 'sem vantagem para competir'); await db.query('update game_tips set at = at - 31 * 86400000::bigint where user_id = $1', [u]); assert.ok(await draw() > 0);
  // dica difícil também volta no jogo misturado
  await db.query('delete from game_tips where user_id = $1', [u]); await db.query("insert into game_tips select $1, id, _now() from game_questions where active and kind = 'abcd' and level = 'dificil' order by id limit 1", [u]);
  const hard = (await one('select qid from game_tips where user_id = $1', [u])).qid; for (let i = 0; i < 10; i++) assert.ok((await pick(`select _game_pick('', '', array['${u}']::uuid[]) x`)).includes(hard));
  await db.query('insert into game_seen values ($1, $2, _now() - 31 * 86400000::bigint)', [u, hard]); await db.query('update game_tips set at = at - 40 * 86400000::bigint where user_id = $1', [u]); let n = 0; for (let i = 0; i < 15; i++) n += (await pick(`select _game_pick('', '', array['${u}']::uuid[]) x`)).includes(hard); assert.ok(n < 8, 'já perguntada não passa na frente: ' + n);
});
