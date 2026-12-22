'use strict';
// Mercado Pago simulado: só as chamadas que a função "pagamento" usa, com as mesmas formas da API.
module.exports = function fakeMP(token = 'APP_USR-teste', checkout = 'https://mp.local/checkout/') {
  const prefs = new Map(), pays = new Map(), log = []; let n = 900000, down = false;
  const res = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } });
  return {
    prefs, pays, log, last: () => log[log.length - 1], setDown: v => { down = v; },
    pay(ref, o = {}) { // cria um pagamento no link
      const id = ++n, pref = [...prefs.values()].find(p => p.external_reference === ref);
      const p = { id, status: 'approved', status_detail: 'accredited', currency_id: 'BRL', transaction_amount: pref ? pref.items[0].unit_price : 0, transaction_amount_refunded: 0, payment_type_id: 'bank_transfer', payment_method_id: 'pix', external_reference: ref, ...o };
      pays.set(id, p); return p;
    },
    fetch(url, init = {}) {
      const u = new URL(url), b = init.body ? JSON.parse(init.body) : null;
      if (u.origin !== 'https://api.mercadopago.com') return null;
      if (down) return res({ message: 'internal_error' }, 500);
      if ((init.headers || {}).Authorization !== 'Bearer ' + token) return res({ message: 'invalid access token' }, 401);
      if (u.pathname === '/checkout/preferences' && init.method === 'POST') {
        const it = b.items && b.items[0];
        if (!it || !(it.unit_price > 0) || Math.round(it.unit_price * 100) / 100 !== it.unit_price) return res({ message: 'unit_price invalid' }, 400);
        if (!/^[A-Za-z0-9_-]{1,64}$/.test(b.external_reference) || b.notification_url.length > 248 || !Object.values(b.back_urls).every(x => x.startsWith('https://'))) return res({ message: 'invalid' }, 400);
        const id = '123-' + (++n); prefs.set(id, b); log.push(b);
        return res({ id, init_point: checkout + id }, 201);
      }
      if (u.pathname === '/v1/payments/search') { const ref = u.searchParams.get('external_reference'), l = [...pays.values()].filter(p => p.external_reference === ref && !p.lag).map(p => p.stale || p); return res({ paging: { total: l.length }, results: l }); }
      const m = u.pathname.match(/^\/v1\/payments\/(\d+)$/);
      if (m) return pays.has(+m[1]) ? res(pays.get(+m[1])) : res({ message: 'Payment not found' }, 404);
      throw new Error('rota inesperada ' + url);
    },
  };
};
