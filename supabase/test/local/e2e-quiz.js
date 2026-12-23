'use strict';
// Quiz no navegador: as duas maneiras de publicar, responder certo e errado, pistas, foto, anônimo.
// Uso: com o servidor local no ar (npm run dev), node supabase/test/local/e2e-quiz.js [pasta dos prints]
const assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
const { chromium } = require('playwright'), { Client } = require('pg');
const db = new Client({ connectionString: process.env.TEST_DB || 'postgres://postgres:postgres@localhost/mdev' });
const URL = process.env.APP_URL || 'http://localhost:8787/', OUT = process.argv[2] || '/tmp/shots-quiz';
const { list: BANK, byId } = require('../banco.js');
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
  const fresh = () => db.query("update quiz_draws set qid = null, first = false, swaps = 0, free = 0; delete from game_seen"); // cada parte começa como um dia novo
  const cur = async () => { await sofia.waitForSelector('.qz-c'); const { qid } = (await db.query("select qid from quiz_draws d join profiles p on p.id = d.user_id where p.email = 'sofia@exemplo.com'")).rows[0]; return byId.get(qid); };
  const draw = async (f = {}) => { await sofia.waitForSelector('#qzTp'); for (const [k, v] of Object.entries(f)) await sofia.selectOption('#' + k, v); await sofia.click('[data-a="qzNext"]'); await sofia.waitForSelector('.qz-c'); return cur(); };
  // Nenhuma resposta do servidor à pessoa que publica traz a certa ou a explicação.
  const leaks = []; let spy = true; sofia.on('response', async r => { if (!spy || !/__rpc/.test(r.url())) return; const t = await r.text().catch(() => ''), walk = o => { if (!o || typeof o !== 'object') return; if (!Array.isArray(o) && o.ended === true) return; for (const k in o) { if (/^(answer|correct|right)$/.test(k) || (k === 'explain' && o[k])) leaks.push(r.url() + ' ' + k); walk(o[k]); } }; try { walk(JSON.parse(t)); } catch { /* não é JSON */ } }); // quiz encerrado pode mostrar
  const start = async () => { await sofia.goto(URL + '#feed'); taps = keys = 0; await tap(sofia, '#cmpAv'); await tap(sofia, '#types [data-k="quiz"]'); };

  // Maneira 2: pergunta sorteada do banco, com 3 trocas por dia
  await fresh(); await start(); await sofia.waitForSelector('text=Sortear pergunta'); await shot(sofia, '1-sortear', true); await sofia.click('#pubB'); await sofia.waitForSelector('#toast:has-text("Sorteie uma pergunta")');
  await tap(sofia, '[data-a="qzNext"]'); let it = await cur(); await shot(sofia, '1-pronta', true); assert.strictEqual(await sofia.locator('.qz-c .ok').count(), 0);
  await sofia.goto(URL + '#feed'); await sofia.reload(); await sofia.waitForSelector('#feedL .post:not(.sk)'); await start(); assert.strictEqual((await cur()).id, it.id, 'reabrir mostra a mesma');
  for (const n of [2, 1, 0]) { const old = it.id; await sofia.click('[data-a="qzNext"]'); await sofia.waitForSelector(n ? `.qz-w2:has-text("${n === 1 ? 'Resta 1 troca' : 'Restam 2 trocas'}")` : '.qz-w2:has-text("Sem trocas")'); it = await cur(); assert.notStrictEqual(it.id, old); }
  assert.ok(await sofia.isDisabled('[data-a="qzNext"]')); await shot(sofia, '1b-sem-trocas', true);
  await db.query("update quiz_draws set swaps = 2"); await sofia.goto(URL + '#feed'); await sofia.reload(); await sofia.waitForSelector('#feedL .post:not(.sk)'); await start(); await cur(); await sofia.selectOption('#qzTp', ''); await sofia.selectOption('#qzBk', 'abcd'); if (it.kind !== 'abcd') { await sofia.click('[data-a="qzNext"]'); await sofia.waitForSelector('.qz-w2:has-text("Sem trocas")'); it = await cur(); }
  taps = keys = 0; await tap(sofia, '.qz-f [data-a="pub"]'); await own(sofia); await sofia.waitForSelector(first + ' >> .qz-r:has-text("quando o tempo acabar")'); assert.strictEqual(await sofia.locator(first + ' >> .po.ok').count(), 0); assert.strictEqual(await sofia.locator(first + ' >> button.po').count(), 0); await shot(sofia, '1c-autor-espera');
  await see(); assert.strictEqual(await diego.locator(first + ' >> .qz-r').count(), 0); await shot(diego, '2-antes-de-responder');
  await reply(diego, it.answer); await diego.waitForSelector(first + ' >> .qz-r:has-text("Resposta enviada")'); await shot(diego, '3-enviada');
  assert.strictEqual(await diego.locator(first + ' >> .po.ok').count(), 0);
  await diego.locator(first).locator('[data-a="cmt"]').click(); await diego.waitForSelector('#sheet:has-text("ninguém dar spoiler")'); assert.strictEqual(await diego.locator('#cmF').count(), 0); await shot(diego, '3b-comentarios-fechados'); await diego.keyboard.press('Escape'); await diego.waitForSelector('#shw', { state: 'hidden' });
  // o tempo acaba com o quiz na tela: resultado e comentários aparecem sozinhos
  await endIn(6000); await see(); assert.strictEqual(await diego.locator(first + ' >> .po.ok').count(), 0);
  await diego.locator(first).locator('[data-a="cmt"]').click(); await diego.waitForSelector('#sheet [data-cm]'); await diego.waitForSelector('#cmF', { timeout: 20000 }); await diego.keyboard.press('Escape'); await diego.waitForSelector('#shw', { state: 'hidden' });
  await diego.waitForSelector(first + ' >> .qz-r.ok', { timeout: 15000 }); assert.strictEqual(await diego.locator(first + ' >> [data-a="cmt"].off').count(), 0); await shot(diego, '3c-acertou');
  await diego.locator(first).locator('[data-a="cmt"]').click(); await diego.fill('#cmI', 'Boa pergunta!'); await diego.click('#cmF .send'); await diego.waitForSelector('#cmsL:has-text("Boa pergunta!")'); await diego.keyboard.press('Escape');

  // Matéria, nível e tipo: só mudar o filtro não gasta; trocar respeita os três
  await fresh(); await start(); it = await draw({ qzTp: 'Coração' }); assert.strictEqual(it.topic, 'Coração'); assert.strictEqual(await sofia.locator('#qzBk option[value="foto"]').count(), 0); await shot(sofia, '14-tema', true);
  await sofia.selectOption('#qzTp', 'sem:3'); await sofia.waitForSelector('.qz-w2:has-text("não é do filtro")'); assert.strictEqual((await cur()).id, it.id); await shot(sofia, '15-fora-do-filtro', true);
  await sofia.selectOption('#qzLvF', 'media'); await sofia.click('[data-a="qzNext"]'); await sofia.waitForSelector('.qz-w2:has-text("Restam 2")'); it = await cur(); assert.deepStrictEqual([it.sem, it.level], [3, 'media']); assert.strictEqual(await sofia.evaluate(() => document.activeElement.dataset.a), 'qzNext'); assert.strictEqual(await sofia.locator('#qzLvF option[value="dificil"]').count(), 0, 'difíceis só no jogo');
  await fresh(); await start(); await sofia.goto(URL + '#feed'); await sofia.reload(); await sofia.waitForSelector('#feedL .post:not(.sk)'); await start(); await sofia.waitForSelector('#qzNum');
  for (const [t, lv, ok] of [['Farmacologia', 'media', x => x.topic === 'Farmacologia' && x.level === 'media'], ['sem:3', 'facil', x => x.sem === 3 && x.level === 'facil'], ['Variadas', 'media', x => !x.topic && x.level === 'media'], ['', 'facil', x => x.level === 'facil']]) { await sofia.selectOption('#qzTp', t); await sofia.selectOption('#qzLvF', lv); assert.match(await sofia.textContent('#qzNum'), new RegExp('^' + BANK.filter(ok).length + ' pergunta')); }

  // Envio lento não deixa mudar a tela; o rascunho próprio fica; outra pessoa não herda o sorteio
  await sofia.click('[data-a="qzOwn"]'); await sofia.click('[data-a="qzK"][data-k="pistas"]'); await sofia.fill('.qzc[data-i="0"]', 'Minha pista'); await sofia.click('[data-a="qzReady"]'); await draw({ qzLvF: '', qzTp: 'Tecido muscular' });
  await sofia.route(/__rpc\/create_post/, async r => { await new Promise(x => setTimeout(x, 900)); await r.continue(); });
  await sofia.click('#qzP'); assert.ok(await sofia.evaluate(() => document.querySelector('.nv').inert)); await own(sofia); await sofia.unroute(/__rpc\/create_post/); assert.ok(!await sofia.evaluate(() => document.querySelector('.nv').inert));
  await start(); await sofia.waitForSelector('text=Sortear pergunta'); await sofia.click('[data-a="qzOwn"]'); assert.strictEqual(await sofia.inputValue('.qzc[data-i="0"]'), 'Minha pista'); await sofia.fill('.qzc[data-i="0"]', ''); await sofia.click('[data-a="qzK"][data-k="abcd"]'); await sofia.click('[data-a="qzReady"]');
  // acabou tudo do dia
  await db.query("update quiz_draws set qid = null, first = true, swaps = 3, free = 3"); await sofia.goto(URL + '#feed'); await sofia.reload(); await sofia.waitForSelector('#feedL .post:not(.sk)'); await start(); await sofia.waitForSelector('text=Você já sorteou tudo de hoje'); await shot(sofia, '16-acabou', true); await sofia.click('.empty [data-a="qzOwn"]'); await sofia.waitForSelector('.qzo'); await fresh();
  assert.deepStrictEqual(leaks, []); spy = false; await sofia.goto(URL + '#feed'); await sofia.reload(); await sofia.waitForSelector('#feedL .post:not(.sk)');

  // Maneira 1: escrever no modelo
  await start(); await tap(sofia, '[data-a="qzOwn"]');
  await sofia.click('#pubB'); await sofia.waitForSelector('#toast:has-text("Escreva a pergunta")');
  await type(sofia, '#txt', 'Onde nasce o rio inventado?');
  await type(sofia, '.qzo[data-i="0"]', 'No morro'); await type(sofia, '.qzo[data-i="2"]', 'Na serra'); await type(sofia, '.qzo[data-i="3"]', 'No lago');
  await sofia.click('#pubB'); await sofia.waitForSelector('#toast:has-text("círculo da resposta certa")');
  await tap(sofia, '.qz-ok[data-i="2"]'); await sofia.click('[data-a="qzLv"][data-k="facil"]'); await sofia.click('[data-a="qzH"][data-h="6"]'); await sofia.fill('#qzE', 'A serra fica no alto.');
  assert.strictEqual(await sofia.inputValue('#txt'), 'Onde nasce o rio inventado?'); await shot(sofia, '4-escrever', true);
  await tap(sofia, '#pubB'); await own(sofia); await sofia.waitForSelector('#postC .post:has-text("Onde nasce") .po.ok:has-text("Na serra")'); console.log('escrever: toques', taps, 'letras', keys);
  await see(); await reply(diego, 0); await diego.waitForSelector(first + ' >> .qz-r'); await endIn(-1); await see(); await diego.waitForSelector(first + ' >> .qz-r.no:has-text("Na serra")'); await shot(diego, '5-errou');

  // Pistas, foto pronta, foto própria, verdadeiro ou falso anônimo
  await start(); await draw({ qzBk: 'pistas' }); await sofia.waitForSelector('.qz-c .qz-p'); await sofia.click('.qz-f [data-a="pub"]'); await own(sofia); await sofia.waitForSelector(first + ' >> .qz-p');
  await see(); assert.strictEqual(await diego.locator(first).locator('.qz-p li').count(), 1);
  await diego.locator(first).locator('[data-a="qzClue"]').click(); assert.strictEqual(await diego.locator(first).locator('.qz-p li').count(), 2);
  await diego.locator(first).locator('[data-a="up"]').click(); assert.strictEqual(await diego.locator(first).locator('.qz-p li').count(), 2); await shot(diego, '6-pistas');
  await start(); await draw({ qzBk: 'foto' }); await sofia.waitForSelector('.qz-c .ph-img'); await shot(sofia, '7-foto-pronta', true); await sofia.click('.qz-f [data-a="pub"]');
  await own(sofia); await sofia.waitForSelector(first + ' >> .ph-img'); const photo = (await db.query('select max(id) id from posts')).rows[0].id; await see(); await diego.waitForSelector(first + ' >> .ph-img'); await diego.waitForTimeout(500); await shot(diego, '8-foto');
  assert.ok(await diego.evaluate(() => document.querySelector('#postC .ph-img').naturalWidth > 100));
  await start(); await sofia.click('[data-a="qzOwn"]'); await sofia.click('[data-a="qzK"][data-k="foto"]'); await sofia.setInputFiles('#nvImg', { name: 'f.png', mimeType: 'image/png', buffer: PNG });
  await sofia.fill('.qzo[data-i="0"]', 'Cubo'); await sofia.fill('.qzo[data-i="1"]', 'Cone'); await sofia.click('.qz-ok[data-i="0"]'); await sofia.click('#pubB'); await own(sofia); await sofia.waitForSelector(first + ' >> .po.ok:has-text("Cubo")');
  await start(); await draw({ qzBk: 'vf' }); await sofia.waitForSelector('.qz-c .po:has-text("Verdadeiro")'); await shot(sofia, '9-vf', true); await sofia.locator('label.sw:has(#anon)').click(); await sofia.click('#pubB');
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
  assert.strictEqual(await sofia.getAttribute('.qz-ok[data-i="1"]', 'aria-pressed'), 'true'); await fresh(); await sofia.click('[data-a="qzReady"]'); await draw();
  await sofia.route(/__rpc\/quiz_used/, r => r.fulfill({ json: { data: null, error: { message: 'Could not find the function public.quiz_used' } } }));
  await sofia.click('#qzP'); await sofia.waitForSelector('#toast:has-text("ainda não foi ativada")'); await sofia.unroute(/__rpc\/quiz_used/); await sofia.goto(URL + '#feed');
  for (const w of [320, 360]) for (const pg of [sofia, diego]) { await pg.setViewportSize({ width: w, height: 640 }); assert.ok(await wide(pg) <= 0, 'feed cabe em ' + w); }
  await sofia.click('#cmpAv'); await sofia.click('#types [data-k="quiz"]'); await cur(); assert.ok(await wide(sofia) <= 0); await shot(sofia, '11-tela-320', true);
  await sofia.click('[data-a="qzOwn"]'); assert.ok(await wide(sofia) <= 0); await shot(sofia, '12-escrever-320', true);
  await sofia.fill('#txt', 'segredo'); await sofia.evaluate(() => window.M_SB.auth.signOut()); await sofia.waitForFunction(() => document.querySelector('#txt').value === '');
  await browser.close(); await db.end(); assert.deepStrictEqual(errors, []); console.log('ok');
})().catch(e => { console.error(e, errors); process.exit(1); });
