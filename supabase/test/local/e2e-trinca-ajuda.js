'use strict';
// A resposta certa ajuda no tabuleiro: dá 6 jogadas e resolve metade do que falta; com 1 faltando, vence a fase.
// Uso: com o banco local pronto e o servidor no ar, node supabase/test/local/e2e-trinca-ajuda.js [pasta dos prints]
const assert = require('node:assert'), fs = require('node:fs'), path = require('node:path'), { chromium } = require('playwright');
const URL = process.env.APP_URL || 'http://localhost:8787/', OUT = process.argv[2] || '/tmp/shots-trinca-ajuda', errors = [];
const A = 'return { entry, home, stop,', HOOK = `window.TV = { st: () => ({ busy, left, n0, got, saved, owe, mode: L && L.m, need: L && L.need, tally: [...tally], want: [...want], walls: walls(), pat: g ? g.filter(q => q.p).length : 0, ok: !!g && g.every((q, i) => q.x === 1 || V.has(q.id)) && V.size === g.filter(q => q.x !== 1).length }), jump: n => { S.far = Math.max(S.far, n - 1); start(n); }, one: () => { let k = 0; g.forEach(q => { if (q.l && k++) q.l = 0; }); place(); hud(); }, end: () => { left = 0; ask(); }, tips }; `;
async function enter(b, reducedMotion) {
  const c = await b.newContext({ viewport: { width: 360, height: 740 }, serviceWorkers: 'block', hasTouch: true, isMobile: true, deviceScaleFactor: 2, reducedMotion }), p = await c.newPage(); p.on('pageerror', e => errors.push(e.stack));
  await c.route(/\/trinca\.js/, async r => { const x = await r.fetch(), t = await x.text(); assert.ok(t.includes(A)); r.fulfill({ response: x, body: t.replace(A, HOOK + A) }); });
  await c.route(/__rpc\/trinca_ask/, r => r.fulfill({ json: { data: { text: 'Pergunta de teste', subject: 'Teste', options: ['A', 'B', 'C', 'D'] }, error: null } }));
  await c.route(/__rpc\/trinca_answer/, r => r.fulfill({ json: { data: { right: 0, explain: '' }, error: null } }));
  await p.goto(URL); await p.click('a.btn.gh[href="#entrar"]'); await p.fill('#email', 'ana@exemplo.com'); await p.fill('#senha', 'demo1234'); await p.click('#lgBtn'); await p.waitForSelector('#feedL .post:not(.sk)');
  await p.goto(URL + '#trinca'); await p.click('[data-tv="play"]'); await p.waitForFunction(() => !TV.st().busy); return p;
}
const st = p => p.evaluate(() => TV.st()), free = p => p.waitForFunction(() => !TV.st().busy, null, { timeout: 30000 }), shot = (p, n) => p.screenshot({ path: path.join(OUT, n + '.png') });
const jump = async (p, n) => { await p.evaluate(k => TV.jump(k), n); await free(p); };
const right = async p => { await p.evaluate(() => TV.end()); await p.waitForSelector('.tv-op', { timeout: 15000 }); await p.waitForTimeout(600); const ask = await p.textContent('.tv-hp'); await p.click('.tv-op[data-o="0"]'); await p.waitForSelector('[data-tv="back"]'); return ask; };
const heal = async p => { const ask = await right(p); await p.click('[data-tv="back"]'); await p.waitForTimeout(200); await free(p); return ask; };
(async () => {
  fs.mkdirSync(OUT, { recursive: true }); const b = await chromium.launch(), half = n => Math.ceil(n / 2);
  await Promise.all([
    (async () => { // peças presas no muco
      const p = await enter(b); await jump(p, 7); let a = await st(p); assert.equal(a.walls, a.need); await p.evaluate(() => TV.end()); await p.waitForSelector('.tv-op'); await p.waitForTimeout(600); await shot(p, '1-pergunta'); await p.click('.tv-op[data-o="0"]'); await p.waitForSelector('[data-tv="back"]'); await shot(p, '2-acertou'); assert.equal((await st(p)).owe, 1);
      // fechou o app antes de voltar ao jogo: a ajuda ainda vale
      await p.reload(); await p.waitForSelector('#s-trinca.mapa [data-tv="play"]'); await p.click('[data-tv="play"]'); await p.waitForTimeout(900); await shot(p, '3-ajudando'); await free(p); let z = await st(p); assert.ok(z.walls <= a.walls - half(a.walls) && z.walls > 0, 'metade solta: ' + JSON.stringify(z)); assert.equal(z.left, 6); assert.equal(z.owe, 0); assert.ok(z.ok); await shot(p, '4-depois');
      await p.evaluate(() => { TV.one(); TV.tips(); }); await p.waitForTimeout(4300); assert.match(await p.textContent('#tvY'), /Falta 1 peça presa/); await shot(p, '5-dica');
      const ask = await right(p); assert.match(ask, /Falta 1 peça presa\. Acerte e vença a fase!/); await p.click('[data-tv="back"]'); await p.waitForSelector('.tv-win', { timeout: 15000 }); await p.waitForTimeout(1500); await shot(p, '6-venceu');
    })(),
    (async () => { // placas de gordura e pacientes
      const p = await enter(b); await jump(p, 3); let a = await st(p); await heal(p); let z = await st(p); assert.ok(z.walls <= a.walls - half(a.walls), 'placas'); assert.ok(z.ok, 'tela igual ao tabuleiro');
      await jump(p, 12); a = await st(p); assert.equal(a.pat, 3); await shot(p, '7-pacientes'); await heal(p); z = await st(p); assert.ok(z.saved >= 2 && z.pat === 3 - z.saved && z.ok, 'pacientes: ' + JSON.stringify(z)); await right(p); await p.click('[data-tv="back"]'); await p.waitForSelector('.tv-win', { timeout: 15000 });
    })(),
    (async () => { // juntar e pedido, com menos movimento na tela
      const p = await enter(b, 'reduce'); await jump(p, 5); let a = await st(p); await heal(p); let z = await st(p); assert.ok(z.got >= half(a.need)); assert.equal(z.left, 6);
      await jump(p, 6); a = await st(p); await heal(p); z = await st(p); assert.ok(z.want.every(t => z.tally[t] >= half(a.need)), 'pedido');
      await jump(p, 7); a = await st(p); await heal(p); z = await st(p); assert.ok(z.walls <= a.walls - half(a.walls) && z.ok);
    })()
  ]);
  await b.close(); assert.deepEqual(errors, []); console.log('Resposta certa ajuda: tudo certo. Prints em ' + OUT);
})().catch(e => { console.error(e, errors); process.exit(1); });
