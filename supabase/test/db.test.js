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

test('quiz: listas de abertos, encerrados e meus quizzes', async () => {
  const mk = u => as(u, 'create_post', { type: 'quiz', text: 'Lista?', options: ['Certa', 'Errada'], quiz: { kind: 'abcd', answer: 0, explain: 'Porque sim.' } });
  const a = await mk(ana), b = await mk(ana), c = await mk(ana), ids = async (u, k) => (await as(u, 'quiz_list', k, null)).posts.map(p => p.id);
  assert.deepStrictEqual(await ids(bia, 'open'), [c.id, b.id, a.id]); assert.deepStrictEqual(await ids(ana, 'open'), []); // o próprio não entra em abertos
  assert.deepStrictEqual(await ids(ana, 'mine'), [c.id, b.id, a.id]); assert.deepStrictEqual(await ids(bia, 'mine'), []);
  // fora do início: quiz não entra no feed nem em "publicações novas"; o app recebe quantos faltam responder
  assert.ok((await as(bia, 'feed', null)).posts.every(p => p.type !== 'quiz')); const pg = await as(bia, 'ping', 0, 0);
  assert.deepStrictEqual([pg.quiz_open, (await as(ana, 'ping', 0, 0)).quiz_open], [3, 0]); assert.ok(pg.feed_top < a.id); assert.strictEqual((await as(bia, 'ping', pg.feed_top, 0)).feed_new, 0);
  await as(bia, 'vote', a.id, a.quiz.options[0].id); await as(bia, 'vote', b.id, b.quiz.options[1].id);
  assert.deepStrictEqual(await ids(bia, 'open'), [c.id]); assert.strictEqual((await as(bia, 'ping', 0, 0)).quiz_open, 1); assert.deepStrictEqual(await ids(bia, 'ended'), []);
  let m = await as(bia, 'quiz_list', 'mine', null);
  assert.deepStrictEqual(m.posts.map(p => p.id), [b.id, a.id]); assert.deepStrictEqual([m.answered, m.hits], [0, 0]); // o placar não entrega o resultado antes da hora
  assert.ok(m.posts.every(p => !p.quiz.done && p.quiz.options.every(o => !('correct' in o))));
  await db.query('update posts set quiz_ends_at = _now() - 1 where id in ($1, $2)', [a.id, b.id]);
  m = await as(bia, 'quiz_list', 'mine', null); assert.deepStrictEqual([m.answered, m.hits], [2, 1]);
  assert.deepStrictEqual(await ids(bia, 'ended'), [b.id, a.id]); assert.deepStrictEqual((await as(bia, 'quiz_list', 'ended', b.id)).posts.map(p => p.id), [a.id]);
  await db.query('update posts set hidden = true where id = $1', [a.id]); assert.deepStrictEqual(await ids(bia, 'ended'), [b.id]);
  assert.strictEqual((await as(bia, 'quiz_list', 'mine', null)).answered, 1);
  await rejects(as(bia, 'quiz_list', 'tudo', null), /inválida/); await assert.rejects(as('', 'quiz_list', 'open', null));
  await db.query('update posts set removed = true where id in ($1, $2, $3)', [a.id, b.id, c.id]); assert.deepStrictEqual(await ids(bia, 'mine'), []);
});

test('quiz: resposta escondida até responder, uma tentativa só', async () => {
  const mk = (o = {}, z = {}) => as(ana, 'create_post', { type: 'quiz', text: 'Marca-passo do coração?', options: ['Nó AV', 'Nó sinoatrial', 'Purkinje'], quiz: { kind: 'abcd', answer: 1, explain: 'Dispara mais rápido.', level: 'facil', ref: 'abcd-01', ...z }, ...o });
  const p = await mk();
  assert.strictEqual(p.quiz.done, true); assert.strictEqual(p.quiz.options[1].correct, true); // autor vê
  let v = await as(bia, 'get_post', p.id);
  const closed = x => { assert.strictEqual(x.quiz.done, false); assert.strictEqual(x.quiz.explain, ''); assert.strictEqual(x.quiz.hits, null); assert.strictEqual(x.comments_open, false);
    assert.ok(x.quiz.options.every(o => !('correct' in o) && !('votes' in o))); };
  closed(v); assert.ok(Math.abs(v.quiz.left - 24 * 3600e3) < 60e3);
  assert.ok(!JSON.stringify(await as(bia, 'feed', null)).includes('Dispara mais'));
  await rejects(as(ana, 'vote', p.id, p.quiz.options[1].id), /já sabe/);
  v = await as(bia, 'vote', p.id, p.quiz.options[0].id);
  closed(v); assert.deepStrictEqual([v.quiz.my_vote, v.quiz.total], [p.quiz.options[0].id, 1]); // respondeu, mas só vê o resultado no fim
  v = await as(bia, 'vote', p.id, p.quiz.options[1].id); // não dá para trocar
  assert.strictEqual(v.quiz.my_vote, p.quiz.options[0].id);
  for (const u of [ana, bia]) await rejects(as(u, 'add_comment', p.id, 'é o sinoatrial'), /quando o quiz terminar/);
  await rejects(as(ana, 'set_comments_open', p.id, true), /quando o quiz terminar/);
  // o tempo acaba: resposta para todos, comentários abertos e voto encerrado
  await db.query('update posts set quiz_ends_at = _now() - 1 where id = $1', [p.id]);
  v = await as(admin, 'vote', p.id, p.quiz.options[1].id);
  assert.deepStrictEqual([v.quiz.ended, v.quiz.done, v.quiz.my_vote, v.quiz.total, v.quiz.hits, v.quiz.explain, v.comments_open], [true, true, null, 1, 0, 'Dispara mais rápido.', true]);
  await as(bia, 'add_comment', p.id, 'agora sim');
  const h1 = await mk({ comments_open: false }, { hours: 1 }); assert.ok(Math.abs(h1.quiz.left - 3600e3) < 60e3);
  await db.query('update posts set quiz_ends_at = _now() - 1, removed = false where id = $1', [h1.id]);
  assert.strictEqual((await as(bia, 'get_post', h1.id)).comments_open, false); // o autor preferiu sem comentários
  await db.query('update posts set removed = true where id = $1', [h1.id]);
  assert.deepStrictEqual(await as(bia, 'quiz_used'), ['abcd-01']);
  await rejects(mk({}, { answer: null }), /resposta certa/);
  await rejects(mk({}, { answer: 3 }), /resposta certa/);
  await rejects(mk({}, { kind: 'x' }), /Modelo/);
  await rejects(mk({ options: ['a', ' '] }), /preenchidas/);
  await rejects(mk({ options: ['a', 'A'] }), /repetidas/);
  await rejects(mk({ text: ' ' }), /pergunta/);
  await rejects(mk({}, { kind: 'foto' }), /foto/);
  const f = await mk({ file: { path: 'x.webp', name: 'baço.webp', size: 9, mime: 'image/webp' } }, { kind: 'foto' });
  assert.strictEqual(f.file.path, 'x.webp'); assert.strictEqual(f.file.name, 'quiz.webp');
  await rejects(mk({ options: ['a', '\u200b'] }), /preenchidas/); await rejects(mk({ text: '\n' }, { kind: 'pistas' }), /pistas/);
  const vf = await mk({ options: [], anon: true }, { kind: 'vf', answer: 0 });
  assert.deepStrictEqual(vf.quiz.options.map(o => o.label), ['Verdadeiro', 'Falso']);
  assert.strictEqual((await as(bia, 'get_post', vf.id)).author, null);
  await db.query('update posts set removed = true where id = any($1)', [[p.id, f.id, vf.id]]);
});

test('perguntas prontas: todas aceitas pelo banco', async () => {
  const dir = path.join(__dirname, '..', '..'), l = JSON.parse(fs.readFileSync(path.join(dir, 'quiz/prontos.json'), 'utf8'));
  assert.strictEqual(new Set(l.map(x => x.id)).size, l.length);
  for (const t of new Set(l.map(x => x.topic))) assert.strictEqual(new Set(l.filter(x => x.topic === t).map(x => x.sem)).size, 1, 'um semestre por tema: ' + t);
  assert.ok(l.filter(x => x.topic === 'Coração').length >= 20);
  const ids = [];
  for (const x of l) {
    assert.ok(x.q && x.explain && ['facil', 'media', 'dificil'].includes(x.level) && x.options.every(o => o.length <= 80) && x.explain.length <= 500, x.id);
    if (x.kind === 'foto') assert.ok(fs.existsSync(path.join(dir, x.img)), x.img);
    const p = await as(ana, 'create_post', { type: 'quiz', text: x.q, options: x.options, quiz: { ...x, ref: x.id }, file: x.img ? { path: x.img, name: 'q.webp', size: 1, mime: 'image/webp' } : null });
    assert.strictEqual(p.quiz.options.findIndex(o => o.correct), x.answer, x.id); assert.strictEqual(p.quiz.options.length, x.options.length); ids.push(p.id);
  }
  await db.query('update posts set removed = true where id = any($1)', [ids]);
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

test('quiz: página cheia só diz que há mais quando há; comentário invisível não entra', async () => {
  const l = []; for (let i = 0; i < 20; i++) l.push((await as(ana, 'create_post', { type: 'quiz', text: 'Q' + i, options: ['a', 'b'], quiz: { kind: 'abcd', answer: 0 } })).id);
  let d = await as(bia, 'quiz_list', 'open', null); assert.deepStrictEqual([d.posts.length, d.more], [20, false]);
  l.push((await as(ana, 'create_post', { type: 'quiz', text: 'Q21', options: ['a', 'b'], quiz: { kind: 'abcd', answer: 0 } })).id);
  d = await as(bia, 'quiz_list', 'open', null); assert.deepStrictEqual([d.posts.length, d.more], [20, true]);
  d = await as(bia, 'quiz_list', 'open', d.posts[19].id); assert.deepStrictEqual([d.posts.map(p => p.id), d.more], [[l[0]], false]);
  await db.query('update posts set removed = true where id = any($1)', [l]);
  const p = await as(ana, 'create_post', { type: 'text', text: 'Comentem', comments_open: true });
  await rejects(as(bia, 'add_comment', p.id, '\u200b'), /Escreva o comentário/); await as(bia, 'add_comment', p.id, 'ok');
  await db.query('update posts set removed = true where id = $1', [p.id]);
});

test('pergunte a um veterano: anônima aberta, busca, respostas novas e filtros', async () => {
  const mk = (u, text, o = {}) => as(u, 'create_post', { type: 'text', ask: true, text, ...o }), ids = async (u, f = 'all', q = '', b = null) => (await as(u, 'ask_list', f, q, b)).posts.map(p => p.id);
  await rejects(mk(ana, ' \u200b'), /Escreva a sua pergunta/);
  const a = await mk(ana, 'Como estudar Anatomia?', { anon: true, comments_open: false }), b = await mk(bia, 'Vale a pena monitoria?');
  assert.deepStrictEqual([a.ask, a.anon, a.comments_open, a.answers, a.new_answers], [true, true, true, 0, 0]);
  assert.strictEqual((await as(ana, 'create_post', { type: 'poll', ask: true, text: 'x', options: ['a', 'b'] })).ask, undefined);
  assert.deepStrictEqual(await ids(bia), [b.id, a.id]); assert.deepStrictEqual(await ids(bia, 'mine'), [b.id]);
  await as(ana, 'add_comment', a.id, 'Sou do 1º'); assert.deepStrictEqual([(await as(ana, 'ping')).ask_new, (await as(ana, 'get_post', a.id)).answers], [0, 0]); // o próprio comentário não é resposta
  await as(bia, 'add_comment', a.id, 'Use flashcards de osteologia'); await as(admin, 'add_comment', a.id, 'Faça desenhos');
  assert.deepStrictEqual(await ids(bia, 'all', 'OSTEOLÓGIA flashcards'), [a.id]); assert.deepStrictEqual(await ids(bia, 'all', 'anatomia desenhos'), [a.id]); assert.deepStrictEqual(await ids(bia, 'all', 'nada disso'), []);
  assert.strictEqual((await as(ana, 'ping')).ask_new, 2); assert.strictEqual((await as(bia, 'ping')).ask_new, 0);
  const vb = (await as(bia, 'ask_list')).posts[1]; assert.deepStrictEqual([vb.author, vb.mine, vb.answers, vb.new_answers], [null, false, 2, 0]); // anônima não entrega quem perguntou
  await as(bia, 'list_comments', a.id); assert.strictEqual((await as(ana, 'ping')).ask_new, 2); // outra pessoa lendo não zera
  await as(ana, 'list_comments', a.id); assert.strictEqual((await as(ana, 'ping')).ask_new, 0); assert.strictEqual((await as(ana, 'get_post', a.id)).new_answers, 0);
  assert.ok((await as(bia, 'feed', null)).posts.every(p => !p.ask)); const top = (await as(bia, 'ping', 0, 0)).feed_top; await mk(ana, 'Outra'); assert.deepStrictEqual([(await as(bia, 'ping', 0, 0)).feed_top, (await as(bia, 'ping', top, 0)).feed_new], [top, 0]); // fora do início
  await db.query("update posts set removed = true where text = 'Outra'"); await db.query('update posts set hidden = true where id = $1', [a.id]); assert.deepStrictEqual(await ids(bia), [b.id]);
  const l = []; for (let i = 0; i < 20; i++) l.push((await mk(ana, 'P' + i)).id);
  const d = await as(bia, 'ask_list', 'all', '', null); assert.deepStrictEqual([d.posts.length, d.more], [20, true]); assert.deepStrictEqual(await ids(bia, 'all', '', d.posts[19].id), [b.id]);
  await db.query('update posts set removed = true where ask'); await rejects(as(null, 'ask_list'), /Entre na sua conta/);
});

test('ranking e comunidade sem vazar anônimos', async () => {
  const r = await as(bia, 'ranking', 'week');
  assert.ok(Array.isArray(r));
  const top = await as(bia, 'list_users', 'top', '');
  assert.ok(Array.isArray(top.users));
  const busca = await as(bia, 'list_users', '', 'ana');
  assert.strictEqual(busca.users[0].name, 'Ana Benítez');
  assert.strictEqual(busca.users[0].email, undefined, 'e-mail não aparece para usuários');
  const names = async q => (await as(bia, 'list_users', '', q)).users.map(u => u.name);
  for (const q of ['@ana.benitez', 'ana benitez', 'ANA  BENÍTEZ', 'benitez ana', ' ana ']) assert.deepStrictEqual(await names(q), ['Ana Benítez'], q);
  await db.query("update profiles set username = 'ana_benitez' where id = $1", [ana]);
  assert.deepStrictEqual(await names('ana_benitez'), ['Ana Benítez']); assert.deepStrictEqual(await names('_'), ['Ana Benítez']);
  await db.query("update profiles set username = 'ana.benitez' where id = $1", [ana]);
  for (const q of ['%', '@', '\\', "'"]) assert.deepStrictEqual(await names(q), [], q);
  // suspensos e posts ocultados não contam, e a posição é a mesma da lista e do perfil
  const p1 = await as(ana, 'create_post', { type: 'text', text: 'Top 1' }), p2 = await as(admin, 'create_post', { type: 'text', text: 'Top 2' });
  await as(bia, 'react', p1.id, 1); await as(bia, 'react', p2.id, 1); await as(ana, 'react', p2.id, 1); await as(admin, 'react', p1.id, 1);
  const pos = async () => { const l = (await as(bia, 'list_users', 'top', '')).users; for (const [i, u] of l.entries()) assert.strictEqual((await as(bia, 'get_profile', u.id)).stats.rank, i + 1); return l.map(u => u.id); };
  assert.ok((await pos()).includes(ana)); await db.query('update profiles set banned = true where id = $1', [ana]); assert.ok(!(await pos()).includes(ana));
  await db.query('update profiles set banned = false where id = $1', [ana]);
  const likes = async () => (await as(bia, 'get_profile', ana)).stats.likes, n = await likes();
  await db.query('update posts set hidden = true where id = $1', [p1.id]); assert.strictEqual(await likes(), n - 2);
  await db.query('update posts set removed = true where id in ($1, $2)', [p1.id, p2.id]);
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

// O horário exato do "visto por último" coincidia com o da publicação anônima e revelava o autor.
test('status online: horário e ordem não revelam quem acabou de publicar', async () => {
  const at = Date.now(), min = Math.floor(at / 60000) * 60000;
  await db.query("update profiles set last_seen = $1 where id = $2", [at - 400000, ana]); // vai ser regravado ao publicar
  const p = await as(ana, 'create_post', { type: 'text', text: 'segredo', anon: true });
  const exact = +(await db.query('select last_seen from profiles where id = $1', [ana])).rows[0].last_seen;
  assert.ok(Math.abs(exact - p.created_at) < 1000, 'o banco continua guardando o horário exato');
  const on = (await as(admin, 'list_users', 'online', '')).users;
  const seen = on.find(u => u.id === ana).presence;
  assert.strictEqual(seen.state, 'online'); assert.strictEqual(seen.last_seen, Math.floor(exact / 60000) * 60000);
  assert.ok((await as(admin, 'get_profile', ana)).user.presence.last_seen % 60000 === 0);
  // No mesmo minuto a ordem é pelo nome, não por quem apareceu por último.
  await db.query('update profiles set last_seen = $1 where id = $2', [min - 5 * 60000 + 100, admin]);
  await db.query('update profiles set last_seen = $1, show_online = true where id = $2', [min - 5 * 60000 + 900, bia]);
  await db.query('update profiles set last_seen = $1 where id = $2', [min - 5 * 60000 + 500, ana]);
  const viewer = await signup('ordem@t.com', 'Zeca Ordem');
  assert.deepStrictEqual((await as(viewer, 'list_users', 'recent', '')).users.map(u => u.name).filter(n => /Admin|Ana|Bia/.test(n)), ['Admin Teste', 'Ana Benítez', 'Bia Teste']);
  // Sem filtro também não mostra, pela ordem, quem se escondeu e acabou de entrar.
  await db.query('update profiles set last_seen = $1, show_online = false where id = $2', [Date.now(), bia]);
  const all = (await as(viewer, 'list_users', '', '')).users.map(u => u.name);
  assert.ok(all.indexOf('Admin Teste') < all.indexOf('Ana Benítez') && all.indexOf('Ana Benítez') < all.indexOf('Bia Teste'));
  await as(ana, 'delete_post', p.id);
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
  assert.ok(/Pedido de compra: “Resumo de Anatomia” por R\$ 500,00/.test(msgs.messages[0].text));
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

// Como a Edge Function "pagamento" (chave secreta = papel service_role).
async function svc(fn, ...args) {
  await db.query('begin');
  try {
    await db.query('set local role service_role');
    const ph = args.map((_, i) => '$' + (i + 1)).join(',');
    const r = await db.query(`select public.${fn}(${ph}) as r`, args);
    await db.query('commit');
    return r.rows[0].r;
  } catch (e) { await db.query('rollback'); throw e; }
}
const ageEntries = uid => db.query('update wallet_entries set available_at = available_at - 30 * 86400000::bigint where user_id = $1', [uid]);

test('pagamento pelo app: comissão, saldo a liberar, estorno e pagamento repetido', async () => {
  const l = await as(vend, 'shop_save', { ...base, title: 'Mapa de Bioquímica', price: 100000 });
  // só a Edge Function chama as funções de pagamento
  await rejects(as(comp, '_pay_begin', l.id, comp), /permission denied/);
  await rejects(svc('_pay_begin', l.id, comp), /ainda não está ligado/);
  await rejects(as(comp, 'admin_pay_settings', { pay_online: true }), /Apenas/);
  await rejects(as(admin, 'admin_pay_settings', { pay_online: true }), /cobra em guaranis/);
  await db.query("insert into settings values ('pay_online', 'on') on conflict (key) do update set value = 'on'");
  assert.strictEqual((await as(comp, 'shop_get', l.id)).pay_online, false, 'sem a trava resolvida, continua desligado');
  await db.query("insert into settings values ('pay_currency_ready', 'on')");
  const st = await as(admin, 'admin_pay_settings', { pay_online: true, fee_percent: 20, hold_days: 7, min_payout: 50000 });
  assert.strictEqual(st.settings.pay_online, true);
  assert.strictEqual((await as(comp, 'shop_get', l.id)).pay_online, true);
  await rejects(as(comp, 'shop_order', l.id), /paga pelo app/);
  await rejects(svc('_pay_begin', l.id, vend), /é seu/);
  const b1 = await svc('_pay_begin', l.id, comp);
  assert.strictEqual(Number(b1.amount), 100000); assert.strictEqual(b1.buyer_email, 'comp@t.com');
  await svc('_pay_set_hash', b1.payment_id, 'hash_aaaaaaaa1');
  // o pedido em pagamento não aparece para o vendedor como "aguardando você"
  assert.strictEqual((await as(vend, 'ping', 0, 0)).shop_orders, 0);
  assert.strictEqual((await as(comp, 'shop_get', l.id)).my_order.method, 'pagopar');
  assert.strictEqual((await as(comp, 'shop_get', l.id)).access, null);
  await rejects(as(vend, 'shop_order_action', (await as(comp, 'shop_get', l.id)).my_order.id, 'release'), /pago pelo app/);
  // segunda tentativa (o comprador voltou e tocou em pagar de novo)
  const b2 = await svc('_pay_begin', l.id, comp);
  assert.strictEqual(b2.order_id, b1.order_id, 'mesmo pedido');
  await svc('_pay_set_hash', b2.payment_id, 'hash_bbbbbbbb2');
  // aviso desconhecido e valor menor são ignorados
  assert.strictEqual((await svc('_pay_update', 'nao_existe', true, false, 100000, 'Tarjeta', {})).ok, false);
  assert.strictEqual((await svc('_pay_update', 'hash_bbbbbbbb2', true, false, 1000, 'Tarjeta', {})).reason, 'amount');
  assert.strictEqual((await as(comp, 'shop_get', l.id)).access, null);
  // pagamento confirmado: acesso liberado, conversa aberta, saldo a liberar sem a comissão
  const ok = await svc('_pay_update', 'hash_bbbbbbbb2', true, false, 100000, 'Tarjeta', { x: 1 });
  assert.strictEqual(ok.status, 'paid');
  assert.strictEqual((await svc('_pay_update', 'hash_bbbbbbbb2', true, false, 100000, 'Tarjeta', {})).status, 'paid', 'aviso repetido não duplica');
  const got = await as(comp, 'shop_get', l.id);
  assert.strictEqual(got.access.file.path, FILE.path); assert.ok(got.my_order.conv_id);
  const msgs = (await as(comp, 'get_messages', got.my_order.conv_id, 0)).messages.map(m => m.text).join(' | ');
  assert.ok(/Pagamento de R\$ 1.000,00 confirmado pelo app/.test(msgs) && /Acesso liberado/.test(msgs));
  assert.deepStrictEqual(await svc('_pay_status', 'hash_bbbbbbbb2', comp), { status: 'paid', listing_id: l.id, amount: 100000, order_status: 'released' });
  await rejects(svc('_pay_status', 'hash_bbbbbbbb2', outro), /não encontrado/);
  let w = await as(vend, 'wallet_get');
  assert.strictEqual(Number(w.held), 80000); assert.strictEqual(Number(w.available), 0); assert.strictEqual(Number(w.fee_percent), 20);
  const sale = (await as(vend, 'shop_mine', 'sales')).orders.find(o => o.listing.id === l.id);
  assert.strictEqual(Number(sale.seller_amount), 80000);
  // a outra tentativa pendente foi cancelada; se for paga mesmo assim, vira "duplicado" para devolver
  assert.strictEqual((await svc('_pay_update', 'hash_aaaaaaaa1', true, false, 100000, 'Tarjeta', {})).status, 'duplicate');
  assert.strictEqual(Number((await as(vend, 'wallet_get')).held), 80000, 'pagamento repetido não entra no saldo');
  // saque: só com saldo liberado e acima do mínimo
  await rejects(as(vend, 'wallet_payout', { amount: 60000, method: 'pix', dest: { holder: 'Vera Vendedora', key: 'vera@pix.com' } }), /saldo disponível/);
  await ageEntries(vend);
  w = await as(vend, 'wallet_get');
  assert.strictEqual(Number(w.available), 80000); assert.strictEqual(Number(w.held), 0);
  await rejects(as(vend, 'wallet_payout', { amount: 10000, method: 'pix', dest: { holder: 'Vera Vendedora', key: 'vera@pix.com' } }), /mínimo/);
  await rejects(as(vend, 'wallet_payout', { amount: 90000, method: 'pix', dest: { holder: 'Vera Vendedora', key: 'vera@pix.com' } }), /disponível é de R\$ 800,00/);
  await rejects(as(vend, 'wallet_payout', { amount: 60000, method: 'banco', dest: { holder: 'Vera Vendedora', bank: 'Itaú' } }), /número da conta/);
  w = await as(vend, 'wallet_payout', { amount: 60000, method: 'pix', dest: { holder: 'Vera Vendedora', key: 'vera@pix.com' } });
  assert.strictEqual(Number(w.available), 20000); assert.strictEqual(w.open_payout.status, 'requested');
  assert.strictEqual(w.last_dest.dest.key, 'vera@pix.com');
  await rejects(as(vend, 'wallet_payout', { amount: 50000, method: 'pix', dest: { holder: 'Vera Vendedora', key: 'vera@pix.com' } }), /em andamento/);
  const enc = (await db.query('select dest_enc from payouts where id = $1', [w.open_payout.id])).rows[0].dest_enc;
  assert.ok(!enc.toString().includes('vera@pix.com'), 'dados de recebimento criptografados no banco');
  // administração vê o pedido com os dados e marca como pago
  await rejects(as(comp, 'admin_wallet'), /Apenas/);
  let aw = await as(admin, 'admin_wallet');
  assert.strictEqual(aw.payouts[0].dest.key, 'vera@pix.com'); assert.strictEqual(aw.payouts[0].user.name, 'Vera Vendedora');
  assert.strictEqual(Number(aw.totals.fees), 20000); assert.strictEqual(Number(aw.totals.requested), 60000); assert.strictEqual(Number(aw.totals.duplicates), 1);
  await rejects(as(comp, 'admin_payout_set', w.open_payout.id, 'paid', ''), /Apenas/);
  await rejects(as(admin, 'admin_payout_set', w.open_payout.id, 'paid', ''), /Vou transferir agora/);
  aw = await as(admin, 'admin_payout_set', w.open_payout.id, 'processing', '');
  assert.strictEqual(aw.payouts[0].status, 'processing');
  await rejects(as(vend, 'wallet_payout_cancel', w.open_payout.id), /já está fazendo a transferência/);
  aw = await as(admin, 'admin_payout_set', w.open_payout.id, 'paid', 'Pix enviado');
  await rejects(as(admin, 'admin_payout_set', w.open_payout.id, 'rejected', ''), /já foi resolvido/);
  assert.strictEqual((await as(vend, 'ping', 0, 0)).wallet_news, 1);
  w = await as(vend, 'wallet_get');
  assert.strictEqual(w.payouts[0].status, 'paid'); assert.strictEqual(w.payouts[0].note, 'Pix enviado'); assert.strictEqual(w.payouts[0].dest, undefined);
  assert.strictEqual((await as(vend, 'ping', 0, 0)).wallet_news, 0);
  // saque recusado ou cancelado devolve o valor
  w = await as(vend, 'wallet_get');
  // estorno: acesso encerrado e valor sai do saldo (pode ficar negativo)
  assert.strictEqual((await svc('_pay_update', 'hash_aaaaaaaa1', false, false, 100000, 'Tarjeta', {})).status, 'reversed', 'repetido devolvido');
  const rev = await svc('_pay_update', 'hash_bbbbbbbb2', false, false, 100000, 'Tarjeta', {});
  assert.strictEqual(rev.status, 'reversed');
  assert.strictEqual((await as(comp, 'shop_get', l.id)).access, null);
  assert.strictEqual(await as(comp, 'shop_can_read', FILE.path), true, 'outra compra do mesmo arquivo continua valendo');
  w = await as(vend, 'wallet_get');
  assert.strictEqual(Number(w.available), -60000);
  await rejects(as(vend, 'wallet_payout', { amount: 50000, method: 'pix', dest: { holder: 'Vera Vendedora', key: 'vera@pix.com' } }), /disponível é de R\$ 0,00/);
  // comprar de novo depois do estorno funciona
  const b3 = await svc('_pay_begin', l.id, comp);
  assert.notStrictEqual(b3.order_id, b1.order_id);
  await svc('_pay_set_hash', b3.payment_id, 'hash_cccccccc3');
  await svc('_pay_update', 'hash_cccccccc3', true, false, 100000, 'Tigo Money', {});
  await ageEntries(vend);
  w = await as(vend, 'wallet_get');
  assert.strictEqual(Number(w.available), 20000);
  // recusa e cancelamento de saque devolvem o valor
  await as(admin, 'admin_pay_settings', { min_payout: 10000 });
  w = await as(vend, 'wallet_payout', { amount: 15000, method: 'carteira', dest: { holder: 'Vera Vendedora', wallet: 'Tigo Money', phone: '+595 981 123456' } });
  await as(admin, 'admin_payout_set', w.open_payout.id, 'rejected', 'Número inválido');
  assert.strictEqual(Number((await as(vend, 'wallet_get')).available), 20000);
  w = await as(vend, 'wallet_payout', { amount: 15000, method: 'banco', dest: { holder: 'Vera Vendedora', bank: 'Itaú', account: '123456', doc: '1234567' } });
  await rejects(as(comp, 'wallet_payout_cancel', w.open_payout.id), /não pode/);
  w = await as(vend, 'wallet_payout_cancel', w.open_payout.id);
  assert.strictEqual(Number(w.available), 20000); assert.strictEqual(w.open_payout, null);
  // desligar o pagamento pelo app: pedido em aberto volta a ser combinado pelo chat
  const l9 = await as(vend, 'shop_save', { ...base, title: 'Resumo de Genética', price: 30000 });
  const b9 = await svc('_pay_begin', l9.id, comp);
  await as(admin, 'admin_pay_settings', { pay_online: false });
  assert.strictEqual((await as(comp, 'shop_get', l.id)).pay_online, false);
  const o9 = await as(comp, 'shop_order', l9.id);
  assert.strictEqual(o9.id, b9.order_id); assert.strictEqual(o9.payment_method, 'direct'); assert.ok(o9.conv_id);
  assert.strictEqual((await as(vend, 'shop_order_action', o9.id, 'release')).status, 'released');
});

test('pagamento: código antigo pago, estorno com saque aberto, avisos para conferir, venda retida', async () => {
  const sel = await signup('selma@t.com', 'Selma Vendedora'), cli = await signup('cleo@t.com', 'Cleo Compradora');
  await as(admin, 'admin_pay_settings', { pay_online: true, fee_percent: 20, hold_days: 7, min_payout: 10000 });
  const mk = (title, price) => as(sel, 'shop_save', { ...base, title, price });
  const pay = async (lid, hash) => { const b = await svc('_pay_begin', lid, cli); await svc('_pay_set_hash', b.payment_id, hash); return b; };
  const bal = async () => { const w = await as(sel, 'wallet_get'); return [Number(w.available), Number(w.held)]; };
  // (2) gerou o código, cancelou, comprou de novo e pagou o PRIMEIRO código: acesso liberado
  const la = await mk('Atlas de Neuro', 50000);
  const p1 = await pay(la.id, 'hash_old_code_1');
  await as(cli, 'shop_order_action', p1.order_id, 'cancel');
  const p2 = await pay(la.id, 'hash_new_code_2');
  assert.notStrictEqual(p2.order_id, p1.order_id);
  assert.strictEqual((await svc('_pay_update', 'hash_old_code_1', true, false, 50000, 'Tarjeta', {})).status, 'paid');
  assert.ok((await as(cli, 'shop_get', la.id)).access, 'pagou uma vez e tem acesso');
  const rows = (await db.query('select hash, status, order_id from payments where hash in ($1, $2) order by hash', ['hash_new_code_2', 'hash_old_code_1'])).rows;
  assert.deepStrictEqual(rows.map(r => [r.hash, r.status, Number(r.order_id)]), [['hash_new_code_2', 'cancelled', p2.order_id], ['hash_old_code_1', 'paid', p2.order_id]]);
  assert.deepStrictEqual(await bal(), [0, 40000], 'crédito uma vez só');
  // pagar o segundo código também: aí sim é repetido; devolvido no Pagopar vira "estornado"
  const dup0 = Number((await as(admin, 'admin_wallet')).totals.duplicates);
  assert.strictEqual((await svc('_pay_update', 'hash_new_code_2', true, false, 50000, 'Tarjeta', {})).status, 'duplicate');
  assert.strictEqual(Number((await as(admin, 'admin_wallet')).totals.duplicates), dup0 + 1);
  assert.strictEqual((await svc('_pay_update', 'hash_new_code_2', false, false, 50000, 'Tarjeta', {})).status, 'reversed');
  assert.strictEqual(Number((await as(admin, 'admin_wallet')).totals.duplicates), dup0, 'alerta some depois de devolver');
  assert.ok((await as(cli, 'shop_get', la.id)).access, 'devolver o repetido não tira o acesso');
  // (3) o vendedor vê a venda nova pelo app (bolinha em Vendas) até abrir Vendas
  assert.strictEqual((await as(sel, 'ping', 0, 0)).shop_sold, 1);
  await as(sel, 'shop_mine', 'sales');
  assert.strictEqual((await as(sel, 'ping', 0, 0)).shop_sold, 0);
  // (7) resposta sem "pagado" não estorna nada
  assert.strictEqual((await svc('_pay_update', 'hash_old_code_1', null, false, 50000, 'Tarjeta', {})).status, 'paid');
  assert.ok((await as(cli, 'shop_get', la.id)).access);
  // (4) pagou duas vezes e o PRIMEIRO foi devolvido: o segundo passa a valer
  const lx = await mk('Resumo de Parasito', 20000);
  const x1 = await pay(lx.id, 'hash_twice_one_1');
  await svc('_pay_update', 'hash_twice_one_1', true, false, 20000, 'Tarjeta', {});
  const x2 = await svc('_pay_begin', lx.id, cli).catch(e => e);
  assert.ok(/já tem acesso/.test(x2.message), 'não deixa pagar de novo pelo app');
  // segundo código gerado antes de o primeiro confirmar
  const ly = await mk('Resumo de Micro', 20000);
  await pay(ly.id, 'hash_twice_y_aa1'); await pay(ly.id, 'hash_twice_y_bb2');
  await svc('_pay_update', 'hash_twice_y_aa1', true, false, 20000, 'Tarjeta', {});
  assert.strictEqual((await svc('_pay_update', 'hash_twice_y_bb2', true, false, 20000, 'Tarjeta', {})).status, 'duplicate');
  const held1 = (await bal())[1];
  assert.strictEqual((await svc('_pay_update', 'hash_twice_y_aa1', false, false, 20000, 'Tarjeta', {})).status, 'reversed');
  assert.ok((await as(cli, 'shop_get', ly.id)).access, 'acesso continua com o segundo pagamento');
  assert.strictEqual((await bal())[1], held1, 'saldo do vendedor continua');
  assert.strictEqual((await db.query("select status from payments where hash = 'hash_twice_y_bb2'")).rows[0].status, 'paid');
  // (6) anúncio removido pela moderação: pagamento que chega depois fica para devolver
  const lm = await mk('Material denunciado', 20000);
  await pay(lm.id, 'hash_moderado_01');
  await as(admin, 'admin_shop_moderate', lm.id, 'remove');
  assert.strictEqual((await svc('_pay_update', 'hash_moderado_01', true, false, 20000, 'Tarjeta', {})).status, 'duplicate');
  assert.strictEqual((await as(cli, 'shop_mine', 'purchases')).some(o => o.listing.id === lm.id && o.status === 'released'), false);
  assert.strictEqual((await bal())[1], held1);
  // ...também com o anúncio só ocultado (pedido em aberto) e com pedido cancelado pelo aluno antes da remoção
  const lh = await mk('Material ocultado', 20000);
  await pay(lh.id, 'hash_ocultado_01');
  await as(admin, 'admin_shop_moderate', lh.id, 'hide');
  assert.strictEqual((await svc('_pay_update', 'hash_ocultado_01', true, false, 20000, 'Tarjeta', {})).status, 'duplicate');
  const lr = await mk('Material removido depois', 20000);
  const pr = await pay(lr.id, 'hash_cancel_mod_1');
  await as(cli, 'shop_order_action', pr.order_id, 'cancel');
  await as(admin, 'admin_shop_moderate', lr.id, 'remove');
  assert.strictEqual((await svc('_pay_update', 'hash_cancel_mod_1', true, false, 20000, 'Tarjeta', {})).status, 'duplicate');
  assert.strictEqual((await bal())[1], held1, 'nada creditado');
  // cancelou o pedido e pagou depois, sem outro pedido: o pedido volta a valer
  const lb = await mk('Resumo de Imunologia', 25000);
  const p3 = await pay(lb.id, 'hash_cancel_pay3');
  await as(cli, 'shop_order_action', p3.order_id, 'cancel');
  assert.strictEqual((await svc('_pay_update', 'hash_cancel_pay3', true, false, 25000, 'Tarjeta', {})).status, 'paid');
  assert.ok((await as(cli, 'shop_get', lb.id)).access);
  await rejects(as(cli, 'shop_order_action', p3.order_id, 'cancel'), /já foi concluído/);
  // (5) dois toques em Pagar: o código da primeira tentativa continua valendo
  const lc = await mk('Mapas de Farmaco II', 30000);
  const t1 = await svc('_pay_begin', lc.id, cli), t2 = await svc('_pay_begin', lc.id, cli);
  await svc('_pay_set_hash', t2.payment_id, 'hash_double_tap_b');
  await svc('_pay_set_hash', t1.payment_id, 'hash_double_tap_a');
  assert.strictEqual((await svc('_pay_update', 'hash_double_tap_a', true, false, 30000, 'Tarjeta', {})).status, 'paid');
  // (5) código desconhecido e valor menor ficam para conferir no painel
  assert.strictEqual((await svc('_pay_update', 'hash_nunca_visto', true, false, 9000, 'Tarjeta', {})).reason, 'unknown');
  await svc('_pay_update', 'hash_nunca_visto', true, false, 9000, 'Tarjeta', {});
  const ld = await mk('Questões de Clínica', 40000);
  await pay(ld.id, 'hash_valor_menor');
  assert.strictEqual((await svc('_pay_update', 'hash_valor_menor', true, false, 1000, 'Tarjeta', {})).reason, 'amount');
  let aw = await as(admin, 'admin_wallet');
  const mine = aw.issues.filter(i => /nunca_visto|valor_menor/.test(i.hash));
  assert.deepStrictEqual(mine.map(i => [i.reason, i.hash]).sort(), [['amount', 'hash_valor_menor'], ['unknown', 'hash_nunca_visto']]);
  assert.strictEqual(Number(mine.find(i => i.reason === 'amount').expected), 40000);
  const n0 = aw.issues.length;
  aw = await as(admin, 'admin_pay_issue_done', mine[0].id);
  assert.strictEqual(aw.issues.length, n0 - 1);
  await rejects(as(cli, 'admin_pay_issue_done', mine[1].id), /Apenas/);
  // (6) estorno de venda ainda retida não mexe no disponível
  await ageEntries(sel);
  const [avail0, held0] = await bal();
  assert.strictEqual(held0, 0); assert.strictEqual(avail0, 40000 + 20000 + 24000 + 16000 + 16000);
  const le = await mk('Resumo de Cardio', 60000);
  await pay(le.id, 'hash_retida_rev1');
  await svc('_pay_update', 'hash_retida_rev1', true, false, 60000, 'Tarjeta', {});
  assert.deepStrictEqual(await bal(), [avail0, 48000]);
  await svc('_pay_update', 'hash_retida_rev1', false, false, 60000, 'Tarjeta', {});
  assert.deepStrictEqual(await bal(), [avail0, 0], 'disponível intacto, retido zerado');
  // (1)+(4) saque em transferência: vendedor não cancela; estorno deixa saldo negativo e trava o "já transferi"
  let w = await as(sel, 'wallet_payout', { amount: avail0, method: 'pix', dest: { holder: 'Selma Vendedora', key: 'selma@pix.com' } });
  const po = w.open_payout.id;
  await as(admin, 'admin_payout_set', po, 'processing', '');
  await rejects(as(sel, 'wallet_payout_cancel', po), /não pode mais ser cancelado/);
  await rejects(as(sel, 'wallet_payout', { amount: 10000, method: 'pix', dest: { holder: 'Selma Vendedora', key: 'selma@pix.com' } }), /em andamento/);
  await svc('_pay_update', 'hash_old_code_1', false, false, 50000, 'Tarjeta', {});
  aw = await as(admin, 'admin_wallet');
  assert.strictEqual(Number(aw.payouts.find(x => x.id === po).balance), -40000, 'cartão do saque mostra o saldo');
  // (A) estorno depois de "Vou transferir agora": o dinheiro pode já ter saído, então "Já transferi" continua valendo
  await as(admin, 'admin_payout_set', po, 'paid', 'Pix enviado antes do estorno');
  assert.strictEqual((await bal())[0], -40000, 'diferença fica como dívida do vendedor');
  // ...mas com saldo negativo não dá para começar outra transferência
  await db.query("insert into wallet_entries(user_id, kind, amount, available_at, created_at) values ($1, 'sale', 60000, 0, 0)", [sel]);
  w = await as(sel, 'wallet_payout', { amount: 15000, method: 'pix', dest: { holder: 'Selma Vendedora', key: 'selma@pix.com' } });
  await svc('_pay_update', 'hash_double_tap_a', false, false, 30000, 'Tarjeta', {});
  assert.ok((await bal())[0] < 0);
  await rejects(as(admin, 'admin_payout_set', w.open_payout.id, 'processing', ''), /negativo/);
  await as(admin, 'admin_payout_set', w.open_payout.id, 'rejected', 'Estorno de uma venda');
  // (B) repetido com valor diferente passa a valer: a diferença entra no extrato e o pedido é atualizado
  const lz = await mk('Resumo de Pediatria', 20000);
  await pay(lz.id, 'hash_diff_val_a1');
  await as(sel, 'shop_save', { price: 30000 }, lz.id);
  await pay(lz.id, 'hash_diff_val_b2');
  await svc('_pay_update', 'hash_diff_val_a1', true, false, 20000, 'Tarjeta', {});
  assert.strictEqual((await svc('_pay_update', 'hash_diff_val_b2', true, false, 30000, 'Tarjeta', {})).status, 'duplicate');
  const before = (await as(sel, 'wallet_get'));
  await svc('_pay_update', 'hash_diff_val_a1', false, false, 20000, 'Tarjeta', {});
  const after = (await as(sel, 'wallet_get'));
  assert.strictEqual(Number(after.held) - Number(before.held), 24000 - 16000, 'vendedor fica com a parte do pagamento que valeu');
  const oz = (await db.query("select o.price, o.fee_amount, o.payment_ref, o.status from orders o join payments y on y.order_id = o.id where y.hash = 'hash_diff_val_b2'")).rows[0];
  assert.deepStrictEqual([Number(oz.price), Number(oz.fee_amount), oz.payment_ref, oz.status], [30000, 6000, 'hash_diff_val_b2', 'released']);
  // (C) devolver os dois: o saldo volta exatamente ao que era antes da compra
  await svc('_pay_update', 'hash_diff_val_b2', false, false, 30000, 'Tarjeta', {});
  assert.strictEqual(Number((await as(sel, 'wallet_get')).held), Number(before.held) - 16000, 'creditou 16.000 + 8.000 e descontou 24.000');
  await as(admin, 'admin_pay_settings', { pay_online: false, min_payout: 50000 });
});

// Edge Function "pagamento" de ponta a ponta: banco real (local) + Pagopar simulado.
test('Edge Function pagamento: começa, recebe aviso do Pagopar, confere token e consulta', async () => {
  const { makeHandler, sha1 } = await import('../functions/pagamento/index.ts');
  const PRIV = 'priv-teste', PUB = 'pub-teste', pp = new Map(); let sent = null;
  const named = async (fn, args) => {
    await db.query('begin');
    try {
      await db.query('set local role service_role');
      const keys = Object.keys(args);
      const r = await db.query(`select public.${fn}(${keys.map((k, i) => `${k} => $${i + 1}`).join(', ')}) as r`,
        keys.map(k => (args[k] !== null && typeof args[k] === 'object' ? JSON.stringify(args[k]) : args[k])));
      await db.query('commit'); return r.rows[0].r;
    } catch (e) { await db.query('rollback'); throw e; }
  };
  const res = (o, status = 200) => new Response(JSON.stringify(o), { status });
  const fakeFetch = async (url, init = {}) => {
    const u = new URL(url), body = init.body ? JSON.parse(init.body) : null;
    if (u.pathname === '/auth/v1/user') {
      const t = (init.headers.Authorization || '').replace('Bearer ', '');
      return t.startsWith('tok-') ? res({ id: t.slice(4), email: 'x@t.com' }) : res({ msg: 'bad' }, 401);
    }
    if (u.pathname.startsWith('/rest/v1/rpc/')) {
      assert.strictEqual(init.headers.Authorization, 'Bearer svc-key');
      try { return res(await named(u.pathname.slice(13), body)); } catch (e) { return res({ message: e.message }, 400); }
    }
    if (u.pathname === '/api/comercios/2.0/iniciar-transaccion') {
      sent = body;
      if (body.token !== await sha1(PRIV + body.id_pedido_comercio + String(body.monto_total))) return res({ respuesta: false, resultado: 'Token no coincide.' });
      const hash = 'pp' + body.id_pedido_comercio.toLowerCase() + 'abcdef';
      pp.set(hash, { hash_pedido: hash, pagado: false, cancelado: false, monto: body.monto_total + '.00', forma_pago: 'Tarjetas de crédito', numero_pedido: '777' });
      return res({ respuesta: true, resultado: [{ data: hash, pedido: '777' }] });
    }
    if (u.pathname === '/api/pedidos/1.1/traer') {
      assert.strictEqual(body.token, await sha1(PRIV + 'CONSULTA'));
      const r = pp.get(body.hash_pedido);
      return res(r ? { respuesta: true, resultado: [{ ...r, token: await sha1(PRIV + r.hash_pedido) }] } : { respuesta: false, resultado: 'No existe' });
    }
    throw new Error('rota inesperada ' + url);
  };
  const h = makeHandler({ SUPABASE_URL: 'http://sb.local', SUPABASE_SERVICE_ROLE_KEY: 'svc-key', PAGOPAR_PUBLIC_KEY: PUB, PAGOPAR_PRIVATE_KEY: PRIV, PAGOPAR_API: 'http://pp.local' }, fakeFetch);
  const call = async (body, tok) => { const r = await h(new Request('http://fn/pagamento', { method: 'POST', headers: tok ? { Authorization: 'Bearer ' + tok } : {}, body: JSON.stringify(body) })); return { status: r.status, body: await r.json() }; };

  const l = await as(vend, 'shop_save', { ...base, title: 'Questões de Patologia', price: 35000 });
  const buyer = { action: 'start', listing_id: l.id, name: 'Caio Comprador', document: '4.567.890', phone: '+595 981 000111' };
  assert.strictEqual((await call(buyer)).status, 401, 'sem login não começa');
  assert.match((await call(buyer, 'tok-' + comp)).body.error, /ainda não está ligado/);
  await as(admin, 'admin_pay_settings', { pay_online: true, fee_percent: 20 });
  assert.match((await call({ ...buyer, document: '' }, 'tok-' + comp)).body.error, /documento/);
  const st = await call(buyer, 'tok-' + comp);
  assert.strictEqual(st.status, 200, JSON.stringify(st.body));
  assert.ok(st.body.url.startsWith('https://www.pagopar.com/pagos/'));
  assert.strictEqual(sent.monto_total, 35000); assert.strictEqual(sent.comprador.documento, '4567890');
  assert.strictEqual(sent.compras_items[0].precio_total, 35000); assert.strictEqual(sent.tipo_pedido, 'VENTA-COMERCIO');
  assert.ok(/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(sent.fecha_maxima_pago));
  const hash = st.body.hash;
  // volta do Pagopar antes de pagar: continua aguardando
  assert.strictEqual((await call({ action: 'check', hash }, 'tok-' + comp)).body.status, 'waiting');
  assert.strictEqual((await call({ action: 'check', hash }, 'tok-' + outro)).status, 404, 'outra pessoa não consulta');
  // aviso falso (token errado) é recusado
  pp.get(hash).pagado = true;
  const fake = await call({ respuesta: true, resultado: [{ hash_pedido: hash, pagado: true, monto: '35000.00', token: 'errado' }] });
  assert.strictEqual(fake.status, 403);
  // aviso verdadeiro, mas o Pagopar diz que não pagou: nada muda
  pp.get(hash).pagado = false;
  const notPaid = await call({ respuesta: true, resultado: [{ hash_pedido: hash, pagado: true, monto: '35000.00', token: await sha1(PRIV + hash) }] });
  assert.strictEqual(notPaid.status, 200);
  assert.strictEqual((await as(comp, 'shop_get', l.id)).access, null, 'aviso sem pagamento real não libera');
  // pagamento real
  pp.get(hash).pagado = true;
  const okHook = await call({ respuesta: true, resultado: [{ hash_pedido: hash, pagado: true, monto: '35000.00', token: await sha1(PRIV + hash) }] });
  assert.strictEqual(okHook.status, 200); assert.strictEqual(okHook.body[0].hash_pedido, hash, 'devolve o resultado ao Pagopar');
  assert.ok((await as(comp, 'shop_get', l.id)).access.file);
  assert.strictEqual((await call({ action: 'check', hash }, 'tok-' + comp)).body.status, 'paid');
  // código que o banco não conhece: erro para o Pagopar reenviar, e fica para conferir
  pp.set('ppdesconhecido1', { hash_pedido: 'ppdesconhecido1', pagado: true, cancelado: false, monto: '9000.00', forma_pago: 'x', numero_pedido: '9' });
  const unk = await call({ respuesta: true, resultado: [{ hash_pedido: 'ppdesconhecido1', pagado: true, token: await sha1(PRIV + 'ppdesconhecido1') }] });
  assert.strictEqual(unk.status, 409);
  assert.ok((await as(admin, 'admin_wallet')).issues.some(i => i.hash === 'ppdesconhecido1'));
  // resposta do Pagopar sem o campo "pagado" não estorna
  delete pp.get(hash).pagado;
  assert.strictEqual((await call({ respuesta: true, resultado: [{ hash_pedido: hash, token: await sha1(PRIV + hash) }] })).status, 200);
  assert.ok((await as(comp, 'shop_get', l.id)).access.file, 'continua com acesso');
  pp.get(hash).pagado = true;
  // volta do Pagopar sem aviso automático: a consulta confirma sozinha
  const l2 = await as(vend, 'shop_save', { ...base, title: 'Resumo de Histologia', price: 20000 });
  const s2 = await call({ ...buyer, listing_id: l2.id }, 'tok-' + comp);
  pp.get(s2.body.hash).pagado = true;
  const c2 = await call({ action: 'check', hash: s2.body.hash }, 'tok-' + comp);
  assert.strictEqual(c2.body.status, 'paid'); assert.strictEqual(c2.body.order_status, 'released');
  // sem o código na volta: o app confere pelo anúncio
  const l3 = await as(vend, 'shop_save', { ...base, title: 'Resumo de Embriologia', price: 15000 });
  assert.strictEqual((await call({ action: 'check', listing_id: l3.id }, 'tok-' + comp)).body.status, 'none');
  const s3 = await call({ ...buyer, listing_id: l3.id }, 'tok-' + comp);
  assert.strictEqual((await call({ action: 'check', listing_id: l3.id }, 'tok-' + comp)).body.status, 'waiting');
  pp.get(s3.body.hash).pagado = true;
  assert.strictEqual((await call({ action: 'check', listing_id: l3.id }, 'tok-' + outro)).body.status, 'none', 'outra pessoa não vê');
  assert.strictEqual((await call({ action: 'check', listing_id: l3.id }, 'tok-' + comp)).body.status, 'paid');
  await as(admin, 'admin_pay_settings', { pay_online: false });
});

test('buscas: sem acento, palavras em qualquer ordem e @usuário', async () => {
  const l = await as(vend, 'shop_save', { ...base, title: '120 questões de Antibióticos', subject: 'Farmacología', description: 'Lista comentada para o exame final.' });
  for (const sort of ['new', 'top']) {
    const find = async q => (await as(comp, 'shop_list', { q, sort })).items.map(x => x.id);
    for (const q of ['questoes antibi', 'QUESTÕES 120', 'antibioticos', 'antibióticos questões', 'farmacologia exame']) assert.deepStrictEqual(await find(q), [l.id], `${sort}: ${q}`);
    for (const q of ['questoes zzz', '%', '50%_']) assert.deepStrictEqual(await find(q), [], `${sort}: ${q}`);
    assert.deepStrictEqual(await find('  '), await find(''), 'só espaços: lista inteira');
    assert.ok((await find('')).length >= 2);
  }
  await as(vend, 'shop_remove', l.id);
  const joao = await signup('joao_perez@t.com', 'João Pérez');
  await as(joao, 'update_me', { username: 'maria_luz' });
  for (const q of ['joao', 'João Pérez', 'perez joao', '@maria_luz', 'maria_luz', 'joao_perez@t.com']) assert.deepStrictEqual((await as(admin, 'admin_users', q)).map(u => u.id), [joao], q);
  assert.ok((await as(admin, 'admin_users', '')).length > 3);
  assert.strictEqual((await as(admin, 'admin_users', 'zzzz')).length, 0);
  await rejects(as(joao, 'admin_users', 'joao'), /Apenas/);
});

test('loja: anúncio pausado continua abrindo para quem tem pedido em aberto, sem liberar o arquivo', async () => {
  const path2 = '99999999-2222-3333-4444-555555555555/pausado.pdf', l = await as(vend, 'shop_save', { ...base, title: 'Vai pausar', file: { ...FILE, path: path2 } });
  const o = await as(comp, 'shop_order', l.id);
  await as(vend, 'shop_save', { status: 'paused' }, l.id);
  const g = await as(comp, 'shop_get', l.id);
  assert.strictEqual(g.my_order.id, o.id); assert.strictEqual(g.my_order.status, 'pending');
  assert.strictEqual(g.access, null); assert.ok(!JSON.stringify(g).includes(path2)); assert.strictEqual(await as(comp, 'shop_can_read', path2), false);
  await rejects(as(outro, 'shop_get', l.id), /não está mais disponível/);
  await as(comp, 'shop_order_action', o.id, 'cancel');
  await rejects(as(comp, 'shop_get', l.id), /não está mais disponível/);
  await as(vend, 'shop_remove', l.id);
});

test('notificações: sino, agrupamento, privacidade e limpeza', async () => {
  const eu = await signup('sino@t.com', 'Rui Sino'), b1 = await signup('sino1@t.com', 'Bruno Lima'), b2 = await signup('sino2@t.com', 'Clara Dias');
  const list = u => as(u, 'notices_list'), n = async u => (await as(u, 'ping', null, null)).notices;
  const p = await as(eu, 'create_post', { type: 'text', text: 'Resumo de Anatomia', comments_open: true });
  await as(eu, 'add_comment', p.id, 'eu mesmo'); assert.strictEqual(await n(eu), 0, 'o próprio comentário não avisa');
  await as(b1, 'add_comment', p.id, 'muito bom'); await as(b1, 'add_comment', p.id, 'de novo'); await as(b2, 'add_comment', p.id, 'valeu');
  await as(b1, 'react', p.id, 1); await as(b2, 'react', p.id, -1);
  assert.strictEqual(await n(eu), 2, 'uma linha para comentários e uma para curtidas');
  let l = await list(eu);
  assert.strictEqual(l.length, 2); assert.strictEqual(l.find(x => x.kind === 'comment').who, 'Clara Dias e mais 1 pessoa');
  const like = l.find(x => x.kind === 'like'); assert.strictEqual(like.who, '1 pessoa'); assert.strictEqual(like.user, null, 'não diz quem gostou');
  assert.ok(l.every(x => x.new)); assert.strictEqual(await n(eu), 0); assert.ok((await list(eu)).every(x => !x.new));
  await as(b1, 'react', p.id, 0); assert.strictEqual((await list(eu)).length, 1, 'curtida desfeita some');
  await new Promise(r => setTimeout(r, 5));
  await as(b1, 'add_comment', p.id, 'mais um'); assert.strictEqual(await n(eu), 1);
  assert.strictEqual((await list(eu))[0].who, 'Bruno Lima', 'depois de visto, conta só os novos');
  await as(b2, 'add_comment', p.id, 'ok'); await as(eu, 'list_comments', p.id); assert.strictEqual(await n(eu), 0, 'abrir os comentários já conta como visto');
  await as(eu, 'delete_post', p.id); assert.strictEqual((await list(eu)).length, 0);
  await as(admin, 'admin_verify', eu, true); assert.strictEqual((await list(eu))[0].who, 'Selo de verificado');
  await rejects(as(eu, '_push_take'), /permission denied/); await rejects(as(eu, '_push_config', 'http://x'), /permission denied/);
});

test('notificações da loja: vendedor anônimo nunca aparece para quem compra', async () => {
  const v = await signup('sv@t.com', 'Vera Vende'), c = await signup('sc@t.com', 'Caio Compra');
  const l = await as(v, 'shop_save', { category: 'monitoria', title: 'Aula de Fisio', description: 'Aula particular de fisiologia, uma hora', price: 20000, anon: true, declared: true });
  const o = await as(c, 'shop_order', l.id);
  let r = (await as(v, 'notices_list'))[0]; assert.strictEqual(r.who, 'Caio Compra'); assert.match(r.text, /quer comprar/);
  await as(v, 'shop_order_action', o.id, 'release');
  const b = await as(c, 'notices_list'); assert.strictEqual(b[0].who, 'Monitoria confirmada'); assert.ok(!JSON.stringify(b).includes('Vera')); assert.ok(!JSON.stringify(b).includes(v));
  assert.strictEqual((await as(c, 'ping', null, null)).notices, 0);
  const o2 = await as(await signup('sc2@t.com', 'Duda'), 'shop_order', l.id); await as(v, 'shop_order_action', o2.id, 'refuse');
  const po = (await db.query("insert into payouts(user_id, amount, method, created_at) values ($1, 5000, 'pix', _now()) returning id", [v])).rows[0].id;
  await db.query("update payouts set status = 'paid', user_seen = false where id = $1", [po]);
  r = (await as(v, 'notices_list')).find(x => x.kind === 'payout'); assert.strictEqual(r.who + ' ' + r.text, 'Saque de R$ 50,00 transferido');
  r = (await db.query("select _notice(n) j from notices n where ref = $1 and user_id <> $2", [o2.id, v])).rows[0].j; assert.strictEqual(r.who + ' ' + r.text, 'Pedido cancelado pelo vendedor');
});

test('push: criptografia do padrão, fila, texto sem conteúdo privado e aparelho removido', async () => {
  const { makeHandler, encrypt, vapid, newKeys, b64, unb64 } = await import(path.join(__dirname, '..', 'functions', 'avisos', 'index.ts'));
  const cs = globalThis.crypto.subtle, EC = { name: 'ECDH', namedCurve: 'P-256' };
  // Exemplo oficial da RFC 8291 (apêndice A)
  const asPub = 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8', raw = unb64(asPub);
  const jwk = { kty: 'EC', crv: 'P-256', x: b64(raw.slice(1, 33)), y: b64(raw.slice(33)), d: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw' };
  const pubK = await cs.importKey('raw', raw, EC, true, []), privK = await cs.importKey('jwk', jwk, EC, true, ['deriveBits']);
  const out = await encrypt('When I grow up, I want to be a watermelon', 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', 'BTBZMqHH6r4Tts7J_aSIgg', { keys: { publicKey: pubK, privateKey: privK }, salt: unb64('DGv6ra1nlYgDCS1FRnbzlw') });
  assert.strictEqual(b64(out), 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN');
  // Assinatura VAPID confere com a chave pública
  const ks = await newKeys(), [, tok, k] = (await vapid(ks, 'https://fcm.googleapis.com/fcm/send/x')).match(/^vapid t=(.+), k=(.+)$/), [h, c, s] = tok.split('.');
  assert.ok(await cs.verify({ name: 'ECDSA', hash: 'SHA-256' }, await cs.importKey('raw', unb64(k), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']), unb64(s), new TextEncoder().encode(h + '.' + c)));
  assert.strictEqual(JSON.parse(Buffer.from(c, 'base64url')).aud, 'https://fcm.googleapis.com');

  const u = await signup('push@t.com', 'Pia Push'), o = await signup('push2@t.com', 'Otto Outro'); let sent = 0, status = 201;
  const svc = async (fn, a) => { await db.query('begin'); try { await db.query('set local role service_role'); const ks = Object.keys(a); const r = await db.query(`select public.${fn}(${ks.map((x, i) => x + ' => $' + (i + 1)).join(',')}) r`, Object.values(a)); await db.query('commit'); return r.rows[0].r; } catch (e) { await db.query('rollback'); throw e; } };
  const hd = makeHandler({ SUPABASE_URL: 'http://sb', SUPABASE_SERVICE_ROLE_KEY: 'k' }, async (url, i) => { if (url.startsWith('http://sb')) return new Response(JSON.stringify(await svc(url.split('/').pop(), JSON.parse(i.body)))); sent++; assert.strictEqual(i.headers.Topic, 'c' + conv); return new Response('', { status }); });
  const call = async b => (await hd(new Request('http://f', { method: 'POST', body: JSON.stringify(b || {}) }))).json();
  const key = (await call({ action: 'key' })).key; assert.strictEqual(key, (await call({ action: 'key' })).key, 'a chave é criada uma vez só');
  const conv = (await as(o, 'open_conversation', u)).id; await as(o, 'send_message', conv, 'antes');
  const q = async () => (await db.query('select * from push_queue order by id')).rows; assert.strictEqual((await q()).length, 0, 'sem aparelho não entra na fila');
  const sub = ['https://fcm.googleapis.com/fcm/send/abc', 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', 'BTBZMqHH6r4Tts7J_aSIgg'];
  await rejects(as(u, 'push_on', 'https://evil.com/fcm.googleapis.com/', sub[1], sub[2]), /não aceita/); await rejects(as(u, 'push_on', 'https://fcm.googleapis.com.evil.com/x', sub[1], sub[2]), /não aceita/);
  await as(u, 'push_on', ...sub);
  await as(o, 'send_message', conv, 'SEGREDO');
  let l = await q(); assert.strictEqual(l.length, 1); assert.strictEqual(l[0].title, 'Otto Outro'); assert.strictEqual(l[0].url, 'conversa/' + conv); assert.ok(!JSON.stringify(l).includes('SEGREDO'));
  await call(); assert.strictEqual(sent, 1); assert.strictEqual((await q()).length, 0); await call(); assert.strictEqual(sent, 1, 'não repete');
  const p = await as(u, 'create_post', { type: 'text', text: 'post secreto', anon: true }); await as(u, 'set_comments_open', p.id, true);
  await as(o, 'add_comment', p.id, 'oi'); await as(o, 'add_comment', p.id, 'oi 2'); await as(o, 'react', p.id, 1);
  l = await q(); assert.strictEqual(l.length, 1, 'comentários seguidos avisam uma vez; curtida não toca'); assert.ok(!/Otto|secreto|anônim|oi/.test(l[0].title + l[0].body)); await db.query('delete from push_queue');
  status = 410; await as(o, 'send_message', conv, 'x'); await call(); assert.strictEqual((await db.query('select count(*)::int c from push_subs where user_id = $1', [u])).rows[0].c, 0, 'aparelho desativado é removido');
  // erro no aviso não impede a mensagem
  await as(u, 'push_on', ...sub); await db.query("alter table push_queue rename to pq_x"); assert.ok((await as(o, 'send_message', conv, 'chega')).id); await db.query('alter table pq_x rename to push_queue');
  await as(u, 'push_off', sub[0]); assert.strictEqual((await db.query('select count(*)::int c from push_subs where user_id = $1', [u])).rows[0].c, 0);
});
