'use strict';
// Aparência do app: "claro", "escuro" ou automática (segue o celular). Fica guardada só neste aparelho.
// Roda no <head>, antes de a página aparecer, para não piscar na cor errada.
(() => {
  const K = 'm_tema', mq = matchMedia('(prefers-color-scheme: dark)');
  const get = () => { try { const v = localStorage.getItem(K); return v === 'light' || v === 'dark' ? v : 'auto'; } catch { return 'auto'; } };
  let cur = get();
  const paint = () => { document.documentElement.dataset.theme = cur === 'auto' ? (mq.matches ? 'dark' : 'light') : cur; };
  paint();
  if (mq.addEventListener) mq.addEventListener('change', paint);
  addEventListener('storage', e => { if (e.key === K || e.key === null) { cur = get(); paint(); } }); // mudou em outra aba
  window.M_TEMA = {
    get: () => cur,
    set(v) { cur = v; try { if (v === 'auto') localStorage.removeItem(K); else localStorage.setItem(K, v); } catch { /* vale até fechar */ } paint(); },
  };
})();
