'use strict';
// Quizzes fora do início: aba Quizzes em Comunidade, número na barra e "Meus quizzes" no perfil.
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
const quizzes = async pg => { await pg.click('.nav a[href="#turma"]'); await pg.click('#s-turma .sg a[href="#quizzes"]'); await pg.waitForSelector('#qzL [data-a="myQz"]'); };
const row = t => `#qzL .mq:has-text("${t}")`;
const back = async pg => { await pg.click('#s-post [data-a="back"]'); await pg.waitForSelector('#s-quizzes:not([hidden]) .mq'); };
const reply = async (pg, id, t) => { await pg.locator(`#postC #p${id} .po`, { hasText: t }).click(); await pg.click(`#postC #p${id} [data-a="answer"]`); await pg.waitForSelector(`#postC #p${id} .qz-r:has-text("Resposta enviada")`); };
(async () => {
  fs.mkdirSync(OUT, { recursive: true }); await db.connect();
  await db.query("update posts set removed = true where type = 'quiz'");
  const browser = await chromium.launch(), sofia = await open(browser, 'sofia@exemplo.com');
  const mk = (q, o, a, x = '') => sofia.evaluate(([q, o, a, x]) => { const f = new FormData(); f.set('type', 'quiz'); f.set('text', q); f.set('comments_open', '1'); f.set('options', JSON.stringify(o)); f.set('quiz', JSON.stringify({ kind: 'abcd', answer: a, explain: x, hours: 24, level: 'media' })); return window.M_API('POST', '/posts', f).then(p => p.id); }, [q, o, a, x]);
  const q1 = await mk('Qual nervo inerva o diafragma?', ['Vago', 'Frênico', 'Ulnar'], 1, 'C3, C4 e C5.'), q2 = await mk('Onde a bile é produzida?', ['Fígado', 'Baço'], 0, 'No fígado.'), q3 = await mk('Quantos ossos tem a mão?', ['27', '14'], 0);
  const diego = await open(browser, 'diego@exemplo.com', { colorScheme: 'dark' });

  // Início sem quiz e sem filtros; a barra avisa quantos faltam e a bolinha de publicações novas não conta quiz
  assert.strictEqual(await diego.locator('#feedL .qz').count(), 0); assert.strictEqual(await diego.locator('#fdC').count(), 0);
  await diego.waitForSelector('#bdQz:has-text("3")'); assert.ok(await diego.locator('#newPill').isHidden()); await shot(diego, '1-inicio');

  // Lista, marcar, trocar e só então enviar
  await quizzes(diego); assert.ok(await diego.locator('#bdQz').isHidden()); assert.strictEqual(await diego.locator('#qzL [data-end]').count(), 3);
  assert.strictEqual(await diego.locator('.qz-hd').count(), 1); await shot(diego, '2-quizzes');
  await diego.click(row('Qual nervo')); await diego.locator(`#postC #p${q1} .po`, { hasText: 'Vago' }).click();
  assert.strictEqual((await db.query('select count(*)::int n from poll_votes where post_id = $1', [q1])).rows[0].n, 0); await shot(diego, '3-marcada');
  await reply(diego, q1, 'Frênico'); assert.match(await diego.textContent(`#postC #p${q1} .po.pick`), /Frênico/); assert.strictEqual(await diego.locator('#postC .po.pick').count(), 1);
  await back(diego); await diego.waitForFunction(() => document.querySelectorAll('#qzL [data-end]').length === 2);
  await diego.click(row('Onde a bile')); await reply(diego, q2, 'Baço'); await back(diego); await diego.waitForFunction(() => document.querySelectorAll('#qzL [data-end]').length === 1);
  await diego.click('.nav a[href="#feed"]'); await diego.waitForSelector('#bdQz:has-text("1")');

  // Envio com erro mantém a marcação e deixa tentar de novo
  await quizzes(diego); await diego.click(row('Quantos ossos')); await diego.route(/__rpc\/vote/, r => r.abort());
  await diego.locator(`#postC #p${q3} .po`, { hasText: '27' }).click(); await diego.click('#postC [data-a="answer"]'); await diego.waitForSelector('#toast:not([hidden])'); await diego.waitForSelector('#postC .qz:not(.busy) .po.pick:has-text("27")'); await diego.unroute(/__rpc\/vote/); await back(diego);

  // Meus quizzes
  await diego.click('#qzL [data-a="myQz"]'); await diego.waitForSelector('#mqW .mq'); assert.strictEqual(await diego.locator('#mqW .mq').count(), 2);
  assert.match(await diego.textContent('#mqW .mqs'), /Respondido · resultado em 24 h/); assert.strictEqual(await diego.locator('.mq-s').count(), 0);
  await db.query('update posts set quiz_ends_at = _now() - 1 where id = any($1)', [[q1, q2]]);
  await diego.click('[data-a="pt"][data-k="g"]'); await diego.waitForSelector('#mqW', { state: 'detached' }); await diego.click('[data-a="pt"][data-k="q"]');
  await diego.waitForSelector('.mq-s:has-text("1 de 2")'); await diego.waitForSelector('#mqW .mq:has-text("Você acertou")'); await diego.waitForSelector('#mqW .mq:has-text("Você errou. A certa é Fígado")'); await shot(diego, '4-meus-quizzes');
  await diego.click('#mqW .mq:has-text("Qual nervo")'); await diego.waitForSelector('#postC .qz-r.ok'); await diego.click('#s-post [data-a="back"]'); await diego.waitForSelector('#mqW .mq');

  // Encerrados na mesma tela
  await quizzes(diego); await diego.waitForSelector(row('Resposta certa: Fígado')); assert.strictEqual(await diego.locator('#qzL .mq:has-text("Resposta certa")').count(), 2); await shot(diego, '5-com-encerrados');

  // Autora: o próprio não entra em "Para responder"; criar quiz pelo botão leva a Meus quizzes
  await quizzes(sofia); await sofia.waitForSelector('#qzL .empty:has-text("Nenhum quiz para responder")'); await shot(sofia, '6-vazio');
  await sofia.click('#fab'); await sofia.fill('#txt', 'Qual é o maior osso?'); await sofia.fill('.qzo[data-i="0"]', 'Fêmur'); await sofia.fill('.qzo[data-i="1"]', 'Tíbia'); await sofia.click('.qz-ok[data-i="0"]'); await sofia.click('#pubB'); await sofia.waitForSelector('#mqW .mq:has-text("Seu quiz")'); assert.strictEqual(await sofia.locator('#mqW .mq').count(), 4); await shot(sofia, '7-autora');
  await sofia.click('.nav a[href="#feed"]'); await sofia.waitForFunction(() => !document.querySelector('#fab').dataset.a); await sofia.click('#cmpAv'); await sofia.waitForSelector('#types'); await sofia.goto(URL + '#feed');

  // Meus quizzes: trocar de aba ou de pessoa com internet lenta não mistura as telas
  await diego.route(/__rpc\/quiz_list/, async r => { await new Promise(x => setTimeout(x, 900)); await r.continue(); });
  await diego.click('.nav a[href="#perfil"]'); await diego.click('[data-a="pt"][data-k="q"]'); await diego.waitForTimeout(300); await diego.click('[data-a="pt"][data-k="g"]'); await diego.waitForTimeout(1500);
  assert.strictEqual(await diego.locator('#mqW').count(), 0); assert.ok(await diego.locator('#pfC .grid').count());
  const uid = await sofia.evaluate(() => window.M_API('GET', '/me').then(m => (m.user || m).id));
  await diego.click('[data-a="pt"][data-k="q"]'); await diego.waitForTimeout(300); await diego.evaluate(u => { location.hash = '#perfil/' + u; }, uid); await diego.waitForTimeout(1500);
  assert.strictEqual(await diego.locator('#mqW').count(), 0); assert.match(await diego.textContent('#pfC'), /Sof/); await diego.unroute(/__rpc\/quiz_list/);

  // O tempo acaba com a lista na tela, e depois com "Meus quizzes" na tela: muda sozinho
  await quizzes(diego); await diego.click(row('Quantos ossos')); await reply(diego, q3, '27'); await back(diego);
  const q4 = await mk('Quantas costelas temos?', ['24', '20'], 0); await db.query('update posts set quiz_ends_at = _now() + 6000 where id = $1', [q4]);
  await diego.click('.nav a[href="#feed"]'); await quizzes(diego); await diego.waitForSelector('#qzL [data-end]:has-text("costelas")'); await diego.waitForSelector('#qzL .mq:not([data-end]):has-text("costelas")', { timeout: 15000 });
  await db.query('update posts set quiz_ends_at = _now() + 4000 where id = $1', [q3]); await diego.click('#qzL [data-a="myQz"]'); await diego.waitForSelector('#mqW .mq:has-text("Quantos ossos"):has-text("resultado em")');
  await diego.waitForSelector('#mqW .mq:has-text("Quantos ossos"):has-text("Você acertou")', { timeout: 15000 }); await diego.waitForSelector('.mq-s:has-text("2 de 3")');

  // Início continua sem quiz mesmo se o servidor ainda mandar (função antiga do banco)
  const quiz = await sofia.evaluate(i => window.M_API('GET', '/posts/' + i), q3);
  await diego.route(/__rpc\/feed/, async r => { const x = await r.fetch(), j = await x.json(); (j.data || j).posts.unshift(quiz); await r.fulfill({ response: x, json: j }); });
  await diego.goto(URL + '#feed'); await diego.reload(); await diego.waitForSelector('#feedL .post:not(.sk)'); assert.strictEqual(await diego.locator('#feedL .qz').count(), 0); await diego.unroute(/__rpc\/feed/);

  // Mais de 20: carrega o resto ao rolar; telas pequenas não estouram
  await db.query("update posts set removed = true where type = 'quiz'");
  for (let i = 0; i < 22; i++) await mk('Pergunta de paginação ' + i, ['Sim', 'Não'], 0);
  await quizzes(diego); await diego.waitForFunction(() => document.querySelectorAll('#qzL [data-end]').length >= 20);
  for (let i = 0; i < 12 && await diego.locator('#qzL [data-end]').count() < 22; i++) { const b = diego.locator('[data-a="qzlMore"]'); if (await b.count()) await b.click().catch(() => {}); await diego.waitForTimeout(300); }
  assert.strictEqual(await diego.locator('#qzL [data-end]').count(), 22);
  await sofia.click('.nav a[href="#perfil"]'); await sofia.click('[data-a="pt"][data-k="q"]'); await sofia.waitForSelector('#mqW .mq'); await sofia.click('[data-a="qzMore"]'); await sofia.waitForFunction(() => document.querySelectorAll('#mqW .mq').length === 22);
  for (const w of [320, 360]) { await sofia.setViewportSize({ width: w, height: 640 }); assert.ok(await wide(sofia) <= 0, 'perfil em ' + w); await diego.setViewportSize({ width: w, height: 640 }); assert.ok(await wide(diego) <= 0, 'quizzes em ' + w); }
  await diego.evaluate(() => scrollTo(0, 0)); await shot(diego, '8-320');
  await browser.close(); await db.end(); assert.deepStrictEqual(errors, []); console.log('ok');
})().catch(e => { console.error(e, errors); process.exit(1); });
