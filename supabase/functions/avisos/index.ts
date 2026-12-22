// @ts-nocheck
// =====================================================================
//  Edge Function "avisos": envia as notificações do celular (Web Push).
//
//  O banco põe o aviso na fila (push_queue) e chama esta função, que retira
//  a fila e entrega aos serviços de push dos navegadores (Google, Apple,
//  Mozilla, Microsoft). O conteúdo vai criptografado para o aparelho (RFC 8291).
//
//  Não precisa configurar nenhum segredo: as chaves do push são criadas aqui
//  na primeira vez e guardadas no Vault do banco.
//
//  Desligue "Verify JWT": o banco chama sem login. Chamar de fora não faz mal,
//  porque a função não aceita conteúdo; só envia o que já está na fila.
// =====================================================================

const SITE = 'https://luizluidita.github.io/rede-medicina/'; // contato exigido pelos serviços de push
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const enc = new TextEncoder();
const EC = { name: 'ECDH', namedCurve: 'P-256' }, ES = { name: 'ECDSA', namedCurve: 'P-256' };
export const b64 = u => btoa(String.fromCharCode(...new Uint8Array(u))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const unb64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const cat = (...l) => { const o = new Uint8Array(l.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of l) { o.set(x, i); i += x.length; } return o; };
async function hmac(key, data) {
  const k = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, data));
}

export async function newKeys() {
  const k = await crypto.subtle.generateKey(ES, true, ['sign', 'verify']);
  return { pub: b64(await crypto.subtle.exportKey('raw', k.publicKey)), jwk: await crypto.subtle.exportKey('jwk', k.privateKey) };
}

// Criptografa para um aparelho (RFC 8291, aes128gcm). test = { keys, salt } só nos testes.
export async function encrypt(text, p256dh, auth, test) {
  const ua = unb64(p256dh), salt = test ? test.salt : crypto.getRandomValues(new Uint8Array(16));
  const as = test ? test.keys : await crypto.subtle.generateKey(EC, true, ['deriveBits']);
  const asPub = new Uint8Array(await crypto.subtle.exportKey('raw', as.publicKey));
  const uaKey = await crypto.subtle.importKey('raw', ua, EC, false, []);
  const secret = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, as.privateKey, 256));
  const one = new Uint8Array([1]);
  const ikm = await hmac(await hmac(unb64(auth), secret), cat(enc.encode('WebPush: info\0'), ua, asPub, one));
  const prk = await hmac(salt, ikm);
  const cek = (await hmac(prk, cat(enc.encode('Content-Encoding: aes128gcm\0'), one))).slice(0, 16);
  const nonce = (await hmac(prk, cat(enc.encode('Content-Encoding: nonce\0'), one))).slice(0, 12);
  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const data = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, cat(enc.encode(text), new Uint8Array([2]))));
  return cat(salt, new Uint8Array([0, 0, 16, 0, asPub.length]), asPub, data);
}

// Assinatura que identifica o app para o serviço de push (VAPID, RFC 8292).
export async function vapid(keys, endpoint, now = Date.now()) {
  const part = o => b64(enc.encode(JSON.stringify(o)));
  const body = part({ typ: 'JWT', alg: 'ES256' }) + '.' + part({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: SITE });
  const k = await crypto.subtle.importKey('jwk', keys.jwk, ES, false, ['sign']);
  return `vapid t=${body}.${b64(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, k, enc.encode(body)))}, k=${keys.pub}`;
}

export function makeHandler(env, fetchFn) {
  const doFetch = fetchFn || fetch, svc = env.SUPABASE_SERVICE_ROLE_KEY;
  const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
  async function rpc(fn, args) {
    const r = await doFetch(`${env.SUPABASE_URL}/rest/v1/rpc/${fn}`, { method: 'POST',
      headers: { apikey: svc, Authorization: 'Bearer ' + svc, 'Content-Type': 'application/json' }, body: JSON.stringify(args || {}) });
    const t = await r.text();
    if (!r.ok) throw new Error(fn + ': ' + t.slice(0, 200));
    return t ? JSON.parse(t) : null;
  }
  const url = `${env.SUPABASE_URL}/functions/v1/avisos`;
  async function getKeys() {
    let k = await rpc('_push_config', { p_url: url });
    if (!k) k = await rpc('_push_config', { p_url: url, p_keys: JSON.stringify(await newKeys()) });
    return JSON.parse(k);
  }
  async function send(m, keys) {
    try {
      const r = await doFetch(m.endpoint, { method: 'POST', body: await encrypt(JSON.stringify({ title: m.title, body: m.body, url: m.url, tag: m.tag }), m.p256dh, m.auth),
        headers: { Authorization: await vapid(keys, m.endpoint), 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: '86400', Urgency: 'high', Topic: m.tag } });
      if (!r.ok) console.error('push', r.status, (await r.text()).slice(0, 200));
      return r.status;
    } catch (e) { console.error('push', e && e.message); return 0; }
  }
  return async function handler(req) {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
    if (req.method !== 'POST') return json({ error: 'Método não permitido.' }, 405);
    const b = await req.json().catch(() => null);
    try {
      const keys = await getKeys();
      if (b && b.action === 'key') return json({ key: keys.pub });
      const list = await rpc('_push_take');
      const st = await Promise.all(list.map(m => send(m, keys)));
      const gone = list.filter((m, i) => st[i] === 404 || st[i] === 410).map(m => m.sub); // aparelho que desinstalou ou bloqueou
      if (gone.length) await rpc('_push_gone', { p_ids: gone });
      return json({ ok: true });
    } catch (e) {
      console.error('avisos', e && e.message);
      return json({ error: 'Erro ao preparar as notificações. Tente de novo.' }, 500);
    }
  };
}

if (typeof Deno !== 'undefined') {
  const env = {};
  for (const k of ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY']) env[k] = Deno.env.get(k) || '';
  Deno.serve(makeHandler(env));
}
