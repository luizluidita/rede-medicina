'use strict';
// Caso do Dia no navegador: link sem conta, palpite errado, pista, acerto, WhatsApp, derrota, queda da internet e virada do dia.
// Uso: com caso.sql e test/caso-exemplo.sql no banco local e o servidor no ar, node supabase/test/local/e2e-caso.js [pasta dos prints]
const assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
const { chromium } = require('playwright'), { Client } = require('pg');
const db = new Client({ connectionString: process.env.TEST_DB || 'postgres://postgres:postgres@localhost/mdev' });
const URL = process.env.APP_URL || 'http://localhost:8787/', OUT = process.argv[2] || '/tmp/shots-caso', errors = [];
const one = async (q, a) => (await db.query(q, a)).rows[0];
const sunday = on => db.query(`create or replace function public._caso_sunday(p_day date) returns boolean language sql immutable as $$ select ${on} $$`); // aqui se diz se hoje é domingo
const right = async t => { const r = await one('select d.ord, b.answer from caso_days d join caso_bank b on b.id = d.case_id where day = _game_day() and d.track = $1', [t]); return r.ord.indexOf(r.answer); };
async function ctx(b, opt = {}) {
  const c = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block', hasTouch: true, isMobile: true, deviceScaleFactor: 2, ...opt });
  const p = await c.newPage(); p.on('pageerror', e => errors.push(e.message)); return p;
}
const login = async (p, email) => { await p.fill('#email', email); await p.fill('#senha', 'demo1234'); await p.click('#lgBtn'); };
const enter = async (p, email) => { await p.goto(URL); await p.click('a.btn.gh[href="#entrar"]'); await login(p, email); await p.waitForSelector('#feedL .post:not(.sk)'); };
const quizzes = async p => { await p.click('#nav a[href="#quizzes"]'); await p.waitForSelector('.cs-e'); };
const shot = async (p, n, full) => { await p.waitForTimeout(500); await p.screenshot({ path: path.join(OUT, n + '.png'), fullPage: !!full }); };
const fits = async (p, w) => assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'sem rolagem para o lado: ' + w);
const clues = (p, n) => p.waitForFunction(k => document.querySelectorAll('.cs-cl li').length === k, n);
const pick = async (p, o) => { await p.click(`.cs-o[data-o="${o}"]`); await p.click('[data-c="ok"]'); };
(async () => {
  fs.mkdirSync(OUT, { recursive: true }); await db.connect(); await db.query('truncate caso_plays, caso_days'); await sunday(false);
  const b = await chromium.launch();

  // Link recebido no WhatsApp, sem conta: vê o caso e, ao responder, entra e volta para ele
  const ana = await ctx(b); await ana.goto(URL + '#caso/clin'); await clues(ana, 1); assert.strictEqual(await ana.locator('.cs-o').count(), 8); assert.ok(await ana.locator('#nav').isHidden()); await fits(ana, 'visitante'); await shot(ana, '01-sem-conta');
  await ana.click('.cs-o[data-o="0"]'); await ana.click('[data-c="ok"]'); await ana.waitForSelector('#email:visible'); await login(ana, 'ana@exemplo.com'); await ana.waitForSelector('#s-caso:not([hidden]) .cs-cl'); assert.match(ana.url(), /#caso\/clin$/);
  assert.strictEqual((await one('select count(*)::int c from caso_plays')).c, 0, 'nada gasto antes de entrar');

  // Cartão em Quizzes; nada no Início
  await ana.goto(URL + '#feed'); await ana.waitForSelector('#feedL .post:not(.sk)'); assert.strictEqual(await ana.locator('#s-feed .cs-e').count(), 0); await quizzes(ana); await shot(ana, '02-quizzes'); await ana.click('.cs-e'); await clues(ana, 1);
  await ana.click('.cs-t [data-k="base"]'); await clues(ana, 1); assert.ok(await ana.locator('[data-c="ok"]').isDisabled()); await shot(ana, '03-primeira-pista');

  // Erra, pede pista, recarrega no meio, internet cai e acerta
  const r = await right('base'), w = [0, 1, 2, 3, 4, 5, 6, 7].filter(x => x !== r);
  await pick(ana, w[0]); await clues(ana, 2); assert.ok(await ana.locator(`.cs-o[data-o="${w[0]}"]`).isDisabled()); await ana.click('[data-c="tip"]'); await clues(ana, 3); await ana.waitForTimeout(3000); await shot(ana, '04-terceira-pista');
  await ana.reload(); await clues(ana, 3); assert.strictEqual(await ana.locator('.cs-hd .no').count(), 1); assert.strictEqual(await ana.locator('.cs-hd .tip').count(), 1);
  await ana.route(/__rpc\/caso_guess/, x => x.abort()); await pick(ana, r); await ana.waitForSelector('[data-c="ok"]:not([disabled])'); assert.strictEqual(await ana.locator('.cs-o.on').count(), 1, 'a escolha não se perde'); assert.strictEqual(await ana.locator('.cs-mon.chk').count(), 0); await ana.unroute(/__rpc\/caso_guess/);
  await ana.dblclick('[data-c="ok"]'); await ana.waitForSelector('.cs-r.ok'); await ana.waitForTimeout(350); await ana.screenshot({ path: path.join(OUT, '05a-festa.png') }); assert.strictEqual(await ana.locator('.cs-r .jg-md.on').count(), 1, 'medalha de estreia'); await ana.waitForFunction(() => document.querySelector('#csV').textContent === '300'); assert.match(await ana.textContent('#csR'), /3ª pista/); assert.strictEqual((await one('select jsonb_array_length(picks) n from caso_plays')).n, 3); await fits(ana, 'resultado'); await ana.waitForTimeout(3000); await shot(ana, '05-acertou', true);
  const wa = decodeURIComponent((await ana.getAttribute('.cs-w', 'href')).split('text=')[1]), ok = await ana.textContent('.cs-rt b');
  assert.match(wa, /^Caso do Dia nº 1 · Início do curso\n🟥🟨🟩⬜⬜ Acertei na 3ª pista · 300 pontos\n/); assert.ok(wa.endsWith('#caso/base')); assert.ok(!wa.includes(ok), 'não entrega a resposta');

  // Outro caso, perdido: na última tentativa não há botão de pista (tema escuro)
  const bru = await ctx(b, { colorScheme: 'dark' }); await enter(bru, 'bruno@exemplo.com'); await quizzes(bru); await bru.click('.cs-e'); await clues(bru, 1); await bru.click('.cs-t [data-k="clin"]'); await clues(bru, 1);
  const r2 = await right('clin'), w2 = [0, 1, 2, 3, 4, 5, 6, 7].filter(x => x !== r2);
  for (let i = 0; i < 4; i++) { await pick(bru, w2[i]); await clues(bru, i + 2); await bru.waitForTimeout(500); } assert.strictEqual(await bru.locator('[data-c="tip"]').count(), 0); await bru.waitForTimeout(2500); assert.match(await bru.textContent('.cs-mon'), /Crítico/); await shot(bru, '06-ultima-escuro');
  await pick(bru, w2[4]); await bru.waitForSelector('.cs-r:not(.ok)'); await shot(bru, '07-errou-escuro', true);

  // Virou o dia com a tela aberta: avisa e troca sozinha
  await bru.click('.cs-t [data-k="base"]'); await clues(bru, 1);
  await db.query('alter table caso_plays drop constraint caso_plays_day_track_fkey; update caso_days set day = day - 1; update caso_plays set day = day - 1; alter table caso_plays add foreign key (day, track) references caso_days(day, track) on delete cascade');
  await bru.evaluate(() => { const f = window.fetch; window.fetch = (u, o) => (/caso_guess/.test(u) ? f(u, { ...o, body: o.body.replace(/\d{4}-\d\d-\d\d/, '2020-01-01') }) : f(u, o)); });
  await bru.click('[data-c="tip"]'); await bru.waitForSelector('.cs-mon:has-text("Caso nº 2")');

  // Domingo: cartão dourado, Caso da Semana primeiro, vale o dobro; link sem conta também abre
  await sunday(true); const dom = await ctx(b); await enter(dom, 'lucas@exemplo.com'); await quizzes(dom); await dom.waitForSelector('.cs-e.wk'); await shot(dom, '10-domingo-cartao'); await dom.click('.cs-e'); await clues(dom, 1); assert.strictEqual(await dom.textContent('#csT'), 'Caso da Semana'); assert.strictEqual(await dom.textContent('#csV'), '1.000'); await fits(dom, 'semana'); await shot(dom, '11-semana');
  await pick(dom, await right('sem')); await dom.waitForSelector('.cs-r.ok'); assert.strictEqual(await dom.locator('.cs-r .jg-md.on').count(), 4, 'estreia, 1ª pista, semana e ouro'); await dom.waitForTimeout(3000); await shot(dom, '12-semana-acertou', true); assert.match(decodeURIComponent(await dom.getAttribute('.cs-w', 'href')), /Caso da Semana nº 1\n🟩⬜⬜⬜⬜ Acertei na 1ª pista! · 1\.000 pontos/);
  const gst = await ctx(b); await gst.goto(URL + '#caso/sem'); await clues(gst, 1); await shot(gst, '13-semana-sem-conta');
  await sunday(false); await gst.reload(); await gst.waitForSelector('#s-caso .empty'); await gst.click('#s-caso .empty .btn'); await clues(gst, 1); assert.match(gst.url(), /#caso\/base$/);

  // Telas pequenas e computador
  const p = await ctx(b, { viewport: { width: 320, height: 568 } }); await enter(p, 'lucas@exemplo.com'); await p.goto(URL + '#caso/base'); await clues(p, 1); await fits(p, '320'); await shot(p, '08-320');
  const pc = await ctx(b, { viewport: { width: 1280, height: 860 }, isMobile: false, hasTouch: false, deviceScaleFactor: 1 }); await enter(pc, 'camila@exemplo.com'); await pc.goto(URL + '#caso/clin'); await clues(pc, 1); await fits(pc, 'computador'); await shot(pc, '09-computador');

  // Banco sem o caso.sql ou sem internet: o cartão some e o resto da aba continua
  await p.route(/__rpc\/caso_home/, x => x.fulfill({ json: { data: null, error: { message: 'Could not find the function public.caso_home' } } })); await p.reload(); await p.waitForSelector('#s-caso .empty'); await p.goto(URL + '#quizzes'); await p.waitForSelector('.jg-e'); assert.strictEqual(await p.locator('.cs-e').count(), 0);
  assert.deepStrictEqual(errors, []); await b.close(); await db.end(); console.log('ok');
})().catch(e => { console.error(e); process.exit(1); });
