'use strict';
// Jogo de quiz: falhas de tela já corrigidas que não podem voltar (tudo cabe no celular pequeno, voltar, internet, toque duplo, revanche desfeita).
// Uso: com o servidor local no ar, node supabase/test/local/e2e-jogo-falhas.js [pasta dos prints]. Pode rodar junto com e2e-jogo.js, em outro banco e porta.
const assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
const { chromium } = require('playwright'), { Client } = require('pg');
const db = new Client({ connectionString: process.env.TEST_DB || 'postgres://postgres:postgres@localhost/mdev' });
const URL = process.env.APP_URL || 'http://localhost:8787/', OUT = process.argv[2] || '/tmp/shots-jogo-falhas', errors = [];
const { list: L, byId: bank } = require('../banco.js'); // BANCO=... confere se as perguntas verdadeiras cabem
async function open(browser, email, w = 360, h = 640) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, serviceWorkers: 'block', hasTouch: true, isMobile: true });
  const pg = await ctx.newPage(); pg.on('pageerror', e => errors.push(email + ': ' + e.message));
  await pg.goto(URL); await pg.click('a.btn.gh[href="#entrar"]'); await pg.fill('#email', email); await pg.fill('#senha', 'demo1234'); await pg.click('#lgBtn'); await pg.waitForSelector('#feedL .post:not(.sk)'); return pg;
}
const one = async (q, a) => (await db.query(q, a)).rows[0], rid = pg => +pg.url().split('jogo/')[1];
const shot = (pg, n) => pg.screenshot({ path: path.join(OUT, n + '.png') });
const quick = id => db.query('update game_players set starts_at = _now() + 300 where round_id = $1 and starts_at > _now()', [id]);
const ready = pg => pg.waitForSelector('.jg-o:not([aria-disabled])');
async function reply(pg, good) {
  await ready(pg); const pos = +(await pg.textContent('#jgPos')).match(/\d+/)[0] - 1, { x } = await one('select qs->$2::int x from game_rounds where id = $1', [rid(pg), pos]), ok = x.ord.indexOf(bank.get(x.id).answer);
  await pg.click(`.jg-o[data-o="${good ? ok : (ok + 1) % x.ord.length}"]`); await pg.waitForSelector('.jg-ex');
}
const cont = async pg => { await pg.waitForTimeout(550); await pg.press('.jg-ex .btn', 'Enter'); };
const solo = async (pg, theme) => { await pg.evaluate(() => { location.hash = 'jogo'; }); await pg.click('[data-j="solo"]'); await pg.click(theme ? `.jg-th:has-text("${theme}")` : '.jg-th.all'); await pg.waitForSelector('#jgN'); await quick(rid(pg)); await pg.reload(); await ready(pg); };
const force = (id, pos, ref) => db.query(`update game_rounds set qs = jsonb_set(qs, array[$2::text], $3::jsonb) where id = $1`, [id, pos, JSON.stringify({ id: ref, ord: bank.get(ref).options.map((_, i) => i) })]);
// Tudo cabe sem rolar: altura do conteúdo e tamanho dos botões, sem contar as animações.
const fits = pg => pg.evaluate(() => { const s = document.querySelector('#s-partida'), o = [...document.querySelectorAll('.jg-o')]; return { over: document.querySelector('#jgP').offsetHeight - s.clientHeight, min: Math.min(...o.map(x => x.offsetHeight)), cls: document.querySelector('#jgP').className, cut: o.some(x => x.scrollWidth > x.clientWidth + 1) }; });
// Passa todas as perguntas de texto do banco pela mesma tela.
const all = (pg, l) => pg.evaluate(l => l.map(x => {
  const h = document.querySelector('#jgQ h2'), o = [...document.querySelectorAll('.jg-o > span')]; h.textContent = x.q; o.forEach((e, i) => { e.textContent = x.options[i]; }); dispatchEvent(new Event('resize'));
  const s = document.querySelector('#s-partida'); return { id: x.id, over: document.querySelector('#jgP').offsetHeight - s.clientHeight, min: Math.min(...o.map(e => e.parentElement.offsetHeight)) };
}).filter(r => r.over > 0 || r.min < 44), l.filter(x => x.kind === 'abcd'));
let B;
(async () => {
  fs.mkdirSync(OUT, { recursive: true }); await db.connect(); await db.query("truncate game_rounds, game_players, game_answers, game_stats, game_weeks, game_seen, game_wallets, game_chests; delete from notices where kind = 'duel'; update profiles set last_seen = 0, show_online = true");
  await db.query('insert into game_wallets(user_id, bonus, fichas) select id, 60, 60 from profiles'); // sobra rodada e ficha: o limite do dia é conferido em e2e-jogo-premios.js
  const browser = B = await chromium.launch(), [a, b] = await Promise.all([open(browser, 'ana@exemplo.com'), open(browser, 'bruno@exemplo.com')]);

  // Rodada sozinho: cabe em 360x640 e 320x568, com qualquer pergunta do banco
  await solo(a, 'Cardiologia'); assert.deepStrictEqual(await all(a, L), []); await a.setViewportSize({ width: 320, height: 568 }); assert.deepStrictEqual(await all(a, L), []); await a.setViewportSize({ width: 360, height: 640 });
  // Voltar depois de recarregar, e voltar várias telas de uma vez, nunca tira a pessoa do app
  await a.reload(); await ready(a); await a.goBack(); await a.waitForSelector('#sheet:has-text("Sair da partida?")'); await a.waitForTimeout(400); assert.match(a.url(), /#jogo\/\d+$/); await a.click('[data-j="stay"]'); await a.waitForSelector('#shw', { state: 'hidden' });
  await a.evaluate(() => history.go(-2)); await a.waitForSelector('#sheet:has-text("Sair da partida?")'); await a.waitForTimeout(400); assert.match(a.url(), /#jogo\/\d+$/); await a.click('[data-j="stay"]'); await a.waitForSelector('#shw', { state: 'hidden' });
  // Segundo toque no mesmo lugar não pula a explicação
  await ready(a); const bx = await a.locator('.jg-o').last().boundingBox(), x = bx.x + bx.width / 2, y = bx.y + bx.height - 8; await a.touchscreen.tap(x, y); await a.waitForSelector('.jg-ex'); for (const ms of [250, 350]) { await a.waitForTimeout(ms); await a.touchscreen.tap(x, y); } assert.ok(await a.locator('.jg-ex').count(), 'explicação continua na tela'); assert.match(await a.textContent('#jgPos'), /1 de 10/);
  await cont(a);
  // Pistas: as que ainda não abriram não existem para o leitor de tela
  await force(rid(a), 2, L.find(q => q.kind === 'pistas').id); const ft = L.filter(q => q.kind === 'foto').sort((p, q) => q.q.length + q.options.join('').length - p.q.length - p.options.join('').length)[0].id; await force(rid(a), 3, ft);
  await reply(a, true); await cont(a); await ready(a); assert.ok(await a.locator('.jg-cl li').last().evaluate(e => getComputedStyle(e).visibility) === 'hidden'); let f = await fits(a); assert.ok(f.over <= 0 && f.min >= 44 && !f.cut, 'pistas: ' + JSON.stringify(f)); await shot(a, 'pistas-360'); await reply(a, true); await cont(a);
  await ready(a); f = await fits(a); assert.ok(f.over <= 0 && f.min >= 44 && !f.cut, 'foto: ' + JSON.stringify(f)); await a.waitForTimeout(500); await shot(a, 'foto-360');
  // Escolheu a tempo, mas a internet só voltou depois do prazo
  await a.context().setOffline(true); await a.click('.jg-o'); await a.waitForSelector('#jgNet:not([hidden])'); await db.query('update game_players set asked_at = asked_at - 60000 where round_id = $1', [rid(a)]); await a.context().setOffline(false); await a.waitForSelector('.jg-ex:has-text("Sua resposta não chegou a tempo")'); await cont(a);
  // Sem internet também dá para sair
  await ready(a); await a.context().setOffline(true); await a.click('.jg-top [data-j="leave"]'); await a.click('[data-j="quit"]'); await a.waitForSelector('#s-jogo:not([hidden])'); await a.context().setOffline(false);

  // Escolha do nível: mostra quantas há de verdade
  await a.waitForSelector('.jg-2'); await a.click('[data-j="solo"]'); await a.click('[data-j="lv"][data-k="dificil"]'); await a.waitForSelector('#sheet .jg-nt:has-text("20 perguntas · cerca de 17 s cada · pontos x2")'); assert.match(await a.textContent('.jg-th:has-text("Cardiologia")'), /^Cardiologia\d+ perguntas$/); assert.match(await a.textContent('.jg-th.all'), /20 perguntas$/); await shot(a, 'nivel-360'); await a.click('[data-j="lv"][data-k=""]'); await a.keyboard.press('Escape');

  // Duelo: quem saiu da espera não é puxado
  await b.evaluate(() => { location.hash = 'jogo'; }); await b.waitForSelector('.jg-2'); await a.waitForSelector('#shw', { state: 'hidden' }); await a.click('[data-j="duel"]'); await a.fill('#jgU', 'bruno'); await a.waitForFunction(() => document.querySelectorAll('#jgUL .jg-row').length === 1); await a.click('#jgUL .jg-row'); await a.waitForSelector('.jg-vs'); const id = rid(a);
  await b.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await b.waitForSelector('#jgInv:not([hidden])');
  await a.click('.jg-top [data-j="leave"]'); await a.waitForSelector('.jg-2'); await b.waitForSelector('#jgInv', { state: 'hidden', timeout: 6000 }); // desistiu de esperar: a faixa some
  await a.click(`a[href="#jogo/${id}"]`); await a.waitForSelector('.jg-vs'); await b.evaluate(i => { location.hash = 'jogo/' + i; }, id); await b.waitForSelector('.jg-vs'); await b.click('[data-j="goR"]'); await Promise.all([a, b].map(p => p.waitForSelector('#jgN'))); await quick(id); await Promise.all([a, b].map(async p => { await p.reload(); await ready(p); }));
  assert.deepStrictEqual(await all(a, L), [], 'duelo cabe em 360x640'); await a.waitForTimeout(500); await shot(a, 'duelo-360');
  // Termina rápido e confere o fim
  await db.query("insert into game_answers select round_id, user_id, g, 'abcd-01', 0, g = 0, 3000, case when g = 0 then 900 else 0 end, 0, _now() from game_players, generate_series(0, 8) g where round_id = $1", [id]); await db.query('update game_players set pos = 9, hits = 1, best = 1, points = 900, asked_at = null where round_id = $1', [id]); await Promise.all([a, b].map(async p => { await p.reload(); await ready(p); }));
  await reply(a, true); await a.waitForTimeout(550); await a.locator('.jg-ex .btn').focus(); await a.keyboard.press('Enter'); await a.waitForSelector('.jg-end'); assert.strictEqual(await a.evaluate(() => document.activeElement.tagName), 'H2'); assert.match(await a.textContent('.jg-sts'), /1seguida(?!s)/);
  await reply(b, false); await cont(b); await a.waitForSelector('.jg-end h2:has-text("Você venceu")'); await b.waitForSelector('#jgRm');
  // Revanche pedida aparece no alto; desfeita, some
  await b.click('#jgRm'); await a.waitForSelector('#jgInv:not([hidden]):has-text("quer revanche")'); await a.waitForSelector('#jgRm:has-text("Aceitar revanche")'); await shot(a, 'revanche-360'); await b.waitForSelector('[data-j="no"]'); await b.click('[data-j="no"]'); await a.waitForFunction(() => document.querySelector('#jgInv').hidden && document.querySelector('#jgRm').textContent.trim() === 'Revanche');
  // Rever um duelo antigo mostra o nível daquela hora
  await db.query('update game_stats set xp = 5000'); await a.reload(); await a.waitForSelector('.jg-xp'); assert.match(await a.textContent('.jg-xp'), /Nível 1 /); assert.strictEqual(await a.locator('.jg-up').count(), 0);
  // Ranking com nome comprido e XP alto em 360 px
  await db.query("insert into game_stats(user_id, xp, league) select id, 30000, 3 from profiles on conflict (user_id) do update set xp = 60000; insert into game_weeks select _game_week(), id, 12000 + (random() * 900)::int, _now() from profiles on conflict (week, user_id) do update set xp = 12500"); await a.evaluate(() => { location.hash = 'jogo'; }); await a.waitForSelector('.jg-rk'); await a.waitForTimeout(700); assert.ok(await a.evaluate(() => [...document.querySelectorAll('.jg-rk')].every(r => r.children[2].offsetWidth > 100))); await a.screenshot({ path: path.join(OUT, 'ranking-360.png'), fullPage: true });
  assert.deepStrictEqual(errors, []); await browser.close(); await db.end(); console.log('ok: falhas do jogo');
})().catch(async e => { console.error(e, errors); let i = 0; for (const c of B ? B.contexts() : []) for (const p of c.pages()) await p.screenshot({ path: path.join(OUT, `falha-${i++}.png`) }).catch(() => {}); process.exit(1); }); // tela de cada pessoa na hora da falha
