'use strict';
// Comunidade > Veteranos: perguntar (com nome e anônimo), responder, aviso de resposta, busca e filtros.
// Uso: com o servidor local no ar (npm run dev), node supabase/test/local/e2e-veteranos.js [pasta dos prints]
const assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
const { chromium } = require('playwright'), { Client } = require('pg');
const db = new Client({ connectionString: process.env.TEST_DB || 'postgres://postgres:postgres@localhost/mdev' });
const URL = process.env.APP_URL || 'http://localhost:8787/', OUT = process.argv[2] || '/tmp/shots-veteranos', errors = [];
async function open(browser, email, opt = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, serviceWorkers: 'block', hasTouch: true, isMobile: true, ...opt });
  const pg = await ctx.newPage(); pg.on('pageerror', e => errors.push(email + ': ' + e.message));
  await pg.goto(URL); await pg.click('a.btn.gh[href="#entrar"]'); await pg.fill('#email', email); await pg.fill('#senha', 'demo1234'); await pg.click('#lgBtn');
  await pg.waitForSelector('#feedL .post:not(.sk)'); return pg;
}
const shot = async (pg, n) => { await pg.waitForTimeout(450); await pg.screenshot({ path: path.join(OUT, n + '.png') }); };
const vet = async pg => { await pg.click('.nav a[href="#turma"]'); await pg.click('#s-turma .sg a[href="#veteranos"]'); await pg.waitForSelector('#vtL .mq, #vtL .empty'); };
const wide = pg => pg.evaluate(() => document.documentElement.scrollWidth - innerWidth);
const rows = pg => pg.locator('#vtL .mq b').allTextContents();
(async () => {
  fs.mkdirSync(OUT, { recursive: true }); await db.connect();
  await db.query("update profiles set semester = '9º semestre' where id = (select id from auth.users where email = 'diego@exemplo.com')");
  const browser = await chromium.launch(), sofia = await open(browser, 'sofia@exemplo.com'), diego = await open(browser, 'diego@exemplo.com', { colorScheme: 'dark' });

  // Vazio > perguntar anônimo: sem tipos nem chave de comentários
  await vet(sofia); await shot(sofia, '0-vazio'); await sofia.click('#vtL [data-a="pubAsk"]'); await sofia.waitForSelector('#nvH:has-text("Pergunte a um veterano")');
  assert.ok(await sofia.isHidden('#types')); assert.ok(await sofia.isHidden('#cmRow'));
  await sofia.click('label.sw:has(#anon)'); await sofia.fill('#txt', 'Como vocês fizeram para fixar Anatomia no 1º semestre?'); await shot(sofia, '1-perguntar'); await sofia.click('#pubB');
  await sofia.waitForSelector('#vtL .mq:has-text("Sua pergunta anônima")'); assert.strictEqual(await sofia.getAttribute('#vtC [data-k="mine"]', 'aria-pressed'), 'true');
  // Publicar pelo Início volta ao modo normal
  await sofia.click('.nav a[href="#feed"]'); await sofia.click('#cmpAv'); await sofia.waitForSelector('#types:not([hidden])'); assert.strictEqual(await sofia.textContent('#nvH'), 'Nova publicação'); await sofia.click('#s-novo [data-a="back"]');
  // Pergunta com nome
  await vet(sofia); await sofia.click('#fab'); await sofia.fill('#txt', 'Vale a pena fazer monitoria?'); await sofia.click('#pubB'); await sofia.waitForSelector('#vtL .mq:has-text("monitoria")');

  // Veterano responde e o semestre dele aparece
  await vet(diego); await diego.waitForSelector('#vtL .mq'); assert.strictEqual((await rows(diego)).length, 2);
  await diego.click('#vtL .mq:has-text("Anatomia")'); await diego.waitForSelector('#postC .askb button:has-text("Responder")'); await shot(diego, '2-pergunta-escuro');
  assert.ok(!(await diego.textContent('#postC')).includes('Sof'));
  await diego.click('#postC .askb button'); await diego.fill('#cmI', 'Eu fazia flashcards todo dia e desenhava os ossos.'); await diego.click('#cmF .send'); await diego.waitForSelector('.cm .sem:has-text("9º semestre")');
  await diego.keyboard.press('Escape'); await diego.waitForSelector('#postC .askb :text("1 resposta")');
  await diego.click('#s-post [data-a="back"]'); await diego.waitForSelector('#vtL .mq:has-text("1 resposta")'); await shot(diego, '3-lista-escuro');

  // Quem perguntou recebe o número e ele some ao ler
  await sofia.click('.nav a[href="#feed"]'); await sofia.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await sofia.waitForTimeout(500); assert.ok(await sofia.isHidden('#bdQz'), 'a barra de baixo não muda');
  await sofia.click('.nav a[href="#turma"]'); await sofia.waitForSelector('#s-turma [data-askn]:not([hidden]):has-text("1")'); await shot(sofia, '3-aviso');
  await sofia.click('#s-turma .sg a[href="#veteranos"]'); await sofia.click('#vtC [data-k="mine"]'); await sofia.waitForSelector('#vtL .mq:has-text("Anatomia") .un:has-text("1")'); await shot(sofia, '4-minhas');
  await sofia.click('#vtL .mq:has-text("Anatomia")'); await sofia.click('#postC .askb button:has-text("Ver 1 resposta")'); await sofia.waitForSelector('.cm:has-text("flashcards")'); await shot(sofia, '5-respostas');
  assert.ok(await sofia.isHidden('#s-turma [data-askn]')); await sofia.fill('#cmI', 'Obrigada!'); await sofia.click('#cmF .send'); await sofia.waitForSelector('.cm:has-text("Autor (anônimo)")');
  await sofia.keyboard.press('Escape'); await sofia.click('#s-post [data-a="back"]'); await sofia.waitForSelector('#vtL .mq:has-text("Anatomia")'); assert.strictEqual(await sofia.locator('#vtL .mq .un').count(), 0);

  // Busca nas respostas, sem acento; resposta atrasada não troca a lista
  await sofia.click('#vtC [data-k="all"]'); await sofia.fill('#vq', 'FLASHCARDS anatomia'); await sofia.waitForFunction(() => document.querySelectorAll('#vtL .mq').length === 1); await sofia.fill('#vq', 'zzz'); await sofia.waitForSelector('#vtL .empty:has-text("Nenhuma pergunta encontrada")');
  await sofia.fill('#vq', ''); await sofia.waitForFunction(() => document.querySelectorAll('#vtL .mq').length === 2);
  await db.query("insert into posts(user_id, type, ask, text, created_at) select id, 'text', true, 'Pergunta do Diego', _now() from auth.users where email = 'diego@exemplo.com'");
  await sofia.evaluate(() => { const f = window.M_API; window.M_API = async (m, u, b) => { const r = await f(m, u, b); if (u.includes('filter=mine')) await new Promise(x => setTimeout(x, 900)); return r; }; });
  await sofia.click('#vtC [data-k="mine"]'); await sofia.click('#vtC [data-k="all"]'); await sofia.waitForTimeout(1300); assert.strictEqual(await sofia.getAttribute('#vtC [data-k="all"]', 'aria-pressed'), 'true'); assert.ok((await rows(sofia)).includes('Pergunta do Diego'));

  // O Início fica como antes; telas pequenas e grandes sem corte
  await diego.click('.nav a[href="#feed"]'); await diego.reload(); await diego.waitForSelector('#feedL .post:not(.sk)'); assert.ok(!(await diego.textContent('#feedL')).includes('monitoria?')); assert.strictEqual(await diego.locator('#feedL .askb').count(), 0);
  for (const w of [320, 360, 1280]) { const p = await open(browser, 'ana@exemplo.com', { viewport: { width: w, height: 800 }, isMobile: w < 1000 }); await vet(p); assert.ok(await wide(p) <= 0, 'largura ' + w); assert.ok(await p.evaluate(() => [...document.querySelectorAll('#s-veteranos .sg a')].every(a => a.scrollWidth <= a.clientWidth + 1)), 'abas cortadas em ' + w); await shot(p, 'w' + w); await p.context().close(); }
  assert.deepStrictEqual(errors, []); console.log('ok: veteranos'); await browser.close(); await db.end();
})().catch(e => { console.error(e); process.exit(1); });
