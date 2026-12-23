'use strict';
// Jogo de quiz: comprar 10 rodadas extras com o Mercado Pago simulado, e material sugerido no fim da rodada.
// Uso: banco com produtos.sql e rodadas.sql, servidor local no ar, node supabase/test/local/e2e-jogo-compra.js [pasta dos prints].
const assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
const { chromium } = require('playwright'), { Client } = require('pg');
const db = new Client({ connectionString: process.env.TEST_DB || 'postgres://postgres:postgres@localhost/mdev' });
const URL = process.env.APP_URL || 'http://localhost:8787/', OUT = process.argv[2] || '/tmp/shots-jogo-compra', errors = [], { byId: bank } = require('../banco.js');
const one = async (q, a) => (await db.query(q, a)).rows[0], me = "(select id from profiles where email = 'camila@exemplo.com')";
const shot = async (pg, n) => { await pg.waitForTimeout(500); await pg.screenshot({ path: path.join(OUT, n + '.png') }); };
const hub = async pg => { await pg.goto(URL + '#jogo'); await pg.reload(); await pg.waitForSelector('.jg-2'); };
const bought = async () => (await one(`select bought b from game_wallets where user_id = ${me}`)).b;
(async () => {
  fs.mkdirSync(OUT, { recursive: true }); await db.connect(); const b = await chromium.launch();
  await db.query("truncate game_rounds, game_wallets, game_stats, game_weeks, game_seen, app_sales restart identity cascade; delete from settings where key = 'app_sales'");
  const pg = await (await b.newContext({ viewport: { width: 360, height: 640 }, deviceScaleFactor: 2, serviceWorkers: 'block', hasTouch: true, isMobile: true })).newPage(); pg.on('pageerror', e => errors.push(e.message));
  await pg.goto(URL); await pg.click('a.btn.gh[href="#entrar"]'); await pg.fill('#email', 'camila@exemplo.com'); await pg.fill('#senha', 'demo1234'); await pg.click('#lgBtn'); await pg.waitForSelector('#feedL .post:not(.sk)');
  await hub(pg); await pg.click('[data-j="prem"]'); await pg.waitForSelector('.jg-pz'); assert.strictEqual(await pg.locator('[data-j="buy"]').count(), 0, 'venda desligada não aparece');
  await db.query("insert into settings values ('app_sales', 'on')"); await db.query(`update game_wallets set used = 3 where user_id = ${me}`);
  await hub(pg); await pg.click('[data-j="solo"]'); await pg.waitForSelector('[data-j="buy"]'); assert.match(await pg.innerText('[data-j="buy"]'), /10 rodadas extras por R\$\s4,90/); await shot(pg, '1-acabaram');
  // desiste, tem o cartão recusado e depois paga
  await pg.click('[data-j="buy"]'); await pg.waitForSelector('#ppNo'); await pg.click('#ppNo'); await pg.waitForSelector('#pyC h3:has-text("não aprovado")', { timeout: 20000 }); assert.strictEqual(await bought(), 0); await shot(pg, '2-recusado');
  await pg.click('#pyC a.btn'); await pg.waitForSelector('.jg-2'); await pg.click('[data-j="prem"]'); await pg.click('[data-j="buy"]'); await pg.click('#ppPay'); await pg.waitForSelector('#pyC h3:has-text("confirmado")', { timeout: 20000 });
  assert.strictEqual(await bought(), 10); assert.match(await pg.innerText('#pyC'), /4,90 pagos.*rodadas extras/s); await shot(pg, '3-pago');
  await pg.reload(); await pg.waitForSelector('#pyC h3'); assert.strictEqual(await bought(), 10, 'recarregar não soma de novo'); await pg.click('#pyC a.btn'); await pg.waitForSelector('.jg-wl u'); assert.match(await pg.innerText('.jg-wl'), /\+10/);
  // pagou, o aviso não chegou e a pessoa não voltou pelo link: entra sozinho ao abrir o jogo, ou ao tocar em Comprar, sem abrir outra cobrança
  const mute = async () => { await hub(pg); await pg.click('[data-j="prem"]'); await pg.click('[data-j="buy"]'); await pg.waitForSelector('#ppPay'); await pg.goto(pg.url().split('?')[0] + '?acao=mudo'); };
  await mute(); assert.strictEqual(await bought(), 10); await hub(pg); await pg.waitForSelector('#toast:has-text("pagamento foi confirmado")'); await pg.waitForSelector('.jg-wl:has-text("+20")'); assert.strictEqual(await bought(), 20);
  await mute(); await pg.goto(URL + '#feed'); await pg.evaluate(() => localStorage.removeItem('m_compra')); await hub(pg); await pg.waitForTimeout(800); assert.strictEqual(await bought(), 20); const n0 = (await one('select count(*)::int n from app_sales')).n;
  await pg.click('[data-j="prem"]'); await pg.click('[data-j="buy"]'); await pg.waitForSelector('.jg-wl:has-text("+30")'); assert.strictEqual(await bought(), 30); assert.strictEqual((await one('select count(*)::int n from app_sales')).n, n0, 'não abriu outra cobrança'); assert.ok(pg.url().startsWith(URL));
  await db.query(`update game_wallets set bought = 10 where user_id = ${me}`);
  // joga errando tudo de uma matéria: aparece o material dela
  const v = (await one("select id from profiles where email = 'bruno@exemplo.com'")).id;
  await db.query("insert into listings(user_id, category, title, subject, price, status, created_at, updated_at) values ($1, 'resumo', 'Resumo ilustrado de Farmacologia para a prova final', 'Farmacologia', 1590, 'active', _now(), _now())", [v]);
  await pg.click('[data-j="solo"]'); await pg.waitForSelector('.jg-xt'); await shot(pg, '4-rodada-extra'); await pg.click('.jg-th:has-text("Farmacologia")'); await pg.waitForSelector('#jgN'); const id = +pg.url().split('jogo/')[1];
  await db.query('update game_players set starts_at = _now() + 300 where round_id = $1', [id]); await pg.reload();
  for (let i = 0; i < 10; i++) {
    await pg.waitForSelector('.jg-o:not([aria-disabled])'); const { x } = await one('select qs->$2::int x from game_rounds where id = $1', [id, i]);
    await pg.click(`.jg-o[data-o="${(x.ord.indexOf(bank.get(x.id).answer) + 1) % x.ord.length}"]`); await pg.waitForSelector('.jg-ex'); await pg.waitForTimeout(800); await pg.press('.jg-ex .btn', 'Enter');
  }
  await pg.waitForSelector('.jg-mat a'); assert.strictEqual(await bought(), 9); await shot(pg, '5-material'); await pg.locator('.jg-mat').scrollIntoViewIfNeeded(); await shot(pg, '6-material');
  await pg.click('.jg-mat a'); await pg.waitForSelector('#mtC h3, #mtC h2, #mtC h1'); assert.match(pg.url(), /#material\/\d+/);
  await db.query("delete from settings where key = 'app_sales'"); assert.deepStrictEqual(errors, []); console.log('ok: compra de rodadas e material sugerido'); await b.close(); await db.end();
})().catch(e => { console.error(e, errors); process.exit(1); });
