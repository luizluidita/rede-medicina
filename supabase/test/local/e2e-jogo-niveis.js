'use strict';
// Jogo de quiz: níveis (tempo, tamanho e pontos), descanso das perguntas, Como funciona e Desafio Mestre.
// Uso: com o servidor local no ar, node supabase/test/local/e2e-jogo-niveis.js [pasta dos prints]. Pode rodar junto com os outros, em outro banco e porta.
const assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
const { chromium } = require('playwright'), { Client } = require('pg');
const db = new Client({ connectionString: process.env.TEST_DB || 'postgres://postgres:postgres@localhost/mdev' });
const URL = process.env.APP_URL || 'http://localhost:8787/', OUT = process.argv[2] || '/tmp/shots-jogo-niveis', errors = [], { byId: bank } = require('../banco.js');
const one = async (q, a) => (await db.query(q, a)).rows[0], rid = pg => +pg.url().split('jogo/')[1];
let B, leaks = [];
async function open(browser, email, opt = {}) {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 640 }, deviceScaleFactor: 2, serviceWorkers: 'block', hasTouch: true, isMobile: true, ...opt }), pg = await ctx.newPage(); pg.on('pageerror', e => errors.push(email + ': ' + e.message));
  // Enquanto a pergunta está na tela, nada do que chega diz qual é a certa.
  pg.on('response', async r => { if (!/__rpc\/game_(next|solo|master|home|go)/.test(r.url())) return; const t = await r.text().catch(() => ''); if (/"(right|answer|explain)":/.test(t) && !/"done": ?true/.test(t)) leaks.push(r.url() + t.slice(0, 300)); });
  await pg.goto(URL); await pg.click('a.btn.gh[href="#entrar"]'); await pg.fill('#email', email); await pg.fill('#senha', 'demo1234'); await pg.click('#lgBtn'); await pg.waitForSelector('#feedL .post:not(.sk)'); return pg;
}
const shot = async (pg, n, ms = 450, full) => { await pg.waitForTimeout(ms); await pg.screenshot({ path: path.join(OUT, n + '.png'), fullPage: !!full }); };
const quick = id => db.query('update game_players set starts_at = _now() + 300 where round_id = $1 and starts_at > _now()', [id]);
const ready = pg => pg.waitForSelector('.jg-o:not([aria-disabled])');
const over = pg => pg.evaluate(() => document.querySelector('#jgP').offsetHeight - document.querySelector('#s-partida').clientHeight);
async function reply(pg, good) {
  await ready(pg); const pos = +(await pg.textContent('#jgPos')).match(/\d+/)[0] - 1, { x } = await one('select qs->$2::int x from game_rounds where id = $1', [rid(pg), pos]), ok = x.ord.indexOf(bank.get(x.id).answer);
  await pg.click(`.jg-o[data-o="${good ? ok : (ok + 1) % x.ord.length}"]`); await pg.waitForSelector('.jg-ex');
}
const cont = async pg => { await pg.waitForTimeout(550); await pg.press('.jg-ex .btn', 'Enter'); };
const hub = async pg => { await pg.evaluate(() => { location.hash = 'jogo'; }); await pg.waitForSelector('.jg-2'); await pg.waitForTimeout(400); };
(async () => {
  fs.mkdirSync(OUT, { recursive: true }); await db.connect(); await db.query("truncate game_rounds, game_players, game_answers, game_stats, game_weeks, game_seen; delete from notices where kind = 'duel'");
  const browser = B = await chromium.launch(), [a, d] = await Promise.all([open(browser, 'ana@exemplo.com'), open(browser, 'diego@exemplo.com', { colorScheme: 'dark' })]);
  // Início: Mestre fechado, com o progresso; Como funciona cabe na tela
  await hub(a); await a.waitForSelector('.jg-ms.lk:has-text("Abre no nível 4. Faltam 600 XP")'); await shot(a, '01-inicio'); await a.click('[data-j="how"]'); await a.waitForSelector('#sheet:has-text("Como funciona")'); await shot(a, '02-como-funciona'); assert.ok(await a.evaluate(() => { const s = document.querySelector('#sheet'); return s.scrollHeight <= s.clientHeight + 1; }), 'cabe sem rolar'); await a.click('[data-j="stay"]'); await a.waitForSelector('#shw', { state: 'hidden' });
  // Cada nível diz o que muda, no solo e no duelo
  await a.click('[data-j="solo"]'); for (const [k, t] of [['', '10 perguntas · 12 a 20 s cada'], ['facil', '10 perguntas · 20 s cada'], ['media', 'Até 15 perguntas · 15 s cada · pontos x1,5'], ['dificil', 'Até 20 perguntas · 12 s cada · pontos x2']]) { await a.click(`[data-j="lv"][data-k="${k}"]`); await a.waitForSelector(`#sheet .jg-nt:has-text("${t}")`); } await shot(a, '03-dificil');
  await a.keyboard.press('Escape'); await a.waitForSelector('#shw', { state: 'hidden' }); await a.click('[data-j="duel"]'); await a.selectOption('#jgLv', 'dificil'); await a.waitForSelector('#jgLvN:has-text("Até 20 perguntas · 12 s cada")'); await a.selectOption('#jgTh', 'Tecido muscular'); await a.waitForSelector('#jgLvN:has-text("do nível")'); await shot(a, '04-duelo-nivel'); await a.keyboard.press('Escape'); await a.waitForSelector('#shw', { state: 'hidden' });
  // Rodada difícil: 20 perguntas, 12 s, x2; barra cheia no começo
  await a.click('[data-j="solo"]'); await a.click('.jg-th.all'); await a.waitForSelector('#jgN'); await shot(a, '05-contagem', 700); const id = rid(a); await db.query(`update game_rounds set qs = (select jsonb_agg(x order by q.kind in ('foto','pistas'), length(q.q) + length(q.options::text)) from jsonb_array_elements(qs) x join game_questions q on q.id = x->>'id') where id = $1`, [id]); await ready(a);
  assert.match(await a.textContent('#jgPos'), /1 de 20/); assert.match(await a.textContent('.jg-ql'), /Difícilx2/); const s0 = +(await a.textContent('#jgS')); assert.ok(s0 <= 12 && s0 >= 10, 's0 ' + s0); assert.ok(await a.evaluate(() => { const b = document.querySelector('.jg-t .jg-b').getBoundingClientRect(), i = document.querySelector('#jgTb').getBoundingClientRect(); return i.width / b.width > .8; })); assert.ok(await over(a) <= 0); await shot(a, '06-pergunta-x2');
  await reply(a, true); assert.ok(+(await one('select points p from game_players where round_id = $1', [id])).p > 1500); await shot(a, '07-acerto-x2'); await cont(a);
  // Tempo acaba em 12 s, não em 20 (a última, comprida, tem mais)
  await ready(a); const t0 = Date.now(); await a.waitForSelector('.jg-ex:has-text("O tempo acabou")', { timeout: 20000 }); assert.ok(Date.now() - t0 < 16000); await cont(a); for (let i = 2; i < 20; i++) { await reply(a, i < 17); assert.ok(await a.evaluate(() => document.querySelector('.jg-ex .btn').offsetHeight >= 44)); await cont(a); }
  await a.waitForSelector('.jg-end'); assert.match(await a.textContent('.jg-sts'), /16\/20/); await shot(a, '08-fim', 1500);
  // Tema quase todo visto: avisa na folha e na contagem
  await db.query("insert into game_seen select p.id, q.id, _now() - 86400000 from profiles p, game_questions q where q.topic = 'Coração' on conflict do nothing"); await hub(a); await a.click('[data-j="solo"]'); await a.click('[data-j="lv"][data-k=""]'); await a.waitForSelector('.jg-th:has-text("Coração"):has-text("10 perguntas, algumas repetidas")'); await shot(a, '09-repetidas'); await a.click('.jg-th:has-text("Coração")'); await a.waitForSelector('#jgP:has-text("algumas vão repetir")'); await shot(a, '10-contagem-repete', 200);
  await a.click('.jg-top [data-j="leave"]'); await a.click('[data-j="quit"]'); await a.waitForSelector('.jg-2');

  // Desafio Mestre (uma pessoa em cada tema): corações, fim no terceiro erro, marca e medalha
  await db.query("insert into game_stats(user_id, xp) select id, 700 from profiles on conflict (user_id) do update set xp = 700"); await db.query("update game_seen set at = 0");
  for (const [pg, n, miss] of [[a, 'claro', [2, 6, 17]], [d, 'escuro', [0, 1, 2]]]) {
    await pg.evaluate(() => { location.hash = 'feed'; }); await hub(pg); await pg.waitForSelector('.jg-ms:has-text("Restam 3 tentativas hoje")'); await shot(pg, 'm1-inicio-' + n, 450, true); await pg.click('.jg-ms'); await pg.waitForSelector('[data-j="masterGo"]'); await shot(pg, 'm2-folha-' + n); await pg.click('[data-j="masterGo"]'); await pg.waitForSelector('#jgN'); await shot(pg, 'm3-contagem-' + n, 700); await quick(rid(pg)); await pg.reload(); await ready(pg);
    for (let i = 0, m = 0; m < 3; i++) {
      await ready(pg); assert.ok(await over(pg) <= 0, 'cabe'); if (!i) await shot(pg, 'm4-pergunta-' + n); const bad = miss.includes(i); await reply(pg, !bad); if (bad) m++; assert.strictEqual(await pg.locator('#jgHs .off').count(), m); assert.strictEqual(await pg.locator('#jgHs .now').count(), bad ? 1 : 0); if (bad && m < 3) await shot(pg, `m5-erro${m}-` + n, 250); await cont(pg);
    }
    await pg.waitForSelector('.jg-end h2'); await shot(pg, 'm6-fim-' + n, 1500); assert.ok(await pg.evaluate(() => document.querySelector('#s-partida').scrollWidth <= innerWidth));
    if (miss[2] === 17) { assert.match(await pg.textContent('.jg-end'), /Você é Mestre!.*15 acertos.*melhor marca/s); assert.ok(await pg.locator('.jg-nm:has-text("Mestre")').count()); } else assert.match(await pg.textContent('.jg-end h2'), /Acabaram as vidas/);
    await pg.click('.jg-bt [data-j="master"]'); await pg.waitForSelector('#sheet:has-text("Restam 2 tentativas hoje")'); await pg.keyboard.press('Escape'); await pg.waitForSelector('#shw', { state: 'hidden' }); await pg.click('.jg-bt [data-j="leave"]'); await pg.waitForSelector('.jg-ms:has-text("Restam 2")'); assert.strictEqual(await pg.locator('#s-partida.mst').count(), 0);
  }
  await db.query("insert into game_rounds(kind, level, qs, n, status, owner_id, created_at, expires_at) select 'solo', 'mestre', '[]'::jsonb, 30, 'done', owner_id, _now(), 0 from game_rounds where level = 'mestre' union all select 'solo', 'mestre', '[]'::jsonb, 30, 'done', owner_id, _now(), 0 from game_rounds where level = 'mestre'"); await a.click('.jg-ms'); await a.waitForSelector('#sheet:has-text("Amanhã tem mais 3 tentativas")'); assert.strictEqual(await a.locator('[data-j="masterGo"]').count(), 0); await a.click('[data-j="stay"]');
  // Computador e sem animação
  const pc = await open(browser, 'julia@exemplo.com', { viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false, deviceScaleFactor: 1, reducedMotion: 'reduce' }); await hub(pc); await shot(pc, 'p1-inicio'); await pc.click('.jg-ms'); await pc.click('[data-j="masterGo"]'); await ready(pc); await reply(pc, false); await shot(pc, 'p2-erro'); assert.ok(await pc.evaluate(() => parseFloat(getComputedStyle(document.querySelector('#jgHs .now')).animationDuration) < .01));
  for (const w of [320]) { await a.setViewportSize({ width: w, height: 568 }); await a.waitForTimeout(300); assert.ok(await a.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await shot(a, '11-inicio-320', 200, true); }
  assert.deepStrictEqual(leaks, []); assert.deepStrictEqual(errors, []); await browser.close(); await db.end(); console.log('ok: níveis e Desafio Mestre');
})().catch(async e => { console.error(e, errors, leaks); let i = 0; for (const c of B ? B.contexts() : []) for (const p of c.pages()) await p.screenshot({ path: path.join(OUT, `falha-${i++}.png`) }).catch(() => {}); process.exit(1); }); // tela de cada pessoa na hora da falha
