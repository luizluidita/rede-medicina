'use strict';
// Foto do perfil: escolher, recortar, aproximar, girar, espelhar, ajustar a atual e remover.
// Uso: com o servidor local no ar (npm run dev), node supabase/test/local/e2e-foto-perfil.js [pasta-para-prints] [foto-para-os-prints]
const assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
const { chromium } = require('playwright');
const URL = process.env.APP_URL || 'http://localhost:8787/', OUT = process.argv[2], PIC = process.argv[3], errors = [];
const S = t => console.log('·', t);
(async () => {
  const browser = await chromium.launch(), ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, serviceWorkers: 'block', hasTouch: true, isMobile: true });
  await ctx.route(/fonts\.(googleapis|gstatic)\.com|supabase\.co/, r => r.abort());
  const pg = await ctx.newPage(); pg.setDefaultTimeout(7000); pg.on('pageerror', e => errors.push(e.message));
  const shot = async n => { if (OUT) { await pg.waitForTimeout(3600); await pg.screenshot({ path: path.join(OUT, n + '.png') }); } };
  await pg.goto(URL); await pg.click('a.btn.gh[href="#entrar"]'); await pg.fill('#email', 'sofia@exemplo.com'); await pg.fill('#senha', 'demo1234'); await pg.click('#lgBtn'); await pg.waitForSelector('#feedL .post:not(.sk)');
  await pg.evaluate(() => { location.hash = 'perfil'; }); await pg.waitForSelector('[data-a="avMenu"]');
  // Foto deitada 1200x600 com quatro cores: vermelho | verde | azul | amarelo, da esquerda para a direita; faixa preta no alto.
  const photo = Buffer.from(await pg.evaluate(() => { const c = document.createElement('canvas'); c.width = 1200; c.height = 600; const g = c.getContext('2d'); ['#f00', '#0f0', '#00f', '#ff0'].forEach((k, i) => { g.fillStyle = k; g.fillRect(i * 300, 0, 300, 600); }); g.fillStyle = '#000'; g.fillRect(0, 0, 1200, 60); return c.toDataURL('image/png').split(',')[1]; }), 'base64');
  const pick = async (buffer = photo, id = '#avIn') => { await pg.click('[data-a="avMenu"]'); await pg.setInputFiles(id, { name: 'eu.png', mimeType: 'image/png', buffer }); await pg.waitForSelector('#avC'); await pg.waitForTimeout(350); };
  const save = async () => { const old = await src(); await pg.click('[data-a="avOk"]'); await pg.waitForFunction(o => { const i = document.querySelector('.pf-av img'); return i && i.src !== o; }, old); await pg.waitForSelector('#shw', { state: 'hidden' }); };
  const src = () => pg.evaluate(() => { const i = document.querySelector('.pf-av img'); return i ? i.src : ''; });
  // Cor (letra) em pontos da foto salva, de 0 a 1.
  const look = pts => pg.evaluate(async pts => {
    const im = await createImageBitmap(await (await fetch(document.querySelector('.pf-av img').src)).blob()), c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const g = c.getContext('2d'); g.drawImage(im, 0, 0);
    const nm = ([r, v, b]) => r > 200 && v > 200 && b > 200 ? 'W' : r > 180 && v > 180 ? 'Y' : r > 180 ? 'R' : v > 180 ? 'G' : b > 180 ? 'B' : 'K';
    return { w: im.width, h: im.height, k: pts.map(([x, y]) => nm(g.getImageData(Math.floor(x * im.width), Math.floor(y * im.height), 1, 1).data)).join('') };
  }, pts);
  const L = [.2, .5], R = [.8, .5], T = [.4, .04], B = [.4, .96];
  const drag = async (dx, dy) => { const b = await pg.locator('#avC').boundingBox(), x = b.x + b.width / 2, y = b.y + b.height / 2; await pg.mouse.move(x, y); await pg.mouse.down(); await pg.mouse.move(x + dx / 2, y + dy / 2); await pg.mouse.move(x + dx, y + dy); await pg.mouse.up(); await pg.waitForTimeout(60); };

  S('cancelar não troca nada; tocar fora não perde o ajuste');
  const first = await src(); await pick(); await pg.mouse.click(195, 8); await pg.waitForTimeout(300); assert.ok(await pg.isVisible('#avC'));
  await pg.click('#sheet [data-a="closeSheet"]'); await pg.waitForSelector('#shw', { state: 'hidden' }); assert.strictEqual(await src(), first);

  S('sem mexer, recorta o meio');
  await pick(); // e o círculo aparece inteiro, sem sombra por cima: as cores de dentro são as da foto
  assert.ok(await pg.evaluate(() => { const c = document.querySelector('#avC'), g = c.getContext('2d'), n = c.width; for (let i = 0; i < 24; i++) { const a = i * Math.PI / 12 + .1, p = g.getImageData(n / 2 + Math.cos(a) * n * .4, n / 2 + Math.sin(a) * n * .4, 1, 1).data; if (Math.max(p[0], p[1], p[2]) < 250 && Math.sin(a) > -.8) return false; } return g.getImageData(4, 4, 1, 1).data[0] < 60; }));
  await save(); let r = await look([L, R, T, B]); assert.deepStrictEqual(r, { w: 600, h: 600, k: 'GBKG' });

  S('arrastar até o fim para na beira da foto, dos dois lados');
  await pick(); await drag(900, 300); await save(); assert.strictEqual((await look([L, R, T, B])).k, 'RGKR');
  await pick(); await drag(-900, -300); await save(); assert.strictEqual((await look([L, R])).k, 'BY');

  S('girar, espelhar e recomeçar');
  await pick(); await pg.click('[data-a="avTurn"]'); await save(); assert.strictEqual((await look([[.96, .4], [.4, .2], [.4, .8]])).k, 'KGB'); // o alto foi para a direita
  await pick(); await drag(900, 0); await pg.click('[data-a="avTurn"]'); await save(); assert.strictEqual((await look([[.4, .2], [.4, .8]])).k, 'RG'); // o pedaço escolhido gira junto
  await pick(); await pg.click('[data-a="avFlip"]'); await save(); assert.strictEqual((await look([L, R, T])).k, 'BGK');
  await pick(); await pg.click('[data-a="avFlip"]'); await pg.click('[data-a="avTurn"]'); await save(); assert.strictEqual((await look([[.96, .4], [.4, .2], [.4, .8]])).k, 'KBG'); // espelhada, continua girando para a direita
  await pick(); await drag(900, 0); await pg.click('[data-a="avTurn"]'); await pg.click('[data-a="avFlip"]'); await pg.fill('#avZ', '60'); await pg.click('[data-a="avZero"]'); assert.strictEqual(await pg.inputValue('#avZ'), '0'); await save(); assert.deepStrictEqual(await look([L, R, T, B]), r);

  S('aproximar na barra e com dois dedos');
  await pick(); await pg.fill('#avZ', '100'); await save(); let d = await look([L, R, T]); assert.deepStrictEqual(d, { w: 120, h: 120, k: 'GBG' }); // 5x: a faixa preta saiu do quadro
  await pick(); const b = await pg.locator('#avC').boundingBox(), cdp = await ctx.newCDPSession(pg), cx = b.x + b.width / 2, cy = b.y + b.height / 2;
  const touch = (type, g) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: g ? [{ x: cx - g, y: cy, id: 0 }, { x: cx + g, y: cy, id: 1 }] : [] });
  await touch('touchStart', 30); for (let i = 40; i <= 90; i += 10) await touch('touchMove', i); await touch('touchEnd'); await pg.waitForTimeout(80);
  const z = +await pg.inputValue('#avZ'); assert.ok(Math.abs(z - Math.log(3) / Math.log(5) * 100) < 3, 'pinça de 3x deu ' + z);
  await save(); d = await look([L, R]); assert.ok(Math.abs(d.w - 200) < 12); assert.strictEqual(d.k, 'GB', 'o meio continua no meio');

  S('ajustar a foto atual');
  await pick(); await save(); await pg.click('[data-a="avMenu"]'); await pg.click('[data-a="avNow"]'); await pg.waitForSelector('#avC'); await pg.waitForTimeout(300); await pg.click('[data-a="avFlip"]'); await save(); assert.strictEqual((await look([L, R])).k, 'BG');

  S('tirar foto abre o mesmo ajuste, com a câmera da frente');
  await pg.click('[data-a="avMenu"]'); assert.strictEqual(await pg.getAttribute('#avCam', 'capture'), 'user'); await pg.click('#sheet [data-a="closeSheet"]'); await pg.waitForSelector('#shw', { state: 'hidden' });
  await pick(photo, '#avCam'); await save();

  S('arquivo que não é foto avisa e não troca nada');
  let was = await src(); await pg.click('[data-a="avMenu"]'); await pg.setInputFiles('#avIn', { name: 'x.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('nada') }); await pg.waitForSelector('#toast:has-text("Não foi possível ler esta foto")'); assert.strictEqual(await src(), was);
  await pg.click('#sheet [data-a="closeSheet"]'); await pg.waitForSelector('#shw', { state: 'hidden' });

  S('sem internet ao salvar: o ajuste continua aberto e dá para tentar de novo');
  await pick(); await pg.click('[data-a="avFlip"]'); await pg.route('**/__upload/**', x => x.abort()); await pg.click('[data-a="avOk"]'); await pg.waitForSelector('#avC'); await pg.waitForFunction(() => !document.querySelector('[data-a="avOk"]').dataset.busy); assert.strictEqual(await src(), was);
  await pg.unroute('**/__upload/**'); await save(); assert.strictEqual((await look([L, R])).k, 'BG');

  S('remover pergunta antes e volta ao desenho');
  await pg.click('[data-a="avMenu"]'); await pg.click('[data-a="avDel"]'); await pg.click('#sheet [data-a="avDelOk"]'); await pg.waitForSelector('.pf-av svg.av'); await pg.waitForSelector('#shw', { state: 'hidden' });
  await pg.click('[data-a="avMenu"]'); assert.strictEqual(await pg.locator('#sheet [data-a="avDel"], #sheet [data-a="avNow"]').count(), 0); await pg.click('#sheet [data-a="closeSheet"]'); await pg.waitForSelector('#shw', { state: 'hidden' });

  S('cabe em celular pequeno, em pé e deitado');
  for (const [w, h] of [[320, 568], [740, 360]]) { await pg.setViewportSize({ width: w, height: h }); await pick(); const o = await pg.evaluate(() => { const s = document.querySelector('#sheet'), k = document.querySelector('#avC').getBoundingClientRect(); return { over: s.scrollWidth > s.clientWidth, sq: Math.abs(k.width - k.height) }; }); assert.ok(!o.over && o.sq < 1); await pg.click('#sheet [data-a="closeSheet"]'); await pg.waitForSelector('#shw', { state: 'hidden' }); }
  await pg.setViewportSize({ width: 390, height: 844 });

  if (OUT) { const f = PIC ? fs.readFileSync(PIC) : photo;
    await pick(f); await shot('1-ajustar'); await pg.fill('#avZ', '45'); await drag(20, 30); await shot('2-aproximada'); await save(); await shot('3-perfil');
    await pg.click('[data-a="avMenu"]'); await shot('4-opcoes'); await pg.click('#sheet [data-a="closeSheet"]'); await pg.waitForSelector('#shw', { state: 'hidden' });
    await pg.evaluate(() => { document.documentElement.dataset.theme = 'dark'; }); await pick(f); await shot('5-escuro'); }
  assert.deepStrictEqual(errors, []); await browser.close(); console.log('foto do perfil: tudo certo');
})().catch(e => { console.error(e); process.exit(1); });
