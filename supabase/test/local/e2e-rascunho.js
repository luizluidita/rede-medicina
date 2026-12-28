'use strict';
// Rascunho automático: fechar o app no meio de uma publicação não perde o que foi escrito.
// Uso: com o servidor local no ar (npm run dev), node supabase/test/local/e2e-rascunho.js [pasta-para-prints]
const assert = require('node:assert'), path = require('node:path');
const { chromium } = require('playwright');
const URL = process.env.APP_URL || 'http://localhost:8787/', OUT = process.argv[2], errors = [];
const S = t => console.log('·', t);
(async () => {
  const browser = await chromium.launch(), ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, serviceWorkers: 'block', hasTouch: true, isMobile: true });
  let pg;
  const open = async (hash = '') => { pg = await ctx.newPage(); pg.setDefaultTimeout(7000); pg.on('pageerror', e => errors.push(e.message)); await pg.goto(URL + hash); };
  const kill = async hash => { await pg.close(); await open(hash); await pg.waitForSelector(hash ? '#s-novo:not([hidden])' : '#feedL .post:not(.sk)'); };
  const login = async m => { await pg.click('a.btn.gh[href="#entrar"]'); await pg.fill('#email', m); await pg.fill('#senha', 'demo1234'); await pg.click('#lgBtn'); await pg.waitForSelector('#feedL .post:not(.sk)'); };
  const logout = async () => { await pg.evaluate(() => { location.hash = 'ajustes'; }); await pg.click('#s-ajustes [data-a="logout"]'); await pg.waitForSelector('#s-inicio:not([hidden])'); };
  const novo = async () => { await pg.evaluate(() => { location.hash = 'novo'; }); await pg.waitForSelector('#s-novo:not([hidden])'); };
  const shot = async n => { if (OUT) { await pg.waitForTimeout(700); await pg.screenshot({ path: path.join(OUT, n + '.png') }); } };
  const box = () => pg.textContent('#cmpAv span'), keys = () => pg.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('m_rascunho_')).length);
  await open(); await login('sofia@exemplo.com');

  S('texto anônimo volta como anônimo depois de fechar o app');
  assert.match(await box(), /Compartilhe/); await novo(); assert.ok(await pg.isHidden('#nvR'));
  await pg.locator('#txt').pressSequentially('Alguém tem resumo de histologia?\nProva sexta'); await pg.locator('#anon').dispatchEvent('click'); await shot('1-escrevendo');
  await kill(); assert.match(await box(), /Continuar seu rascunho/); await shot('2-inicio');
  await pg.click('#cmpAv'); await pg.waitForSelector('#nvR:not([hidden])'); await shot('3-voltou');
  assert.strictEqual(await pg.inputValue('#txt'), 'Alguém tem resumo de histologia?\nProva sexta');
  assert.ok(await pg.isChecked('#anon')); assert.ok(!(await pg.isChecked('#cmOk'))); assert.match(await pg.textContent('#prev'), /Anônimo/);

  S('foto não é guardada: avisa para escolher de novo');
  await pg.click('#types [data-k="photo"]'); await pg.setInputFiles('#nvImg', path.join(__dirname, '../../../icon-192.png')); await pg.waitForSelector('#extra img');
  await kill('#novo'); assert.match(await pg.textContent('#nvRt'), /Escolha a foto de novo/); assert.strictEqual(await pg.locator('#extra img').count(), 0);
  await kill('#novo'); assert.match(await pg.textContent('#nvRt'), /Escolha a foto de novo/); // abrir duas vezes não perde o aviso
  await pg.setInputFiles('#nvImg', path.join(__dirname, '../../../icon-192.png')); await pg.waitForSelector('#extra img'); assert.doesNotMatch(await pg.textContent('#nvRt'), /foto/);

  S('apagar pergunta antes e apaga de verdade');
  await pg.click('[data-a="nvDel"]'); await shot('4-apagar'); await pg.click('#sheet [data-a="closeSheet"]'); assert.match(await pg.inputValue('#txt'), /histologia/);
  await pg.waitForTimeout(300); await pg.click('[data-a="nvDel"]'); await pg.click('#sheet [data-a="nvDelOk"]'); assert.strictEqual(await pg.inputValue('#txt'), ''); assert.ok(await pg.isHidden('#nvR')); assert.strictEqual(await keys(), 0);
  await kill('#novo'); assert.strictEqual(await pg.inputValue('#txt'), ''); assert.ok(!(await pg.isChecked('#anon')));

  S('enquete e quiz voltam inteiros');
  await pg.click('#types [data-k="poll"]'); await pg.fill('#txt', 'Qual a pior?'); await pg.fill('.opt[data-i="0"]', 'Bioquímica'); await pg.click('[data-a="addopt"]'); await pg.fill('.opt[data-i="2"]', '<b>"Física"</b>');
  await kill('#novo'); assert.deepStrictEqual(await pg.locator('.opt').evaluateAll(l => l.map(x => x.value)), ['Bioquímica', '', '<b>"Física"</b>']);
  await pg.click('#types [data-k="quiz"]'); await pg.fill('.qzo[data-i="0"]', 'Frênico'); await pg.fill('.qzo[data-i="1"]', 'Vago'); await pg.click('.qz-ok[data-i="0"]'); await pg.click('[data-a="qzH"][data-h="6"]'); await pg.fill('#qzE', 'C3 a C5');
  await kill('#novo'); assert.strictEqual(await pg.inputValue('.qzo[data-i="1"]'), 'Vago'); assert.strictEqual(await pg.getAttribute('.qz-ok[data-i="0"]', 'aria-pressed'), 'true');
  assert.strictEqual(await pg.getAttribute('[data-a="qzH"][data-h="6"]', 'aria-pressed'), 'true'); assert.strictEqual(await pg.inputValue('#qzE'), 'C3 a C5');

  S('envio que falhou continua guardado; publicado some');
  await pg.click('#types [data-k="text"]'); await pg.fill('#txt', 'Rascunho publicado');
  await pg.evaluate(() => { const f = window.M_API; window.M_API = (m, u, b) => m === 'POST' && u === '/posts' ? Promise.reject(new Error('sem rede')) : f(m, u, b); });
  await pg.click('#pubB'); await pg.waitForSelector('#toast:has-text("sem rede"), .toast:has-text("sem rede")');
  await kill('#novo'); assert.strictEqual(await pg.inputValue('#txt'), 'Rascunho publicado');
  await pg.click('#pubB'); await pg.waitForSelector('#feedL .post:has-text("Rascunho publicado")'); assert.strictEqual(await keys(), 0); assert.match(await box(), /Compartilhe/);
  await kill('#novo'); assert.strictEqual(await pg.inputValue('#txt'), '');

  S('sessão que caiu guarda o rascunho para a mesma conta, e outra conta não vê');
  await pg.fill('#txt', 'Só da Sofia'); const sess = await pg.evaluate(() => { const s = localStorage.getItem('fake_session'); localStorage.removeItem('fake_session'); return s; });
  assert.ok(sess); await pg.close(); await open(); await login('diego@exemplo.com'); assert.match(await box(), /Compartilhe/); await novo(); assert.strictEqual(await pg.inputValue('#txt'), '');
  await pg.fill('#txt', 'Do Diego'); await logout(); assert.strictEqual(await keys(), 1); // tocar em Sair apaga o dele, não o da Sofia
  await pg.evaluate(() => { location.hash = 'inicio'; }); await login('sofia@exemplo.com'); await novo(); assert.strictEqual(await pg.inputValue('#txt'), 'Só da Sofia');
  await logout(); assert.strictEqual(await keys(), 0);

  S('rascunho estragado não quebra o app');
  await login('sofia@exemplo.com'); await novo(); await pg.fill('#txt', 'x');
  for (const bad of ['{', '"oi"', '[]', '{"type":"zzz","opts":5,"qz":{"opts":[1,null],"ans":9,"level":"constructor"},"text":3}']) {
    await pg.evaluate(b => { const k = Object.keys(localStorage).find(k => k.startsWith('m_rascunho_')) || window.K; window.K = k; localStorage.setItem(k, b); }, bad);
    const k = await pg.evaluate(() => window.K); await kill('#novo'); assert.strictEqual(await pg.inputValue('#txt'), ''); await pg.evaluate(k => { window.K = k; }, k);
  }
  assert.deepStrictEqual(errors, []); await browser.close(); console.log('ok');
})().catch(e => { console.error(e); process.exit(1); });
