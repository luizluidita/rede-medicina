'use strict';
// Regras do Caso do Dia. Usa um banco próprio, criado ao lado do TEST_DB.
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
const { Client } = require('pg');
const base = process.env.TEST_DB || 'postgres://postgres:postgres@localhost/mtest', url = base.replace(/\/([^/?]+)(\?|$)/, '/$1_caso$2'), name = new URL(url).pathname.slice(1);
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
let db, c2, ana, bia;
async function on(c, role, uid, fn, ...a) {
  await c.query('begin');
  try {
    await c.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: uid || '' })]); await c.query('set local role ' + role);
    const r = await c.query(`select public.${fn}(${a.map((_, i) => '$' + (i + 1)).join(',')}) r`, a); await c.query('commit'); return r.rows[0].r;
  } catch (e) { await c.query('rollback'); throw e; }
}
const as = (uid, fn, ...a) => on(db, 'authenticated', uid, fn, ...a);
const one = async (q, a) => (await db.query(q, a)).rows[0];
const rejects = (p, re) => assert.rejects(p, e => re.test(e.message));
const signup = async n => (await db.query('insert into auth.users(email, raw_user_meta_data) values ($1, $2) returning id', [n.toLowerCase() + '@c.com', { name: n, adult: true, accept_terms: true }])).rows[0].id;
const today = async () => (await one('select _game_day()::text d')).d;
const right = async t => (await one('select d.ord from caso_days d where day = _game_day() and track = $1', [t])).ord.indexOf(0); // nos exemplos a certa é sempre a 0
const wrong = async (t, n) => { const r = await right(t); return [0, 1, 2, 3, 4, 5, 6, 7].filter(x => x !== r)[n]; };
const guess = async (u, t, s, o) => as(u, 'caso_guess', t, await today(), s, o);
test.before(async () => {
  const a = new Client({ connectionString: base }); await a.connect(); await a.query(`drop database if exists "${name}"`); await a.query(`create database "${name}"`); await a.end();
  db = new Client({ connectionString: url }); await db.connect(); c2 = new Client({ connectionString: url }); await c2.connect();
  for (const f of ['test/stubs.sql', 'schema.sql', 'caso.sql', 'caso.sql']) await db.query(read(f));
  ana = await signup('Ana'); bia = await signup('Bia');
});
test.after(async () => { await db.end(); await c2.end(); });

test('sem caso revisado não aparece nada', async () => {
  const h = await as(ana, 'caso_home'); assert.strictEqual(h.cases.base, null); assert.strictEqual(h.streak, 0);
  await rejects(guess(ana, 'base', 0, 1), /Ainda não há caso/); await db.query(read('test/caso-exemplo.sql'));
});

test('tabelas e funções internas fechadas', async () => {
  for (const t of ['caso_bank', 'caso_days', 'caso_plays']) for (const r of ['authenticated', 'anon']) { await db.query('begin'); await db.query('set local role ' + r); await rejects(db.query('select * from public.' + t), /permission denied/); await db.query('rollback'); }
  await rejects(as(ana, '_caso_home', ana), /permission denied/); await rejects(on(db, 'anon', null, 'caso_home'), /permission denied/); await rejects(as(null, 'caso_home'), /Entre na sua conta/);
});

test('mesmo caso para todos e nada do gabarito antes do fim', async () => {
  const [a, b] = await Promise.all([as(ana, 'caso_home'), on(c2, 'authenticated', bia, 'caso_home')]);
  assert.deepStrictEqual(a.cases, b.cases); const c = a.cases.base; assert.strictEqual(c.clues.length, 1); assert.strictEqual(c.options.length, 8); assert.strictEqual(c.n, 1);
  for (const k of ['right', 'explain', 'subject', 'dist', 'players']) assert.ok(!(k in c), k); assert.ok(a.left > 0 && a.left <= 864e5);
  const g = await on(db, 'anon', null, 'caso_preview'); assert.deepStrictEqual(g.cases, a.cases, 'sem conta: só a primeira pista');
});

test('palpite errado e pista extra gastam tentativa; repetir o envio não', async () => {
  let h = await guess(ana, 'base', 0, await wrong('base', 0)); assert.strictEqual(h.cases.base.clues.length, 2); assert.ok(!('right' in h.cases.base));
  h = await guess(ana, 'base', 0, await right('base')); assert.strictEqual(h.cases.base.picks.length, 1, 'passo velho não conta');
  await rejects(guess(ana, 'base', 1, await wrong('base', 0)), /já tentou/); await rejects(guess(ana, 'base', 1, 8), /inválida/); await rejects(guess(ana, 'base', 1, null), /inválida/); await rejects(guess(ana, 'x', 0, 1), /Trilha/);
  h = await guess(ana, 'base', 1, -1); assert.strictEqual(h.cases.base.clues.length, 3);
  const d = await today(), r = await right('base'); // dois toques ao mesmo tempo
  const two = await Promise.all([as(ana, 'caso_guess', 'base', d, 2, r), on(c2, 'authenticated', ana, 'caso_guess', 'base', d, 2, r)]);
  for (const x of two) { const c = x.cases.base; assert.ok(c.done && c.won); assert.strictEqual(c.picks.length, 3); assert.strictEqual(c.right, r); assert.ok(c.explain); assert.strictEqual(c.clues.length, 5); assert.deepStrictEqual(c.dist, [0, 0, 1, 0, 0, 0]); assert.strictEqual(c.better, null, 'poucos jogaram'); }
  h = await guess(ana, 'base', 3, -1); assert.strictEqual(h.cases.base.picks.length, 3, 'depois do fim nada muda'); assert.strictEqual(h.streak, 1); assert.strictEqual(h.cases.clin.picks.length, 0, 'a outra trilha segue aberta');
});

test('cinco tentativas e fim; na última não dá para pedir pista', async () => {
  for (let i = 0; i < 4; i++) await guess(bia, 'base', i, await wrong('base', i));
  await rejects(guess(bia, 'base', 4, -1), /todas as pistas/); const h = await guess(bia, 'base', 4, await wrong('base', 4)), c = h.cases.base;
  assert.ok(c.done && !c.won); assert.deepStrictEqual(c.dist, [0, 0, 1, 0, 0, 1]); assert.strictEqual(h.won, 0); assert.strictEqual(h.played, 1);
});

test('comparação só aparece com 5 jogadores', async () => {
  for (let i = 0; i < 3; i++) { const u = await signup('Aluno' + i); await guess(u, 'base', 0, i ? await wrong('base', 0) : await right('base')); if (i) await guess(u, 'base', 1, await right('base')); }
  const a = (await as(ana, 'caso_home')).cases.base; assert.strictEqual(a.players, 5); assert.strictEqual(a.better, 25); assert.strictEqual((await as(bia, 'caso_home')).cases.base.better, 0);
});

test('virada do dia: caso novo, sem repetir, dias seguidos e tela antiga avisada', async () => {
  const back = n => db.query('alter table caso_plays drop constraint caso_plays_day_track_fkey; update caso_days set day = day - ' + n + '; update caso_plays set day = day - ' + n + '; alter table caso_plays add foreign key (day, track) references caso_days(day, track) on delete cascade');
  const seen = new Set([(await one("select case_id c from caso_days where track = 'base'")).c]), d0 = await today(); await back(1);
  let h = await as(ana, 'caso_home'); assert.strictEqual(h.streak, 1, 'ainda dá tempo'); assert.strictEqual(h.today, false); assert.strictEqual(h.cases.base.n, 2); assert.ok(!h.cases.base.done);
  const y = (await one("select (_game_day() - 1)::text d")).d; assert.ok(y < d0); await rejects(as(ana, 'caso_guess', 'base', y, 0, 1), /meia-noite/);
  h = await guess(ana, 'clin', 0, await right('clin')); assert.strictEqual(h.streak, 2);
  for (let i = 0; i < 2; i++) { seen.add((await one("select case_id c from caso_days where track = 'base' and day = _game_day()")).c); await back(1); await as(ana, 'caso_home'); }
  assert.strictEqual(seen.size, 3, 'os 3 saem antes de repetir'); assert.strictEqual((await as(ana, 'caso_home')).streak, 0, 'faltou um dia');
  const old = await one("select (select case_id from caso_days where track = 'base' and day = _game_day()) a, (select case_id from caso_days where track = 'base' order by day limit 1) b"); assert.strictEqual(old.a, old.b, 'acabaram: volta o mais antigo');
});
