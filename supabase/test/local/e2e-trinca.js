'use strict';
// Plantão de Três no navegador: cartão, partida, fase vencida com carta, sair e voltar, perder e responder (certo, errado, sem internet), recorde e som.
// Uso: com stubs.sql + schema.sql + demo.sql + trinca.sql + test/banco.js no banco local e o servidor no ar, node supabase/test/local/e2e-trinca.js [pasta dos prints]
const assert = require('node:assert'), fs = require('node:fs'), path = require('node:path'); const { chromium } = require('playwright'), { Client } = require('pg');
const db = new Client({ connectionString: process.env.TEST_DB || 'postgres://postgres:postgres@localhost/mdev' }), URL = process.env.APP_URL || 'http://localhost:8787/', OUT = process.argv[2] || '/tmp/shots-trinca', errors = [];
async function enter(b, opt, email) {
  const c = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block', hasTouch: true, isMobile: true, deviceScaleFactor: 2, ...opt }), p = await c.newPage(); p.on('pageerror', e => errors.push(e.stack));
  await p.goto(URL); await p.click('a.btn.gh[href="#entrar"]'); await p.fill('#email', email); await p.fill('#senha', 'demo1234'); await p.click('#lgBtn'); await p.waitForSelector('#feedL .post:not(.sk)'); await p.click('#nav a[href="#quizzes"]'); await p.waitForSelector('.tv-e'); return p;
}
// Lê o tabuleiro da tela e devolve uma troca válida (ou sem efeito)
const find = (p, good) => p.evaluate(g0 => {
  const els = [...document.querySelectorAll('.tv-p')], s = els[0] && els[0].offsetWidth, g = Array(56); if (els.length !== 56) return null;
  for (const e of els) { const m = new DOMMatrix(e.style.transform); g[Math.round(m.f / s) * 7 + Math.round(m.e / s)] = { t: +e.querySelector('use').getAttribute('href').slice(-1) }; } if ([...g].some(x => !x)) return null;
  const T = TRINCA, ms = T.moves(g); let m = ms[0]; if (!g0) for (let i = 0; i < 55; i++) if (i % 7 < 6 && !T.tryMove(g, i, i + 1).length) { m = [i, i + 1]; break; }
  const r = document.querySelector('#tvB').getBoundingClientRect(); return m && [m[0], m[1]].map(i => [r.left + (i % 7 + .5) * s, r.top + (Math.floor(i / 7) + .5) * s]);
}, good);
const swap = async (p, good, drag) => { const m = await find(p, good); if (!m) return; await p.mouse.move(...m[0]); await p.mouse.down(); if (drag) await p.mouse.move(...m[1], { steps: 4 }); await p.mouse.up(); if (!drag) await p.mouse.click(...m[1]); };
const left = async p => +await p.textContent('#tvL'), modal = p => p.isVisible('#tvV'), shot = (p, n) => p.screenshot({ path: path.join(OUT, n + '.png') });
const fits = async (p, w) => assert.ok(await p.evaluate(() => { const r = s => document.querySelector(s).getBoundingClientRect(); return document.documentElement.scrollWidth <= innerWidth && document.documentElement.scrollHeight <= innerHeight + 1 && r('#tvY').bottom <= innerHeight && r('#tvB').bottom <= r('#tvY').top && r('#tvB').top >= r('#tvM').bottom; }), 'cabe na tela: ' + w);
async function until(p, text, max = 90) { for (let i = 0; i < max; i++) { if (await modal(p)) { const t = await p.textContent('#tvV'); if (text.test(t)) return t; if (/Próxima fase/.test(t)) await p.click('[data-tv="next"]'); } else await swap(p, true, i % 2); await p.waitForTimeout(500); } throw new Error('não chegou a ' + text); }
const lose = p => p.evaluate(() => window.TV_TESTE(1)); // deixa 1 jogada e a meta longe
const qid = async email => (await db.query('select a.ord, q.answer from trinca_asks a join game_questions q on q.id = a.qid join auth.users u on u.id = a.user_id where u.email = $1 and a.opt is null', [email])).rows[0];
(async () => {
  fs.mkdirSync(OUT, { recursive: true }); await db.connect(); await db.query('truncate trinca_asks, trinca_best, trinca_runs'); await db.query("insert into trinca_best select p.id, _game_week(), 3 + (p.id::text > '8')::int * 4, 3000 + length(p.name) * 777, 1 from profiles p join auth.users u on u.id = p.id where u.email not in ('ana@exemplo.com', 'bruno@exemplo.com') limit 7"); const b = await chromium.launch();
  // Trocas o código servido só para expor o fim das jogadas ao teste
  const hook = p => p.context().route(/trinca\.js/, async r => { const x = await r.fetch(); r.fulfill({ response: x, body: (await x.text()).replace('return { entry, home, stop,', 'window.TV_TESTE = n => { left = n; got = 0; L.need = 999; hud(); }; window.TV_DUPLO = () => { L.need = 999; left = 9; g[24].s = g[25].s = 1; els.forEach(e => e.remove()); els.clear(); draw(); const r = B.getBoundingClientRect(); return [3, 4].map(x => [r.left + (x + .5) * size, r.top + 3.5 * size]); }; return { entry, home, stop,') }); });
  const run = async (opt, email, tag) => {
    const p = await enter(b, opt, email); await hook(p); await p.reload(); await p.waitForSelector('.tv-e'); await p.locator('.tv-e').scrollIntoViewIfNeeded(); await shot(p, tag + '-0-praticar');
    await p.click('.tv-e'); await p.waitForSelector('#tvV [data-tv="again"]'); await p.waitForTimeout(500); await shot(p, tag + '-1-inicio'); await p.click('[data-tv="again"]'); await p.waitForTimeout(400); await fits(p, tag); await shot(p, tag + '-2-tabuleiro');
    const n0 = await left(p); await swap(p, false, true); await p.waitForTimeout(700); assert.strictEqual(await left(p), n0, 'troca sem efeito não gasta jogada');
    await swap(p, true, true); await p.waitForTimeout(260); await shot(p, tag + '-3-explosao'); assert.strictEqual(await left(p), n0 - 1);
    return p;
  };
  const jobs = [
    (async () => { // claro, tela pequena: vence uma fase, sai e volta, perde, acerta, perde, erra
      const p = await run({ viewport: { width: 360, height: 640 }, colorScheme: 'light' }, 'ana@exemplo.com', 'claro'); await until(p, /Próxima fase/); await p.waitForTimeout(400); await shot(p, 'claro-4-carta'); await p.click('[data-tv="next"]'); await p.waitForTimeout(400); assert.match(await p.textContent('#tvS'), /Fase 2 · Digestório/); await shot(p, 'claro-5-tema-novo');
      const pt = await p.textContent('#tvC'); await p.click('#s-trinca .top [data-a="back"]'); await p.waitForSelector('.tv-e'); await p.click('.tv-e'); await p.waitForTimeout(300); assert.strictEqual(await p.textContent('#tvC'), pt, 'a partida continua'); assert.ok(!await modal(p));
      await lose(p); await swap(p, true, true); await p.waitForSelector('.tv-op', { timeout: 15000 }); await p.waitForTimeout(400); await shot(p, 'claro-6-pergunta'); let q = await qid('ana@exemplo.com'); await p.click(`.tv-op[data-o="${q.ord.indexOf(q.answer)}"]`); await p.waitForSelector('[data-tv="back"]'); assert.match(await p.textContent('#tvV h2'), /voltou/); await p.waitForTimeout(200); await shot(p, 'claro-7-voltou'); await p.click('[data-tv="back"]'); assert.strictEqual(await left(p), 6);
      await lose(p); await swap(p, true, false); await p.waitForSelector('.tv-op', { timeout: 15000 }); q = await qid('ana@exemplo.com'); const ok = q.ord.indexOf(q.answer), no = ok ? 0 : 1;
      await p.route(/__rpc\/trinca_answer/, x => x.abort()); await p.click(`.tv-op[data-o="${no}"]`); await p.waitForSelector('#tvQe:not([hidden])'); await p.unroute(/__rpc\/trinca_answer/); await p.click(`.tv-op[data-o="${no}"]`); await p.waitForSelector('[data-tv="over"]'); assert.match(await p.textContent('#tvV h2'), /Game over/); await shot(p, 'claro-8-errou'); await p.click('[data-tv="over"]'); await p.waitForTimeout(500); await shot(p, 'claro-9-fim'); assert.match(await p.textContent('#tvV'), /recorde/i); await p.waitForSelector('#tvPos:not([hidden])'); await shot(p, 'claro-9-fim'); await p.click('[data-tv="rank"]'); await p.waitForSelector('.tv-bx .jg-rk.me'); await p.waitForTimeout(400); await shot(p, 'claro-14-ranking'); await p.click('[data-tv="rk"][data-w="1"]'); await p.waitForSelector('.tv-bx .jg-rk.me');
      await p.click('[data-tv="menu"]'); await p.waitForTimeout(400); await shot(p, 'claro-10-inicio-com-missoes'); await p.locator('[data-tv="cards"]').scrollIntoViewIfNeeded(); await shot(p, 'claro-11-inicio-embaixo'); await p.click('[data-tv="medals"]'); assert.match(await p.textContent('#tvV'), /De volta à vida bronze/); await p.waitForTimeout(400); await shot(p, 'claro-12-medalhas'); await p.click('[data-tv="menu"]'); await p.click('[data-tv="cards"]'); assert.match(await p.textContent('#tvV'), /1 de 44/); await p.waitForTimeout(400); await shot(p, 'claro-13-cartas'); await p.click('[data-tv="cw"][data-w="3"]'); await p.click('[data-tv="menu"]'); await p.click('[data-tv="first"][data-w="3"]'); await p.click('[data-tv="again"]'); assert.match(await p.textContent('#tvS'), /Fase 1 · Sangue/);
      await p.click('#tvSom'); assert.strictEqual(await p.evaluate(() => localStorage.getItem('m_som')), '0');
      await p.reload(); await p.waitForSelector('#tvV [data-tv="again"]'); assert.match(await p.textContent('#tvV'), /recorde/);
    })(),
    (async () => { // escuro, tela maior: sem internet na hora da pergunta usa a do aparelho
      const p = await run({ viewport: { width: 412, height: 860 }, colorScheme: 'dark' }, 'bruno@exemplo.com', 'escuro'); await until(p, /Próxima fase/); await p.click('[data-tv="next"]'); await p.route(/__rpc\/trinca_ask/, x => x.abort()); await lose(p); await swap(p, true, true); await p.waitForSelector('.tv-op', { timeout: 15000 }); await p.waitForTimeout(300); await shot(p, 'escuro-4-pergunta-do-aparelho'); await p.click('.tv-op'); await p.waitForSelector('[data-tv="back"],[data-tv="over"]'); await shot(p, 'escuro-5-resposta');
      if (await p.isVisible('[data-tv="over"]')) { await p.click('[data-tv="over"]'); await p.click('[data-tv="again"]'); } else await p.click('[data-tv="back"]');
      await p.waitForTimeout(600); const at = await p.evaluate(() => window.TV_DUPLO()); await p.waitForTimeout(300); await shot(p, 'escuro-6-duas-especiais'); await p.mouse.click(...at[0]); await p.mouse.click(...at[1]); await p.waitForTimeout(330); await shot(p, 'escuro-7-choque-duplo'); await p.waitForTimeout(3000);
      assert.strictEqual(await p.evaluate(() => JSON.parse(localStorage.getItem(Object.keys(localStorage).find(k => k.startsWith('m_trinca_')))).st.pair), 1);
    })()];
  await Promise.all(jobs); assert.deepStrictEqual(errors, []); await b.close(); await db.end(); console.log('Plantão de Três: tudo certo. Prints em ' + OUT);
})().catch(e => { console.error(e, errors); process.exit(1); });
