'use strict';
// Jogo de quiz no navegador: rodada sozinho e duelo ao vivo entre dois alunos, com recarga, voltar, internet caindo e revanche.
// Uso: com o servidor local no ar (npm run dev), node supabase/test/local/e2e-jogo.js [pasta dos prints]
const assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
const { chromium } = require('playwright'), { Client } = require('pg');
const db = new Client({ connectionString: process.env.TEST_DB || 'postgres://postgres:postgres@localhost/mdev' });
const URL = process.env.APP_URL || 'http://localhost:8787/', OUT = process.argv[2] || '/tmp/shots-jogo';
let B; const errors = [], { byId: bank } = require('../banco.js');
async function open(browser, email, opt = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block', hasTouch: true, isMobile: true, ...opt });
  const pg = await ctx.newPage(); pg.on('pageerror', e => errors.push(email + ': ' + e.message));
  await pg.goto(URL); await pg.click('a.btn.gh[href="#entrar"]'); await pg.fill('#email', email); await pg.fill('#senha', 'demo1234'); await pg.click('#lgBtn');
  await pg.waitForSelector('#feedL .post:not(.sk)'); return pg;
}
const shot = async (pg, n, ms = 450) => { await pg.waitForTimeout(ms); await pg.screenshot({ path: path.join(OUT, n + '.png') }); };
const wide = pg => pg.evaluate(() => { const s = document.querySelector('#s-partida'); return Math.max(document.documentElement.scrollWidth - innerWidth, s.hidden ? 0 : s.scrollWidth - s.clientWidth); });
const rid = pg => +pg.url().split('jogo/')[1], one = async (q, a) => (await db.query(q, a)).rows[0];
const quizzes = async pg => { await pg.click('#nav a[href="#turma"]'); await pg.click('#s-turma .sg a[href="#quizzes"]'); await pg.waitForSelector('.jg-e'); };
async function reply(pg, good, shotName) {
  await pg.waitForSelector('.jg-o:not([aria-disabled])'); const pos = +(await pg.textContent('#jgPos')).match(/\d+/)[0] - 1;
  const { x } = await one('select qs->$2::int x from game_rounds where id = $1', [rid(pg), pos]), ok = x.ord.indexOf(bank.get(x.id).answer);
  if (shotName) await shot(pg, shotName); await pg.click(`.jg-o[data-o="${good ? ok : (ok + 1) % x.ord.length}"]`);
  await pg.waitForSelector(good ? '.jg-ex.ok' : '.jg-ex.no'); assert.ok(await pg.locator(`.jg-o[data-o="${ok}"].ok`).count());
}
const cont = async pg => { await pg.waitForFunction(() => document.querySelector('.jg-ex')); await pg.waitForTimeout(550); await pg.press('.jg-ex .btn', 'Enter'); }; // o botão ignora toques no primeiro meio segundo
(async () => {
  fs.mkdirSync(OUT, { recursive: true }); await db.connect(); await db.query("truncate game_rounds, game_players, game_answers, game_stats, game_weeks, game_seen, game_wallets, game_chests; delete from notices where kind = 'duel'");
  await db.query('insert into game_wallets(user_id, bonus, fichas) select id, 60, 60 from profiles'); // sobra rodada e ficha: o limite do dia é conferido em e2e-jogo-premios.js
  await db.query("update profiles set last_seen = 0, show_online = true; update profiles p set name = initcap(split_part(u.email, '@', 1)) || ' Teste' from auth.users u where u.id = p.id");
  const browser = B = await chromium.launch(), ana = await open(browser, 'ana@exemplo.com', { deviceScaleFactor: 2 });

  // Entrada: um cartão só, dentro de Quizzes; nada no Início
  assert.strictEqual(await ana.locator('#s-feed .jg-e, #s-feed [data-j]').count(), 0); await quizzes(ana); await shot(ana, '01-quizzes'); await ana.click('.jg-e'); await ana.waitForSelector('.jg-2'); await shot(ana, '02-inicio-vazio');

  // Rodada sozinho
  await ana.click('[data-j="solo"]'); await ana.waitForSelector('.jg-th'); assert.ok(await ana.locator('.jg-th').count() > 5); await ana.click('[data-j="lv"][data-k="facil"]'); await shot(ana, '03-temas'); await ana.click('[data-j="lv"][data-k=""]'); await ana.click('.jg-th:has-text("Coração")');
  await ana.waitForSelector('#jgN b'); assert.ok(await ana.locator('#nav').isHidden()); await shot(ana, '04-contagem', 900);
  await reply(ana, true, '05-pergunta'); await ana.waitForTimeout(150); await ana.screenshot({ path: path.join(OUT, '06-acerto.png') });
  assert.ok(+(await one('select points p from game_players')).p > 500); await cont(ana);
  // Sai do foco com a pergunta na tela: ela some, o relógio continua, e volta sozinha; copiar e o menu do toque longo não funcionam
  await ana.waitForSelector('.jg-o:not([aria-disabled])'); const hid = () => ana.evaluate(() => [getComputedStyle(document.querySelector('#jgQ h2, #jgQ .jg-cl')).visibility, getComputedStyle(document.querySelector('.jg-os')).visibility]), sec = async () => +(await ana.textContent('#jgS')), s0 = await sec();
  assert.deepStrictEqual(await hid(), ['visible', 'visible']); assert.match(await ana.textContent('.jg-wm'), /^@./); assert.strictEqual(await ana.evaluate(() => getComputedStyle(document.querySelector('.jg-o')).userSelect), 'none');
  await ana.evaluate(() => dispatchEvent(new Event('blur'))); assert.deepStrictEqual(await hid(), ['hidden', 'hidden']); await shot(ana, '06b-escondida', 1300); assert.ok(await sec() < s0, 'o relógio não para');
  await ana.evaluate(() => dispatchEvent(new Event('focus'))); assert.deepStrictEqual(await hid(), ['visible', 'visible']);
  assert.deepStrictEqual(await ana.evaluate(() => ['contextmenu', 'copy', 'selectstart'].map(n => document.querySelector('#jgQ').dispatchEvent(new Event(n, { bubbles: true, cancelable: true })))), [false, false, false]);
  // Recarregar no meio: mesma pergunta, relógio andando
  await ana.waitForSelector('#jgPos:has-text("2 de 10")'); const q2 = await ana.textContent('#jgQ'); await ana.waitForTimeout(2500); await ana.reload(); await ana.waitForSelector('.jg-o'); assert.strictEqual(await ana.textContent('#jgQ'), q2); { const { t } = await one('select total_ms t from game_players'); assert.ok(+(await ana.textContent('#jgS')) <= t / 1000 - 2); }
  // Voltar do navegador pergunta antes de sair e a partida continua
  await ana.goto('about:blank'); await ana.goto(URL + '#jogo'); await ana.waitForSelector('.jg-row:has-text("Continuar a rodada")'); await ana.click('.jg-row:has-text("Continuar a rodada")'); await ana.waitForSelector('.jg-o');
  await ana.goBack(); await ana.waitForSelector('#sheet:has-text("Sair da partida?")'); assert.match(ana.url(), /#jogo\/\d+$/); await shot(ana, '07-sair'); await ana.click('[data-j="stay"]'); await ana.waitForSelector('#shw', { state: 'hidden' });
  await reply(ana, false); await ana.waitForTimeout(300); await ana.screenshot({ path: path.join(OUT, '08-erro.png') }); await cont(ana);
  // Internet cai na hora de responder: reenvia sozinho e conta uma vez
  await ana.waitForSelector('#jgPos:has-text("3 de 10")'); let cut = 2; await ana.route(/__rpc\/game_answer/, r => (cut-- > 0 ? r.abort() : r.continue())); await reply(ana, true); await ana.unroute(/__rpc\/game_answer/); assert.strictEqual((await one('select count(*)::int c from game_answers')).c, 3); await cont(ana);
  for (let i = 3; i < 10; i++) { await reply(ana, i !== 9, i === 5 ? '09-sequencia' : ''); await cont(ana); }
  await ana.waitForSelector('.jg-end'); await shot(ana, '10-fim', 1500); assert.match(await ana.textContent('.jg-sts'), /8\/10/); assert.strictEqual(await ana.locator('.jg-end details').count(), 0, 'sem gabarito no fim'); assert.ok(await wide(ana) <= 0);
  await ana.click('.jg-bt [data-j="leave"]'); await ana.waitForSelector('.jg-pod .p1:has-text("Você")');

  // Duelo ao vivo com o Bruno (tema escuro)
  const bru = await open(browser, 'bruno@exemplo.com', { deviceScaleFactor: 2, colorScheme: 'dark' });
  await ana.click('[data-j="duel"]'); await ana.waitForSelector('#jgUL .jg-row'); await ana.selectOption('#jgTh', 'sem:1'); await shot(ana, '12-desafiar'); await ana.fill('#jgU', 'bruno'); await ana.waitForFunction(() => document.querySelectorAll('#jgUL .jg-row').length === 1); await ana.click('#jgUL .jg-row'); await ana.waitForSelector('.jg-vs'); await shot(ana, '13-espera', 700);
  { const t0 = Date.now(); await bru.waitForSelector('#jgInv:not([hidden])'); assert.ok(Date.now() - t0 < 12000, 'convite chega em até 10 s'); } await shot(bru, '14-convite'); await bru.click('#jgInv [data-j="inv"]'); await bru.waitForSelector('.jg-vs'); await shot(bru, '15-aceitar', 700); await bru.click('[data-j="goR"]');
  await Promise.all([ana, bru].map(p => p.waitForSelector('#jgN'))); const st = (await db.query('select starts_at from game_players where round_id = $1', [rid(ana)])).rows; assert.strictEqual(st[0].starts_at, st[1].starts_at);
  await Promise.all([ana, bru].map(p => p.waitForSelector('.jg-o'))); assert.strictEqual(await ana.textContent('#jgQ :is(h2,ol)'), await bru.textContent('#jgQ :is(h2,ol)'), 'mesma pergunta');
  await reply(ana, true); await cont(ana); await reply(ana, true); await bru.waitForFunction(() => /2 de 10/.test(document.querySelector('#jgRv').textContent)); assert.ok(+(await bru.textContent('#jgRv em')).replace('.', '') > 1500); await shot(bru, '16-duelo', 900); assert.ok(await bru.evaluate(() => { const b = document.querySelector('#jgRv .jg-b'); return Math.abs(b.firstElementChild.getBoundingClientRect().width / b.getBoundingClientRect().width - .2) < .03; }), 'a barra do adversário anda');
  for (let i = 0; i < 10; i++) { await reply(bru, i < 6); if (i === 2) await shot(bru, '17-duelo-acerto', 250); await cont(bru); if (i % 3 === 0) { await cont(ana); await reply(ana, true); } } // Ana não pode ficar parada: em 12 s a partida segue sozinha
  await bru.waitForSelector('#jgW:has-text("Esperando Ana")'); await shot(bru, '18-esperando', 1200); await cont(ana); for (let i = 6; i < 10; i++) { await reply(ana, true); await cont(ana); }
  await ana.waitForSelector('.jg-end h2:has-text("Você venceu")'); await bru.waitForSelector('.jg-end h2:has-text("Ana venceu")'); await shot(ana, '19-venceu', 1600); await shot(bru, '20-perdeu', 200);
  // Revanche: um pede, o outro aceita, e é a mesma partida
  await bru.click('#jgRm'); await bru.waitForSelector('.jg-vs'); await ana.waitForSelector('#jgRm:has-text("Aceitar revanche")'); await ana.click('#jgRm'); await Promise.all([ana, bru].map(p => p.waitForSelector('.jg-o'))); assert.strictEqual(rid(ana), rid(bru));
  // Sair no meio dá a vitória a quem ficou
  await ana.click('.jg-top [data-j="leave"]'); await ana.click('[data-j="quit"]'); await ana.waitForSelector('#s-jogo:not([hidden]) .jg-2'); for (let i = 0; i < 10; i++) { await reply(bru, i < 2); await cont(bru); } await bru.waitForSelector('.jg-end h2:has-text("Você venceu")');
  await bru.click('.jg-bt [data-j="leave"]'); await bru.waitForSelector('.jg-pod'); await bru.waitForTimeout(900); await bru.screenshot({ path: path.join(OUT, '21-inicio-escuro.png'), fullPage: true });

  // Sem esperar: joga agora, o outro joga depois e o aviso chega
  await ana.click('[data-j="duel"]'); await ana.fill('#jgU', 'camila'); await ana.waitForFunction(() => document.querySelectorAll('#jgUL .jg-row').length === 1); await ana.click('#jgUL .jg-row'); await ana.click('[data-j="goR"]'); for (let i = 0; i < 10; i++) { await reply(ana, i < 3); await cont(ana); } await ana.waitForSelector('#jgW:has-text("Camila tem")');
  const cam = await open(browser, 'camila@exemplo.com', { viewport: { width: 320, height: 640 } }); await cam.click('#bell'); await cam.click('#avL a:has-text("desafiou você")'); await cam.waitForSelector('.jg-vs'); await shot(cam, '22-320-aceitar', 700); await cam.click('[data-j="goR"]');
  for (let i = 0; i < 10; i++) { await reply(cam, i < 4, i ? '' : '23-320-pergunta'); if (!i) await shot(cam, '24-320-acerto', 900); assert.ok(await wide(cam) <= 0); await cont(cam); } await cam.waitForSelector('.jg-end h2:has-text("Você venceu")'); await shot(cam, '25-320-fim', 1200); await ana.waitForSelector('.jg-end h2:has-text("Camila venceu")');
  await cam.click('.jg-bt [data-j="leave"]'); await cam.waitForSelector('.jg-pod'); await cam.waitForTimeout(900); assert.ok(await wide(cam) <= 0); await cam.screenshot({ path: path.join(OUT, '26-320-inicio.png'), fullPage: true });

  // Computador, sem animação, com teclado e foto
  const pc = await open(browser, 'diego@exemplo.com', { viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false, reducedMotion: 'reduce' }); await quizzes(pc); await shot(pc, '27-pc-quizzes'); await pc.click('.jg-e'); await pc.waitForSelector('.jg-pod'); await shot(pc, '28-pc-inicio');
  await pc.click('[data-j="solo"]'); await pc.click('.jg-th:has-text("variadas"):not(.all)'); const pid = await pc.waitForFunction(() => /jogo\/\d+/.test(location.hash) && location.hash.split('/')[1]).then(x => x.jsonValue());
  await db.query(`update game_rounds set qs = jsonb_set(qs, '{0}', '{"id":"foto-01","ord":[0,1,2,3]}') where id = $1`, [+pid]); await pc.waitForSelector('.jg-o'); await shot(pc, '29-pc-foto'); await pc.keyboard.press(String(bank.get('foto-01').answer + 1)); await pc.waitForSelector('.jg-ex.ok'); assert.strictEqual(await pc.evaluate(() => document.activeElement.dataset.j), 'next'); await shot(pc, '30-pc-acerto'); assert.strictEqual(await pc.locator('.jg-fx div > i').count(), 0);
  await pc.keyboard.press('Enter'); await pc.waitForSelector('#jgPos:has-text("2 de 10")'); await pc.waitForSelector('.jg-ex.no:has-text("O tempo acabou")', { timeout: 45000 });

  // Banco sem o jogo: o cartão some e o resto da aba funciona
  await pc.route(/__rpc\/game_home/, r => r.fulfill({ json: { data: null, error: { message: 'Could not find the function public.game_home' } } })); await pc.goto('about:blank'); await pc.goto(URL + '#quizzes'); await pc.waitForSelector('#qzL [data-a="myQz"]'); await pc.waitForSelector('.jg-e', { state: 'detached' });
  assert.deepStrictEqual(errors, []); await browser.close(); await db.end(); console.log('ok: jogo de quiz');
})().catch(async e => { console.error(e, errors); let i = 0; for (const c of B ? B.contexts() : []) for (const p of c.pages()) await p.screenshot({ path: path.join(OUT, `falha-${i++}.png`) }).catch(() => {}); process.exit(1); }); // tela de cada pessoa na hora da falha
