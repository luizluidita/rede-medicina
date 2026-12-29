'use strict';
// Testa a mudança de endereço: app antigo aberto (com service worker), link antigo trocado pela
// página de aviso, chegada no endereço novo com o progresso dos jogos e uso sem internet.
// Uso: node supabase/test/local/e2e-mudanca.js   (não precisa de banco)
// Com o servidor da própria Cloudflare: npx wrangler pages dev dist --port 8788 e NOVO=http://localhost:8788/
const assert = require('node:assert');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');

const ROOT = path.join(__dirname, '..', '..', '..');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.webmanifest': 'application/manifest+json' };
const send = (res, f, code = 200) => { res.writeHead(code, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' }); res.end(fs.readFileSync(f)); };
const isFile = f => fs.existsSync(f) && fs.statSync(f).isFile();
const listen = s => new Promise(r => s.listen(0, () => r(`http://localhost:${s.address().port}/`)));

let moved = '';
const old = http.createServer((req, res) => { // GitHub Pages: pasta /rede-medicina/
  const p = new URL(req.url, 'http://x').pathname.replace(/^\/rede-medicina/, '').replace(/\/$/, '/index.html');
  if (moved) { if (p !== '/index.html') { res.writeHead(404); return res.end(); } res.writeHead(200, { 'content-type': MIME['.html'] }); return res.end(fs.readFileSync(path.join(ROOT, 'cloudflare/link-antigo/index.html'), 'utf8').replaceAll('ENDERECO_NOVO', moved)); }
  const f = path.join(ROOT, p); if (!isFile(f)) { res.writeHead(404); return res.end(); } send(res, f);
});
const DIST = fs.mkdtempSync(path.join(os.tmpdir(), 'site-'));
execFileSync('node', [path.join(ROOT, 'cloudflare/montar.js'), DIST]);
const cf = http.createServer((req, res) => { // Cloudflare Pages: tira o .html do endereço e usa a 404.html
  const u = new URL(req.url, 'http://x'), p = u.pathname;
  if (/\.html$/.test(p) && isFile(DIST + p)) { res.writeHead(308, { location: p.replace(/(index)?\.html$/, '') + u.search }); return res.end(); }
  const f = [DIST + p, DIST + p + '.html', DIST + p + 'index.html'].find(isFile); send(res, f || DIST + '/404.html', f ? 200 : 404);
});

const ID = '11111111-2222-3333-4444-555555555555', OTHER = '99999999-2222-3333-4444-555555555555';
(async () => {
  const OLD = await listen(old) + 'rede-medicina/', NEW = process.env.NOVO || await listen(cf);
  const b = await chromium.launch({ args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost'] });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }), pg = await ctx.newPage(), errors = [];
  pg.on('pageerror', e => errors.push(e.message));
  const get = k => pg.evaluate(x => localStorage.getItem(x), k), swOn = () => pg.evaluate(async () => { await navigator.serviceWorker.ready; });

  await pg.goto(OLD); await swOn();
  const trinca = JSON.stringify({ far: 14, best: 9000, star: { 1: 3, 14: 2 } }), giro = JSON.stringify({ st: { 1: 3, 2: 1 }, fig: ['Coração de açúcar'] });
  await pg.evaluate(([i, o, t, g]) => { const s = localStorage; s.setItem('m_trinca_' + i, t); s.setItem('m_giro_' + i, g); s.setItem('m_tema', 'dark'); s.setItem('m_som', '0'); s.setItem('sb-x-auth-token', 'segredo'); s.setItem('m_giro_' + o, '{"st":{"1":1},"fig":["<img src=x>"]}'); }, [ID, OTHER, trinca, giro]);
  moved = NEW;

  await pg.goto(OLD + '?z=1#post/12'); await pg.waitForURL(u => u.href.startsWith(NEW) && !u.pathname.includes('chegada'));
  assert.equal(await get('m_trinca_' + ID), trinca); assert.equal(await get('m_giro_' + ID), giro);
  assert.equal(await get('m_tema'), 'dark'); assert.equal(await get('m_som'), '0');
  assert.equal(await get('sb-x-auth-token'), null, 'o login não viaja pelo link');
  assert.equal(await get('m_giro_' + OTHER), null, 'texto com código fica de fora');
  assert.equal(await pg.evaluate(() => document.documentElement.dataset.theme), 'dark');
  console.log('· progresso e aparência chegaram; login e texto com código, não');

  // Jogou mais no endereço novo e abriu o link antigo outra vez: nada volta para trás
  await pg.evaluate(k => localStorage.setItem(k, '{"far":20}'), 'm_trinca_' + ID);
  await pg.goto(OLD); await pg.waitForURL(u => u.href.startsWith(NEW) && !u.pathname.includes('chegada'));
  assert.equal(await get('m_trinca_' + ID), '{"far":20}');
  console.log('· link antigo de novo: progresso maior foi mantido');

  await pg.route(NEW + '**', r => r.abort()); await pg.goto(OLD).catch(() => {}); await pg.waitForTimeout(500); await pg.unroute(NEW + '**');
  const chk = await ctx.newPage(); await chk.route(OLD, r => r.fulfill({ body: 'x', contentType: 'text/html' })); await chk.goto(OLD);
  assert.deepEqual(await chk.evaluate(async () => [(await navigator.serviceWorker.getRegistrations()).length, (await caches.keys()).length]), [0, 0]); await chk.close();
  console.log('· app antigo desligado no aparelho (sem avisos em dobro)');

  await pg.goto(NEW + 'chegada/#lixo'); await pg.waitForURL(NEW); await pg.goto(NEW + 'chegada/'); await pg.waitForURL(NEW);
  const no = await pg.request.get(NEW + 'supabase/schema.sql'); assert.equal(no.status(), 404);
  assert.equal((await pg.goto(NEW + 'termos.html')).status(), 200); assert.match(await pg.textContent('body'), /na Cloudflare/);
  console.log('· arquivo interno responde 404; termos abrem');

  await pg.goto(NEW); await swOn(); await pg.waitForFunction(async () => (await (await caches.open((await caches.keys())[0])).keys()).length > 20);
  await ctx.setOffline(true); if (!process.env.NOVO) { cf.close(); cf.closeAllConnections(); }
  await pg.goto(NEW + '?volta=1'); await pg.waitForSelector('#s-inicio:not([hidden]), #s-rede:not([hidden])');
  await pg.goto(NEW + 'index.html'); await pg.waitForSelector('#s-inicio:not([hidden]), #s-rede:not([hidden])');
  console.log('· sem internet, o app abre pela cópia guardada');
  assert.deepEqual(errors, []);
  await b.close(); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
