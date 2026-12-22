'use strict';
// Quizzes no navegador: filtro Abertos/Encerrados no início e "Meus quizzes" no perfil.
// Uso: com o servidor local no ar (npm run dev), node supabase/test/local/e2e-quizzes.js [pasta dos prints]
const assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
const { chromium } = require('playwright'), { Client } = require('pg');
const db = new Client({ connectionString: process.env.TEST_DB || 'postgres://postgres:postgres@localhost/mdev' });
const URL = process.env.APP_URL || 'http://localhost:8787/', OUT = process.argv[2] || '/tmp/shots-quizzes';
const errors = [];
async function open(browser, email, opt = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, serviceWorkers: 'block', hasTouch: true, isMobile: true, ...opt });
  const pg = await ctx.newPage(); pg.on('pageerror', e => errors.push(email + ': ' + e.message));
  await pg.goto(URL); await pg.click('a.btn.gh[href="#entrar"]'); await pg.fill('#email', email); await pg.fill('#senha', 'demo1234'); await pg.click('#lgBtn');
  await pg.waitForSelector('#feedL .post:not(.sk)'); return pg;
}
const shot = async (pg, n) => { await pg.waitForTimeout(400); await pg.screenshot({ path: path.join(OUT, n + '.png') }); };
const wide = pg => pg.evaluate(() => document.documentElement.scrollWidth - innerWidth);
const chip = (pg, k) => pg.click(`#fdC [data-k="${k}"]`);
const has = (pg, t) => pg.waitForSelector(`#feedL .post:not(.sk):has-text("${t}")`);
(async () => {
  fs.mkdirSync(OUT, { recursive: true }); await db.connect();
  await db.query("update posts set removed = true where type = 'quiz'");
  const browser = await chromium.launch(), sofia = await open(browser, 'sofia@exemplo.com');
  const mk = (q, o, a, x = '') => sofia.evaluate(([q, o, a, x]) => { const f = new FormData(); f.set('type', 'quiz'); f.set('text', q); f.set('comments_open', '1'); f.set('options', JSON.stringify(o)); f.set('quiz', JSON.stringify({ kind: 'abcd', answer: a, explain: x, hours: 24 })); return window.M_API('POST', '/posts', f).then(p => p.id); }, [q, o, a, x]);
  const q1 = await mk('Qual nervo inerva o diafragma?', ['Vago', 'Frênico', 'Ulnar'], 1, 'C3, C4 e C5.'), q2 = await mk('Onde a bile é produzida?', ['Fígado', 'Baço'], 0, 'No fígado.'), q3 = await mk('Quantos ossos tem a mão?', ['27', '14'], 0);
  const diego = await open(browser, 'diego@exemplo.com', { colorScheme: 'dark' });

  // Abertos: só quizzes que ainda faltam responder
  await chip(diego, 'open'); await has(diego, 'Quantos ossos'); assert.strictEqual(await diego.locator('#feedL .post').count(), 3);
  await diego.locator(`#p${q1} .po`, { hasText: 'Frênico' }).click(); await diego.waitForSelector(`#p${q1} .qz-a`); await diego.locator(`#p${q2} .po`, { hasText: 'Baço' }).click(); await diego.waitForSelector(`#p${q2} .qz-r`);
  await diego.evaluate(() => scrollTo(0, 0)); await shot(diego, '1-abertos');
  await chip(diego, 'open'); await diego.waitForFunction(() => document.querySelectorAll('#feedL .post').length === 1); // tocar de novo atualiza
  await chip(diego, 'ended'); await diego.waitForSelector('#feedL .empty:has-text("Nenhum quiz encerrado")');

  // Meus quizzes, aberto pelo link da resposta enviada
  await chip(diego, ''); await has(diego, 'Qual nervo'); await diego.click(`#p${q1} .qz-a`); await diego.waitForSelector('.mq'); assert.strictEqual(await diego.locator('.mq').count(), 2);
  assert.match(await diego.textContent('.mqs'), /Respondido · resultado em 24 h/); assert.strictEqual(await diego.locator('.mq-s').count(), 0);
  await db.query('update posts set quiz_ends_at = _now() - 1 where id = any($1)', [[q1, q2]]);
  await diego.click('[data-a="pt"][data-k="g"]'); await diego.waitForSelector('.mq', { state: 'detached' }); await diego.click('[data-a="pt"][data-k="q"]');
  await diego.waitForSelector('.mq-s:has-text("1 de 2")'); await diego.waitForSelector('.mq:has-text("Você acertou")'); await diego.waitForSelector('.mq:has-text("Você errou. A certa é Fígado")'); await shot(diego, '2-meus-quizzes');
  await diego.click('.mq:has-text("Qual nervo")'); await diego.waitForSelector('#postC .qz-r.ok'); await diego.click('#s-post [data-a="back"]'); await diego.waitForSelector('.mq');

  // Encerrados
  await diego.click('.nav a[href="#feed"]'); await chip(diego, 'ended'); await has(diego, 'Onde a bile'); assert.strictEqual(await diego.locator('#feedL .post').count(), 2); assert.strictEqual(await diego.locator('#feedL .po.ok').count(), 2); await shot(diego, '3-encerrados');

  // Autora: não vê o próprio em Abertos, vê em Meus quizzes; o vazio leva a publicar e publicar volta para "Tudo"
  await chip(sofia, 'open'); await sofia.waitForSelector('#feedL .empty:has-text("Nenhum quiz para responder")'); await shot(sofia, '4-vazio');
  await sofia.click('[data-a="myQz"]'); await sofia.waitForSelector('.mq:has-text("Seu quiz")'); assert.strictEqual(await sofia.locator('.mq').count(), 3); await shot(sofia, '5-autora');
  await sofia.click('.nav a[href="#feed"]'); await sofia.click('[data-a="pubQz"]'); await sofia.waitForSelector('.qz-c'); await sofia.click('#qzP'); await sofia.waitForSelector('#feedL .post .qz'); assert.strictEqual(await sofia.getAttribute('#fdC [data-k=""]', 'aria-pressed'), 'true');

  // Troca rápida de filtro com internet lenta: vale o último toque
  await diego.route(/__rpc\/quiz_list/, async r => { if ((r.request().postData() || '').includes('"ended"')) await new Promise(x => setTimeout(x, 900)); await r.continue(); });
  await chip(diego, 'open'); await chip(diego, 'ended'); await chip(diego, 'open'); await has(diego, 'Quantos ossos'); await diego.waitForTimeout(1200); assert.strictEqual(await diego.locator('#feedL .po.ok').count(), 0); await diego.unroute(/__rpc\/quiz_list/);

  // Meus quizzes: trocar de aba ou de pessoa com internet lenta não mistura as telas
  await diego.route(/__rpc\/quiz_list/, async r => { await new Promise(x => setTimeout(x, 900)); await r.continue(); });
  await diego.click('.nav a[href="#perfil"]'); await diego.click('[data-a="pt"][data-k="q"]'); await diego.waitForTimeout(300); await diego.click('[data-a="pt"][data-k="g"]'); await diego.waitForTimeout(1500);
  assert.strictEqual(await diego.locator('.mq').count(), 0); assert.ok(await diego.locator('#pfC .grid').count());
  const uid = await sofia.evaluate(() => window.M_API('GET', '/me').then(m => (m.user || m).id));
  await diego.click('[data-a="pt"][data-k="q"]'); await diego.waitForTimeout(300); await diego.evaluate(u => { location.hash = '#perfil/' + u; }, uid); await diego.waitForTimeout(1500);
  assert.strictEqual(await diego.locator('.mq').count(), 0); assert.match(await diego.textContent('#pfC'), /Sof/); await diego.unroute(/__rpc\/quiz_list/);
  // O tempo acaba com "Meus quizzes" na tela: o resultado aparece sozinho
  await diego.click('.nav a[href="#feed"]'); await chip(diego, 'open'); await diego.locator(`#p${q3} .po`, { hasText: '27' }).click(); await diego.waitForSelector(`#p${q3} .qz-a`);
  await db.query('update posts set quiz_ends_at = _now() + 4000 where id = $1', [q3]); await diego.click(`#p${q3} .qz-a`); await diego.waitForSelector('.mq:has-text("Quantos ossos"):has-text("resultado em")');
  await diego.waitForSelector('.mq:has-text("Quantos ossos"):has-text("Você acertou")', { timeout: 15000 }); await diego.waitForSelector('.mq-s:has-text("2 de 3")');
  // Apagar o único item do filtro mostra o aviso de vazio
  await db.query("update posts set removed = true where type = 'quiz' and id <> $1", [q3]);
  await sofia.click('.nav a[href="#feed"]'); await chip(sofia, 'ended'); await sofia.waitForFunction(() => document.querySelectorAll('#feedL .post:not(.sk)').length === 1);
  await sofia.click(`#p${q3} [data-a="more"]`); await sofia.click('[data-a="delPost"]'); await sofia.click('[data-a="delPostOk"]'); await sofia.waitForSelector('#feedL .empty:has-text("Nenhum quiz encerrado")');
  await diego.click('.nav a[href="#feed"]');

  // Mais de 20: carrega o resto ao rolar; telas pequenas não estouram
  for (let i = 0; i < 22; i++) await mk('Pergunta de paginação ' + i, ['Sim', 'Não'], 0);
  await chip(diego, 'open'); await diego.waitForFunction(() => document.querySelectorAll('#feedL .post:not(.sk)').length >= 20);
  for (let i = 0; i < 12 && await diego.locator('#feedL .post').count() < 22; i++) { await diego.evaluate(() => scrollTo(0, document.body.scrollHeight)); await diego.waitForTimeout(300); }
  assert.strictEqual(await diego.locator('#feedL .post').count(), 22);
  await sofia.click('.nav a[href="#perfil"]'); await sofia.click('[data-a="pt"][data-k="q"]'); await sofia.waitForSelector('.mq'); await sofia.click('[data-a="qzMore"]'); await sofia.waitForFunction(() => document.querySelectorAll('.mq').length === 22);
  for (const w of [320, 360]) { await sofia.setViewportSize({ width: w, height: 640 }); assert.ok(await wide(sofia) <= 0, 'perfil em ' + w); await diego.setViewportSize({ width: w, height: 640 }); assert.ok(await wide(diego) <= 0, 'feed em ' + w); assert.ok(await diego.evaluate(() => { const c = document.querySelector('#fdC'); return c.scrollWidth <= c.clientWidth; }), 'filtros em ' + w); }
  await diego.evaluate(() => scrollTo(0, 0)); await shot(diego, '6-320');
  await browser.close(); await db.end(); assert.deepStrictEqual(errors, []); console.log('ok');
})().catch(e => { console.error(e, errors); process.exit(1); });
