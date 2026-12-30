'use strict';
// Falhas dos jogos que não podem voltar: celular deitado, pistas grudadas, partida perdida ao fechar o app, prêmio da roleta perdido, coluna do Giro presa no dedo.
// Uso: com stubs.sql + schema.sql + demo.sql + trinca.sql no banco local e o servidor no ar, node supabase/test/local/e2e-jogos-bugs.js [pasta dos prints]
const assert = require('node:assert'), fs = require('node:fs'), path = require('node:path'), { chromium } = require('playwright');
const URL = process.env.APP_URL || 'http://localhost:8787/', OUT = process.argv[2] || '/tmp/shots-jogos-bugs', errors = [];
const HOOK = {
  trinca: ['return { entry, home, stop,', 'window.TV = { st: () => ({ busy, left, n0, pts, got, best: S.best, game: S.game, obst: g ? g.filter(q => q.x === 2 || q.l).length : 0, t: g && g.map(q => [q.p ? 0 : q.t, q.s, q.l || 0, q.p ? 1 : 0, q.b || 0].join()), size }), set: o => { if (o.pts) pts = o.pts; if (o.left != null) left = o.left; hud(); }, jump: n => { S.far = Math.max(S.far, n - 1); start(n); }, move: () => { for (const q of g) { q.s = 0; q.b = 0; } const m = moves(g)[0]; play(m[0], m[1]); }, ask, won }; return { entry, home, stop,'],
  giro: ['return { entry, home, stop, chat,', "window.GI = { S: () => S, st: () => ({ state, Tl, got, reels: reels.map(r => r.p) }), win: () => { got = L.need; won(); }, pick: () => { let d; do d = deal(L, target, 'luck'); while (d.mv !== 1); cs = d.cs; mv = 1; reels = cs.map(rest); used = [false, false, false]; T0 = Tl = 9000; sec = 9; state = 'pick'; hud(); run(); }, late: () => { Tl = 300; } }; return { entry, home, stop, chat,"]
};
async function enter(b, email) {
  const c = await b.newContext({ viewport: { width: 360, height: 694 }, serviceWorkers: 'block', hasTouch: true, isMobile: true, deviceScaleFactor: 2 }), p = await c.newPage(); p.on('pageerror', e => errors.push(e.stack));
  await c.route(/\/(giro|trinca)\.js/, async r => { const x = await r.fetch(), [a, z] = HOOK[/giro/.test(r.request().url()) ? 'giro' : 'trinca'], t = await x.text(); assert.ok(t.includes(a)); r.fulfill({ response: x, body: t.replace(a, z) }); });
  await p.goto(URL); await p.click('a.btn.gh[href="#entrar"]'); await p.fill('#email', email); await p.fill('#senha', 'demo1234'); await p.click('#lgBtn'); await p.waitForSelector('#feedL .post:not(.sk)'); return p;
}
const tap = (p, s) => p.locator(s).first().evaluate(e => e.click()), shot = (p, n) => p.screenshot({ path: path.join(OUT, n + '.png') });
const inside = (p, list) => p.evaluate(l => l.map(s => { const r = document.querySelector(s).getBoundingClientRect(); return [s, Math.round(r.width), Math.round(r.height), r.top >= -1 && r.left >= -1 && r.bottom <= innerHeight + 1 && r.right <= innerWidth + 1]; }), list);
const LAND = [[694, 320], [800, 360], [640, 300]];
async function trinca(b) {
  const p = await enter(b, 'ana@exemplo.com'), st = () => p.evaluate(() => TV.st()), free = () => p.waitForFunction(() => !TV.st().busy, null, { timeout: 30000 });
  const reopen = async () => { await p.reload(); await p.waitForSelector('#s-trinca.mapa [data-tv="play"]'); };
  await p.goto(URL + '#trinca'); await tap(p, '[data-tv="play"]'); await free(); await p.evaluate(() => TV.move()); await p.waitForTimeout(300); await free(); await p.evaluate(() => TV.set({ pts: 12450 })); await p.evaluate(() => TV.move()); await p.waitForTimeout(300); await free();
  const a = await st(); await reopen(); await p.waitForTimeout(400); await shot(p, 'plantao-1-continuar'); assert.equal(await p.textContent('[data-tv="play"]'), 'Continuar'); await tap(p, '[data-tv="play"]'); await free(); const z = await st(); for (const k of ['left', 'pts', 'got', 'n0', 't']) assert.deepEqual(z[k], a[k], 'continua igual: ' + k); await shot(p, 'plantao-2-voltou');
  await p.evaluate(() => TV.move()); await p.waitForTimeout(300); await free(); // continua jogável
  for (const [w, h] of LAND) { await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(500); const r = await inside(p, ['#tvM', '#tvY', '#tvB']); assert.ok(r.every(x => x[3]) && r[2][1] >= 7 * 30 && r[2][2] >= 8 * 30, `deitado ${w}x${h}: ` + JSON.stringify(r)); if (h === 320) await shot(p, 'plantao-3-deitado'); }
  await p.setViewportSize({ width: 360, height: 694 }); await p.waitForTimeout(400); assert.ok((await st()).size > 40, 'voltou em pé');
  // Fechou na pergunta: volta para a pergunta, com as pistas separadas
  await p.route(/__rpc\/trinca_ask/, r => r.fulfill({ json: { data: { text: 'Pista um\nPista dois\nPista três', subject: 'Teste', options: ['A', 'B', 'C', 'D'] }, error: null } }));
  await p.evaluate(() => { TV.set({ left: 1 }); TV.move(); }); await p.waitForSelector('.tv-op', { timeout: 30000 }).catch(async () => { throw new Error('sem pergunta: ' + await p.textContent('#tvV')); }); assert.equal(await p.locator('.tv-pi li').count(), 3); assert.match(await p.textContent('#tvQ'), /Quem sou eu\?/); await p.waitForTimeout(400); await shot(p, 'plantao-4-pistas');
  await reopen(); await tap(p, '[data-tv="play"]'); await p.waitForSelector('.tv-op', { timeout: 15000 }); await p.waitForTimeout(600);
  // Errou: acabou, não dá para continuar, e o recorde fica mesmo fechando o app antes do resultado
  await p.route(/__rpc\/trinca_answer/, r => r.fulfill({ json: { data: { opt: 0, right: 1, ok: false, explain: '' }, error: null } })); const pts = (await st()).pts; await tap(p, '.tv-op'); await p.waitForSelector('[data-tv="over"]'); await reopen(); assert.notEqual(await p.textContent('[data-tv="play"]'), 'Continuar'); assert.equal((await st()).best, pts);
  // Todos os objetivos voltam iguais; começar outra não perde o recorde
  // Placas: o placar acompanha o tabuleiro. Sair no meio da jogada volta para antes dela
  await p.evaluate(() => TV.jump(3)); await free(); for (let i = 0; i < 4; i++) { const q = await st(); assert.equal(+(await p.textContent('#tvN')), q.obst, 'placar das placas'); await p.evaluate(() => TV.move()); await p.waitForTimeout(300); await free(); }
  const q0 = await st(); await p.evaluate(() => TV.move()); await p.waitForTimeout(400); await tap(p, '#tvMap'); await tap(p, '[data-tv="play"]'); await free(); const q1 = await st(); assert.deepEqual([q1.left, q1.t.map(x => x.split(',')[0])], [q0.left, q0.t.map(x => x.split(',')[0])], 'jogada pela metade não fica');
  await tap(p, '[data-tv="play"]'); await free(); for (const n of [2, 4, 5, 7, 9]) { await p.evaluate(k => TV.jump(k), n); await free(); const q = await st(); await reopen(); await tap(p, '[data-tv="play"]'); await free(); assert.deepEqual((await st()).t, q.t, 'fase ' + n); await p.evaluate(() => TV.move()); await p.waitForTimeout(300); await free(); }
  await p.evaluate(() => { TV.set({ pts: 99990 }); TV.won(); }); await p.waitForTimeout(100); await reopen(); await tap(p, '[data-tv="play"]'); await free(); assert.equal((await st()).n0, 10, 'fase vencida continua na próxima'); assert.ok((await st()).pts >= 99990, 'os pontos seguem somando'); await p.evaluate(() => TV.jump(3)); await free(); assert.ok((await st()).best >= 99990); assert.equal((await st()).pts, 0);
}
async function giro(b) {
  const p = await enter(b, 'bruno@exemplo.com'), st = () => p.evaluate(() => GI.st()), S = () => p.evaluate(() => GI.S()), has = s => p.locator('#giV ' + s).count();
  const win = async () => { await tap(p, '#giV [data-gi="play"]'); await p.waitForFunction(() => GI.st().state === 'idle'); await p.evaluate(() => GI.win()); await p.waitForTimeout(200); };
  await p.goto(URL + '#quizzes'); await p.waitForSelector('.gi-e'); await p.click('.gi-e'); await p.waitForSelector('#giV [data-gi="play"]');
  // 2 giros perdidos trazem uma pergunta, que espera o aluno sem prazo: responde com um toque de verdade e segue
  const idle = async () => { await p.waitForFunction(() => ['idle', 'ask'].includes(GI.st().state), null, { timeout: 9000 }); if ((await st()).state === 'ask') { await p.click('#s-giro [data-gi="ans"]'); await p.waitForFunction(() => GI.st().state === 'idle', null, { timeout: 9000 }); } };
  // Venceu e voltou sem girar: a roleta continua na tela inicial
  await win(); await p.goBack(); await p.waitForSelector('#giV.map [data-gi="wheel"]'); await p.waitForTimeout(400); await shot(p, 'giro-1-roleta-no-inicio');
  // Voltou com a roleta girando: o prêmio aparece, uma vez só
  await tap(p, '[data-gi="wheel"]'); await p.waitForSelector('#giRl:not([disabled])'); await tap(p, '#giRl'); await p.waitForTimeout(700); assert.ok((await S()).due); await p.evaluate(() => { location.hash = '#quizzes'; }); await p.waitForTimeout(300); await p.click('.gi-e'); await p.waitForSelector('#giV.gift h2'); await p.waitForTimeout(500); await shot(p, 'giro-2-premio'); assert.ok(!(await S()).due); await p.waitForTimeout(4500); assert.ok(await p.isVisible('#giV.gift'));
  await tap(p, '#giV :is([data-gi="map"], [data-gi="site"])'); await p.waitForSelector('#giV.map'); assert.equal(await has('[data-gi="wheel"]'), 0, 'uma vez por dia');
  // Fechou o app com a roleta girando
  await p.evaluate(() => { const s = GI.S(); s.day = ''; s.can = new Date().toLocaleDateString('sv'); s.due = 'tips'; localStorage.setItem(Object.keys(localStorage).find(k => k.startsWith('m_giro_')), JSON.stringify(s)); }); const n = (await S()).tips; await p.reload(); await p.waitForSelector('#giV.gift h2'); assert.equal((await S()).tips, n + 2); await tap(p, '#giV :is([data-gi="map"], [data-gi="site"])'); await p.waitForSelector('#giV.map');
  // O relógio anda com o dedo na coluna; dois dedos e tempo acabado não deixam coluna torta
  await tap(p, '#giV [data-gi="play"]'); await p.waitForFunction(() => GI.st().state === 'idle'); const r = await p.locator('#giC').boundingBox(), x = r.x + 40, y = r.y + r.height / 2, hold = async () => { await p.evaluate(() => GI.pick()); await p.waitForTimeout(200); await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x, y + 40, { steps: 3 }); };
  await hold(); const t0 = (await st()).Tl; await p.waitForTimeout(900); assert.ok((await st()).Tl < t0 - 500, 'o relógio anda'); await p.locator('[data-gi="up"][data-c="2"]').evaluate(e => e.click()); await p.waitForTimeout(700); assert.deepEqual((await st()).reels, [3, 3, 3]); await p.mouse.up(); await idle();
  await hold(); await p.evaluate(() => GI.late()); await p.waitForTimeout(700); assert.equal((await st()).state, 'show'); assert.deepEqual((await st()).reels, [3, 3, 3]); await p.mouse.up(); await idle();
  for (const [w, h] of LAND) { await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(500); const q = await inside(p, ['.gi-hud', '#giWn', '#giGo', '#giTp', '#giCd']); assert.ok(q.every(v => v[3]) && q[1][1] >= 200 && q[1][2] >= 120, `deitado ${w}x${h}: ` + JSON.stringify(q)); if (h === 320) await shot(p, 'giro-3-deitado'); }
}
(async () => { fs.mkdirSync(OUT, { recursive: true }); const b = await chromium.launch(); await Promise.all([trinca(b), giro(b)]); await b.close(); assert.deepEqual(errors, []); console.log('Falhas dos jogos: tudo certo. Prints em ' + OUT); })().catch(e => { console.error(e, errors); process.exit(1); });
