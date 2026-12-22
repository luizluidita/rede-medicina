'use strict';
// Aparência: automático, claro e escuro, guardado no aparelho.
// Uso: com o servidor local no ar (npm run dev), node supabase/test/local/e2e-tema.js [pasta dos prints]
const assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
const { chromium } = require('playwright');
const URL = process.env.APP_URL || 'http://localhost:8787/', OUT = process.argv[2] || '/tmp/shots-tema';
const LIGHT = 'rgb(244, 238, 252)', DARK = 'rgb(20, 12, 31)', errors = [];
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch(), ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, serviceWorkers: 'block', hasTouch: true, isMobile: true, colorScheme: 'dark' });
  const pg = await ctx.newPage(); pg.on('pageerror', e => errors.push(e.message));
  const is = c => pg.waitForFunction(x => getComputedStyle(document.querySelector('.app')).backgroundColor === x, c);
  const shot = async n => { await pg.waitForTimeout(400); await pg.screenshot({ path: path.join(OUT, n + '.png') }); };
  await pg.goto(URL); await is(DARK); await pg.click('a.btn.gh[href="#entrar"]'); await pg.fill('#email', 'diego@exemplo.com'); await pg.fill('#senha', 'demo1234'); await pg.click('#lgBtn'); await pg.waitForSelector('#feedL .post:not(.sk)');
  await pg.goto(URL + '#ajustes'); await pg.waitForSelector('[data-a="tema"][data-k="auto"][aria-pressed="true"]'); await shot('1-escuro');
  await pg.click('[data-a="tema"][data-k="light"]'); await is(LIGHT); assert.strictEqual(await pg.locator('[data-a="tema"].on').count(), 1); await shot('2-claro');
  await pg.reload(); await is(LIGHT); await pg.waitForSelector('[data-a="tema"][data-k="light"].on'); await pg.goto(URL + 'termos.html'); await is(LIGHT); // continua depois de recarregar e nos Termos
  await pg.emulateMedia({ colorScheme: 'light' }); await pg.goto(URL + '#ajustes'); await pg.click('[data-a="tema"][data-k="dark"]'); await is(DARK);
  await pg.click('[data-a="tema"][data-k="auto"]'); await is(LIGHT); await pg.emulateMedia({ colorScheme: 'dark' }); await is(DARK); // automático acompanha o celular na hora
  await pg.setViewportSize({ width: 320, height: 640 }); assert.ok(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.tema button')].every(b => b.scrollWidth <= b.clientWidth))); await shot('3-320');
  await browser.close(); assert.deepStrictEqual(errors, []); console.log('ok');
})().catch(e => { console.error(e, errors); process.exit(1); });
