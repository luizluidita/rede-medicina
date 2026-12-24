'use strict';
// Servidor local para testar o app inteiro sem o Supabase de verdade:
// serve o site e executa as funções do schema.sql num PostgreSQL local (com stubs.sql).
// Uso: TEST_DB=postgres://postgres:postgres@localhost/mdev node supabase/test/local/server.js
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { Pool } = require('pg');

const ROOT = path.join(__dirname, '..', '..', '..');
const PORT = process.env.PORT || 8787;
const pool = new Pool({ connectionString: process.env.TEST_DB || 'postgres://postgres:postgres@localhost/mdev' });
const files = new Map(); // "bucket/caminho" -> { type, data }
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.webmanifest': 'application/manifest+json' };

async function asUser(uid, sql, args) {
  const c = await pool.connect();
  try {
    await c.query('begin');
    await c.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: uid || '' })]);
    await c.query('set local role authenticated');
    const r = await c.query(sql, args);
    await c.query('commit');
    return r.rows[0].r;
  } catch (e) { await c.query('rollback'); throw e; } finally { c.release(); }
}
const body = req => new Promise(res => { const ch = []; req.on('data', d => ch.push(d)); req.on('end', () => res(Buffer.concat(ch))); });
const json = (res, o, code = 200) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
const session = u => ({ access_token: 'x', user: { id: u.id, email: u.email, identities: [{ provider: 'email' }] } });

// Mercado Pago simulado + Edge Function "pagamento" rodando aqui mesmo (mesmo código que vai para o Supabase).
const MP = require('../fake-mp')('APP_USR-teste', 'https://mp.local/checkout/');
let payHandler = null;
async function asService(sql, args) {
  const c = await pool.connect();
  try { await c.query('begin'); await c.query('set local role service_role'); const r = await c.query(sql, args); await c.query('commit'); return r.rows[0].r; }
  catch (e) { await c.query('rollback'); throw e; } finally { c.release(); }
}
// Edge Function "avisos" (mesmo código do Supabase), com os serviços de push simulados: PUSHED guarda o que sairia para o celular.
const PUSHED = [], pushState = { status: 201 };
let avisosHandler = null;
async function getAvisos() {
  if (avisosHandler) return avisosHandler;
  const { makeHandler } = await import(path.join(ROOT, 'supabase/functions/avisos/index.ts'));
  avisosHandler = makeHandler({ SUPABASE_URL: 'http://sb.local', SUPABASE_SERVICE_ROLE_KEY: 'svc' }, async (url, init) => {
    const u = new URL(url), res = (o, status = 200) => new Response(JSON.stringify(o), { status });
    if (u.host !== 'sb.local') { PUSHED.push({ endpoint: url, headers: init.headers, body: Buffer.from(init.body).toString('base64') }); return res({}, pushState.status); }
    const fn = u.pathname.slice(13), b = JSON.parse(init.body), keys = Object.keys(b);
    try { return res(await asService(`select public.${fn}(${keys.map((k, i) => `${k} => $${i + 1}`).join(', ')}) as r`, keys.map(k => b[k]))); } catch (e) { return res({ message: e.message }, 400); }
  });
  return avisosHandler;
}
async function getPayHandler() {
  if (payHandler) return payHandler;
  const { makeHandler } = await import(path.join(ROOT, 'supabase/functions/pagamento/index.ts'));
  const res = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } });
  const fakeFetch = async (url, init = {}) => {
    const r = MP.fetch(url, init); if (r) return r;
    const u = new URL(url), b = init.body ? JSON.parse(init.body) : null;
    if (u.pathname === '/auth/v1/user') { const t = (init.headers.Authorization || '').replace('Bearer tok-', ''); return t ? res({ id: t }) : res({}, 401); }
    if (u.pathname.startsWith('/rest/v1/rpc/')) {
      const fn = u.pathname.slice(13), keys = Object.keys(b);
      try { return res(await asService(`select public.${fn}(${keys.map((k, i) => `${k} => $${i + 1}`).join(', ')}) as r`, keys.map(k => (b[k] !== null && typeof b[k] === 'object' ? JSON.stringify(b[k]) : b[k])))); }
      catch (e) { return res({ message: e.message }, 400); }
    }
    throw new Error('rota inesperada ' + url);
  };
  payHandler = makeHandler({ SUPABASE_URL: 'http://sb.local', SUPABASE_SERVICE_ROLE_KEY: 'svc', MP_ACCESS_TOKEN: 'APP_USR-teste' }, fakeFetch);
  return payHandler;
}

async function handle(req, res) {
  const u = new URL(req.url, 'http://x'), p = decodeURIComponent(u.pathname), uid = req.headers['x-user'] || '';
  if (p.startsWith('/__rpc/')) {
    const fn = p.slice(7), args = JSON.parse((await body(req)).toString() || '{}'), keys = Object.keys(args);
    if (!/^[a-z_]+$/.test(fn) || keys.some(k => !/^[a-z0-9_]+$/.test(k))) return json(res, { data: null, error: { message: 'inválido' } });
    try {
      const sql = 'select public.' + fn + '(' + keys.map((k, i) => k + ' => $' + (i + 1)).join(', ') + ') as r';
      const data = await asUser(uid, sql, keys.map(k => (args[k] !== null && typeof args[k] === 'object' ? JSON.stringify(args[k]) : args[k])));
      return json(res, { data, error: null });
    } catch (e) { return json(res, { data: null, error: { message: e.code === '42883' ? 'Could not find the function public.' + fn : e.message, code: e.code } }); }
  }
  if (p === '/__fn/avisos') {
    const r = await (await getAvisos())(new Request('http://fn/avisos', { method: 'POST', body: await body(req) }));
    res.writeHead(r.status, { 'content-type': 'application/json' }); return res.end(await r.text());
  }
  if (p === '/__pushed') { const l = PUSHED.splice(0); if (u.searchParams.has('status')) pushState.status = +u.searchParams.get('status'); return json(res, l); }
  if (p === '/__fn/pagamento') {
    const h = await getPayHandler();
    const r = await h(new Request('http://fn/pagamento', { method: 'POST', headers: { authorization: req.headers.authorization || '' }, body: await body(req) }));
    res.writeHead(r.status, { 'content-type': 'application/json' }); return res.end((await r.text()).replace('https://mp.local/checkout/', '/__mp/'));
  }
  if (p.startsWith('/__mp/')) { // página do Mercado Pago simulada; ?acao=pagar, recusar ou mudo (pago, mas sem aviso e sem voltar)
    const pref = MP.prefs.get(p.slice(6)), act = u.searchParams.get('acao'); if (!pref) { res.writeHead(404); return res.end(); }
    const ref = pref.external_reference, back = '/?pagamento=' + ref;
    if (act === 'mudo') { MP.pay(ref); res.writeHead(200); return res.end('pago'); }
    if (act) {
      const y = MP.pay(ref, act === 'recusar' ? { status: 'rejected', payment_type_id: 'credit_card' } : {}), h = await getPayHandler();
      await h(new Request('http://fn/pagamento', { method: 'POST', body: JSON.stringify({ type: 'payment', data: { id: String(y.id) } }) }));
      res.writeHead(303, { location: back + '&status=' + y.status + '&external_reference=' + ref }); return res.end();
    }
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    return res.end(`<!doctype html><meta name="viewport" content="width=device-width"><body style="font-family:sans-serif;padding:24px"><h2>Mercado Pago (simulado)</h2><p>${pref.items[0].title}</p><p><b>R$ ${pref.items[0].unit_price.toFixed(2).replace('.', ',')}</b></p><p><a id="ppPay" href="?acao=pagar">Pagar com Pix</a></p><p><a id="ppNo" href="?acao=recusar">Cartão recusado</a></p><a id="ppBack" href="${back}">Voltar sem pagar</a></body>`);
  }
  if (p === '/__login') {
    const b = JSON.parse((await body(req)).toString());
    const r = await pool.query('select id, email from auth.users where email = $1', [b.email]);
    return json(res, r.rows[0] && b.password ? session(r.rows[0]) : { error: { message: 'Invalid login credentials' } });
  }
  if (p === '/__signup') {
    const b = JSON.parse((await body(req)).toString());
    if ((await pool.query('select 1 from auth.users where email = $1', [b.email])).rows[0]) return json(res, { error: { message: 'User already registered' } });
    const r = await pool.query('insert into auth.users(email, raw_user_meta_data) values ($1, $2) returning id, email', [b.email, b.meta]);
    return json(res, session(r.rows[0]));
  }
  if (p.startsWith('/__upload/')) { files.set(p.slice(10), { type: req.headers['content-type'], data: await body(req) }); return json(res, { ok: true }); }
  if (p.startsWith('/__file/')) {
    const key = p.slice(8), f = files.get(key), bucket = key.split('/')[0], name = key.slice(bucket.length + 1), who = u.searchParams.get('u');
    // Buckets privados seguem as mesmas regras do Storage (funções do schema).
    let ok = true;
    if (bucket === 'shop') ok = await asUser(who, 'select public.shop_can_read($1) as r', [name]).catch(() => false);
    if (bucket === 'chat') ok = await asUser(who, 'select public.is_participant($1) as r', [name.split('/')[0]]).catch(() => false);
    if (!f || !ok) { res.writeHead(ok ? 404 : 403); return res.end(ok ? 'não encontrado' : 'sem permissão'); }
    const type = f.type || 'application/octet-stream', g = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || ''); // pedaços, como no Storage: sem isso o áudio não pula
    if (g && +g[1] < f.data.length) {
      const a = +g[1], z = Math.min(g[2] ? +g[2] : Infinity, f.data.length - 1);
      res.writeHead(206, { 'content-type': type, 'accept-ranges': 'bytes', 'content-range': `bytes ${a}-${z}/${f.data.length}`, 'content-length': z - a + 1 }); return res.end(f.data.subarray(a, z + 1));
    }
    res.writeHead(200, { 'content-type': type, 'accept-ranges': 'bytes', 'content-length': f.data.length });
    return res.end(f.data);
  }
  let file = p === '/' ? '/index.html' : p;
  if (file === '/vendor-supabase.js') file = '/supabase/test/local/fake-supabase.js';
  const full = path.join(ROOT, file);
  if ((file === '/sw.js' && !process.env.SW) || !full.startsWith(ROOT) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) { res.writeHead(404); return res.end('não encontrado'); }
  res.writeHead(200, { 'content-type': MIME[path.extname(full)] || 'application/octet-stream', 'cache-control': 'no-store' });
  res.end(fs.readFileSync(full));
}

http.createServer((req, res) => { handle(req, res).catch(e => json(res, { error: { message: e.message } }, 500)); })
  .listen(PORT, () => console.log('App de teste em http://localhost:' + PORT));
