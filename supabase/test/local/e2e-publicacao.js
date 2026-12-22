'use strict';
// Tela da publicação: comentários à vista, lista acompanha enviar/apagar, e apagar pede confirmação.
// Uso: com o servidor local no ar (npm run dev), node supabase/test/local/e2e-publicacao.js
const assert = require('node:assert');
const { chromium } = require('playwright'), { Client } = require('pg');
const db = new Client({ connectionString: process.env.TEST_DB || 'postgres://postgres:postgres@localhost/mdev' });
const URL = process.env.APP_URL || 'http://localhost:8787/', errors = [];
(async () => {
  await db.connect();
  const uid = async e => (await db.query('select id from auth.users where email = $1', [e])).rows[0].id, sofia = await uid('sofia@exemplo.com'), diego = await uid('diego@exemplo.com');
  const post = async ask => (await db.query("insert into posts(user_id, type, ask, text, created_at) values ($1, 'text', $2, E'urgência\\n\\nTexto do teste', _now()) returning id", [sofia, ask])).rows[0].id;
  const say = (p, t) => db.query('insert into comments(post_id, user_id, text, created_at) values ($1, $2, $3, _now())', [p, diego, t]);
  const id = await post(false), ask = await post(true); await say(id, 'Primeiro comentário'); await say(ask, 'Resposta do veterano');
  const browser = await chromium.launch(), ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block', hasTouch: true, isMobile: true });
  const pg = await ctx.newPage(); pg.setDefaultTimeout(7000); pg.on('pageerror', e => errors.push(e.message));
  await pg.goto(URL); await pg.click('a.btn.gh[href="#entrar"]'); await pg.fill('#email', 'sofia@exemplo.com'); await pg.fill('#senha', 'demo1234'); await pg.click('#lgBtn'); await pg.waitForSelector('#feedL .post:not(.sk)');
  const go = h => pg.evaluate(h => { location.hash = h; }, h), n = () => pg.locator('#poCm .cm').count();

  // Comentários aparecem sem abrir a folha, sem o botão de apagar
  await go('#post/' + id); await pg.waitForSelector('#poCm .cm:has-text("Primeiro comentário")'); assert.strictEqual(await pg.locator('#poCm .x').count(), 0);
  // Enviar pela folha atualiza a tela da publicação
  await pg.click('#postC [data-a="cmt"]'); await pg.fill('#cmI', 'Segundo comentário'); await pg.click('#cmF .send'); await pg.waitForSelector('#cmsL .cm:has-text("Segundo comentário")'); assert.strictEqual(await n(), 2);
  // Apagar pergunta antes; Cancelar não apaga; Apagar atualiza a folha e a tela
  const del = () => pg.click('#cmsL .cm:has-text("Primeiro comentário") .x');
  await del(); await pg.waitForSelector('#sheet:has-text("Apagar comentário?")'); await pg.click('#sheet [data-a="cmt"]'); await pg.waitForSelector('#cmsL'); assert.strictEqual(await pg.locator('#cmsL .cm').count(), 2);
  await del(); await pg.click('#sheet [data-a="cmDelOk"]'); await pg.waitForFunction(() => document.querySelectorAll('#cmsL .cm').length === 1); assert.strictEqual(await n(), 1); assert.match(await pg.textContent('#poCm'), /Segundo/);
  await pg.keyboard.press('Escape');

  // Pergunta: a lista mostra a quebra de linha separada; abrir a pergunta já conta como resposta vista
  await go('#turma'); await pg.waitForSelector('#s-turma [data-askn]:not([hidden])'); await go('#veteranos'); await pg.waitForSelector('#vtL .mq:has-text("urgência · Texto do teste")');
  await go('#post/' + ask); await pg.waitForSelector('#poCm .cm:has-text("Resposta do veterano")'); await go('#turma'); await pg.waitForSelector('#s-turma [data-askn]', { state: 'hidden' });
  // Falha ao buscar os comentários não derruba a publicação
  await pg.evaluate(() => { const f = window.M_API; window.M_API = (m, u, b) => /comments$/.test(u) ? Promise.reject(new Error('teste')) : f(m, u, b); });
  await go('#post/' + id); await pg.waitForSelector('#postC .post'); await pg.waitForTimeout(400); assert.strictEqual(await n(), 0); assert.ok(await pg.isVisible('#postC .post'));
  assert.deepStrictEqual(errors, []); await browser.close(); await db.end(); console.log('ok');
})().catch(e => { console.error(e); process.exit(1); });
