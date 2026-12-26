'use strict';
// Jogo de quiz: sair do app durante a pergunta (avisa, depois perde), recarregar para escapar, e os sons sem estourar.
// Uso: com o servidor local no ar, node supabase/test/local/e2e-jogo-saida.js [pasta dos prints]
const assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
const { chromium } = require('playwright'), { Client } = require('pg');
const db = new Client({ connectionString: process.env.TEST_DB || 'postgres://postgres:postgres@localhost/mdev' });
const URL = process.env.APP_URL || 'http://localhost:8787/', OUT = process.argv[2] || '/tmp/shots-jogo-saida', errors = [];
const me = "(select id from profiles where email = 'ana@exemplo.com')";
(async () => {
  fs.mkdirSync(OUT, { recursive: true }); await db.connect(); await db.query('truncate game_rounds, game_players, game_answers, game_seen, game_wallets cascade'); const b = await chromium.launch();
  const pg = await (await b.newContext({ viewport: { width: 360, height: 640 }, deviceScaleFactor: 2, serviceWorkers: 'block', hasTouch: true, isMobile: true })).newPage(); pg.on('pageerror', e => errors.push(e.message));
  const shot = n => pg.screenshot({ path: path.join(OUT, n + '.png') }), pos = async () => (await db.query(`select pos, away, hits from game_players where user_id = ${me}`)).rows[0];
  const hide = on => pg.evaluate(h => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => h }); document.dispatchEvent(new Event('visibilitychange')); }, on);
  const out = async ms => { await hide(true); await pg.waitForTimeout(ms); await hide(false); }, ready = () => pg.waitForSelector('.jg-o:not([aria-disabled])'), next = async () => { await pg.waitForTimeout(650); await pg.press('.jg-ex .btn', 'Enter'); await ready(); };
  await pg.goto(URL); await pg.click('a.btn.gh[href="#entrar"]'); await pg.fill('#email', 'ana@exemplo.com'); await pg.fill('#senha', 'demo1234'); await pg.click('#lgBtn'); await pg.waitForSelector('#feedL .post:not(.sk)');
  await pg.goto(URL + '#jogo'); await pg.click('[data-j="solo"]'); await pg.click('.jg-th.all'); await pg.waitForSelector('#jgN b'); assert.match(await pg.innerText('.jg-st'), /Fique no app/); await pg.waitForTimeout(600); await shot('1-contagem'); await ready();
  await out(700); await pg.waitForTimeout(500); assert.strictEqual((await pos()).away, 0, 'saída rápida não conta');
  await out(2300); await pg.waitForSelector('#toast:has-text("Se sair de novo")'); await pg.waitForTimeout(400); await shot('2-aviso'); assert.deepStrictEqual(await pos(), { pos: 0, away: 1, hits: 0 }); await pg.click('.jg-o[data-o="0"]'); await pg.waitForSelector('.jg-ex'); await out(2300); await pg.waitForTimeout(400); assert.strictEqual((await pos()).away, 1, 'fora da pergunta pode sair');
  await next(); await out(2300); await pg.waitForSelector('.jg-ex:has-text("Você saiu do jogo e perdeu esta")'); await pg.waitForTimeout(500); await shot('3-perdeu'); assert.deepStrictEqual([(await pos()).pos, (await pos()).away], [2, 2]);
  // o app foi fechado e abriu de novo na volta: conta igual
  await next(); await hide(true); await pg.waitForTimeout(2300); await pg.reload(); await pg.waitForSelector('.jg-ex:has-text("Você saiu do jogo e perdeu esta")'); assert.strictEqual((await pos()).pos, 3);
  // rodada normal: perder só o foco não pune
  const blur = async ms => { await pg.evaluate(() => dispatchEvent(new Event('blur'))); await pg.waitForTimeout(ms); await pg.evaluate(() => dispatchEvent(new Event('focus'))); };
  await next(); await blur(2300); await pg.waitForTimeout(400); assert.strictEqual((await pos()).away, 3, 'na rodada normal o foco não conta'); await pg.click('.jg-top [data-j="leave"]'); await pg.click('[data-j="quit"]'); await pg.waitForSelector('.jg-2');
  // Desafio Mestre: algo por cima do jogo (sem sair dele) custa a pergunta e uma vida já na primeira vez; foco perdido por um instante, não
  await db.query('delete from game_players; delete from game_rounds'); await db.query(`update game_wallets set bonus = 5; insert into game_stats(user_id, xp) values (${me}, 700) on conflict (user_id) do update set xp = 700`); await pg.reload(); await pg.click('.jg-ms'); await pg.waitForSelector('#sheet:has-text("Sem pesquisar")'); await pg.waitForTimeout(500); await shot('4-mestre-regra');
  await pg.click('[data-j="masterGo"]'); await pg.waitForSelector('.jg-st:has-text("abrir a busca do Google")'); await pg.waitForTimeout(600); await shot('5-mestre-contagem'); await ready(); await blur(700); await pg.waitForTimeout(400); assert.deepStrictEqual(await pos(), { pos: 0, away: 0, hits: 0 }, 'um instante não conta');
  await blur(2300); await pg.waitForSelector('.jg-ex:has-text("Você saiu: perdeu a pergunta e 1 vida")'); await pg.waitForTimeout(500); await shot('6-mestre-perdeu'); assert.strictEqual(await pg.locator('#jgHs .off').count(), 1); assert.deepStrictEqual(await pos(), { pos: 1, away: 1, hits: 0 });
  await blur(2300); await pg.waitForTimeout(400); assert.strictEqual((await pos()).away, 1, 'na explicação pode sair'); await next(); await out(2300); await pg.waitForSelector('.jg-ex:has-text("Você saiu: perdeu")'); assert.strictEqual((await pos()).pos, 2);
  // som: liga, desliga e a escolha fica
  const lab = () => pg.getAttribute('.jg-top [data-j="som"]', 'aria-label'); assert.match(await lab(), /Desligar/); await pg.click('.jg-top [data-j="som"]'); assert.match(await lab(), /^Ligar/); await pg.reload(); await pg.waitForSelector('.jg-top'); assert.match(await lab(), /^Ligar/);
  // cada som, tocado fora do alto-falante: tem volume e não estoura
  const src = fs.readFileSync(path.join(__dirname, '../../../jogo.js'), 'utf8'), code = src.slice(src.indexOf('let som = true'), src.indexOf('function beep('));
  const lab2 = await (await b.newContext()).newPage(), vol = await lab2.evaluate(async c => {
    const r = {}; for (const [k, a] of [['tap'], ['tick'], ['go'], ['ok', 1], ['ok', 6], ['no'], ['time'], ['hurry', 5], ['hurry', 3], ['hurry', 1], ['win'], ['end'], ['shake'], ['open'], ['spin'], ['fire', 2], ['fire', 3], ['fire', 4], ['fire', 5], ['cold'], ['call']]) {
      const x = new OfflineAudioContext(1, 44100 * 3.2, 44100); new Function('ctx', 'k', 'a', c + '; audio(ctx); SND[k](a);')(x, k, a); const d = (await x.startRendering()).getChannelData(0); let p = 0, m = 0; for (let i = 0; i < d.length; i++) p = Math.max(p, Math.abs(d[i])); for (let i = 0; i + 4410 < d.length; i += 2205) { let s = 0; for (let j = 0; j < 4410; j++) s += d[i + j] ** 2; m = Math.max(m, Math.sqrt(s / 4410)); } r[k + (a || '')] = [+p.toFixed(2), +m.toFixed(3)];
    } return r;
  }, code);
  console.log('pico e volume', JSON.stringify(vol)); for (const [k, [p, m]] of Object.entries(vol)) { assert.ok(p <= 1, k + ' estoura'); assert.ok(p > .2 && m > (k === 'tap' || k === 'spin' ? .03 : .08), k + ' baixo demais'); }
  assert.deepStrictEqual(errors, []); await b.close(); await db.end(); console.log('ok: saída do app e sons');
})().catch(e => { console.error(e, errors); process.exit(1); });
