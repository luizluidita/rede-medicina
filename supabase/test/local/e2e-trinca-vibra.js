'use strict';
// Vibração do Plantão de Três: cada peça tem o seu ritmo, a chave do menu desliga tudo e, no iPhone, o botão não aparece.
// Uso: com o banco local pronto e o servidor no ar, node supabase/test/local/e2e-trinca-vibra.js
const assert = require('node:assert'), { chromium } = require('playwright'), URL = process.env.APP_URL || 'http://localhost:8787/', A = 'return { entry, home, stop,', errors = [];
const HOOK = 'window.TV = { st: () => ({ busy, on }), start, won, buz: BUZ, joga: (s, z) => { const a = g.findIndex((q, i) => i % W < W - 1 && !q.x && !q.l && !g[i + 1].x && !g[i + 1].l && !q.b && !g[i + 1].b && q.t < 5 && g[i + 1].t < 5); g[a].s = s; g[a + 1].s = z; left = 30; place(); VB.length = 0; play(a, a + 1); } }; ';
(async () => {
  const b = await chromium.launch(); const enter = async (email, o = {}) => {
    const c = await b.newContext({ viewport: { width: 360, height: 740 }, serviceWorkers: 'block', hasTouch: true, isMobile: true, ...o }), p = await c.newPage(); p.on('pageerror', e => errors.push(e.stack));
    await c.addInitScript(() => { window.VB = []; Object.defineProperty(Navigator.prototype, 'vibrate', { configurable: true, value: x => { window.VB.push(JSON.stringify([].concat(x))); return true; } }); });
    await c.route(/\/trinca\.js/, async r => { const x = await r.fetch(), t = await x.text(); assert.ok(t.includes(A)); r.fulfill({ response: x, body: t.replace(A, HOOK + A) }); });
    await p.goto(URL); await p.click('a.btn.gh[href="#entrar"]'); await p.fill('#email', email); await p.fill('#senha', 'demo1234'); await p.click('#lgBtn'); await p.waitForSelector('#feedL .post:not(.sk)'); await p.goto(URL + '#trinca'); await p.waitForSelector('[data-tv="play"]'); return p;
  };
  await Promise.all([(async () => {
    const p = await enter('ana@exemplo.com'), free = () => p.waitForFunction(() => !TV.st().busy), felt = k => p.evaluate(n => VB.includes(JSON.stringify(TV.buz[n])), k);
    for (const [a, z, k] of [[2, 0, 'coringa'], [3, 3, 'dupla'], [1, 5, 'dupla']]) { await p.evaluate(() => TV.start(8)); await free(); await p.evaluate(([x, y]) => TV.joga(x, y), [a, z]); await p.waitForFunction(k => VB.includes(JSON.stringify(TV.buz[k])), k, { timeout: 8000 }).catch(async () => assert.fail(k + ' ' + await p.evaluate(() => VB.join(' ')))); }
    await p.evaluate(() => TV.start(1)); await free(); await p.evaluate(() => { VB.length = 0; TV.won(); }); await p.waitForSelector('.tv-win'); assert.ok(await felt('ganhou'), 'vitória'); await p.waitForFunction(() => VB.includes(JSON.stringify(TV.buz.festa)), null, { timeout: 20000 });
    await p.reload(); await p.waitForSelector('[data-tv="play"]'); await p.click('#tvMn'); const t = p.locator('[data-tv="vibra"]'); assert.equal(await t.textContent(), 'Vibração: ligada'); await t.click(); assert.equal(await t.textContent(), 'Vibração: desligada'); assert.equal(await t.getAttribute('aria-checked'), 'false');
    await p.click('[data-tv="fecha"]'); await p.evaluate(() => { VB.length = 0; TV.start(1); }); await free(); await p.evaluate(() => TV.won()); await p.waitForTimeout(1500); assert.deepEqual(await p.evaluate(() => VB), [], 'desligada não vibra');
  })(), (async () => {
    const p = await enter('bruno@exemplo.com', { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_5 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1' }); await p.click('#tvMn'); await p.waitForSelector('[data-tv="fecha"]'); assert.equal(await p.locator('[data-tv="vibra"]').count(), 0);
  })()]);
  await b.close(); assert.deepEqual(errors, []); console.log('Vibração: tudo certo.');
})().catch(e => { console.error(e, errors); process.exit(1); });
