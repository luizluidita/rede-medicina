'use strict';
// Testa as regras do banco num PostgreSQL local com o mínimo do Supabase simulado (stubs.sql).
// Uso: TEST_DB=postgres://postgres:postgres@localhost/mtest npm test
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { Client } = require('pg');

const url = process.env.TEST_DB || 'postgres://postgres:postgres@localhost/mtest';
const db = new Client({ connectionString: url });

async function fresh() {
  await db.query('drop schema if exists public cascade; create schema public;');
  await db.query('drop schema if exists auth cascade; drop schema if exists storage cascade; drop schema if exists vault cascade;');
  await db.query(fs.readFileSync(path.join(__dirname, 'stubs.sql'), 'utf8'));
  await db.query(fs.readFileSync(path.join(__dirname, '..', 'schema.sql'), 'utf8'));
  await db.query(fs.readFileSync(path.join(__dirname, '..', 'schema.sql'), 'utf8')); // rodar 2x não pode quebrar
}

// Executa uma função como o usuário logado (papel "authenticated", igual ao app).
async function as(uid, fn, ...args) {
  await db.query('begin');
  try {
    await db.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: uid })]);
    await db.query('set local role authenticated');
    const ph = args.map((_, i) => '$' + (i + 1)).join(',');
    const r = await db.query(`select public.${fn}(${ph}) as r`, args);
    await db.query('commit');
    return r.rows[0].r;
  } catch (e) { await db.query('rollback'); throw e; }
}
async function signup(email, name, meta = { adult: true, accept_terms: true, faculty: 'UNA' }) {
  const r = await db.query('insert into auth.users(email, raw_user_meta_data) values ($1, $2) returning id', [email, { name, ...meta }]);
  return r.rows[0].id;
}
const rejects = (p, re) => assert.rejects(p, e => (re ? re.test(e.message) : true));

let admin, ana, bia;
test.before(async () => { await db.connect(); await fresh(); });
test.after(() => db.end());

test('primeira conta vira admin; perfil criado pelo cadastro', async () => {
  admin = await signup('admin@t.com', 'Admin Teste');
  ana = await signup('ana@t.com', 'Ana Benítez');
  bia = await signup('bia@t.com', 'Bia Teste');
  assert.strictEqual((await as(admin, 'get_me')).role, 'admin');
  const a = await as(ana, 'get_me');
  assert.strictEqual(a.role, 'user');
  assert.strictEqual(a.username, 'ana.benitez');
  assert.strictEqual(a.needs_terms, false);
});

test('sem login e tabelas fechadas para o app', async () => {
  await rejects(as(null, 'get_me'), /Entre na sua conta/);
  await rejects((async () => { await db.query('begin'); await db.query('set local role authenticated'); try { await db.query('select * from public.posts'); } finally { await db.query('rollback'); } })(), /permission denied/);
  await rejects(as(ana, '_msg_key'), /permission denied/);
});

test('login Google: exige aceitar termos antes de usar', async () => {
  const g = await signup('g@t.com', 'Gabi Google', {});
  assert.strictEqual((await as(g, 'get_me')).needs_terms, true);
  await rejects(as(g, 'feed', null), /18 anos/);
  await as(g, 'accept_terms', true, true);
  assert.ok((await as(g, 'feed', null)).posts);
});

test('post anônimo não revela o autor, só para a administração', async () => {
  const p = await as(ana, 'create_post', { type: 'text', text: 'segredo', anon: true, show_faculty: true });
  const seen = await as(bia, 'get_post', p.id);
  assert.strictEqual(seen.author, null);
  assert.strictEqual(seen.anon_faculty, 'UNA');
  assert.strictEqual(seen.comments_open, false);
  assert.ok(!JSON.stringify(seen).includes('Ana'));
  const prof = await as(bia, 'get_profile', ana);
  assert.strictEqual(prof.posts.length, 0);
  await rejects(as(bia, 'admin_reveal', p.id), /Apenas/);
  assert.strictEqual((await as(admin, 'admin_reveal', p.id)).name, 'Ana Benítez');
  assert.strictEqual((await db.query("select count(*)::int n from audit_log where action = 'reveal_anon_author'")).rows[0].n, 1);
  // autor comentando no próprio anônimo aparece como "Autor (anônimo)"
  await as(ana, 'set_comments_open', p.id, true);
  await as(ana, 'add_comment', p.id, 'sou eu');
  const cm = await as(bia, 'list_comments', p.id);
  assert.strictEqual(cm[0].author, null); assert.strictEqual(cm[0].anon_author, true);
});

test('reações, fofoca, enquete, salvar', async () => {
  const p = await as(ana, 'create_post', { type: 'poll', text: 'Qual?', options: ['A', 'B', ' '] });
  assert.strictEqual(p.poll.options.length, 2);
  let r = await as(bia, 'react', p.id, 1);
  assert.deepStrictEqual([r.up, r.dn, r.my], [1, 0, 1]);
  r = await as(bia, 'react', p.id, -1);
  assert.deepStrictEqual([r.up, r.dn], [0, 1]);
  r = await as(bia, 'toggle_fofoca', p.id); assert.strictEqual(r.fofoca, 1);
  r = await as(bia, 'vote', p.id, p.poll.options[1].id); assert.strictEqual(r.poll.total, 1);
  r = await as(bia, 'toggle_save', p.id); assert.strictEqual(r.saved, true);
  assert.strictEqual((await as(bia, 'my_posts', 'saved')).length, 1);
  await rejects(as(ana, 'create_post', { type: 'poll', text: 'x', options: ['só uma'] }), /2 a 6/);
});

test('comentários travados pelo autor', async () => {
  const p = await as(ana, 'create_post', { type: 'text', text: 'post' });
  await as(bia, 'add_comment', p.id, 'oi');
  await rejects(as(bia, 'set_comments_open', p.id, false), /Só o autor/);
  await as(ana, 'set_comments_open', p.id, false);
  await rejects(as(bia, 'add_comment', p.id, 'oi'), /travados/);
});

test('ocultação automática por denúncias e moderação', async () => {
  await as(admin, 'admin_set_threshold', 2);
  const p = await as(ana, 'create_post', { type: 'text', text: 'spam' });
  await as(bia, 'report_post', p.id, 'Spam ou golpe');
  assert.strictEqual((await as(bia, 'get_post', p.id)).hidden, false);
  const carla = await signup('carla@t.com', 'Carla');
  await as(carla, 'report_post', p.id, 'Spam ou golpe');
  const h = await as(bia, 'get_post', p.id);
  assert.strictEqual(h.hidden, true); assert.strictEqual(h.text, undefined);
  const reps = await as(admin, 'admin_reports');
  assert.strictEqual(reps[0].count, 2); assert.strictEqual(reps[0].reasons['Spam ou golpe'], 2);
  await rejects(as(bia, 'admin_reports'), /Apenas/);
  await as(admin, 'admin_moderate', p.id, 'restore');
  assert.strictEqual((await as(bia, 'get_post', p.id)).hidden, false);
  await as(admin, 'admin_moderate', p.id, 'remove');
  await rejects(as(bia, 'get_post', p.id), /removida/);
});

test('ranking e comunidade sem vazar anônimos', async () => {
  const r = await as(bia, 'ranking', 'week');
  assert.ok(Array.isArray(r));
  const top = await as(bia, 'list_users', 'top', '');
  assert.ok(Array.isArray(top.users));
  const busca = await as(bia, 'list_users', '', 'ana');
  assert.strictEqual(busca.users[0].name, 'Ana Benítez');
  assert.strictEqual(busca.users[0].email, undefined, 'e-mail não aparece para usuários');
});

test('chat: criptografado, temporárias somem para usuários mas ficam no backup', async () => {
  const c = await as(ana, 'open_conversation', bia);
  assert.strictEqual((await as(bia, 'open_conversation', ana)).id, c.id);
  await as(ana, 'set_timer', c.id, 3600);
  const m = await as(ana, 'send_message', c.id, 'mensagem secreta', null);
  const row = (await db.query('select * from messages where id = $1', [m.id])).rows[0];
  assert.ok(!row.body_enc.toString('latin1').includes('secreta'), 'texto criptografado');
  assert.strictEqual(row.timer_seconds, 3600);
  assert.strictEqual((await as(bia, 'get_me')).unread, 1);
  const convs = await as(bia, 'list_conversations');
  assert.strictEqual(convs[0].unread, 1);
  const list = await as(bia, 'get_messages', c.id, 0);
  assert.ok(list.messages.some(x => x.text === 'mensagem secreta'));
  const exp = (await db.query('select expires_at from messages where id = $1', [m.id])).rows[0].expires_at;
  assert.ok(Number(exp) > Date.now());
  await db.query('update messages set expires_at = 1 where id = $1', [m.id]);
  const after = await as(bia, 'get_messages', c.id, 0);
  assert.ok(!after.messages.some(x => x.id === m.id));
  assert.ok(!after.visible.includes(m.id));
  assert.strictEqual((await db.query('select count(*)::int n from messages where id = $1', [m.id])).rows[0].n, 1, 'continua no backup');
  const carol = await signup('carol@t.com', 'Carol');
  await rejects(as(carol, 'get_messages', c.id, 0), /não encontrada/);
  await rejects(as(ana, 'send_message', c.id, '', { path: '999/x.png', name: 'x.png', mime: 'image/png', size: 1 }), /inválido/);
  const f = await as(ana, 'send_message', c.id, '', { path: c.id + '/x.png', name: 'x.png', mime: 'image/png', size: 10 });
  assert.strictEqual(f.file.image, true);
  await as(ana, 'delete_message', f.id);
  assert.ok(!(await as(bia, 'get_messages', c.id, 0)).visible.includes(f.id));
});

test('regras do Storage: chat só para participantes', async () => {
  const c = await as(ana, 'open_conversation', bia);
  const carol = (await db.query("select id from profiles where email = 'carol@t.com'")).rows[0].id;
  assert.strictEqual(await as(ana, 'is_participant', String(c.id)), true);
  assert.strictEqual(await as(carol, 'is_participant', String(c.id)), false);
});

test('status online: quem esconde não vê o dos outros', async () => {
  await as(bia, 'update_me', { show_online: false });
  const r = await as(bia, 'list_users', 'online', '');
  assert.strictEqual(r.users.length, 0); assert.strictEqual(r.hidden_self, true);
  const v = await as(ana, 'list_users', 'online', '');
  assert.ok(!v.users.some(u => u.name === 'Bia Teste'));
});

test('perfil: editar e nome de usuário único', async () => {
  const me = await as(ana, 'update_me', { name: 'Ana B.', bio: 'Oi', semester: '5º', username: 'ana_b' });
  assert.strictEqual(me.username, 'ana_b');
  await rejects(as(bia, 'update_me', { username: 'ana_b' }), /em uso/);
  await rejects(as(bia, 'update_me', { username: 'A!' }), /3 a 24/);
});

test('selo de verificado, moderadores e suspensão', async () => {
  await as(ana, 'request_verify', false);
  assert.ok((await as(admin, 'admin_verifications')).some(u => u.id === ana));
  await as(admin, 'admin_verify', ana, true);
  assert.strictEqual((await as(ana, 'get_me')).verified, true);
  await rejects(as(ana, 'admin_reports'), /Apenas/);
  await as(admin, 'admin_set_role', ana, 'mod');
  assert.ok(Array.isArray(await as(ana, 'admin_reports')));
  await rejects(as(ana, 'admin_reveal', 1), /Apenas administração/);
  assert.strictEqual((await as(admin, 'admin_users', '', 'mod')).length, 1);
  await as(admin, 'admin_ban', bia, true);
  await rejects(as(bia, 'get_me'), /suspensa/);
  await rejects(as(admin, 'admin_ban', admin, true), /Não é possível/);
});

// ---------------- Loja: Materiais de estudo ----------------
const FILE = { path: '11111111-2222-3333-4444-555555555555/resumo.pdf', name: 'resumo.pdf', size: 1234, mime: 'application/pdf' };
const base = { category: 'resumo', title: 'Resumo de Anatomia', description: 'Resumo completo do primeiro bimestre.', price: 45000, declared: true, file: FILE };
let vend, comp, outro;

test('loja: anunciar exige declaração, preço e arquivo ou link', async () => {
  vend = await signup('vend@t.com', 'Vera Vendedora');
  comp = await signup('comp@t.com', 'Caio Comprador');
  outro = await signup('outro@t.com', 'Olga Outra');
  await rejects(as(vend, 'shop_save', { ...base, declared: false }), /feito por você/);
  await rejects(as(vend, 'shop_save', { ...base, price: 10 }), /preço/);
  await rejects(as(vend, 'shop_save', { ...base, file: null }), /arquivo do material ou informe o link/);
  await rejects(as(vend, 'shop_save', { ...base, file: { ...FILE, path: 'x.pdf' } }), /inválido/);
  await rejects(as(vend, 'shop_save', { ...base, file: null, link: 'http://inseguro.com' }), /https/);
  const mon = await as(vend, 'shop_save', { category: 'monitoria', title: 'Monitoria de Fisiologia', description: 'Aula particular de uma hora.', price: 80000, declared: true });
  assert.strictEqual(mon.service, true);
  const l = await as(vend, 'shop_save', base);
  assert.strictEqual(l.seller.name, 'Vera Vendedora');
  assert.strictEqual(l.access.file.path, FILE.path, 'dono vê o próprio arquivo');
  const ed = await as(vend, 'shop_save', { price: 50000, status: 'paused' }, l.id);
  assert.strictEqual(ed.price, 50000); assert.strictEqual(ed.status, 'paused');
  assert.ok(!(await as(comp, 'shop_list', {})).items.some(x => x.id === l.id), 'pausado some da loja');
  await rejects(as(comp, 'shop_save', { title: 'Hackeado' }, l.id), /não encontrado/);
  await as(vend, 'shop_save', { status: 'active' }, l.id);
  const lst = await as(comp, 'shop_list', { category: 'resumo', q: 'anatomia' });
  assert.strictEqual(lst.items.length, 1);
  assert.strictEqual(JSON.stringify(lst).includes(FILE.path), false, 'lista nunca traz o arquivo');
});

test('loja: filtros por semestre, faculdade e matéria', async () => {
  const fv = await signup('filtro@t.com', 'Fabi Filtro', { adult: true, accept_terms: true, faculty: 'UPE' });
  const mk = (title, extra) => as(fv, 'shop_save', { ...base, title, ...extra });
  const a = await mk('Filtro A', { semester: '3', subject: 'Histologia' });
  const b = await mk('Filtro B', { semester: 4, subject: 'histologia ' });
  const c = await mk('Filtro C', { semester: 3, anon: true, show_faculty: false });
  const d = await mk('Filtro D', { anon: true, show_faculty: true });
  const ids = async f => (await as(comp, 'shop_list', { q: 'filtro', ...f })).items.map(x => x.id).sort((x, y) => x - y);
  assert.strictEqual(a.semester, 3); assert.strictEqual(d.semester, null);
  assert.deepStrictEqual(await ids({}), [a.id, b.id, c.id, d.id]);
  assert.deepStrictEqual(await ids({ semester: '', faculty: '', subject: '' }), [a.id, b.id, c.id, d.id]);
  for (const sort of ['new', 'top']) {
    assert.deepStrictEqual(await ids({ sort, semester: '3' }), [a.id, c.id]);
    assert.deepStrictEqual(await ids({ sort, faculty: 'UPE' }), [a.id, b.id, d.id], 'anônimo que escondeu a faculdade não aparece no filtro');
    assert.deepStrictEqual(await ids({ sort, subject: 'HISTOLOGIA' }), [a.id, b.id]);
    assert.deepStrictEqual(await ids({ sort, semester: '3', faculty: 'UPE', subject: 'Histologia' }), [a.id]);
  }
  assert.strictEqual((await as(comp, 'shop_list', {})).subjects.filter(s => /histologia/i.test(s)).length, 1, 'matéria não repete');
  for (const semester of [0, 13, 'abc']) await rejects(mk('Filtro E', { semester }), /1 a 12/);
  assert.strictEqual((await as(fv, 'shop_save', { price: 2000 }, a.id)).semester, 3, 'editar outro campo mantém o semestre');
  assert.strictEqual((await as(fv, 'shop_save', { semester: '' }, a.id)).semester, null);
  for (const l of [a, b, c, d]) await as(fv, 'shop_remove', l.id);
});

test('loja: comprar pelo chat, liberar acesso, compra invisível para os outros', async () => {
  const l = (await as(comp, 'shop_list', { q: 'anatomia' })).items[0];
  const before = await as(comp, 'shop_get', l.id);
  assert.strictEqual(before.access, null, 'sem acesso antes de comprar');
  assert.strictEqual(await as(comp, 'shop_can_read', FILE.path), false);
  await rejects(as(vend, 'shop_order', l.id), /é seu/);
  const o = await as(comp, 'shop_order', l.id);
  assert.strictEqual(o.status, 'pending'); assert.strictEqual(o.role, 'buyer'); assert.strictEqual(o.buyer, null);
  assert.strictEqual((await as(comp, 'shop_order', l.id)).id, o.id, 'pedido repetido devolve o mesmo');
  // novidades: vendedor vê pedido pendente; conversa mostra o pedido
  assert.strictEqual((await as(vend, 'ping', 0, 0)).shop_orders, 1);
  const cv = await as(vend, 'get_conversation', o.conv_id);
  assert.strictEqual(cv.orders.length, 1); assert.strictEqual(cv.orders[0].buyer.name, 'Caio Comprador');
  assert.strictEqual(cv.other.name, 'Caio Comprador');
  const msgs = await as(vend, 'get_messages', o.conv_id, 0);
  assert.ok(/Pedido de compra: “Resumo de Anatomia” por Gs\. 50\.000/.test(msgs.messages[0].text));
  // só o vendedor libera
  await rejects(as(comp, 'shop_order_action', o.id, 'release'), /não permitida/);
  await rejects(as(outro, 'shop_order_action', o.id, 'release'), /não encontrado/);
  await rejects(as(comp, 'shop_review', o.id, 5, 'antes'), /Só quem comprou/);
  const rel = await as(vend, 'shop_order_action', o.id, 'release');
  assert.strictEqual(rel.status, 'released');
  assert.strictEqual((await as(comp, 'ping', 0, 0)).shop_released, 1);
  const after = await as(comp, 'shop_get', l.id);
  assert.strictEqual(after.access.file.path, FILE.path);
  assert.strictEqual(await as(comp, 'shop_can_read', FILE.path), true);
  assert.strictEqual(await as(outro, 'shop_can_read', FILE.path), false);
  assert.strictEqual((await as(comp, 'shop_mine', 'purchases')).length, 1);
  assert.strictEqual((await as(comp, 'ping', 0, 0)).shop_released, 0, 'visto depois de abrir Compras');
  // terceiros não veem compra nem comprador
  const third = await as(outro, 'shop_get', l.id);
  assert.strictEqual(third.access, null); assert.strictEqual(third.my_order, null); assert.strictEqual(third.sales, undefined);
  assert.ok(!JSON.stringify(third).includes('Caio'));
  assert.strictEqual((await as(outro, 'shop_mine', 'purchases')).length, 0);
  await rejects(as(outro, 'get_conversation', o.conv_id), /não encontrada/);
  const sales = await as(vend, 'shop_mine', 'sales');
  assert.strictEqual(sales.total, 1); assert.strictEqual(sales.orders[0].buyer.name, 'Caio Comprador');
  // avaliação e reputação
  await rejects(as(outro, 'shop_review', o.id, 5, 'x'), /Só quem comprou/);
  await rejects(as(comp, 'shop_review', o.id, 9, 'x'), /1 a 5/);
  await as(comp, 'shop_review', o.id, 4, 'Muito bom');
  const rv = await as(comp, 'shop_review', o.id, 5, 'Excelente');
  assert.strictEqual(rv.rating.count, 1); assert.strictEqual(Number(rv.rating.avg), 5);
  assert.ok(!JSON.stringify((await as(outro, 'shop_get', l.id)).reviews).includes('Caio'), 'avaliação sem nome');
  const prof = await as(outro, 'get_profile', vend);
  assert.strictEqual(prof.seller_rating.count, 1); assert.strictEqual(prof.listings.length, 2);
  // registro pronto para o pagamento dentro do app
  const row = (await db.query('select payment_method, payment_status, fee_amount from orders where id = $1', [o.id])).rows[0];
  assert.deepStrictEqual([row.payment_method, row.payment_status, Number(row.fee_amount)], ['direct', 'confirmed_by_seller', 0]);
});

test('loja: anúncio anônimo esconde o vendedor no anúncio e na conversa', async () => {
  const l = await as(vend, 'shop_save', { ...base, title: 'Flashcards secretos', category: 'flashcards', anon: true, show_faculty: true, link: 'https://drive.exemplo.com/abc', file: null });
  const seen = await as(comp, 'shop_get', l.id);
  assert.strictEqual(seen.seller, null); assert.strictEqual(seen.anon_faculty, 'UNA'); assert.strictEqual(seen.seller_rating, null);
  assert.ok(!JSON.stringify(seen).includes('Vera') && !JSON.stringify(seen).includes(vend) && !JSON.stringify(seen).includes('drive.exemplo'));
  assert.ok(!(await as(comp, 'get_profile', vend)).listings.some(x => x.id === l.id), 'não aparece no perfil');
  const normal = await as(comp, 'open_conversation', vend);
  const o = await as(comp, 'shop_order', l.id);
  assert.notStrictEqual(o.conv_id, normal.id, 'conversa separada da conversa normal');
  const cv = await as(comp, 'get_conversation', o.conv_id);
  assert.strictEqual(cv.other.name, 'Vendedor anônimo'); assert.strictEqual(cv.other.id, null); assert.strictEqual(cv.anon_me, false);
  assert.strictEqual((await as(vend, 'get_conversation', o.conv_id)).anon_me, true);
  await as(vend, 'send_message', o.conv_id, 'pode pagar por transferência', null);
  await as(vend, 'set_timer', o.conv_id, 3600);
  await as(vend, 'set_timer', o.conv_id, 0);
  const all = JSON.stringify([(await as(comp, 'list_conversations')).find(x => x.id === o.conv_id), await as(comp, 'get_messages', o.conv_id, 0), await as(comp, 'shop_mine', 'purchases')]);
  assert.ok(!all.includes('Vera') && !all.includes(vend), 'nada revela o vendedor');
  assert.ok(all.includes('O vendedor ativou'));
  await as(vend, 'shop_order_action', o.id, 'release');
  assert.strictEqual((await as(comp, 'shop_get', l.id)).access.link, 'https://drive.exemplo.com/abc');
  // só a administração identifica, e fica registrado
  await rejects(as(ana, 'admin_shop_reveal', l.id), /Apenas administração/);
  assert.strictEqual((await as(admin, 'admin_shop_reveal', l.id)).name, 'Vera Vendedora');
  assert.strictEqual((await db.query("select count(*)::int n from audit_log where action = 'reveal_anon_seller'")).rows[0].n, 1);
});

test('loja: cancelar, recusar, encerrar anúncio e denúncias', async () => {
  const l = await as(vend, 'shop_save', { ...base, title: 'Mapa mental de Bioquímica', category: 'mapa' });
  let o = await as(outro, 'shop_order', l.id);
  assert.strictEqual((await as(outro, 'shop_order_action', o.id, 'cancel')).status, 'cancelled');
  await rejects(as(vend, 'shop_order_action', o.id, 'release'), /já foi concluído/);
  o = await as(outro, 'shop_order', l.id);
  assert.strictEqual((await as(vend, 'shop_order_action', o.id, 'refuse')).cancelled_by, 'seller');
  o = await as(outro, 'shop_order', l.id);
  await as(vend, 'shop_remove', l.id);
  assert.strictEqual((await db.query('select status from orders where id = $1', [o.id])).rows[0].status, 'cancelled');
  await rejects(as(outro, 'shop_get', l.id), /não está mais disponível/);
  // quem já comprou continua com acesso depois de o anúncio sair do ar
  const first = (await as(comp, 'shop_mine', 'purchases')).find(x => x.listing.title === 'Resumo de Anatomia');
  await as(vend, 'shop_remove', first.listing.id);
  assert.strictEqual((await as(comp, 'shop_get', first.listing.id)).access.file.path, FILE.path);
  // denúncias ocultam automaticamente (limite 2 definido antes) e a moderação decide
  const d = await as(vend, 'shop_save', { ...base, title: 'Prova oficial vazada' });
  await rejects(as(vend, 'shop_report', d.id, 'Outro motivo'), /próprio anúncio/);
  await as(comp, 'shop_report', d.id, 'Prova oficial ou material de terceiros');
  await as(outro, 'shop_report', d.id, 'Prova oficial ou material de terceiros');
  assert.ok(!(await as(comp, 'shop_list', {})).items.some(x => x.id === d.id));
  const reps = await as(ana, 'admin_shop_reports');
  assert.strictEqual(reps[0].count, 2); assert.strictEqual(reps[0].auto_hidden, true);
  await rejects(as(comp, 'admin_shop_reports'), /Apenas/);
  await as(ana, 'admin_shop_moderate', d.id, 'remove');
  assert.strictEqual((await as(ana, 'admin_shop_reports')).length, 0);
});

test('ponto de novidades: feed e loja desde a última visita', async () => {
  const p0 = await as(comp, 'ping', null, null);
  assert.strictEqual(p0.feed_new, 0); assert.strictEqual(p0.shop_new, 0);
  await as(vend, 'create_post', { type: 'text', text: 'post novo' });
  await as(vend, 'shop_save', { ...base, title: 'Questões comentadas', category: 'questoes' });
  const p1 = await as(comp, 'ping', p0.feed_top, p0.shop_top);
  assert.strictEqual(p1.feed_new, 1); assert.strictEqual(p1.shop_new, 1);
  const mine = await as(vend, 'ping', p0.feed_top, p0.shop_top);
  assert.strictEqual(mine.feed_new, 0, 'o que eu mesmo publiquei não conta'); assert.strictEqual(mine.shop_new, 0);
  const p2 = await as(comp, 'ping', p1.feed_top, p1.shop_top);
  assert.strictEqual(p2.feed_new, 0); assert.strictEqual(p2.shop_new, 0);
});

test('alunos de teste: entram com conteúdo e saem sem tocar em conta real', async () => {
  const sql = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
  const tables = ['profiles', 'posts', 'poll_options', 'poll_votes', 'reactions', 'fofocas', 'comments', 'reports', 'saved', 'conversations', 'messages', 'listings', 'orders', 'listing_reviews', 'listing_reports'];
  const snap = async () => { const o = {}; for (const t of tables) o[t] = (await db.query(`select md5(coalesce(string_agg(x::text, '|' order by x::text), '')) h, count(*)::int n from public.${t} x`)).rows[0]; return o; };
  const real = await signup('real.demo@t.com', 'Pessoa Real');
  const before = await snap();
  await db.query(sql('demo-alunos.sql'));
  await db.query(sql('demo-alunos.sql')); // rodar 2x não duplica
  const demo = (await db.query("select p.* from public.profiles p join auth.users u on u.id = p.id where u.raw_app_meta_data->>'demo' = 'alunos-20'")).rows;
  assert.strictEqual(demo.length, 20);
  assert.ok(demo.every(p => p.role === 'user' && p.semester && p.faculty));
  const now = (await db.query('select public._now() n')).rows[0].n;
  for (const t of ['posts', 'comments', 'reactions', 'messages', 'listings', 'orders', 'listing_reviews'])
    assert.strictEqual((await db.query(`select count(*)::int n from public.${t} where created_at > $1`, [now])).rows[0].n, 0, t + ' no futuro');
  assert.strictEqual((await db.query('select count(*)::int n from public.poll_options where length(label) > 80')).rows[0].n, 0);
  assert.strictEqual((await db.query('select count(*)::int n from public.comments where length(text) > 1000')).rows[0].n, 0);
  const feed = (await as(real, 'feed', null)).posts;
  assert.ok(feed.some(p => p.type === 'poll' && p.poll.total > 10));
  // Uma pessoa real interage com o conteúdo de teste e depois tudo é apagado.
  await as(real, 'react', feed[0].id, 1);
  await as(real, 'add_comment', feed[0].id, 'oi');
  const conv = await as(real, 'open_conversation', demo[0].id);
  await as(real, 'send_message', conv.id, 'oi', null);
  // Rodada diária: alunos respondem uns aos outros e à pessoa real.
  await db.query(sql('demo-agentes.sql'));
  await db.query(sql('demo-agentes.sql'));
  const meu = await as(real, 'create_post', { type: 'text', text: 'Alguém acordado?' });
  const resumo = (await db.query('select demo.resumo() r')).rows[0].r;
  assert.ok(resumo.includes(`#${meu.id} REAL:Pessoa`) && resumo.length < 9000, 'resumo curto: ' + resumo.length);
  assert.ok(!resumo.includes('leandro: Alguém mais trava'), 'não mostra autor anônimo');
  const rodada = j => db.query('select demo.rodada($1) r', [JSON.stringify(j)]);
  await rejects(rodada({}), /contas de verdade/);
  await db.query('update demo.limites set max_contas = 1000');
  await rejects(rodada({ com: [['#' + meu.id, 'pessoa.real', 'oi']] }), /Aluno desconhecido/);
  const r = (await rodada({
    posts: [{ u: 'rafael', min: 180, t: '🩺 Questão do dia · FÁCIL\n\nTeste?', o: ['A', 'B', 'C'], ok: 1 }],
    com: [['#' + meu.id, 'caio', 'Eu!'], ['n1', 'beatriz', 'Votei na B'], ['n1', 'rafael', 'Boa']],
    chat: [['rafael+vinicius', 'rafael', 'Parabéns!'], ['caio+yasmin', 'caio', 'Me passa a tabela?'], ['caio+yasmin', 'yasmin', 'Passo']],
  })).rows[0].r;
  assert.deepStrictEqual(r, { posts: 1, comentarios: 3, mensagens: 3 });
  assert.strictEqual((await as(real, 'list_comments', meu.id))[0].author.username, 'caio.menezes');
  const q = (await as(real, 'feed', null)).posts[0];
  assert.ok(q.poll.total >= 9 && q.up > 0);
  await rejects(rodada({}), /já foi feita/);
  await db.query("update demo.rodadas set em = now() - interval '1 day'; update demo.limites set max_rodadas = 1;");
  await rejects(rodada({}), /já terminaram/);
  await rejects((async () => { await db.query('begin'); await db.query('set local role authenticated'); try { await db.query('select demo.resumo()'); } finally { await db.query('rollback'); } })(), /permission denied/);
  await as(real, 'delete_post', meu.id);
  await db.query('delete from public.comments where post_id = $1', [meu.id]);
  await db.query('delete from public.reactions where post_id = $1', [meu.id]);
  await db.query('delete from public.posts where id = $1', [meu.id]);
  await db.query(sql('demo-remover.sql'));
  assert.deepStrictEqual(await snap(), before);
});
