'use strict';
// Testa a atualização automática: serve uma cópia do site com o mesmo cache do GitHub Pages
// (10 minutos + ETag), publica "versões novas" no meio do uso e confere o que o app faz.
// Antes: server.js no ar (as chamadas ao banco são repassadas a ele). Uso: node supabase/test/local/e2e-atualizar.js
const assert = require('node:assert');
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright');

const ROOT = path.join(__dirname, '..', '..', '..');
const API = new URL(process.env.APP_URL || 'http://localhost:8787/');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.webmanifest': 'application/manifest+json' };
let version = 1, slow = 0, flip = false, bump = false, broken = '', holdWrites = ''; // holdWrites: função do banco que fica sem resposta

const server = http.createServer(async (req, res) => {
  const p = new URL(req.url, 'http://x').pathname;
  if (p.startsWith('/__')) {
    while (holdWrites && p === '/__rpc/' + holdWrites) await new Promise(r => setTimeout(r, 50));
    const up = http.request({ host: API.hostname, port: API.port, path: req.url, method: req.method, headers: req.headers }, r => { res.writeHead(r.statusCode, r.headers); r.pipe(res); });
    up.on('error', () => { res.writeHead(502); res.end(); });
    return req.pipe(up);
  }
  let f = p === '/' ? '/index.html' : p;
  if (f === '/vendor-supabase.js') f = '/supabase/test/local/fake-supabase.js';
  const full = path.join(ROOT, f);
  if (!full.startsWith(ROOT) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) { res.writeHead(404); return res.end(); }
  if (broken && f === broken) return req.socket.destroy();
  if (flip && f === '/app.js') version++;
  for (const t = Date.now(); Date.now() - t < slow;) await new Promise(r => setTimeout(r, 50)); // solta todos quando slow volta a 0
  let data = fs.readFileSync(full);
  if (f === '/app.js') data = Buffer.concat([data, Buffer.from(`\nwindow.V = ${version};\n`)]);
  if (f === '/index.html') data = Buffer.concat([data, Buffer.from(`<!-- ${version} -->`)]);
  // Volta do Google simulada: a sessão só fica pronta 700 ms depois, como na troca do código.
  if (f.endsWith('fake-supabase.js')) data = Buffer.concat([data, Buffer.from(`
    (() => { const make = window.supabase.createClient, back = location.search.includes('code=') && localStorage.getItem('google_code'); localStorage.removeItem('google_code'); // o código só vale uma vez
     
      const done = back && new Promise(r => setTimeout(r, 700)).then(() => localStorage.setItem('fake_session', localStorage.getItem('google_session')));
      window.supabase.createClient = () => { const c = make(), get = c.auth.getSession; c.auth.getSession = async () => { await done; return get(); }; return c; }; })();`)]);
  if (bump && f === '/app.js') { bump = false; version++; } // publica logo depois de a página abrir
  const etag = '"' + crypto.createHash('md5').update(data).digest('hex') + '"';
  const h = { 'content-type': MIME[path.extname(full)] || 'application/octet-stream', 'cache-control': 'max-age=600', etag };
  if (req.headers['if-none-match'] === etag) { res.writeHead(304, h); return res.end(); }
  res.writeHead(200, h); res.end(data);
});

const S = n => console.log('· ' + n);
(async () => {
  await new Promise(r => server.listen(0, r));
  const site = `http://localhost:${server.address().port}/`;
  const browser = await chromium.launch({ args: ['--host-resolver-rules=MAP fonts.googleapis.com ~NOTFOUND, MAP fonts.gstatic.com ~NOTFOUND'] }) /* ctx.route desligaria o cache do navegador */;
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  // O relógio pode ser adiantado para não esperar os 30 segundos entre conferências nem os 2 minutos entre recargas.
  await ctx.addInitScript(() => { if (location.protocol === 'about:') return; const n = Date.now; window.SKEW = +sessionStorage.getItem('skew') || 0; Date.now = () => n() + window.SKEW; });
  const pg = await ctx.newPage();
  const errors = []; let loads = 0;
  pg.on('pageerror', e => errors.push(e.message));
  pg.on('load', () => { loads++; });
  const v = () => pg.evaluate(() => window.V);
  const reopen = () => pg.evaluate(() => { window.SKEW += 180e3; sessionStorage.setItem('skew', window.SKEW); document.dispatchEvent(new Event('visibilitychange')); });
  const updated = async n => { await pg.waitForFunction(x => window.V === x, n, { timeout: 8000 }); await pg.waitForLoadState('load'); await pg.waitForTimeout(700); };
  const stays = async n => { await pg.waitForTimeout(1500); assert.strictEqual(await v(), n); };

  S('abre, instala e não recarrega à toa');
  await pg.goto(site); await pg.evaluate(() => navigator.serviceWorker.ready); await stays(1);
  assert.strictEqual(loads, 1);
  await reopen(); await stays(1); assert.strictEqual(loads, 1);

  S('volta ao app com versão nova: atualiza sozinho, uma vez só');
  version = 2; await reopen(); await updated(2); await pg.waitForTimeout(1000); assert.strictEqual(loads, 2);

  S('app fechado e aberto de novo: já abre na versão nova, sem recarregar');
  version = 3; await pg.goto('about:blank'); loads = 0; await pg.goto(site); assert.strictEqual(await v(), 3); await stays(3); assert.strictEqual(loads, 1);

  S('continua logado e na mesma tela depois de atualizar');
  await pg.click('a.btn.gh[href="#entrar"]'); await pg.fill('#email', 'ana@exemplo.com'); await pg.fill('#senha', 'demo1234'); await pg.click('#lgBtn');
  await pg.waitForSelector('#feedL .post:not(.sk)');
  await pg.evaluate(() => { location.hash = 'loja'; }); await pg.waitForSelector('#s-loja:not([hidden])');
  version = 4; await reopen(); await updated(4); await pg.waitForSelector('#s-loja:not([hidden])');

  S('publicação sendo escrita não se perde, nem trocando de tela');
  await pg.evaluate(() => { location.hash = 'novo'; }); await pg.fill('#txt', 'Rascunho importante');
  version = 5; await reopen(); await stays(4);
  await pg.evaluate(() => { location.hash = 'feed'; }); await reopen(); await stays(4);
  await pg.evaluate(() => { location.hash = 'novo'; }); assert.strictEqual(await pg.inputValue('#txt'), 'Rascunho importante');

  S('depois de publicar, atualiza na próxima volta');
  await pg.click('#pubB'); await pg.waitForSelector('#s-feed:not([hidden])'); await pg.waitForTimeout(500);
  await reopen(); await updated(5);

  S('escolhendo foto: voltar da galeria não recarrega');
  await pg.evaluate(() => { location.hash = 'novo'; }); await pg.waitForSelector('#s-novo:not([hidden])');
  await pg.click('#types >> text=Foto');
  version = 6;
  const [fc] = await Promise.all([pg.waitForEvent('filechooser'), pg.click('#extra .drop')]);
  await reopen(); await stays(5);
  await fc.setFiles(path.join(ROOT, 'icon-192.png')); await pg.waitForSelector('#extra img'); await reopen(); await stays(5);
  await pg.goto('about:blank'); await pg.goto(site); await updated(6);

  S('mensagem sendo escrita e mensagem sendo enviada');
  await pg.evaluate(() => { location.hash = 'chat'; }); await pg.click('#chatL li a, #chatL li button'); await pg.waitForSelector('#s-conversa:not([hidden])');
  await pg.fill('#cin', 'Oi'); version = 7; await reopen(); await stays(6);
  holdWrites = 'send_message'; await pg.press('#cin', 'Enter'); await reopen(); await stays(6);
  holdWrites = false; await pg.waitForSelector('#msgs .pend', { state: 'detached' }); await reopen(); await updated(7);

  S('mensagem não enviada continua lá depois de sair da conversa');
  const conv = await pg.evaluate(() => location.hash);
  await pg.fill('#cin', 'Não enviei'); await pg.evaluate(() => { location.hash = 'chat'; });
  version = 7.2; await reopen(); await stays(7);
  await pg.evaluate(h => { location.hash = h; }, conv); assert.strictEqual(await pg.inputValue('#cin'), 'Não enviei');
  await pg.fill('#cin', ''); await reopen(); await updated(7.2);

  S('rascunho apagado não segura a atualização');
  await pg.evaluate(() => { location.hash = 'novo'; }); await pg.fill('#txt', 'abc'); await pg.fill('#txt', '');
  await pg.evaluate(() => { location.hash = 'feed'; }); version = 7.5; await reopen(); await updated(7.5);

  S('um arquivo falha durante a conferência: não recarrega com a cópia velha');
  version = 7; broken = '/app.css'; loads = 0; await reopen(); await stays(7.5); assert.strictEqual(loads, 0);
  broken = ''; await reopen(); await updated(7);

  S('internet lenta: não recarrega no meio do uso');
  version = 8; slow = 8500; await reopen(); await pg.waitForTimeout(9000); assert.strictEqual(await v(), 7);
  slow = 0; await pg.waitForTimeout(500); await reopen(); await updated(8);

  S('sem internet: abre com a cópia guardada; quando a internet volta, atualiza');
  await (await ctx.newCDPSession(pg)).send('Network.clearBrowserCache'); // sobra só a cópia do service worker
  await pg.goto('about:blank'); await ctx.setOffline(true); version = 9;
  await pg.goto(site); assert.strictEqual(await v(), 8); await pg.waitForTimeout(700);
  await ctx.setOffline(false); await pg.waitForTimeout(1000); // a volta da internet já faz uma conferência
  if (await v() !== 9) await reopen();
  await updated(9);

  S('voltar do Google com versão nova publicada: entra na conta e o código não fica guardado');
  await pg.evaluate(() => { localStorage.setItem('google_session', localStorage.getItem('fake_session')); localStorage.removeItem('fake_session'); });
  await pg.goto('about:blank'); await pg.goto(site); await pg.waitForTimeout(700);
  await pg.evaluate(() => { sessionStorage.removeItem('m_upd'); localStorage.setItem('google_code', 1); }); // sem a trava, para provar que é o login que segura
  version = 10; await pg.goto('about:blank'); loads = 0; await pg.goto(site + '?code=segredo');
  await pg.waitForSelector('#feedL .post:not(.sk)'); await pg.waitForTimeout(700); assert.strictEqual(loads, 1); assert.strictEqual(await v(), 10);
  assert.ok(!(await pg.evaluate(async () => { const o = []; for (const k of await caches.keys()) o.push(...(await (await caches.open(k)).keys()).map(r => r.url)); return o.join(' '); })).includes('segredo'));

  S('versão publicada durante a volta do Google: conclui o login e só depois atualiza');
  await pg.evaluate(() => { localStorage.removeItem('fake_session'); });
  await pg.goto('about:blank'); await pg.goto(site); await pg.waitForTimeout(700);
  await pg.evaluate(() => { sessionStorage.removeItem('m_upd'); localStorage.setItem('google_code', 1); });
  bump = true; await pg.goto('about:blank'); await pg.goto(site + '?code=segredo');
  await updated(11); await pg.waitForSelector('#feedL .post:not(.sk)');

  S('servidor alternando versões: uma recarga só, sem loop');
  flip = true; loads = 0; await reopen(); await pg.waitForTimeout(5000); assert.strictEqual(loads, 1);

  assert.deepStrictEqual(errors, []);
  await browser.close(); server.close();
  console.log('Tudo certo.');
})().catch(e => { console.error(e); process.exit(1); });
