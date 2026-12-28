'use strict';
// Giro Vital na conta do dono do app: todas as fases abertas, sem inventar estrelas. Aluno comum continua com as fases em ordem.
// Uso: com o servidor local no ar, node supabase/test/local/e2e-giro-dono.js [pasta dos prints]
const assert = require('node:assert'), fs = require('node:fs'), path = require('node:path'), { chromium } = require('playwright');
const URL = process.env.APP_URL || 'http://localhost:8787/', OUT = process.argv[2] || '/tmp/shots-giro-dono', errors = [], CHECK = 'sum(String(K.me().id)) === OWNER';
async function run(b, dono) {
  const c = await b.newContext({ viewport: { width: 360, height: 694 }, serviceWorkers: 'block', hasTouch: true, isMobile: true, deviceScaleFactor: 2 }), p = await c.newPage(); p.setDefaultTimeout(9000); p.on('pageerror', e => errors.push(e.stack));
  await c.route(/giro\.js/, async r => { const x = await r.fetch(), t = await x.text(); assert.ok(t.includes(CHECK)); r.fulfill({ response: x, body: t.replace(CHECK, String(dono)).replace('const sKey =', 'window.GK = () => sKey(); const sKey =') }); });
  await p.goto(URL); await p.click('a.btn.gh[href="#entrar"]'); await p.fill('#email', 'bruno@exemplo.com'); await p.fill('#senha', 'demo1234'); await p.click('#lgBtn'); await p.waitForSelector('#feedL .post:not(.sk)');
  // Progresso de antes: 2 estrelas na fase 1, que precisam continuar lá
  await p.evaluate(() => localStorage.setItem(window.GK(), JSON.stringify({ st: { 1: 2 }, tips: 2 }))); await p.reload(); await p.waitForSelector('#feedL .post:not(.sk)');
  await p.goto(URL + '#quizzes'); await p.waitForSelector('.gi-e'); await p.click('.gi-e'); await p.waitForSelector('#giPl');
  const open = [], next = async () => { await p.evaluate(() => document.querySelector('[data-gi=lvl][data-d="1"]').click()); await p.waitForTimeout(700); };
  for (let i = 0; i < 4; i++) { open.push(await p.locator('.gi-nd button:not(:disabled)').count()); if (i < 3) await next(); } await p.screenshot({ path: path.join(OUT, dono ? 'dono.png' : 'aluno.png') });
  if (dono) { const g = p.locator('.gi-nd button[data-n="20"]'); await g.evaluate(e => e.click()); await p.waitForFunction(() => document.querySelector('#giV').hidden && !document.querySelector('#giGo').disabled); assert.match(await p.textContent('#giT'), /Fase 5 de 5/); await p.screenshot({ path: path.join(OUT, 'dono-fase-20.png') }); }
  const S = await p.evaluate(() => JSON.parse(localStorage.getItem(Object.keys(localStorage).find(k => k.startsWith('m_giro_'))) || '{}')); await c.close(); return { open, st: S.st || {} };
}
(async () => {
  fs.mkdirSync(OUT, { recursive: true }); const b = await chromium.launch(), [d, a] = await Promise.all([run(b, true), run(b, false)]); await b.close(); console.log(JSON.stringify({ d, a }));
  assert.deepEqual(d.open, [5, 5, 5, 5]); assert.deepEqual([d.st, a.st], [{ 1: 2 }, { 1: 2 }], 'as estrelas ficam como estavam'); assert.deepEqual(a.open, [2, 0, 0, 0], 'aluno comum continua fechado'); assert.deepEqual(errors, []); console.log('ok');
})().catch(e => { console.error(e, errors); process.exit(1); });
