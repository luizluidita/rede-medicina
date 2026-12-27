'use strict';
// Figurinhas do Giro Vital no app: coleção, ver grande, salvar, mandar para outro app, publicar e enviar na conversa.
// Uso: igual ao e2e-giro.js. node supabase/test/local/e2e-figurinhas.js [pasta dos prints] [light|dark]
const assert = require('node:assert'), fs = require('node:fs'), path = require('node:path'); const { chromium } = require('playwright');
const URL = process.env.APP_URL || 'http://localhost:8787/', OUT = process.argv[2] || '/tmp/shots-figurinhas', errors = [];
(async () => {
  fs.mkdirSync(OUT, { recursive: true }); const b = await chromium.launch(), tall = process.argv[4] === 'tall';
  const c = await b.newContext({ viewport: tall ? { width: 412, height: 915 } : { width: 360, height: 694 }, serviceWorkers: 'block', hasTouch: true, isMobile: true, deviceScaleFactor: +process.env.DPR || 2, colorScheme: process.argv[3] || 'light' }), p = await c.newPage(); p.setDefaultTimeout(9000);
  p.on('pageerror', e => errors.push(e.stack)); p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  const tap = s => p.evaluate(q => { const e = document.querySelector(q); if (!e || e.disabled) throw new Error('sem botão ' + q); e.click(); }, s), shot = n => p.screenshot({ path: path.join(OUT, n + '.png') });
  // 13 figurinhas já ganhas, sem precisar jogar
  await p.addInitScript(() => { const g = Storage.prototype.getItem; Storage.prototype.getItem = function (k) { const v = g.call(this, k); return v === null && k.startsWith('m_giro_') ? JSON.stringify({ fig: GIRO_DADOS.STICKERS.slice(0, 13).map(f => f.name), st: { 1: 3 }, tips: 2 }) : v; }; });
  await p.goto(URL); await p.click('a.btn.gh[href="#entrar"]'); await p.fill('#email', 'ana@exemplo.com'); await p.fill('#senha', 'demo1234'); await p.click('#lgBtn'); await p.waitForSelector('#feedL .post:not(.sk)');
  await p.click('#nav a[href="#chat"]'); await p.click('#chatL a[href^="#conversa/"]'); await p.waitForSelector('#msgs > *'); const conv = await p.evaluate(() => location.hash);
  // Coleção pelo chat, figurinha grande, salvar e mandar (o celular recebe um arquivo de imagem)
  await p.evaluate(h => { location.hash = h; }, conv); await p.waitForSelector('#msgs > *'); await p.click('.fgb'); await p.click('#sheet a[data-a="figGo"]'); await p.waitForSelector('.gi-gr [data-gi=fig]'); assert.equal(await p.locator('.gi-gr [data-gi=fig]').count(), 13, 'só as ganhas abrem'); await p.waitForTimeout(400); await shot('23-colecao');
  await tap('.gi-gr [data-gi=fig]:nth-child(2)'); await p.waitForSelector('.gi-one'); await p.waitForTimeout(700); await shot('24-grande');
  const [dl] = await Promise.all([p.waitForEvent('download'), tap('[data-gi=save]')]); assert.equal(dl.suggestedFilename(), 'figurinha-bom-plantao.png'); await dl.saveAs(path.join(OUT, 'salva.png'));
  await p.evaluate(() => { window.SENT = null; navigator.canShare = d => d.files.length === 1; navigator.share = async d => { const f = d.files[0], i = await createImageBitmap(f); window.SENT = [f.name, f.type, i.width, i.height]; }; }); await tap('[data-gi=wpp]'); await p.waitForFunction(() => window.SENT); assert.deepEqual(await p.evaluate(() => window.SENT), ['figurinha-bom-plantao.png', 'image/png', 1024, 1024]);
  // Publicar: a figurinha vai com o texto e aparece desenhada no Início
  await tap('[data-a=figPost]'); await p.waitForSelector('.nfig .gi-fig'); await p.fill('#txt', 'Primeiro plantão!\nDeu tudo certo.'); await p.waitForTimeout(400); await shot('25-publicar'); await tap('[data-a=nvFig]'); await p.waitForSelector('#sheet [data-a=nvFigS]'); await p.waitForTimeout(300); await shot('26-trocar'); await tap('#sheet [data-a=nvFigS]:nth-child(5)'); await p.waitForFunction(() => /Mandou bem!/.test(document.querySelector('.nfig').textContent));
  await tap('#pubB'); await p.waitForSelector('#feedL .pfig .gi-fig'); await p.waitForTimeout(600); await shot('27-no-inicio'); const pt = await p.evaluate(() => { const a = document.querySelector('.pfig').closest('.post'); return [a.querySelector('.pt').textContent, a.querySelector('.pfig').textContent.trim()]; }); assert.deepEqual(pt, ['Primeiro plantão!\nDeu tudo certo.', 'Mandou bem!']);
  // Só a figurinha, sem texto
  await p.evaluate(() => { location.hash = '#novo'; }); await p.waitForSelector('#extra [data-a=nvFig]'); assert.equal(await p.locator('.nfig').count(), 0, 'rascunho limpo'); await tap('#extra [data-a=nvFig]'); await p.waitForSelector('#sheet [data-a=nvFigS]'); await tap('#sheet [data-a=nvFigS]'); await p.waitForSelector('.nfig'); await tap('#pubB'); await p.waitForFunction(() => { const a = document.querySelector('#feedL .post'); return a && a.querySelector('.pfig') && !a.querySelector('.pt'); });
  // Da coleção para uma conversa: pede confirmação antes de enviar
  await p.evaluate(() => { location.hash = '#giro/figs'; }); await p.waitForSelector('.gi-gr [data-gi=fig]'); await tap('.gi-gr [data-gi=fig]:nth-child(3)'); await tap('[data-a=figChat]'); await p.waitForSelector('#chatL a[href^="#conversa/"]'); await p.click('#chatL a[href^="#conversa/"]'); await p.waitForSelector('#sheet [data-a=figSend]'); await p.waitForTimeout(400); await shot('28-confirmar'); await tap('#sheet [data-a=figSend]'); await p.waitForFunction(() => { const m = [...document.querySelectorAll('.msg.fg:not(.pend)')].pop(); return m && /café/.test(m.textContent); });
  await b.close(); assert.deepEqual(errors, []); console.log('ok');
})().catch(e => { console.error(e, errors); process.exit(1); });
