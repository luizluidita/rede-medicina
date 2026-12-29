'use strict';
// Volta completa no mapa: chegada no fim do caminho, prêmio (roupa da Boneca), guarda-roupa e a volta seguinte.
// Uso: com o banco local pronto e o servidor no ar, node supabase/test/local/e2e-trinca-volta.js [pasta dos prints]
const assert = require('node:assert'), fs = require('node:fs'), path = require('node:path'), { chromium } = require('playwright');
const URL = process.env.APP_URL || 'http://localhost:8787/', OUT = process.argv[2] || '/tmp/shots-trinca-volta', errors = [], A = 'return { entry, home, stop,';
const HOOK = `window.TV = { st: () => ({ on, busy, ending, at: S.at, far: S.far, pz: S.pz, wr: { ...S.wr }, mv: !!M && M.moving(), m: M && M.st() }), set: o => { Object.assign(S, o); save(); }, start, mapa, won }; `;
async function enter(b, email, { dono, ...o } = {}) {
  const c = await b.newContext({ viewport: { width: 360, height: 740 }, serviceWorkers: 'block', hasTouch: true, isMobile: true, deviceScaleFactor: 2, ...o }), p = await c.newPage(); p.on('pageerror', e => errors.push(e.stack));
  if (dono) await c.route(/\/giro-dados\.js/, async r => { const x = await r.fetch(); r.fulfill({ response: x, body: (await x.text()) + '\nGIRO_DADOS.owner = () => true;' }); });
  await c.route(/\/trinca\.js/, async r => { const x = await r.fetch(), t = await x.text(); assert.ok(t.includes(A)); r.fulfill({ response: x, body: t.replace(A, HOOK + A) }); });
  await p.goto(URL); await p.click('a.btn.gh[href="#entrar"]'); await p.fill('#email', email); await p.fill('#senha', 'demo1234'); await p.click('#lgBtn'); await p.waitForSelector('#feedL .post:not(.sk)'); await p.goto(URL + '#trinca'); await p.waitForSelector('[data-tv="play"]'); return p;
}
const st = p => p.evaluate(() => TV.st()), shot = (p, n) => p.screenshot({ path: path.join(OUT, n + '.png') }), set = (p, o) => p.evaluate(a => { TV.set(a); TV.mapa(); }, o);
const star = n => Object.fromEntries(Array.from({ length: n }, (_, i) => [i + 1, 1 + i % 3]));
const winLast = async (p, n) => { await p.evaluate(k => TV.start(k), n); await p.waitForFunction(() => !TV.st().busy); await p.evaluate(() => { TV.won(); }); await p.waitForSelector('.tv-win.pronto [data-tv="next"], .tv-win.sai [data-tv="next"]', { timeout: 30000 }); };
(async () => {
  fs.mkdirSync(OUT, { recursive: true }); const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  await Promise.all([
    (async () => {
      const p = await enter(b, 'ana@exemplo.com'); assert.match(await p.textContent('.tv-pz'), /faltam 24 fases/); await p.waitForTimeout(900); await shot(p, '1-comeco');
      await set(p, { far: 23, at: 24, star: star(23) }); assert.match(await p.textContent('.tv-pz'), /falta 1 fase/); await p.waitForTimeout(2200); await shot(p, '2-chegada-perto');
      await winLast(p, 24); await shot(p, '3-venceu-a-24'); assert.equal(await p.textContent('[data-tv="next"]'), 'Ir até a chegada'); await p.click('[data-tv="next"]'); await p.waitForFunction(() => TV.st().mv); await p.touchscreen.tap(180, 200); await p.waitForTimeout(700); await shot(p, '4-andando'); assert.equal((await st(p)).ending, true);
      await p.waitForFunction(() => /Volta 1!/.test(document.querySelector('#tvV').textContent), null, { timeout: 15000 }); await p.waitForTimeout(1500); await shot(p, '5-premio'); await p.waitForSelector('.tv-win.pronto', { timeout: 30000 }); await shot(p, '6-premio-fala'); let s = await st(p); assert.deepEqual([s.pz, s.wr, s.at, s.far], [1, { cp: 0 }, 25, 24]);
      await p.click('[data-tv="segue"]'); await p.waitForTimeout(1500); await shot(p, '7-volta-2'); assert.match(await p.textContent('.tv-pz'), /Volta 2: faltam 24 fases/); assert.match(await p.textContent('.tv-kb'), /^\s*1\s*Meningite/); assert.match(await p.textContent('.tv-kb'), /Volta 2 · /, 'a numeração recomeça e diz a volta');
      await p.locator('[data-tv="antes"]').evaluate(e => e.click()); await p.waitForTimeout(1300); assert.equal((await st(p)).at, 24, 'dá para rever a volta 1'); await shot(p, '8-volta-1-de-novo'); await p.locator('[data-tv="depois"]').evaluate(e => e.click()); await p.waitForTimeout(1300); assert.equal((await st(p)).at, 25);
      await p.click('.tv-pz'); await p.waitForSelector('.tv-rp'); await p.waitForTimeout(400); assert.equal(await p.locator('.tv-rp button:disabled').count(), 7); await shot(p, '9-roupas'); await p.click('.tv-rp [data-w="0"]'); assert.deepEqual((await st(p)).wr, {}); await p.click('.tv-rp [data-w="0"]'); assert.deepEqual((await st(p)).wr, { cp: 0 }); await p.click('#tvV [data-tv="fecha"]');
      await p.reload(); await p.waitForSelector('[data-tv="play"]'); s = await st(p); assert.deepEqual([s.pz, s.wr], [1, { cp: 0 }]);
      await set(p, { far: 47, at: 47, star: star(47) }); await p.locator('[data-tv="depois"]').evaluate(e => e.click()); await p.waitForTimeout(550); await shot(p, '10-andando-de-capa');
    })(),
    (async () => { // fechou o app antes do prêmio: ele aparece ao voltar; com menos movimento na tela
      const p = await enter(b, 'bruno@exemplo.com', { reducedMotion: 'reduce', viewport: { width: 320, height: 568 } }); await set(p, { far: 23, at: 24, star: star(23) }); await winLast(p, 24); await p.reload(); await p.waitForSelector('[data-tv="segue"]'); await p.waitForTimeout(300); await shot(p, 'b1-premio-ao-voltar'); assert.equal((await st(p)).pz, 1); await p.click('[data-tv="segue"]'); await p.waitForTimeout(500); assert.equal((await st(p)).at, 25); await shot(p, 'b2-tela-pequena'); assert.equal(await p.locator('#tvV:not([hidden])').count(), 0);
      await set(p, { far: 192, at: 192, pz: 8, star: star(192), wr: { cp: 6, ht: 5, ct: 7 } }); await p.waitForTimeout(300); assert.equal(await p.locator('.tv-pz').count(), 0); await shot(p, 'b3-todos');
      await p.setViewportSize({ width: 740, height: 360 }); await set(p, { far: 23, at: 24, pz: 0, wr: {} }); await p.waitForTimeout(500); await shot(p, 'b4-deitado');
    })()
  ]);
  { // conta do dono do app: todas as roupas e fases, sem contar como vencidas
    const p = await enter(b, 'ana@exemplo.com', { dono: true }); await set(p, { far: 3, at: 4, star: star(3) }); await p.click('.tv-pz'); await p.waitForSelector('.tv-rp'); assert.equal(await p.locator('.tv-rp button:disabled').count(), 0); for (const w of [6, 5, 7]) await p.click(`.tv-rp [data-w="${w}"]`); await p.waitForTimeout(300); await shot(p, 'c1-dono'); await p.click('#tvV [data-tv="fecha"]'); await p.waitForTimeout(500); await shot(p, 'c2-dono-mapa'); const s = await st(p); assert.deepEqual([s.far, s.pz, s.wr], [3, 0, { cp: 6, ht: 5, ct: 7 }]);
    await p.locator('[data-tv="depois"]').evaluate(e => e.click()); await p.waitForFunction(() => TV.st().at === 5 && !TV.st().mv); await p.click('#tvMn'); await p.waitForTimeout(300); await shot(p, 'c3-dono-menu'); await p.click('[data-tv="volta"][data-w="1"]'); await p.waitForTimeout(1500); await shot(p, 'c4-dono-volta-2'); assert.equal((await st(p)).at, 25); assert.match(await p.textContent('.tv-kb'), /Meningite/);
    await set(p, { at: 100 }); assert.match(await p.textContent('.tv-kb'), /^\s*4\s*\S/); assert.match(await p.textContent('.tv-kb'), /Volta 5 · Salve/); await p.waitForTimeout(700); await shot(p, 'c5-volta-5'); await p.click('[data-tv="play"]'); await p.waitForTimeout(500); await shot(p, 'c6-volta-5-comeco'); assert.match(await p.textContent('#tvI'), /Volta 5 · Fase 4/); assert.match(await p.textContent('#tvS'), /^Fase 4 · /); await p.waitForFunction(() => !TV.st().busy); await p.evaluate(() => TV.mapa()); await p.click('#tvMn'); assert.match(await p.textContent('.tv-sc'), /0 de 24fases da volta 5/); await shot(p, 'c7-menu'); await p.click('#tvV [data-tv="fecha"]');
    await winLast(p, 48); await p.click('[data-tv="next"]'); await p.waitForFunction(() => /Volta 2!/.test(document.querySelector('#tvV').textContent), null, { timeout: 15000 }); const z = await st(p); assert.deepEqual([z.far, z.pz], [3, 0], 'abrir fases não conta como vencidas'); await p.click('[data-tv="segue"]'); await p.waitForTimeout(900); assert.equal((await st(p)).at, 49);
  }
  await b.close(); assert.deepEqual(errors, []); console.log('Volta e prêmio: tudo certo. Prints em ' + OUT);
})().catch(e => { console.error(e, errors); process.exit(1); });
