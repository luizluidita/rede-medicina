// @ts-nocheck
// =====================================================================
//  Edge Function "pagamento": liga a loja ao Mercado Pago (reais).
//
//  O app chama esta função para começar o pagamento (Checkout Pro); o Mercado
//  Pago chama esta mesma função para avisar que algo mudou (pago, estornado).
//  O aviso serve só de campainha: a função sempre consulta o Mercado Pago com a
//  chave secreta antes de liberar ou estornar. O app nunca confirma sozinho.
//
//  Segredos (Supabase > Edge Functions > Secrets):
//    MP_ACCESS_TOKEN              Access Token de produção (Mercado Pago > Suas integrações)
//    MP_WEBHOOK_SECRET (opcional) assinatura secreta dos Webhooks; se existir, aviso sem assinatura válida é recusado
//    SITE_URL (opcional)          endereço do app, se mudar de domínio (https, com / no fim)
//  SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY já existem em toda Edge Function.
//
//  Desligue "Verify JWT" nesta função: o aviso do Mercado Pago chega sem login.
//  Quem chama pelo app é conferido aqui dentro, pelo token da sessão.
// =====================================================================

const MP = 'https://api.mercadopago.com';
const SITE = 'https://luizluidita.github.io/rede-medicina/';
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const hex = buf => Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
const clean = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);
const toCents = v => Math.round((Number(v) || 0) * 100);

// Nosso código do pagamento (vai como external_reference): número da tentativa + parte aleatória.
const REF = /^m\d+-[0-9a-f]{24}$/;
const newRef = id => `m${id}-${hex(crypto.getRandomValues(new Uint8Array(12)))}`;

// Data limite para pagar, no formato do Mercado Pago (horário de Brasília).
export function deadline(now, hours) {
  return new Date(now + hours * 3600000 - 3 * 3600000).toISOString().slice(0, 19) + '.000-03:00';
}

// Assinatura dos Webhooks: HMAC-SHA256 de "id:...;request-id:...;ts:...;".
export async function signature(secret, dataId, requestId, ts) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const text = (dataId ? `id:${dataId};` : '') + (requestId ? `request-id:${requestId};` : '') + `ts:${ts};`;
  return hex(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(text)));
}
function sameText(a, b) {
  if (a.length !== b.length) return false;
  let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

const METHOD = { bank_transfer: 'Pix', credit_card: 'Cartão de crédito', debit_card: 'Cartão de débito', prepaid_card: 'Cartão pré-pago', account_money: 'Saldo Mercado Pago', digital_currency: 'Mercado Crédito', digital_wallet: 'Carteira digital', ticket: 'Boleto' };

// Resume todos os pagamentos feitos no mesmo link (cartão recusado, depois Pix etc.).
//   paid: true = pago; false = estornado por inteiro; null = ainda não dá para dizer (não muda nada).
export function summarize(list) {
  const won = p => p.status === 'charged_back' && p.status_detail === 'reimbursed'; // contestação ganha: o dinheiro voltou
  const approved = list.filter(p => p.status === 'approved' || won(p)).sort((a, b) => Number(a.id) - Number(b.id));
  const some = (...st) => list.some(p => st.includes(p.status));
  const base = p => ({ id: String(p.id), status: p.status, detail: p.status_detail, moeda: p.currency_id, valor: p.transaction_amount, devolvido: p.transaction_amount_refunded, tipo: p.payment_type_id });
  const first = approved[0];
  if (first) {
    const net = p => (p.currency_id === 'BRL' ? toCents(p.transaction_amount) - (won(p) ? 0 : toCents(p.transaction_amount_refunded)) : 0);
    return { paid: true, state: 'paid', amount: net(first), method: METHOD[first.payment_type_id] || clean(first.payment_type_id, 80),
      raw: { pagamentos: list.map(base), refunded: won(first) ? 0 : toCents(first.transaction_amount_refunded), extra: approved.slice(1).reduce((s, p) => s + net(p), 0) } };
  }
  const raw = { pagamentos: list.map(base) };
  // Em contestação: o Mercado Pago ainda não decidiu; não mexe em nada.
  if (some('in_mediation')) return { paid: null, state: 'pending', amount: 0, method: '', raw };
  const back = list.find(p => p.status === 'refunded' || p.status === 'charged_back');
  if (back) return { paid: false, state: 'refunded', amount: 0, method: METHOD[back.payment_type_id] || '', raw };
  return { paid: null, state: some('pending', 'in_process', 'authorized') ? 'pending' : list.length ? 'rejected' : 'none', amount: 0, method: '', raw };
}

export function makeHandler(env, fetchFn) {
  const doFetch = fetchFn || fetch;
  const svcKey = env.SUPABASE_SERVICE_ROLE_KEY;
  const site = env.SITE_URL || SITE;
  const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
  const fail = (message, status = 400) => json({ error: message }, status);

  async function rpc(fn, args) {
    const r = await doFetch(`${env.SUPABASE_URL}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: { apikey: svcKey, Authorization: `Bearer ${svcKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(args),
    });
    const t = await r.text(); let d = null;
    try { d = t ? JSON.parse(t) : null; } catch { d = t; }
    if (!r.ok) { const e = new Error((d && d.message) || 'Erro no banco'); e.status = r.status; throw e; }
    return d;
  }
  async function userOf(req) {
    const auth = req.headers.get('Authorization') || '';
    if (!/^Bearer .+/.test(auth)) return null;
    const r = await doFetch(`${env.SUPABASE_URL}/auth/v1/user`, { headers: { apikey: svcKey, Authorization: auth } });
    if (!r.ok) return null;
    const u = await r.json();
    return u && u.id ? u : null;
  }
  async function mp(path, body) {
    const r = await doFetch(MP + path, {
      method: body ? 'POST' : 'GET',
      headers: { Authorization: `Bearer ${env.MP_ACCESS_TOKEN}`, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
    const t = await r.text(); let d = null;
    try { d = t ? JSON.parse(t) : null; } catch { /* resposta que não é JSON */ }
    if (!r.ok) { const e = new Error(`Mercado Pago ${r.status}: ${clean(d && (d.message || d.error), 160)}`); e.status = r.status; throw e; }
    return d;
  }
  // Consulta oficial e grava no banco. "known" é o pagamento já lido pelo número
  // (a busca pode demorar alguns segundos para mostrar um pagamento novo).
  async function sync(ref, known) {
    const d = await mp(`/v1/payments/search?sort=date_created&criteria=desc&limit=50&external_reference=${encodeURIComponent(ref)}`);
    if (!d || !Array.isArray(d.results)) throw new Error('Mercado Pago: busca sem resultado');
    const list = d.results.filter(p => p && p.external_reference === ref && (!known || String(p.id) !== String(known.id)));
    if (known) list.push(known);
    const s = summarize(list);
    const res = s.paid === null ? null : await rpc('_pay_update', { p_hash: ref, p_paid: s.paid, p_cancelled: false, p_amount: s.amount, p_method: s.method, p_raw: s.raw });
    return { state: s.state, res };
  }

  async function start(req, b) {
    const user = await userOf(req);
    if (!user) return fail('Entre na sua conta para continuar.', 401);
    let p;
    try { p = await rpc('_pay_begin', { p_listing: Number(b.listing_id), p_buyer: user.id }); }
    catch (e) { return fail(e.message); }
    // O código é gravado antes de falar com o Mercado Pago: nenhum pagamento fica sem dono.
    const ref = newRef(p.payment_id), back = `${site}?pagamento=${ref}`;
    await rpc('_pay_set_hash', { p_payment: p.payment_id, p_hash: ref });
    const email = clean(p.buyer_email || user.email, 120), name = clean(p.buyer_name, 80).split(/\s+/);
    let d;
    try {
      d = await mp('/checkout/preferences', {
        items: [{ id: String(p.listing_id), title: clean(p.title, 120), description: clean(p.description, 200), quantity: 1, currency_id: 'BRL', unit_price: Number(p.amount) / 100 }],
        payer: { name: name[0], surname: name.slice(1).join(' '), ...(email ? { email } : {}) },
        external_reference: ref,
        back_urls: { success: back, pending: back, failure: back },
        auto_return: 'approved',
        notification_url: `${env.SUPABASE_URL}/functions/v1/pagamento?source_news=webhooks`,
        // Sem boleto: demora dias e o acesso é liberado na hora.
        payment_methods: { excluded_payment_types: [{ id: 'ticket' }, { id: 'atm' }] },
        expires: true, expiration_date_to: deadline(Date.now(), 48),
      });
    } catch (e) { console.error('mercado pago preferencia', e && e.message); }
    if (!d || !/^https:\/\//.test(d.init_point || '')) {
      await rpc('_pay_update', { p_hash: ref, p_paid: null, p_cancelled: true, p_amount: 0, p_method: '', p_raw: {} }).catch(() => {});
      return fail('Não foi possível abrir o Mercado Pago agora. Tente de novo em instantes.', 502);
    }
    return json({ url: d.init_point, hash: ref });
  }

  // Na volta do Mercado Pago, o app pergunta a situação. Aproveita para consultar
  // o Mercado Pago, caso o aviso automático ainda não tenha chegado.
  async function check(req, b) {
    const user = await userOf(req);
    if (!user) return fail('Entre na sua conta para continuar.', 401);
    let hash = clean(b.hash, 200);
    if (!hash && b.listing_id) {
      hash = await rpc('_pay_last_hash', { p_listing: Number(b.listing_id), p_user: user.id });
      if (!hash) return json({ status: 'none' });
    }
    let st, state = null;
    try { st = await rpc('_pay_status', { p_hash: hash, p_user: user.id }); } catch (e) { return fail(e.message, 404); }
    if (st.status === 'waiting') {
      try { state = (await sync(hash)).state; st = await rpc('_pay_status', { p_hash: hash, p_user: user.id }); }
      catch (e) { console.error('mercado pago consulta', e && e.message); }
    }
    return json({ ...st, state }); // state: none, rejected, pending, paid ou refunded; null = não deu para consultar
  }

  // O painel chama antes de ligar o pagamento pelo app: a chave está instalada e funciona?
  async function ready(req) {
    if (!(await userOf(req))) return fail('Entre na sua conta para continuar.', 401);
    try { await mp('/v1/payments/search?limit=1&sort=date_created&criteria=desc'); }
    catch (e) { console.error('mercado pago chave', e && e.message); return fail('O Mercado Pago não aceitou a chave (MP_ACCESS_TOKEN). Confira se copiou o Access Token de produção.', 502); }
    return json({ ok: true });
  }

  // Aviso automático do Mercado Pago.
  async function webhook(req, b) {
    const q = new URL(req.url).searchParams, id = clean((b.data && b.data.id) || q.get('data.id') || q.get('id'), 30);
    if (env.MP_WEBHOOK_SECRET) {
      const part = k => ((req.headers.get('x-signature') || '').split(',').map(s => s.trim().split('=')).find(s => s[0] === k) || [])[1] || '';
      const dataId = clean(q.get('data.id') || id, 60).toLowerCase();
      const good = await signature(env.MP_WEBHOOK_SECRET, dataId, req.headers.get('x-request-id') || '', part('ts'));
      if (!part('ts') || !sameText(good, part('v1'))) return fail('Assinatura não confere.', 401);
    }
    if ((b.type || b.topic || q.get('type') || q.get('topic')) !== 'payment') return json({ ok: true }); // outros assuntos não interessam
    if (!/^\d{1,30}$/.test(id)) return fail('Aviso inválido.');
    let p;
    try { p = await mp('/v1/payments/' + id); }
    catch (e) { return fail('Pagamento não encontrado no Mercado Pago.', e.status === 404 ? 404 : 502); }
    const ref = String((p && p.external_reference) || '');
    if (!REF.test(ref)) return json({ ok: true }); // venda de outro lugar da mesma conta Mercado Pago
    const { res } = await sync(ref, p);
    // Código desconhecido: responde erro para o Mercado Pago reenviar (fica registrado no painel para conferir).
    if (res && res.ok === false && res.reason === 'unknown') return fail('Pedido ainda não reconhecido.', 409);
    return json({ ok: true });
  }

  return async function handler(req) {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
    if (req.method !== 'POST') return fail('Método não permitido.', 405);
    if (!env.MP_ACCESS_TOKEN) return fail('O pagamento pelo app ainda não foi configurado: falta a chave do Mercado Pago (MP_ACCESS_TOKEN).', 503);
    let b;
    try { b = await req.json(); } catch { b = null; }
    if (!b || typeof b !== 'object') b = {};
    try {
      if (b.action === 'start') return await start(req, b);
      if (b.action === 'check') return await check(req, b);
      if (b.action === 'ready') return await ready(req);
      return await webhook(req, b);
    } catch (e) {
      console.error('pagamento', e && e.message);
      return fail('Erro ao processar o pagamento. Tente de novo.', 500);
    }
  };
}

if (typeof Deno !== 'undefined') {
  const env = {};
  for (const k of ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'MP_ACCESS_TOKEN', 'MP_WEBHOOK_SECRET', 'SITE_URL']) env[k] = Deno.env.get(k) || '';
  Deno.serve(makeHandler(env));
}
