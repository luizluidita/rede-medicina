'use strict';
// Quem vem do link antigo passa por aqui uma vez: guarda neste endereço o progresso dos jogos
// e as preferências que estavam no aparelho, e abre o app na tela pedida.
// O que chega vem pelo link, então só entra o que é do jogo, sem código, e nunca por cima de um progresso maior.
(() => {
  const PLAIN = /^m_(som|vib|mus|tema)$/, MINE = /^m_(trinca|giro|ronda|seen|viewed)_[0-9a-f-]{36}$/;
  const parse = t => { try { const o = JSON.parse(t); return o && typeof o === 'object' ? o : null; } catch { return null; } };
  const size = (k, o) => (!o ? -1 : k.startsWith('m_trinca_') ? +o.far || 0 : k.startsWith('m_giro_') ? Object.keys(o.st || {}).length : k.startsWith('m_ronda_') ? +o.rec || 0 : 0);
  let go = '';
  try {
    const raw = atob(location.hash.slice(1).replace(/-/g, '+').replace(/_/g, '/'));
    const m = JSON.parse(new TextDecoder().decode(Uint8Array.from(raw, c => c.charCodeAt(0))));
    if (/^\?pagamento=[A-Za-z0-9_-]{8,200}$/.test(m.q || '')) go += m.q;
    if (/^#[a-z]+(\/[A-Za-z0-9-]+)?$/.test(m.h || '')) go += m.h;
    for (const [k, v] of Object.entries(m.d || {})) {
      if (typeof v !== 'string' || v.length > 3e5 || /[<>]|\\u003[ce]/i.test(v)) continue;
      const old = localStorage.getItem(k);
      if (PLAIN.test(k) ? old === null && /^[a-z01]{1,5}$/.test(v) : MINE.test(k) && parse(v) && size(k, parse(v)) > size(k, parse(old))) localStorage.setItem(k, v);
    }
  } catch { /* link sem dados ou aparelho sem armazenamento: só abre o app */ }
  location.replace('../' + go);
})();
