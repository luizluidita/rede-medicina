'use strict';
// Quiz no navegador: escrever e publicar, responder certo e errado, pistas, foto, anônimo.
// Uso: com o servidor local no ar (npm run dev), node supabase/test/local/e2e-quiz.js [pasta dos prints]
const assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
const { chromium } = require('playwright'), { Client } = require('pg');
const db = new Client({ connectionString: process.env.TEST_DB || 'postgres://postgres:postgres@localhost/mdev' });
const URL = process.env.APP_URL || 'http://localhost:8787/', OUT = process.argv[2] || '/tmp/shots-quiz';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAFklEQVQI12P8z8DAwMDAxMDAwMDAAAANHQEDasKb6QAAAABJRU5ErkJggg==', 'base64');
const errors = [];
let taps = 0, keys = 0;
async function open(browser, email, opt = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, serviceWorkers: 'block', hasTouch: true, isMobile: true, ...opt });
  const pg = await ctx.newPage();
  pg.on('pageerror', e => errors.push(email + ': ' + e.message));
  await pg.goto(URL); await pg.click('a.btn.gh[href="#entrar"]'); await pg.fill('#email', email); await pg.fill('#senha', 'demo1234'); await pg.click('#lgBtn');
  await pg.waitForSelector('#feedL .post:not(.sk)');
  return pg;
}
const tap = async (pg, s) => { taps++; await pg.locator(s).first().click(); };
const type = async (pg, s, t) => { taps++; keys += t.length; await pg.fill(s, t); };
const shot = async (pg, n, full) => { await pg.waitForTimeout(450); await pg.screenshot({ path: path.join(OUT, n + '.png'), fullPage: !!full }); };
const wide = pg => pg.evaluate(() => document.documentElement.scrollWidth - innerWidth);
const first = '#postC .post:not(.sk) >> nth=0';
// Marca a alternativa e envia; depois de publicar, abre o quiz por "Meus quizzes".
const reply = async (pg, i) => { await pg.locator(first).locator('.po').nth(i).click(); assert.strictEqual(await pg.locator(first).locator('.qz-r').count(), 0); await pg.locator(first).locator('[data-a="answer"]').click(); };
const own = async pg => { await pg.waitForSelector('#toast:has-text("Quiz publicado")'); await pg.waitForFunction(() => location.hash === '#perfil'); await pg.locator('.mq').first().click(); await pg.waitForSelector(first); };
(async () => {
  fs.mkdirSync(OUT, { recursive: true }); await db.connect();
  const endIn = ms => db.query('update posts set quiz_ends_at = _now() + $1 where id = (select max(id) from posts)', [ms]); // adianta o fim do último quiz
  const browser = await chromium.launch(), sofia = await open(browser, 'sofia@exemplo.com'), diego = await open(browser, 'diego@exemplo.com', { colorScheme: 'dark' });
  const see = async () => { const id = (await db.query("select max(id) id from posts where type = 'quiz'")).rows[0].id; await diego.goto(URL + '#post/' + id); await diego.reload(); await diego.waitForSelector(first + ' >> .qz'); };
  const start = async () => { await sofia.goto(URL + '#feed'); taps = keys = 0; await tap(sofia, '#cmpAv'); await tap(sofia, '#types [data-k="quiz"]'); };

  // As perguntas do sistema só existem no jogo: aqui não há sorteio nem banco
  await start(); await sofia.waitForSelector('.qzo'); for (const x of ['Sortear', 'pergunta pronta', 'Escrever a minha']) assert.strictEqual(await sofia.locator('.nv', { hasText: x }).count(), 0); assert.strictEqual(await sofia.locator('#qzTp').count(), 0);
  // Escreve no modelo e publica: q pergunta, o alternativas, k a certa
  const write = async ({ q, o, k, kind = 'abcd', clues, anon }) => { await start(); await sofia.click(`[data-a="qzK"][data-k="${kind}"]`); if (q) await sofia.fill('#txt', q); for (const [i, c] of (clues || []).entries()) await sofia.fill(`.qzc[data-i="${i}"]`, c); for (const [i, x] of (o || []).entries()) await sofia.fill(`.qzo[data-i="${i}"]`, x); await sofia.click(`.qz-ok[data-i="${k}"]`); if (anon) await sofia.locator('label.sw:has(#anon)').click(); await sofia.click('#pubB'); await own(sofia); };
  await write({ q: 'Qual destes é um osso?', o: ['Fêmur', 'Baço', 'Aorta'], k: 0 });
  await see(); assert.strictEqual(await diego.locator(first + ' >> .qz-r').count(), 0); await shot(diego, '2-antes-de-responder');
  await reply(diego, 0); await diego.waitForSelector(first + ' >> .qz-r:has-text("Resposta enviada")'); await shot(diego, '3-enviada');
  assert.strictEqual(await diego.locator(first + ' >> .po.ok').count(), 0);
  await diego.locator(first).locator('[data-a="cmt"]').click(); await diego.waitForSelector('#sheet:has-text("ninguém dar spoiler")'); assert.strictEqual(await diego.locator('#cmF').count(), 0); await shot(diego, '3b-comentarios-fechados'); await diego.keyboard.press('Escape'); await diego.waitForSelector('#shw', { state: 'hidden' });
  // o tempo acaba com o quiz na tela: resultado e comentários aparecem sozinhos
  await endIn(6000); await see(); assert.strictEqual(await diego.locator(first + ' >> .po.ok').count(), 0);
  await diego.locator(first).locator('[data-a="cmt"]').click(); await diego.waitForSelector('#sheet [data-cm]'); await diego.waitForSelector('#cmF', { timeout: 20000 }); await diego.keyboard.press('Escape'); await diego.waitForSelector('#shw', { state: 'hidden' });
  await diego.waitForSelector(first + ' >> .qz-r.ok', { timeout: 15000 }); assert.strictEqual(await diego.locator(first + ' >> [data-a="cmt"].off').count(), 0); await shot(diego, '3c-acertou');
  await diego.locator(first).locator('[data-a="cmt"]').click(); await diego.fill('#cmI', 'Boa pergunta!'); await diego.click('#cmF .send'); await diego.waitForSelector('#cmsL:has-text("Boa pergunta!")'); await diego.keyboard.press('Escape');

  // Escrever no modelo
  await start(); 
  await sofia.click('#pubB'); await sofia.waitForSelector('#toast:has-text("Escreva a pergunta")');
  await type(sofia, '#txt', 'Onde nasce o rio inventado?');
  await type(sofia, '.qzo[data-i="0"]', 'No morro'); await type(sofia, '.qzo[data-i="2"]', 'Na serra'); await type(sofia, '.qzo[data-i="3"]', 'No lago');
  await sofia.click('#pubB'); await sofia.waitForSelector('#toast:has-text("círculo da resposta certa")');
  await tap(sofia, '.qz-ok[data-i="2"]'); await sofia.click('[data-a="qzLv"][data-k="facil"]'); await sofia.click('[data-a="qzH"][data-h="6"]'); await sofia.fill('#qzE', 'A serra fica no alto.');
  assert.strictEqual(await sofia.inputValue('#txt'), 'Onde nasce o rio inventado?'); await shot(sofia, '4-escrever', true);
  await tap(sofia, '#pubB'); await own(sofia); await sofia.waitForSelector('#postC .post:has-text("Onde nasce") .po.ok:has-text("Na serra")'); console.log('escrever: toques', taps, 'letras', keys);
  await see(); await reply(diego, 0); await diego.waitForSelector(first + ' >> .qz-r'); await endIn(-1); await see(); await diego.waitForSelector(first + ' >> .qz-r.no:has-text("Na serra")'); await shot(diego, '5-errou');

  // Pistas, foto pronta, foto própria, verdadeiro ou falso anônimo
  await write({ kind: 'pistas', clues: ['Sou um órgão', 'Fico no tórax', 'Bato sem parar'], o: ['Coração', 'Fígado'], k: 0 }); await sofia.waitForSelector(first + ' >> .qz-p');
  await see(); assert.strictEqual(await diego.locator(first).locator('.qz-p li').count(), 1);
  await diego.locator(first).locator('[data-a="qzClue"]').click(); assert.strictEqual(await diego.locator(first).locator('.qz-p li').count(), 2);
  await diego.locator(first).locator('[data-a="up"]').click(); assert.strictEqual(await diego.locator(first).locator('.qz-p li').count(), 2); await shot(diego, '6-pistas');
  await start(); await sofia.click('[data-a="qzK"][data-k="foto"]'); await sofia.setInputFiles('#nvImg', { name: 'f.png', mimeType: 'image/png', buffer: PNG });
  await sofia.fill('.qzo[data-i="0"]', 'Cubo'); await sofia.fill('.qzo[data-i="1"]', 'Cone'); await sofia.click('.qz-ok[data-i="0"]'); await sofia.click('#pubB'); await own(sofia); await sofia.waitForSelector(first + ' >> .po.ok:has-text("Cubo")'); const photo = (await db.query('select max(id) id from posts')).rows[0].id; await see(); await diego.waitForSelector(first + ' >> .ph-img'); await shot(diego, '8-foto');
  await write({ kind: 'vf', q: 'O coração tem quatro câmaras.', k: 0, anon: true }); await sofia.waitForSelector(first + ' >> .anav'); await see(); assert.strictEqual(await diego.locator(first).locator('.po').count(), 2); await shot(diego, '10-vf-anonimo');
  // Quiz respondido não volta atrás quando uma reação falha ou chega atrasada; ranking mostra só a primeira pista
  await reply(diego, 0); await diego.waitForSelector(first + ' >> .qz-r'); await diego.setViewportSize({ width: 320, height: 640 }); await shot(diego, '13-vf-respondido'); await diego.setViewportSize({ width: 390, height: 844 }); await endIn(-1); await see(); await diego.waitForSelector(first + ' >> .po.ok');
  await diego.route(/__rpc\/toggle_fofoca/, async r => { await new Promise(x => setTimeout(x, 800)); await r.abort(); });
  const pid = '#p' + photo; await diego.goto(URL + '#post/' + photo); await diego.waitForSelector('#postC ' + pid + ' .ph-img');
  await diego.locator(pid + ' [data-a="fo"]').click(); await reply(diego, 0); await diego.waitForSelector(pid + ' .qz-r'); await diego.waitForTimeout(1200);
  assert.strictEqual(await diego.locator(pid + ' .qz-r').count(), 1); await diego.unroute(/__rpc\/toggle_fofoca/);
  await diego.goto(URL + '#ranking'); const rk = diego.locator('#rkL li:has-text("Quem sou eu?")').first(); await rk.waitFor(); rk.t = await rk.textContent();
  assert.ok(!(rk.t || '').includes('Fico no tórax')); await diego.goto(URL + '#feed');
  // Modelo trocado e trazido de volta mantém a resposta marcada; banco sem o quiz não publica pela metade
  await start(); await sofia.click('.qz-ok[data-i="1"]'); await sofia.click('[data-a="qzK"][data-k="vf"]'); await sofia.click('[data-a="qzK"][data-k="abcd"]');
  assert.strictEqual(await sofia.getAttribute('.qz-ok[data-i="1"]', 'aria-pressed'), 'true');
  await sofia.fill('#txt', 'Banco antigo?'); await sofia.fill('.qzo[data-i="0"]', 'a'); await sofia.fill('.qzo[data-i="1"]', 'b');
  await sofia.route(/__rpc\/quiz_used/, r => r.fulfill({ json: { data: null, error: { message: 'Could not find the function public.quiz_used' } } }));
  await sofia.click('#pubB'); await sofia.waitForSelector('#toast:has-text("ainda não foi ativada")'); await sofia.unroute(/__rpc\/quiz_used/); await sofia.goto(URL + '#feed');
  for (const w of [320, 360]) for (const pg of [sofia, diego]) { await pg.setViewportSize({ width: w, height: 640 }); assert.ok(await wide(pg) <= 0, 'feed cabe em ' + w); }
  await sofia.click('#cmpAv'); await sofia.click('#types [data-k="quiz"]'); await sofia.waitForSelector('.qzo'); assert.ok(await wide(sofia) <= 0); await shot(sofia, '11-tela-320', true);
  await sofia.fill('#txt', 'segredo'); await sofia.evaluate(() => window.M_SB.auth.signOut()); await sofia.waitForFunction(() => document.querySelector('#txt').value === '');
  await browser.close(); await db.end(); assert.deepStrictEqual(errors, []); console.log('ok');
})().catch(e => { console.error(e, errors); process.exit(1); });
