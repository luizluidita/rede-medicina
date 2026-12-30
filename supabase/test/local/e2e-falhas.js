'use strict';
// Falhas já corrigidas que não podem voltar: chat, fotos, abertura e sessão, troca de conta, respostas atrasadas.
// Cada item é conferido em separado e o resultado de todos sai no fim.
// Antes: banco com stubs.sql + schema.sql + demo.sql, e o servidor local no ar.
// Uso: TEST_DB=... node supabase/test/local/e2e-falhas.js [parte do nome de um item]
const assert = require('node:assert'), fs = require('node:fs'), path = require('node:path');
const { chromium } = require('playwright');
const { Client } = require('pg');
const URL = process.env.APP_URL || 'http://localhost:8787/', ONLY = process.argv[2] || '';
const REAL = fs.readFileSync(path.join(__dirname, '..', '..', '..', 'vendor-supabase.js'), 'utf8'); // biblioteca oficial
const wait = ms => new Promise(r => setTimeout(r, ms));
const errors = [], bad = []; let browser, db, total = 0;
const q = async (s, a) => (await db.query(s, a)).rows;
const ids = {};
const rpc = async (who, fn, a = {}) => {
  const j = await (await fetch(URL + '__rpc/' + fn, { method: 'POST', headers: { 'x-user': ids[who] }, body: JSON.stringify(a) })).json();
  if (j.error) throw new Error(fn + ': ' + j.error.message);
  return j.data;
};
async function page(opt = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block', hasTouch: true, isMobile: true });
  ctx.setDefaultTimeout(5000);
  await ctx.route(/fonts\.(googleapis|gstatic)\.com|supabase\.co/, r => r.abort()); // nunca fala com o servidor de verdade
  const pg = await ctx.newPage(); pg.on('pageerror', e => errors.push(e.message));
  if (!opt.blank) { await pg.goto(URL); await pg.waitForSelector('#s-inicio:not([hidden])'); }
  return pg;
}
const enter = async (pg, who) => { await pg.click('a.btn.gh[href="#entrar"]'); await pg.fill('#email', who + '@exemplo.com'); await pg.fill('#senha', 'demo1234'); await pg.click('#lgBtn'); };
async function open(who) { const pg = await page(); await enter(pg, who); await pg.waitForSelector('#feedL .post:not(.sk)'); return pg; }
const go = (pg, h) => pg.evaluate(x => { location.hash = x; }, h);
const out = async pg => { await go(pg, 'ajustes'); await pg.click('[data-a="logout"]'); await pg.waitForSelector('#s-inicio:not([hidden])'); };
const chat = async (pg, id) => { await go(pg, 'conversa/' + id); await pg.waitForSelector('#s-conversa:not([hidden]) #tmrB:not([hidden])'); };
const say = async (pg, t) => { await pg.fill('#cin', t); await pg.press('#cin', 'Enter'); };
const texts = pg => pg.$$eval('#msgs .msg .mx', l => l.map(x => x.textContent));
// Próxima chamada da função: demora antes (ms), demora depois (after) ou falha.
const slow = (pg, fn, o) => pg.route('**/__rpc/' + fn, async r => {
  if (o.ms) await wait(o.ms);
  if (o.fail) return r.abort().catch(() => {});
  if (!o.after) return r.continue().catch(() => {});
  const res = await r.fetch(); await wait(o.after); await r.fulfill({ response: res }).catch(() => {});
}, { times: 1 });
const fire = (pg, ev) => pg.evaluate(e => { dispatchEvent(new Event(e)); }, ev);
const screen = pg => pg.$$eval('.scr:not([hidden])', l => l.map(x => x.id).join());
async function T(name, fn) {
  if (ONLY && !name.includes(ONLY)) return;
  total++;
  const n = browser.contexts().length;
  try { await fn(); console.log('ok     ' + name); } catch (e) { bad.push(name); console.log('FALHOU ' + name + '\n       ' + String(e.message).split('\n').slice(0, 3).join(' | ').slice(0, 260)); }
  for (const c of browser.contexts().slice(n)) await c.close();
}
// JPEG com a orientação "virado", o modelo do celular e a localização, como sai da câmera.
async function camera(pg, w, h) {
  const b = Buffer.from(await pg.evaluate(([w, h]) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.fillStyle = '#c00'; g.fillRect(0, 0, w / 4, h / 4); return c.toDataURL('image/jpeg', .9).split(',')[1]; }, [w, h]), 'base64');
  const model = Buffer.from('Galaxy de Sofia\0'), t = Buffer.alloc(8 + 2 + 36 + 4 + 16 + 2 + 12 + 4);
  t.write('II*\0', 0, 'latin1'); t.writeUInt32LE(8, 4); t.writeUInt16LE(3, 8);
  const ent = (o, tag, type, n, v) => { t.writeUInt16LE(tag, o); t.writeUInt16LE(type, o + 2); t.writeUInt32LE(n, o + 4); t.writeUInt32LE(v, o + 8); };
  ent(10, 0x110, 2, 16, 50); ent(22, 0x112, 3, 1, 6); ent(34, 0x8825, 4, 1, 66); model.copy(t, 50);
  t.writeUInt16LE(1, 66); ent(68, 1, 2, 2, 0x53);
  const len = Buffer.alloc(2), exif = Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), t]); len.writeUInt16BE(exif.length + 2);
  return Buffer.concat([b.subarray(0, 2), Buffer.from([0xff, 0xe1]), len, exif, b.subarray(2)]);
}
const down = async (bucket, p) => { const r = await fetch(`${URL}__file/${bucket}/${p}?u=${ids.sofia}`); assert.strictEqual(r.status, 200); return Buffer.from(await r.arrayBuffer()); };
const dims = (pg, b, type) => pg.evaluate(async ([d, type]) => { const i = new Image(); i.src = `data:${type};base64,` + d; await i.decode(); const c = document.createElement('canvas'); c.width = i.naturalWidth; c.height = i.naturalHeight; const g = c.getContext('2d'); g.drawImage(i, 0, 0); return { w: c.width, h: c.height, tl: [...g.getImageData(4, 4, 1, 1).data], tr: [...g.getImageData(c.width - 5, 4, 1, 1).data] }; }, [b.toString('base64'), type]);

(async () => {
  db = new Client({ connectionString: process.env.TEST_DB || 'postgres://postgres:postgres@localhost/mdev' }); await db.connect();
  for (const r of await q('select id, email from profiles')) ids[r.email.split('@')[0]] = r.id;
  await q("update profiles set role = 'admin' where email = 'ana@exemplo.com'");
  browser = await chromium.launch();
  const conv = async (a, b) => (await rpc(a, 'open_conversation', { p_user: ids[b] })).id;
  const c1 = await conv('sofia', 'diego'), c2 = await conv('sofia', 'laura');

  // ---------- Chat ----------
  await T('chat: mensagem que chega enquanto envio a minha aparece, e em ordem', async () => {
    const s = await open('sofia'), d = await open('diego'); await chat(s, c1); await chat(d, c1);
    for (let i = 0; i < 6; i++) { await say(i % 2 ? d : s, 'n' + i); await wait(450); }
    for (const pg of [s, d]) { await pg.waitForFunction(() => document.querySelectorAll('#msgs .msg:not(.pend)').length >= 6); assert.deepStrictEqual(await texts(pg), ['n0', 'n1', 'n2', 'n3', 'n4', 'n5']); }
  });
  await T('chat: duas enviadas seguidas ficam na tela mesmo com a primeira resposta atrasada', async () => {
    const s = await open('sofia'); await chat(s, c1); await slow(s, 'send_once', { after: 1200 });
    await say(s, 'primeira'); await wait(100); await say(s, 'segunda'); await wait(1700);
    await s.waitForFunction(() => !document.querySelector('#msgs .pend'));
    assert.deepStrictEqual((await texts(s)).slice(-2), ['primeira', 'segunda']);
  });
  await T('chat: rascunho fica na conversa certa e o envio que falhou não se perde', async () => {
    const s = await open('sofia'); await chat(s, c1); await s.fill('#cin', 'só para o Diego');
    await go(s, 'chat'); await chat(s, c2); assert.strictEqual(await s.inputValue('#cin'), '');
    await s.fill('#cin', 'para a Laura'); await chat(s, c1); assert.strictEqual(await s.inputValue('#cin'), 'só para o Diego');
    await slow(s, 'send_once', { ms: 500, fail: true }); await say(s, 'importante'); await s.fill('#cin', 'outra');
    await s.waitForFunction(() => document.querySelector('#cin').value === 'importante outra');
    await slow(s, 'send_once', { ms: 700, fail: true }); await say(s, 'falhou longe'); await chat(s, c2); await wait(900);
    assert.strictEqual(await s.inputValue('#cin'), 'para a Laura'); await chat(s, c1); assert.strictEqual(await s.inputValue('#cin'), 'falhou longe');
  });
  await T('chat: enviar antes de a conversa carregar não apaga o texto', async () => {
    const s = await open('sofia'); await slow(s, 'get_conversation', { ms: 900 }); await go(s, 'conversa/' + c2); await s.waitForSelector('#cin');
    await say(s, 'cedo demais'); assert.strictEqual(await s.inputValue('#cin'), 'cedo demais');
    await s.waitForSelector('#tmrB:not([hidden])'); await s.press('#cin', 'Enter'); await s.waitForSelector('#msgs .msg.me:has-text("cedo demais")');
  });
  await T('chat: conversa longa abre nas últimas mensagens', async () => {
    const c = await conv('sofia', 'julia'); await q("insert into messages(conv_id, sender_id, kind, body_enc, created_at) select $1, $2, 'msg', _enc('m' || g), _now() from generate_series(1, 650) g", [c, ids.julia]);
    const s = await open('sofia'); await go(s, 'conversa/' + c); await s.waitForSelector('#msgs .msg:has-text("m650")'); await wait(200);
    assert.strictEqual((await texts(s)).length, 650);
    assert.ok(await s.evaluate(() => innerHeight + scrollY >= document.documentElement.scrollHeight - 150), 'rolou até o fim');
  });
  await T('chat: entrar, sair e entrar de novo depressa não esconde o histórico', async () => {
    await rpc('sofia', 'send_message', { p_id: c1, p_text: 'histórico' }); const s = await open('sofia');
    await slow(s, 'get_messages', { after: 500 }); await go(s, 'conversa/' + c1); await wait(150); await slow(s, 'get_messages', { after: 800 });
    await go(s, 'chat'); await wait(60); await go(s, 'conversa/' + c1); await wait(1500);
    assert.ok((await texts(s)).includes('histórico')); assert.strictEqual(await s.locator('#msgs .start').count(), 0);
  });
  await T('chat: baixar o próprio arquivo não abre o menu de apagar; busca sem acento', async () => {
    const s = await open('sofia'); await chat(s, c1); await s.setInputFiles('#cf', { name: 'resumo da Sofia.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') });
    await s.waitForSelector('#msgs .msg.me:not(.pend) .file a'); await s.evaluate(() => { const a = document.querySelector('#msgs .msg.me .file a'); a.addEventListener('click', e => e.preventDefault()); a.click(); });
    assert.ok(await s.$eval('#shw', e => e.hidden)); assert.ok((await s.textContent('#msgs')).includes('resumo da Sofia.pdf'), 'nome de PDF continua');
    await go(s, 'chat'); await s.waitForSelector('#chatL a'); await s.fill('#cs', 'ramirez diego'); assert.strictEqual(await s.locator('#chatL a').count(), 1);
  });

  // ---------- Fotos ----------
  await T('foto: sai sem localização, modelo e nome, com a rotação certa e tamanho legível', async () => {
    const s = await open('sofia'), jpg = await camera(s, 4000, 3000); assert.ok(jpg.includes('Galaxy de Sofia')); assert.strictEqual((await dims(s, jpg, 'image/jpeg')).h, 4000);
    await go(s, 'novo'); await s.click('#types [data-k="photo"]'); await s.setInputFiles('#nvImg', { name: 'IMG_Sofia.jpg', mimeType: 'image/jpeg', buffer: jpg });
    await s.fill('#txt', 'foto anônima'); await s.evaluate(() => document.querySelector('#anon').click()); await s.click('#pubB'); await s.waitForSelector('#feedL .post:has-text("foto anônima")');
    const f = (await rpc('bruno', 'get_post', { p_id: +(await q('select max(id) id from posts'))[0].id })).file, b = await down('posts', f.path), d = await dims(s, b, 'image/jpeg');
    assert.strictEqual(f.name, 'foto.jpg'); assert.strictEqual(f.size, b.length); assert.ok(!b.includes('Galaxy') && !b.includes('Exif'));
    assert.deepStrictEqual([d.w, d.h], [1920, 2560]); assert.ok(d.tr[0] > 150 && d.tr[1] < 60 && d.tl[1] > 200, 'o canto marcado girou junto');
  });
  await T('foto: PNG mantém transparência, print comprido não encolhe, GIF animado passa inteiro, arquivo ilegível é recusado', async () => {
    const s = await open('sofia'), id = await conv('sofia', 'bruno'); await chat(s, id);
    const png = async (w, h) => Buffer.from(await s.evaluate(([w, h]) => { const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').fillRect(w / 2, 0, w / 2, h); return c.toDataURL().split(',')[1]; }, [w, h]), 'base64');
    const send = async (name, mimeType, buffer) => { const n = await s.locator('#msgs .msg.me:not(.pend) img').count(); await s.setInputFiles('#cim', { name, mimeType, buffer }); await s.waitForFunction(n => document.querySelectorAll('#msgs .msg.me:not(.pend) img').length > n, n); const f = (await rpc('sofia', 'get_messages', { p_id: id })).messages.pop().file; return { f, b: await down('chat', f.path) }; };
    let r = await send('tela da Sofia.png', 'image/png', await png(300, 200)); let d = await dims(s, r.b, 'image/png');
    assert.strictEqual(r.f.name, 'foto.png'); assert.deepStrictEqual([d.w, d.h, d.tl[3], d.tr[3]], [300, 200, 0, 255]);
    r = await send('print.png', 'image/png', await png(1080, 9000)); d = await dims(s, r.b, 'image/png'); assert.deepStrictEqual([d.w, d.h], [1080, 9000]);
    const gif = Buffer.concat([Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64'), Buffer.from('quadros')]);
    r = await send('Sofia.gif', 'image/gif', gif); assert.ok(r.b.equals(gif)); assert.strictEqual(r.f.name, 'foto.gif');
    const n = (await q('select count(*) from messages where conv_id = $1', [id]))[0].count;
    await s.setInputFiles('#cim', { name: 'IMG_1.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('....ftypheic GPS secreto') }); await s.waitForSelector('#toast:has-text("Não foi possível ler esta foto")');
    assert.strictEqual((await q('select count(*) from messages where conv_id = $1', [id]))[0].count, n);
  });
  await T('foto de perfil grande é reduzida em vez de recusada', async () => {
    const s = await open('sofia'); let jpg = await camera(s, 3000, 3000); jpg = Buffer.concat([jpg, Buffer.alloc(6 * 1048576)]); await go(s, 'perfil'); await s.click('[data-a="avMenu"]');
    const up = s.waitForRequest(/__upload\/avatars/); await s.setInputFiles('#avIn', { name: 'eu.jpg', mimeType: 'image/jpeg', buffer: jpg }); await s.click('[data-a="avOk"]');
    await up; await s.waitForSelector('#toast:has-text("Foto atualizada")');
    const url = (await rpc('sofia', 'get_me')).avatar, b = Buffer.from(await (await fetch(new globalThis.URL(url, URL))).arrayBuffer()); assert.ok(b.length < 5 * 1048576); assert.strictEqual((await dims(s, b, 'image/jpeg')).w, 1024);
  });

  // ---------- Abertura e sessão ----------
  await T('abrir sem internet mostra "Tentar de novo" e volta sozinho, sem pedir login', async () => {
    const s = await open('sofia'); await s.route('**/__rpc/get_me', r => r.abort()); await s.goto('about:blank'); await s.goto(URL + '#loja'); await s.waitForSelector('[data-a="retry"]');
    assert.ok(!/s-inicio/.test(await screen(s))); await s.unroute('**/__rpc/get_me'); await fire(s, 'online'); await s.waitForSelector('#s-loja:not([hidden]) #shG .lc');
    await s.route('**/__rpc/get_me', r => r.abort()); await s.reload(); await s.waitForSelector('[data-a="retry"]'); await s.unroute('**/__rpc/get_me'); await s.click('[data-a="retry"]'); await s.waitForSelector('#s-loja:not([hidden]) #shG .lc');
    const v = await page(); assert.strictEqual(await screen(v), 's-inicio', 'sem conta continua vendo a abertura');
  });
  await T('biblioteca oficial: sessão vencida sem internet não desloga, e sessão recusada volta ao início', async () => {
    const s = await page({ blank: true }), KEY = 'sb-awsvceqysbztbtpkulce-auth-token', J = (o, status = 200) => ({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-expose-headers': '*' }, body: JSON.stringify(o) });
    const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url'), at = exp => b64({ alg: 'HS256', typ: 'JWT' }) + '.' + b64({ sub: ids.sofia, exp, role: 'authenticated' }) + '.c2ln';
    const session = exp => ({ access_token: at(exp), refresh_token: 'r1', expires_at: exp, expires_in: 3600, token_type: 'bearer', user: { id: ids.sofia, email: 'sofia@exemplo.com', identities: [{ provider: 'email' }] } });
    let net = 'off'; const now = () => Math.floor(Date.now() / 1000);
    await s.context().route('**/vendor-supabase.js', r => r.fulfill({ contentType: 'text/javascript', body: REAL }));
    await s.context().route(/supabase\.co/, async r => {
      const rq = r.request(), u = new globalThis.URL(rq.url()), h = J({}).headers;
      if (rq.method() === 'OPTIONS') return r.fulfill({ status: 200, headers: { ...h, 'access-control-allow-methods': '*' }, body: '' });
      if (net === 'off') return r.abort();
      if (u.pathname.includes('/token')) return r.fulfill(net === 'refused' ? J({ code: 'refresh_token_not_found', message: 'Invalid Refresh Token' }, 400) : J(session(now() + 3600)));
      if (u.pathname.includes('/rpc/')) {
        if (!(rq.headers().authorization || '').includes('.c2ln')) return r.fulfill(J({ code: '42501', message: 'permission denied for function feed' }, 401));
        const x = await (await fetch(URL + '__rpc/' + u.pathname.split('/').pop(), { method: 'POST', headers: { 'x-user': ids.sofia }, body: rq.postData() || '{}' })).json();
        return r.fulfill(x.error ? J(x.error, 400) : J(x.data));
      }
      return r.fulfill(J({}));
    });
    await s.addInitScript(() => { if (sessionStorage.off) Object.defineProperty(navigator, 'onLine', { get: () => sessionStorage.off !== '1' }); });
    await s.goto(URL + 'icon.svg'); await s.evaluate(([k, v]) => { localStorage.setItem(k, JSON.stringify(v)); sessionStorage.off = '1'; }, [KEY, session(now() - 60)]);
    await s.goto(URL + '#loja'); await s.waitForSelector('[data-a="retry"]', { timeout: 4000 }); assert.ok(!/s-inicio/.test(await screen(s)));
    assert.ok(await s.evaluate(k => !!localStorage.getItem(k), KEY), 'sessão continua guardada');
    net = 'on'; await s.evaluate(() => { sessionStorage.off = '0'; dispatchEvent(new Event('online')); }); await s.waitForSelector('#s-loja:not([hidden]) #shG .lc');
    // A senha foi trocada em outro aparelho: a renovação é recusada com o app aberto.
    net = 'refused'; await s.evaluate(k => { const v = JSON.parse(localStorage.getItem(k)); v.expires_at = 1; localStorage.setItem(k, JSON.stringify(v)); }, KEY);
    await go(s, 'ranking'); await s.waitForSelector('#s-inicio:not([hidden])'); assert.ok(await s.isVisible('#toast:has-text("Sua sessão terminou")')); assert.ok(await s.evaluate(k => !localStorage.getItem(k), KEY));
  });
  await T('sessão encerrada volta ao início; Sair não mostra aviso de sessão terminada', async () => {
    const s = await open('sofia'); await s.evaluate(() => { localStorage.removeItem('fake_session'); window.fakeAuth.emit('SIGNED_OUT', null); });
    await s.waitForSelector('#s-inicio:not([hidden])'); assert.ok((await s.textContent('#toast')).includes('Sua sessão terminou'));
    await enter(s, 'sofia'); await s.waitForSelector('#feedL .post:not(.sk)'); await s.evaluate(() => { document.querySelector('#toast').textContent = ''; }); await out(s); await wait(200); assert.strictEqual(await s.textContent('#toast'), '');
  });
  await T('recusa do banco por falta de sessão não aparece em inglês nem desloga', async () => {
    const s = await open('sofia'); await s.route('**/__rpc/ranking', r => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ data: null, error: { code: '42501', message: 'permission denied for function ranking' } }) }));
    await go(s, 'ranking'); await s.waitForSelector('#rkL [data-a="retry"]'); assert.ok(!/permission/.test(await s.textContent('#rkL'))); assert.strictEqual(await screen(s), 's-ranking');
  });
  await T('outra aba entrou com outra conta: a primeira se atualiza', async () => {
    const a = await open('laura'), b = await a.context().newPage(); await b.goto(URL); await b.waitForSelector('#feedL .post:not(.sk)');
    await a.evaluate(() => { window.OLD = 1; }); const r = (await q("select id, email from profiles where email = 'julia@exemplo.com'"))[0];
    await b.evaluate(r => { const v = JSON.parse(localStorage.fake_session); v.user = Object.assign(v.user, r); localStorage.fake_session = JSON.stringify(v); return window.fakeAuth.emit('SIGNED_IN'); }, r);
    await a.waitForFunction(() => !window.OLD); await a.waitForSelector('#feedL .post:not(.sk)'); await go(a, 'ajustes'); await a.waitForSelector('#cfgL:has-text("julia@exemplo.com")');
    await a.evaluate(() => { window.OLD = 1; return window.fakeAuth.emit('SIGNED_IN'); }); await wait(300); assert.ok(await a.evaluate(() => window.OLD), 'mesma conta não recarrega');
  });
  await T('conta suspensa: diz o motivo com o app aberto e ao entrar', async () => {
    const s = await open('matias'); await rpc('ana', 'admin_ban', { p_user: ids.matias, p_banned: true });
    try {
      await s.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await s.waitForSelector('#s-inicio:not([hidden])'); assert.ok((await s.textContent('#toast')).includes('suspensa'));
      await enter(s, 'matias'); await s.waitForSelector('#lgErr:not([hidden]):has-text("suspensa")'); await wait(200); assert.ok(await s.evaluate(() => !localStorage.fake_session));
    } finally { await rpc('ana', 'admin_ban', { p_user: ids.matias, p_banned: false }); }
  });
  await T('trocar a senha exige a atual, menos para quem só usa Google ou veio do link do e-mail', async () => {
    const s = await open('laura'), done = '#toast:has-text("Senha alterada")', set = async () => { await go(s, 'senha'); await s.waitForSelector('#s-senha:not([hidden])'); await s.fill('#pw1', 'novasenha123'); await s.click('#pwF button'); };
    await set(); await s.waitForSelector('#toast:has-text("Digite a senha atual")'); await s.fill('#pw0', 'demo1234'); await s.click('#pwF button'); await s.waitForSelector(done);
    // Link "esqueci a senha": continua valendo se recarregar no meio, e só uma vez.
    await s.goto(URL + '?code=x'); await s.waitForSelector('#feedL .post:not(.sk)'); await s.evaluate(() => window.fakeAuth.emit('PASSWORD_RECOVERY')); await s.waitForSelector('#pwT:has-text("Criar nova senha")'); await s.reload(); await s.waitForSelector('#s-senha:not([hidden]) #pwT:has-text("Criar nova senha")');
    assert.ok(await s.isHidden('#pwCur')); await s.fill('#pw1', 'novasenha123'); await s.click('#pwF button'); await s.waitForSelector(done); await s.waitForSelector('#s-feed:not([hidden])');
    await s.reload(); await s.waitForSelector('#feedL .post:not(.sk)'); await go(s, 'senha'); await s.waitForSelector('#pwCur:not([hidden])');
    // Conta só do Google: não tem senha para conferir.
    await s.evaluate(() => { const v = JSON.parse(localStorage.fake_session); v.user.identities = [{ provider: 'google' }]; localStorage.fake_session = JSON.stringify(v); }); await go(s, 'feed'); await s.reload(); await s.waitForSelector('#feedL .post:not(.sk)');
    await set(); await s.waitForSelector(done);
  });
  await T('link de publicação aberto sem login é retomado depois de entrar', async () => {
    const s = await page(); await go(s, 'post/3'); await wait(150); await enter(s, 'camila'); await s.waitForSelector('#s-post:not([hidden]) #postC .post'); assert.strictEqual(await s.evaluate(() => location.hash), '#post/3');
    await out(s); await enter(s, 'bruno'); await s.waitForSelector('#feedL .post:not(.sk)'); assert.strictEqual(await s.evaluate(() => location.hash), '#feed');
    await out(s); await go(s, 'post/3'); await wait(150); // volta do Google: a página recarrega já com a sessão
    await s.evaluate(async e => { const r = await (await fetch('/__login', { method: 'POST', body: JSON.stringify({ email: e, password: 'x' }) })).json(); localStorage.fake_session = JSON.stringify(r); }, 'bruno@exemplo.com');
    await s.goto('about:blank'); await s.goto(URL + '?code=x'); await s.waitForSelector('#s-post:not([hidden]) #postC .post');
  });

  // ---------- Troca de conta no mesmo aparelho ----------
  await T('nada da conta anterior aparece para a próxima: saque, rascunho e busca', async () => {
    await q("insert into wallet_entries(user_id, kind, amount, available_at, created_at) values ($1, 'sale', 777000, 0, _now()), ($2, 'sale', 90000, 0, _now())", [ids.sofia, ids.bruno]);
    const cb = await conv('bruno', 'diego'), s = await open('sofia'); await go(s, 'carteira'); await s.click('[data-a="wlOut"]'); await s.fill('#wl_holder', 'Titular Sofia'); await s.fill('#wl_key', 'pix-da-sofia'); await s.click('[data-a="wlM"][data-k="carteira"]'); await s.click('#sheet [data-a="closeSheet"]');
    await chat(s, c1); await s.fill('#cin', 'rascunho da Sofia'); await go(s, 'chat'); await s.fill('#cs', 'zzz');
    await slow(s, 'wallet_get', { after: 1500 }); await go(s, 'carteira'); await wait(100); await out(s); await enter(s, 'bruno'); await s.waitForSelector('#feedL .post:not(.sk)');
    await wait(1300); await slow(s, 'wallet_get', { ms: 500 }); await go(s, 'carteira'); await wait(200); assert.ok(!/7\.770/.test(await s.textContent('#wlC')), 'saldo da outra conta');
    await s.waitForSelector('#wlC:has-text("900,00")'); await s.click('[data-a="wlOut"]'); assert.strictEqual(await s.inputValue('#wl_holder') + await s.inputValue('#wl_key'), ''); assert.strictEqual(await s.inputValue('#wlA'), '900,00'); await s.click('#sheet [data-a="closeSheet"]');
    await chat(s, cb); assert.strictEqual(await s.inputValue('#cin'), ''); await go(s, 'chat'); assert.strictEqual(await s.inputValue('#cs'), '');
  });

  // ---------- Respostas atrasadas, rede e telas ----------
  await T('material: queda de rede oferece "Tentar de novo" e erro atrasado não troca outra tela', async () => {
    const s = await open('valentina'); await slow(s, 'shop_get', { fail: true }); await go(s, 'material/2'); await s.click('#mtC [data-a="retry"]'); await s.waitForSelector('#mtB [data-a="buy"]');
    await slow(s, 'shop_get', { ms: 700, fail: true }); await go(s, 'material/3'); await wait(100); await go(s, 'material/5'); await s.waitForSelector('#mtB [data-a="buy"]'); await wait(800); assert.ok(await s.isVisible('#mtC h3')); assert.strictEqual(await s.locator('#mtC .empty').count(), 0);
    await go(s, 'loja'); await s.waitForSelector('#shG .lc'); await slow(s, 'shop_mine', { ms: 600, fail: true }); await s.click('#shT [data-k="c"]'); await s.click('#shT [data-k="x"]'); await wait(900); assert.ok(await s.locator('#shG .lc').count() > 1);
    await go(s, 'material/99999'); await s.waitForSelector('#mtC:has-text("Material indisponível")');
    await slow(s, 'get_conversation', { fail: true }); await go(s, 'conversa/' + await conv('valentina', 'laura')); await s.waitForSelector('#msgs [data-a="retry"]');
  });
  await T('pedido aberto de anúncio pausado abre e pode ser cancelado', async () => {
    await q("insert into settings values ('pay_currency_ready', 'on') on conflict (key) do update set value = 'on'"); await rpc('ana', 'admin_pay_settings', { p: { pay_online: true } });
    const seller = (await q('select p.email from listings l join profiles p on p.id = l.user_id where l.id = 2'))[0].email.split('@')[0];
    try {
      await q('select _pay_begin(2, $1)', [ids.valentina]); await rpc(seller, 'shop_save', { p: { status: 'paused' }, p_id: 2 });
      const s = await open('valentina'); await go(s, 'loja/compras'); await s.click('#shL .orw'); await s.click('#mtB [data-a="payCancel"]'); await s.waitForSelector('#toast:has-text("Pedido cancelado")');
    } finally { await rpc(seller, 'shop_save', { p: { status: 'active' }, p_id: 2 }); await rpc('ana', 'admin_pay_settings', { p: { pay_online: false } }); }
  });
  await T('painel: só a última aba e a última busca desenham, e a busca fica depois do selo', async () => {
    const s = await open('ana'); await slow(s, 'admin_reports', { after: 700 }); await go(s, 'admin'); await s.click('#atB [data-k="selos"]'); await wait(1000); assert.ok(/Confira os documentos/.test(await s.textContent('#admC')));
    await s.click('#atB [data-k="users"]'); await s.waitForSelector('#auL .ad'); await slow(s, 'admin_users', { after: 900 }); await s.fill('#auq', 's'); await wait(350); await s.fill('#auq', 'gimenez lucas'); await wait(1200); assert.strictEqual(await s.locator('#auL .ad').count(), 1);
    await s.click('#auL .ad-b .btn:last-child'); await s.waitForSelector('#toast:has-text("Selo")'); await wait(300); assert.strictEqual(await s.inputValue('#auq'), 'gimenez lucas'); assert.strictEqual(await s.locator('#auL .ad').count(), 1);
    await s.evaluate(() => { document.querySelector('#toast').textContent = ''; }); await slow(s, 'admin_users', { after: 500 }); await s.fill('#auq', 'ana'); await wait(350); await s.click('#atB [data-k="den"]'); await wait(700); assert.strictEqual(await s.textContent('#toast'), '');
  });
  await T('perfil: tocar duas vezes em Salvar volta uma tela só; interruptor volta se a gravação falhar', async () => {
    const s = await open('camila'); await go(s, 'perfil'); await s.click('a[href="#editar"]'); await s.fill('#edB', 'bio'); await s.evaluate(() => { const b = document.querySelector('[data-a="saveProf"]'); b.click(); b.click(); }); await wait(700); assert.strictEqual(await s.evaluate(() => location.hash), '#perfil');
    await go(s, 'ajustes'); await s.waitForSelector('#onSw', { state: 'attached' }); await slow(s, 'update_me', { fail: true }); await s.evaluate(() => document.querySelector('#onSw').click()); await s.waitForSelector('#toast:not([hidden])'); await wait(300); assert.ok(await s.isChecked('#onSw'));
  });
  await T('comentários: apagar um não descarta o que está sendo escrito', async () => {
    const p = await rpc('camila', 'create_post', { p: { type: 'text', text: 'para comentar', comments_open: true } }); await rpc('camila', 'add_comment', { p_id: p.id, p_text: 'apague' });
    const s = await open('camila'); await go(s, 'post/' + p.id); await s.click('#postC [data-a="cmt"]'); await s.fill('#cmI', 'ainda escrevendo'); await s.click('[data-a="cmDel"]'); await s.click('#sheet [data-a="cmt"]'); await s.waitForSelector('#cmF'); assert.strictEqual(await s.inputValue('#cmI'), 'ainda escrevendo', 'cancelar também devolve o texto');
    await s.click('[data-a="cmDel"]'); await s.click('#sheet [data-a="cmDelOk"]'); await s.waitForFunction(() => document.querySelector('#cmF') && !document.querySelector('[data-a="cmDel"]')); assert.strictEqual(await s.inputValue('#cmI'), 'ainda escrevendo');
  });

  // O servidor salva, mas a resposta se perde: é a queda de internet que duplicava.
  const lost = (pg, fn) => pg.route('**/__rpc/' + fn, async r => { await r.fetch(); await r.abort().catch(() => {}); }, { times: 1 });
  const nOf = async (tb, txt) => (await q(`select count(*)::int n from ${tb} where text = $1`, [txt]))[0].n;
  await T('internet cai depois de salvar: tentar de novo não repete publicação nem comentário', async () => {
    const s = await open('camila'); await go(s, 'novo'); await s.fill('#txt', 'post de rede ruim'); await lost(s, 'send_once');
    await s.click('#pubB'); await s.waitForSelector('#toast:not([hidden])'); assert.strictEqual(await nOf('posts', 'post de rede ruim'), 1);
    await s.waitForSelector('#pubB:not([disabled])'); await s.click('#pubB'); await s.waitForSelector('#s-feed:not([hidden])'); assert.strictEqual(await nOf('posts', 'post de rede ruim'), 1);
    // Publicar o mesmo texto de propósito, depois de ter dado certo, continua possível.
    await go(s, 'novo'); await s.fill('#txt', 'post de rede ruim'); await s.click('#pubB'); await s.waitForSelector('#s-feed:not([hidden])'); assert.strictEqual(await nOf('posts', 'post de rede ruim'), 2);
    const [p] = await q("select id from posts where text = 'post de rede ruim' order by id limit 1");
    await go(s, 'post/' + p.id); await s.click('#postC [data-a="cmt"]'); await s.fill('#cmI', 'comentário de rede ruim'); await lost(s, 'send_once');
    await s.press('#cmI', 'Enter'); await s.waitForSelector('#cmF:not(.busy)'); await wait(300); assert.strictEqual(await nOf('comments', 'comentário de rede ruim'), 1);
    await s.press('#cmI', 'Enter'); await s.waitForSelector('#cmsL .cm'); await wait(300); assert.strictEqual(await nOf('comments', 'comentário de rede ruim'), 1);
  });
  await T('internet cai depois de salvar: mensagem não se repete, e duas iguais de propósito vão as duas', async () => {
    const c = (await rpc('camila', 'open_conversation', { p_user: ids.sofia })).id, cnt = async () => (await q("select count(*)::int n from messages where conv_id = $1 and kind = 'msg'", [c]))[0].n, n0 = await cnt();
    const s = await open('camila'); await chat(s, c); await lost(s, 'send_once'); await say(s, 'oi de rede ruim');
    await s.waitForFunction(() => document.querySelector('#cin').value === 'oi de rede ruim'); await s.press('#cin', 'Enter'); await s.waitForFunction(() => !document.querySelector('#msgs .pend')); await wait(300);
    assert.strictEqual(await cnt(), n0 + 1); assert.strictEqual((await texts(s)).filter(t => t === 'oi de rede ruim').length, 1);
    await say(s, 'ok'); await say(s, 'ok'); await wait(900); assert.strictEqual(await cnt(), n0 + 3);
    await lost(s, 'send_once'); await say(s, 'sim'); await s.waitForFunction(() => document.querySelector('#cin').value === 'sim'); await s.fill('#cin', ''); await say(s, 'sim'); await wait(700); assert.strictEqual(await cnt(), n0 + 5, 'apagou e escreveu de novo: é outra mensagem');
  });
  await T('biblioteca oficial: sair sem internet apaga a sessão do aparelho', async () => {
    for (const off of [true, false]) {
      const pg = await page({ blank: true });
      await pg.route('**/vendor-supabase.js*', r => r.fulfill({ contentType: 'text/javascript', body: REAL }));
      const user = { id: ids.camila, email: 'camila@exemplo.com', aud: 'authenticated', identities: [{ provider: 'email' }] }, me = await rpc('camila', 'get_me');
      const jwt = ['{"alg":"HS256"}', JSON.stringify({ sub: ids.camila, exp: Math.floor(Date.now() / 1000) + 3600 }), 'x'].map(x => Buffer.from(x).toString('base64url')).join('.');
      let down = false; const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
      await pg.route(/supabase\.co/, r => { if (down) return r.abort(); if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors }); return r.fulfill({ headers: cors, contentType: 'application/json', body: JSON.stringify(/get_me/.test(r.request().url()) ? me : /feed/.test(r.request().url()) ? { posts: [], more: false } : {}) }); });
      await pg.goto(URL + 'termos.html'); const key = 'sb-awsvceqysbztbtpkulce-auth-token';
      await pg.evaluate(([k, v]) => localStorage.setItem(k, v), [key, JSON.stringify({ access_token: jwt, refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user })]);
      await pg.goto(URL); await pg.waitForSelector('#s-feed:not([hidden])', { timeout: 10000 }); await go(pg, 'ajustes'); await pg.waitForSelector('[data-a="logout"]');
      down = true; if (off) await pg.context().setOffline(true);
      await pg.click('[data-a="logout"]'); await pg.waitForSelector('#s-inicio:not([hidden])', { timeout: 14000 });
      assert.strictEqual(await pg.evaluate(k => localStorage.getItem(k), key), null, off ? 'sem internet' : 'servidor fora'); await pg.context().close();
    }
  });
  await T('perfil com mais de 60 publicações mostra todas, e ao voltar continua do mesmo tamanho', async () => {
    await db.query("insert into posts(user_id, type, text, anon, anon_faculty, comments_open, created_at) select $1, 'text', 'muitas ' || g, g > 150, '', true, g from generate_series(1, 260) g", [ids.thiago]);
    const n = (await q('select count(*)::int n from posts where user_id = $1 and not anon and not removed', [ids.thiago]))[0].n, all = pg => pg.waitForFunction(k => document.querySelectorAll('#pfC .tile').length === k, n, { timeout: 9000 });
    const down = async pg => { for (let i = 0; i < 12; i++) { await pg.evaluate(() => { const b = document.querySelector('#pfC [data-a="pfMore"]'); if (b) b.scrollIntoView(); }); await wait(120); } };
    const s = await open('sofia'); await go(s, 'perfil/' + ids.thiago); await s.waitForSelector('#pfC .tile'); await down(s); await all(s);
    assert.strictEqual(new Set(await s.$$eval('#pfC .tile', l => l.map(x => x.hash))).size, n); assert.strictEqual(await s.$('#pfC [data-a="pfMore"]'), null);
    await go(s, 'ranking'); await wait(200); await go(s, 'perfil/' + ids.thiago); await wait(700); await all(s);
    const t = await open('thiago'); await go(t, 'perfil'); await t.click('[data-a="pt"][data-k="a"]'); await t.waitForSelector('#pfC .gnote'); await down(t); const an = (await q('select count(*)::int n from posts where user_id = $1 and anon and not removed', [ids.thiago]))[0].n;
    await t.waitForFunction(k => document.querySelectorAll('#pfC .tile').length === k, an, { timeout: 9000 });
    await assert.rejects(rpc('sofia', 'profile_posts', { p_user: ids.thiago, p_anon: true, p_before: 999999 }), /não encontrado/);
  });
  await T('link quebrado não mostra texto técnico', async () => {
    const s = await open('sofia');
    for (const [h, box] of [['post/abc', '#postC'], ['post/99999999999999999999', '#postC'], ['perfil/%', '#pfC'], ['material/abc', '#mtC'], ['conversa/abc', '#msgs'], ['conversa/99999999999999999999', '#msgs']]) {
      await go(s, h); await s.waitForFunction(b => /encontrad/.test(document.querySelector(b).textContent), box); assert.ok(!/Rota|URI|bigint|GET/.test(await s.textContent(box)), h);
    }
  });

  await browser.close(); await db.end();
  if (errors.length) console.error('Erros no console:\n' + errors.join('\n'));
  if (bad.length || errors.length) { console.error(`FALHOU: ${bad.length} de ${total}`); process.exit(1); }
  console.log(`OK: ${total} itens`);
})().catch(e => { console.error('FALHOU\n' + (e.stack || e)); process.exit(1); });
