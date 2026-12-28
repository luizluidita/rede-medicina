'use strict';
// Giro Vital: a dica do fim da fase (vencida e perdida), a lista de dicas, a volta dela como pergunta no quiz e o jogo sem internet.
// Uso: com stubs.sql + schema.sql + demo.sql + test/banco.js no banco local (e linhas em reval_hints) e o servidor no ar, node supabase/test/local/e2e-giro-dicas.js [pasta dos prints] [light|dark]
const assert = require('node:assert'), fs = require('node:fs'), path = require('node:path'), { chromium } = require('playwright'), { Client } = require('pg'), { byId } = require('../banco.js');
const URL = process.env.APP_URL || 'http://localhost:8787/', OUT = process.argv[2] || '/tmp/shots-giro-dicas', errors = [];
(async () => {
  fs.mkdirSync(OUT, { recursive: true }); const db = new Client({ connectionString: process.env.DEV_DB || 'postgres://postgres:postgres@localhost/mdev' }); await db.connect(); const b = await chromium.launch();
  const uid = (await db.query("select id from auth.users where email = 'bruno@exemplo.com'")).rows[0].id; for (const t of ['game_tips', 'game_seen']) await db.query(`delete from ${t} where user_id = $1`, [uid]); await db.query('delete from game_rounds where owner_id = $1', [uid]);
  const c = await b.newContext({ viewport: { width: 360, height: 694 }, serviceWorkers: 'block', hasTouch: true, isMobile: true, deviceScaleFactor: 2, colorScheme: process.argv[3] || 'light' }), p = await c.newPage(); p.setDefaultTimeout(15000); p.on('pageerror', e => errors.push(e.stack));
  await c.route(/giro\.js/, async r => { const x = await r.fetch(); r.fulfill({ response: x, body: (await x.text()).replace('return { entry, home, stop,', 'window.GT = { won, lost, get dc() { return S.dc; }, get n() { return L && L.n; } }; return { entry, home, stop,') }); });
  const tap = s => p.evaluate(q => document.querySelector(q).click(), s), shot = n => p.screenshot({ path: path.join(OUT, n + '.png') }), fits = () => p.evaluate(() => { const v = document.querySelector('#giV'); return v.scrollHeight - v.clientHeight; });
  await p.goto(URL); await p.click('a.btn.gh[href="#entrar"]'); await p.fill('#email', 'bruno@exemplo.com'); await p.fill('#senha', 'demo1234'); await p.click('#lgBtn'); await p.waitForSelector('#feedL .post:not(.sk)');
  await p.goto(URL + '#quizzes'); await p.click('.gi-e'); await p.waitForSelector('#giPl'); await tap('[data-gi=facts]'); await tap('[data-gi=facts][data-t="8"]'); await p.waitForFunction(() => /ficam guardadas/.test(document.querySelector('#giHl').textContent)); await shot('0-vazia'); await tap('.gi-m>.btn.w[data-gi=map]');
  const seen = [];
  await tap('[data-gi=map]').catch(() => {}); await tap('.gi-m>.btn[data-gi=play]');
  for (const [i, f] of ['lost', 'lost', 'lost', 'won'].entries()) {
    if (i) await tap('[data-gi=again]'); await p.waitForFunction(() => window.GT.dc && document.querySelector('#giV').hidden && !document.querySelector('#giGo').disabled); await p.evaluate(k => window.GT[k](), f); await p.waitForSelector('.gi-hi');
    await p.waitForTimeout(900); seen.push(await p.textContent('.gi-hi')); console.log(f, 'sobra', await fits()); await shot(`${i + 1}-${f}`);
  }
  assert.match(seen[0], /^Caiu no Revalida 20\d\d\/\d, questão \d+/); assert.match(seen[1], /^Dica do quiz/); assert.equal(new Set(seen).size, 4);
  await p.reload(); await p.goto(URL + '#quizzes'); await p.waitForSelector('.gi-e'); await p.click('.gi-e'); await p.waitForSelector('#giPl'); await tap('[data-gi=facts]'); await tap('[data-gi=facts][data-t="8"]'); await p.waitForSelector('.gi-hi'); assert.equal(await p.locator('.gi-hi').count(), 4); await shot('5-lista');
  // Sem internet: a fase termina normal, sem dica
  await p.route(/tip_/, r => r.abort()); await tap('.gi-m>.btn.w[data-gi=map]'); await p.waitForSelector('#giPl'); await tap('.gi-m>.btn[data-gi=play]'); await p.waitForFunction(() => document.querySelector('#giV').hidden && !document.querySelector('#giGo').disabled); await p.evaluate(() => { window.GT.lost(); }); assert.equal(await p.locator('.gi-hi').count(), 0); assert.ok(await p.locator('[data-gi=again]').count());
  await tap('[data-gi=map]'); await p.waitForSelector('#giPl'); await tap('[data-gi=facts]'); await tap('[data-gi=facts][data-t="8"]'); await p.waitForFunction(() => /Não deu para buscar/.test(document.querySelector('#giHl').textContent)); await p.unroute(/tip_/);
  // No quiz, a pergunta da dica volta e o app lembra de onde veio
  await db.query('insert into game_wallets(user_id, bonus, fichas) values ($1, 60, 60) on conflict (user_id) do update set bonus = 60', [uid]);
  await p.goto(URL + '#quizzes'); await p.reload(); await p.waitForSelector('.jg-e'); await p.click('.jg-e'); await p.click('[data-j="solo"]'); await p.waitForSelector('.jg-th'); await p.click('.jg-th >> nth=0'); let said = 0;
  for (let i = 0; i < 10; i++) {
    await p.waitForSelector('.jg-o:not([aria-disabled])'); const pos = +(await p.textContent('#jgPos')).match(/\d+/)[0] - 1, { x } = (await db.query('select qs->$2::int x from game_rounds where owner_id = $1 order by id desc limit 1', [uid, pos])).rows[0], ok = x.ord.indexOf(byId.get(x.id).answer);
    const mine = (await db.query('select 1 from game_tips where user_id = $1 and qid = $2', [uid, x.id])).rowCount; await p.click(`.jg-o[data-o="${ok}"]`); await p.waitForSelector('.jg-ex'); assert.equal(await p.locator('.jg-tip').count(), mine); if (mine && !said++) { await p.waitForTimeout(500); await shot('6-quiz'); }
    await p.waitForTimeout(550); await p.press('.jg-ex .btn', 'Enter');
  } assert.ok(said >= 1, 'a dica voltou como pergunta'); console.log('voltaram', said);
  await b.close(); await db.end(); assert.deepEqual(errors, []); console.log('ok');
})().catch(e => { console.error(e, errors); process.exit(1); });
