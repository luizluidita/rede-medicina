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

async function handle(req, res) {
  const u = new URL(req.url, 'http://x'), p = decodeURIComponent(u.pathname), uid = req.headers['x-user'] || '';
  if (p.startsWith('/__rpc/')) {
    const fn = p.slice(7), args = JSON.parse((await body(req)).toString() || '{}'), keys = Object.keys(args);
    if (!/^[a-z_]+$/.test(fn) || keys.some(k => !/^[a-z_]+$/.test(k))) return json(res, { data: null, error: { message: 'inválido' } });
    try {
      const sql = 'select public.' + fn + '(' + keys.map((k, i) => k + ' => $' + (i + 1)).join(', ') + ') as r';
      const data = await asUser(uid, sql, keys.map(k => (args[k] !== null && typeof args[k] === 'object' ? JSON.stringify(args[k]) : args[k])));
      return json(res, { data, error: null });
    } catch (e) { return json(res, { data: null, error: { message: e.code === '42883' ? 'Could not find the function public.' + fn : e.message, code: e.code } }); }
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
    res.writeHead(200, { 'content-type': f.type || 'application/octet-stream' });
    return res.end(f.data);
  }
  let file = p === '/' ? '/index.html' : p;
  if (file === '/vendor-supabase.js') file = '/supabase/test/local/fake-supabase.js';
  const full = path.join(ROOT, file);
  if (file === '/sw.js' || !full.startsWith(ROOT) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) { res.writeHead(404); return res.end('não encontrado'); }
  res.writeHead(200, { 'content-type': MIME[path.extname(full)] || 'application/octet-stream', 'cache-control': 'no-store' });
  res.end(fs.readFileSync(full));
}

http.createServer((req, res) => { handle(req, res).catch(e => json(res, { error: { message: e.message } }, 500)); })
  .listen(PORT, () => console.log('App de teste em http://localhost:' + PORT));
