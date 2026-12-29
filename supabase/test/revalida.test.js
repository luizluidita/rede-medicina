'use strict';
// Produtos do app (compra pelo Mercado Pago simulado) e provas do Revalida. Usa um banco próprio, ao lado do TEST_DB. Questões inventadas.
const test = require('node:test'), assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
const { Client } = require('pg'); const { sql } = require('../gera-revalida.js');
const base = process.env.TEST_DB || 'postgres://postgres:postgres@localhost/mtest', url = base.replace(/\/([^/?]+)(\?|$)/, '/$1_reval$2'), name = new URL(url).pathname.slice(1);
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const EX = [{ key: '2099-1', title: 'Prova 2099/1', cut: 59, source: "Inep, caderno d'água", url: 'https://x', questions: [1, 2, 3, 4].map(n => ({ n, body: [{ t: `Pergunta ${n}?` }], options: ['a', 'b', 'c', 'd'], answer: n === 4 ? null : n - 1 })) },
  { key: 'enare-2099', product: 'enare', title: 'Enare 2098/2099', minutes: 240, cut: null, source: 'Ebserh', url: 'https://y', questions: [1, 2].map(n => ({ n, body: [{ t: `Enare ${n}?` }], options: ['a', 'b', 'c', 'd', 'e'], answer: 4 })) }];
let db, ana, bia, adm, h, mp;
async function run(role, uid, fn, args) {
  const k = Object.keys(args || {});
  await db.query('begin');
  try {
    await db.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: uid || '' })]); await db.query('set local role ' + role);
    const r = await db.query(`select public.${fn}(${k.map((x, i) => `${x} => $${i + 1}`).join(',')}) r`, k.map(x => (args[x] && typeof args[x] === 'object' ? JSON.stringify(args[x]) : args[x]))); await db.query('commit'); return r.rows[0].r;
  } catch (e) { await db.query('rollback'); throw e; }
}
const as = (uid, fn, args) => run('authenticated', uid, fn, args);
const signup = async n => (await db.query('insert into auth.users(email, raw_user_meta_data) values ($1, $2) returning id', [n + '@r.com', { name: n + ' Teste', adult: true, accept_terms: true }])).rows[0].id;
const rejects = (p, re) => assert.rejects(p, e => re.test(e.message));
async function call(uid, body) { const r = await h(new Request('http://f/pagamento', { method: 'POST', headers: uid ? { Authorization: 'Bearer ' + uid } : {}, body: JSON.stringify(body) })); return { status: r.status, body: await r.json() }; }
const hook = p => call(null, { type: 'payment', data: { id: String(p.id) } });
test.before(async () => {
  const a = new Client({ connectionString: base }); await a.connect(); await a.query(`drop database if exists "${name}"`); await a.query(`create database "${name}"`); await a.end();
  db = new Client({ connectionString: url }); await db.connect();
  for (const q of [read('test/stubs.sql'), read('schema.sql'), read('produtos.sql'), read('revalida.sql'), sql(EX), read('schema.sql'), read('produtos.sql'), read('revalida.sql'), sql(EX)]) await db.query(q);
  await db.query("update app_products set active = true where key in ('revalida', 'enare')"); // entram fora de venda
  [adm, ana, bia] = [await signup('adm'), await signup('ana'), await signup('bia')]; // a primeira conta é a da administração
  await db.query("insert into settings(key, value) values ('app_sales', 'on') on conflict (key) do update set value = excluded.value");
  const { makeHandler } = await import('../functions/pagamento/index.ts'); mp = require('./fake-mp')();
  const res = (o, s = 200) => new Response(JSON.stringify(o), { status: s });
  h = makeHandler({ SUPABASE_URL: 'http://sb.local', SUPABASE_SERVICE_ROLE_KEY: 'svc', MP_ACCESS_TOKEN: 'APP_USR-teste' }, async (u, i = {}) => {
    const m = mp.fetch(u, i); if (m) return m; const p = new URL(u).pathname;
    if (p === '/auth/v1/user') return res({ id: i.headers.Authorization.slice(7) });
    try { return res(await run('service_role', '', p.split('/').pop(), JSON.parse(i.body))); } catch (e) { return res({ message: e.message }, 400); }
  });
});
test.after(() => db.end());

test('quem não comprou não recebe questão nenhuma nem chama as funções internas', async () => {
  const x = await as(ana, 'reval_home'); assert.deepStrictEqual([x.open, x.price, x.selling, x.exams[0].n], [false, 1990, true, 4]); assert.ok(!JSON.stringify(x).includes('Pergunta'));
  await rejects(as(ana, 'reval_start', { p_exam: '2099-1', p_mode: 'treino' }), /depois da compra/);
  for (const [f, a] of [['_sale_update', { p_hash: 'x', p_paid: true, p_cancelled: false, p_amount: 1, p_method: '', p_raw: {} }], ['_sale_begin', { p_product: 'revalida', p_buyer: ana }], ['_owns', { p_user: ana, p_product: 'revalida' }]]) await rejects(as(ana, f, a), /permission denied/);
  for (const t of ['reval_questions', 'app_sales']) { await db.query('begin; set local role authenticated'); await rejects(db.query('select * from ' + t), /permission denied/); await db.query('rollback'); }
  await rejects(as(ana, 'admin_app_sales'), /administração/);
});
test('compra: valor menor não abre, pago abre, comprar de novo é recusado, estorno fecha', async () => {
  const s = await call(ana, { action: 'start', product: 'revalida' }); assert.strictEqual(s.status, 200, JSON.stringify(s.body)); assert.match(s.body.hash, /^p\d+-[0-9a-f]{24}$/); assert.strictEqual(mp.last().items[0].unit_price, 19.9);
  await hook(mp.pay(s.body.hash, { transaction_amount: 1 })); assert.strictEqual((await as(ana, 'reval_home')).open, false);
  assert.strictEqual((await db.query("select count(*)::int n from pay_issues where reason = 'amount'")).rows[0].n, 1);
  const s2 = await call(ana, { action: 'start', product: 'revalida' }), p2 = mp.pay(s2.body.hash); // o aviso não chega: a tela confere sozinha
  assert.strictEqual((await call(bia, { action: 'check', hash: s2.body.hash })).status, 404);
  const c = await call(ana, { action: 'check', product: 'revalida' }); assert.deepStrictEqual([c.body.status, c.body.product], ['paid', 'revalida']); await hook(p2);
  assert.strictEqual((await as(ana, 'reval_home')).open, true); assert.strictEqual((await as(bia, 'reval_home')).open, false);
  assert.match((await call(ana, { action: 'start', product: 'revalida' })).body.error, /já comprou/);
  // Pagou também por outro link antigo: fica para devolver, e devolver este não fecha o acesso.
  const s3 = (await db.query("insert into app_sales(user_id, product, amount, hash, status, created_at) values ($1, 'revalida', 1990, 'p999-aaaaaaaaaaaaaaaaaaaaaaaa', 'waiting', _now()) returning hash", [ana])).rows[0].hash, p3 = mp.pay(s3, { transaction_amount: 19.9 });
  await hook(p3); assert.strictEqual((await as(adm, 'admin_app_sales')).refund.length, 1);
  p3.status = 'refunded'; await hook(p3); assert.strictEqual((await as(ana, 'reval_home')).open, true); assert.strictEqual((await as(adm, 'admin_app_sales')).refund.length, 0);
  const a = (await as(adm, 'admin_app_sales')).products.find(x => x.key === 'revalida'); assert.deepStrictEqual([a.sales, a.gross], [1, 1990]);
  const r = await as(ana, 'reval_start', { p_exam: '2099-1', p_mode: 'treino' });
  p2.status = 'refunded'; await hook(p2); assert.strictEqual((await as(ana, 'reval_home')).open, false); await rejects(as(ana, 'reval_get', { p_run: r.id }), /depois da compra/);
  // "Aprovado" atrasado do pagamento devolvido não reabre.
  const again = await run('service_role', '', '_sale_update', { p_hash: s2.body.hash, p_paid: true, p_cancelled: false, p_amount: 1990, p_method: 'Pix', p_raw: { mp_id: String(p2.id) } }); assert.strictEqual(again.status, 'reversed');
});
test('pagou duas vezes e o primeiro foi devolvido: o segundo passa a valer', async () => {
  const mk = async h_ => (await db.query("insert into app_sales(user_id, product, amount, hash, status, created_at) values ($1, 'revalida', 1990, $2, 'waiting', _now()) returning hash", [bia, h_])).rows[0].hash;
  const a = mp.pay(await mk('p901-aaaaaaaaaaaaaaaaaaaaaaaa'), { transaction_amount: 19.9 }), b = mp.pay(await mk('p902-aaaaaaaaaaaaaaaaaaaaaaaa'), { transaction_amount: 19.9 });
  await hook(a); await hook(b); a.status = 'refunded'; await hook(a); assert.strictEqual((await as(bia, 'reval_home')).open, true);
  b.status = 'refunded'; await hook(b); assert.strictEqual((await as(bia, 'reval_home')).open, false);
});
test('pagamento desligado ou produto fora de venda: não começa', async () => {
  await as(adm, 'admin_product_set', { p_key: 'revalida', p_price: 990, p_active: false }); assert.match((await call(bia, { action: 'start', product: 'revalida' })).body.error, /não está à venda/); assert.strictEqual((await as(bia, 'reval_home')).selling, false);
  await as(adm, 'admin_product_set', { p_key: 'revalida', p_price: 1990, p_active: true }); await db.query("insert into settings(key, value) values ('app_sales', 'off') on conflict (key) do update set value = excluded.value"); assert.match((await call(bia, { action: 'start', product: 'revalida' })).body.error, /não está ligada/);
  await db.query("insert into settings(key, value) values ('app_sales', 'on') on conflict (key) do update set value = excluded.value");
});
test('treino: a certa só depois de responder, vale a primeira; anulada não conta', async () => {
  const { id } = await as(adm, 'reval_start', { p_exam: '2099-1', p_mode: 'treino' }); // a administração entra sem comprar
  assert.strictEqual((await as(adm, 'reval_start', { p_exam: '2099-1', p_mode: 'treino' })).id, id);
  assert.ok((await as(adm, 'reval_get', { p_run: id })).questions.every(q => !('right' in q)));
  assert.deepStrictEqual(await as(adm, 'reval_answer', { p_run: id, p_n: 1, p_opt: 2 }), { opt: 2, right: 0, talk: 0 }); assert.deepStrictEqual(await as(adm, 'reval_answer', { p_run: id, p_n: 1, p_opt: 0 }), { opt: 2, right: 0, talk: 0 });
  await as(adm, 'reval_answer', { p_run: id, p_n: 2, p_opt: 1 }); assert.strictEqual((await as(adm, 'reval_answer', { p_run: id, p_n: 4, p_opt: 1 })).right, null);
  const g = await as(adm, 'reval_get', { p_run: id }); assert.deepStrictEqual(g.questions.map(q => 'right' in q), [true, true, false, true]);
  await rejects(as(ana, 'reval_get', { p_run: id }), /./); for (const o of [4, -1, null]) await rejects(as(adm, 'reval_answer', { p_run: id, p_n: 3, p_opt: o }), /inválida/);
  const f = await as(adm, 'reval_finish', { p_run: id }); assert.deepStrictEqual([f.hits, f.valid, f.done], [1, 3, true]);
});
test('prova: não mostra a certa antes do fim, deixa trocar e fecha sozinha no fim do tempo', async () => {
  const { id } = await as(adm, 'reval_start', { p_exam: '2099-1', p_mode: 'prova' });
  assert.deepStrictEqual(await as(adm, 'reval_answer', { p_run: id, p_n: 1, p_opt: 2 }), { opt: 2 }); await as(adm, 'reval_answer', { p_run: id, p_n: 1, p_opt: 0 });
  const g = await as(adm, 'reval_get', { p_run: id }); assert.ok(!JSON.stringify(g).includes('right') && g.left > 299 * 60000);
  await db.query('update reval_runs set ends_at = _now() - 5000 where id = $1', [id]);
  assert.deepStrictEqual(await as(adm, 'reval_answer', { p_run: id, p_n: 2, p_opt: 1 }), { done: true });
  const x = (await as(adm, 'reval_home')).exams[0]; assert.deepStrictEqual([x.last.hits, x.last.valid, x.runs.length], [1, 3, 0]);
  assert.notStrictEqual((await as(adm, 'reval_start', { p_exam: '2099-1', p_mode: 'prova' })).id, id);
});
test('comentários: só quem tem o pacote e já viu a resposta; reenvio não repete; só o autor ou a moderação apaga', async () => {
  const buy = async (u, k) => db.query("insert into app_sales(user_id, product, amount, hash, status, created_at, paid_at) values ($1, 'revalida', 1990, $2, 'paid', _now(), _now())", [u, k]);
  const caio = await signup('caio'), leo = await signup('leo'), mia = await signup('mia'); await buy(caio, 'p801-aaaaaaaaaaaaaaaaaaaaaaaa'); await buy(leo, 'p802-aaaaaaaaaaaaaaaaaaaaaaaa');
  const run_ = async (u, m) => (await as(u, 'reval_start', { p_exam: '2099-1', p_mode: m })).id, say = (u, r, n, t, k) => as(u, 'reval_comment', { p_run: r, p_n: n, p_text: t, p_key: k || 'k' + Math.random() }), list = (u, r, n) => as(u, 'reval_comments', { p_run: r, p_n: n });
  const c = await run_(caio, 'treino'), l = await run_(leo, 'prova');
  // Antes de responder: nem lê, nem escreve, nem sabe quantos há.
  await rejects(list(caio, c, 1), /Responda a questão/); await rejects(say(caio, c, 1, 'oi'), /Responda a questão/);
  await as(caio, 'reval_answer', { p_run: c, p_n: 1, p_opt: 0 }); assert.deepStrictEqual(await list(caio, c, 1), []);
  await say(caio, c, 1, 'A pista está no exame', 'k1'); await say(caio, c, 1, 'A pista está no exame', 'k1'); assert.strictEqual((await list(caio, c, 1)).length, 1);
  await rejects(say(caio, c, 1, ' \u200b '), /Escreva/); await rejects(say(caio, c, 1, 'x'.repeat(1001)), /máximo/); await rejects(say(caio, c, 2, 'oi'), /Responda a questão/); await rejects(list(caio, c, 99), /não encontrada/);
  // Prova em andamento: fechada mesmo na questão respondida.
  assert.ok(!('talk' in await as(leo, 'reval_answer', { p_run: l, p_n: 1, p_opt: 0 }))); await rejects(list(leo, l, 1), /entregar a prova/); await rejects(say(leo, l, 1, 'oi'), /entregar a prova/); assert.ok(!JSON.stringify(await as(leo, 'reval_get', { p_run: l })).includes('talk'));
  const f = await as(leo, 'reval_finish', { p_run: l }); assert.deepStrictEqual(f.questions.map(q => q.talk), [1, 0, 0, 0]);
  const x = (await list(leo, l, 1))[0]; assert.deepStrictEqual([x.text, x.mine, x.author.id], ['A pista está no exame', false, caio]); assert.ok(!JSON.stringify(x).includes('@r.com'));
  // Quem não comprou não entra, nem pela prova de outra pessoa; a tabela é fechada.
  await rejects(list(mia, l, 1), /não encontrada/); await rejects(say(mia, l, 1, 'oi'), /não encontrada/); await rejects(list(caio, l, 1), /não encontrada/);
  await db.query('begin; set local role authenticated'); await rejects(db.query('select * from reval_comments'), /permission denied/); await db.query('rollback');
  await rejects(as(leo, 'reval_comment_delete', { p_id: x.id }), /não encontrado/); await say(leo, l, 1, 'Concordo');
  await as(caio, 'reval_comment_delete', { p_id: x.id }); assert.deepStrictEqual((await list(caio, c, 1)).map(y => y.text), ['Concordo']);
  await as(adm, 'reval_comment_delete', { p_id: (await list(leo, l, 1))[0].id }); assert.deepStrictEqual(await list(leo, l, 1), []);
  assert.strictEqual((await db.query("select count(*)::int n from audit_log where action = 'remove_reval_comment'")).rows[0].n, 1);
  // Recarregar a prova não apaga a conversa; estorno fecha.
  await say(caio, c, 1, 'De novo'); await db.query(read('revalida.sql')); await db.query(sql(EX)); assert.strictEqual((await list(caio, c, 1)).length, 1);
  await db.query("update app_sales set status = 'reversed' where user_id = $1", [caio]); await rejects(list(caio, c, 1), /depois da compra/);
});
test('Enare: pacote separado, mais barato, com 5 alternativas; um não abre o outro', async () => {
  const eva = await signup('eva'), home = (u, p) => as(u, 'reval_home', p ? { p_product: p } : {});
  const x = await home(eva, 'enare'); assert.deepStrictEqual([x.open, x.price, x.selling, x.exams.map(e => [e.key, e.n, e.minutes])], [false, 990, true, [['enare-2099', 2, 240]]]); assert.ok(!JSON.stringify(x).includes('Enare 1?'));
  assert.deepStrictEqual((await home(eva)).exams.map(e => e.key), ['2099-1']); assert.deepStrictEqual(await home(eva, 'revalida'), await home(eva)); await rejects(home(eva, 'rodadas_10'), /não encontrado/);
  const s = await call(eva, { action: 'start', product: 'enare' }); assert.strictEqual(mp.last().items[0].unit_price, 9.9); await hook(mp.pay(s.body.hash));
  assert.deepStrictEqual([(await home(eva, 'enare')).open, (await home(eva)).open], [true, false]); await rejects(as(eva, 'reval_start', { p_exam: '2099-1', p_mode: 'treino' }), /provas do Revalida abrem depois da compra/);
  const { id } = await as(eva, 'reval_start', { p_exam: 'enare-2099', p_mode: 'treino' }); assert.deepStrictEqual(await as(eva, 'reval_answer', { p_run: id, p_n: 1, p_opt: 4 }), { opt: 4, right: 4, talk: 0 }); await rejects(as(eva, 'reval_answer', { p_run: id, p_n: 2, p_opt: 5 }), /inválida/);
  // Quem só tem o Revalida não entra no Enare, e o estorno de um não mexe no outro.
  const gil = await signup('gil'); await db.query("insert into app_sales(user_id, product, amount, hash, status, created_at, paid_at) values ($1, 'revalida', 1990, 'p701-aaaaaaaaaaaaaaaaaaaaaaaa', 'paid', _now(), _now())", [gil]);
  assert.deepStrictEqual([(await home(gil)).open, (await home(gil, 'enare')).open], [true, false]); await rejects(as(gil, 'reval_start', { p_exam: 'enare-2099', p_mode: 'prova' }), /provas do Enare abrem depois da compra/);
  await db.query("update app_sales set status = 'reversed' where user_id = $1", [eva]); await rejects(as(eva, 'reval_get', { p_run: id }), /provas do Enare abrem depois da compra/); assert.strictEqual((await home(gil)).open, true);
});
test('banco de antes do Enare: a atualização mantém as provas e o treino em andamento', async () => {
  const { execFileSync } = require('node:child_process'); let old; try { old = execFileSync('git', ['show', '4ec1e18:supabase/revalida.sql'], { cwd: path.join(__dirname, '..'), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); } catch { return; } // cópia sem histórico
  const n2 = name + '_old', a = new Client({ connectionString: base }); await a.connect(); await a.query(`drop database if exists "${n2}"`); await a.query(`create database "${n2}"`);
  const c = new Client({ connectionString: base.replace(/\/([^/?]+)(\?|$)/, `/${n2}$2`) }); await c.connect();
  for (const q of [read('test/stubs.sql'), read('schema.sql'), read('produtos.sql'), old]) await c.query(q);
  await c.query("insert into reval_exams(key, title, source, url, active) values ('2099-1', 'x', 'y', 'z', true); insert into reval_questions values ('2099-1', 1, '[]', '[]', 3); update app_products set price = 2500, active = true where key = 'revalida'");
  await c.query(read('revalida.sql')); await c.query(sql(EX));
  assert.deepStrictEqual((await c.query("select e.product, count(*)::int n from reval_exams e join reval_questions q on q.exam = e.key group by 1 order by 1")).rows, [{ product: 'enare', n: 2 }, { product: 'revalida', n: 4 }]);
  assert.deepStrictEqual((await c.query("select key, price::int, active from app_products where key in ('enare', 'revalida') order by key")).rows, [{ key: 'enare', price: 990, active: false }, { key: 'revalida', price: 2500, active: true }]);
  await c.end(); await a.query(`drop database "${n2}"`); await a.end();
});
