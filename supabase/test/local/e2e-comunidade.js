'use strict';
// Comunidade: filtros com respostas fora de ordem, busca, comentários, quizzes com várias páginas e troca de conta.
// Uso: com o servidor local no ar (npm run dev), node supabase/test/local/e2e-comunidade.js [pasta dos prints]
const assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
const { chromium } = require('playwright'), { Client } = require('pg');
const db = new Client({ connectionString: process.env.TEST_DB || 'postgres://postgres:postgres@localhost/mdev' });
const URL = process.env.APP_URL || 'http://localhost:8787/', OUT = process.argv[2] || '/tmp/shots-comunidade';
const errors = [];
async function login(pg, email) {
  await pg.click('a.btn.gh[href="#entrar"]'); await pg.fill('#email', email); await pg.fill('#senha', 'demo1234'); await pg.click('#lgBtn');
  await pg.waitForSelector('#feedL .post:not(.sk)');
}
async function open(browser, email, w = 390) {
  const ctx = await browser.newContext({ viewport: { width: w, height: 844 }, deviceScaleFactor: 2, serviceWorkers: 'block', hasTouch: true, isMobile: true });
  const pg = await ctx.newPage(); pg.on('pageerror', e => errors.push(email + ': ' + e.message));
  await pg.goto(URL); await login(pg, email);
  // Atrasa (ms) ou derruba (-1) as próximas chamadas cujo endereço contém o texto
  await pg.evaluate(() => { window.SLOW = []; const f = window.M_API; window.M_API = async (m, u, b) => { const i = SLOW.findIndex(s => (m + ' ' + u).includes(s[0])); if (i >= 0) { const [, ms] = SLOW.splice(i, 1)[0]; if (ms < 0) throw new Error('Sem conexão'); const r = await f(m, u, b); await new Promise(x => setTimeout(x, ms)); return r; } return f(m, u, b); }; });
  return pg;
}
const slow = (pg, ...l) => pg.evaluate(l => { window.SLOW = l; }, l);
const goto = (pg, h) => pg.evaluate(h => { location.hash = h; }, h);
const texts = (pg, s) => pg.locator(s).allTextContents();
const shot = async (pg, n) => { await pg.waitForTimeout(350); await pg.screenshot({ path: path.join(OUT, n + '.png') }); };
(async () => {
  fs.mkdirSync(OUT, { recursive: true }); await db.connect();
  const id = async e => (await db.query('select id from auth.users where email = $1', [e])).rows[0].id;
  const ana = await id('ana@exemplo.com'), diego = await id('diego@exemplo.com');
  const browser = await chromium.launch(), pg = await open(browser, 'sofia@exemplo.com');
  const post = (o, u = ana) => db.query("insert into posts(user_id, type, text, comments_open, created_at) values ($1, 'text', $2, true, _now() - $3::bigint) returning id", [u, o.t, o.ago || 0]).then(r => +r.rows[0].id);

  // Filtros: a resposta atrasada do filtro anterior não troca a lista
  await goto(pg, 'turma'); await pg.waitForSelector('#tuL .st, #tuL .empty');
  await db.query('update profiles set last_seen = _now() where id = $1', [diego]);
  await slow(pg, ['filter=online', 900]); await pg.click('#tuC [data-k="online"]'); await pg.click('#tuC [data-k="top"]');
  await pg.waitForSelector('#tuL .st .n'); const top = await texts(pg, '#tuL .st b'); await pg.waitForTimeout(1200);
  assert.deepStrictEqual(await texts(pg, '#tuL .st b'), top); assert.strictEqual(await pg.locator('#tuL .you').count(), 0);
  assert.strictEqual(await pg.getAttribute('#tuC [data-k="top"]', 'aria-pressed'), 'true');
  const old = await post({ t: 'SO DO MES', ago: 10 * 864e5 }); await db.query("insert into reactions(post_id, user_id, value, created_at) select $1, id, 1, _now() from profiles limit 9", [old]);
  await goto(pg, 'ranking'); await pg.waitForSelector('#rkL .pos, #rkL .plain .empty');
  await slow(pg, ['period=month', 900]); await pg.click('#rkC [data-k="month"]'); await pg.click('#rkC [data-k="week"]'); await pg.waitForTimeout(1300);
  assert.ok(!(await pg.textContent('#rkL')).includes('SO DO MES')); await pg.click('#rkC [data-k="month"]'); await pg.waitForSelector('#rkL :text("SO DO MES")');

  // Busca: @usuário, sem acento, e respostas fora de ordem
  await goto(pg, 'buscar'); const find = async q => { await pg.fill('#bq', q); await pg.waitForTimeout(600); return texts(pg, '#bL .cl b'); };
  assert.ok((await find('@sofia.vera')).length === 1); assert.ok((await find('matias rojas')).length === 1);
  await slow(pg, ['q=ana', 1200]); await pg.fill('#bq', 'ana'); await pg.waitForTimeout(400); await find('sofia'); await pg.waitForTimeout(1000);
  assert.ok((await texts(pg, '#bL .cl b')).every(t => /sof/i.test(t))); await shot(pg, 'busca');

  // Publicações: a resposta atrasada de um post não aparece no endereço de outro
  const A = await post({ t: 'Post A' }), B = await post({ t: '🎓 Pergunte a um veterano: post B' });
  await slow(pg, ['GET /posts/' + A, 900]); await goto(pg, 'post/' + A); await pg.waitForTimeout(100); await goto(pg, 'post/' + B); await pg.waitForTimeout(1300);
  assert.strictEqual(await pg.locator('#postC #p' + B).count(), 1); assert.strictEqual(await pg.locator('#postC #p' + A).count(), 0);

  // Comentários: campo à vista, link comprido quebra, falha ao atualizar não duplica, folha fechada não reabre
  for (let i = 0; i < 9; i++) await db.query('insert into comments(post_id, user_id, text, created_at) values ($1, $2, $3, _now())', [B, ana, i === 8 ? 'https://drive.google.com/file/d/' + 'x'.repeat(120) : 'Resposta comprida de um veterano para ocupar duas linhas na folha de comentários, número ' + i]);
  await pg.click('#postC [data-a="cmt"]'); await pg.waitForSelector('#cmI'); await pg.waitForTimeout(300);
  const box = await pg.locator('#cmF').boundingBox(); assert.ok(box.y + box.height <= 844, 'campo de comentário fora da tela'); assert.ok(await pg.evaluate(() => { const s = document.querySelector('#sheet'); return s.scrollWidth <= s.clientWidth; })); await shot(pg, 'comentarios');
  await slow(pg, ['GET /posts/' + B, -1]); await pg.fill('#cmI', 'UNICO'); await pg.click('#cmF .send'); await pg.waitForSelector('#toast:has-text("Comentário enviado")'); await pg.click('#cmF .send'); await pg.waitForTimeout(300);
  assert.strictEqual((await db.query("select 1 from comments where text = 'UNICO'")).rowCount, 1);
  await pg.keyboard.press('Escape'); await pg.waitForTimeout(300); await slow(pg, ['/comments', 700]); await pg.click('#postC [data-a="cmt"]'); await pg.keyboard.press('Escape'); await pg.waitForTimeout(1200); assert.ok(await pg.isHidden('#shw'));

  // Toques seguidos: fica o último, na tela e no banco
  await slow(pg, ['/react', 700]); await pg.click('#postC [data-a="up"]'); await pg.click('#postC [data-a="dn"]'); await pg.waitForTimeout(1400);
  assert.strictEqual(await pg.getAttribute('#postC [data-a="dn"]', 'aria-pressed'), 'true'); assert.strictEqual((await db.query('select value from reactions where post_id = $1', [B])).rows[0].value, -1);
  await db.query('update posts set hidden = true where id = $1', [B]); await pg.click('#postC [data-a="up"]'); await pg.waitForSelector('#postC .post.hid');

  // Quizzes: várias páginas, voltar e tempo esgotado não encolhem a lista
  const mk = await open(browser, 'ana@exemplo.com');
  const ids = await mk.evaluate(async () => { const r = []; for (let i = 0; i < 45; i++) { const f = new FormData(); f.set('type', 'quiz'); f.set('text', 'Quiz ' + i); f.set('options', '["Sim","Não"]'); f.set('quiz', JSON.stringify({ kind: 'abcd', answer: 0, hours: 24 })); r.push((await M_API('POST', '/posts', f)).id); } return r; });
  await goto(pg, 'quizzes'); await pg.waitForSelector('[data-qz="open"] .mq'); const n = () => pg.locator('[data-qz="open"] .mq').count();
  while (await pg.locator('[data-qz="open"] .more').count()) { await pg.locator('[data-qz="open"] .more').click().catch(() => {}); await pg.waitForTimeout(150); }
  assert.strictEqual(await n(), 45); assert.strictEqual(await pg.textContent('.qz-hd em'), '45');
  await pg.locator(`#qzL a[href="#post/${ids[2]}"]`).click(); await pg.waitForSelector('#postC .qz'); await slow(pg, ['GET /posts/', 900]);
  await pg.locator('#postC .po').first().focus(); await pg.keyboard.press('Enter'); assert.strictEqual(await pg.evaluate(() => document.activeElement.dataset.a), 'qzPick');
  await pg.click('#postC [data-a="answer"]'); await pg.waitForSelector('#postC .qz-r:has-text("Resposta enviada")');
  await pg.click('#s-post [data-a="back"]'); await pg.waitForTimeout(700); assert.strictEqual(await n(), 44); assert.ok(await pg.evaluate(() => scrollY) > 1500); await shot(pg, 'quizzes');
  await db.query('update posts set quiz_ends_at = _now() - 1 where id = $1', [ids[5]]); await pg.evaluate(id => { document.querySelector(`#qzL a[href="#post/${id}"]`).dataset.end = 1; }, ids[5]); await pg.waitForTimeout(6000);
  assert.strictEqual(await n(), 43); assert.ok(await pg.evaluate(() => scrollY) > 1500);
  // resposta atrasada do post não desfaz a que a pessoa já deu; quiz apagado explica o que houve
  await slow(pg, ['GET /posts/' + ids[3], 1200]); await goto(pg, 'post/' + ids[3]); await pg.locator('#postC .po').first().click(); await pg.click('#postC [data-a="answer"]'); await pg.waitForTimeout(1600);
  assert.ok((await pg.textContent('#postC')).includes('Resposta enviada'));
  await db.query('update posts set removed = true where id = $1', [ids[3]]); await pg.evaluate(() => { Date.now = (f => () => f() + 25 * 36e5)(Date.now); }); await pg.waitForSelector('#postC :text("Publicação indisponível")', { timeout: 8000 });

  // Perfil sem internet oferece tentar de novo
  await slow(pg, ['GET /users/', -1]); await goto(pg, 'perfil/' + ana); await pg.click('#pfC [data-a="retry"]'); await pg.waitForSelector('#pfC .pf h3');

  // Nome comprido e sem espaço não invade o contador; outra conta não vê a busca anterior
  await db.query("update profiles set name = 'anacarolinaoliveira2024', last_seen = _now(), show_online = true where id = $1", [ana]);
  const small = await open(browser, 'diego@exemplo.com', 320); await goto(small, 'turma'); await small.click('#tuC [data-k="online"]');
  const st = small.locator('.st', { hasText: 'anacarolina' }); await st.waitFor();
  assert.ok(await st.evaluate(e => { const r = document.createRange(); r.selectNodeContents(e.querySelector('.m b')); return r.getBoundingClientRect().right <= e.querySelector('.ct').getBoundingClientRect().left; })); await shot(small, 'nome-320');
  await goto(small, 'buscar'); await small.fill('#bq', 'sofia'); await small.waitForSelector('#bL .cl');
  await goto(small, 'ajustes'); await small.click('[data-a="logout"]'); const ok = small.locator('[data-a="logoutOk"]'); if (await ok.count()) await ok.click();
  await small.waitForSelector('a.btn.gh[href="#entrar"]'); await login(small, 'sofia@exemplo.com'); await goto(small, 'buscar'); assert.strictEqual(await small.inputValue('#bq'), ''); assert.strictEqual(await small.locator('#bL .cl').count(), 0);

  assert.deepStrictEqual(errors, []); console.log('ok: comunidade'); await browser.close(); await db.end();
})().catch(e => { console.error(e); process.exit(1); });
