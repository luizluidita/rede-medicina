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
  await db.query('drop schema if exists public cascade; create schema public; grant usage on schema public to anon, authenticated;');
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
