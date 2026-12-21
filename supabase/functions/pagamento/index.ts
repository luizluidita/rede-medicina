// @ts-nocheck
// =====================================================================
//  Edge Function "pagamento": liga a loja ao Pagopar (Paraguai).
//
//  O app chama esta função para começar o pagamento; o Pagopar chama esta
//  mesma função para avisar que o pagamento foi feito (ou estornado).
//  A confirmação só vale se o código (token) do aviso bater com a chave
//  privada E se a consulta ao Pagopar confirmar. O app nunca confirma sozinho.
//
//  Segredos (Supabase > Edge Functions > Secrets):
//    PAGOPAR_PUBLIC_KEY, PAGOPAR_PRIVATE_KEY   (painel do Pagopar > Integrar con mi sitio web)
//    PAGOPAR_FORMA_PAGO (opcional)             só se quiser pular a tela de escolha do Pagopar
//  SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY já existem em toda Edge Function.
//
//  Desligue "Verify JWT" nesta função: o aviso do Pagopar chega sem login.
//  Quem chama pelo app é conferido aqui dentro, pelo token da sessão.
// =====================================================================

const PAGOPAR = 'https://api.pagopar.com';
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

export async function sha1(text) {
  const d = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(d)).map(b => b.toString(16).padStart(2, '0')).join('');
}

// Data limite para pagar, no horário do Paraguai (UTC-3), formato do Pagopar.
export function deadline(now, hours) {
  const t = new Date(now + hours * 3600000 - 3 * 3600000).toISOString();
  return t.slice(0, 10) + ' ' + t.slice(11, 19);
}

const clean = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);

export function makeHandler(env, fetchFn) {
  const doFetch = fetchFn || fetch;
  const base = env.PAGOPAR_API || PAGOPAR;
  const svcKey = env.SUPABASE_SERVICE_ROLE_KEY;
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
  async function pagopar(path, body) {
    const r = await doFetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    return r.json();
  }
  // Consulta oficial do pedido no Pagopar (não confia só no aviso recebido).
  async function consult(hash) {
    const d = await pagopar('/api/pedidos/1.1/traer', {
      hash_pedido: hash, token: await sha1(env.PAGOPAR_PRIVATE_KEY + 'CONSULTA'), token_publico: env.PAGOPAR_PUBLIC_KEY,
    });
    const r = d && d.respuesta && Array.isArray(d.resultado) ? d.resultado[0] : null;
    if (!r || r.hash_pedido !== hash) return null;
    return r;
  }
  async function apply(hash, r) {
    return rpc('_pay_update', {
      // Só true/false explícitos contam: campo faltando não libera nem estorna.
      p_hash: hash, p_paid: r.pagado === true ? true : r.pagado === false ? false : null, p_cancelled: r.cancelado === true,
      p_amount: Math.round(Number(r.monto) || 0), p_method: clean(r.forma_pago, 80),
      p_raw: { pagado: r.pagado, cancelado: r.cancelado, monto: r.monto, forma_pago: r.forma_pago, fecha_pago: r.fecha_pago, numero_pedido: r.numero_pedido },
    });
  }

  async function start(req, b) {
    const user = await userOf(req);
    if (!user) return fail('Entre na sua conta para continuar.', 401);
    const doc = clean(b.document, 20).replace(/[^0-9A-Za-z]/g, ''), phone = clean(b.phone, 20), name = clean(b.name, 80);
    if (name.length < 3) return fail('Informe seu nome completo.');
    if (doc.length < 4) return fail('Informe o número do seu documento.');
    if (!/^\+?[0-9 ()-]{6,20}$/.test(phone)) return fail('Informe um telefone válido, com DDD ou código do país.');
    let p;
    try { p = await rpc('_pay_begin', { p_listing: Number(b.listing_id), p_buyer: user.id }); }
    catch (e) { return fail(e.message); }
    const amount = Number(p.amount);
    const body = {
      token: await sha1(env.PAGOPAR_PRIVATE_KEY + p.ref + String(amount)),
      public_key: env.PAGOPAR_PUBLIC_KEY,
      monto_total: amount,
      tipo_pedido: 'VENTA-COMERCIO',
      id_pedido_comercio: p.ref,
      descripcion_resumen: clean(p.title, 120),
      fecha_maxima_pago: deadline(Date.now(), 48),
      comprador: {
        ruc: '', email: p.buyer_email || user.email || '', ciudad: '1', nombre: name, telefono: phone, direccion: '',
        documento: doc, coordenadas: '', razon_social: name, tipo_documento: 'CI', direccion_referencia: '',
      },
      compras_items: [{
        ciudad: '1', nombre: clean(p.title, 120), cantidad: 1, categoria: '909', public_key: env.PAGOPAR_PUBLIC_KEY,
        url_imagen: p.cover ? `${env.SUPABASE_URL}/storage/v1/object/public/posts/${p.cover}` : '',
        descripcion: clean(p.description, 200), id_producto: p.listing_id, precio_total: amount,
        vendedor_telefono: '', vendedor_direccion: '', vendedor_direccion_referencia: '', vendedor_direccion_coordenadas: '',
      }],
    };
    if (env.PAGOPAR_FORMA_PAGO) body.forma_pago = Number(env.PAGOPAR_FORMA_PAGO);
    let d;
    try { d = await pagopar('/api/comercios/2.0/iniciar-transaccion', body); }
    catch { return fail('Não foi possível falar com o Pagopar agora. Tente de novo em instantes.', 502); }
    const hash = d && d.respuesta && Array.isArray(d.resultado) && d.resultado[0] && d.resultado[0].data;
    if (!hash) {
      console.error('pagopar iniciar-transaccion', JSON.stringify(d));
      return fail('O Pagopar recusou o pagamento: ' + clean(d && d.resultado, 160), 502);
    }
    await rpc('_pay_set_hash', { p_payment: p.payment_id, p_hash: hash });
    const url = (env.PAGOPAR_CHECKOUT || 'https://www.pagopar.com/pagos/') + encodeURIComponent(hash) + (env.PAGOPAR_FORMA_PAGO ? '?forma_pago=' + Number(env.PAGOPAR_FORMA_PAGO) : '');
    return json({ url, hash });
  }

  // Na volta do Pagopar, o app pergunta a situação. Aproveita para consultar
  // o Pagopar, caso o aviso automático ainda não tenha chegado.
  async function check(req, b) {
    const user = await userOf(req);
    if (!user) return fail('Entre na sua conta para continuar.', 401);
    let hash = clean(b.hash, 200);
    if (!hash && b.listing_id) {
      hash = await rpc('_pay_last_hash', { p_listing: Number(b.listing_id), p_user: user.id });
      if (!hash) return json({ status: 'none' });
    }
    let st;
    try { st = await rpc('_pay_status', { p_hash: hash, p_user: user.id }); } catch (e) { return fail(e.message, 404); }
    if (st.status === 'waiting') {
      try { const r = await consult(hash); if (r) { await apply(hash, r); st = await rpc('_pay_status', { p_hash: hash, p_user: user.id }); } }
      catch (e) { console.error('pagopar traer', e && e.message); }
    }
    return json(st);
  }

  // Aviso automático do Pagopar (URL de respuesta configurada no painel dele).
  async function webhook(b) {
    const r = Array.isArray(b.resultado) ? b.resultado[0] : null;
    if (!r || typeof r.hash_pedido !== 'string' || typeof r.token !== 'string') return fail('Aviso inválido.');
    if (await sha1(env.PAGOPAR_PRIVATE_KEY + r.hash_pedido) !== r.token) return fail('Token não confere.', 403);
    const real = await consult(r.hash_pedido);
    if (!real) return fail('Pedido não encontrado no Pagopar.', 502);
    const res = await apply(r.hash_pedido, real);
    // Código desconhecido: responde erro para o Pagopar reenviar (fica registrado no painel para conferir).
    if (res && res.ok === false && res.reason === 'unknown') return fail('Pedido ainda não reconhecido.', 409);
    // O Pagopar espera receber de volta o mesmo "resultado" com status 200.
    return new Response(JSON.stringify(b.resultado), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }

  return async function handler(req) {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
    if (req.method !== 'POST') return fail('Método não permitido.', 405);
    if (!env.PAGOPAR_PUBLIC_KEY || !env.PAGOPAR_PRIVATE_KEY) return fail('O pagamento pelo app ainda não foi configurado.', 503);
    let b;
    try { b = await req.json(); } catch { return fail('Pedido inválido.'); }
    try {
      if (b && b.action === 'start') return await start(req, b);
      if (b && b.action === 'check') return await check(req, b);
      if (b && 'resultado' in b) return await webhook(b);
      return fail('Ação desconhecida.');
    } catch (e) {
      console.error('pagamento', e && e.message);
      return fail('Erro ao processar o pagamento. Tente de novo.', 500);
    }
  };
}

if (typeof Deno !== 'undefined') {
  const env = {};
  for (const k of ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'PAGOPAR_PUBLIC_KEY', 'PAGOPAR_PRIVATE_KEY', 'PAGOPAR_FORMA_PAGO']) env[k] = Deno.env.get(k) || '';
  Deno.serve(makeHandler(env));
}
