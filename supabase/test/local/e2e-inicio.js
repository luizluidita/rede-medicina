'use strict';
// Início: puxar para atualizar e "Em alta na semana", no navegador (Playwright) contra o servidor local.
// Antes: banco com stubs.sql + schema.sql + demo.sql e o server.js no ar (mesmo TEST_DB).
// Uso: node supabase/test/local/e2e-inicio.js [pasta-para-prints]
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const { Pool } = require('pg');

const URL = process.env.APP_URL || 'http://localhost:8787/';
const OUT = process.argv[2] || '';
const FONTS = process.env.FONTS_DIR || '';
const db = new Pool({ connectionString: process.env.TEST_DB || 'postgres://postgres:postgres@localhost/mdev' });
const errors = [];
const S = n => console.log('· ' + n);

(async () => {
  if (OUT) fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: OUT ? 2 : 1, serviceWorkers: 'block', hasTouch: true, isMobile: true, colorScheme: process.env.DARK ? 'dark' : 'light' });
  await ctx.route(/fonts\.googleapis\.com/, r => (FONTS ? r.fulfill({ contentType: 'text/css', body: fs.readFileSync(path.join(FONTS, 'fonts.css'), 'utf8') }) : r.abort()));
  await ctx.route(/fonts\.gstatic\.com\/local\//, r => r.fulfill({ contentType: 'font/woff2', body: fs.readFileSync(path.join(FONTS, r.request().url().split('/local/')[1])) }));
  const pg = await ctx.newPage(), cdp = await ctx.newCDPSession(pg);
  pg.on('pageerror', e => errors.push(e.message));
  const shot = async n => { if (OUT) { await pg.waitForTimeout(400); await pg.screenshot({ path: path.join(OUT, n + '.png') }); } };
  const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  const drag = async (x, y, dx, dy, up = true) => { await touch('touchStart', x, y); for (let i = 1; i <= 10; i++) { await touch('touchMove', x + dx * i / 10, y + dy * i / 10); await pg.waitForTimeout(16); } if (up) await touch('touchEnd'); };
  let loads = 0; pg.on('request', r => { if (/rpc\/feed\b/.test(r.url())) loads++; });
  const order = () => pg.$$eval('#feedL :is(.post[id],.hr)', l => l.map(x => +(x.dataset.hr || x.id.slice(1))));
  const hot = () => pg.$$eval('#feedL .hot .hr', l => l.map(x => +x.dataset.hr));
  const newPost = async (t, likes = 0) => {
    const { rows: [p] } = await db.query("insert into posts (user_id, type, text, created_at) select id, 'text', $1, (extract(epoch from now())*1000)::bigint from profiles where email = 'diego@exemplo.com' returning id", [t]);
    if (likes) await db.query('insert into reactions (user_id, post_id, value, created_at) select id, $1, 1, (extract(epoch from now())*1000)::bigint from profiles limit $2', [p.id, likes]);
    return +p.id;
  };
  const pull = async () => { const n = loads; await pg.evaluate(() => scrollTo(0, 0)); await drag(200, 300, 0, 240); await pg.waitForFunction(() => !document.querySelector('#ptr').classList.contains('spin')); assert.strictEqual(loads, n + 1, 'puxar carrega o feed uma vez'); };

  const setViewed = async l => { // troca o que o aparelho guarda como já visto e abre o app de novo
    const uid = (await db.query("select id from profiles where email = 'sofia@exemplo.com'")).rows[0].id;
    await pg.evaluate(([k, v]) => localStorage.setItem(k, v), ['m_viewed_' + uid, JSON.stringify(l)]);
    await pg.reload(); await pg.waitForSelector('#feedL .post[id]');
  };

  S('primeira entrada');
  await db.query("delete from reactions where user_id = (select id from profiles where email = 'sofia@exemplo.com')"); // quem já reagiu não recebe o post em destaque
  await pg.goto(URL); await pg.click('a.btn.gh[href="#entrar"]');
  await pg.fill('#email', 'sofia@exemplo.com'); await pg.fill('#senha', 'demo1234'); await pg.click('#lgBtn');
  await pg.waitForSelector('#feedL .post[id]');
  let o = await order();
  assert.strictEqual(new Set(o).size, o.length, 'nenhum post repetido');
  const h1 = await hot(); assert.ok(h1.length >= 1 && h1.length <= 2);
  await shot('1-entrada');

  S('novo no topo, em alta logo abaixo');
  await setViewed([]);
  const a = await newPost('Alguém tem resumo de histologia para trocar?');
  await pg.evaluate(() => scrollTo(0, 0)); await drag(200, 300, 0, 200, false); await shot('2-puxando'); await touch('touchEnd');
  await pg.waitForSelector('#p' + a);
  await pg.waitForFunction(() => !document.querySelector('#ptr').classList.contains('spin'));
  o = await order(); const h2 = await hot();
  assert.strictEqual(o[0], a); assert.strictEqual(o[1], h2[0]); assert.strictEqual(new Set(o).size, o.length);
  const rest = o.filter(x => x !== a && !h2.includes(x)); assert.deepStrictEqual(rest, [...rest].sort((x, y) => y - x), 'o resto continua por data');
  await shot('3-novo-e-em-alta');

  S('post visto sai do Em alta');
  for (const id of h2) { await pg.evaluate(i => document.querySelector(`#feedL [data-hr="${i}"]`).scrollIntoView({ block: 'center' }), id); await pg.waitForTimeout(1400); }
  await pull();
  for (const id of h2) assert.ok(!(await hot()).includes(id), 'já visto não volta');
  o = await order(); for (const id of h2) assert.ok(o.includes(id), 'mas continua na lista por data');

  S('puxão curto, de lado e fora do topo não atualizam');
  let n = loads;
  await pg.evaluate(() => scrollTo(0, 0)); await drag(200, 300, 0, 60); await drag(300, 300, -200, 40);
  await pg.evaluate(() => scrollTo(0, 500)); await drag(200, 300, 0, 200); await pg.waitForTimeout(300);
  assert.strictEqual(loads, n);
  assert.strictEqual(await pg.$eval('#ptr', x => getComputedStyle(x).opacity), '0');

  S('tudo visto: avisa');
  await setViewed([...Array(500).keys()]);
  await pull(); assert.strictEqual((await hot()).length, 0);
  assert.match(await pg.textContent('#toast'), /já viu tudo/); await shot('4-tudo-visto');

  S('ranking fora do ar não derruba o Início');
  await ctx.route(/rpc\/ranking/, r => r.abort());
  const b = await newPost('Prova de anatomia adiada para sexta.');
  await pull(); assert.strictEqual((await order())[0], b);
  await ctx.unroute(/rpc\/ranking/);

  S('sem internet: mantém a lista e avisa');
  await ctx.route(/rpc\//, r => r.abort()); const antes = await order(); await pull();
  assert.deepStrictEqual(await order(), antes); await ctx.unroute(/rpc\//);

  S('o navegador não recarrega a página no Início, só fora dele');
  assert.ok(await pg.evaluate(() => document.documentElement.classList.contains('ptr')));
  await pg.click('#nav a[data-n="turma"]'); await pg.waitForSelector('#s-turma:not([hidden])');
  assert.ok(!await pg.evaluate(() => document.documentElement.classList.contains('ptr')));

  await db.query('delete from posts where id = any($1)', [[a, b]]);
  await browser.close(); await db.end();
  assert.deepStrictEqual(errors, []);
  console.log('OK');
})().catch(e => { console.error(e); process.exit(1); });
