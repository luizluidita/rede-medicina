'use strict';
// A Boneca precisa ter cor em todas as telas: os degradês (id gb-*, gl-*, gr-*) não podem existir repetidos numa tela escondida, senão o navegador usa o escondido e pinta nada.
// Uso: com o servidor local no ar, node supabase/test/local/e2e-boneca-cor.js [pasta dos prints]
const assert = require('node:assert'), fs = require('node:fs'), path = require('node:path'), { chromium } = require('playwright');
const URL = process.env.APP_URL || 'http://localhost:8787/', OUT = process.argv[2] || '/tmp/shots-boneca-cor';
(async () => {
  fs.mkdirSync(OUT, { recursive: true }); const b = await chromium.launch(), c = await b.newContext({ viewport: { width: 360, height: 694 }, serviceWorkers: 'block', hasTouch: true, isMobile: true, deviceScaleFactor: 2 }), p = await c.newPage(), errors = []; p.setDefaultTimeout(9000); p.on('pageerror', e => errors.push(e.stack));
  await p.goto(URL); await p.click('a.btn.gh[href="#entrar"]'); await p.fill('#email', 'ana@exemplo.com'); await p.fill('#senha', 'demo1234'); await p.click('#lgBtn'); await p.waitForSelector('#feedL .post:not(.sk)');
  // ids usados na tela cujo primeiro dono está dentro de algo escondido
  const lost = () => p.evaluate(() => { const o = new Set(); for (const e of document.querySelectorAll('svg *')) { if (!e.getClientRects().length) continue; for (const a of ['fill', 'stroke', 'clip-path']) { const m = /url\(["']?#([^"')]+)/.exec(e.getAttribute(a) || ''); if (!m) continue; const d = document.getElementById(m[1]); if (!d) { o.add(m[1] + ' não existe'); continue; } for (let q = d; q; q = q.parentElement) if (getComputedStyle(q).display === 'none') { o.add(m[1] + ' escondido em #' + ((d.closest('section') || {}).id || '?')); break; } } } return [...o]; });
  const bad = {};
  for (const [h, s] of [['#quizzes', '.gi-e'], ['#giro', '#giPl .gi-gd svg'], ['#trinca', '#s-trinca.mapa'], ['#ronda', '#s-ronda:not([hidden])'], ['#giro', '#giPl .gi-gd svg']]) { await p.evaluate(x => { location.hash = x; }, h); await p.waitForSelector(s); await p.waitForTimeout(900); await p.screenshot({ path: path.join(OUT, h.slice(1) + '.png') }); const l = await lost(); if (l.length) bad[h] = l; }
  await b.close(); assert.deepEqual(bad, {}); assert.deepEqual(errors, []); console.log('ok: a Boneca tem cor em todas as telas');
})().catch(e => { console.error(e.message || e); process.exit(1); });
