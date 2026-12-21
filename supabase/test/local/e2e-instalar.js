'use strict';
// Testa o aviso e a opção "Instalar o app" em vários aparelhos simulados.
// Antes: server.js no ar, com stubs.sql + schema.sql + demo.sql. Uso: node supabase/test/local/e2e-instalar.js [pasta-para-prints]
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const URL = process.env.APP_URL || 'http://localhost:8787/';
const OUT = process.argv[2] || '';
const AND = 'Mozilla/5.0 (Linux; Android 14; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36';
const IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1';
const DAY = 864e5, errors = [];
let browser;

async function open(ua, { app = false, related = false, width = 390, height = 844, mobile = true } = {}) {
  const ctx = await browser.newContext({ userAgent: ua, viewport: { width, height }, deviceScaleFactor: OUT ? 2 : 1, isMobile: mobile, hasTouch: mobile, serviceWorkers: 'block' });
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  await ctx.addInitScript(({ app, related }) => {
    navigator.getInstalledRelatedApps = async () => (related ? [{ platform: 'webapp' }] : []);
    if (app) { const mm = window.matchMedia.bind(window); window.matchMedia = q => (q.includes('standalone') ? { matches: true, addEventListener() {} } : mm(q)); }
  }, { app, related });
  const pg = await ctx.newPage();
  pg.on('pageerror', e => errors.push(e.message));
  await pg.goto(URL);
  await pg.waitForSelector('#s-inicio:not([hidden])');
  await pg.waitForTimeout(300);
  return pg;
}
// Convite de instalação do navegador, com a resposta que a pessoa daria.
const invite = (pg, outcome) => pg.evaluate(o => {
  const e = new Event('beforeinstallprompt', { cancelable: true });
  window.prompts = window.prompts || 0;
  e.prompt = async () => { window.prompts++; }; e.userChoice = Promise.resolve({ outcome: o });
  dispatchEvent(e); return e.defaultPrevented;
}, outcome);
const banner = pg => pg.isVisible('#instB');
const reload = async pg => { await pg.reload(); await pg.waitForSelector('.scr:not([hidden])'); await pg.waitForTimeout(300); };
const login = async pg => {
  await pg.goto(URL + '#entrar'); await pg.fill('#email', 'ana@exemplo.com'); await pg.fill('#senha', 'demo1234'); await pg.click('#lgBtn');
  await pg.waitForSelector('#feedL .post:not(.sk)');
};
const settings = async pg => { await pg.evaluate(() => { location.hash = 'ajustes'; }); await pg.waitForSelector('#instC'); };
const shot = async (pg, n) => { if (OUT) { await pg.waitForTimeout(450); await pg.screenshot({ path: path.join(OUT, n + '.png') }); } };
const S = n => console.log('· ' + n);

(async () => {
  if (OUT) fs.mkdirSync(OUT, { recursive: true });
  browser = await chromium.launch();
  let pg;

  S('Android: aviso aparece sem login e instala com um toque');
  pg = await open(AND);
  assert.ok(await banner(pg));
  await shot(pg, '1-android-inicio');
  assert.ok(await invite(pg, 'accepted'), 'segura o convite do navegador');
  await pg.click('#instB [data-a="inst"]');
  assert.strictEqual(await pg.evaluate(() => window.prompts), 1);
  assert.ok(!(await pg.isVisible('#sheet')));
  await pg.waitForFunction(() => document.querySelector('#instB').hidden); // some enquanto instala
  await pg.evaluate(() => dispatchEvent(new Event('appinstalled')));
  assert.ok(!(await banner(pg)));
  await reload(pg);
  assert.ok(!(await banner(pg)), 'não volta depois de instalado');
  await invite(pg, 'accepted');
  assert.ok(await banner(pg), 'volta se a pessoa desinstalar (o navegador convida de novo)');
  await pg.context().close();

  S('Android: antes do convite mostra o passo a passo; o botão aparece quando o convite chega');
  pg = await open(AND);
  await pg.click('#instB [data-a="inst"]');
  assert.match(await pg.innerText('#sheet'), /três pontinhos/);
  assert.ok(!(await pg.isVisible('#instGo')));
  await shot(pg, '2-android-passos');
  await invite(pg, 'dismissed');
  await pg.click('#instGo');
  await pg.waitForTimeout(300);
  assert.strictEqual(await pg.evaluate(() => window.prompts), 1);
  assert.ok(!(await banner(pg)), 'recusar no convite também vale como cancelar');
  await pg.context().close();

  S('cancelar: some por 7 dias, em todas as telas, e depois volta');
  pg = await open(AND);
  await pg.click('#instB [data-a="instNo"]');
  assert.ok(!(await banner(pg)));
  await reload(pg); await invite(pg, 'accepted');
  assert.ok(!(await banner(pg)));
  await login(pg);
  assert.ok(!(await banner(pg)));
  await settings(pg);
  assert.ok(await pg.isVisible('#instC [data-a="inst"]'), 'Configurações continua oferecendo');
  await pg.click('#instC [data-a="inst"]');
  assert.strictEqual(await pg.evaluate(() => window.prompts), 1);
  await pg.evaluate(d => localStorage.setItem('m_inst_no', Date.now() - d), 6.9 * DAY); await reload(pg);
  await pg.evaluate(() => { location.hash = 'feed'; }); await pg.waitForSelector('#s-feed:not([hidden])');
  assert.ok(!(await banner(pg)));
  await pg.evaluate(d => localStorage.setItem('m_inst_no', Date.now() - d), 7.1 * DAY); await reload(pg);
  assert.ok(await banner(pg));
  await shot(pg, '3-android-feed');
  await pg.evaluate(() => { location.hash = 'novo'; }); await pg.waitForSelector('#s-novo:not([hidden])');
  assert.ok(!(await banner(pg)), 'não atrapalha quem está escrevendo');
  await settings(pg);
  assert.ok(!(await banner(pg)));
  await shot(pg, '4-android-ajustes');
  await pg.context().close();

  S('instalando: Configurações avisa, e o fim da instalação não fecha o que a pessoa escreve');
  pg = await open(AND);
  await login(pg); await settings(pg); await invite(pg, 'accepted');
  await pg.click('#instC [data-a="inst"]');
  await pg.waitForFunction(() => /Instalando/.test(document.querySelector('#instC').innerText));
  await pg.evaluate(() => { location.hash = 'feed'; }); await pg.waitForSelector('#s-feed:not([hidden])');
  assert.ok(!(await banner(pg)));
  await pg.locator('#feedL .post [data-a="cmt"]:not(.off)').first().click();
  await pg.fill('#cmI', 'rascunho');
  await pg.evaluate(() => dispatchEvent(new Event('appinstalled')));
  await pg.waitForTimeout(300);
  assert.strictEqual(await pg.inputValue('#cmI'), 'rascunho');
  await pg.context().close();

  S('iPhone: passo a passo do Safari');
  pg = await open(IOS);
  await pg.click('#instB [data-a="inst"]');
  assert.match(await pg.innerText('#sheet'), /Compartilhar[\s\S]*Adicionar à Tela de Início/);
  await shot(pg, '5-iphone-passos');
  await pg.click('#sheet [data-a="closeSheet"]');
  await pg.waitForTimeout(300);
  assert.ok(await banner(pg), 'fechar a explicação não é cancelar');
  await pg.context().close();

  S('já instalado: sem aviso, e Configurações explica');
  pg = await open(AND, { app: true });
  assert.ok(!(await banner(pg)));
  await login(pg); await settings(pg);
  assert.match(await pg.innerText('#instC'), /App instalado/);
  assert.strictEqual(await pg.locator('#instC button').count(), 0);
  await pg.context().close();
  pg = await open(AND, { related: true });
  assert.ok(!(await banner(pg)));
  await login(pg); await settings(pg);
  assert.match(await pg.innerText('#instC'), /já instalado neste aparelho/);
  await pg.context().close();

  S('outros navegadores: cada um com a sua explicação');
  for (const [ua, re, opt] of [
    [IOS + ' Instagram 400.0.0', /Safari e cole/],
    [IOS.replace(' Version/26.1', '').replace(' Safari/604.1', ''), /Safari e cole/],
    [IOS.replace('Version/26.1', 'CriOS/143.0'), /perto do endereço/],
    [AND + ' Instagram 400.0.0 Android', /Chrome e cole/],
    [AND.replace('Chrome/', 'SamsungBrowser/29.0 Chrome/'), /Adicionar página a/],
    ['Mozilla/5.0 (Android 14; Mobile; rv:145.0) Gecko/145.0 Firefox/145.0', /Adicionar à tela inicial/],
    ['Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:145.0) Gecko/20100101 Firefox/145.0', /Chrome ou no Edge/, { mobile: false, width: 1280 }],
    [AND.replace('Linux; Android 14; K', 'Windows NT 10.0; Win64; x64').replace('Mobile ', ''), /Transmitir, salvar/, { mobile: false, width: 1280 }],
    [AND.replace('Linux; Android 14; K', 'Windows NT 10.0; Win64; x64').replace('Mobile ', '') + ' Edg/143.0.0.0', /Aplicativos/, { mobile: false, width: 1280 }],
  ]) {
    pg = await open(ua, opt);
    await pg.click('#instB [data-a="inst"]');
    assert.match(await pg.innerText('#sheet'), re, ua);
    if (opt && /Edg/.test(ua)) await shot(pg, '6-computador');
    await pg.context().close();
  }

  S('tela pequena (320 px): nada cortado');
  pg = await open(AND, { width: 320, height: 568 });
  assert.ok(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('#instB *')].every(x => x.getBoundingClientRect().right <= innerWidth)));
  await shot(pg, '7-tela-pequena');

  await pg.context().close();
  pg = await open(AND, { width: 360, height: 640 });
  assert.ok(await banner(pg) && await pg.evaluate(() => document.querySelector('.cta').getBoundingClientRect().bottom <= innerHeight), 'botões de entrar à vista com o aviso aberto');

  assert.deepStrictEqual(errors, []);
  await browser.close();
  console.log('OK');
})().catch(e => { console.error(e); process.exit(1); });
