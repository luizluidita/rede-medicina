'use strict';
// Áudio no chat: segurar grava, soltar envia, arrastar cancela; ouvir, velocidade, falha de envio e microfone negado.
// Uso: com o servidor local no ar (npm run dev), node supabase/test/local/e2e-audio.js [pasta dos prints]
const assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
const { chromium } = require('playwright');
const URL = process.env.APP_URL || 'http://localhost:8787/', OUT = process.argv[2] || '/tmp/shots-audio', errors = [];
const S = n => console.log('· ' + n);
(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
  const open = async (email, mic = true, dark = false, extra = {}) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, serviceWorkers: 'block', hasTouch: true, isMobile: true, colorScheme: dark ? 'dark' : 'light', permissions: mic ? ['microphone'] : [], ...extra });
    await ctx.addInitScript(() => { const A = window.Audio; window.Audio = function () { return window.TOCADOR || (window.TOCADOR = new A()); }; }); // o som do app fica fora da página: guarda para conferir
    const pg = await ctx.newPage(); pg.setDefaultTimeout(8000); pg.on('pageerror', e => errors.push(e.message));
    pg.on('console', m => { if (/Content Security Policy/.test(m.text()) && !/fonts\./.test(m.text())) errors.push(m.text()); });
    await pg.goto(URL); await pg.click('a.btn.gh[href="#entrar"]'); await pg.fill('#email', email); await pg.fill('#senha', 'demo1234'); await pg.click('#lgBtn'); await pg.waitForSelector('#feedL .post:not(.sk)');
    return pg;
  };
  const shot = async (pg, n) => { await pg.waitForTimeout(300); await pg.screenshot({ path: path.join(OUT, n + '.png') }); };
  const uid = pg => pg.evaluate(() => JSON.parse(localStorage.getItem('fake_session')).user.id);
  const ana = await open('ana@exemplo.com'), bia = await open('bruno@exemplo.com', true, true);
  const cid = await ana.evaluate(async u => (await window.M_API('POST', '/conversations', { user_id: u })).id, await uid(bia));
  const conv = async pg => { await pg.evaluate(c => { location.hash = 'conversa/' + c; }, cid); await pg.waitForSelector('#s-conversa:not([hidden]) #tmrB:not([hidden])'); };
  await conv(ana);
  const down = async pg => { const b = await pg.locator('#micB').boundingBox(), x = b.x + b.width / 2, y = b.y + b.height / 2; await pg.mouse.move(x, y); await pg.mouse.down(); return { x, y }; };
  const rec = pg => pg.waitForSelector('#vrec:not([hidden])');
  const n0 = await ana.locator('#msgs .vm').count(), count = async (pg, n) => pg.waitForFunction(x => document.querySelectorAll('#msgs .vm').length === x, n0 + n);
  const toast = (pg, t) => pg.waitForSelector(`#toast:not([hidden]):has-text("${t}")`);

  S('microfone some quando há texto');
  assert.ok(await ana.isVisible('#micB') && !await ana.isVisible('#cbar [type=submit]'));
  await ana.fill('#cin', 'oi'); assert.ok(!await ana.isVisible('#micB') && await ana.isVisible('#cbar [type=submit]')); await ana.fill('#cin', '');
  S('segurar, falar e soltar');
  await down(ana); await rec(ana); await ana.waitForTimeout(3100); await shot(ana, '1-gravando'); await ana.mouse.up(); await count(ana, 1);
  assert.ok(await ana.isHidden('#vrec')); assert.match(await ana.locator('#msgs .vm em').last().innerText(), /^0:0[34]$/);
  await ana.waitForFunction(() => !document.querySelector('#msgs .pend'));
  S('toque curto não envia');
  await down(ana); await rec(ana); await ana.mouse.up(); await toast(ana, 'Segure para gravar'); await ana.waitForTimeout(500); await count(ana, 1);
  S('arrastar cancela');
  { const p = await down(ana); await rec(ana); await ana.waitForTimeout(900); await ana.mouse.move(p.x - 60, p.y); await ana.mouse.move(p.x - 160, p.y); await toast(ana, 'Áudio cancelado'); await ana.mouse.up(); await ana.waitForTimeout(500); await count(ana, 1); assert.ok(await ana.isHidden('#vrec')); }
  S('sair da conversa no meio cancela');
  await down(ana); await rec(ana); await ana.waitForTimeout(900); await ana.evaluate(() => { location.hash = 'chat'; }); await ana.waitForSelector('#s-conversa', { state: 'hidden' }); await ana.mouse.up();
  await ana.waitForSelector('#chatL a:has-text("Você: Áudio")'); await conv(ana); await count(ana, 1);
  S('teclado: um toque começa, outro envia; Esc cancela');
  await ana.focus('#micB'); await ana.keyboard.press('Enter'); await rec(ana); await ana.keyboard.press('Escape'); await ana.waitForSelector('#vrec', { state: 'hidden' });
  await ana.keyboard.press('Enter'); await rec(ana); await ana.waitForTimeout(1200); await ana.keyboard.press('Enter'); await count(ana, 2);
  S('colega vê "Áudio" na lista, ouve, muda a velocidade e pula');
  await bia.evaluate(() => { location.hash = 'chat'; }); await bia.waitForSelector('#chatL a:has-text("Áudio")'); await conv(bia); await count(bia, 2);
  const vm = bia.locator('#msgs .vm').nth(n0); await vm.locator('.vp').click();
  await bia.waitForFunction(() => !TOCADOR.paused && TOCADOR.currentTime > .4); await vm.locator('.vs').click(); assert.strictEqual(await vm.locator('.vs').innerText(), '1,5x'); assert.strictEqual(await bia.evaluate(() => TOCADOR.playbackRate), 1.5);
  await shot(bia, '2-ouvindo-escuro');
  await vm.locator('.vp').click(); assert.ok(await bia.evaluate(() => TOCADOR.paused));
  await vm.locator('input').evaluate(r => { r.value = 2; r.dispatchEvent(new Event('input', { bubbles: true })); }); await bia.waitForFunction(() => Math.abs(TOCADOR.currentTime - 2) < .2).catch(async e => { console.log(await bia.evaluate(() => [TOCADOR.currentTime, TOCADOR.duration, TOCADOR.seekable.length && TOCADOR.seekable.end(0), TOCADOR.src])); throw e; });
  await vm.locator('.vp').click(); await bia.waitForFunction(() => TOCADOR.paused && !document.querySelector('.vs:not([hidden])')); assert.match(await vm.locator('em').innerText(), /^0:0[34]$/); // terminou e voltou ao começo
  await bia.locator('#msgs .vm').last().locator('.vp').click(); await bia.waitForFunction(() => !TOCADOR.paused); await bia.evaluate(() => { location.hash = 'feed'; }); await bia.waitForFunction(() => TOCADOR.paused); await conv(bia); await count(bia, 2);
  S('endereço do arquivo vencido: pede outro sozinho');
  await vm.evaluate(e => { e.dataset.src = '/__file/chat/nada'; }); await vm.locator('.vp').click(); await bia.waitForFunction(() => !TOCADOR.paused && TOCADOR.currentTime > .2); await vm.locator('.vp').click();
  S('sem internet: o áudio fica guardado e vai na segunda tentativa');
  await ana.route('**/__upload/**', r => r.abort()); await down(ana); await rec(ana); await ana.waitForTimeout(1300); await ana.mouse.up(); await ana.waitForSelector('.vf'); await shot(ana, '3-nao-enviado');
  await ana.evaluate(() => { location.hash = 'chat'; }); await conv(ana); await ana.waitForSelector('.vf'); await ana.unroute('**/__upload/**'); await ana.click('[data-a="vRetry"]'); await count(ana, 3); await ana.waitForFunction(() => !document.querySelector('.pend'));
  S('apagar para todos');
  await ana.locator('#msgs .msg.me:has(.vm) .mt').last().click(); await ana.click('[data-a="mDel"]'); await count(ana, 2); await count(bia, 2);
  await shot(ana, '4-conversa-claro');
  S('320 px sem estourar'); await ana.setViewportSize({ width: 320, height: 640 }); assert.ok(await ana.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await shot(ana, '5-320');
  S('microfone negado');
  await ana.evaluate(() => { navigator.mediaDevices.getUserMedia = async () => { throw new DOMException('x', 'NotAllowedError'); }; }); await down(ana); await toast(ana, 'Microfone bloqueado'); await ana.mouse.up(); assert.ok(await ana.isHidden('#vrec'));
  S('primeira vez: depois de liberar, pede para segurar de novo');
  await ana.evaluate(() => { navigator.permissions.query = async () => ({ state: 'prompt' }); navigator.mediaDevices.getUserMedia = async () => { await new Promise(r => setTimeout(r, 1000)); return new AudioContext().createMediaStreamDestination().stream; }; }); await down(ana); await toast(ana, 'Microfone liberado'); await ana.mouse.up(); assert.ok(await ana.isHidden('#vrec')); await count(ana, 2);
  S('navegador sem gravação: só o botão de enviar');
  const old = await browser.newContext(); await old.addInitScript(() => { delete window.MediaRecorder; }); const op = await old.newPage(); await op.goto(URL); assert.ok(await op.evaluate(() => document.querySelector('#micB').hidden && !document.querySelector('#cbar').classList.contains('vo')));
  await browser.close(); assert.deepStrictEqual(errors, []); console.log('ok');
})().catch(e => { console.error(e, errors); process.exit(1); });
