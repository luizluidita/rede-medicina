'use strict';
// Notificações: sino no Início, lista, ativar no aparelho, aviso do celular (service worker de verdade) e sair da conta.
// Uso: servidor local no ar com SW=1 (SW=1 npm run dev), depois node supabase/test/local/e2e-notificacoes.js [pasta dos prints]
// O serviço de push é simulado: o navegador de teste não fala com o Google, então o registro é falso e o aviso é entregue pelo depurador.
const assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
const { chromium } = require('playwright'), { Client } = require('pg');
const db = new Client({ connectionString: process.env.TEST_DB || 'postgres://postgres:postgres@localhost/mdev' });
const URL_ = process.env.APP_URL || 'http://localhost:8787/', OUT = process.argv[2] || '/tmp/shots-notificacoes', errors = [];
const FAKE = () => { // registro de push falso, com o mesmo formato do navegador
  let sub = null; const mk = () => ({ endpoint: 'https://fcm.googleapis.com/fcm/send/teste-' + Math.random().toString(36).slice(2), options: {}, unsubscribe: async () => { sub = null; return true; },
    toJSON() { return { endpoint: this.endpoint, keys: { p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' } }; } });
  PushManager.prototype.subscribe = async () => (sub = mk()); PushManager.prototype.getSubscription = async () => sub; window.hasSub = () => !!sub;
};
async function open(browser, email, opt = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, ...opt });
  await ctx.grantPermissions(['notifications'], { origin: new URL(URL_).origin }); await ctx.addInitScript(FAKE);
  ctx.setDefaultTimeout(7000); const pg = await ctx.newPage(); pg.on('pageerror', e => errors.push(email + ': ' + e.message)); await login(pg, email); return pg;
}
async function login(pg, email) {
  await pg.goto(URL_); await pg.click('a.btn.gh[href="#entrar"]'); await pg.fill('#email', email); await pg.fill('#senha', 'demo1234'); await pg.click('#lgBtn'); await pg.waitForSelector('#feedL .post:not(.sk)');
}
const shot = async (pg, n) => { await pg.waitForTimeout(450); await pg.screenshot({ path: path.join(OUT, n + '.png') }); };
const api = (pg, m, u, b) => pg.evaluate(([m, u, b]) => window.M_API(m, u, b), [m, u, b]);
const ping = pg => pg.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
const q1 = async (s, a) => (await db.query(s, a)).rows[0];
(async () => {
  fs.mkdirSync(OUT, { recursive: true }); await db.connect();
  const id = async e => (await q1('select id from auth.users where email = $1', [e])).id, sid = await id('sofia@exemplo.com');
  await db.query('delete from notices'); await db.query('delete from push_subs'); await db.query('delete from push_queue');
  const post = (await q1("insert into posts(user_id, type, text, created_at) values ($1, 'text', 'Resumo de Anatomia: ossos do crânio em uma página', _now()) returning id", [sid])).id;
  const browser = await chromium.launch({ channel: 'chromium' }), sofia = await open(browser, 'sofia@exemplo.com'), diego = await open(browser, 'diego@exemplo.com', { colorScheme: 'dark' }), ana = await open(browser, 'ana@exemplo.com');
  assert.ok(await sofia.isHidden('#bellN')); await sofia.click('#bell'); await sofia.waitForSelector('#avL .empty'); await shot(sofia, '1-vazio');

  // Ativar pelo cartão: registra e o cartão some
  await sofia.click('#avP [data-a="pushOn"]'); await sofia.waitForSelector('#toast:has-text("Notificações ativadas")'); assert.strictEqual(await sofia.locator('#avP .pushc').count(), 0);
  assert.strictEqual((await q1('select count(*)::int c from push_subs where user_id = $1', [sid])).c, 1); assert.strictEqual((await q1('select title from push_queue')).title, 'Notificações ativadas');

  // Novidades aparecem com a lista aberta e no número do sino
  await api(diego, 'POST', `/posts/${post}/comments`, { text: 'Me ajudou muito, obrigado!' }); await api(ana, 'POST', `/posts/${post}/comments`, { text: 'Salvei aqui' }); await api(ana, 'POST', `/posts/${post}/react`, { value: 1 });
  await ping(sofia); await sofia.waitForSelector('#avL .nt.new'); await shot(sofia, '2-lista'); assert.strictEqual(await sofia.locator('#avL .nt').count(), 2); assert.match(await sofia.textContent('#avL'), /e mais 1 pessoa/);
  await sofia.click('#s-avisos [data-a="back"]'); assert.ok(await sofia.isHidden('#bellN'));
  await api(diego, 'POST', `/posts/${post}/comments`, { text: 'Tem do tórax?' }); await ping(sofia); await sofia.waitForSelector('#bellN:has-text("1")'); await shot(sofia, '3-sino');
  await sofia.click('#bell'); await sofia.click('#avL .nt:has-text("comentou")'); await sofia.waitForSelector('#postC .post:not(.sk)');

  // Aviso do celular: com o app na tela não aparece; com o app escondido, aparece e o toque leva à conversa
  const conv = (await api(diego, 'POST', '/conversations', { user_id: sid })).id; await db.query('delete from push_queue');
  await diego.evaluate(async c => { const f = new FormData(); f.append('text', 'segredo'); await window.M_API('POST', `/conversations/${c}/messages`, f); }, conv);
  const it = await q1('select title, body, url, tag from push_queue'); assert.strictEqual(it.url, 'conversa/' + conv); assert.ok(!JSON.stringify(it).includes('segredo'));
  await sofia.evaluate(() => navigator.serviceWorker.ready);
  const cdp = await sofia.context().newCDPSession(sofia); let reg; cdp.on('ServiceWorker.workerRegistrationUpdated', e => { for (const r of e.registrations) if (!r.isDeleted) reg = r.registrationId; });
  await cdp.send('ServiceWorker.enable'); await sofia.waitForTimeout(300);
  const push = d => cdp.send('ServiceWorker.deliverPushMessage', { origin: new URL(URL_).origin, registrationId: reg, data: JSON.stringify(d) });
  const tray = () => sofia.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications()).map(n => [n.title, n.body, n.tag, n.data.url]));
  await push(it); await sofia.waitForTimeout(500); assert.deepStrictEqual(await tray(), [], 'app aberto: sem aviso do celular'); assert.strictEqual(await sofia.textContent('#navBd'), '1', 'mas o número atualiza na hora');
  const sw = sofia.context().serviceWorkers()[0]; await sw.evaluate(() => { self.clients.matchAll = async () => []; }); // como se o app estivesse fechado
  await push(it); await push(it); await sofia.waitForTimeout(500); assert.deepStrictEqual(await tray(), [[it.title, it.body, it.tag, it.url]], 'um aviso por conversa');
  await sw.evaluate(() => { delete self.clients.matchAll; });
  await sw.evaluate(async () => { const n = (await self.registration.getNotifications())[0]; const e = new NotificationEvent('notificationclick', { notification: n }); self.dispatchEvent(e); });
  await sofia.waitForFunction(c => location.hash === '#conversa/' + c, conv); await sofia.waitForSelector('#msgs :text("segredo")'); assert.deepStrictEqual(await tray(), []);

  // Configurações: desligar e ligar; sair da conta para de avisar, entrar de novo volta
  const subs = async () => (await q1('select count(*)::int c from push_subs where user_id = $1', [sid])).c, until = async n => { for (let i = 0; i < 30 && await subs() !== n; i++) await sofia.waitForTimeout(100); assert.strictEqual(await subs(), n); };
  await sofia.evaluate(() => { location.hash = 'ajustes'; }); await sofia.waitForSelector('#puC input:checked', { state: 'attached' }); await sofia.locator('#puC').scrollIntoViewIfNeeded(); await shot(sofia, '4-ajustes');
  await sofia.click('#puC .cfgsw'); await sofia.waitForSelector('#toast:has-text("desativadas")'); await until(0); assert.ok(!await sofia.isChecked('#puSw'));
  await sofia.click('#puC .cfgsw'); await sofia.waitForSelector('#toast:has-text("Notificações ativadas")'); await until(1);
  await sofia.click('[data-a="logout"]'); await sofia.waitForSelector('#s-inicio:not([hidden])'); await until(0); await login(sofia, 'sofia@exemplo.com'); await until(1);

  // Telas pequenas, escuro e computador
  await db.query('update notices set seen = false');
  await api(sofia, 'POST', `/posts/${post}/comments`, { text: 'Tenho sim' });
  for (const [w, cs] of [[320, 'light'], [390, 'dark'], [1280, 'light']]) { const p = await open(browser, 'sofia@exemplo.com', { viewport: { width: w, height: 800 }, isMobile: w < 1000, colorScheme: cs }); await shot(p, `w${w}-inicio`); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await p.click('#bell'); await p.waitForSelector('#avL .nt'); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'largura ' + w); await shot(p, 'w' + w); await p.context().close(); }
  assert.deepStrictEqual(errors, []); console.log('ok: notificações'); await browser.close(); await db.end();
})().catch(e => { console.error(e); process.exit(1); });
