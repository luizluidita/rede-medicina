'use strict';
// Quiz de colega como publicação no Início (resumido), aba Estudar (Praticar, Materiais, Compras, Vendas), Destaques e "Meus quizzes" no perfil.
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
const myQz = async pg => { await pg.click('.nav a[href="#perfil"]'); await pg.click('[data-a="pt"][data-k="q"]'); await pg.waitForSelector('#mqW'); };
const card = id => `#feedL #p${id} .qz-c`;
const feed = async pg => { await pg.click('#s-post [data-a="back"]'); await pg.waitForSelector('#s-feed:not([hidden]) .qz-c'); };
const tab = (pg, k) => pg.click(`.scr:not([hidden]) [data-est] [data-k="${k}"]`);
const reply = async (pg, id, t) => { await pg.locator(`#postC #p${id} .po`, { hasText: t }).click(); await pg.click(`#postC #p${id} [data-a="answer"]`); await pg.waitForSelector(`#postC #p${id} .qz-r:has-text("Resposta enviada")`); };
(async () => {
  fs.mkdirSync(OUT, { recursive: true }); await db.connect();
  await db.query("update posts set removed = true where type = 'quiz'");
  const browser = await chromium.launch(), sofia = await open(browser, 'sofia@exemplo.com');
  const mk = (q, o, a, x = '') => sofia.evaluate(([q, o, a, x]) => { const f = new FormData(); f.set('type', 'quiz'); f.set('text', q); f.set('comments_open', '1'); f.set('options', JSON.stringify(o)); f.set('quiz', JSON.stringify({ kind: 'abcd', answer: a, explain: x, hours: 24, level: 'media' })); return window.M_API('POST', '/posts', f).then(p => p.id); }, [q, o, a, x]);
  const q1 = await mk('Qual nervo inerva o diafragma?', ['Vago', 'Frênico', 'Ulnar'], 1, 'C3, C4 e C5.'), q2 = await mk('Onde a bile é produzida?', ['Fígado', 'Baço'], 0, 'No fígado.'), q3 = await mk('Quantos ossos tem a mão?', ['27', '14'], 0);
  const diego = await open(browser, 'diego@exemplo.com', { colorScheme: 'dark' });

  // No Início só a pergunta e o botão: as alternativas ficam na publicação
  await diego.waitForSelector(card(q1)); assert.match(await diego.textContent(`#feedL #p${q1}`), /Qual nervo inerva o diafragma/); assert.strictEqual(await diego.locator('#feedL .qz .po').count(), 0);
  assert.match(await diego.textContent(card(q1)), /Quiz.*Termina em 24 h.*Responder/); await diego.locator(card(q3)).scrollIntoViewIfNeeded(); await shot(diego, '1-inicio');
  await diego.click(card(q1)); await diego.locator(`#postC #p${q1} .po`, { hasText: 'Vago' }).click(); assert.strictEqual((await db.query('select count(*)::int n from poll_votes where post_id = $1', [q1])).rows[0].n, 0);
  await reply(diego, q1, 'Frênico'); await shot(diego, '2-respondida'); await feed(diego); assert.match(await diego.textContent(card(q1)), /Você respondeu · resultado em/); assert.strictEqual(await diego.locator(card(q1) + ' em.gh').count(), 1);
  assert.strictEqual(await diego.locator('#feedL .qz .po').count(), 0); // responder não abre o quiz inteiro no Início
  await diego.click(card(q2)); await reply(diego, q2, 'Baço'); await feed(diego);

  // Envio com erro mantém a marcação e deixa tentar de novo
  await diego.click(card(q3)); await diego.route(/__rpc\/vote/, r => r.abort());
  await diego.locator(`#postC #p${q3} .po`, { hasText: '27' }).click(); await diego.click('#postC [data-a="answer"]'); await diego.waitForSelector('#toast:not([hidden])'); await diego.waitForSelector('#postC .qz:not(.busy) .po.pick:has-text("27")'); await diego.unroute(/__rpc\/vote/); await feed(diego);

  // Encerrado sai do Início ao abrir de novo; o resultado fica em "Meus quizzes"
  await db.query('update posts set quiz_ends_at = _now() - 1 where id = any($1)', [[q1, q2]]);
  await diego.reload(); await diego.waitForSelector(card(q3)); assert.strictEqual(await diego.locator(card(q1) + ', ' + card(q2)).count(), 0); await shot(diego, '3-sem-encerrados');
  // O tempo acaba com o Início na tela: o cartão muda sozinho
  const q4 = await mk('Quantas costelas temos?', ['24', '20'], 0); await db.query('update posts set quiz_ends_at = _now() + 5000 where id = $1', [q4]);
  await diego.reload(); await diego.waitForSelector(card(q4) + ':has-text("Responder")'); await diego.waitForSelector(card(q4) + ':has-text("Ver resposta")', { timeout: 15000 }); assert.strictEqual(await diego.locator('#feedL .qz .po').count(), 0);

  // "Quem sou eu?" mostra só a primeira pista no Início
  const q5 = await sofia.evaluate(() => { const f = new FormData(); f.set('type', 'quiz'); f.set('text', 'Pista difícil\nPista média\nPista fácil'); f.set('options', '["Rim","Baço"]'); f.set('quiz', JSON.stringify({ kind: 'pistas', answer: 0, explain: '', hours: 24 })); return window.M_API('POST', '/posts', f).then(p => p.id); });
  await diego.reload(); await diego.waitForSelector(card(q5)); const t5 = await diego.textContent(`#feedL #p${q5}`); assert.match(t5, /Pista difícil/); assert.ok(!/Pista média/.test(t5)); assert.match(t5, /Quem sou eu\?/);

  // Meus quizzes no perfil
  await myQz(diego); await diego.waitForSelector('.mq-s:has-text("1 de 2")'); assert.strictEqual(await diego.locator('#mqW .mq').count(), 2); await shot(diego, '4-meus-quizzes');

  // Estudar: Praticar só com jogos e provas; as quatro abas; número do que espera a pessoa
  await diego.click('.nav a[data-n="estudar"]'); await diego.waitForSelector('.jg-e'); assert.deepStrictEqual(await diego.locator('#s-quizzes [data-est] button').evaluateAll(l => l.map(b => b.firstChild.textContent)), ['Praticar', 'Materiais', 'Compras', 'Vendas']);
  assert.strictEqual(await diego.locator('#s-quizzes .mq[href^="#post"]').count(), 0); assert.ok(await diego.locator('#fab').isHidden()); await shot(diego, '5-praticar');
  await tab(diego, 'x'); await diego.waitForSelector('#shG .lc'); assert.strictEqual(await diego.textContent('.nav a.on b'), 'Estudar'); assert.ok(await diego.locator('#fab').isVisible()); await shot(diego, '6-materiais');
  await tab(diego, 'c'); await diego.waitForSelector('#shL .ol, #shL .empty'); await tab(diego, 'v'); await diego.waitForSelector('#shL .sstat, #shL .empty'); await tab(diego, 'p'); await diego.waitForSelector('#s-quizzes:not([hidden]) .jg-e');
  // Abas rápidas com internet lenta: a loja não desenha por cima
  await diego.click('.nav a[href="#turma"]'); await diego.click('#s-turma .sg a[href="#ranking"]'); await diego.waitForSelector('#rkL .pos, #rkL .empty'); await shot(diego, '7-destaques');
  await diego.click('#rkC [data-k="u"]'); await diego.waitForSelector('#rkU .st .n, #rkU .empty'); assert.ok(await diego.locator('#rkL').isHidden()); assert.ok(await diego.locator('#rkP').isHidden()); await shot(diego, '8-destaques-estudantes');
  await diego.click('#rkC [data-k="p"]'); await diego.selectOption('#rkP', 'all'); await diego.waitForSelector('#rkL .pos'); assert.ok(await diego.locator('#rkU').isHidden());

  // Autora: publica pelo + do Início e o quiz aparece lá, com "Ver" em vez de "Responder"
  await sofia.click('.nav a[href="#feed"]'); await sofia.evaluate(() => scrollTo(0, 0)); await sofia.click('#cmpAv'); await sofia.click('#types [data-k="quiz"]'); await sofia.fill('#txt', 'Qual é o maior osso?'); await sofia.fill('.qzo[data-i="0"]', 'Fêmur'); await sofia.fill('.qzo[data-i="1"]', 'Tíbia'); await sofia.click('.qz-ok[data-i="0"]'); await sofia.click('#pubB');
  await sofia.waitForSelector('#s-feed:not([hidden]) .post:has-text("maior osso") .qz-c em.gh:has-text("Ver")');

  // Meus quizzes: trocar de aba ou de pessoa com internet lenta não mistura as telas
  await diego.route(/__rpc\/quiz_list/, async r => { await new Promise(x => setTimeout(x, 900)); await r.continue(); });
  await diego.click('.nav a[href="#perfil"]'); await diego.click('[data-a="pt"][data-k="q"]'); await diego.waitForTimeout(300); await diego.click('[data-a="pt"][data-k="g"]'); await diego.waitForTimeout(1500);
  assert.strictEqual(await diego.locator('#mqW').count(), 0); assert.ok(await diego.locator('#pfC .grid').count());
  const uid = await sofia.evaluate(() => window.M_API('GET', '/me').then(m => (m.user || m).id));
  await diego.click('[data-a="pt"][data-k="q"]'); await diego.waitForTimeout(300); await diego.evaluate(u => { location.hash = '#perfil/' + u; }, uid); await diego.waitForTimeout(1500);
  assert.strictEqual(await diego.locator('#mqW').count(), 0); assert.match(await diego.textContent('#pfC'), /Sof/); await diego.unroute(/__rpc\/quiz_list/);

  // Mais de 20 em "Meus quizzes"; telas pequenas não estouram
  await db.query("update posts set removed = true where type = 'quiz'");
  for (let i = 0; i < 22; i++) await mk('Pergunta de paginação ' + i, ['Sim', 'Não'], 0);
  await myQz(sofia); await sofia.waitForSelector('#mqW .mq'); await sofia.click('[data-a="qzMore"]'); await sofia.waitForFunction(() => document.querySelectorAll('#mqW .mq').length === 22);
  for (const w of [320, 360]) for (const h of ['feed', 'quizzes', 'loja', 'ranking', 'turma']) { await diego.setViewportSize({ width: w, height: 640 }); await diego.evaluate(x => { location.hash = x; }, h); await diego.waitForTimeout(500); assert.ok(await wide(diego) <= 0, h + ' em ' + w); if (w === 320) await shot(diego, '9-320-' + h); }
  await browser.close(); await db.end(); assert.deepStrictEqual(errors, []); console.log('ok');
})().catch(e => { console.error(e, errors); process.exit(1); });
