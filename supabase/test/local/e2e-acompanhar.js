'use strict';
// Acompanhar publicação: opção no menu dos três pontinhos, aviso no sino e no celular, e deixar de acompanhar.
// Uso: com o servidor local no ar (npm run dev), node supabase/test/local/e2e-acompanhar.js [pasta dos prints]
const assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
const { chromium } = require('playwright'), { Client } = require('pg');
const db = new Client({ connectionString: process.env.TEST_DB || 'postgres://postgres:postgres@localhost/mdev' });
const URL_ = process.env.APP_URL || 'http://localhost:8787/', OUT = process.argv[2] || '/tmp/shots-acompanhar', errors = [];
(async () => {
  fs.mkdirSync(OUT, { recursive: true }); await db.connect(); await db.query('delete from notices');
  const uid = async e => (await db.query('select id from auth.users where email = $1', [e])).rows[0].id, sofia = await uid('sofia@exemplo.com'), ana = await uid('ana@exemplo.com');
  const post = async (t, open) => (await db.query("insert into posts(user_id, type, text, comments_open, created_at) values ($1, 'text', $2, $3, _now()) returning id", [sofia, t, open])).rows[0].id;
  const id = await post('Alguém sabe quando sai a nota de Anatomia?', true), shut = await post('Aviso: a aula de amanhã foi cancelada.', false);
  const say = (u, t) => db.query('insert into comments(post_id, user_id, text, created_at) values ($1, $2, $3, _now())', [id, u, t]);
  const browser = await chromium.launch();
  const open = async (email, o = {}) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, serviceWorkers: 'block', hasTouch: true, isMobile: true, ...o }); ctx.setDefaultTimeout(7000);
    const pg = await ctx.newPage(); pg.on('pageerror', e => errors.push(email + ': ' + e.message));
    await pg.goto(URL_); await pg.click('a.btn.gh[href="#entrar"]'); await pg.fill('#email', email); await pg.fill('#senha', 'demo1234'); await pg.click('#lgBtn'); await pg.waitForSelector('#feedL .post:not(.sk)'); return pg;
  };
  const shot = async (pg, n) => { await pg.waitForTimeout(450); await pg.screenshot({ path: path.join(OUT, n + '.png') }); };
  const menu = async (pg, p) => { await pg.evaluate(h => { location.hash = h; }, 'post/' + p); await pg.waitForSelector(`#postC [data-a="more"][data-id="${p}"]`); await pg.waitForSelector('#poCm', { state: 'attached' }); await pg.click('#postC [data-a="more"]'); await pg.waitForSelector('[data-a="link"]'); };
  const F = '[data-a="follow"]';

  const lucas = await open('lucas@exemplo.com'); await menu(lucas, id); assert.match(await lucas.textContent(F), /Acompanhar publicação/); await shot(lucas, '1-menu');
  await lucas.click(F); await lucas.waitForSelector('text=O sino avisa quando alguém comentar'); await shot(lucas, '2-pronto');
  await say(ana, 'Disseram que sai na quinta.'); await say(sofia, 'Obrigada, Ana!');
  await lucas.evaluate(() => { location.hash = 'feed'; }); await lucas.reload(); await lucas.waitForSelector('#bellN:has-text("1")'); await lucas.click('#bell');
  await lucas.waitForSelector('#avL .nt:has-text("Sofía Vera e mais 1 pessoa comentaram em uma publicação que você acompanha")'); await shot(lucas, '3-sino');
  await lucas.click('#avL .nt'); await lucas.waitForSelector('#poCm .cm'); await menu(lucas, id); assert.match(await lucas.textContent(F), /Deixar de acompanhar/); await shot(lucas, '4-deixar');
  await lucas.click(F); await lucas.waitForSelector('text=Você não acompanha mais'); await say(ana, 'Confirmado.');
  assert.strictEqual((await db.query("select count(*)::int c from notices where kind = 'follow'")).rows[0].c, 0);
  await menu(lucas, shut); assert.strictEqual(await lucas.locator(F).count(), 0, 'comentários travados: sem a opção');

  // Sem internet: avisa o erro e a opção continua lá
  await lucas.keyboard.press('Escape'); await menu(lucas, id); await lucas.context().setOffline(true); await lucas.click(F); await lucas.waitForTimeout(700); await lucas.context().setOffline(false);
  await lucas.click(F); await lucas.waitForSelector('text=O sino avisa quando alguém comentar');

  const so = await open('sofia@exemplo.com', { viewport: { width: 320, height: 568 }, colorScheme: 'dark' }); await menu(so, id); assert.strictEqual(await so.locator(F).count(), 0, 'a própria publicação já avisa');
  const an = await open('ana@exemplo.com', { viewport: { width: 320, height: 568 }, colorScheme: 'dark' }); await menu(an, id); await shot(an, '5-escuro-320');
  assert.ok(await an.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  // Banco ainda sem a novidade: a opção não aparece
  await an.route('**/__rpc/**', async r => { const x = await r.fetch(), t = (await x.text()).replace(/"following":(true|false),?/g, ''); await r.fulfill({ response: x, body: t }); });
  await an.keyboard.press('Escape'); await menu(an, shut); await an.keyboard.press('Escape'); await menu(an, id); assert.strictEqual(await an.locator(F).count(), 0);
  assert.deepStrictEqual(errors, []); console.log('ok: acompanhar'); await browser.close(); await db.end();
})().catch(e => { console.error(e); process.exit(1); });
