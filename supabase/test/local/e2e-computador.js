'use strict';
// Versão de computador: menu à esquerda, destaques à direita e conversa ao lado da lista.
// Antes: banco com stubs.sql + schema.sql + demo.sql, e o servidor local no ar (mesmo TEST_DB).
// Uso: node supabase/test/local/e2e-computador.js [pasta-para-prints]
const assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
const { chromium } = require('playwright');
const { Client } = require('pg');
const URL = process.env.APP_URL || 'http://localhost:8787/', OUT = process.argv[2] || '', errors = [];
const S = n => console.log('· ' + n);
(async () => {
  if (OUT) fs.mkdirSync(OUT, { recursive: true });
  const db = new Client({ connectionString: process.env.TEST_DB || 'postgres://postgres:postgres@localhost/mdev' }); await db.connect();
  const browser = await chromium.launch();
  await db.query('update profiles set last_seen = _now(), show_online = true');
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 }, serviceWorkers: 'block' });
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  const pg = await ctx.newPage(); pg.on('pageerror', e => errors.push(e.message));
  const go = async h => { await pg.evaluate(x => { location.hash = x; }, h); await pg.waitForSelector(`#s-${h.split('/')[0]}:not([hidden])`); };
  const box = s => pg.locator(s).first().boundingBox();
  const wide = () => pg.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  const shot = async n => { if (OUT) { await pg.waitForTimeout(400); await pg.screenshot({ path: path.join(OUT, n + '.png') }); } };

  S('antes de entrar não há menu nem lateral');
  await pg.goto(URL); await pg.waitForSelector('#s-inicio:not([hidden])');
  assert.ok(!await pg.isVisible('#nav')); assert.ok(!await pg.isVisible('.side'));
  await pg.click('a.btn.gh[href="#entrar"]'); await pg.fill('#email', 'ana@exemplo.com'); await pg.fill('#senha', 'demo1234'); await pg.click('#lgBtn');
  await pg.waitForSelector('#feedL .post:not(.sk)');

  S('início em três colunas');
  await pg.waitForSelector('#olS3 a'); const nav = await box('#nav'), feed = await box('#s-feed'), side = await box('.side');
  assert.ok(nav.x + nav.width <= feed.x && feed.x + feed.width <= side.x, 'colunas não se cobrem');
  assert.ok(await pg.isVisible('#fabT') && (await box('#fab')).x < feed.x, 'botão de publicar no menu');
  assert.ok(!await pg.isVisible('#olWrap'), 'online não aparece duas vezes'); assert.ok(await wide() <= 0); await shot('1-inicio');
  await pg.evaluate(() => scrollTo(0, 900)); await pg.waitForTimeout(200); assert.ok((await box('#nav')).y >= 0, 'menu acompanha a rolagem'); await pg.evaluate(() => scrollTo(0, 0));

  S('telas de dentro mantêm o menu e acendem o item certo');
  for (const [h, n] of [['quizzes', 'estudar'], ['ajustes', 'perfil'], ['anunciar', 'estudar'], ['novo', null]]) {
    await go(h); assert.ok(await pg.isVisible('#nav')); assert.ok(await wide() <= 0, h);
    assert.deepStrictEqual(await pg.$$eval('#nav a.on', l => l.map(a => a.dataset.n)), n ? [n] : []);
  }
  await go('loja'); await pg.waitForSelector('#shG .lc'); const y = await pg.$$eval('#shG .lc', l => l.slice(0, 4).map(x => x.getBoundingClientRect().top));
  assert.strictEqual(new Set(y).size, 1, 'quatro materiais por linha'); await shot('2-materiais');

  S('mensagens: lista e conversa juntas');
  const id = e => db.query('select id from profiles where email = $1', [e + '@exemplo.com']).then(r => r.rows[0].id);
  const open = async e => { await go('perfil/' + await id(e)); await pg.click('#pfC [data-a="chatWith"]'); await pg.waitForSelector('#s-conversa:not([hidden]) #msgs .sys, #msgs .msg'); };
  for (const [e, t] of [['bruno', 'oi do computador um'], ['diego', 'oi do computador dois']]) {
    await open(e); await pg.fill('#cin', t); await pg.press('#cin', 'Enter');
    await pg.waitForSelector(`#chatL a.cur:has-text("${t}")`, { timeout: 8000 }); // a lista ao lado acompanha o envio
  }
  assert.strictEqual(await pg.locator('#chatL a.cur').count(), 1);
  const l = await box('#s-chat'), c = await box('#s-conversa'); assert.ok(l.x + l.width <= c.x + 5 && c.width > 400);
  await pg.click('#chatL a:has-text("computador um")'); await pg.waitForSelector('#msgs .msg:has-text("computador um")');
  await pg.waitForSelector('#chatL a.cur:has-text("computador um")'); assert.strictEqual(await pg.locator('#msgs .msg:has-text("computador dois")').count(), 0); await shot('3-conversa');
  await go('chat'); assert.ok(await pg.isVisible('.cvno'));

  S('janela estreita volta ao leiaute do celular');
  await pg.setViewportSize({ width: 390, height: 844 }); assert.ok(!await pg.isVisible('.cvno')); assert.ok(!await pg.isVisible('.side'));
  await pg.click('#chatL a'); await pg.waitForSelector('#s-conversa:not([hidden])'); assert.ok(!await pg.isVisible('#s-chat')); assert.ok(!await pg.isVisible('#nav')); await pg.waitForTimeout(400); assert.ok(await wide() <= 0); // depois da animação de entrada

  S('sair limpa a lateral');
  await pg.setViewportSize({ width: 1366, height: 768 }); await go('ajustes'); await pg.click('[data-a="logout"]');
  const ok = pg.locator('[data-a="logoutOk"]'); if (await ok.count()) await ok.click();
  await pg.waitForSelector('#s-inicio:not([hidden])'); assert.ok(!await pg.isVisible('#nav')); assert.strictEqual(await pg.locator('.side a[href^="#perfil"], .side .hr').count(), 0);

  await browser.close(); await db.end(); assert.deepStrictEqual(errors, []); console.log('OK');
})().catch(e => { console.error(e); process.exit(1); });
