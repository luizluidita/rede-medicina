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
//    MP_ALLOW_TEST (opcional)     1 = aceita pagamentos de teste (nunca em produção)
//    SITE_URL (opcional)          endereço do app, se mudar de domínio (https, com / no fim), no lugar do SITE abaixo
//  SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY já existem em toda Edge Function.
//
//  Desligue "Verify JWT" nesta função: o aviso do Mercado Pago chega sem login.
//  Quem chama pelo app é conferido aqui dentro, pelo token da sessão.
// =====================================================================

const MP = 'https://api.mercadopago.com';
const SITE = 'https://redemedpy.pages.dev/';
// Quem abriu o pagamento pelo endereço antigo volta para ele, onde está com a conta aberta.
const OLD = 'https://luizluidita.github.io';
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const hex = buf => Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
const clean = (v, n) => Array.from(String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim()).slice(0, n).join(''); // Array.from: não corta emoji ao meio
const toCents = v => Math.round((Number(v) || 0) * 100);

// Nosso código do pagamento (vai como external_reference): número da tentativa + parte aleatória.
// Começa com m na loja dos alunos (funções _pay_*) e com p nos produtos do próprio app (funções _sale_*, produtos.sql).
const REF = /^[mp]\d+-[0-9a-f]{24}$/;
const newRef = (id, product) => `${product ? 'p' : 'm'}${id}-${hex(crypto.getRandomValues(new Uint8Array(12)))}`;
const fn = (ref, name) => (ref[0] === 'p' ? '_sale_' : '_pay_') + name;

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
//   paid: true = pago; false = devolvido; null = não muda o pedido (nada pago ainda, ou contestação aberta).
// raw leva ao banco os números dos pagamentos: é por eles que _pay_update ignora aviso atrasado.
export function summarize(list) {
  const cb = (p, ...d) => p.status === 'charged_back' && d.includes(p.status_detail);
  const won = p => cb(p, 'reimbursed'); // contestação ganha: o dinheiro voltou para a conta
  const back = p => p.status === 'refunded' || cb(p, 'settled');
  const open = p => p.status === 'in_mediation' || (p.status === 'charged_back' && !won(p) && !back(p));
  const net = p => (p.currency_id === 'BRL' ? toCents(p.transaction_amount) - (won(p) ? 0 : toCents(p.transaction_amount_refunded)) : 0);
  const ids = l => l.map(p => String(p.id)).sort(), sum = (l, f) => l.reduce((n, p) => n + f(p), 0);
  // Vale o de maior valor líquido (empate: o mais antigo), para um pagamento devolvido em parte não esconder um inteiro.
  const ok = list.filter(p => p.status === 'approved' || won(p)).sort((x, y) => net(y) - net(x) || Number(x.id) - Number(y.id));
  const extra = ok.slice(1).filter(p => net(p) > 0), partial = ok.filter(p => !won(p) && Number(p.transaction_amount_refunded) > 0), dispute = list.filter(open), gone = list.filter(back);
  const raw = {
    pagamentos: list.map(p => ({ id: String(p.id), status: p.status, detail: p.status_detail, moeda: p.currency_id, valor: p.transaction_amount, devolvido: p.transaction_amount_refunded, tipo: p.payment_type_id })),
    refunded_ids: ids(gone),
    extra: sum(extra, net), extra_ids: ids(extra).join(),
    partial: sum(partial, p => toCents(p.transaction_amount_refunded)), partial_ids: ids(partial).join(),
    dispute: sum(dispute, p => toCents(p.transaction_amount)), dispute_ids: ids(dispute).join(),
  };
  const method = p => METHOD[p.payment_type_id] || clean(p.payment_type_id, 80);
  if (ok[0]) return { paid: true, state: 'paid', amount: net(ok[0]), method: method(ok[0]), raw: { ...raw, mp_id: String(ok[0].id), won: won(ok[0]) } };
  if (dispute[0]) return { paid: null, state: 'dispute', amount: 0, method: '', raw };
  if (gone[0]) return { paid: false, state: 'refunded', amount: 0, method: method(gone[0]), raw };
  const wait = list.some(p => ['pending', 'in_process', 'authorized'].includes(p.status));
  return { paid: null, state: wait ? 'pending' : list.length ? 'rejected' : 'none', amount: 0, method: '', raw };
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
  // Consulta oficial e grava no banco. A busca serve só para descobrir os números (ela
  // atrasa alguns segundos); a situação de cada pagamento é lida pelo número.
  async function sync(ref, known) {
    const d = await mp(`/v1/payments/search?sort=date_created&criteria=desc&limit=30&external_reference=${encodeURIComponent(ref)}`);
    if (!d || !Array.isArray(d.results)) throw new Error('Mercado Pago: busca sem resultado');
    const ids = new Set(d.results.filter(p => p && p.external_reference === ref).map(p => String(p.id)));
    if (known) ids.delete(String(known.id));
    const read = await Promise.all([...ids].map(id => mp('/v1/payments/' + encodeURIComponent(id))));
    const list = (known ? [known] : []).concat(read).filter(p => p && p.external_reference === ref && (p.live_mode !== false || env.MP_ALLOW_TEST === '1')); // pagamento de teste não vale
    const s = summarize(list), tell = s.paid !== null || s.raw.dispute > 0 || s.raw.refunded_ids.length > 0;
    const res = tell ? await rpc(fn(ref, 'update'), { p_hash: ref, p_paid: s.paid, p_cancelled: false, p_amount: s.amount, p_method: s.method, p_raw: s.raw }) : null;
    return { state: s.state, res };
  }

  // Links do comprador para um anúncio ou produto que ainda não foram resolvidos (pode ter aberto mais de um).
  // Consulta todos e devolve o que foi pago, se houver, ou o mais novo.
  async function openLinks(b, uid) {
    const refs = b.product ? await rpc('_sale_open_hashes', { p_product: clean(b.product, 40), p_user: uid }) : await rpc('_pay_open_hashes', { p_listing: Number(b.listing_id), p_user: uid });
    let best = null;
    for (const ref of refs) {
      const { state } = await sync(ref), st = await rpc(fn(ref, 'status'), { p_hash: ref, p_user: uid });
      if (st.status === 'paid') return { ...st, state };
      if (!best && !(st.status === 'cancelled' && state === 'none')) best = { ...st, state };
    }
    return best;
  }

  async function start(req, b) {
    const user = await userOf(req);
    if (!user) return fail('Entre na sua conta para continuar.', 401);
    // Já pagou por um link anterior e o aviso não chegou? Confere antes de abrir outro.
    try { const old = await openLinks(b, user.id); if (b.product && old && old.status === 'paid') return json({ paid: true }); } // pode comprar de novo, mas só sabendo que o anterior entrou
    catch (e) { console.error('mercado pago consulta', e && e.message); return fail('Não foi possível abrir o Mercado Pago agora. Tente de novo em instantes.', 502); }
    let p;
    try { p = b.product ? await rpc('_sale_begin', { p_product: clean(b.product, 40), p_buyer: user.id }) : await rpc('_pay_begin', { p_listing: Number(b.listing_id), p_buyer: user.id }); }
    catch (e) { return fail(e.message); }
    // O código é gravado antes de falar com o Mercado Pago: nenhum pagamento fica sem dono.
    const ref = newRef(p.payment_id, b.product), back = `${req.headers.get('Origin') === OLD ? OLD + '/rede-medicina/' : site}?pagamento=${ref}`;
    await rpc(fn(ref, 'set_hash'), { p_payment: p.payment_id, p_hash: ref });
    const email = clean(p.buyer_email || user.email, 120), name = clean(p.buyer_name, 80).split(/\s+/);
    let d;
    try {
      d = await mp('/checkout/preferences', {
        items: [{ id: String(p.product || p.listing_id), title: clean(p.title, 120), description: clean(p.description, 200), quantity: 1, currency_id: 'BRL', unit_price: Number(p.amount) / 100 }],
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
      await rpc(fn(ref, 'update'), { p_hash: ref, p_paid: null, p_cancelled: true, p_amount: 0, p_method: '', p_raw: {} }).catch(() => {});
      return fail('Não foi possível abrir o Mercado Pago agora. Tente de novo em instantes.', 502);
    }
    return json({ url: d.init_point, hash: ref });
  }

  // Na volta do Mercado Pago, o app pergunta a situação. Aproveita para consultar
  // o Mercado Pago, caso o aviso automático ainda não tenha chegado.
  async function check(req, b) {
    const user = await userOf(req);
    if (!user) return fail('Entre na sua conta para continuar.', 401);
    const hash = clean(b.hash, 200);
    if (!hash && (b.listing_id || b.product)) {
      try { return json(await openLinks(b, user.id) || { status: 'none' }); }
      catch (e) { console.error('mercado pago consulta', e && e.message); return fail('Não foi possível consultar o Mercado Pago agora. Tente de novo em instantes.', 502); }
    }
    let st, state = null;
    try { st = await rpc(fn(hash, 'status'), { p_hash: hash, p_user: user.id }); } catch (e) { return fail(e.message, 404); }
    if (st.status === 'waiting' || st.status === 'cancelled') { // cancelado aqui ainda pode ter sido pago lá
      try { state = (await sync(hash)).state; st = await rpc(fn(hash, 'status'), { p_hash: hash, p_user: user.id }); }
      catch (e) { console.error('mercado pago consulta', e && e.message); }
    }
    return json({ ...st, state }); // state: none, rejected, pending, dispute, paid ou refunded; null = não deu para consultar
  }

  // O painel chama antes de ligar o pagamento pelo app: a chave está instalada e funciona?
  async function ready(req) {
    if (!(await userOf(req))) return fail('Entre na sua conta para continuar.', 401);
    if (/^TEST-/.test(env.MP_ACCESS_TOKEN)) return fail('A chave instalada (MP_ACCESS_TOKEN) é de teste. Troque pelo Access Token de produção.');
    try { await mp('/v1/payments/search?limit=1&sort=date_created&criteria=desc'); }
    catch (e) { console.error('mercado pago chave', e && e.message); return fail(e.status === 401 || e.status === 403 ? 'O Mercado Pago não aceitou a chave (MP_ACCESS_TOKEN). Confira se copiou o Access Token de produção.' : 'O Mercado Pago não respondeu agora. Tente ligar de novo em alguns minutos.', 502); }
    return json({ ok: true });
  }

  // Conferência pedida pela administração: um pagamento contestado (hash) ou, antes de
  // transferir um saque, confere de novo no Mercado Pago as vendas recentes desse
  // vendedor, caso um aviso de estorno ou contestação não tenha chegado.
  async function recheck(req, b) {
    const user = await userOf(req);
    if (!user) return fail('Entre na sua conta para continuar.', 401);
    let refs;
    try { refs = await rpc('_pay_recheck_list', { p_payout: Number(b.payout_id) || null, p_admin: user.id, p_hash: clean(b.hash, 200) || null }); } catch (e) { return fail(e.message, 403); }
    if (!b.payout_id && REF.test(clean(b.hash, 200)) && b.hash[0] === 'p') refs = [clean(b.hash, 200)]; // produto do app (a administração já foi conferida acima)
    try { for (let i = 0; i < refs.length; i += 5) await Promise.all(refs.slice(i, i + 5).map(ref => sync(ref))); }
    catch (e) { console.error('mercado pago reconferência', e && e.message); return fail('Não foi possível conferir no Mercado Pago agora. Não transfira ainda; tente de novo em instantes.', 502); }
    return json({ ok: true, checked: refs.length });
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
      if (b.action === 'recheck') return await recheck(req, b);
      return await webhook(req, b);
    } catch (e) {
      console.error('pagamento', e && e.message);
      return fail('Erro ao processar o pagamento. Tente de novo.', 500);
    }
  };
}

if (typeof Deno !== 'undefined') {
  const env = {};
  for (const k of ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'MP_ACCESS_TOKEN', 'MP_WEBHOOK_SECRET', 'MP_ALLOW_TEST', 'SITE_URL']) env[k] = Deno.env.get(k) || '';
  Deno.serve(makeHandler(env));
}
