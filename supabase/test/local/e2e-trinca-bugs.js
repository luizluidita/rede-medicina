'use strict';
// Falhas do Plantão de Três achadas na caça de 28/12 (noite) que não podem voltar: girar o aparelho ao abrir, guarda-roupa que pulava, peça entre duas casas,
// conta do dono na volta 9 e no portal, missão impossível, partida perdida que continuava, resposta sem retorno, duas abas e jogada desfeita que somava.
// Uso: com o banco local pronto e o servidor no ar, node supabase/test/local/e2e-trinca-bugs.js [pasta dos prints]
const assert = require('node:assert'), fs = require('node:fs'), path = require('node:path'), { chromium } = require('playwright');
const URL = process.env.APP_URL || 'http://localhost:8787/', OUT = process.argv[2] || '/tmp/shots-trinca-bugs', errors = [], A = 'return { entry, home, stop,';
const HOOK = `window.TV = { S: () => S, st: () => ({ on, busy, ending, n0, at: S.at, far: S.far, pz: S.pz }), start, won, mapa, toMap, save, ask, newDay, move: () => { const m = moves(g)[0]; play(m[0], m[1]); }, slip: () => { sw(g, 0, 1); slide(0, 1); setTimeout(() => { const d = drop(g, new Set([W + 1]), [], L.k); g = d.g; fall(d.from); }, 175); }, off: () => Math.max(...[...V.values()].map(e => Math.abs(e.x - Math.round(e.x)))) }; `;
async function enter(b, email, dono) {
  const c = await b.newContext({ viewport: { width: 360, height: 740 }, serviceWorkers: 'block', hasTouch: true, isMobile: true, deviceScaleFactor: 2, colorScheme: 'light' }), p = await c.newPage(); p.on('pageerror', e => errors.push(e.stack));
  if (dono) await c.route(/\/giro-dados\.js/, async r => { const x = await r.fetch(); r.fulfill({ response: x, body: (await x.text()) + '\nGIRO_DADOS.owner = () => true;' }); });
  await c.route(/\/trinca\.js/, async r => { const x = await r.fetch(), t = await x.text(); assert.ok(t.includes(A)); r.fulfill({ response: x, body: t.replace(A, HOOK + A) }); });
  await p.goto(URL); await p.click('a.btn.gh[href="#entrar"]'); await p.fill('#email', email); await p.fill('#senha', 'demo1234'); await p.click('#lgBtn'); await p.waitForSelector('#feedL .post:not(.sk)'); await p.goto(URL + '#trinca'); await p.waitForSelector('#s-trinca.mapa [data-tv="play"]'); return p;
}
const star = n => Object.fromEntries(Array.from({ length: n }, (_, i) => [i + 1, 1])), tap = (p, s) => p.locator(s).first().evaluate(e => e.click()), shot = (p, n) => p.screenshot({ path: path.join(OUT, n + '.png') });
const put = async (p, o) => { await p.evaluate(o => { const k = Object.keys(localStorage).find(x => x.startsWith('m_trinca_')); localStorage.setItem(k, JSON.stringify({ ...JSON.parse(localStorage.getItem(k)), ...o })); }, o); await p.reload(); await p.waitForFunction(() => window.TV && document.querySelector('#s-trinca.mapa')); await p.waitForTimeout(600); };
const calm = p => p.waitForFunction(() => !TV.st().busy, null, { timeout: 40000 }), go = (p, h) => p.evaluate(h => { location.hash = h; }, h), play = async (p, n) => { await p.evaluate(n => TV.start(n), n); await calm(p); };
const T = {
  async girar(b) {
    const p = await enter(b, 'ana@exemplo.com'); for (const h of ['#trinca', '#giro', '#caso', '#trinca']) { await p.goto('about:blank'); await p.setViewportSize({ width: 360, height: 694 }); await p.goto(URL + '#quizzes'); await p.waitForTimeout(800); await go(p, h); await p.waitForTimeout(60); await p.evaluate(() => innerWidth); await p.setViewportSize({ width: 694, height: 320 }); await p.waitForTimeout(1300); const [s, w] = await p.evaluate(() => [visualViewport.scale, document.documentElement.scrollWidth - innerWidth]); assert.ok(Math.abs(s - 1) < .005 && w <= 0, `página ampliada: ${s} ${w}`); } await shot(p, 'girar');
  },
  async roupa(b) {
    const p = await enter(b, 'bruno@exemplo.com'); await put(p, { far: 192, at: 180, star: star(192), pz: 8 }); await tap(p, '#tvMn'); await tap(p, '[data-tv="roupas"]'); await p.waitForTimeout(400); await p.evaluate(() => { document.querySelector('#tvV').scrollTop = 300; }); const y = await p.evaluate(() => document.querySelector('#tvV').scrollTop); assert.ok(y > 100); await tap(p, '.tv-rp [data-w="7"]'); await p.waitForTimeout(200); assert.equal(await p.evaluate(() => document.querySelector('#tvV').scrollTop), y); await shot(p, 'roupa');
  },
  // Peça trocada para o lado e que cai no mesmo lance: sair no meio do deslize não a deixa entre duas casas
  async peca(b) {
    const p = await enter(b, 'ana@exemplo.com'); await play(p, 1); await p.evaluate(() => { TV.slip(); setTimeout(() => { location.hash = '#quizzes'; }, 60); }); await p.waitForTimeout(1000); await go(p, '#trinca'); await p.waitForTimeout(2500); assert.equal(await p.evaluate(() => TV.off()), 0, 'peça fora da casa');
  },
  async desfeita(b) {
    const p = await enter(b, 'bruno@exemplo.com'); await play(p, 1); const S = () => p.evaluate(() => JSON.stringify([TV.S().st, TV.S().mi, TV.S().gift])), a = await S(); await p.evaluate(() => { TV.move(); }); await p.waitForFunction(a => JSON.stringify([TV.S().st, TV.S().mi, TV.S().gift]) !== a, a); await p.evaluate(() => TV.toMap()); assert.equal(await S(), a, 'jogada desfeita não soma');
    await tap(p, '#tvK [data-tv="play"]'); await calm(p); await p.evaluate(() => TV.move()); await calm(p); assert.notEqual(await S(), a, 'jogada feita soma');
  },
  async perdeu(b) {
    const p = await enter(b, 'ana@exemplo.com'); await play(p, 3); let hold = true, n = 0; await p.route(/trinca|rpc/, async r => { if (!/answer/.test(r.request().url() + (r.request().postData() || ''))) return r.fallback(); n++; if (hold) return; return r.fallback(); });
    await p.evaluate(() => { TV.ask(); }); await p.waitForSelector('.tv-op', { timeout: 15000 }); await p.waitForTimeout(700); await tap(p, '.tv-op'); await p.waitForTimeout(400);
    if (n) { await p.waitForSelector('#tvQe:not([hidden])', { timeout: 12000 }); assert.match(await p.textContent('#tvQe'), /lenta/); await shot(p, 'sem-retorno'); hold = false; await tap(p, '.tv-op'); } else console.log('aviso: pergunta do aparelho, sem servidor');
    await p.waitForSelector('[data-tv="back"],[data-tv="over"]', { timeout: 10000 });
    for (let i = 0; i < 8 && !await p.locator('[data-tv="over"]').count(); i++) { await tap(p, '[data-tv="back"]'); await p.waitForTimeout(400); await calm(p).catch(() => {}); await play(p, 3); await p.evaluate(() => { TV.ask(); }); await p.waitForSelector('.tv-op', { timeout: 15000 }); await p.waitForTimeout(700); await p.locator('.tv-op').nth(i % 4).evaluate(e => e.click()); await p.waitForSelector('[data-tv="back"],[data-tv="over"]', { timeout: 10000 }); }
    assert.ok(await p.locator('[data-tv="over"]').count()); await tap(p, '#tvMap'); await p.waitForTimeout(500); assert.equal(await p.textContent('#tvK [data-tv="play"]'), 'Jogar', 'fase perdida recomeça');
  },
  async abas(b) {
    const p = await enter(b, 'ana@exemplo.com'), q = await p.context().newPage(); await q.goto(URL + '#trinca'); await q.waitForSelector('#s-trinca.mapa [data-tv="play"]'); await q.waitForTimeout(500);
    await play(p, 1); await p.evaluate(() => TV.move()); await calm(p); const g = await p.evaluate(() => TV.S().game.pts); assert.ok(g > 0); await q.waitForTimeout(300); assert.equal(await q.textContent('#tvK [data-tv="play"]'), 'Continuar'); await tap(q, '#tvMn'); await q.waitForTimeout(300);
    const o = await p.evaluate(() => JSON.parse(localStorage.getItem(Object.keys(localStorage).find(x => x.startsWith('m_trinca_'))))); assert.equal(o.game && o.game.pts, g, 'a outra aba não apaga a partida'); assert.ok(o.mi.join() === await p.evaluate(() => TV.S().mi.join()));
  },
  async missoes(b) {
    const p = await enter(b, 'bruno@exemplo.com'), all = o => p.evaluate(o => { const D = Date, t = new Set(); Object.assign(TV.S(), o); for (let i = 0; i < 16; i++) { const n = new D(D.now() + i * 864e5); window.Date = class extends D { constructor(...a) { super(...(a.length ? a : [n])); } }; TV.newDay(); document.querySelector('#tvMn').click(); document.querySelectorAll('.tv-ms li span:first-child').forEach(e => t.add(e.textContent)); } window.Date = D; return [...t].join('|'); }, o);
    const a = await all({ far: 2, at: 3, star: star(2) }); assert.ok(/Corpo/.test(a) && /cartas novas/.test(a) && !/Digest|Esquel|Sangue/.test(a), a); const c = await all({ far: 30, at: 31, star: star(30) }); assert.ok(/3 caixas surpresa/.test(c) && !/cartas novas/.test(c), c); await shot(p, 'missoes');
  },
  async dono(b) {
    const p = await enter(b, 'ana@exemplo.com', true); await put(p, { far: 4, at: 194, star: { ...star(4), ...Object.fromEntries(Array.from({ length: 193 }, (_, i) => [i + 1, i < 4 || i > 23 ? 1 : 0]).filter(x => x[1])) } }); assert.equal((await p.evaluate(() => TV.st())).at, 194, 'volta 9 guardada'); await shot(p, 'dono-volta-9');
    await put(p, { far: 4, star: { 1: 1, 2: 1, 3: 1, 4: 1, 6: 1, 7: 1 }, at: 5 }); await play(p, 5); await p.evaluate(() => { TV.won(); }); await p.waitForTimeout(100); assert.equal((await p.evaluate(() => TV.st())).far, 7, 'fases fora de ordem contam');
    await play(p, 48); await p.evaluate(() => { TV.won(); }); await p.waitForSelector('.tv-win.pronto [data-tv="next"], .tv-win.sai [data-tv="next"]', { timeout: 40000 }); await tap(p, '[data-tv="next"]'); await p.waitForTimeout(1800); await p.reload(); await p.waitForFunction(() => /Volta 2!/.test(document.querySelector('#tvV').textContent), null, { timeout: 8000 }); await p.waitForSelector('.tv-win.pronto', { timeout: 60000 }); assert.match(await p.textContent('#tvV'), /chegou ao fim da volta 2/); await shot(p, 'dono-portal'); await tap(p, '[data-tv="segue"]'); await p.waitForTimeout(600); assert.equal((await p.evaluate(() => TV.st())).at, 49);
  }
};
(async () => {
  fs.mkdirSync(OUT, { recursive: true }); const b = await chromium.launch(), bad = []; const L = Object.keys(T).filter(k => !process.argv[3] || process.argv[3].split(',').includes(k));
  for (let i = 0; i < L.length; i += 3) { await Promise.all(L.slice(i, i + 3).map(k => T[k](b).catch(e => { bad.push(k); console.error('FALHOU ' + k + ': ' + String(e.message).slice(0, 400)); }))); for (const c of b.contexts()) await c.close(); // tela aberta continua animando e deixa as próximas lentas
  }
  await b.close(); assert.deepEqual(bad, []); assert.deepEqual(errors, []); console.log('Caça de 28/12 (noite): tudo certo. Prints em ' + OUT);
})().catch(e => { console.error(e.message); process.exit(1); });
