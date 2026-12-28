'use strict';
// Falhas dos jogos achadas em 28/12 que não podem voltar: barra do Giro Vital coberta, dois dedos, prêmio gasto ao recarregar, roupa da outra conta, chegada da volta 9, vibração fora do jogo.
// Uso: com stubs.sql + schema.sql + demo.sql + trinca.sql no banco local e o servidor no ar, node supabase/test/local/e2e-jogos-bugs2.js [pasta dos prints]
const assert = require('node:assert'), fs = require('node:fs'), path = require('node:path'), { chromium } = require('playwright');
const URL = process.env.APP_URL || 'http://localhost:8787/', OUT = process.argv[2] || '/tmp/shots-jogos-bugs2', errors = [];
const HOOK = {
  trinca: ['return { entry, home, stop,', 'window.TV = { st: () => ({ busy, n0, at: S.at, pz: S.pz, on }), S: () => S, jump: n => { S.far = Math.max(S.far, n - 1); start(n); }, won, leave: () => { const i = g.findIndex(q => !q.x); return leave([i]); }, toMap }; return { entry, home, stop,'],
  giro: ['return { entry, home, stop, chat,', "window.GI = { save, S: () => S, st: () => ({ state, left, n: L && L.n, reels: reels.map(r => r.p) }), pick: () => { let d; do d = deal(L, target, 'luck'); while (d.mv !== 1); cs = d.cs; mv = 1; reels = cs.map(rest); used = [false, false, false]; T0 = Tl = 9000; sec = 9; state = 'pick'; hud(); run(); }, feast, start }; return { entry, home, stop, chat,"]
};
async function login(p, email) { await p.fill('#email', email); await p.fill('#senha', 'demo1234'); await p.click('#lgBtn'); await p.waitForSelector('#feedL .post:not(.sk)'); }
async function enter(b, email, opt = {}) {
  const c = await b.newContext({ viewport: { width: 360, height: 694 }, serviceWorkers: 'block', hasTouch: true, isMobile: true, deviceScaleFactor: 2, colorScheme: 'light', ...opt }), p = await c.newPage(); p.on('pageerror', e => errors.push(e.stack));
  await c.addInitScript(() => { window.VB = []; navigator.vibrate = v => { window.VB.push([location.hash, v]); return true; }; });
  await c.route(/\/(giro|trinca)\.js/, async r => { const x = await r.fetch(), [a, z] = HOOK[/giro/.test(r.request().url()) ? 'giro' : 'trinca'], t = await x.text(); assert.ok(t.includes(a)); r.fulfill({ response: x, body: t.replace(a, z) }); });
  await p.goto(URL); await p.click('a.btn.gh[href="#entrar"]'); await login(p, email); return p;
}
const tap = (p, s) => p.locator(s).first().evaluate(e => e.click()), shot = (p, n) => p.screenshot({ path: path.join(OUT, n + '.png') });
const put = (p, k, o) => p.evaluate(([k, o]) => { const me = Object.keys(localStorage).find(x => x.startsWith(k)); localStorage.setItem(me, JSON.stringify({ ...JSON.parse(localStorage.getItem(me)), ...o })); }, [k, o]);
// O que está no meio do elemento é ele mesmo, e não algo por cima
const free = (p, s) => p.evaluate(s => { const e = document.querySelector(s), r = e.getBoundingClientRect(), t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!t && (e === t || e.contains(t)); }, s);
async function giro(b) {
  const p = await enter(b, 'bruno@exemplo.com'), st = () => p.evaluate(() => GI.st()), idle = () => p.waitForFunction(() => { const s = GI.st().state, b = s === 'ask' && document.querySelector('#s-giro [data-gi=ans]:not(:disabled)'); if (b) b.click(); return s === 'idle'; }, null, { timeout: 20000, polling: 200 }); // 2 giros perdidos trazem uma pergunta: responde e segue
  await p.goto(URL + '#giro'); await p.waitForSelector('#giV.map'); await p.waitForTimeout(500);
  for (const [w, h] of [[694, 320], [320, 568], [360, 694]]) { await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(400); assert.ok(await free(p, '#s-giro .top .ib'), `seta livre ${w}x${h}`); assert.ok(await free(p, '#giSom')); await shot(p, `giro-inicio-${w}`); }
  const same = await p.evaluate(() => { const a = document.querySelector('#giX').getBoundingClientRect(), b = document.querySelector('#giH').getBoundingClientRect(); return [a.top - b.top, a.height - b.height].map(Math.round); }); assert.deepEqual(same, [0, 0], 'confete no lugar');
  assert.ok(await p.evaluate(() => { const c = getComputedStyle(document.querySelector('.gi-ho b')).color.match(/\d+/g).map(Number); return c[0] + c[1] + c[2] < 300; }), 'hospital legível no claro');
  await p.locator('#giHo').scrollIntoViewIfNeeded(); await shot(p, 'giro-hospital');
  // Jogar e voltar na hora: não volta sozinho para a fase
  await tap(p, '#giV [data-gi="play"]'); await p.evaluate(() => { location.hash = '#quizzes'; }); await p.waitForTimeout(1200); assert.equal(await p.evaluate(() => location.hash), '#quizzes');
  // Prêmio da roleta sobrevive a recarregar antes do primeiro giro, e é gasto nele
  await p.evaluate(() => { GI.S().up = { spin: 1 }; }); await p.goto(URL + '#giro'); await p.waitForSelector('#giV.map'); await tap(p, '#giV [data-gi="play"]'); await idle(); assert.equal((await st()).left, 14);
  await p.evaluate(() => GI.save()); await put(p, 'm_giro_', { up: { spin: 1 } }); await p.reload(); await p.waitForSelector('#giV.map'); await tap(p, '#giV [data-gi="play"]'); await idle(); assert.equal((await st()).left, 14, 'recarregar não perde'); await tap(p, '#giGo'); assert.deepEqual(await p.evaluate(() => GI.S().up), {});
  // Dois dedos
  await idle(); await p.evaluate(() => GI.pick()); await p.waitForTimeout(150); const r = await p.locator('#giC').boundingBox(), ev = (t, id, c, dy) => p.evaluate(([t, id, x, y]) => document.querySelector('#giC').dispatchEvent(new PointerEvent(t, { bubbles: true, pointerId: id, clientX: x, clientY: y, isPrimary: id === 1 })), [t, id, r.x + r.width * (c + .5) / 3, r.y + r.height / 2 + dy]);
  await ev('pointerdown', 1, 0, 0); await ev('pointermove', 1, 0, 14); await ev('pointerdown', 2, 1, 0); await ev('pointerup', 2, 1, 0); await ev('pointerup', 1, 0, 14); await p.waitForTimeout(500); assert.deepEqual((await st()).reels, [3, 3, 3], 'colunas no lugar'); await idle();
  // Trocar de fase no meio da festa não deixa a cor da festa
  await p.evaluate(() => { GI.feast(); }); await p.waitForTimeout(500); await p.evaluate(() => { GI.start(1); }); await idle(); await p.waitForTimeout(300); assert.equal(await p.evaluate(() => /fest|gi-hot|gi-go_|gi-tn/.test(document.querySelector('#s-giro').className)), false);
  // Outra aba ganhou uma figurinha: esta não apaga
  const q = await p.context().newPage(); await q.goto(URL + '#giro'); await q.waitForSelector('#giV.map'); await put(q, 'm_giro_', { fig: ['Oi!'], hits: 77 }); await p.waitForTimeout(300); await tap(p, '#giGo'); await p.waitForTimeout(4500); assert.ok((await p.evaluate(() => JSON.parse(localStorage.getItem(Object.keys(localStorage).find(x => x.startsWith('m_giro_')))))).hits >= 77); await q.close();
  // Guardado estragado abre assim mesmo
  for (const bad of [{ fig: null }, { st: null }, { up: null }, { due: 'xx' }]) { await put(p, 'm_giro_', bad); await p.goto(URL + '#quizzes'); await p.reload(); await p.waitForSelector('.gi-e'); await p.click('.gi-e'); await p.waitForSelector('#giV.map'); }
}
async function trinca(b) {
  const p = await enter(b, 'ana@exemplo.com'), star = n => Object.fromEntries(Array.from({ length: n }, (_, i) => [i + 1, 1])), load = async o => { await put(p, 'm_trinca_', o); await p.reload(); await p.waitForSelector('#s-trinca.mapa [data-tv="play"]'); await p.waitForTimeout(700); };
  await p.goto(URL + '#trinca'); await p.waitForSelector('#s-trinca.mapa [data-tv="play"]'); await p.waitForTimeout(300);
  // Volta 9: sem presente, e o jogo segue
  await load({ far: 216, at: 216, star: star(216), pz: 8, wr: { cp: 0 } }); await shot(p, 'plantao-216');
  await load({ far: 50, at: 42, star: star(50), pz: 2, wr: { cp: 0, ht: 1 } });
  await p.setViewportSize({ width: 694, height: 320 }); await p.waitForTimeout(600); await shot(p, 'plantao-mapa-deitado'); const box = await p.locator('.tv-pz').boundingBox(); assert.ok(box.x > 694 * .45, 'selo longe da Boneca');
  await p.evaluate(() => TV.jump(5)); await p.waitForFunction(() => !TV.st().busy, null, { timeout: 30000 }); await p.evaluate(() => { TV.won(); }); await p.waitForSelector('.tv-win.pronto', { timeout: 40000 }); await p.waitForTimeout(300); await shot(p, 'plantao-festa-deitado');
  const [d, f] = [await p.locator('.tv-win .gi-dc').boundingBox(), await p.locator('.tv-win .btn.w').boundingBox()]; assert.ok(f.x + f.width <= d.x + 4 && d.y >= 0 && d.y + d.height <= 322, 'botão não tapa a Boneca'); await p.setViewportSize({ width: 360, height: 694 });
  // Sair no meio: nada quebra e nada vibra em outra tela
  await load({}); await p.evaluate(() => TV.jump(4)); await p.waitForFunction(() => !TV.st().busy, null, { timeout: 30000 }); await p.evaluate(() => { TV.leave().catch(e => { window.ERR = e.stack; }); setTimeout(() => TV.toMap(), 120); }); await p.waitForTimeout(900); assert.equal(await p.evaluate(() => window.ERR), undefined, 'mapa enquanto o paciente sai');
  await p.evaluate(() => TV.jump(5)); await p.waitForFunction(() => !TV.st().busy, null, { timeout: 30000 }); await p.evaluate(() => { TV.won(); }); await p.waitForTimeout(700); await p.evaluate(() => { location.hash = '#quizzes'; }); await p.waitForTimeout(6000); assert.deepEqual(await p.evaluate(() => VB.filter(([h, v]) => !/trinca/.test(h) && v !== 0)), [], 'não vibra fora do jogo');
  // Outra conta no mesmo aparelho: a Boneca fica sem a roupa da primeira
  await p.goto(URL + '#trinca'); await p.reload(); await p.waitForSelector('#s-trinca.mapa .tm-b svg'); await p.waitForTimeout(500); const dog = () => p.evaluate(() => document.querySelector('.tm-b').innerHTML.length), a = await dog();
  await p.evaluate(() => { location.hash = '#ajustes'; }); await p.waitForSelector('[data-a="logout"]'); await tap(p, '[data-a="logout"]'); await p.waitForTimeout(1500); if (!await p.isVisible('#email')) await p.evaluate(() => { location.hash = '#entrar'; }); await p.waitForSelector('#email'); await login(p, 'bruno@exemplo.com');
  await p.evaluate(() => { location.hash = '#trinca'; }); await p.waitForSelector('#s-trinca.mapa .tm-b svg'); await p.waitForTimeout(900); const c = await dog(); assert.equal((await p.evaluate(() => TV.st())).pz, 0); await shot(p, 'plantao-outra-conta'); await p.reload(); await p.waitForSelector('#s-trinca.mapa .tm-b svg'); await p.waitForTimeout(900); assert.ok(Math.abs(c - await dog()) < 400 && a > c + 400, 'sem a roupa da outra conta: ' + [a, c, await dog()]);
  await p.emulateMedia({ colorScheme: 'dark' }); await p.waitForTimeout(200); await tap(p, '#tvK .tv-pz'); await p.waitForTimeout(600); await shot(p, 'plantao-roupas-escuro');
}
(async () => { fs.mkdirSync(OUT, { recursive: true }); const b = await chromium.launch(), only = process.argv[3]; await Promise.all([giro, trinca].filter(f => !only || f.name === only).map(f => f(b))); await b.close(); assert.deepEqual(errors, []); console.log('Falhas de 28/12: tudo certo. Prints em ' + OUT); })().catch(e => { console.error(e, errors); process.exit(1); });
