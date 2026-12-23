'use strict';
// Quiz no navegador: as duas maneiras de publicar, responder certo e errado, pistas, foto, anônimo.
// Uso: com o servidor local no ar (npm run dev), node supabase/test/local/e2e-quiz.js [pasta dos prints]
const assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
const { chromium } = require('playwright'), { Client } = require('pg');
const db = new Client({ connectionString: process.env.TEST_DB || 'postgres://postgres:postgres@localhost/mdev' });
const URL = process.env.APP_URL || 'http://localhost:8787/', OUT = process.argv[2] || '/tmp/shots-quiz';
const BANK = JSON.parse(fs.readFileSync(path.join(__dirname, '../../../quiz/prontos.json'), 'utf8'));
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

  // Maneira 2: pergunta pronta
  await start(); await sofia.waitForSelector('.qz-c'); await shot(sofia, '1-pronta', true);
  const q1 = await sofia.textContent('.qz-c .pt'); await sofia.click('[data-a="qzNext"]'); assert.notStrictEqual(await sofia.textContent('.qz-c .pt'), q1);
  const q2 = await sofia.textContent('.qz-c .pt'), it = BANK.find(x => x.q === q2);
  await tap(sofia, '.qz-f [data-a="pub"]'); await own(sofia); await sofia.waitForSelector(first + ' >> .qz-r'); console.log('pronta: toques', taps, 'letras', keys);
  await see(); assert.strictEqual(await diego.locator(first + ' >> .qz-r').count(), 0); await shot(diego, '2-antes-de-responder');
  await reply(diego, it.answer); await diego.waitForSelector(first + ' >> .qz-r:has-text("Resposta enviada")'); await shot(diego, '3-enviada');
  assert.strictEqual(await diego.locator(first + ' >> .po.ok').count(), 0);
  await diego.locator(first).locator('[data-a="cmt"]').click(); await diego.waitForSelector('#sheet:has-text("ninguém dar spoiler")'); assert.strictEqual(await diego.locator('#cmF').count(), 0); await shot(diego, '3b-comentarios-fechados'); await diego.keyboard.press('Escape'); await diego.waitForSelector('#shw', { state: 'hidden' });
  // o tempo acaba com o quiz na tela: resultado e comentários aparecem sozinhos
  await endIn(6000); await see(); assert.strictEqual(await diego.locator(first + ' >> .po.ok').count(), 0);
  await diego.locator(first).locator('[data-a="cmt"]').click(); await diego.waitForSelector('#sheet [data-cm]'); await diego.waitForSelector('#cmF', { timeout: 20000 }); await diego.keyboard.press('Escape'); await diego.waitForSelector('#shw', { state: 'hidden' });
  await diego.waitForSelector(first + ' >> .qz-r.ok', { timeout: 15000 }); assert.strictEqual(await diego.locator(first + ' >> [data-a="cmt"].off').count(), 0); await shot(diego, '3c-acertou');
  await diego.locator(first).locator('[data-a="cmt"]').click(); await diego.fill('#cmI', 'Boa pergunta!'); await diego.click('#cmF .send'); await diego.waitForSelector('#cmsL:has-text("Boa pergunta!")'); await diego.keyboard.press('Escape');

  // Banco: tema, sorteio dentro do tema, escolha na lista
  await start(); await sofia.waitForSelector('.qz-c'); await sofia.click('[data-a="qzK"][data-k="foto"]'); await sofia.selectOption('#qzTp', 'Coração');
  assert.strictEqual(await sofia.locator('[data-a="qzK"][data-k="foto"]').count(), 0); await shot(sofia, '14-tema', true);
  const heart = BANK.filter(x => x.topic === 'Coração'), cur = () => sofia.textContent('.qz-c .pt'), seen = new Set();
  for (let i = 0; i < 14; i++) { const t = await cur(); assert.ok(heart.some(x => x.q === t), t); seen.add(t); await sofia.click('[data-a="qzNext"]'); } assert.ok(seen.size >= 10);
  await sofia.click('[data-a="qzList"]'); assert.strictEqual(await sofia.locator('#sheet .qz-li').count(), heart.length); await shot(sofia, '15-lista');
  const vf = heart.find(x => x.id === 'vf-102'); await sofia.click('[data-a="qzGet"][data-k="vf-102"]'); await sofia.waitForSelector('#shw', { state: 'hidden' }); assert.strictEqual(await cur(), vf.q);
  await sofia.click('#qzP'); await own(sofia); await see(); await diego.waitForSelector(first + ' >> .pt:has-text("Separado de todos os nervos")');

  // Matéria por semestre e nível: só entram perguntas que batem com os dois filtros
  const pick = async (t, lv) => { await sofia.selectOption('#qzTp', t); await sofia.selectOption('#qzLvF', lv); };
  await start(); await sofia.waitForSelector('.qz-c'); await sofia.click('[data-a="qzK"][data-k="abcd"]');
  for (const [t, lv, ok] of [['Farmacologia', 'dificil', x => x.topic === 'Farmacologia' && x.level === 'dificil'], ['sem:8', 'facil', x => x.sem === 8 && x.level === 'facil'], ['Variadas', 'media', x => !x.topic && x.level === 'media'], ['', 'dificil', x => x.level === 'dificil']]) {
    await pick(t, lv); const n = BANK.filter(ok).length; assert.match(await sofia.textContent('#qzNum'), new RegExp('^' + n + ' pergunta'));
    for (let i = 0; i < 12; i++) { const q = await cur(); assert.ok(BANK.some(x => x.q === q && ok(x)), t + lv + q); await sofia.click('[data-a="qzNext"]'); }
    await sofia.click('[data-a="qzList"]'); assert.strictEqual(await sofia.locator('#sheet .qz-li').count(), n); if (t === 'sem:8') await shot(sofia, '16-lista-semestre'); await sofia.keyboard.press('Escape'); await sofia.waitForSelector('#shw', { state: 'hidden' });
  }
  for (const t of new Set(BANK.map(x => x.topic || 'Variadas'))) for (const lv of ['', 'facil', 'media', 'dificil']) { // nenhuma combinação deixa a tela vazia
    await sofia.selectOption('#qzTp', t); if (await sofia.locator(`#qzLvF option[value="${lv}"]`).count()) await sofia.selectOption('#qzLvF', lv); assert.ok(await sofia.locator('.qz-c .po').count() >= 2, t + lv);
  }
  await pick('Cardiologia', 'media'); await shot(sofia, '17-materia-nivel', true); await pick('', '');

  // Publicada agora: marcada na lista e fora do sorteio enquanto houver outras; envio lento não deixa mudar a tela; o rascunho próprio fica
  await start(); await sofia.click('[data-a="qzOwn"]'); await sofia.click('[data-a="qzK"][data-k="pistas"]'); await sofia.fill('.qzc[data-i="0"]', 'Minha pista'); await sofia.click('[data-a="qzReady"]');
  await sofia.selectOption('#qzTp', 'Tecido muscular'); await sofia.waitForSelector('[data-a="qzK"][data-k="abcd"].on'); const sent = BANK.find(x => x.q === 'Qual tecido conjuntivo envolve cada fibra muscular, uma por uma?');
  await sofia.click('[data-a="qzList"]'); await sofia.click(`[data-a="qzGet"][data-k="${sent.id}"]`); await sofia.waitForSelector('#shw', { state: 'hidden' });
  await sofia.route(/__rpc\/create_post/, async r => { await new Promise(x => setTimeout(x, 900)); await r.continue(); });
  await sofia.click('#qzP'); assert.ok(await sofia.evaluate(() => document.querySelector('.nv').inert)); await own(sofia); await sofia.unroute(/__rpc\/create_post/); assert.ok(!await sofia.evaluate(() => document.querySelector('.nv').inert));
  await start(); await sofia.waitForSelector('.qz-c'); await sofia.selectOption('#qzTp', 'Tecido muscular'); for (let i = 0; i < 9; i++) { assert.notStrictEqual(await cur(), sent.q); await sofia.click('[data-a="qzNext"]'); }
  assert.strictEqual(await sofia.evaluate(() => document.activeElement.dataset.a), 'qzNext');
  await sofia.click('[data-a="qzList"]'); assert.match(await sofia.textContent(`#sheet [data-k="${sent.id}"]`), /já publicada/); await sofia.keyboard.press('Escape'); await sofia.waitForSelector('#shw', { state: 'hidden' });
  await sofia.click('[data-a="qzOwn"]'); assert.strictEqual(await sofia.inputValue('.qzc[data-i="0"]'), 'Minha pista'); await sofia.fill('.qzc[data-i="0"]', ''); await sofia.click('[data-a="qzK"][data-k="abcd"]'); await sofia.click('[data-a="qzReady"]'); await sofia.selectOption('#qzTp', '');

  // Maneira 1: escrever no modelo
  await start(); await tap(sofia, '[data-a="qzOwn"]');
  await sofia.click('#pubB'); await sofia.waitForSelector('#toast:has-text("Escreva a pergunta")');
  await type(sofia, '#txt', 'Qual nervo inerva o diafragma?');
  await type(sofia, '.qzo[data-i="0"]', 'Vago'); await type(sofia, '.qzo[data-i="2"]', 'Frênico'); await type(sofia, '.qzo[data-i="3"]', 'Ulnar');
  await sofia.click('#pubB'); await sofia.waitForSelector('#toast:has-text("círculo da resposta certa")');
  await tap(sofia, '.qz-ok[data-i="2"]'); await sofia.click('[data-a="qzLv"][data-k="facil"]'); await sofia.click('[data-a="qzH"][data-h="6"]'); await sofia.fill('#qzE', 'C3, C4 e C5 mantêm o diafragma vivo.');
  assert.strictEqual(await sofia.inputValue('#txt'), 'Qual nervo inerva o diafragma?'); await shot(sofia, '4-escrever', true);
  await tap(sofia, '#pubB'); await own(sofia); await sofia.waitForSelector('#postC .post:has-text("Qual nervo inerva") .po.ok:has-text("Frênico")'); console.log('escrever: toques', taps, 'letras', keys);
  await see(); await reply(diego, 0); await diego.waitForSelector(first + ' >> .qz-r'); await endIn(-1); await see(); await diego.waitForSelector(first + ' >> .qz-r.no:has-text("Frênico")'); await shot(diego, '5-errou');

  // Pistas, foto pronta, foto própria, verdadeiro ou falso anônimo
  await start(); await sofia.click('[data-a="qzK"][data-k="pistas"]'); await sofia.waitForSelector('.qz-c .qz-p'); await sofia.click('.qz-f [data-a="pub"]'); await own(sofia); await sofia.waitForSelector(first + ' >> .qz-p');
  await see(); assert.strictEqual(await diego.locator(first).locator('.qz-p li').count(), 1);
  await diego.locator(first).locator('[data-a="qzClue"]').click(); assert.strictEqual(await diego.locator(first).locator('.qz-p li').count(), 2);
  await diego.locator(first).locator('[data-a="up"]').click(); assert.strictEqual(await diego.locator(first).locator('.qz-p li').count(), 2); await shot(diego, '6-pistas');
  await start(); await sofia.click('[data-a="qzK"][data-k="foto"]'); await sofia.waitForSelector('.qz-c .ph-img'); await shot(sofia, '7-foto-pronta', true); await sofia.click('.qz-f [data-a="pub"]');
  await own(sofia); await sofia.waitForSelector(first + ' >> .ph-img'); const photo = (await db.query('select max(id) id from posts')).rows[0].id; await see(); await diego.waitForSelector(first + ' >> .ph-img'); await diego.waitForTimeout(500); await shot(diego, '8-foto');
  assert.ok(await diego.evaluate(() => document.querySelector('#postC .ph-img').naturalWidth > 100));
  await start(); await sofia.click('[data-a="qzOwn"]'); await sofia.click('[data-a="qzK"][data-k="foto"]'); await sofia.setInputFiles('#nvImg', { name: 'f.png', mimeType: 'image/png', buffer: PNG });
  await sofia.fill('.qzo[data-i="0"]', 'Rim'); await sofia.fill('.qzo[data-i="1"]', 'Baço'); await sofia.click('.qz-ok[data-i="0"]'); await sofia.click('#pubB'); await own(sofia); await sofia.waitForSelector(first + ' >> .po.ok:has-text("Rim")');
  await start(); await sofia.click('[data-a="qzK"][data-k="vf"]'); await sofia.waitForSelector('.qz-c .po:has-text("Verdadeiro")'); await shot(sofia, '9-vf', true); await sofia.locator('label.sw:has(#anon)').click(); await sofia.click('#pubB');
  await own(sofia); await sofia.waitForSelector(first + ' >> .anav'); await see(); assert.strictEqual(await diego.locator(first).locator('.po').count(), 2); await shot(diego, '10-vf-anonimo');
  // Quiz respondido não volta atrás quando uma reação falha ou chega atrasada; ranking mostra só a primeira pista
  await reply(diego, 0); await diego.waitForSelector(first + ' >> .qz-r'); await diego.setViewportSize({ width: 320, height: 640 }); await shot(diego, '13-vf-respondido'); await diego.setViewportSize({ width: 390, height: 844 }); await endIn(-1); await see(); await diego.waitForSelector(first + ' >> .po.ok');
  await diego.route(/__rpc\/toggle_fofoca/, async r => { await new Promise(x => setTimeout(x, 800)); await r.abort(); });
  const pid = '#p' + photo; await diego.goto(URL + '#post/' + photo); await diego.waitForSelector('#postC ' + pid + ' .ph-img');
  await diego.locator(pid + ' [data-a="fo"]').click(); await reply(diego, 0); await diego.waitForSelector(pid + ' .qz-r'); await diego.waitForTimeout(1200);
  assert.strictEqual(await diego.locator(pid + ' .qz-r').count(), 1); await diego.unroute(/__rpc\/toggle_fofoca/);
  await diego.goto(URL + '#ranking'); const rk = diego.locator('#rkL li:has-text("Quem sou eu?")').first(); await rk.waitFor(); rk.t = await rk.textContent();
  assert.ok(!BANK.filter(x => x.kind === 'pistas').some(x => (rk.t || '').includes(x.q.split('\n')[1]))); await diego.goto(URL + '#feed');
  // Modelo trocado e trazido de volta mantém a resposta marcada; banco sem o quiz não publica pela metade
  await start(); await sofia.click('[data-a="qzOwn"]'); await sofia.click('.qz-ok[data-i="1"]'); await sofia.click('[data-a="qzK"][data-k="vf"]'); await sofia.click('[data-a="qzK"][data-k="abcd"]');
  assert.strictEqual(await sofia.getAttribute('.qz-ok[data-i="1"]', 'aria-pressed'), 'true'); await sofia.click('[data-a="qzReady"]');
  await sofia.route(/__rpc\/quiz_used/, r => r.fulfill({ json: { data: null, error: { message: 'Could not find the function public.quiz_used' } } }));
  await sofia.click('#qzP'); await sofia.waitForSelector('#toast:has-text("ainda não foi ativada")'); await sofia.unroute(/__rpc\/quiz_used/); await sofia.goto(URL + '#feed');
  for (const w of [320, 360]) for (const pg of [sofia, diego]) { await pg.setViewportSize({ width: w, height: 640 }); assert.ok(await wide(pg) <= 0, 'feed cabe em ' + w); }
  await sofia.click('#cmpAv'); await sofia.click('#types [data-k="quiz"]'); await sofia.waitForSelector('.qz-c'); assert.ok(await wide(sofia) <= 0); await shot(sofia, '11-tela-320', true);
  await sofia.click('[data-a="qzOwn"]'); assert.ok(await wide(sofia) <= 0); await shot(sofia, '12-escrever-320', true);
  await sofia.fill('#txt', 'segredo'); await sofia.evaluate(() => window.M_SB.auth.signOut()); await sofia.waitForFunction(() => document.querySelector('#txt').value === '');
  await browser.close(); await db.end(); assert.deepStrictEqual(errors, []); console.log('ok');
})().catch(e => { console.error(e, errors); process.exit(1); });
