'use strict';
// Ronda Vital dentro do app: cartão em Estudar, partida, pergunta do servidor certa e errada, sem internet, sair e voltar, progresso por conta.
// Uso: com stubs, schema, demo, jogo e trinca no banco local, algumas perguntas ativas e o servidor no ar: node supabase/test/local/e2e-ronda.js [pasta dos prints]
const assert = require('node:assert'), fs = require('node:fs'); const { chromium } = require('playwright');
const URL = process.env.APP_URL || 'http://localhost:8787/', OUT = process.argv[2] || '/tmp/shots-ronda', errors = [];
(async () => {
  fs.mkdirSync(OUT, { recursive: true }); const b = await chromium.launch(), c = await b.newContext({ viewport: { width: 360, height: 694 }, serviceWorkers: 'block', hasTouch: true, isMobile: true, deviceScaleFactor: 2 }), p = await c.newPage(); p.setDefaultTimeout(10000); p.on('pageerror', e => errors.push(e.stack));
  const st = () => p.evaluate(() => { const G = RO.dev.G; return { st: G.st, pts: G.pts, vidas: G.vidas, nivel: G.nivel }; }), anda = s => p.evaluate(s => { for (let i = 0; i < s * 60; i++) RO.dev.step(1 / 60); RO.dev.quadro(1 / 60); }, s);
  const vence = () => p.evaluate(() => { const G = RO.dev.G; G.manual = true; G.st = 'play'; G.p.x = 6; G.p.y = 16; G.p.dx = G.p.dy = G.p.t = 0; G.v.forEach(v => { v.solta = 1e9; }); const x = RO.dev.open(5, 16) ? 5 : 7; G.food = new Set([16 * 14 + x]); G.quer = [x - 6, 0]; for (let i = 0; i < 200; i++) RO.dev.step(1 / 60); });
  await c.route(/\/app\.js/, async r => { const x = await r.fetch(); r.fulfill({ response: x, body: (await x.text()).replace('const RO = ', 'const RO = window.RO = ') }); });
  await p.goto(URL); await p.click('a.btn.gh[href="#entrar"]'); await p.fill('#email', 'ana@exemplo.com'); await p.fill('#senha', 'demo1234'); await p.click('#lgBtn'); await p.waitForSelector('#feedL .post:not(.sk)');
  await p.evaluate(() => { location.hash = '#quizzes'; }); await p.waitForSelector('.ro-e svg'); await p.locator('.ro-e').scrollIntoViewIfNeeded(); await p.waitForTimeout(500); await p.screenshot({ path: OUT + '/estudar.png' });
  await p.tap('.ro-e'); await p.waitForFunction(() => RO.dev.arte); await p.waitForTimeout(600); await p.screenshot({ path: OUT + '/inicio.png' }); assert.equal(await p.locator('.ro-f:not(:disabled)').count(), 1, 'só a fase 1 aberta');
  await p.tap('#roJ'); assert.equal(await p.evaluate(() => window.M_RONDA_ON()), true); await vence(); await p.waitForSelector('.ro-op'); assert.match(await p.textContent('#roX h2'), /Pergunta de teste/); assert.equal(await p.locator('.ro-op').count(), 4); await p.screenshot({ path: OUT + '/pergunta.png' });
  await p.locator('.ro-op', { hasText: 'certa' }).first().tap(); await p.waitForSelector('.ro-tag.ok'); assert.equal((await st()).pts, 510); await p.tap('#roX .ro-go'); assert.equal((await st()).nivel, 1);
  await vence(); await p.waitForSelector('.ro-op'); const q = await p.textContent('#roX h2'); await p.locator('.ro-op', { hasText: 'errada 1' }).tap(); await p.waitForSelector('.ro-tag.no'); await p.tap('#roX .ro-go');
  await vence(); await p.waitForSelector('.ro-op'); assert.equal(await p.textContent('#roX h2'), q, 'a errada volta'); await p.locator('.ro-op', { hasText: /^.certa$/ }).tap(); await p.waitForSelector('.ro-tag.ok'); await p.tap('#roX .ro-go'); assert.equal((await st()).nivel, 3);
  // sem internet: pergunta própria
  await p.route('**/*', r => r.request().method() === 'POST' ? r.abort() : r.continue()); await vence(); await p.waitForSelector('.ro-op'); assert.equal(await p.locator('.ro-op').count(), 3, 'pergunta própria'); await p.tap('.ro-op'); await p.waitForSelector('#roX .ro-go'); await p.unroute('**/*'); await p.tap('#roX .ro-go');
  // sair e voltar: a partida espera em pausa
  await anda(3); await p.tap('.ro-hd a'); await p.waitForFunction(() => document.body.dataset.v === 'quizzes'); assert.equal((await st()).st, 'pause'); assert.match(await p.textContent('.ro-e small'), /Fase 5: Ossos/); await p.tap('.ro-e'); await p.waitForTimeout(300); assert.equal((await st()).nivel, 4); await p.tap('#roX .ro-go'); assert.equal((await st()).st, 'ready');
  await p.tap('#roZ'); await p.tap('.ro-lk'); assert.equal((await st()).st, 'home'); assert.equal(await p.locator('.ro-f:not(:disabled)').count(), 5); await p.waitForTimeout(300); await p.screenshot({ path: OUT + '/fases.png' });
  assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth), false); console.log('tudo certo; erros:', errors); await b.close(); if (errors.length) process.exitCode = 1;
})().catch(e => { console.error(e, errors); process.exit(1); });
