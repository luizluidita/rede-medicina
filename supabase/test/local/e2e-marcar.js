'use strict';
// Marcar pessoas com @ no comentário: lista ao digitar, link para o perfil, aviso no sino e autor anônimo protegido.
// Uso: com o servidor local no ar (npm run dev), node supabase/test/local/e2e-marcar.js [pasta dos prints]
const assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
const { chromium } = require('playwright'), { Client } = require('pg');
const db = new Client({ connectionString: process.env.TEST_DB || 'postgres://postgres:postgres@localhost/mdev' });
const URL_ = process.env.APP_URL || 'http://localhost:8787/', OUT = process.argv[2] || '/tmp/shots-marcar', errors = [];
(async () => {
  fs.mkdirSync(OUT, { recursive: true }); await db.connect(); await db.query('delete from notices'); // os exemplos já trazem avisos
  const uid = async e => (await db.query('select id from auth.users where email = $1', [e])).rows[0].id, sofia = await uid('sofia@exemplo.com'), diego = await uid('diego@exemplo.com');
  const post = async (u, t, anon) => (await db.query("insert into posts(user_id, type, text, anon, comments_open, created_at) values ($1, 'text', $2, $3, true, _now()) returning id", [u, t, anon])).rows[0].id;
  const id = await post(sofia, 'Alguém tem resumo de Fisiologia renal para a prova de sexta?', false), an = await post(sofia, 'Estou com medo da prova oral. Alguém mais?', true);
  await db.query('insert into comments(post_id, user_id, text, created_at) values ($1, $2, $3, _now())', [id, await uid('ana@exemplo.com'), 'Eu tenho uma parte, mando mais tarde.']);
  const browser = await chromium.launch();
  const open = async (email, o = {}) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, serviceWorkers: 'block', hasTouch: true, isMobile: true, ...o }); ctx.setDefaultTimeout(7000);
    const pg = await ctx.newPage(); pg.on('pageerror', e => errors.push(email + ': ' + e.message));
    await pg.goto(URL_); await pg.click('a.btn.gh[href="#entrar"]'); await pg.fill('#email', email); await pg.fill('#senha', 'demo1234'); await pg.click('#lgBtn'); await pg.waitForSelector('#feedL .post:not(.sk)'); return pg;
  };
  const shot = async (pg, n) => { await pg.waitForTimeout(450); await pg.screenshot({ path: path.join(OUT, n + '.png') }); };
  const sheet = async (pg, p) => { await pg.evaluate(h => { location.hash = h; }, 'post/' + p); await pg.waitForSelector(`#postC [data-a="cmt"][data-id="${p}"]`); await pg.click('#postC [data-a="cmt"]'); await pg.waitForSelector('#cmI'); };
  const val = pg => pg.inputValue('#cmI'), hid = pg => pg.waitForSelector('#cmAt', { state: 'hidden' });

  // Lista ao digitar @: quem está na conversa vem primeiro; filtra pelo nome, sem acento; tocar completa no lugar certo
  const lucas = await open('lucas@exemplo.com'); await sheet(lucas, id);
  await lucas.click('#cmI'); await lucas.keyboard.type('Oi @'); await lucas.waitForSelector('#cmAt button'); await shot(lucas, '1-lista');
  assert.deepStrictEqual((await lucas.locator('#cmAt b').allTextContents()).slice(0, 2), ['Ana Benítez', 'Sofía Vera']); assert.ok(!(await lucas.textContent('#cmAt')).includes('Lucas'));
  await lucas.keyboard.type('die'); await lucas.waitForFunction(() => document.querySelectorAll('#cmAt button').length === 1); await shot(lucas, '2-filtro');
  await lucas.click('#cmAt button'); assert.strictEqual(await val(lucas), 'Oi @diego.ramirez '); await hid(lucas); assert.ok(await lucas.evaluate(() => document.activeElement.id === 'cmI'), 'o teclado continua aberto');
  await lucas.keyboard.type('e a@b.com'); await lucas.waitForTimeout(350); assert.ok(await lucas.isHidden('#cmAt'), 'e-mail não abre a lista');
  await lucas.fill('#cmI', '@sof tem?'); await lucas.evaluate(() => { const i = document.querySelector('#cmI'); i.setSelectionRange(4, 4); i.dispatchEvent(new Event('input', { bubbles: true })); });
  await lucas.waitForSelector('#cmAt button:has-text("Sofía")'); await lucas.click('#cmAt button'); assert.strictEqual(await val(lucas), '@sofia.vera tem?', 'marca no meio do texto');
  await lucas.fill('#cmI', ''); await lucas.keyboard.type('@zzzz'); await lucas.waitForTimeout(400); assert.ok(await lucas.isHidden('#cmAt'));
  await lucas.fill('#cmI', '@diego.ramirez você ainda tem o da @sofia.vera?'); await lucas.click('#cmF .send'); await lucas.waitForSelector('#cmsL .at-u');
  assert.deepStrictEqual(await lucas.locator('#cmsL .at-u').allTextContents(), ['@diego.ramirez', '@sofia.vera']); await shot(lucas, '3-comentario');
  await sheet(lucas, an); await lucas.fill('#cmI', '<b>oi</b> @ana.benitez. Vale @ninguem?'); await lucas.click('#cmF .send'); await lucas.waitForSelector('#cmsL .at-u');
  assert.strictEqual(await lucas.locator('#cmsL p b').count(), 0); assert.strictEqual(await lucas.textContent('#cmsL p'), '<b>oi</b> @ana.benitez. Vale @ninguem?'); assert.strictEqual(await lucas.locator('#cmsL .at-u').count(), 1);
  await lucas.keyboard.press('Escape'); await sheet(lucas, id);
  await lucas.click('#cmsL .at-u'); await lucas.waitForFunction(d => location.hash === '#perfil/' + d, diego); await lucas.waitForSelector('#pfUn:has-text("diego.ramirez")'); await lucas.waitForSelector('#shw', { state: 'hidden' });

  // A pessoa marcada vê no sino e o toque leva à publicação
  const dg = await open('diego@exemplo.com', { colorScheme: 'dark' }); await dg.waitForSelector('#bellN:has-text("1")'); await dg.click('#bell'); await dg.waitForSelector('#avL .nt:has-text("marcou você em um comentário")'); await shot(dg, '4-sino');
  await dg.click('#avL .nt:has-text("marcou você")'); await dg.waitForSelector('#poCm .at-u'); await sheet(dg, id); await dg.click('#cmI'); await dg.keyboard.type('@'); await dg.waitForSelector('#cmAt button'); await shot(dg, '5-escuro');

  // Post anônimo: o autor marca e o aviso não diz quem é
  const so = await open('sofia@exemplo.com'); await sheet(so, an); await so.fill('#cmI', '@diego.ramirez me ajuda?'); await so.click('#cmF .send'); await so.waitForSelector('#cmsL .at-u');
  await dg.evaluate(() => { location.hash = 'avisos'; }); await dg.waitForSelector('#avL .nt:has-text("Autor (anônimo) marcou você")'); await shot(dg, '6-anonimo'); const row = dg.locator('#avL .nt:has-text("Autor (anônimo)")'); assert.strictEqual(await row.locator('.av').count(), 0); assert.ok(!/Sof/.test(await row.innerHTML()) && !(await row.innerHTML()).includes(sofia));

  // Computador: setas e Enter escolhem, Esc fecha só a lista; tela estreita não estoura
  const pc = await open('lucas@exemplo.com', { viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false }); await sheet(pc, id); await pc.click('#cmI'); await pc.keyboard.type('@'); await pc.waitForSelector('#cmAt button');
  await pc.keyboard.press('ArrowDown'); await pc.keyboard.press('ArrowDown'); const u = await pc.getAttribute('#cmAt [aria-selected=true]', 'data-u'); await pc.keyboard.press('Enter'); assert.strictEqual(await val(pc), `@${u} `);
  await pc.keyboard.type('@'); await pc.waitForSelector('#cmAt button'); await pc.keyboard.press('Escape'); await hid(pc); assert.ok(await pc.isVisible('#cmI'));
  const sm = await open('lucas@exemplo.com', { viewport: { width: 320, height: 568 } }); await sheet(sm, id); await sm.click('#cmI'); await sm.keyboard.type('@'); await sm.waitForSelector('#cmAt button'); await shot(sm, '7-320');
  assert.ok(await sm.evaluate(() => { const r = document.querySelector('#cmF').getBoundingClientRect(); return document.documentElement.scrollWidth <= innerWidth && r.bottom <= innerHeight; }), 'campo à vista');
  assert.deepStrictEqual(errors, []); console.log('ok: marcar'); await browser.close(); await db.end();
})().catch(e => { console.error(e); process.exit(1); });
