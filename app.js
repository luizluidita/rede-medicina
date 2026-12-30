'use strict';
(() => {
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = n => { n = Math.round(n || 0); return n >= 1000 ? (n / 1000).toFixed(1).replace('.', ',').replace(',0', '') + ' mil' : String(n); };
const size = b => b >= 1048576 ? (b / 1048576).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB';
function rel(ts) {
  const d = (Date.now() - ts) / 1000;
  if (d < 60) return 'agora';
  if (d < 3600) return Math.floor(d / 60) + ' min';
  if (d < 86400) return Math.floor(d / 3600) + ' h';
  if (d < 7 * 86400) return Math.floor(d / 86400) + ' d';
  return new Date(ts).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' });
}
// Dinheiro: o banco guarda centavos de real (inteiro). 2550 = R$ 25,50.
const reais = c => { const n = Math.abs(Math.round(c || 0)); return (c < 0 ? '-' : '') + String(Math.floor(n / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ',' + String(n % 100).padStart(2, '0'); };
const brl = c => 'R$\u00a0' + reais(c);
// Texto digitado ("25", "25,5", "1.250,00", "25.50") para centavos; null se não for um valor.
function cents(v) {
  let t = String(v ?? '').replace(/[^\d.,]/g, '');
  if (!t.includes(',') && /^\d+\.\d{1,2}$/.test(t)) t = t.replace('.', ',');
  t = t.replace(/\./g, '');
  const m = t.match(/^(\d{1,8})(?:,(\d{0,2}))?$/);
  return m ? +m[1] * 100 + +((m[2] || '').padEnd(2, '0')) : null;
}
const dec = n => String(n).replace('.', ',');
const buzz = () => { try { if (navigator.vibrate) navigator.vibrate(8); } catch { /* sem vibração */ } };
const hhmm = ts => new Date(ts).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

// ---------- API ----------
// As telas pedem "rotas"; o arquivo backend.js transforma cada uma em chamada ao Supabase.
async function api(method, url, body) {
  try { return await window.M_API(method, url, body); } catch (e) {
    if (e.status === 401 && ME) { signedOut(); go('inicio'); banned(e); }
    throw e;
  }
}
// Conta suspensa: mostra o motivo e encerra a sessão guardada no aparelho.
function banned(e, quiet) {
  if (e.status !== 401 || !/suspensa/.test(e.message)) return;
  if (!quiet) toast(e.message);
  window.M_API('POST', '/auth/logout').catch(() => {});
}
const BASE = location.origin + location.pathname;
const fail = e => toast(e && e.message || String(e));

// ---------- Ícones (mesmos do protótipo) ----------
const I = {
  bulb:'M9 18h6M10 21h4M8.500 14.500A6 6 0 1 1 15.500 14.500Q14.500 15.500 14.500 18h-5Q9.500 15.500 8.500 14.500', smile:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M8 14q4 4 8 0M9 9.500h.01M15 9.500h.01', chup:'M5 15l7-7 7 7',
home:'M3 10l9-7 9 7v10a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z',plus:'M12 5v14M5 12h14',plusq:'M4 4h16v16H4zM12 8v8M8 12h8',
chat:'M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z',user:'M20 21a8 8 0 0 0-16 0M12 13a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
up:'M7 10v11H3V10zM7 10l4-8a3 3 0 0 1 3 3v4h5.5a2 2 0 0 1 2 2.3l-1.4 8A2 2 0 0 1 18 21H7',
lockc:'M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4',
send:'M22 2L11 13M22 2l-7 20-4-9-9-4z',more:'M5 12h.01M12 12h.01M19 12h.01',flag:'M4 22V4M4 4h13l-2 4 2 4H4',
clip:'M21 11l-8.5 8.5a5 5 0 0 1-7-7L14 4a3.5 3.5 0 0 1 5 5l-8.5 8.5a2 2 0 0 1-3-3L15 7',
image:'M3 5h18v14H3zM3 16l5-5 5 5 3-3 5 5M15.5 9.5h.01',poll:'M5 20V10M12 20V4M19 20v-7',
file:'M14 3H6v18h12V7zM14 3v4h4M9 13h6M9 17h6',text:'M4 6h16M4 12h16M4 18h10',back:'M15 18l-6-6 6-6',
mic:'M12 15a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3zM5 11a7 7 0 0 0 14 0M12 18v3',playf:'M8 5l11 7-11 7z',pausef:'M8 5h3v14H8zM14 5h3v14h-3z',
timer:'M12 8v5l3 2M12 22a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9 2h6',lock:'M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4',
shield:'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z',
eyeoff:'M3 3l18 18M10.6 6.1A9.8 9.8 0 0 1 12 6c6 0 10 6 10 6a17 17 0 0 1-3.2 3.8M6.6 6.6C3.8 8.4 2 12 2 12s4 6 10 6a9.6 9.6 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2',
mail:'M3 5h18v14H3zM3 6l9 7 9-7',bell:'M6 16v-5a6 6 0 0 1 12 0v5l2 2H4zM10 21h4',belloff:'M6 16v-5a6 6 0 0 1 9.5-4.9M18 10v6l2 2H8M10 21h4M3 3l18 18',search:'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM21 21l-5-5',
camera:'M3 7h4l2-3h6l2 3h4v13H3zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',x:'M6 6l12 12M18 6L6 18',menu:'M4 6h16M4 12h16M4 18h16',
logout:'M9 21H4V3h5M16 17l5-5-5-5M21 12H9',grid:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',bookmark:'M6 3h12v18l-6-4-6 4z',
help:'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.7M12 17h.01',
school:'M2 9l10-5 10 5-10 5zM6 11v5c3 2 9 2 12 0v-5',check:'M5 12l5 5 9-10',dl:'M12 3v12M7 10l5 5 5-5M5 21h14',
edit:'M4 20h4L19 9l-4-4L4 16zM13 7l4 4',chev:'M9 6l6 6-6 6',star:'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z',
doc:'M7 3h10v18H7zM10 7h4',key:'M15 7a4 4 0 1 1-3.9 5H3v3h3v3h3v-3h2.1A4 4 0 0 1 15 7z',
users:'M16 21a6 6 0 0 0-12 0M10 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM22 21a6 6 0 0 0-4-5.6M16 4.2a4 4 0 0 1 0 7.6',trash:'M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14',
bag:'M5 8h14l1 13H4zM9 8V7a3 3 0 0 1 6 0v1',link:'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
pulse:'M3 12h4l3-8 4 16 3-8h4',play:'M4 5h16v14H4zM10 9l5 3-5 3z',cards:'M4 8h12v12H4zM8 8V4h12v12h-4',
map:'M9 12a3 3 0 1 0 6 0 3 3 0 1 0-6 0M12 9V4M12 20v-5M9 12H4M20 12h-5M6 6l3.8 3.8M18 18l-3.8-3.8',
refresh:'M20 11a8 8 0 0 0-14.5-4M4 4v4h4M4 13a8 8 0 0 0 14.5 4M20 20v-4h-4',pause:'M8 5v14M16 5v14',wallet:'M3 7h16v13H3zM3 7l12-4 2 4M15 13h4v3h-4z',card:'M3 6h18v12H3zM3 10h18M7 15h3',
swords:'M5 3l12 12M14 18l4-4M16.5 16.5L20 20M19 3L7 15M6 14l4 4M7.5 16.5L4 20',flame:'M12 3c1 4 6 6 6 11a6 6 0 0 1-12 0c0-2 1-3.5 2-4.5 0 1.5.7 2.5 2 3C9.5 9 10.5 6 12 3z',trophy:'M7 4h10v6a5 5 0 0 1-10 0zM7 6H4v1a3 3 0 0 0 3 3M17 6h3v1a3 3 0 0 1-3 3M12 15v3M8 21h8M9 21a3 3 0 0 1 6 0',
bolt:'M13 2L5 14h6l-1 8 8-12h-6z',sound:'M4 9v6h4l5 4V5L8 9zM17 9a4 4 0 0 1 0 6',mute:'M4 9v6h4l5 4V5L8 9zM17 10l4 4M21 10l-4 4',
turn:'M20 12a8 8 0 1 1-2.500-5.800M20 3v4.500h-4.500',flip:'M12 3v18M8 7L3 17h5zM16 7l5 10h-5z',
share:'M12 3v12M8 7l4-4 4 4M7 11H5v10h14V11h-2',
eye:'M2 12s4-6 10-6 10 6 10 6-4 6-10 6S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',wifi:'M3 3l18 18M5 12.5a10 10 0 0 1 3.4-2.2M2 8.8a15 15 0 0 1 4-2.6M10.7 5.1A15 15 0 0 1 22 8.8M15.5 10.3a10 10 0 0 1 3.5 2.2M8.5 16.4a5 5 0 0 1 7 0M12 20h.01'
};
const ic = (n, s = 22) => `<svg class="i" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${I[n === 'down' ? 'up' : n]}"${n === 'down' ? ' transform="rotate(180 12 12)"' : ''}/></svg>`;
const badge = s => `<svg class="vb" width="${s || 17}" height="${s || 17}" viewBox="0 0 24 24" role="img" aria-label="Verificado"><path d="M12 1l2.6 2.2 3.4-.4.9 3.3 3 1.7-1.2 3.2 1.2 3.2-3 1.7-.9 3.3-3.4-.4L12 23l-2.6-2.2-3.4.4-.9-3.3-3-1.7L3.3 12 2.1 8.8l3-1.7.9-3.3 3.4.4z" fill="var(--pink)"/><path d="M8 12l3 3 5-6" stroke="#fff" stroke-width="2.2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

// Avatar ilustrado gerado a partir do número do usuário (quando não há foto).
const SK = ['#f2c9a8','#d6a079','#b5784f','#8a5638','#f6dac4','#c98e66'], HR = ['#2a1b14','#5b3824','#141414','#8b4a26','#c99a58','#3d2a20'];
const BG = ['#ffd3e6','#e2d3ff','#cde6ff','#ffe3c4','#d3f3e2','#f9d0f0'], SH = ['#7a3ff0','#e0127a','#2f80ed','#16a085','#f2994a','#9b51e0'];
function avSvg(n, s) {
  if (typeof n !== 'number') n = [...String(n)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7); // código (uuid) vira número
  const k = SK[n % 6], h = HR[(n * 5 + 1) % 6], b = BG[(n * 7 + 2) % 6], sh = SH[(n * 3) % 6], long = n % 2 === 0;
  return `<svg class="av" width="${s}" height="${s}" viewBox="0 0 40 40" aria-hidden="true"><g clip-path="url(#avc)"><rect width="40" height="40" fill="${b}"/>${long ? `<path d="M9 40V19a11 11 0 0 1 22 0v21z" fill="${h}"/>` : ''}<path d="M5 42c1-9 7-12 15-12s14 3 15 12z" fill="#fff"/><path d="M15 30.5l5 7 5-7z" fill="${sh}"/><path d="M17 26h6v5h-6z" fill="${k}"/><circle cx="20" cy="19" r="8" fill="${k}"/><path d="M11.8 18.5a8.2 8.2 0 0 1 16.4 0c-2.5-3.5-9.5-4.8-16.4 0z" fill="${h}"/><circle cx="17" cy="20" r="1.1" fill="#2a1b14"/><circle cx="23" cy="20" r="1.1" fill="#2a1b14"/><path d="M17.8 23.3q2.2 1.6 4.4 0" stroke="#9a4a3a" stroke-width="1" fill="none" stroke-linecap="round"/></g></svg>`;
}
const av = (u, s = 40) => u && u.avatar ? `<img class="av" src="${esc(u.avatar)}" width="${s}" height="${s}" alt="" loading="lazy">` : avSvg(u ? u.id : 0, s);
const starP = 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z';
const star = (on, s = 16) => `<svg class="star ${on ? 'on' : ''}" width="${s}" height="${s}" viewBox="0 0 24 24" aria-hidden="true"><path d="${starP}"/></svg>`;
const stars = (n, s = 16) => `<span class="stars" role="img" aria-label="${n} de 5 estrelas">${[1, 2, 3, 4, 5].map(i => star(i <= Math.round(n), s)).join('')}</span>`;
const anonAv = s => `<span class="anav" style="width:${s}px;height:${s}px">${ic('eyeoff', Math.round(s * .45))}</span>`;
const ringAv = (u, s) => { const st = u.presence && u.presence.state; return `<span class="rg ${st === 'online' ? 'on' : st === 'recent' ? 'rc' : ''}">${av(u, s)}${st === 'online' ? '<i></i>' : ''}</span>`; };
function seen(u) {
  if (!u.presence) return '';
  const p = u.presence; if (p.state === 'online') return 'Online agora';
  const m = Math.max(1, Math.round((Date.now() - p.last_seen) / 60000)); // relógio do aparelho atrasado nunca dá tempo negativo
  return m < 60 ? `Visto há ${m} min` : m < 1440 ? `Visto há ${Math.round(m / 60)} h` : m < 2880 ? 'Visto ontem' : `Visto há ${Math.round(m / 1440)} dias`;
}

// ---------- Estado ----------
let ME = null, CFG = { faculties: [], maxFileMb: 20 };
const PC = new Map(); // cache de publicações exibidas
const LC = new Map(); // cache de anúncios exibidos
let CUR = '';         // tela atual

// ---------- Folha (sheet), aviso, carregamento e erro ----------
const shw = $('#shw'), sh = $('#sheet');
// Botão ou gesto de voltar do Android: fecha a folha ou a foto em vez de trocar de tela (onde o navegador tem CloseWatcher).
const watchers = {};
function watchBack(k, fn) {
  if (!('CloseWatcher' in window) || watchers[k]) return;
  try { const w = watchers[k] = new CloseWatcher(); w.onclose = () => { delete watchers[k]; fn(); }; } catch { /* o voltar segue como antes */ }
}
function unwatchBack(k) { const w = watchers[k]; if (w) { delete watchers[k]; w.onclose = null; w.destroy(); } }
let shT, cmReq = 0; // cmReq: só a última folha de comentários pedida pode abrir
function sheet(h, focus) {
  watchBack('sheet', close);
  clearTimeout(shT); sh.innerHTML = h; shw.classList.remove('out'); shw.hidden = false; document.body.classList.add('lock');
  const f = focus ? sh.querySelector(focus) : null; if (f) f.focus(); else sh.scrollTop = 0;
}
function close() {
  unwatchBack('sheet'); cmReq++;
  if (shw.hidden || shw.classList.contains('out')) return;
  shw.classList.add('out'); document.body.classList.remove('lock');
  shT = setTimeout(() => { shw.hidden = true; shw.classList.remove('out'); sh.innerHTML = ''; }, 190);
}
shw.addEventListener('click', e => { if (e.target === shw && !$('#avC')) close(); }); // ajustando a foto, tocar fora não perde o ajuste
addEventListener('keydown', e => { if (e.key === 'Escape') { close(); lbxClose(); } });
let tt;
function toast(m) {
  const t = $('#toast'); t.textContent = m; t.hidden = false; t.classList.remove('in'); void t.offsetWidth; t.classList.add('in');
  clearTimeout(tt); tt = setTimeout(() => { t.hidden = true; }, 3200);
}
const loading = el => { el.innerHTML = '<span class="ldr" aria-label="Carregando"></span>'; };
const SKL = {
  post: '<div class="post sk"><div class="ph"><i class="sk-c"></i><div class="pm"><i class="sk-l w40"></i><i class="sk-l w25"></i></div></div><i class="sk-l"></i><i class="sk-l w80"></i><i class="sk-l w60"></i></div>',
  row: '<div class="sk skr"><i class="sk-c"></i><div><i class="sk-l w40"></i><i class="sk-l w60"></i></div></div>',
  card: '<div class="lc sk"><i class="sk-b"></i><div class="lc-b"><i class="sk-l w80"></i><i class="sk-l w40"></i></div></div>',
};
const skel = (k, n = 3) => `<div class="${k === 'card' ? 'lgrid' : ''}" aria-label="Carregando" aria-busy="true">${SKL[k].repeat(n)}</div>`;
const empty = (t, s = '', icon = '', cta = '') => `<div class="empty">${icon ? `<span class="em-i">${ic(icon, 28)}</span>` : ''}<b>${t}</b>${s ? `<span>${s}</span>` : ''}${cta}</div>`;
const errH = e => `<div class="empty"><span class="em-i">${ic(navigator.onLine === false ? 'wifi' : 'refresh', 28)}</span><b>Não foi possível carregar</b><span>${esc(e && e.message || e)}</span><button class="btn gh sm" data-a="retry">Tentar de novo</button></div>`;
function lbxOpen(src) { watchBack('foto', lbxClose); $('#lbxI').src = src; $('#lbx').hidden = false; document.body.classList.add('lock'); }
function lbxClose() { unwatchBack('foto'); if ($('#lbx').hidden) return; $('#lbx').hidden = true; $('#lbxI').removeAttribute('src'); if (shw.hidden) document.body.classList.remove('lock'); }
// Carrega mais sozinho quando o botão "Carregar mais" aparece na tela.
const IO = 'IntersectionObserver' in window ? new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting && !e.target.disabled) e.target.click(); }), { rootMargin: '300px' }) : null;
const autoMore = () => { if (IO) document.querySelectorAll('.more').forEach(b => IO.observe(b)); };

// ---------- Ponto de novidades ----------
// Guarda no aparelho até onde a pessoa já viu (feed e loja) e pergunta ao servidor o que há de novo.
let SEEN = { feed: null, shop: null }, NEWS = {};
const seenKey = () => 'm_seen_' + ME.id;
function loadSeen() { SEEN = { feed: null, shop: null }; try { Object.assign(SEEN, JSON.parse(localStorage.getItem(seenKey()) || '{}')); } catch { /* sem armazenamento */ } }
function saveSeen() { try { localStorage.setItem(seenKey(), JSON.stringify(SEEN)); } catch { /* sem armazenamento */ } }
function markSeen(k, id) {
  if (!ME) return;
  if (SEEN[k] === null || id > SEEN[k]) { SEEN[k] = Math.max(SEEN[k] || 0, id || 0); saveSeen(); }
  NEWS[k + '_new'] = 0; paintNews();
}
function paintNews() {
  const d = NEWS, un = d.unread || 0, shopN = (d.shop_new || 0) + (d.shop_orders || 0) + (d.shop_released || 0) + (d.wallet_news || 0) + (d.shop_sold || 0);
  const b = $('#navBd'); b.hidden = !un; b.textContent = un > 99 ? '99+' : un || '';
  $('#bdFeed').hidden = !(d.feed_new > 0) || CUR === 'feed';
  // Estudar: número para o que espera a pessoa (duelos, pedidos, acessos, vendas) e bolinha para material novo.
  const act = (CUR === 'quizzes' ? 0 : d.duels || 0) + shopN - (d.shop_new || 0), nb = $('#bdEst'); nb.hidden = !act; nb.textContent = act > 9 ? '9+' : act || '';
  $('#bdLoja').hidden = !!act || !d.shop_new || CUR === 'loja';
  const pill = $('#newPill'); pill.hidden = !(d.feed_new > 0);
  if (d.feed_new > 0) pill.innerHTML = ic('up', 16) + (d.feed_new === 1 ? '1 publicação nova' : `${d.feed_new > 98 ? '99+' : d.feed_new} publicações novas`);
  document.title = (un ? `(${un}) ` : '') + 'M · Rede de estudantes de medicina';
  const nn = d.notices || 0, bn = $('#bellN'), tot = un + nn; bn.hidden = !nn; bn.textContent = nn > 9 ? '9+' : nn || ''; $('#bell').setAttribute('aria-label', nn ? `Notificações, ${nn} ${nn === 1 ? 'nova' : 'novas'}` : 'Notificações');
  try { if (navigator.setAppBadge) tot ? navigator.setAppBadge(tot) : navigator.clearAppBadge(); } catch { /* sem selo no ícone */ }
  if (CUR === 'loja' || CUR === 'quizzes') paintEst();
}

// ---------- Publicações ----------
function fileH(f, dl = true) {
  const e = (f.name.split('.').pop() || '').toLowerCase(), w = /docx?/.test(e), p = /pptx?/.test(e), x = /xlsx?/.test(e);
  return `<div class="file"><span class="fi" style="background:${w ? '#2f6fe0' : p ? '#e5662f' : x ? '#1d8a4e' : '#e0127a'}">${w ? 'DOC' : p ? 'PPT' : x ? 'XLS' : e.slice(0, 3).toUpperCase() || 'ARQ'}</span><div><b>${esc(f.name)}</b><span>${esc(e.toUpperCase())} · ${size(f.size)}</span></div>${dl && (f.dl || f.url) ? `<a class="ib" href="${esc(f.dl || f.url)}" target="_blank" rel="noopener" aria-label="Baixar ${esc(f.name)}">${ic('dl')}</a>` : ''}</div>`;
}
function pollH(q) {
  const P = q.poll, tot = P.total || 0, voted = P.my_vote !== null;
  return `<div class="poll">${P.options.map(o => { const pc = tot ? Math.round(o.votes / tot * 100) : 0; return voted
    ? `<button class="po r ${P.my_vote === o.id ? 'me' : ''}" data-a="vote" data-id="${q.id}" data-o="${o.id}" aria-label="Votar em ${esc(o.label)}"><i style="width:${pc}%"></i><span>${esc(o.label)}${P.my_vote === o.id ? ' ✓' : ''}</span><b>${pc}%</b></button>`
    : `<button class="po" data-a="vote" data-id="${q.id}" data-o="${o.id}"><span>${esc(o.label)}</span></button>`; }).join('')}<small>${fmt(tot)} ${tot === 1 ? 'voto' : 'votos'}${voted ? ' · toque para mudar' : ' · toque para votar'}</small></div>`;
}
// ---------- Quiz ----------
const LV = { facil: 'Fácil', media: 'Média', dificil: 'Difícil' };
const QK = [['abcd', 'Alternativas'], ['vf', 'V ou F'], ['foto', 'Foto'], ['pistas', 'Quem sou eu?']];
const clues = new Map(); // quantas pistas a pessoa já abriu em cada quiz
const picks = new Map(); // alternativa marcada e ainda não enviada, por quiz
const ltr = i => 'ABCDEF'[i];
const qzTag = (k, lv) => `<div class="qz-t"><span>${ic('help', 15)}${k === 'pistas' ? 'Quem sou eu?' : 'Quiz'}</span>${LV[lv] ? `<em>Dificuldade ${LV[lv].toLowerCase()}</em>` : ''}</div>`;
const clueH = (l, n) => `<ol class="qz-p">${l.slice(0, n).map(x => `<li>${esc(x)}</li>`).join('')}</ol>`;
const brief = q => q.quiz && q.quiz.kind === 'pistas' ? 'Quem sou eu? ' + (lines(q.text)[0] || '') : String(q.text || '').trim().replace(/([.!?:;,…])?\s*\n\s*/g, (m, p) => p ? p + ' ' : ' · '); // fora do post, só a primeira pista
const briefT = q => brief(q) || (q.type === 'photo' ? 'Foto' : q.file ? q.file.name : '');
const upN = q => `<em class="upn">${ic('up', 16)}${fmt(q.up)}<span class="sr"> gostei</span></em>`;
const lines = t => String(t || '').split('\n').map(x => x.trim()).filter(Boolean);
const leftT = Z => { const m = Math.max(1, Math.ceil((Z.until - Date.now()) / 60000)); return m < 60 ? `${m} min` : m < 1440 && m % 60 && m < 360 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${Math.round(m / 60)} h`; };
function quizH(q) {
  const Z = q.quiz, run = !Z.ended, tot = Z.total || 0, done = Z.done, vf = Z.kind === 'vf', pk = picks.get(q.id), ok = Z.options.find(o => o.correct), mine = Z.my_vote !== null;
  let h = '';
  if (Z.kind === 'pistas') {
    const l = lines(q.text), n = done ? l.length : Math.min(clues.get(q.id) || 1, l.length);
    h += clueH(l, n) + (n < l.length ? `<button class="qz-m" data-a="qzClue" data-id="${q.id}">${ic('plus', 18)}Ver mais uma pista (${n} de ${l.length})</button>` : '');
  }
  h += `<div class="qz-o ${vf && !done && !mine && !q.mine ? 'two' : ''}">${Z.options.map((o, i) => {
    const l = vf ? '' : `<b class="qz-l">${ltr(i)}</b>`;
    if (!done && mine) return `<div class="po r ${Z.my_vote === o.id ? 'pick' : ''}">${l}<span>${esc(o.label)}${Z.my_vote === o.id ? '<small>Sua resposta</small>' : ''}</span></div>`;
    if (!done && q.mine) return `<div class="po r">${l}<span>${esc(o.label)}</span></div>`; // pergunta do banco: quem publicou também espera
    if (!done) return `<button class="po ${pk === o.id ? 'pick' : ''}" data-a="qzPick" data-id="${q.id}" data-o="${o.id}" aria-pressed="${pk === o.id}">${l}<span>${esc(o.label)}</span></button>`;
    const pc = tot ? Math.round(o.votes / tot * 100) : 0, c = o.correct ? 'ok' : Z.my_vote === o.id ? 'no' : '';
    return `<div class="po r ${c}"><i style="width:${pc}%"></i>${c ? `<b class="qz-l">${ic(c === 'ok' ? 'check' : 'x', 16)}</b>` : l}<span>${esc(o.label)}${c === 'ok' ? '<u class="sr"> (resposta certa)</u>' : c ? '<u class="sr"> (sua resposta)</u>' : ''}</span><b>${pc}%</b></div>`;
  }).join('')}</div>`;
  if (!done && !mine && Z.options.some(o => o.id === pk)) h += `<button class="btn w" data-a="answer" data-id="${q.id}">Enviar resposta</button>`;
  if (!done && q.mine) h += '<div class="qz-r"><p>A resposta aparece quando o tempo acabar, para você também.</p></div>';
  if (!done && mine) h += `<div class="qz-r"><b role="status">Resposta enviada!</b><p>A resposta certa aparece em <span class="qz-left">${leftT(Z)}</span>, aqui e em <button class="qz-a" data-a="myQz">Meus quizzes</button>.</p></div>`;
  if (done) {
    const hit = mine && ok && ok.id === Z.my_vote;
    const head = mine ? hit ? 'Você acertou!' : `Não foi dessa vez. A certa é ${esc(ok ? ok.label : '')}.` : !run && !q.mine ? `O tempo acabou. A certa é ${esc(ok ? ok.label : '')}.` : '';
    if (head || Z.explain) h += `<div class="qz-r ${mine ? hit ? 'ok' : 'no' : ''}" role="status">${head ? `<b>${head}</b>` : ''}${Z.explain ? `<p>${esc(Z.explain)}</p>` : ''}</div>`;
  }
  const n = tot ? `${fmt(tot)} ${tot === 1 ? 'resposta' : 'respostas'}` : run ? 'Ninguém respondeu ainda' : 'Ninguém respondeu', pct = done && tot ? ` · ${Math.round(Z.hits / tot * 100)}% de acerto` : '';
  return `<div class="qz" data-q="${q.id}">${h}<small>${run ? `<span class="qz-w">${ic('timer', 15)}Termina em <span class="qz-left">${leftT(Z)}</span></span> · ` : 'Encerrado · '}${n}${pct}</small></div>`;
}
// No Início o quiz ocupa uma linha: a pergunta em cima e o botão que abre a publicação para responder.
function quizC(q) {
  const Z = q.quiz, mine = Z.my_vote !== null, left = `<span class="qz-left">${leftT(Z)}</span>`;
  const st = Z.ended ? mine ? Z.options.some(o => o.correct && o.id === Z.my_vote) ? 'Você acertou' : 'Você errou' : 'Encerrado' : mine ? `Você respondeu · resultado em ${left}` : `Termina em ${left}`;
  const go = !Z.ended && !mine && !q.mine;
  return `<div class="qz" data-q="${q.id}"><a class="qz-c" href="#post/${q.id}"><span><b>${Z.kind === 'pistas' ? 'Quem sou eu?' : 'Quiz'}</b><small>${st}</small></span><em class="btn sm ${go ? '' : 'gh'}">${go ? 'Responder' : Z.ended ? 'Ver resposta' : 'Ver'}</em></a></div>`;
}
async function answer(q, b) {
  const box = b.closest('.qz'), o = picks.get(q.id); if (!o || box.classList.contains('busy')) return;
  box.classList.add('busy'); buzz();
  try { const n = await api('POST', `/posts/${q.id}/vote`, { option_id: o }); picks.delete(q.id); reActs(keepQz(n)); if (n.quiz.my_vote === null) toast('O tempo deste quiz acabou.'); }
  catch (e) {
    box.classList.remove('busy'); fail(e);
    if (/ocultada|não encontrada/.test(e.message) && CUR === 'post' && location.hash === '#post/' + q.id) rPost(q.id);
  }
}
// Quando o tempo acaba com o quiz na tela, busca o resultado e abre os comentários sozinho.
const qzAsk = new Set();
let mqAsk = false;
async function qzTick() {
  if (document.hidden || !ME) return;
  const W = $('#mqW'); // "Meus quizzes" na tela: quando o tempo de um acaba, busca o resultado e o placar
  if (W && !mqAsk && CUR === 'perfil' && [...W.querySelectorAll('[data-mq]')].some(x => { const q = PC.get(+x.dataset.mq); return q && q.quiz && !q.quiz.ended && q.quiz.until <= Date.now(); })) {
    mqAsk = true; qzPages('mine', W.querySelectorAll('[data-mq]').length).then(d => { if (W.isConnected) W.innerHTML = myQzIn(d); }).catch(() => { /* tenta de novo no próximo ciclo */ }).finally(() => { mqAsk = false; });
  }
  const put = (x, t) => { if (x.textContent !== t) x.textContent = t; };
  document.querySelectorAll('[data-until]').forEach(x => put(x, leftT({ until: +x.dataset.until }))); // contagem nas listas
  for (const el of document.querySelectorAll('.qz[data-q]')) {
    const id = +el.dataset.q, q = PC.get(id); if (!q || !q.quiz || q.quiz.ended) continue;
    if (q.quiz.until > Date.now()) { [...el.querySelectorAll('.qz-left'), ...sh.querySelectorAll(`[data-cm="${id}"] .qz-left`)].forEach(x => put(x, leftT(q.quiz))); continue; }
    if (qzAsk.has(id)) continue;
    qzAsk.add(id);
    try {
      const n = await api('GET', '/posts/' + id); reActs(n);
      if (n.quiz && n.quiz.ended && !shw.hidden && !shw.classList.contains('out') && sh.querySelector(`[data-cm="${id}"]`)) cmSheet(n); // folha de comentários aberta: destrava
    } catch (e) {
      if (/não encontrada/.test(e.message)) { // apagado pelo autor; sem internet, tenta de novo
        PC.delete(id); document.querySelectorAll('#p' + id).forEach(x => { if (x.parentElement.id === 'postC') x.outerHTML = goneH(e); else x.remove(); });
      }
    } finally { qzAsk.delete(id); }
  }
}
setInterval(qzTick, 5000);
function whoH(q, s = 44) {
  if (q.anon) return { img: anonAv(s), name: '<b>Anônimo</b>', sub: q.anon_faculty ? esc(q.anon_faculty) : 'Faculdade oculta' };
  const u = q.author;
  return { img: `<a href="#perfil/${u.id}" aria-label="Perfil de ${esc(u.name)}">${av(u, s)}</a>`, name: `<a href="#perfil/${u.id}" style="color:inherit;text-decoration:none"><b>${esc(u.name)}</b></a>${u.verified ? badge() : ''}`, sub: u.faculty ? `<span class="fx">${esc(u.faculty)}</span>` : `<span class="us">@${esc(u.username)}</span>` }; // o @usuário fica no perfil
}
const some = n => n ? fmt(n) : ''; // zero não aparece
function actsH(q) {
  const lock = !q.comments_open;
  return `<button class="ac ${q.my === 1 ? 'on' : ''}" data-a="up" data-id="${q.id}" aria-label="Gostei" aria-pressed="${q.my === 1}">${ic('up', 20)}${some(q.up)}</button>`
  + `<button class="ac dn ${q.my === -1 ? 'on' : ''}" data-a="dn" data-id="${q.id}" aria-label="Não gostei" aria-pressed="${q.my === -1}">${ic('down', 20)}${some(q.dn)}</button>`
  + `<button class="ac ${lock ? 'off' : ''}" data-a="cmt" data-id="${q.id}" aria-label="Comentários">${ic(lock ? 'lockc' : 'chat', 20)}${lock ? '' : some(q.comment_count)}</button>`
  + `<button class="ac ${q.anon || q.mine ? 'off' : ''}" data-a="msg" data-id="${q.id}" aria-label="Enviar mensagem ao autor">${ic('send', 20)}</button>`;
}
function postH(q, feed) { // feed: no Início, com o quiz resumido
  PC.set(q.id, q);
  if (q.hidden) return `<article class="post hid" id="p${q.id}">${ic('eyeoff')}<div><b>Publicação ocultada</b><p>${q.hidden_reason === 'auto' ? 'Ocultada automaticamente após várias denúncias. A moderação está revisando.' : 'Ocultada pela moderação.'}</p></div></article>`;
  const w = whoH(q);
  let m = '';
  const Z = q.type === 'quiz' && q.quiz;
  if ((q.type === 'photo' || Z) && q.file) m = `<button class="zoom" data-a="zoom" data-src="${esc(q.file.url)}" aria-label="Ampliar foto"><img class="ph-img${Z ? ' qz-i' : ''}" src="${esc(q.file.url)}" alt="${Z ? 'Imagem do quiz' : 'Foto publicada'}" loading="lazy"></button>`;
  else if (q.file) m = fileH(q.file);
  if (q.type === 'poll' && q.poll) m += pollH(q);
  if (Z) m += feed ? quizC(q) : quizH(q);
  const tx = Z && Z.kind === 'pistas' ? feed ? lines(q.text)[0] : '' : q.text, T = !Z && GI ? GI.tail(tx) : { text: tx, fig: '' }; // figurinha do Giro Vital no fim do texto
  return `<article class="post" id="p${q.id}"><header class="ph">${w.img}<div class="pm"><div class="pn">${w.name}</div><div class="ps">${w.sub} <a href="#post/${q.id}" style="color:inherit;text-decoration:none;white-space:nowrap">· ${rel(q.created_at)}</a></div></div><button class="ib" data-a="more" data-id="${q.id}" aria-label="Mais opções">${ic('more')}</button></header>${Z && !feed ? qzTag(Z.kind, Z.level) : ''}${T.text ? `<div class="pt">${esc(T.text)}</div>` : '<div style="height:10px"></div>'}${T.fig ? `<div class="pfig">${T.fig}</div>` : ''}${m}<div class="acts">${actsH(q)}</div></article>`;
}
const inFeed = el => !!el.closest('#feedL'), feedH = q => postH(q, true);
const rePost = q => { PC.set(q.id, q); document.querySelectorAll('#p' + q.id).forEach(el => { el.outerHTML = postH(q, inFeed(el)); }); };
// Atualiza só os botões (sem recarregar foto nem piscar o post).
function reActs(q, pop) {
  PC.set(q.id, q); document.querySelectorAll(`[data-hr="${q.id}"] .upn`).forEach(x => { x.outerHTML = upN(q); });
  document.querySelectorAll('#p' + q.id).forEach(el => {
    const a = el.querySelector('.acts'), pl = el.querySelector('.poll'), qz = el.querySelector('.qz');
    if (!a || q.hidden) { el.outerHTML = postH(q, inFeed(el)); return; }
    const fe = document.activeElement, fk = el.contains(fe) && fe.dataset.a ? fe.dataset : null; // o teclado continua de onde estava
    a.innerHTML = actsH(q);
    if (pl && q.poll) pl.outerHTML = pollH(q);
    if (qz && q.quiz) qz.outerHTML = inFeed(el) ? quizC(q) : quizH(q);
    const b = pop && a.querySelector(`[data-a="${pop}"]`); if (b) b.classList.add('pop');
    if (fk && !el.contains(document.activeElement)) {
      const t = el.querySelector(`[data-a="${fk.a}"]${fk.o ? `[data-o="${fk.o}"]` : ''}`) || el.querySelector('.qz-r');
      if (t) { if (t.matches('.qz-r')) t.tabIndex = -1; t.focus({ preventScroll: true }); }
    }
  });
}
// Resposta na hora: muda a tela primeiro, confirma com o servidor depois e desfaz se der erro.
// Uma resposta atrasada do servidor nunca desfaz um quiz que a pessoa já respondeu.
const keepQz = n => {
  const c = PC.get(n.id); if (!c || !c.quiz || !n.quiz) return n;
  if (c.quiz.ended && !n.quiz.ended) return Object.assign({}, n, { quiz: Object.assign({}, c.quiz, { my_vote: c.quiz.my_vote ?? n.quiz.my_vote }), comments_open: c.comments_open });
  return c.quiz.my_vote !== null && n.quiz.my_vote === null ? Object.assign({}, n, { quiz: c.quiz }) : n;
};
const qzKey = z => z ? [z.ended, z.my_vote, z.total].join() : '';
// Toques seguidos no mesmo post vão um de cada vez, e só a resposta do último muda a tela.
const OPT = new Map(); // id do post -> { n: toques, wait: envio em andamento, ok: último estado confirmado }
async function optimistic(q, next, pop, call) {
  const s = OPT.get(q.id) || { n: 0, wait: null, ok: PC.get(q.id) || q }, n = ++s.n; OPT.set(q.id, s);
  reActs(next, pop); buzz();
  const p = s.wait = s.wait ? s.wait.then(call, call) : call();
  try {
    const real = keepQz(await p); s.ok = real; if (n !== s.n || !ME) return null;
    const cur = PC.get(q.id) || real;
    const same = ['up', 'dn', 'my'].every(k => real[k] === cur[k]) && JSON.stringify(real.poll) === JSON.stringify(cur.poll) && qzKey(real.quiz) === qzKey(cur.quiz);
    if (same) PC.set(q.id, real); else reActs(real);
    return real;
  } catch (e) { if (n === s.n && ME) { reActs(keepQz(s.ok)); fail(e); } } finally { if (n === s.n) OPT.delete(q.id); }
}

let feedMore = false, feedLast = 0, feedLoaded = false;
let fdReq = 0; // só a última carga do início pode desenhar a tela
const fdPosts = d => d.posts.filter(q => !feedHot.has(q.id));
const fdEmpty = () => empty('Nada por aqui ainda', 'Seja a primeira pessoa a compartilhar um resumo, uma dúvida ou uma dica.', 'edit', '<a class="btn sm" href="#novo">Criar publicação</a>');
// ---------- Em alta no Início ----------
// Posts mais úteis da semana que a pessoa ainda não viu entram logo abaixo dos novos.
// O que já foi visto fica guardado só no aparelho.
const HOT_MAX = 2, HOT_MIN = 2, HOT_AFTER = 5; // quantos entram, saldo mínimo de Gostei e no máximo quantos novos ficam antes deles
let feedHot = new Set(); // ids em destaque agora, para não repetir na lista
let VIEWED = { uid: null, ids: new Set() };
const viewedKey = () => 'm_viewed_' + ME.id;
function viewed() {
  if (VIEWED.uid !== ME.id) {
    let l = []; try { l = JSON.parse(localStorage.getItem(viewedKey()) || '[]'); } catch { /* sem armazenamento */ }
    VIEWED = { uid: ME.id, ids: new Set(Array.isArray(l) ? l : []) };
  }
  return VIEWED.ids;
}
function markViewed(id) {
  if (!ME || !id) return;
  const v = viewed(); if (v.has(id)) return;
  v.add(id);
  try { localStorage.setItem(viewedKey(), JSON.stringify([...v].slice(-400))); } catch { /* sem armazenamento */ }
}
// Conta como visto depois de 1 segundo com metade do post (ou metade da tela) aparecendo.
const vwT = new Map();
const VIO = 'IntersectionObserver' in window ? new IntersectionObserver(es => es.forEach(e => {
  const el = e.target, on = e.isIntersecting && (e.intersectionRatio >= .5 || e.intersectionRect.height >= innerHeight / 2);
  if (!on) { clearTimeout(vwT.get(el)); vwT.delete(el); if (!el.isConnected) VIO.unobserve(el); return; }
  if (!vwT.has(el)) vwT.set(el, setTimeout(() => { vwT.delete(el); if (el.isConnected) { markViewed(+(el.dataset.hr || el.id.slice(1))); VIO.unobserve(el); } }, 1000));
}), { threshold: [0, .1, .25, .5] }) : null;
const watchPosts = () => { if (VIO) document.querySelectorAll('#feedL .post[id],.hr').forEach(el => VIO.observe(el)); };
// Se o ranking falhar ou demorar, o Início abre sem o destaque.
const getHot = () => Promise.race([api('GET', '/ranking?period=week'), new Promise(r => setTimeout(r, 2500, []))]).catch(() => []);
const pickHot = (l, top) => l.filter(q => !(q.quiz && q.quiz.ended) && !q.hidden && !q.mine && !q.my && q.up - q.dn >= HOT_MIN && !(q.id > top) && !viewed().has(q.id)).slice(0, HOT_MAX);
// Uma linha por post: o destaque chama, e o toque abre a publicação inteira.
const hotRow = q => { PC.set(q.id, q); return `<a class="hr" data-hr="${q.id}" href="#post/${q.id}">${q.anon ? anonAv(32) : av(q.author, 32)}<b>${esc(briefT(q))}</b>${upN(q)}</a>`; };
const hotH = l => `<section class="hot"><div class="olh"><span>${ic('star', 18)}Em alta na semana</span><a href="#ranking" data-a="hotAll">Ver todos</a></div><div class="hrs">${l.map(hotRow).join('')}</div></section>`;

// ---------- Computador: menu à esquerda e, na lateral, quem está online e o Em alta ----------
const WIDE = matchMedia('(min-width:900px)'); // o mesmo valor está no app.css
let sideOk = false; // a lateral já tem o Em alta desta conta
const sideHot = l => { sideOk = true; $('#sdHot').hidden = !l.length; $('#sdHotL').innerHTML = l.map(hotRow).join(''); };
async function rSide() { // quem abre o app direto em outra tela também vê a lateral
  if (!WIDE.matches || !ME || sideOk || CUR === 'feed') return;
  sideOk = true; const me = ME.id; rOnlineStrip();
  const l = await getHot(); if (!ME || ME.id !== me || feedLoaded) return;
  sideHot(pickHot(l, Infinity)); watchPosts();
}
WIDE.addEventListener('change', () => { rSide(); if (WIDE.matches && ME && CUR === 'conversa') rChats(); });

async function rFeed() {
  const L = $('#feedL'), n = ++fdReq; if (!feedLoaded) L.innerHTML = skel('post');
  rOnlineStrip();
  try {
    const [d, rank] = await Promise.all([api('GET', '/posts'), getHot()]); if (n !== fdReq || !ME) return; // atualizou de novo enquanto carregava
    const first = SEEN.feed === null, top = first ? Infinity : SEEN.feed; // até onde a pessoa já tinha visto
    feedMore = d.more; feedLast = d.posts.length ? d.posts[d.posts.length - 1].id : 0;
    const hot = pickHot(rank, top); feedHot = new Set(hot.map(q => q.id)); sideHot(hot);
    const l = fdPosts(d), news = l.filter(q => q.id > top).length, at = Math.min(first ? 3 : news, HOT_AFTER);
    const rest = l.slice(at).map(feedH).join('');
    L.innerHTML = (hot.length ? l.slice(0, at).map(feedH).join('') + hotH(hot) + (rest ? '<div class="olh rec"><span>Mais recentes</span></div>' : '') + rest : l.map(feedH).join('')) + moreBtn() || fdEmpty();
    feedLoaded = true; markSeen('feed', d.posts.length ? d.posts[0].id : 0); autoMore(); watchPosts();
    return { news, hot: hot.length };
  } catch (e) { if (n !== fdReq) return; if (feedLoaded) fail(e); else L.innerHTML = errH(e); }
}
const moreBtn = () => feedMore ? '<button class="btn gh sm more" data-a="feedMore">Carregar mais</button>' : '';
async function feedMoreLoad(b) {
  if (b.disabled) return; b.disabled = true; b.textContent = 'Carregando…';
  try { const d = await api('GET', '/posts?before=' + feedLast); if (!b.isConnected) return; feedMore = d.more; if (d.posts.length) feedLast = d.posts[d.posts.length - 1].id; b.outerHTML = fdPosts(d).map(feedH).join('') + moreBtn(); autoMore(); watchPosts(); } catch (e) { fail(e); b.disabled = false; b.textContent = 'Carregar mais'; }
}
let OLN = 0; // quantos online: a mesma fila aparece no Início e em Mensagens
const olChat = () => { $('#olWrap2').hidden = !OLN || !!$('#cs').value.trim(); }; // some enquanto a pessoa busca uma conversa
async function rOnlineStrip() {
  try {
    const d = await api('GET', '/users?filter=online');
    const l = d.users.filter(u => !u.me);
    $('#olWrap').hidden = !l.length; OLN = l.length; olChat(); $('#sdOl').hidden = !l.length;
    const row = f => l.map(u => `<a href="#perfil/${u.id}"${f(u)}>${ringAv(u, 52)}<span>${esc(u.name.split(' ')[0])}</span></a>`).join('');
    $('#olS').innerHTML = $('#olS3').innerHTML = row(() => ''); $('#olS2').innerHTML = row(u => ` data-a="chatWith" data-id="${u.id}" aria-label="Conversar com ${esc(u.name)}"`); // em Mensagens, o toque já abre a conversa
  } catch { $('#olWrap').hidden = $('#sdOl').hidden = true; OLN = 0; olChat(); }
}

const goneH = e => empty('Publicação indisponível', esc(e.message), 'eyeoff', '<a class="btn gh sm" href="#feed">Ir para o início</a>');
let poReq = 0;
async function rPost(id) {
  const n = ++poReq, C = $('#postC'), c = PC.get(+id); C.innerHTML = c ? postH(c) : skel('post', 1);
  try {
    const q = keepQz(await api('GET', '/posts/' + id)); if (n !== poReq || !ME) return;
    C.innerHTML = postH(q) + (q.hidden ? '' : `<div class="cms" id="poCm" data-id="${q.id}"></div>`);
    if (q.hidden) return;
    const l = await api('GET', `/posts/${id}/comments`).catch(() => null), po = $('#poCm'); // sem os comentários, a publicação continua na tela
    if (l && po && !po.innerHTML && n === poReq && ME) po.innerHTML = cmItems(q, l);
  }
  catch (e) { if (n !== poReq || !ME) return; if (/não encontrada/.test(e.message)) C.innerHTML = goneH(e); else if (c) fail(e); else C.innerHTML = errH(e); }
}

// ---------- Comentários ----------
// Texto do comentário, com as pessoas marcadas virando link para o perfil.
const cmText = c => { const by = new Map((c.mentions || []).map(m => [m.at, m]));
  return esc(c.text).replace(/(^|[^\p{L}\p{N}_.@])@([A-Za-z0-9._]+)/gu, (all, pre, w) => { const k = w.toLowerCase(), m = by.get(k) || by.get(k.replace(/\.+$/, '')); return m ? `${pre}<a class="at-u" href="#perfil/${m.id}">@${esc(m.username)}</a>${w.slice(m.at.length)}` : all; }); };
// del: mostra "apagar" a quem pode (na folha; na tela da publicação a lista é só para ler). Um texto em del troca a ação do botão (revalida.js)
const cmItems = (q, list, del) => list.map(c => `<div class="cm">${c.anon_author ? anonAv(36) : av(c.author, 36)}<div><b>${c.anon_author ? 'Autor (anônimo)' : `<a href="#perfil/${c.author.id}">${esc(c.author.name)}</a>`}</b>${c.author && c.author.verified ? badge(14) : ''}<small>${c.author && c.author.semester ? `<span class="sem">${esc(c.author.semester)}</span> · ` : ''}${rel(c.created_at)}</small>${del && (c.mine || q.mine || ME.role !== 'user') ? `<button class="x" ${del === true ? `data-a="cmDel" data-p="${q.id}"` : del} data-id="${c.id}">apagar</button>` : ''}<p>${cmText(c)}</p></div></div>`).join('');
let cmKeep = null; // comentário que estava sendo escrito quando a pessoa tocou em "apagar" outro
// Lista de alunos ao digitar @. Tocar põe o nome de usuário no texto; setas e Enter no computador.
function atBox(inp, box, pid) {
  let n = 0, t, at = -1, sel = -1;
  const hide = () => { n++; clearTimeout(t); at = sel = -1; box.hidden = true; box.innerHTML = ''; inp.setAttribute('aria-expanded', 'false'); inp.removeAttribute('aria-activedescendant'); };
  const tok = () => { const m = inp.selectionStart === inp.selectionEnd && inp.value.slice(0, inp.selectionStart).match(/(?:^|[^\p{L}\p{N}_.@])@([\p{L}\p{N}._]{0,24})$/u); return m ? m[1] : null; };
  const pick = b => {
    const end = at + 1 + inp.value.slice(at + 1).match(/^[\p{L}\p{N}._]*/u)[0].length, a = inp.value.slice(0, at) + '@' + b.dataset.u + ' ', v = a + inp.value.slice(end).replace(/^ /, '');
    hide(); if (v.length > inp.maxLength) { toast('O comentário ficou longo demais para marcar mais alguém'); return; }
    inp.value = v; inp.focus(); inp.setSelectionRange(a.length, a.length); window.M_FORGET('comment');
  };
  const look = () => {
    const w = tok(); if (w === null) return hide();
    const k = ++n; clearTimeout(t);
    t = setTimeout(async () => {
      let l = []; try { l = await api('GET', `/posts/${pid}/mention?q=${encodeURIComponent(w)}`); } catch { /* sem a lista, o comentário continua normal */ }
      if (k !== n || !inp.isConnected) return;
      if (!l.length) return hide();
      at = inp.selectionStart - w.length - 1; sel = -1; inp.removeAttribute('aria-activedescendant');
      box.innerHTML = l.map((u, i) => `<button type="button" role="option" id="atO${i}" aria-selected="false" tabindex="-1" data-u="${esc(u.username)}">${av(u, 36)}<span><b>${esc(u.name)}${u.verified ? badge(14) : ''}</b><small>@${esc(u.username)}${u.faculty ? ' · ' + esc(u.faculty) : ''}</small></span></button>`).join('');
      box.hidden = false; box.scrollTop = 0; inp.setAttribute('aria-expanded', 'true'); sh.scrollTop = sh.scrollHeight;
    }, w ? 180 : 0);
  };
  inp.addEventListener('input', look); inp.addEventListener('click', look); inp.addEventListener('blur', hide);
  box.addEventListener('mousedown', e => e.preventDefault()); // o teclado do celular continua aberto
  box.addEventListener('click', e => { const b = e.target.closest('button'); if (b) pick(b); });
  inp.addEventListener('keydown', e => {
    if (box.hidden) return;
    const bs = [...box.children];
    if (e.key === 'Escape') { e.stopPropagation(); hide(); }
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault(); sel = (sel + (e.key === 'ArrowDown' ? 1 : sel < 0 ? 0 : -1) + bs.length) % bs.length;
      bs.forEach((b, i) => b.setAttribute('aria-selected', i === sel)); bs[sel].scrollIntoView({ block: 'nearest' }); inp.setAttribute('aria-activedescendant', bs[sel].id);
    } else if (e.key === 'Enter' && sel >= 0) { e.preventDefault(); pick(bs[sel]); }
  });
  return hide;
}
async function cmSheet(q) {
  if (!sh.querySelector('#cmF')) sheet(`<h3>Comentários</h3><span class="ldr"></span>`);
  const n = ++cmReq; let list = [];
  try { list = await api('GET', `/posts/${q.id}/comments`); if (n !== cmReq || !ME) return; } catch (e) { if (n !== cmReq) return; sheet(`<h3>Comentários</h3><p class="mut">${esc(e.message)}</p>`); return; }
  const old = cmKeep && cmKeep.id === q.id ? cmKeep.text : ''; cmKeep = null;
  const po = $('#poCm'); if (po && +po.dataset.id === q.id) po.innerHTML = cmItems(q, list); // a tela da publicação acompanha
  const lh = list.length ? `<div class="cms" id="cmsL">${cmItems(q, list, true)}</div>` : `<p class="mut">${q.comments_open ? 'Nenhum comentário ainda. Comece a conversa.' : 'Nenhum comentário.'}</p>`;
  const lockMsg = q.quiz && !q.quiz.ended ? (q.quiz.will_open ? `Para ninguém dar spoiler, os comentários abrem quando o quiz terminar, em <span class="qz-left">${leftT(q.quiz)}</span>.` : 'O autor travou os comentários desta publicação.') : q.anon && !q.comments_open ? 'Publicação anônima: comentários desativados.' : 'O autor travou os comentários desta publicação.';
  const ph = 'Comente ou marque com @';
  sheet(`<h3>Comentários</h3>${!q.comments_open ? `<div class="lockd"${q.quiz && !q.quiz.ended ? ` data-cm="${q.id}"` : ''}>${ic('lockc', 20)}<span>${lockMsg}</span></div>` : ''}${lh}${q.comments_open ? `<div class="atl" id="cmAt" role="listbox" aria-label="Alunos para marcar" hidden></div><form class="cmf" id="cmF"><input type="text" id="cmI" role="combobox" aria-expanded="false" aria-controls="cmAt" aria-autocomplete="list" placeholder="${ph}" aria-label="Escreva um comentário. Use @ para marcar alguém" autocomplete="off" maxlength="1000"><button class="send" type="submit" aria-label="Comentar">${ic('send', 20)}</button></form>` : ''}`, '#cmI');
  const f = $('#cmF'), cl = $('#cmsL');
  if (f && old) $('#cmI').value = old;
  if (cl) sh.scrollTop = sh.scrollHeight; // últimas respostas e o campo de escrever à vista
  if (f) {
    let busy = false; const atHide = atBox($('#cmI'), $('#cmAt'), q.id);
    f.addEventListener('submit', async e => {
      e.preventDefault(); const v = $('#cmI').value.trim(); if (!v || busy) return;
      busy = true; f.classList.add('busy'); atHide();
      const n = cmReq, free = () => { busy = false; f.classList.remove('busy'); };
      try { await api('POST', `/posts/${q.id}/comments`, { text: v }); } catch (er) { fail(er); free(); return; }
      if (f.isConnected) $('#cmI').value = ''; // já foi salvo: se a atualização falhar, tocar de novo não repete o comentário
      try { const nq = await api('GET', '/posts/' + q.id); reActs(nq); if (n === cmReq) cmSheet(nq); } catch { free(); toast('Comentário enviado. Abra de novo para ver.'); }
    });
  }
}

// ---------- Ranking ----------
// Marca o filtro escolhido (na cor e para leitores de tela).
const pickChip = (box, k) => document.querySelectorAll(box + ' .chip').forEach(c => { const on = c.dataset.k === k; c.classList.toggle('on', on); c.setAttribute('aria-pressed', on); });
let rk = 'week', rkT = 'p', rkReq = 0; // rkT: publicações ou estudantes; rkReq: só o último filtro tocado pode desenhar a lista
async function rRank() {
  const n = ++rkReq, U = $('#rkU'), L = $('#rkL'), us = rkT === 'u'; pickChip('#rkC', rkT); $('#rkP').value = rk;
  L.hidden = us; U.hidden = !us; $('#rkC .shf').hidden = us; // o destaque de estudantes é sempre o da semana
  if (us) {
    U.innerHTML = skel('row', 5);
    try {
      const d = await api('GET', '/users?filter=top'); if (n !== rkReq || !ME) return;
      U.innerHTML = d.users.length ? `<p class="hint rkh">Quem mais recebeu Gostei nesta semana</p><ul class="stl">${d.users.map((u, i) => stuH(u, i)).join('')}</ul>` : empty('Ainda sem destaques nesta semana', 'Quem recebe mais Gostei na semana aparece aqui.', 'users');
    } catch (e) { if (n === rkReq) U.innerHTML = errH(e); }
    return;
  }
  L.innerHTML = skel('row', 4);
  try {
    const l = await api('GET', '/ranking?period=' + rk); if (n !== rkReq || !ME) return;
    L.innerHTML = l.length ? l.map((q, i) => {
      PC.set(q.id, q);
      const w = whoH(q, 28);
      return `<li><span class="pos">${i + 1}º</span><div><div class="ps">${w.name} · ${w.sub}</div><a href="#post/${q.id}" style="color:inherit;text-decoration:none"><p>${esc(briefT(q))}</p></a>${upN(q)}${q.dn ? `<em class="upn">${ic('down', 16)}${fmt(q.dn)}<span class="sr"> não gostei</span></em>` : ''}</div></li>`;
    }).join('') : `<li class="plain">${empty('Ainda sem ranking neste período', 'Os posts com mais Gostei (menos Não gostei) aparecem aqui.', 'up')}</li>`;
  } catch (e) { if (n === rkReq) L.innerHTML = `<li class="plain">${errH(e)}</li>`; }
}

// ---------- Comunidade ----------
let tu = 'online', tuReq = 0;
// Uma pessoa por cartão. pos: colocação em Destaques; pres: mostra quando foi vista.
const stuH = (u, pos = null, pres) => `<li><a class="st ${pos !== null && pos < 3 ? 'g' + (pos + 1) : ''}" href="#perfil/${u.id}" style="text-decoration:none">${pos !== null ? `<span class="n">${pos + 1}</span>` : ''}${ringAv(u, 52)}<span class="m"><b>${u.verified ? esc(u.name).replace(/\S+$/, w => `<span class="nb">${w}${badge()}</span>`) : esc(u.name)}${u.me ? ' (você)' : ''}</b><small>${ic('school', 14)}${u.faculty ? esc(u.faculty) : 'Não informada'}</small>${u.presence && pres ? `<span class="sta ${u.presence.state === 'online' ? '' : 'off'}">${seen(u)}</span>` : ''}</span>${pos !== null ? `<span class="ct">${ic('up', 16)}<b>${fmt(u.week_likes)}</b><span class="sr">gostei na semana</span></span>` : ''}</a></li>`;
async function rTurma(quiet) { // quiet: atualiza sem piscar a tela
  const n = ++tuReq; pickChip('#tuC', tu);
  const L = $('#tuL'); if (!quiet) L.innerHTML = skel('row', 5);
  try {
    const d = await api('GET', '/users?filter=' + tu); if (n !== tuReq || !ME) return;
    const you = `<div class="you">${ic(ME.show_online ? 'users' : 'eyeoff', 20)}<div>${ME.show_online ? 'Você aparece como <b>online</b> para os outros estudantes.' : 'Seu status online está <b>oculto</b>. Você também não vê quando os outros foram vistos por último.'}</div><a href="#ajustes">Mudar</a></div>`;
    L.innerHTML = (ME.show_online ? '' : you) + (d.users.length ? `<ul class="stl">${d.users.map(u => stuH(u, null, tu !== 'online')).join('')}</ul>`
      : empty(tu === 'online' ? 'Ninguém online agora' : 'Ninguém visto recentemente', d.hidden_self ? 'Ligue “Mostrar quando estou online” para ver o status dos outros.' : '', 'users')) + (ME.show_online ? you : '');
  } catch (e) { if (n === tuReq && !quiet) L.innerHTML = errH(e); }
}
// Quem está online muda o tempo todo: confere de novo a cada minuto e quando a pessoa volta ao app.
const tuLive = () => { if (ME && !document.hidden && CUR === 'turma' && $('#tuL .st') && !$('#tuL').contains(document.activeElement)) rTurma(true); };
setInterval(tuLive, 60000);

// ---------- Jogo de quiz (jogo.js) ----------
const JG = window.M_JOGO ? window.M_JOGO({ $, esc, fmt, brl, ic, av, api, go, back, sheet, close, toast, fail, skel, empty, errH, me: () => ME, cur: () => CUR, prev: () => HST[HST.length - 2], news: k => { Object.assign(NEWS, k); paintNews(); }, ping: () => ping() }) : null;

// ---------- Provas do Revalida e do Enare (revalida.js) ----------
const RVS = window.M_REVAL ? ['revalida', 'enare'].map(k => window.M_REVAL({ $, esc, ic, brl, api, go, back, sheet, close, toast, fail, skel, errH, act: (f, b) => act(f, b), cmItems, cur: () => CUR }, k)) : [];
const rvShow = (k, arg) => { const r = RVS.find(x => x.key === k); if (r) r.show(arg); };

// ---------- Giro Vital (giro.js): jogo e figurinhas do chat ----------
const GI = window.M_GIRO ? window.M_GIRO({ $, esc, ic, api, me: () => ME, cur: () => CUR, open: () => { if (location.hash !== '#giro/fase') go('giro/fase'); }, leave: () => { if (HST[HST.length - 2] === '#giro') history.back(); else go('giro', true); } }) : null;

// ---------- Plantão de Três (trinca.js) ----------
const TV = window.M_TRINCA ? window.M_TRINCA({ $, esc, ic, api, me: () => ME, cur: () => CUR }) : null;

// ---------- Ronda Vital (ronda.js) ----------
const RO = window.M_RONDA ? window.M_RONDA({ $, esc, ic, api, me: () => ME, cur: () => CUR }) : null;

// ---------- Caso da Semana (caso.js) ----------
const CS = window.M_CASO ? window.M_CASO({ $, esc, ic, api, go, toast, fail, skel, empty, errH, base: BASE, fx: () => JG && JG.fx, me: () => ME, cur: () => CUR, copy: (t, ok) => copy(t, ok), want: h => ssSet('m_want', h) }) : null;

// ---------- Estudar > Praticar ----------
function rQuizzes() { paintEst(); if (JG) JG.entry(); if (TV) TV.entry(); if (GI) GI.entry(); if (RO) RO.entry(); if (CS) CS.entry(); RVS.forEach(r => r.entry()); }
// "Meus quizzes": busca de novo tantos quantos já estavam na tela, para a lista não encolher nem perder a posição.
async function qzPages(k, min = 0) {
  const d = await api('GET', '/quizzes/' + k);
  while (d.more && d.posts.length < min) { const x = await api('GET', `/quizzes/${k}?before=${d.posts[d.posts.length - 1].id}`); d.posts.push(...x.posts); d.more = x.more; }
  return d;
}

// ---------- Buscar estudantes ----------
let bqT, bqReq = 0;
async function rBuscar() {
  const n = ++bqReq, q = $('#bq').value.trim(); const L = $('#bL');
  if (!q) { L.innerHTML = empty('Encontre estudantes', 'Busque pelo nome, @usuário ou faculdade para ver o perfil ou conversar.', 'search'); return; }
  try {
    const d = await api('GET', '/users?q=' + encodeURIComponent(q)); if (n !== bqReq || !ME) return;
    L.innerHTML = d.users.length ? `<ul class="cl">${d.users.map(u => `<li><a href="#perfil/${u.id}">${ringAv(u, 48)}<div><b>${esc(u.name)}${u.verified ? badge() : ''}</b><span>@${esc(u.username)}${u.faculty ? ' · ' + esc(u.faculty) : ''}</span></div></a></li>`).join('')}</ul>` : empty('Ninguém encontrado', 'Confira se o nome está certo.', 'search');
  } catch (e) { if (n === bqReq) L.innerHTML = errH(e); }
}

// ---------- Nova publicação ----------
// Quiz: a pessoa escreve a pergunta. As do banco só existem no jogo.
const newQz = () => ({ kind: 'abcd', opts: ['', '', '', ''], ans: null, ansVf: null, explain: '', level: '', clues: ['', '', ''], hours: 24 });
const nv = { type: 'text', file: null, preview: '', opts: ['', ''], qz: newQz(), fig: '', lost: '' }; // lost: havia foto ou arquivo no rascunho, que precisa ser escolhido de novo
const ansK = Q => Q.kind === 'vf' ? 'ansVf' : 'ans';
// Há quiz escrito e ainda não publicado? (usado por atualizar.js, porque os campos podem estar fora da tela)
window.M_DRAFT = () => { const Q = nv.qz; return !!(nv.file || nv.fig || Q.explain.trim() || [...nv.opts, ...Q.opts, ...Q.clues].some(x => x.trim())); };
// Rascunho: guardado neste aparelho a cada mudança, separado por conta. Foto e arquivo não são guardados.
let nvOf = '', nvBack = false; // conta cujo rascunho já foi lido, e se a tela abriu com um texto que já existia
const nvKey = () => 'm_rascunho_' + ME.id;
const nvText = () => { const Q = nv.qz; return [$('#txt').value, Q.explain, ...nv.opts, ...Q.opts, ...Q.clues].some(x => x.trim()); };
function paintDraft() { $('#cmpAv span').textContent = nvText() || nv.fig ? 'Continuar seu rascunho…' : 'Compartilhe algo…'; }
function saveNovo() {
  if (!ME || nvOf !== ME.id) return;
  lsSet(nvKey(), nvText() || nv.fig ? JSON.stringify({ text: $('#txt').value, type: nv.type, opts: nv.opts, qz: nv.qz, fig: nv.fig, lost: nv.file ? nv.type === 'file' ? 'file' : 'photo' : nv.lost, anon: $('#anon').checked, cm: $('#cmOk').checked, fac: $('#showFac').checked }) : null);
  paintDraft();
}
function loadNovo() {
  if (nvOf === ME.id) return; // só ao abrir o app ou entrar na conta: não passa por cima do que está sendo escrito
  nvOf = ME.id;
  let d = null; try { d = JSON.parse(lsGet(nvKey())); } catch { /* rascunho estragado: começa vazio */ }
  if (d && typeof d === 'object') {
    const str = x => typeof x === 'string' ? x : '', list = (x, min, max) => { const l = Array.isArray(x) ? x.slice(0, max).map(str) : []; while (l.length < min) l.push(''); return l; };
    const q = d.qz || {}, z = newQz(), idx = (x, n) => Number.isInteger(x) && x >= 0 && x < n ? x : null;
    $('#txt').value = str(d.text); nv.type = TY.some(t => t[0] === d.type) ? d.type : 'text'; nv.opts = list(d.opts, 2, 6); nv.fig = str(d.fig); nv.lost = ['photo', 'file'].includes(d.lost) ? d.lost : '';
    nv.qz = { kind: QK.some(k => k[0] === q.kind) ? q.kind : z.kind, opts: list(q.opts, 4, 4), ans: idx(q.ans, 4), ansVf: idx(q.ansVf, 2), explain: str(q.explain), level: Object.keys(LV).includes(q.level) ? q.level : '', clues: list(q.clues, 3, 3), hours: [1, 6, 24].includes(q.hours) ? q.hours : z.hours };
    $('#anon').checked = d.anon === true; $('#cmOk').checked = d.cm !== false; $('#showFac').checked = d.fac !== false;
  }
  paintDraft();
}
const qzTop = Q => '<div class="qz-k">' + QK.map(([k, n]) => `<button type="button" class="chip ${Q.kind === k ? 'on' : ''}" data-a="qzK" data-k="${k}" aria-pressed="${Q.kind === k}"${k === 'vf' ? ' aria-label="Verdadeiro ou falso"' : ''}>${n}</button>`).join('') + '</div>';
const qzTime = Q => `<div class="qz-n"><span class="lbl">Tempo para responder</span>${[[1, '1 hora'], [6, '6 horas'], [24, '24 horas']].map(([h, l]) => `<button type="button" class="chip ${Q.hours === h ? 'on' : ''}" data-a="qzH" data-h="${h}" aria-pressed="${Q.hours === h}">${l}</button>`).join('')}</div>`;
function qzBody(Q) {
  const an = Q[ansK(Q)], mark = i => `<button type="button" class="qz-ok ${an === i ? 'on' : ''}" data-a="qzAns" data-i="${i}" aria-pressed="${an === i}" aria-label="Marcar ${Q.kind === 'vf' ? ['Verdadeiro', 'Falso'][i] : 'a alternativa ' + ltr(i)} como certa">${ic('check', 18)}</button>`;
  let h = '';
  if (Q.kind === 'foto') h += `<label class="drop">${nv.preview ? `<img src="${nv.preview}" alt="Prévia da foto">` : ic('image', 32)}<span>${nv.preview ? 'Toque para trocar a foto' : 'Toque para escolher uma foto'}</span><small>Nunca publique foto de paciente.</small><input type="file" id="nvImg" accept="image/jpeg,image/png,image/webp,image/gif"></label>`;
  if (Q.kind === 'pistas') h += `<div class="opts">${Q.clues.map((c, i) => `<label class="fld">Pista ${i + 1}${i === 0 ? ' (a mais difícil)' : i === 2 ? ' (a mais fácil)' : ''}<input type="text" class="qzc" data-i="${i}" value="${esc(c)}" maxlength="160" autocomplete="off"></label>`).join('')}</div>`;
  h += `<div class="opts"><div class="lbl">Toque no círculo da resposta certa</div>${Q.kind === 'vf' ? ['Verdadeiro', 'Falso'].map((o, i) => `<div class="qz-e">${mark(i)}<button type="button" class="qz-v" data-a="qzAns" data-i="${i}" tabindex="-1">${o}</button></div>`).join('')
    : Q.opts.map((o, i) => `<div class="qz-e">${mark(i)}<input type="text" class="qzo" data-i="${i}" value="${esc(o)}" placeholder="Alternativa ${ltr(i)}" aria-label="Alternativa ${ltr(i)}" maxlength="80" autocomplete="off"></div>`).join('')}</div>`;
  h += `<label class="fld">Explicação (opcional)<input type="text" id="qzE" value="${esc(Q.explain)}" maxlength="500" placeholder="Aparece quando o tempo acabar" autocomplete="off"></label>
    <div class="qz-n"><span class="lbl">Nível (opcional)</span>${Object.entries(LV).map(([k, l]) => `<button type="button" class="chip ${Q.level === k ? 'on' : ''}" data-a="qzLv" data-k="${k}" aria-pressed="${Q.level === k}">${l}</button>`).join('')}</div>` + qzTime(Q);
  return h;
}
// Confere e monta o quiz para enviar. Devolve a mensagem do que falta, se faltar.
async function quizData(fd) {
  const Q = nv.qz; let o, text, z, f = null;
  const vf = Q.kind === 'vf', all = vf ? ['Verdadeiro', 'Falso'] : Q.opts.map(s => s.trim()), keep = all.map((s, i) => i).filter(i => all[i]);
  o = keep.map(i => all[i]); text = Q.kind === 'pistas' ? Q.clues.map(s => s.trim()).filter(Boolean).join('\n') : $('#txt').value.trim();
  if (Q.kind === 'foto' && !nv.file) return 'Escolha uma foto.';
  if (Q.kind === 'foto' && !text) text = 'Que estrutura é essa?';
  if (!text) return Q.kind === 'pistas' ? 'Escreva pelo menos uma pista.' : 'Escreva a pergunta.';
  if (o.length < 2) return 'Escreva pelo menos 2 alternativas.';
  const an = Q[ansK(Q)]; if (an === null || !all[an]) return 'Toque no círculo da resposta certa.';
  z = { kind: Q.kind, level: Q.level, answer: keep.indexOf(an), explain: Q.explain.trim() };
  if (Q.kind === 'foto') f = nv.file;
  z.hours = Q.hours;
  fd.set('text', text); fd.append('options', JSON.stringify(o)); fd.append('quiz', JSON.stringify(z)); if (f) fd.append('file', f);
  return '';
}
const TY = [['text', 'Texto', 'text'], ['photo', 'Foto', 'image'], ['file', 'Arquivo', 'file'], ['poll', 'Enquete', 'poll'], ['quiz', 'Quiz', 'help']];
function rNovo() {
  const fe = document.activeElement, fk = fe && fe.closest('#types, #qzK, #extra') && fe.dataset.a ? `.nv [data-a="${fe.dataset.a}"]${fe.dataset.k !== undefined ? `[data-k="${fe.dataset.k}"]` : fe.dataset.i !== undefined ? `[data-i="${fe.dataset.i}"]` : ''}` : '';
  $('#types').innerHTML = TY.map(t => `<button type="button" class="${nv.type === t[0] ? 'on' : ''}" data-a="ty" data-k="${t[0]}" aria-pressed="${nv.type === t[0]}">${ic(t[2])}${t[1]}</button>`).join('');
  const Q = nv.type === 'quiz' ? nv.qz : null;
  $('#txtL').textContent = nv.type === 'poll' ? 'Pergunta da enquete' : Q ? (Q.kind === 'vf' ? 'Afirmação' : 'Pergunta') : 'Texto';
  $('#txt').placeholder = !Q ? 'Escreva aqui…' : Q.kind === 'vf' ? 'Ex.: O baço fica do lado esquerdo.' : Q.kind === 'foto' ? 'Que estrutura é essa?' : 'Ex.: Qual nervo inerva o diafragma?';
  $('#txt').parentElement.hidden = !!Q && Q.kind === 'pistas';
  $('#prev').parentElement.hidden = !!Q;
  $('#qzK').hidden = !Q; $('#qzK').innerHTML = Q ? qzTop(Q) : '';
  let x = '';
  if (nv.type === 'photo') x = `<label class="drop">${nv.preview ? `<img src="${nv.preview}" alt="Prévia da foto">` : ic('image', 32)}<span>${nv.preview ? 'Toque para trocar a foto' : 'Toque para escolher uma foto'}</span><input type="file" id="nvImg" accept="image/jpeg,image/png,image/webp,image/gif"></label>`;
  if (nv.type === 'file') x = `<label class="drop">${nv.file ? fileH({ name: nv.file.name, size: nv.file.size }, false) : ic('file', 32)}<span>${nv.file ? 'Toque para trocar o arquivo' : `PDF, Word, PowerPoint ou Excel, até ${CFG.maxFileMb} MB`}</span><input type="file" id="nvFile" accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt"></label>`;
  if (nv.type === 'poll') x = `<div class="opts">${nv.opts.map((o, i) => `<label class="fld">Opção ${i + 1}<input type="text" class="opt" data-i="${i}" value="${esc(o)}" placeholder="Escreva a opção" maxlength="80"></label>`).join('')}${nv.opts.length < 6 ? '<button type="button" class="btn gh" data-a="addopt">Adicionar opção</button>' : ''}</div>`;
  if (Q) x = `<div class="qz-f">${qzBody(Q)}</div>`;
  if (!Q && GI) x += nv.fig ? `<div class="nfig">${GI.chat(nv.fig)}<button type="button" class="btn gh sm" data-a="nvFig">Trocar</button><button type="button" class="btn gh sm" data-a="nvFigX">Tirar</button></div>` : `<button type="button" class="btn gh w" data-a="nvFig">${ic('smile')}Adicionar figurinha</button>`;
  $('#extra').innerHTML = x;
  if (fk) { const f = document.querySelector(fk); if (f) f.focus({ preventScroll: true }); } // o teclado continua de onde estava
  $('#facS').textContent = ME.faculty ? `Aparece “Anônimo · ${ME.faculty}”.` : 'Você não informou faculdade no perfil.';
  $('#nvR').hidden = !nvBack; $('#nvRt').textContent = 'Seu rascunho está aqui.' + (nv.lost ? nv.lost === 'file' ? ' Escolha o arquivo de novo.' : ' Escolha a foto de novo.' : '');
  rPrev(); saveNovo();
}
function rPrev() {
  const an = $('#anon').checked, sf = $('#showFac').checked;
  $('#facRow').hidden = !an || !ME.faculty;
  $('#cmS').textContent = nv.type === 'quiz' && $('#cmOk').checked ? 'Abrem sozinhos quando o quiz terminar, para ninguém dar spoiler.' : $('#cmOk').checked ? 'Comentários abertos. Você pode travar depois.' : (an ? 'Anônimo: comentários desligados por padrão.' : 'Comentários travados.');
  $('#anonNote').hidden = !an;
  const w = whoH(an ? { anon: 1, anon_faculty: sf ? ME.faculty : '' } : { author: ME });
  $('#prev').innerHTML = `<div class="ph">${w.img}<div class="pm"><div class="pn">${w.name}</div><div class="ps">${w.sub} · agora</div></div></div>`;
}
function resetNovo() { $('#txt').value = ''; nv.type = 'text'; nv.file = null; nv.preview = ''; nv.opts = ['', '']; nv.qz = newQz(); nv.fig = nv.lost = ''; nvBack = false; $('#anon').checked = false; $('#cmOk').checked = true; $('#showFac').checked = true; }
async function publish() {
  const fd = new FormData();
  const tx = $('#txt').value.trim();
  fd.append('type', nv.type); fd.append('text', nv.fig && nv.type !== 'quiz' ? (tx ? tx + '\n' : '') + nv.fig : tx);
  fd.append('anon', $('#anon').checked ? '1' : '0'); fd.append('show_faculty', $('#showFac').checked ? '1' : '0');
  fd.append('comments_open', $('#cmOk').checked ? '1' : '0');
  if (nv.type === 'poll') fd.append('options', JSON.stringify(nv.opts.map(s => s.trim()).filter(Boolean)));
  if ((nv.type === 'photo' || nv.type === 'file') && nv.file) fd.append('file', nv.file);
  const b = $('#pubB'); if (b.disabled) return; b.disabled = true; b.textContent = 'Enviando…';
  const box = document.querySelector('.nv'), quiz = nv.type === 'quiz', an = $('#anon').checked;
  box.inert = true; // nada muda na tela até o envio terminar
  try {
    if (quiz) { const miss = await quizData(fd); if (miss) { toast(miss); return; } }
    await api('POST', '/posts', fd);
    resetNovo(); saveNovo();
    feedLoaded = false; SCRL.delete('#feed'); go('feed'); toast(an ? 'Publicado como anônimo' : 'Publicado');
  } catch (e) { fail(e); } finally { box.inert = false; b.disabled = false; b.textContent = 'Publicar'; }
}

// ---------- Chat ----------
let convs = [], convsLoaded = false;
// quiet: só atualiza a lista ao lado da conversa aberta (computador), sem avisar se falhar
async function rChats(quiet) {
  if (!quiet) rOnlineStrip();
  const L = $('#chatL'); if (!convsLoaded) L.innerHTML = skel('row', 5);
  try { convs = await api('GET', '/conversations'); convsLoaded = true; drawChats(); } catch (e) { if (quiet) return; if (convsLoaded) fail(e); else L.innerHTML = `<li>${errH(e)}</li>`; }
}
function drawChats() {
  const plain = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(), q = plain($('#cs').value || '').trim().split(/\s+/);
  const l = convs.filter(c => { const t = plain(c.other.name + ' ' + (c.listing ? c.listing.title : '')); return q.every(w => t.includes(w)); });
  $('#chatL').innerHTML = l.length ? l.map(c => `<li><a href="#conversa/${c.id}" class="${c.unread ? 'unr' : ''} ${location.hash === '#conversa/' + c.id ? 'cur' : ''}">${c.other.anon ? anonAv(52) : ringAv(c.other, 52)}<div><b>${esc(c.other.name)}${c.other.verified ? badge() : ''}${c.listing ? `<span class="pill">${ic('bag', 12)}${c.anon_me ? 'Você como anônimo' : 'Pedido'}</span>` : ''}</b><span>${c.timer ? ic('timer', 14) : ''}<i>${esc(c.last)}</i></span></div><em>${rel(c.last_at)}${c.unread ? `<span class="un">${c.unread}</span>` : c.orders && c.orders.length ? `<span class="un o">${ic('bag', 12)}</span>` : ''}</em></a></li>`).join('')
    : `<li>${convs.length ? empty('Nenhuma conversa encontrada', '', 'search') : empty('Nenhuma conversa ainda', 'Toque no lápis acima ou no perfil de alguém para começar.', 'chat', '<a class="btn sm" href="#buscar">Buscar estudantes</a>')}</li>`;
}

let cv = null, cvLast = 0, cvPoll = null, cvDay = '';
let figTo = ''; // figurinha escolhida na coleção, esperando a pessoa abrir a conversa
let cvReq = 0; // muda ao entrar ou sair de uma conversa: carga antiga não desenha mais nada
const DRF = new Map(); let cinOf = ''; // texto não enviado de cada conversa, e de qual delas é o que está no campo
const TIMERS = [[0, 'Desligado'], [3600, '1 hora'], [86400, '24 horas'], [604800, '7 dias']];
const tLabel = s => (TIMERS.find(t => t[0] === s) || [0, 'Desligado'])[1];
const atBottom = () => innerHeight + scrollY >= document.documentElement.scrollHeight - 120;
let cvEnd = false; // a pessoa está no fim da conversa: a foto que termina de carregar não empurra a última mensagem para fora da tela
const toBottom = () => { cvEnd = true; requestAnimationFrame(() => scrollTo(0, document.documentElement.scrollHeight)); };
addEventListener('scroll', () => { if (CUR === 'conversa') cvEnd = atBottom(); }, { passive: true });
$('#msgs').addEventListener('load', () => { if (CUR === 'conversa' && cvEnd) toBottom(); }, true); // "load" de imagem não sobe: precisa da captura
async function rConv(id) {
  stopConv(); cv = null;
  const n = cvReq;
  if (cinOf !== id) { DRF.set(cinOf, $('#cin').value); $('#cin').value = DRF.get(id) || ''; cinOf = id; }
  $('#msgs').innerHTML = '<span class="ldr"></span>'; $('#cvH').innerHTML = ''; $('#cvO').innerHTML = ''; $('#tmrB').hidden = true; $('#cbar').hidden = false;
  try {
    const c = await api('GET', '/conversations/' + id);
    if (n !== cvReq) return;
    cv = c; drawConvHead(); trayClear(t => t === 'c' + id);
    $('#msgs').innerHTML = ''; cvLast = 0; cvDay = '';
    await pollConv(true);
    if (n !== cvReq) return;
    if (figTo) { const f = figTo; figTo = ''; $('#toast').hidden = true; sheet(`<div class="gi-0">${GI.chat(f)}</div><button class="btn w" data-a="figSend" data-v="${esc(f)}">Enviar para ${esc(c.other.name.split(' ')[0])}</button><button class="btn gh w" data-a="closeSheet">Cancelar</button>`); }
    VFAIL.forEach((f, tid) => { if (f.conv === cv.id) { $('#msgs').insertAdjacentHTML('beforeend', vFailH(tid, f.file)); toBottom(); } });
    cvPoll = setInterval(() => pollConv(false), 3000);
  } catch (e) { if (n !== cvReq) return; $('#cbar').hidden = true; $('#msgs').innerHTML = !/não encontrad/.test(e.message) ? errH(e) : empty('Conversa indisponível', esc(e.message), 'chat', '<a class="btn gh sm" href="#chat">Ver conversas</a>'); }
}
function drawConvHead() {
  const u = cv.other, sn = u.anon ? '' : seen(u).replace('Online agora', 'online');
  const sub = u.anon ? (cv.listing ? cv.listing.title : 'Materiais de estudo') : sn || u.faculty || '';
  $('#cvH').innerHTML = (u.anon ? anonAv(40) : `<a href="#perfil/${u.id}" aria-label="Perfil de ${esc(u.name)}">${av(u, 40)}</a>`) + `<div><b>${esc(u.name)}${u.verified ? badge() : ''}</b><small>${esc(sub)}</small></div>`;
  $('#cvO').innerHTML = (cv.anon_me ? `<div class="obn">${ic('eyeoff', 16)}Nesta conversa você aparece como <b>Vendedor anônimo</b>${cv.listing ? ` (${esc(cv.listing.title)})` : ''}.</div>` : '') + (cv.orders || []).map(orderBar).join('');
}
// Pedido em aberto, preso no topo da conversa: o vendedor libera, o comprador acompanha.
function orderBar(o) {
  const sv = o.listing.service, sell = o.role === 'seller';
  return `<div class="ob"><a class="ob-t" href="#material/${o.listing.id}">${coverH(o.listing, 'sm')}<div><b>${esc(o.listing.title)}</b><small>${brl(o.price)} · ${sell ? 'Pedido de ' + esc(o.buyer.name.split(' ')[0]) : sv ? 'Aguardando a confirmação da monitoria' : 'Aguardando o vendedor liberar o acesso'}</small></div></a><div class="ob-b">${sell
    ? `<button class="btn sm" data-a="oRel" data-id="${o.id}" data-sv="${sv ? 1 : ''}">${ic('check', 16)}${sv ? 'Confirmar monitoria' : 'Liberar acesso'}</button><button class="btn gh sm" data-a="oAct" data-k="refuse" data-id="${o.id}">Recusar</button>`
    : `<button class="btn gh sm" data-a="oAct" data-k="cancel" data-id="${o.id}">Cancelar pedido</button>`}</div></div>`;
}
async function refreshConv() { if (!cv) return; try { const c = await api('GET', '/conversations/' + cv.id); if (cv && cv.id === c.id) { cv = c; drawConvHead(); } } catch { /* tenta no próximo ciclo */ } }
function stopConv() { cvReq++; vEnd(false); vStop(); if (cvPoll) clearInterval(cvPoll); cvPoll = null; }
const dayOf = ts => { const d = new Date(ts), t = new Date(), y = new Date(Date.now() - 86400000); return d.toDateString() === t.toDateString() ? 'Hoje' : d.toDateString() === y.toDateString() ? 'Ontem' : d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'long' }); };
function msgsH(list) {
  return list.map(m => { const d = dayOf(m.created_at); let h = ''; if (d !== cvDay) { cvDay = d; h = `<div class="day">${d}</div>`; } return h + msgH(m); }).join('');
}
// Só esta função põe mensagens reais na tela, sempre na ordem do banco. Assim, a que chega
// enquanto a pessoa está enviando a dela não é pulada.
async function pollConv(first) {
  if (!cv || document.hidden && !first) return;
  const n = cvReq, id = cv.id, box = $('#msgs');
  try {
    for (let more = true; more;) { // vêm no máximo 300 por vez: busca até chegar nas últimas
      const after = cvLast, sent = [...box.querySelectorAll('.pend[data-sent]')];
      const d = await api('GET', `/conversations/${id}/messages?after=${after}`);
      if (n !== cvReq || !cv) return;
      cv.timer = d.timer; const tb = $('#tmrB'); tb.hidden = false; tb.innerHTML = ic('timer', d.timer ? 16 : 20) + (d.timer ? tLabel(d.timer) : ''); tb.classList.toggle('off', !d.timer); tb.setAttribute('aria-label', 'Mensagens temporárias: ' + tLabel(d.timer));
      const vis = new Set(d.visible);
      box.querySelectorAll('[data-m]').forEach(el => { if (+el.dataset.m <= after && !vis.has(+el.dataset.m)) el.remove(); }); // maior que "after": outra consulta trouxe depois
      const fresh = d.messages.filter(m => m.id > cvLast), stick = first || atBottom();
      more = d.messages.length >= 300;
      if (fresh.length) {
        const h = msgsH(fresh), p = box.querySelector('.pend');
        if (p) p.insertAdjacentHTML('beforebegin', h); else box.insertAdjacentHTML('beforeend', h);
        cvLast = fresh[fresh.length - 1].id;
        const st = $('#msgs .start'); if (st) st.remove();
        if (!first && fresh.some(m => m.kind === 'sys')) refreshConv();
      } else if (!box.children.length) box.innerHTML = `<div class="sys start">${ic('lock', 16)}Início da conversa. Diga oi!</div>`;
      sent.forEach(el => { if (!more || +el.dataset.sent <= cvLast) el.remove(); }); // a de verdade já está na tela
      if (fresh.length && stick) toBottom();
      if (WIDE.matches && (first || fresh.length)) rChats(true);
    }
    if (first) ping();
  } catch { /* tenta de novo no próximo ciclo */ }
}
function msgH(m) {
  if (m.kind === 'sys') return `<div class="sys" data-m="${m.id}">${ic(/pedido|acesso|monitoria|anúncio/i.test(m.text) ? 'bag' : 'timer', 16)}<span>${esc(m.text)}</span></div>`;
  let c = '';
  if (m.file && m.file.image) c = `<button class="zoom" data-a="zoom" data-src="${esc(m.file.url)}" aria-label="Ampliar foto"><img src="${esc(m.file.url)}" alt="Foto enviada" loading="lazy"></button>`;
  else if (m.file) { const s = vLen(m.file); c = s == null ? fileH(m.file) : voiceH(m, s); }
  const fig = !m.file && GI ? GI.chat(m.text) : ''; // figurinha do Giro Vital
  if (fig) c = fig; else if (m.text) c += `<span class="mx">${esc(m.text)}</span>`;
  return `<div class="msg ${m.mine ? 'me' : ''}${fig ? ' fg' : ''}" data-m="${m.id}"${m.mine ? ` data-a="mMenu" data-id="${m.id}" tabindex="0" role="button" aria-label="Opções da mensagem"` : ''}>${c}<span class="mt">${m.timer ? ic('timer', 12) : ''}${hhmm(m.created_at)}</span></div>`;
}
let tmpN = 0;
async function sendMsg(text, file) { // áudio gravado também passa por aqui
  if (!cv) return;
  const id = cv.id, tid = 'tmp' + (++tmpN), who = ME.id;
  const vs = file ? vLen(file) : null; // duração, se for áudio
  const fd = new FormData(); fd.append('text', text || ''); if (file) fd.append('file', file);
  // Aparece na hora, com aparência de "enviando", e é trocada pela mensagem real.
  const st = $('#msgs .start'); if (st) st.remove();
  const fig = !file && GI ? GI.chat(text) : '';
  $('#msgs').insertAdjacentHTML('beforeend', `<div class="msg me pend${fig ? ' fg' : ''}" id="${tid}">${vs != null ? `<span class="mx">${ic('mic', 16)} Áudio de ${mmss(vs)}</span>` : file ? `<span class="mx">${ic(file.type.startsWith('image/') ? 'image' : 'file', 16)} Enviando ${esc(file.name)}…</span>` : fig || `<span class="mx">${esc(text)}</span>`}<span class="mt">enviando…</span></div>`);
  toBottom();
  try {
    const m = await api('POST', `/conversations/${id}/messages`, fd);
    const el = document.getElementById(tid); if (el) el.dataset.sent = m.id; if (cv && cv.id === id) pollConv(false); // sai quando a consulta trouxer a de verdade
  } catch (e) {
    const el = document.getElementById(tid);
    if (vs != null && ME && ME.id === who) { VFAIL.set(tid, { conv: id, file }); if (el) el.outerHTML = vFailH(tid, file); else if (cv && cv.id === id) $('#msgs').insertAdjacentHTML('beforeend', vFailH(tid, file)); } else if (el) el.remove();
    if (text && ME && ME.id === who) { // volta para o campo daquela conversa, na frente do que já foi digitado depois
      const k = String(id), here = cinOf === k, old = here ? $('#cin').value : DRF.get(k) || '', t = old ? text + ' ' + old : text;
      if (here) $('#cin').value = t; else DRF.set(k, t);
    }
    fail(e);
  }
}
// ---------- Áudio no chat ----------
// Segurar o microfone grava, soltar envia, arrastar para o lado cancela. A duração vai no nome do arquivo
// (audio-12.m4a = 12 segundos), para aparecer na conversa sem baixar o áudio.
const VMAX = 300, VMIN = 700, VEXT = { 'audio/mp4': 'm4a', 'audio/webm': 'webm', 'audio/ogg': 'ogg' }; // máximo em segundos, mínimo em ms
const vCan = !!(window.MediaRecorder && navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
// AAC em MP4 primeiro: é o que toca também nos iPhones mais antigos.
const vType = () => ['audio/mp4;codecs=mp4a.40.2', 'audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'].find(t => MediaRecorder.isTypeSupported(t)) || '';
const vLen = f => { const m = /^audio\//.test(f.mime || f.type || '') && /^audio-(\d+)\.\w+$/.exec(f.name || ''); return m ? +m[1] : null; };
const mmss = s => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
let vr = null; // gravação em andamento
async function vStart(hands) {
  if (vr) return;
  if (!cv) { toast('Espere a conversa carregar.'); return; }
  const v = vr = { hands, conv: cv.id, up: false, off: false, ms: 0 };
  vStop();
  const t0 = Date.now();
  let known = false; // o celular já tinha liberado o microfone antes deste toque
  try {
    try { known = (await navigator.permissions.query({ name: 'microphone' })).state === 'granted'; } catch { /* navegador antigo */ }
    v.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch (e) {
    if (vr === v) vr = null;
    if (!v.off) toast(e.name === 'NotAllowedError' || e.name === 'SecurityError' ? 'Microfone bloqueado. Libere o microfone para este site nas permissões do navegador.' : e.name === 'NotFoundError' ? 'Nenhum microfone encontrado.' : 'Não foi possível usar o microfone. Feche outros apps que estejam usando e tente de novo.');
    return;
  }
  const asked = !known && Date.now() - t0 > 800; // respondeu à pergunta de permissão: o dedo já não está no botão
  if (v.off || v.up || asked && !hands) {
    vFree(v); if (!v.off) toast(asked ? 'Microfone liberado. Agora segure para gravar.' : 'Segure para gravar e solte para enviar.');
    return;
  }
  try {
    const type = vType(), o = { audioBitsPerSecond: /mp4a/.test(type) ? 96000 : 32000 }; if (type) o.mimeType = type;
    const r = v.rec = new MediaRecorder(v.stream, o), parts = [];
    r.ondataavailable = e => { if (e.data.size) parts.push(e.data); };
    r.onerror = () => vEnd(false, 'A gravação foi interrompida.');
    r.onstop = () => {
      vFree(v); if (!v.send || !cv || cv.id !== v.conv) return;
      const mime = (r.mimeType || type).split(';')[0], ext = VEXT[mime], b = new Blob(parts, { type: mime });
      if (!ext || !b.size) { toast('Não foi possível gravar o áudio neste navegador.'); return; }
      sendMsg('', new File([b], `audio-${Math.max(1, Math.round(v.ms / 1000))}.${ext}`, { type: mime }));
    };
    v.stream.getAudioTracks()[0].onended = () => vEnd(false, 'A gravação foi interrompida.'); // ligação, fone desconectado
    r.start(); v.t = Date.now();
  } catch { vFree(v); toast('Não foi possível gravar o áudio neste navegador.'); return; }
  if (navigator.vibrate) navigator.vibrate(15);
  $('#vrec').hidden = false; $('#vrec').classList.toggle('hands', !!hands); $('#micB').classList.add('on'); $('#micB').setAttribute('aria-label', 'Enviar áudio');
  $('#vrecH').textContent = hands ? 'Esc cancela' : '‹ Arraste para cancelar';
  const tick = () => { const s = (Date.now() - v.t) / 1000; $('#vrecT').textContent = mmss(s); if (s >= VMAX) { vEnd(true); toast('O áudio chegou ao limite de 5 minutos.'); } };
  tick(); v.iv = setInterval(tick, 200);
}
function vFree(v) {
  clearInterval(v.iv); if (v.stream) v.stream.getTracks().forEach(t => { t.onended = null; t.stop(); }); // apaga a luz do microfone
  if (vr === v) vr = null;
  $('#vrec').hidden = true; $('#vrec').style.removeProperty('--dx'); $('#micB').classList.remove('on'); $('#micB').setAttribute('aria-label', MICL);
}
function vEnd(send, msg) {
  const v = vr; if (!v) return;
  if (!v.rec) { if (send) v.up = true; else v.off = true; if (msg) toast(msg); return; } // ainda abrindo o microfone
  if (v.done) return; v.done = true;
  v.ms = Date.now() - v.t; v.send = send && v.ms >= VMIN;
  if (send && !v.send) toast('Segure para gravar e solte para enviar.'); else if (msg) toast(msg);
  if (v.rec.state !== 'inactive') v.rec.stop(); else vFree(v);
}
const MICL = 'Gravar áudio: segure para falar e solte para enviar';
{
  const b = $('#micB'); let x0 = 0;
  if (vCan) { b.hidden = false; $('#cbar').classList.add('vo'); }
  b.addEventListener('pointerdown', e => { if (e.button || vr) return; x0 = e.clientX; try { b.setPointerCapture(e.pointerId); } catch { /* segue sem captura */ } vStart(false); });
  b.addEventListener('pointermove', e => {
    if (!vr || vr.hands || vr.done) return; const dx = Math.min(0, e.clientX - x0);
    $('#vrec').style.setProperty('--dx', Math.max(dx, -110) + 'px'); if (dx < -110) vEnd(false, 'Áudio cancelado');
  });
  b.addEventListener('pointerup', () => { if (vr && !vr.hands) vEnd(true); });
  b.addEventListener('pointercancel', () => { if (vr && !vr.hands) vEnd(false, vr.rec ? 'A gravação foi interrompida.' : ''); });
  b.addEventListener('contextmenu', e => e.preventDefault()); // segurar não abre o menu do celular
  b.addEventListener('click', e => { if (e.detail) return; if (!vr) vStart(true); else if (vr.hands) vEnd(true); }); // teclado e leitor de tela: um toque começa, outro envia
  addEventListener('keydown', e => { if (e.key === 'Escape' && vr) vEnd(false, 'Áudio cancelado'); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && vr && vr.rec) vEnd(false, 'A gravação foi interrompida.'); });
}
// Áudio que não foi enviado (internet caiu) fica na conversa, com "tentar de novo", até sair do app.
const VFAIL = new Map(); // id provisório -> { conv, file }
const vFailH = (tid, f) => `<div class="msg me pend vf" id="${tid}"><button data-a="vRetry" data-id="${tid}">${ic('refresh', 20)}<span><b>Áudio de ${mmss(vLen(f))} não enviado</b><small>Tentar de novo</small></span></button><button class="vx" data-a="vDrop" data-id="${tid}" aria-label="Descartar áudio">${ic('x', 18)}</button></div>`;

// Tocar: um áudio por vez.
const VA = new Audio(), VSP = [1, 1.5, 2]; let vaId = 0, vaTry = false, vaSp = 1;
const vEl = () => vaId ? document.querySelector(`#msgs [data-v="${vaId}"]`) : null;
const voiceH = (m, s) => `<div class="vm" data-v="${m.id}" data-src="${esc(m.file.url || '')}" data-s="${s}"><button class="vp" data-a="vPlay" data-id="${m.id}" aria-label="Ouvir áudio de ${mmss(s)}">${ic('playf', 22)}</button><input type="range" data-a="vNo" min="0" max="${s}" step="0.1" value="0" aria-label="Posição do áudio"><button class="vs" data-a="vSpeed" hidden aria-label="Velocidade">1x</button><em>${mmss(s)}</em></div>`;
function vPaint() {
  const el = vEl(); if (!el) { if (vaId) vStop(); return; } // a mensagem sumiu (apagada ou temporária)
  const s = +el.dataset.s, on = !VA.paused, r = el.querySelector('input'), p = el.querySelector('.vp'), t = Math.min(VA.currentTime, s);
  if (p.dataset.on !== String(on)) { p.dataset.on = on; p.innerHTML = ic(on ? 'pausef' : 'playf', 22); p.setAttribute('aria-label', on ? 'Pausar áudio' : 'Ouvir áudio de ' + mmss(s)); }
  r.value = t; r.style.setProperty('--p', (s ? t / s * 100 : 0) + '%'); r.setAttribute('aria-valuetext', mmss(t));
  el.querySelector('em').textContent = mmss(t || s);
  const sp = el.querySelector('.vs'); sp.hidden = false; sp.textContent = String(vaSp).replace('.', ',') + 'x';
}
function vStop() {
  const el = vEl(); vaId = 0; VA.pause();
  if (el) { const p = el.querySelector('.vp'), r = el.querySelector('input'); p.innerHTML = ic('playf', 22); p.dataset.on = 'false'; p.setAttribute('aria-label', 'Ouvir áudio de ' + mmss(+el.dataset.s)); r.value = 0; r.style.setProperty('--p', '0%'); el.querySelector('em').textContent = mmss(+el.dataset.s); el.querySelector('.vs').hidden = true; }
}
const vGo = () => { VA.defaultPlaybackRate = VA.playbackRate = vaSp; VA.play().catch(() => { /* o aviso sai no evento "error" */ }); };
function vPlay(id) {
  if (vr) return;
  if (vaId === id) { if (VA.paused) vGo(); else VA.pause(); return; }
  vStop(); vaId = id; vaTry = false; const el = vEl(), at = +el.querySelector('input').value;
  VA.src = el.dataset.src; if (at) VA.currentTime = at; vGo();
}
['play', 'pause', 'timeupdate'].forEach(k => VA.addEventListener(k, vPaint));
VA.addEventListener('ended', vStop);
VA.addEventListener('error', async () => {
  const id = vaId, c = cv; if (!id) return;
  const bad = () => { if (vaId === id) { vStop(); toast(navigator.onLine === false ? 'Sem internet para ouvir o áudio.' : 'Não foi possível tocar este áudio.'); } };
  if (vaTry || !c) { bad(); return; }
  vaTry = true; // o endereço do arquivo vale por 1 hora: pede outro e tenta mais uma vez
  try {
    const d = await api('GET', `/conversations/${c.id}/messages?after=${id - 1}`), m = d.messages.find(x => x.id === id), el = vEl();
    if (vaId !== id || !el) return; if (!m || !m.file.url) { bad(); return; }
    el.dataset.src = VA.src = m.file.url; vGo();
  } catch { bad(); }
});
$('#msgs').addEventListener('input', e => {
  const el = e.target.closest('.vm'); if (!el) return; const t = +e.target.value;
  e.target.style.setProperty('--p', t / (+el.dataset.s || 1) * 100 + '%'); if (+el.dataset.v === vaId) VA.currentTime = t; else el.querySelector('em').textContent = mmss(t);
});

async function openChatWith(userId) {
  try { const r = await api('POST', '/conversations', { user_id: userId }); go('conversa/' + r.id); } catch (e) { fail(e); }
}

// ---------- Perfil ----------
// Meus quizzes: os que a pessoa respondeu ou publicou, com o resultado de cada um.
const myQzRow = q => {
  PC.set(q.id, keepQz(q)); const Z = q.quiz, ok = Z.options.find(o => o.correct), hit = ok && ok.id === Z.my_vote;
  const st = q.mine ? ['', `Seu quiz${q.anon ? ' anônimo' : ''} · ${Z.ended ? 'encerrado' : `termina em <span data-until="${Z.until}">${leftT(Z)}</span>`} · ${Z.total === 1 ? '1 resposta' : fmt(Z.total || 0) + ' respostas'}`]
    : !Z.ended ? ['', `Respondido · resultado em <span data-until="${Z.until}">${leftT(Z)}</span>`] : hit ? ['ok', 'Você acertou'] : ['no', `Você errou. A certa é ${esc(ok ? ok.label : '')}`];
  return `<a class="mq" data-mq="${q.id}" href="#post/${q.id}"><span class="mq-i ${st[0]}">${ic(st[0] === 'ok' ? 'check' : st[0] === 'no' ? 'x' : q.mine ? 'help' : 'timer', 20)}</span><span><b>${esc(brief(q))}</b><small class="${st[0]}">${st[1]}</small></span></a>`;
};
let mqLast = 0;
const mqList = d => { if (d.posts.length) mqLast = d.posts[d.posts.length - 1].id; return d.posts.map(myQzRow).join('') + (d.more ? '<button class="btn gh sm more" data-a="qzMore">Carregar mais</button>' : ''); };
const myQzH = d => `<div id="mqW">${myQzIn(d)}</div>`;
const myQzIn = d => `<div class="gnote">${ic('lock', 16)}Só você vê esta lista.</div>${d.answered ? `<div class="mq-s">Você acertou <b>${fmt(d.hits)} de ${fmt(d.answered)}</b> ${d.answered === 1 ? 'quiz encerrado' : 'quizzes encerrados'}</div>` : ''}`
  + (d.posts.length ? `<div class="mqs">${mqList(d)}</div>` : empty('Nenhum quiz ainda', 'Os quizzes que você responder ou publicar aparecem aqui com o resultado.', 'help', '<a class="btn sm" href="#feed">Ir para o Início</a>'));
async function myQzMore(b) {
  if (b.disabled) return; b.disabled = true; b.textContent = 'Carregando…';
  try { const d = await api('GET', '/quizzes/mine?before=' + mqLast); if (b.isConnected) b.outerHTML = mqList(d); } catch (e) { fail(e); b.disabled = false; b.textContent = 'Carregar mais'; }
}
const PF_TB = ['linear-gradient(140deg,#efe4ff,#ffd9ea)', 'linear-gradient(140deg,#ffe3f0,#fff)', 'linear-gradient(140deg,#dcd0ff,#f6efff)', 'linear-gradient(140deg,#ffd2e6,#ead9ff)'];
const PF_IK = { file: 'file', poll: 'poll', text: 'text', photo: 'image', quiz: 'help' };
const tileH = (q, i) => { PC.set(q.id, q); return q.hidden ? `<a class="tile" href="#post/${q.id}" style="background:var(--lil)">${ic('eyeoff', 20)}<span>Ocultada</span></a>`
  : q.type === 'photo' && q.file ? `<a class="tile ph" href="#post/${q.id}"><img src="${esc(q.file.url)}" alt="" loading="lazy"></a>`
    : `<a class="tile" href="#post/${q.id}" style="background:${PF_TB[i % 4]}">${ic(PF_IK[q.type], 20)}<span>${esc(brief(q) || (q.file ? q.file.name : ''))}</span></a>`; };
// Perfil com muitas publicações: o resto vem em páginas de 60.
const pfPage = (id, before) => api('GET', `/users/${id}/posts?anon=${pfTab === 'a' ? 1 : 0}&before=${before}`);
let pfEnd = 0; // última publicação já mostrada
const pfMoreH = more => more ? '<button class="btn gh sm more" data-a="pfMore">Carregar mais</button>' : '';
async function pfMore(b) {
  if (b.disabled) return; b.disabled = true; b.textContent = 'Carregando…'; const n = pfReq;
  try {
    const l = await pfPage(pfUser.id, pfEnd); if (n !== pfReq || !b.isConnected) return;
    const g = $('#pfC .grid'), at = g.children.length; if (l.length) pfEnd = l[l.length - 1].id;
    g.insertAdjacentHTML('beforeend', l.map((q, i) => tileH(q, at + i)).join('')); b.outerHTML = pfMoreH(l.length >= 60); autoMore();
  } catch (e) { if (n === pfReq) fail(e); b.disabled = false; b.textContent = 'Carregar mais'; }
}
let pfReq = 0; // só a última carga do perfil pode desenhar a tela
let pfTab = 'g', pfUser = null, pfLast = '';
async function rProf(id) {
  const own = !id || id === String(ME.id);
  const C = $('#pfC'), key = own ? 'me' : id; if (C.dataset.u !== key) { C.innerHTML = '<div class="pf">' + skel('row', 1) + '</div>' + skel('post', 1); C.dataset.u = ''; }
  $('#pfTop').innerHTML = own
    ? `<h2 style="font:700 20px Inter,sans-serif">${esc(ME.username)}</h2><a class="ib" href="#novo" aria-label="Nova publicação">${ic('plusq')}</a><a class="ib" href="#ajustes" aria-label="Menu e configurações">${ic('menu')}</a>`
    : `<button class="ib" data-a="back" aria-label="Voltar">${ic('back')}</button><h2 style="font:700 20px Inter,sans-serif" id="pfUn"></h2><button class="ib" data-a="share" aria-label="Compartilhar perfil">${ic('share')}</button>`;
  if (!own && pfLast !== id) pfTab = 'g';
  if (!own && 'saq'.includes(pfTab)) pfTab = 'g';
  pfLast = own ? 'me' : id;
  const req = ++pfReq;
  try {
    const d = await api('GET', '/users/' + (own ? ME.id : id));
    if (req !== pfReq) return;
    pfUser = d.user;
    if (!own) $('#pfUn').textContent = d.user.username;
    let list = d.posts;
    if (own && pfTab === 'a') list = await api('GET', '/me/anon-posts');
    if (own && pfTab === 's') list = await api('GET', '/me/saved');
    let more = pfTab === 'g' ? list.length >= 60 : pfTab === 'a' && list.length >= 100;
    const had = C.dataset.t === key + pfTab ? C.querySelectorAll('.tile').length : 0; // ao voltar para o perfil, a lista continua do tamanho que estava
    while (more && list.length < had && req === pfReq) { const l = await pfPage(d.user.id, list[list.length - 1].id); list = list.concat(l); more = l.length >= 60; }
    const mq = own && pfTab === 'q' ? await qzPages('mine', C.querySelectorAll('[data-mq]').length) : null;
    if (req !== pfReq || location.hash.slice(1).split('/')[0] !== 'perfil') return; // trocou de aba, de pessoa ou de tela
    const sr = d.seller_rating || { count: 0 }, mats = d.listings || [];
    const u = d.user;
    const tiles = list.map(tileH).join('');
    C.innerHTML = `<div class="pf"><div class="pf-h"><div class="pf-av">${av(u, 86)}${own ? `<button data-a="avMenu" aria-label="Trocar foto">${ic('camera', 16)}</button>` : ''}</div><div class="stats"><div><b>${fmt(d.stats.posts)}</b><span>${d.stats.posts === 1 ? 'publicação' : 'publicações'}</span></div><div><b>${fmt(d.stats.likes)}</b><span>gostei recebidos</span></div><div><b>${d.stats.rank ? d.stats.rank + 'º' : '–'}</b><span>no ranking da semana</span></div></div></div>
      <h3>${esc(u.name)}${u.verified ? badge() : ''}</h3>${u.faculty || u.semester ? `<div class="fac">${ic('school', 16)}${esc([u.faculty, u.semester].filter(Boolean).join(' · '))}</div>` : ''}${u.bio ? `<p>${esc(u.bio)}</p>` : ''}${!own && seen(u) ? `<p class="hint">${esc(seen(u))}</p>` : ''}${sr.count ? `<button class="srt" data-a="pt" data-k="m">${star(true, 16)}<b>${dec(sr.avg)}</b> como vendedor · ${sr.count} ${sr.count === 1 ? 'avaliação' : 'avaliações'}</button>` : ''}
      ${own && ME.verify_status === 'pending' ? `<a class="pend" href="#selo" style="text-decoration:none">${ic('timer', 16)}Pedido de selo enviado. Aguardando análise.</a>` : ''}
      <div class="pfb">${own ? '<a class="btn gh" href="#editar">Editar perfil</a><button class="btn gh" data-a="share">Compartilhar</button>' : `<button class="btn" data-a="chatWith" data-id="${u.id}">${ic('chat', 18)}Mensagem</button><button class="btn gh" data-a="share">Compartilhar</button>`}</div></div>
      <div class="tabs" style="grid-template-columns:repeat(${own ? 5 : 2},1fr)"><button class="${pfTab === 'g' ? 'on' : ''}" data-a="pt" data-k="g" aria-label="Publicações">${ic('grid')}</button><button class="${pfTab === 'm' ? 'on' : ''}" data-a="pt" data-k="m" aria-label="Materiais de estudo">${ic('bag')}</button>${own ? `<button class="${pfTab === 'q' ? 'on' : ''}" data-a="pt" data-k="q" aria-label="Meus quizzes">${ic('help')}</button><button class="${pfTab === 's' ? 'on' : ''}" data-a="pt" data-k="s" aria-label="Salvos">${ic('bookmark')}</button><button class="${pfTab === 'a' ? 'on' : ''}" data-a="pt" data-k="a" aria-label="Minhas anônimas">${ic('eyeoff')}</button>` : ''}</div>
      ${pfTab === 'a' ? `<div class="gnote">${ic('lock', 16)}Só você vê suas publicações anônimas aqui.</div>` : pfTab === 's' ? `<div class="gnote">${ic('lock', 16)}Só você vê o que salvou.</div>` : pfTab === 'm' && own ? `<div class="gnote">${ic('eyeoff', 16)}Anúncios anônimos não aparecem aqui. Veja todos em Materiais > Vendas.</div>` : ''}
      ${mq ? myQzH(mq) : pfTab === 'm' ? (mats.length ? `<div class="lgrid">${mats.map(l => cardH(l)).join('')}</div>` : empty('Nenhum material anunciado', own ? 'Anuncie um resumo, mapa mental ou monitoria.' : '', 'bag', own ? '<a class="btn sm" href="#anunciar">Anunciar material</a>' : ''))
        : list.length ? `<div class="grid">${tiles}</div>${pfMoreH(more)}` : empty(pfTab === 's' ? 'Nada salvo ainda' : pfTab === 'a' ? 'Nenhuma publicação anônima' : 'Nenhuma publicação ainda', pfTab === 's' ? 'Toque nos três pontinhos de uma publicação para salvar.' : '', pfTab === 's' ? 'bookmark' : pfTab === 'a' ? 'eyeoff' : 'grid', own && pfTab === 'g' ? '<a class="btn sm" href="#novo">Criar publicação</a>' : '')}`;
    C.dataset.u = key; C.dataset.t = key + pfTab; if (list.length) pfEnd = list[list.length - 1].id; autoMore();
  } catch (e) { if (req !== pfReq) return; C.innerHTML = /não encontrado/.test(e.message) ? empty('Perfil indisponível', esc(e.message), 'user', '<a class="btn gh sm" href="#feed">Ir para o início</a>') : errH(e); C.dataset.u = ''; }
}

// ---------- Foto do perfil ----------
// Escolher, tirar, ajustar ou remover. O ajuste (arrastar, aproximar, girar, espelhar) acontece no aparelho: só o recorte é enviado.
function avMenu() {
  const inp = (id, icon, t, x = '') => `<label class="rad avp">${ic(icon)}${t}<input type="file" id="${id}" accept="image/jpeg,image/png,image/webp"${x}></label>`;
  sheet(`<h3>Foto do perfil</h3>${inp('avIn', 'image', 'Escolher uma foto')}${matchMedia('(pointer:coarse)').matches ? inp('avCam', 'camera', 'Tirar foto agora', ' capture="user"') : ''}${ME.avatar ? `<button class="rad" data-a="avNow">${ic('edit')}Ajustar a foto atual</button><button class="rad red" data-a="avDel">${ic('trash')}Remover foto</button>` : ''}<button class="btn gh w" data-a="closeSheet">Cancelar</button>`);
}
function avDone(me, msg) { ME = me; paintMe(); $('#pfC').dataset.u = ''; if (CUR === 'perfil') rProf(); toast(msg); }
async function avNow() {
  let b; const menu = sh.firstElementChild;
  try { const r = await fetch(ME.avatar, { cache: 'no-store' }); if (!r.ok) throw 0; b = await r.blob(); } catch { throw new Error('Não foi possível abrir a foto atual. Confira a internet ou escolha outra.'); }
  if (menu.isConnected && !shw.classList.contains('out')) await avEdit(b); // fechou enquanto carregava: não reabre
}
let ph = null; // foto em ajuste
async function avEdit(file) {
  const url = URL.createObjectURL(file), im = new Image(), src = document.createElement('canvas'), from = sh.firstElementChild;
  try {
    await new Promise((ok, no) => { im.onload = ok; im.onerror = no; im.src = url; });
    const k = Math.min(1, 2560 / Math.max(im.naturalWidth, im.naturalHeight)); // cópia menor: arrastar fica leve com foto de câmera
    src.width = Math.max(1, Math.round(im.naturalWidth * k)); src.height = Math.max(1, Math.round(im.naturalHeight * k));
    const g = src.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, src.width, src.height); g.imageSmoothingQuality = 'high'; g.drawImage(im, 0, 0, src.width, src.height);
  } catch { throw new Error('Não foi possível ler esta foto. Envie em JPG ou PNG.'); } finally { URL.revokeObjectURL(url); }
  if (from && !from.isConnected || shw.classList.contains('out')) return; // fechou enquanto a foto abria
  const tool = (a, icon, t) => `<button data-a="${a}">${ic(icon, 20)}${t}</button>`;
  sheet(`<h3>Ajustar foto</h3><canvas id="avC" tabindex="0" role="img" aria-label="Sua foto. Arraste para posicionar, ou use as setas do teclado"></canvas><p class="hint avh">Arraste a foto e use dois dedos para aproximar</p>
    <label class="avz">${ic('image', 16)}<input type="range" id="avZ" min="0" max="100" value="0" aria-label="Aproximar">${ic('image', 24)}</label>
    <div class="avt">${tool('avTurn', 'turn', 'Girar')}${tool('avFlip', 'flip', 'Espelhar')}${tool('avZero', 'refresh', 'Recomeçar')}</div>
    <button class="btn w" data-a="avOk">Salvar foto</button><button class="btn gh w" data-a="closeSheet">Cancelar</button>`);
  const c = $('#avC'), MAX = 5, fing = new Map(), w = src.width, h = src.height, short = Math.min(w, h);
  let x, y, z, turn, flip, raf = 0; // x e y: distância do centro, em diâmetros do círculo; z: aproximação
  // Desenha a foto com o círculo de diâmetro d no meio de um quadro de lado s.
  const paint = (g, s, d) => { const k = d / short * z; g.save(); g.translate(s / 2 + x * d, s / 2 + y * d); g.scale(flip * k, k); g.rotate(flip * turn * Math.PI / 2); g.imageSmoothingQuality = 'high'; g.drawImage(src, -w / 2, -h / 2); g.restore(); };
  const draw = () => {
    raf = 0; const s = c.clientWidth; if (!s) return;
    const p = Math.min(3, devicePixelRatio || 1), n = Math.round(s * p), d = n * .9, g = c.getContext('2d'); if (c.width !== n) c.width = c.height = n;
    g.fillStyle = '#17101f'; g.fillRect(0, 0, n, n); paint(g, n, d);
    g.beginPath(); g.rect(0, 0, n, n); g.arc(n / 2, n / 2, d / 2, 0, 2 * Math.PI); g.fillStyle = 'rgba(15,8,25,.62)'; g.fill('evenodd');
    g.beginPath(); g.arc(n / 2, n / 2, d / 2, 0, 2 * Math.PI); g.strokeStyle = '#fff'; g.lineWidth = 2 * p; g.stroke();
  };
  const fix = () => { // o círculo nunca fica com um pedaço vazio
    const side = turn % 2, mx = ((side ? h : w) / short * z - 1) / 2, my = ((side ? w : h) / short * z - 1) / 2;
    x = Math.max(-mx, Math.min(mx, x)); y = Math.max(-my, Math.min(my, y));
    $('#avZ').value = Math.log(z) / Math.log(MAX) * 100; if (!raf) raf = requestAnimationFrame(draw);
  };
  const zoom = (n, px = 0, py = 0) => { n = Math.max(1, Math.min(MAX, n)); x = px - (px - x) * n / z; y = py - (py - y) * n / z; z = n; fix(); }; // px e py ficam parados na tela
  const zero = () => { x = y = turn = 0; z = flip = 1; fix(); };
  const at = e => { const b = c.getBoundingClientRect(), d = b.width * .9; return [(e.clientX - b.left - b.width / 2) / d, (e.clientY - b.top - b.height / 2) / d]; };
  c.onpointerdown = e => { if (e.button || fing.size > 1) return; try { c.setPointerCapture(e.pointerId); } catch { /* segue sem captura */ } fing.set(e.pointerId, at(e)); };
  c.onpointermove = e => {
    const a = fing.get(e.pointerId); if (!a) return;
    const b = at(e), o = [...fing].find(f => f[0] !== e.pointerId);
    if (!o) { x += b[0] - a[0]; y += b[1] - a[1]; fix(); } else {
      const q = o[1], len = v => Math.max(.02, Math.hypot(v[0] - q[0], v[1] - q[1])), m = v => [(v[0] + q[0]) / 2, (v[1] + q[1]) / 2], m0 = m(a), m1 = m(b);
      x += m1[0] - m0[0]; y += m1[1] - m0[1]; zoom(z * len(b) / len(a), ...m1);
    }
    fing.set(e.pointerId, b);
  };
  c.onpointerup = c.onpointercancel = c.onlostpointercapture = e => fing.delete(e.pointerId);
  c.addEventListener('wheel', e => { e.preventDefault(); zoom(z * Math.exp(-e.deltaY / 400), ...at(e)); }, { passive: false });
  c.onkeydown = e => { const v = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (v) { e.preventDefault(); x += v[0] * .04; y += v[1] * .04; fix(); } };
  $('#avZ').oninput = e => zoom(MAX ** (e.target.value / 100));
  if ('ResizeObserver' in window) new ResizeObserver(() => { if (!raf) raf = requestAnimationFrame(draw); }).observe(c);
  ph = { avTurn() { [x, y] = [-y, x]; turn = (turn + 1) % 4; fix(); }, avFlip() { x = -x; flip = -flip; fix(); }, avZero: zero,
    cut() { const o = document.createElement('canvas'), n = o.width = o.height = Math.max(1, Math.round(Math.min(1024, short / z))); paint(o.getContext('2d'), n, n); return new Promise(ok => o.toBlob(ok, 'image/jpeg', .95)); } };
  zero();
}
async function avSave() {
  const c = $('#avC'), b = await ph.cut(); if (!b) throw new Error('Não foi possível preparar a foto. Tente outra.');
  const fd = new FormData(); fd.append('file', new File([b], 'foto.jpg', { type: 'image/jpeg' }));
  avDone(await api('POST', '/me/avatar', fd), 'Foto atualizada');
  if (c.isConnected) { ph = null; close(); }
}

function rEditar() {
  const f = $('#edF');
  f.innerHTML = `<label class="fld">Nome<input id="edN" maxlength="60" value="${esc(ME.name)}"></label>
    <label class="fld">Nome de usuário<input id="edU" maxlength="24" value="${esc(ME.username)}" autocapitalize="none"></label>
    <label class="fld">Faculdade<select id="edF2">${facOpts(ME.faculty)}</select><small class="mut">Aparece nas suas publicações. Em post anônimo você escolhe se mostra.</small></label>
    <label class="fld">Semestre (opcional)<input id="edS" maxlength="30" value="${esc(ME.semester)}" placeholder="Ex.: 5º semestre"></label>
    <label class="fld">Bio<textarea id="edB" maxlength="300" style="min-height:90px">${esc(ME.bio)}</textarea></label>
    <button type="submit" hidden></button>`;
}
const facOpts = sel => `<option value="">Prefiro não informar</option>` + CFG.faculties.map(x => `<option ${x === sel ? 'selected' : ''}>${esc(x)}</option>`).join('') + (sel && !CFG.faculties.includes(sel) ? `<option selected>${esc(sel)}</option>` : '');
let pfSave = false;
async function saveProf() {
  if (pfSave) return; pfSave = true; // há dois botões Salvar
  try {
    ME = await api('PATCH', '/me', { name: $('#edN').value, username: $('#edU').value, faculty: $('#edF2').value, semester: $('#edS').value, bio: $('#edB').value });
    paintMe(); toast('Perfil atualizado'); back('perfil');
  } catch (e) { fail(e); } finally { pfSave = false; }
}

// ---------- Instalar o app ----------
// Aviso no topo da página (também para quem não entrou) e opção em Configurações.
// Quando o navegador oferece a instalação (beforeinstallprompt), um toque resolve;
// nos outros casos mostramos o passo a passo do aparelho.
const INST_DAYS = 7; // dias sem mostrar o aviso depois que a pessoa cancela
const INST = { ev: null, going: false, here: false, no: 0, ready: false };
const lsGet = k => { try { return localStorage.getItem(k); } catch { return null; } };
const lsSet = (k, v) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* sem armazenamento */ } };
const inApp = () => navigator.standalone === true || ['standalone', 'minimal-ui', 'window-controls-overlay'].some(m => matchMedia(`(display-mode: ${m})`).matches);
function device() {
  const u = navigator.userAgent, ios = /iPhone|iPad|iPod/.test(u) || (/Macintosh/.test(u) && navigator.maxTouchPoints > 1), and = /Android/.test(u);
  // Navegador de dentro de outro app (Instagram, Facebook...) não consegue instalar.
  if ((ios || and) && /Instagram|FBAN|FBAV|FB_IAB|Line\/|TikTok|musical_ly|BytedanceWebview|GSA\/|; wv\)/.test(u) || (ios && !/Safari\//.test(u))) return ios ? 'ios-in' : 'and-in';
  if (ios) return /CriOS|FxiOS|EdgiOS/.test(u) ? 'ios-other' : 'ios';
  if (and) return /SamsungBrowser/.test(u) ? 'samsung' : /Firefox/.test(u) ? 'and-ff' : 'and';
  if (/Edg\//.test(u)) return 'edge';
  if (/Firefox/.test(u)) return 'ff';
  return /Chrome\//.test(u) ? 'chrome' : /Macintosh/.test(u) ? 'mac' : 'ff';
}
const instMobile = () => /^(ios|and|samsung)/.test(device());
const instOpen = () => ['Pronto! Abra pelo ícone M', instMobile() ? 'Ele fica na tela inicial do celular, junto dos outros apps. Se pedir, entre na sua conta.' : 'Ele fica junto dos programas do computador. Se pedir, entre na sua conta.'];
const INST_HOW = {
  ios: [['Toque em Compartilhar', 'É o quadrado com uma seta para cima. Se não aparecer, toque antes nos três pontinhos (•••).', 'share'], ['Escolha "Adicionar à Tela de Início"', 'Role a lista para baixo. Se não aparecer, toque em "Ver mais".', 'plusq'], ['Toque em "Adicionar"', 'Fica no canto de cima da tela.']],
  'ios-other': [['Toque em Compartilhar', 'É o quadrado com uma seta para cima, perto do endereço do site ou no menu.', 'share'], ['Escolha "Adicionar à Tela de Início"', 'Se não aparecer, abra este site no Safari e faça o mesmo.', 'plusq'], ['Toque em "Adicionar"', 'Fica no canto de cima da tela.']],
  'ios-in': [['Copie o link do site', 'Você está dentro de outro app, e aqui não dá para instalar. Use o botão abaixo.', 'link'], ['Abra o Safari e cole o link', 'O Safari é o navegador do iPhone, com ícone de bússola.'], ['Toque em "Instalar" no aviso', 'Ele aparece no topo da página e mostra o resto.']],
  and: [['Toque nos três pontinhos (⋮)', 'Ficam no canto de cima do navegador, ao lado do endereço.'], ['Escolha "Adicionar à tela inicial"', 'Em alguns celulares aparece como "Instalar app".', 'plusq'], ['Toque em "Instalar"', 'O celular baixa o app na hora.']],
  samsung: [['Toque no menu (☰)', 'Fica no canto de baixo da tela.', 'menu'], ['Escolha "Adicionar página a"', 'Depois toque em "Tela inicial".', 'plusq'], ['Confirme em "Adicionar" ou "Instalar"', 'O celular cria o ícone na hora.']],
  'and-ff': [['Toque nos três pontinhos (⋮)', 'Ficam ao lado do endereço do site.'], ['Escolha "Adicionar à tela inicial"', 'Pode estar dentro de "Mais". Também pode aparecer como "Instalar".', 'plusq'], ['Confirme em "Adicionar"', 'O celular cria o ícone na hora.']],
  'and-in': [['Copie o link do site', 'Você está dentro de outro app, e aqui não dá para instalar. Use o botão abaixo.', 'link'], ['Abra o Chrome e cole o link', 'O Chrome já vem na maioria dos celulares Android.'], ['Toque em "Instalar" no aviso', 'Ele aparece no topo da página.']],
  chrome: [['Abra o menu (⋮) do navegador', 'Fica no canto de cima, à direita.'], ['Procure "Instalar"', 'No Chrome, fica em "Transmitir, salvar e compartilhar".', 'dl'], ['Confirme em "Instalar"', 'O computador instala na hora.']],
  edge: [['Abra o menu (…) do Edge', 'Fica no canto de cima, à direita.'], ['Entre em "Aplicativos"', 'Escolha "Instalar este site como um aplicativo".', 'dl'], ['Confirme em "Instalar"', 'O computador instala na hora.']],
  mac: [['Abra o menu Arquivo do Safari', 'Fica na barra do topo da tela.'], ['Escolha "Adicionar ao Dock"', 'Se não aparecer, use o Chrome para instalar.', 'plusq'], ['Clique em "Adicionar"', 'O ícone aparece no Dock.']],
  ff: [['Copie o link do site', 'Este navegador pode não instalar apps. Use o botão abaixo.', 'link'], ['Abra no Chrome ou no Edge', 'Cole o link na barra de endereço.'], ['Clique em "Instalar" no aviso', 'Ele aparece no topo da página.']],
};
function instSheet() {
  const d = device(), st = [...INST_HOW[d], instOpen()];
  sheet(`<div class="inst-h"><img src="icon-192.png" width="52" height="52" alt=""><div><h3>Instalar o app M</h3><p class="mut">É grátis e não precisa de loja de aplicativos.</p></div></div>
    <button class="btn w" data-a="inst" id="instGo" ${INST.ev ? '' : 'hidden'}>${ic('dl', 20)}Instalar com um toque</button>
    <ol class="steps">${st.map((x, i) => `<li><i>${i + 1}</i><div><b>${x[0]}${x[2] ? `<em>${ic(x[2], 18)}</em>` : ''}</b><span>${x[1]}</span></div></li>`).join('')}</ol>
    ${/-in$|^ff$/.test(d) ? `<button class="btn w" data-a="instCopy">${ic('link', 20)}Copiar link do site</button>` : ''}
    <button class="btn gh w" data-a="closeSheet">Fechar</button>`);
}
async function install() {
  const ev = INST.ev; if (!ev) { instSheet(); return; }
  INST.ev = null; close(); // o navegador só deixa usar cada convite uma vez
  try {
    await ev.prompt();
    if ((await ev.userChoice).outcome === 'dismissed') instLater(); else { INST.going = true; instPaint(); } // só na memória: se falhar, volta ao reabrir
  } catch { instPaint(); instSheet(); }
}
function instLater() { INST.no = Date.now(); lsSet('m_inst_no', INST.no); instPaint(); }
function instDone(yes) { INST.here = yes; lsSet('m_inst_ok', yes ? '1' : null); instPaint(); }
function instPaint() {
  const age = Date.now() - INST.no;
  const show = INST.ready && !inApp() && !INST.here && !INST.going && !(age >= 0 && age < INST_DAYS * 864e5) && (CUR === 'inicio' || CUR === 'entrar' || (ME && CUR === 'feed'));
  $('#instB').hidden = !show;
  if ($('#instC')) $('#instC').innerHTML = instCfg();
  if ($('#instGo')) $('#instGo').hidden = !INST.ev;
}
function instCfg() {
  const m = instMobile(), where = m ? 'na tela inicial do celular' : 'no computador';
  const h = (t, p, b) => `<div class="inst-c"><div class="inst-h"><img src="icon-192.png" width="52" height="52" alt=""><div><b>${t}</b><small>${p}</small></div></div>${b}</div>`;
  if (inApp()) return h('App instalado', 'Você já está usando o app. Não precisa baixar mais nada.', '');
  if (INST.going) return h('Instalando o app…', `Em instantes o ícone M aparece ${where}.`, '');
  if (INST.here) return h('App já instalado neste aparelho', `Abra pelo ícone M ${where}.`, '<button class="btn gh w" data-a="instHow">Não achei o ícone, ver como instalar</button>');
  return h(`Instalar o app ${m ? 'no celular' : 'no computador'}`, `Baixe por aqui mesmo, é grátis. Não procure na Play Store nem na App Store. O ícone M aparece ${where}.`, `<button class="btn w" data-a="inst">${ic('dl', 20)}Instalar o app</button>`);
}
addEventListener('beforeinstallprompt', e => { e.preventDefault(); INST.ev = e; INST.going = false; instDone(false); }); // só chega quando o app não está instalado
addEventListener('appinstalled', () => { INST.ev = null; INST.going = false; if ($('#instGo')) close(); instDone(true); toast('App instalado! Abra pelo ícone M'); });
async function instStart() {
  INST.no = +lsGet('m_inst_no') || 0;
  if (inApp()) lsSet('m_inst_ok', '1');
  INST.here = !INST.ev && lsGet('m_inst_ok') === '1';
  // O Chrome sabe dizer se o app já está no aparelho (usa "related_applications" do manifest).
  if (!INST.here && !INST.ev && navigator.getInstalledRelatedApps) {
    const l = await Promise.race([navigator.getInstalledRelatedApps().catch(() => []), new Promise(r => setTimeout(r, 300, []))]);
    if (l.length && !INST.ev) INST.here = true;
  }
  INST.ready = true; instPaint();
}

// ---------- Notificações ----------
// Sino no Início (dentro do app) e notificações do celular (Web Push, com o app fechado).
const pushCan = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const pushWant = () => !!ME && lsGet('m_push') === String(ME.id); // a pessoa ativou neste aparelho
const pushIs = () => pushCan() && Notification.permission === 'granted' && pushWant();
const swReady = () => Promise.race([navigator.serviceWorker.ready, new Promise((r, no) => setTimeout(() => no(new Error('Não deu para ativar agora. Feche o app, abra de novo e tente outra vez.')), 10000))]);
async function pushReg(hello) {
  const reg = await swReady(), key = await api('GET', '/push/key'), raw = Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  let s = await reg.pushManager.getSubscription();
  const old = s && s.options && s.options.applicationServerKey;
  if (old && String(new Uint8Array(old)) !== String(raw)) { await s.unsubscribe(); s = null; }
  if (!s) { try { s = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: raw }); } catch { throw new Error('Este navegador não deixou ativar as notificações. Tente pelo app instalado ou pelo Chrome.'); } }
  if (!ME) { await s.unsubscribe(); return; }
  await api('POST', '/push', Object.assign(s.toJSON(), { hello }));
}
async function pushOn() {
  if (!pushCan()) return;
  if (await Notification.requestPermission() !== 'granted') { pushPaint(); toast(Notification.permission === 'denied' ? 'As notificações estão bloqueadas para este site' : 'Notificações não ativadas'); return; }
  await pushReg(true); lsSet('m_push', String(ME.id)); pushPaint(); toast('Notificações ativadas');
}
// Ao sair da conta, este aparelho para de receber; se a mesma pessoa entrar de novo, volta sozinho.
async function pushStop() {
  if (!pushCan()) return;
  try {
    const reg = await navigator.serviceWorker.getRegistration(), s = reg && await reg.pushManager.getSubscription(); if (!s) return;
    if (ME) await api('DELETE', '/push', { endpoint: s.endpoint }).catch(() => {});
    await s.unsubscribe();
  } catch { /* sem registro neste aparelho */ }
}
async function pushOff() { await pushStop(); lsSet('m_push', null); pushPaint(); toast('Notificações desativadas neste aparelho'); }
const pushSync = () => { if (pushIs()) pushReg(false).catch(() => { /* tenta de novo ao reabrir */ }); };
const pushIos = () => !pushCan() && /^ios/.test(device()) && !inApp();
function pushCfg() {
  const no = pushCan() && Notification.permission === 'denied', dis = no || !pushCan();
  const t = no ? 'Bloqueadas neste aparelho. Libere nas permissões do site, no navegador, ou do app M, no celular.' : pushIos() ? 'No iPhone, instale o app primeiro e ative por ele.' : dis ? 'Este navegador não tem notificações.' : 'Mensagens, comentários, marcações com @ e pedidos, mesmo com o app fechado.';
  return `<label class="cfgsw">${ic('bell')}<span>Notificações neste aparelho<small>${t}</small></span><span class="sw" style="flex:none"><input type="checkbox" id="puSw" ${pushIs() ? 'checked' : ''} ${dis ? 'disabled' : ''} aria-label="Notificações neste aparelho"><span></span></span></label>`;
}
function pushPaint() {
  if ($('#puC')) $('#puC').innerHTML = pushCfg();
  const ask = pushCan() ? !pushIs() && Notification.permission !== 'denied' : pushIos();
  $('#avP').innerHTML = !ask ? '' : `<div class="pushc">${ic('bell')}<span><b>Receber no celular</b><small>${pushCan() ? 'Mesmo com o app fechado.' : 'No iPhone, instale o app primeiro.'}</small></span><button class="btn sm" data-a="${pushCan() ? 'pushOn' : 'instHow'}">${pushCan() ? 'Ativar' : 'Instalar'}</button></div>`;
}
// Tira da barra do celular o que a pessoa já abriu no app.
async function trayClear(f) {
  try { const reg = await navigator.serviceWorker.getRegistration(); (await reg.getNotifications()).forEach(n => { if (f(n.tag)) n.close(); }); } catch { /* sem notificações */ }
}
const noticeH = n => `<a class="mq nt ${n.new ? 'new' : ''}" href="#${esc(n.url)}">${n.user ? av(n.user, 38) : `<span class="mq-i">${ic(n.icon, 20)}</span>`}<span><p><b>${esc(n.who)}</b> ${esc(n.text)}</p><small>${n.sub ? esc(n.sub) : ago(n.at)}</small>${n.sub ? `<small>${ago(n.at)}</small>` : ''}</span></a>`;
let avReq = 0;
async function rAvisos() {
  const n = ++avReq, L = $('#avL'); pushPaint();
  if (!L.querySelector('.nt')) L.innerHTML = skel('row', 4);
  try {
    const l = await api('GET', '/notices'); if (n !== avReq || !ME) return;
    L.innerHTML = l.length ? `<div class="mqs">${l.map(noticeH).join('')}</div>` : empty('Nenhuma notificação ainda', 'Quando alguém comentar, marcar você, gostar de algo seu ou fizer um pedido, aparece aqui.', 'bell');
    NEWS.notices = 0; paintNews(); trayClear(t => !/^c\d/.test(t));
  } catch (e) { if (n === avReq && ME) L.innerHTML = errH(e); }
}
if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', e => {
  const d = e.data || {};
  if (d.go && /^[a-z]+(\/[a-z0-9]+)?$/.test(d.go)) { if (ME) go(d.go); else location.hash = d.go; }
  if (d.push) { ping(); if (CUR === 'conversa') pollConv(false); }
});

// ---------- Configurações ----------
const TEMAS = [['auto', 'Automático'], ['light', 'Claro'], ['dark', 'Escuro']];
function rCfg() {
  const isMod = ME.role === 'mod' || ME.role === 'admin';
  const S = [
    ['Sua conta', [['user', 'Editar perfil', '', '#editar'], ['key', 'Senha e segurança', '', '#senha']]],
    ['Como você usa', [['bookmark', 'Salvos', '', 'saved'], ['users', 'Buscar estudantes', '', '#buscar'], ['trophy', 'Aparecer no ranking do quiz', '', 'jgVis']]],
    ['Materiais de estudo', [['bag', 'Minhas compras', NEWS.shop_released ? 'Novo' : '', '#loja/compras'], ['star', 'Minhas vendas', NEWS.shop_orders ? `${NEWS.shop_orders} ${NEWS.shop_orders === 1 ? 'pedido' : 'pedidos'}` : NEWS.shop_sold ? `${NEWS.shop_sold} ${NEWS.shop_sold === 1 ? 'venda nova' : 'vendas novas'}` : '', '#loja/vendas'], ['wallet', 'Saldo e saques', NEWS.wallet_news ? 'Novo' : '', '#carteira'], ['plusq', 'Anunciar material', '', '#anunciar']]],
    ['Verificação', [['star', ME.verified ? 'Perfil verificado' : 'Pedir selo de verificado', ME.verified ? '✓' : ME.verify_status === 'pending' ? 'Em análise' : '', '#selo']]],
    ...(isMod ? [['Moderação', [['shield', 'Painel de moderação', ME.role === 'admin' ? 'Admin' : 'Moderador', '#admin']]]] : []),
    ['Suporte', [['doc', 'Termos de uso e privacidade', '', 'termos.html']]],
  ];
  $('#cfgL').innerHTML = `<div class="sec"><h4>Aplicativo</h4><div id="instC">${instCfg()}</div></div><div class="sec"><h4>Notificações</h4><div id="puC">${pushCfg()}</div></div><div class="sec"><h4>Aparência</h4><div class="tema"><div class="seg" role="group" aria-label="Aparência">${TEMAS.map(([k, t]) => `<button type="button" data-a="tema" data-k="${k}" class="${M_TEMA.get() === k ? 'on' : ''}" aria-pressed="${M_TEMA.get() === k}">${t}</button>`).join('')}</div><small>Automático segue o tema do seu aparelho.</small></div></div><div class="sec"><h4>Privacidade</h4><label class="cfgsw">${ic('users')}<span>Mostrar quando estou online<small>Se desligar, ninguém vê seu status e você também não vê o dos outros.</small></span><span class="sw" style="flex:none"><input type="checkbox" id="onSw" ${ME.show_online ? 'checked' : ''} aria-label="Mostrar quando estou online"><span></span></span></label></div>`
    + S.map(s => `<div class="sec"><h4>${s[0]}</h4>${s[1].map(r => /^#|\.html$/.test(r[3]) ? `<a class="lnk" href="${r[3]}">${ic(r[0])}<span>${r[1]}</span><small>${r[2]}</small>${ic('chev', 18)}</a>` : `<button class="lnk" data-a="${r[3]}">${ic(r[0])}<span>${r[1]}</span><small>${r[2]}</small>${ic('chev', 18)}</button>`).join('')}</div>`).join('')
    + `<div class="sec"><button class="lnk red" data-a="logout">${ic('logout')}<span>Sair</span></button><p class="hint" style="padding:6px">Conectado como ${esc(ME.email)}</p></div>`;
}
function rSenha() { $('#pwCur').hidden = !ME.has_password || !!window.M_RECOVERY; $('#pwT').textContent = window.M_RECOVERY ? 'Criar nova senha' : 'Senha e segurança'; $('#pw0').value = ''; $('#pw1').value = ''; }

function rSelo() {
  const p = ME.verify_status === 'pending', v = ME.verified;
  const st = [['Faça o pedido aqui', v || p ? 'Pedido enviado.' : 'Um toque no botão abaixo.'], ['Envie seus documentos por e-mail', 'Carteirinha de estudante ou comprovante de matrícula, e um documento com foto.'], ['A administração analisa', 'Conferência manual, normalmente em poucos dias.'], ['Selo liberado', 'O selo aparece ao lado do seu nome em todo o app.']];
  const done = v ? 4 : p ? 1 : 0;
  $('#seloC').innerHTML = `<div class="seal">${badge(64)}<h3>${v ? 'Seu perfil é verificado' : 'Mostre que você é estudante de verdade'}</h3><p class="mut">Perfis verificados passam mais confiança nos resumos e provas que compartilham.</p></div>
  ${v ? '' : `<ol class="steps">${st.map((s, i) => `<li class="${i < done ? 'ok' : ''}"><i>${i < done ? ic('check', 16) : i + 1}</i><div><b>${s[0]}</b><span>${s[1]}</span></div></li>`).join('')}</ol>`}
  ${v ? '' : p ? `<div class="box"><div class="row">${ic('mail')}<div><b>Envie para ${esc(CFG.verifyEmail)}</b><small>Use o e-mail da sua conta (${esc(ME.email)}) no assunto.</small></div></div></div><button class="btn gh w" data-a="selo0">Cancelar pedido</button>`
    : `${ME.verify_status === 'rejected' ? '<p class="err">Seu último pedido foi recusado. Você pode pedir de novo com outros documentos.</p>' : ''}<button class="btn w" data-a="selo1">Pedir selo de verificado</button>`}`;
}

// ---------- Painel admin / moderação ----------
let at = 'den', adReq = 0, auReq = 0; // só a última aba tocada e a última busca podem desenhar
async function rAdmin() {
  if (ME.role === 'user') { location.hash = 'feed'; return; }
  const isAdmin = ME.role === 'admin';
  const tabs = [['den', 'Denúncias'], ['loja', 'Materiais'], ...(isAdmin ? [['pag', 'Pagamentos'], ['selos', 'Selos'], ['mods', 'Equipe'], ['users', 'Usuários']] : [])];
  if (!tabs.some(t => t[0] === at)) at = 'den';
  $('#atB').innerHTML = tabs.map(t => `<button class="${at === t[0] ? 'on' : ''}" data-a="at" data-k="${t[0]}">${t[1]}</button>`).join('');
  const C = $('#admC'), n = ++adReq; C.innerHTML = skel('post', 2);
  try {
    if (at === 'den') {
      const [sum, list] = await Promise.all([api('GET', '/admin/summary'), api('GET', '/admin/reports')]);
      if (n !== adReq) return;
      C.innerHTML = (isAdmin ? `<div class="ad"><label class="rng" for="lim"><b>Ocultar automaticamente com <span id="limV">${sum.report_threshold}</span> denúncias</b><input type="range" id="lim" min="2" max="30" value="${sum.report_threshold}"></label></div>` : '')
        + (list.length ? list.map(d => { const q = d.post; PC.set(q.id, q); const who = q.anon ? 'Anônimo' : '@' + q.author.username;
          return `<div class="ad"><div class="ad-h"><span class="tag p">${d.count} ${d.count === 1 ? 'denúncia' : 'denúncias'}</span>${d.auto_hidden ? '<span class="tag">Ocultado automaticamente</span>' : q.hidden ? '<span class="tag">Ocultado</span>' : ''}<span class="mut">${esc(Object.entries(d.reasons).map(([r, n]) => n > 1 ? `${r} (${n})` : r).join(', '))}</span></div>
          <p style="white-space:pre-wrap">${esc(q.text || '')}</p>${q.quiz ? `<p class="mut" style="font-size:14px">${q.quiz.options.map((o, i) => `${ltr(i)}) ${esc(o.label)}${o.correct ? ' ✓' : ''}`).join('<br>')}${q.quiz.explain ? `<br>Explicação: ${esc(q.quiz.explain)}` : ''}</p>` : q.poll ? `<p class="mut" style="font-size:14px">${q.poll.options.map(o => '• ' + esc(o.label)).join('<br>')}</p>` : ''}${q.file ? (q.file.image ? `<img class="ph-img" src="${esc(q.file.url)}" alt="Foto denunciada">` : fileH(q.file)) : ''}
          <p class="mut" style="font-size:14px" id="who${q.id}">Autor: ${esc(who)}</p>
          <div class="ad-b">${q.anon && isAdmin ? `<button class="btn gh sm" data-a="reveal" data-id="${q.id}">Ver autor real</button>` : ''}${q.hidden ? '' : `<button class="btn gh sm" data-a="admHide" data-id="${q.id}">Ocultar</button>`}<button class="btn gh sm" data-a="keep" data-id="${q.id}">${q.hidden ? 'Restaurar' : 'Manter'}</button><button class="btn sm" data-a="rm" data-id="${q.id}">Remover</button></div></div>`; }).join('') : empty('Nenhuma denúncia pendente', 'Tudo em ordem por aqui.', 'shield'));
    } else if (at === 'loja') {
      const list = await api('GET', '/admin/shop/reports'); if (n !== adReq) return;
      C.innerHTML = list.length ? list.map(d => { const l = d.listing; LC.set(l.id, l); const f = l.access && l.access.file;
        return `<div class="ad"><div class="ad-h"><span class="tag p">${d.count} ${d.count === 1 ? 'denúncia' : 'denúncias'}</span>${d.auto_hidden ? '<span class="tag">Ocultado automaticamente</span>' : l.hidden ? '<span class="tag">Ocultado</span>' : ''}<span class="mut">${esc(Object.entries(d.reasons).map(([r, n]) => n > 1 ? `${r} (${n})` : r).join(', '))}</span></div>
        <a class="ob-t" href="#material/${l.id}">${coverH(l, 'sm')}<div><b>${esc(l.title)}</b><small>${catName(l.category)} · ${brl(l.price)}</small></div></a><p>${esc(l.description)}</p>${f && f.path ? fileH(f) : l.access && l.access.link ? `<a class="file" href="${esc(l.access.link)}" target="_blank" rel="noopener noreferrer">${ic('link')}<div><b>Abrir link do material</b><span>${esc(l.access.link)}</span></div></a>` : ''}
        <p class="mut" style="font-size:14px" id="lwho${l.id}">Vendedor: ${l.anon ? 'Anônimo' : '@' + esc(l.seller.username)}</p>
        <div class="ad-b">${l.anon && isAdmin ? `<button class="btn gh sm" data-a="lReveal" data-id="${l.id}">Ver vendedor real</button>` : ''}${l.hidden ? '' : `<button class="btn gh sm" data-a="lMod" data-k="hide" data-id="${l.id}">Ocultar</button>`}<button class="btn gh sm" data-a="lMod" data-k="restore" data-id="${l.id}">${l.hidden ? 'Restaurar' : 'Manter'}</button><button class="btn sm" data-a="lMod" data-k="remove" data-id="${l.id}">Remover</button></div></div>`; }).join('') : empty('Nenhuma denúncia de material', 'Tudo em ordem na loja.', 'bag');
    } else if (at === 'pag') {
      const [d, x] = await Promise.all([api('GET', '/admin/wallet'), api('GET', '/admin/app-sales').catch(() => null)]); if (n !== adReq) return;
      C.innerHTML = admPayH(d) + admAppH(x);
    } else if (at === 'selos') {
      const l = await api('GET', '/admin/verifications'); if (n !== adReq) return;
      C.innerHTML = `<p class="hint" style="padding:0 16px 10px">Confira os documentos que chegaram em ${esc(CFG.verifyEmail)} antes de liberar.</p>` + (l.length ? l.map(u => `<div class="ad"><div class="who">${av(u, 44)}<div><b>${esc(u.name)}</b><small>@${esc(u.username)}${u.faculty ? ' · ' + esc(u.faculty) : ''} · ${esc(u.email)}</small><small>Pedido ${rel(u.requested_at)}</small></div></div><div class="ad-b"><button class="btn sm" data-a="ok" data-id="${u.id}">Liberar selo</button><button class="btn gh sm" data-a="no" data-id="${u.id}">Recusar</button></div></div>`).join('') : empty('Nenhum pedido de selo pendente'));
    } else if (at === 'mods') {
      const l = await api('GET', '/admin/users?role=mod'); if (n !== adReq) return;
      C.innerHTML = (l.length ? l.map(u => `<div class="ad"><div class="who">${av(u, 44)}<div><b>${esc(u.name)}</b><small>Moderador(a)${u.faculty ? ' · ' + esc(u.faculty) : ''}</small></div><button class="btn gh sm" data-a="unmod" data-id="${u.id}">Remover</button></div></div>`).join('') : empty('Nenhum moderador ainda', 'Moderadores podem ocultar publicações e analisar denúncias.'))
        + `<div style="padding:0 12px"><button class="btn w" data-a="addmod">Nomear moderador</button></div>`;
    } else {
      C.innerHTML = `<div style="padding:0 12px 10px" class="inl"><input type="search" id="auq" placeholder="Buscar por nome, @usuário ou e-mail" aria-label="Buscar usuário"></div><div id="auL"></div>`;
      admUsers('');
    }
  } catch (e) { if (n === adReq) C.innerHTML = errH(e); }
}
async function admUsers(q, target = '#auL', pick = false) {
  const n = ++auReq;
  try {
    const l = await api('GET', '/admin/users?q=' + encodeURIComponent(q));
    if (n !== auReq || !$(target)) return;
    $(target).innerHTML = l.length ? l.map(u => pick
      ? `<button class="nw" data-a="mod" data-id="${u.id}">${av(u, 36)}<div><b>${esc(u.name)}</b><small>@${esc(u.username)} · ${esc(u.email)}</small></div></button>`
      : `<div class="ad"><div class="who">${av(u, 44)}<div><b>${esc(u.name)}${u.verified ? badge() : ''}</b><small>@${esc(u.username)} · ${esc(u.email)}</small><small>${u.role === 'admin' ? 'Administrador' : u.role === 'mod' ? 'Moderador(a)' : 'Estudante'}${u.banned ? ' · <b style="color:var(--pink)">Suspenso</b>' : ''}</small></div></div>${u.role === 'admin' ? '' : `<div class="ad-b"><button class="btn gh sm" data-a="ban" data-id="${u.id}" data-v="${u.banned ? 0 : 1}">${u.banned ? 'Reativar conta' : 'Suspender conta'}</button>${u.verified ? `<button class="btn gh sm" data-a="unverify" data-id="${u.id}">Tirar selo</button>` : `<button class="btn gh sm" data-a="ok" data-id="${u.id}">Dar selo</button>`}</div>`}</div>`).join('') : empty('Ninguém encontrado', '', 'search');
  } catch (e) { if (n === auReq && $(target)) fail(e); }
}
const admRe = () => { if (at === 'users' && $('#auq')) admUsers($('#auq').value); else rAdmin(); }; // mantém a busca que estava na tela

// ---------- Loja: Materiais de estudo ----------
const CATS = [['resumo', 'Resumos', 'text', 'Resumo'], ['mapa', 'Mapas mentais', 'map', 'Mapa mental'], ['questoes', 'Questões', 'help', 'Questões comentadas'], ['flashcards', 'Flashcards', 'cards', 'Flashcards'], ['videoaula', 'Aulas gravadas', 'play', 'Aula gravada'], ['monitoria', 'Monitoria', 'school', 'Aula particular ou monitoria'], ['outro', 'Outros', 'file', 'Outro material']];
const catOf = k => CATS.find(c => c[0] === k) || CATS[6];
const catName = k => catOf(k)[3];
const catShort = k => ({ questoes: 'Questões', monitoria: 'Monitoria' }[k] || catName(k));
const coverH = (l, cls = '') => `<span class="cov ${cls} ${l.cover_url ? '' : 'c-' + esc(l.category)}">${l.cover_url ? `<img src="${esc(l.cover_url)}" alt="" loading="lazy">` : ic(catOf(l.category)[2], cls === 'sm' ? 22 : 36)}</span>`;
const rateH = r => r && r.count ? `<span class="rate">${star(true, 14)}<b>${dec(r.avg)}</b> (${r.count})</span>` : '';
const sellerLine = l => l.anon ? `${ic('eyeoff', 13)}Anônimo${l.anon_faculty ? ' · ' + esc(l.anon_faculty) : ''}` : l.seller ? esc(l.seller.name) + (l.seller.verified ? badge(13) : '') : '';
const ago = ts => rel(ts).replace(/^(\d+ (min|h|d))$/, 'há $1');
const semName = n => `${n}º semestre`;
const semOpts = (sel, none) => `<option value="">${none}</option>` + Array.from({ length: 12 }, (_, i) => `<option value="${i + 1}" ${+sel === i + 1 ? 'selected' : ''}>${semName(i + 1)}</option>`).join('');
function cardH(l, isNew) {
  LC.set(l.id, l);
  return `<a class="lc ${l.status === 'paused' ? 'off' : ''}" href="#material/${l.id}">${coverH(l)}${l.status === 'paused' ? '<i class="nwt g">Pausado</i>' : isNew ? '<i class="nwt">Novo</i>' : ''}<div class="lc-b"><small class="lc-c">${catShort(l.category)}${l.subject ? ' · ' + esc(l.subject) : ''}</small><b>${esc(l.title)}</b><div class="lc-f"><strong>${brl(l.price)}</strong>${rateH(l.rating)}</div><small class="lc-d">${l.semester ? semName(l.semester) + ' · ' : ''}${ago(l.created_at)}</small><small class="lc-s">${sellerLine(l)}</small></div></a>`;
}

let shTab = 'x', shCat = '', shQ = '', shSort = 'new', shMore = false, shLast = 0, shLoaded = false, shqT;
let shSem = '', shFac = '', shSub = '', shSubs = [];
const shFiltered = () => !!(shCat || shQ || shSem || shFac || shSub);
// Os seletores são criados uma vez e depois só atualizados: recriar fecharia o que o aluno está usando.
function paintShopFilters() {
  const opts = (l, none) => `<option value="">${none}</option>` + l.map(x => `<option value="${esc(x)}">${esc(x)}</option>`).join('');
  const subs = opts(shSub && !shSubs.includes(shSub) ? [shSub, ...shSubs] : shSubs, 'Matéria');
  if (!$('#shSem')) $('#shF').innerHTML = `<select id="shSem" aria-label="Filtrar por semestre">${semOpts('', 'Semestre')}</select><select id="shFac" aria-label="Filtrar por faculdade">${opts(CFG.faculties, 'Faculdade')}</select><select id="shSub" aria-label="Filtrar por matéria"></select>`;
  const S = $('#shSub');
  if (S.dataset.o !== subs && (document.activeElement !== S || !S.options.length)) { S.innerHTML = subs; S.dataset.o = subs; }
  [['#shSem', shSem], ['#shFac', shFac], ['#shSub', shSub]].forEach(([id, v]) => { const e = $(id); if (e.value !== v) e.value = v; e.classList.toggle('on', !!v); });
}
// As abas de Estudar aparecem em duas telas: Praticar (#quizzes) e a loja (#loja).
function paintEst() {
  const at = CUR === 'quizzes' ? 'p' : shTab, d = NEWS;
  const h = [['p', 'Praticar', at === 'p' ? 0 : d.duels || 0], ['x', 'Materiais', 0], ['c', 'Compras', d.shop_released || 0], ['v', 'Vendas', (d.shop_orders || 0) + (d.wallet_news || 0) + (d.shop_sold || 0)]]
    .map(([k, t, n]) => `<button class="${at === k ? 'on' : ''}" data-a="shTab" data-k="${k}"${at === k ? ' aria-current="page"' : ''}>${t}${n ? `<i class="un">${n > 9 ? '9+' : n}</i>` : k === 'x' && at !== 'x' && d.shop_new ? '<i class="nvd"><u class="sr"> (novidades)</u></i>' : ''}</button>`).join('');
  document.querySelectorAll('[data-est]').forEach(e => { if (e.dataset.h !== h) { e.dataset.h = h; e.innerHTML = h; } });
}
function rLoja(arg) {
  const t = arg === 'compras' ? 'c' : arg === 'vendas' ? 'v' : 'x';
  if (t !== shTab || t !== 'x') shLoaded = false;
  shTab = t; paintEst();
  $('#shX').hidden = t !== 'x';
  if (t === 'c') return shPurchases();
  if (t === 'v') return shSales();
  $('#shC').innerHTML = `<button class="chip ${shSort === 'top' ? 'on' : ''}" data-a="shSort" aria-pressed="${shSort === 'top'}">${star(true, 14)}Melhor nota</button><button class="chip ${shCat === '' ? 'on' : ''}" data-a="shCat" data-k="">Todos</button>` + CATS.map(c => `<button class="chip ${shCat === c[0] ? 'on' : ''}" data-a="shCat" data-k="${c[0]}">${c[1]}</button>`).join('');
  paintShopFilters();
  if (shLoaded) { ping(); return; }
  return shExplore();
}
const shUrl = () => `/shop?category=${shCat}&q=${encodeURIComponent(shQ)}&sort=${shSort}&semester=${shSem}&faculty=${encodeURIComponent(shFac)}&subject=${encodeURIComponent(shSub)}`;
const shMoreBtn = () => shMore ? '<button class="btn gh sm more" data-a="shMore">Carregar mais</button>' : '';
// O Revalida e o Enare são do app, não dos alunos: ficam em Praticar, com um atalho para quem procura questões ou provas aqui.
const RVQ = { revalida: /revalida|inep|prova/i, enare: /enare|ebserh|resid[êe]ncia|prova/i };
const shRv = async () => (shSem || shFac || shSub ? '' : (await Promise.all(RVS.filter(r => (shQ ? RVQ[r.key].test(shQ) && ['', 'questoes'].includes(shCat) : shCat === 'questoes')).map(r => r.card()))).join(''));
async function shExplore() {
  const L = $('#shL'), prev = SEEN.shop, url = shUrl(); if (!shLoaded) L.innerHTML = skel('card', 4);
  try {
    const [d, rv] = await Promise.all([api('GET', url), shRv()]);
    if (CUR !== 'loja' || shTab !== 'x' || url !== shUrl()) return; // o filtro mudou enquanto carregava
    if (d.subjects) { shSubs = d.subjects; paintShopFilters(); }
    else if (shSem || shFac || shSub) { // banco sem o schema.sql novo: ele ignora os filtros, então avisa em vez de mostrar a lista errada
      shMore = false; shLoaded = false;
      L.innerHTML = empty('Este filtro ainda não está ativo', 'Falta atualizar o banco de dados com o arquivo supabase/schema.sql.', 'search', '<button class="btn gh sm" data-a="shClr">Limpar filtros</button>');
      return;
    }
    shMore = d.more; shLast = d.items.length ? d.items[d.items.length - 1].id : 0;
    L.innerHTML = rv + (d.items.length ? `<div class="lgrid" id="shG">${d.items.map(l => cardH(l, prev !== null && l.id > prev && !l.mine)).join('')}</div>` + shMoreBtn()
      : rv ? '' : shFiltered() ? empty('Nada encontrado', 'Tente outra busca ou mude os filtros.', 'search', '<button class="btn gh sm" data-a="shClr">Limpar filtros</button>') : empty('Nenhum material por aqui ainda', 'Seja a primeira pessoa a anunciar um resumo, mapa mental ou monitoria.', 'bag', '<a class="btn sm" href="#anunciar">Anunciar material</a>'));
    shLoaded = true; autoMore();
    if (!shFiltered()) markSeen('shop', Math.max(NEWS.shop_top || 0, ...d.items.map(x => x.id)));
  } catch (e) { if (CUR !== 'loja' || shTab !== 'x' || url !== shUrl()) return; L.innerHTML = errH(e); shLoaded = false; }
}
async function shMoreLoad(b) {
  if (b.disabled) return; b.disabled = true; b.textContent = 'Carregando…';
  const url = shUrl(), old = () => url !== shUrl() || !b.isConnected; // a lista mudou enquanto carregava
  try { const d = await api('GET', url + '&before=' + shLast); if (old()) return; shMore = d.more; if (d.items.length) shLast = d.items[d.items.length - 1].id; b.remove(); $('#shG').insertAdjacentHTML('beforeend', d.items.map(l => cardH(l)).join('')); $('#shG').insertAdjacentHTML('afterend', shMoreBtn()); autoMore(); } catch (e) { if (old()) return; fail(e); b.disabled = false; b.textContent = 'Carregar mais'; }
}
const ordStatus = o => o.status === 'pending' ? ['pend', o.payment_method !== 'direct' ? 'Pagamento não concluído' : o.listing.service ? 'Aguardando confirmação' : 'Aguardando liberação'] : ['ok', (o.listing.service ? 'Monitoria confirmada' : 'Acesso liberado') + (o.role === 'buyer' && !o.reviewed ? ' · avalie' : '')];
async function shPurchases() {
  const L = $('#shL'); L.innerHTML = skel('row', 3);
  try {
    const [l, rv] = await Promise.all([api('GET', '/shop/mine/purchases'), ME.role !== 'admin' ? Promise.all(RVS.map(async r => (await r.owned() ? r : null))).then(x => x.filter(Boolean)) : []]); // a administração abre as provas sem comprar
    if (CUR !== 'loja' || shTab !== 'c') return;
    NEWS.shop_released = 0; paintNews();
    L.innerHTML = l.length || rv.length ? `${l.length ? `<div class="gnote">${ic('lock', 16)}Suas compras são privadas: só você e o vendedor ficam sabendo.</div>` : ''}<ul class="ol">${rv.map(r => `<li><a class="orw" href="#${r.key}"><span class="cov sm c-questoes">${ic('school', 22)}</span><div><b>${r.name}</b><small>Pacote de provas do app</small><span class="os ok">Acesso liberado</span></div>${ic('chev', 18)}</a></li>`).join('')}${l.map(o => { const st = ordStatus(o); return `<li><a class="orw" href="#material/${o.listing.id}">${coverH(o.listing, 'sm')}<div><b>${esc(o.listing.title)}</b><small>${brl(o.price)} · ${rel(o.created_at)}</small><span class="os ${st[0]}">${o.seen ? '' : '<i></i>'}${st[1]}</span></div>${ic('chev', 18)}</a></li>`; }).join('')}</ul>`
      : empty('Você ainda não comprou nada', 'Os materiais que você comprar ficam guardados aqui.', 'bag', '<button class="btn sm" data-a="shTab" data-k="x">Explorar materiais</button>');
  } catch (e) { if (CUR === 'loja' && shTab === 'c') L.innerHTML = errH(e); }
}
async function shSales() {
  const L = $('#shL'); L.innerHTML = skel('row', 3);
  try {
    const [d, w] = await Promise.all([api('GET', '/shop/mine/sales'), api('GET', '/wallet').catch(() => null)]);
    if (CUR !== 'loja' || shTab !== 'v') return;
    NEWS.shop_sold = 0; if (w) NEWS.wallet_news = 0; paintNews();
    const wl = w && (w.pay_online || w.available || w.held || w.payouts.length) ? `<a class="wlr" href="#carteira">${ic('wallet', 22)}<div><small>Saldo disponível</small><b>${brl(w.available)}</b>${w.held ? `<span>${brl(w.held)} a liberar</span>` : ''}</div><span class="btn sm">Sacar</span></a>` : '';
    const pend = d.orders.filter(o => o.status === 'pending'), done = d.orders.filter(o => o.status === 'released');
    if (!d.listings.length && !d.orders.length) { L.innerHTML = empty('Você ainda não anunciou nada', 'Venda resumos, mapas mentais, questões comentadas, flashcards, aulas gravadas ou monitoria feitos por você.', 'bag', '<a class="btn sm" href="#anunciar">Anunciar material</a>'); return; }
    L.innerHTML = wl + `<div class="sstat"><div><b>${fmt(d.total)}</b><span>${d.total === 1 ? 'venda' : 'vendas'}</span></div><div><b>${d.rating.count ? star(true, 18) + dec(d.rating.avg) : '–'}</b><span>${d.rating.count} ${d.rating.count === 1 ? 'avaliação' : 'avaliações'}</span></div><div><b>${d.listings.length}</b><span>${d.listings.length === 1 ? 'anúncio' : 'anúncios'}</span></div></div>`
      + (pend.length ? `<h4 class="sh4">Pedidos aguardando você</h4>${pend.map(o => `<div class="ob flat"><div class="ob-t">${av(o.buyer, 44)}<div><b>${esc(o.buyer.name)}${o.buyer.verified ? badge() : ''}</b><small>${esc(o.listing.title)} · ${brl(o.price)} · ${rel(o.created_at)}</small></div></div><div class="ob-b"><button class="btn sm" data-a="oRel" data-id="${o.id}" data-sv="${o.listing.service ? 1 : ''}">${ic('check', 16)}${o.listing.service ? 'Confirmar' : 'Liberar acesso'}</button><a class="btn gh sm" href="#conversa/${o.conv_id}">${ic('chat', 16)}Conversar</a><button class="btn gh sm" data-a="oAct" data-k="refuse" data-id="${o.id}">Recusar</button></div></div>`).join('')}` : '')
      + `<h4 class="sh4">Meus anúncios</h4>${d.listings.length ? `<ul class="ol">${d.listings.map(l => { LC.set(l.id, l); return `<li><a class="orw" href="#material/${l.id}">${coverH(l, 'sm')}<div><b>${esc(l.title)}</b><small>${brl(l.price)} · ${fmt(l.sales)} ${l.sales === 1 ? 'venda' : 'vendas'}${l.anon ? ' · anônimo' : ''}</small><span class="os ${l.hidden ? 'pend' : l.status === 'paused' ? 'off' : 'ok'}">${l.hidden ? 'Oculto pela moderação' : l.status === 'paused' ? 'Pausado' : 'No ar'}${l.pending ? ` · ${l.pending} ${l.pending === 1 ? 'pedido' : 'pedidos'}` : ''}</span></div>${ic('chev', 18)}</a></li>`; }).join('')}</ul>` : '<p class="mut" style="padding:0 16px">Nenhum anúncio no ar.</p>'}`
      + (done.length ? `<h4 class="sh4">Vendas concluídas</h4><ul class="ol">${done.map(o => `<li><a class="orw" href="#conversa/${o.conv_id}">${av(o.buyer, 44)}<div><b>${esc(o.buyer.name)}</b><small>${esc(o.listing.title)}</small><span class="os ok">${brl(o.price)}${o.seller_amount != null ? ` · você recebe ${brl(o.seller_amount)}` : ''} · ${rel(o.released_at || o.created_at)}</span></div>${ic('chat', 18)}</a></li>`).join('')}</ul><div class="gnote">${ic('lock', 16)}Só você vê quem comprou.</div>` : '');
  } catch (e) { if (CUR === 'loja' && shTab === 'v') L.innerHTML = errH(e); }
}

// Página do material
let mt = null;
function accessH(l) {
  const a = l.access; if (!a) return '';
  if (l.service) return l.mine ? '' : `<div class="acc">${ic('check', 22)}<div><b>Monitoria confirmada</b><small>Combine os detalhes na conversa. Depois da aula, deixe sua avaliação.</small></div></div>`;
  const inner = a.file && a.file.path ? fileH(a.file) : a.link ? `<a class="file" href="${esc(a.link)}" target="_blank" rel="noopener noreferrer"><span class="fi" style="background:var(--pur)">LINK</span><div><b>Abrir o material</b><span>${esc(a.link.replace(/^https:\/\//, '').slice(0, 38))}</span></div><span class="ib">${ic('chev')}</span></a>` : '';
  return `<div class="accw"><div class="lbl">${l.mine ? 'Seu material (só você e quem comprar veem)' : ic('check', 14) + 'Acesso liberado'}</div>${inner}${l.mine ? '' : '<p class="hint">Uso pessoal. Repassar ou revender este material é proibido pelos Termos.</p>'}</div>`;
}
function matH(l) {
  const full = l.description !== undefined, r = l.rating || { count: 0 }, sr = l.seller_rating;
  const who = l.anon ? `<div class="ph">${anonAv(40)}<div class="pm"><div class="pn"><b>Vendedor anônimo</b></div><div class="ps">${l.anon_faculty ? esc(l.anon_faculty) : 'Faculdade oculta'}</div></div></div>`
    : l.seller ? `<a class="ph" href="#perfil/${l.seller.id}" style="color:inherit;text-decoration:none">${av(l.seller, 40)}<div class="pm"><div class="pn"><b>${esc(l.seller.name)}</b>${l.seller.verified ? badge() : ''}</div><div class="ps">${l.seller.faculty ? esc(l.seller.faculty) : '@' + esc(l.seller.username)}${sr && sr.count ? ` · ${dec(sr.avg)} ★ em ${sr.count} ${sr.count === 1 ? 'avaliação' : 'avaliações'}` : ''}</div></div>${ic('chev', 18)}</a>` : '';
  return `${l.cover_url ? `<button class="zoom mt-cov" data-a="zoom" data-src="${esc(l.cover_url)}" aria-label="Ampliar capa">${coverH(l, 'big')}</button>` : `<div class="mt-cov">${coverH(l, 'big nocov')}</div>`}
    <div class="mtx"><div class="mt-p"><span class="pill">${ic(catOf(l.category)[2], 13)}${catName(l.category)}</span>${l.subject ? `<span class="pill g">${esc(l.subject)}</span>` : ''}${l.semester ? `<span class="pill g">${semName(l.semester)}</span>` : ''}${l.status === 'paused' ? '<span class="pill g">Pausado</span>' : l.status === 'removed' ? '<span class="pill g">Anúncio encerrado</span>' : ''}${l.hidden ? '<span class="pill g">Oculto pela moderação</span>' : ''}</div>
    <h3>${esc(l.title)}</h3>
    <p class="hint">Publicado em ${new Date(l.created_at).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' })}</p>
    <div class="mt-r"><strong>${brl(l.price)}</strong>${r.count ? `<span class="rate">${stars(r.avg)}<b>${dec(r.avg)}</b> (${r.count})</span>` : '<span class="rate new">Sem avaliações ainda</span>'}</div>
    ${l.mine && full ? `<a class="you" href="#loja/vendas" style="margin:0;text-decoration:none">${ic('star', 20)}<div>Anúncio seu · <b>${fmt(l.sales)}</b> ${l.sales === 1 ? 'venda' : 'vendas'}${l.pending ? ` · <b>${l.pending}</b> ${l.pending === 1 ? 'pedido aguardando' : 'pedidos aguardando'}` : ''}</div>${ic('chev', 18)}</a>` : ''}
    ${full ? accessH(l) : ''}
    <div class="box sell">${who}</div>
    ${full ? `<div><div class="lbl">Sobre o material</div><div class="pt" style="margin:0">${esc(l.description)}</div>${l.file_info ? `<p class="hint" style="margin-top:8px">${ic('file', 14)} ${esc((l.file_info.name.split('.').pop() || '').toUpperCase())} · ${size(l.file_info.size)}</p>` : l.has_link ? `<p class="hint" style="margin-top:8px">${ic('link', 14)} Entrega por link</p>` : ''}</div>
    ${l.preview_text ? `<div><div class="lbl">Prévia</div><div class="prevt">${esc(l.preview_text)}</div></div>` : ''}
    <div><div class="lbl">Avaliações de quem comprou</div>${l.reviews.length ? `<div class="rvl">${l.reviews.map(v => `<div class="rvw"><div>${stars(v.stars, 14)}<small>${rel(v.created_at)}</small></div>${v.text ? `<p>${esc(v.text)}</p>` : ''}</div>`).join('')}</div>` : '<p class="mut" style="font-size:14px">Ainda sem avaliações. Só quem compra pode avaliar.</p>'}</div>
    <p class="hint">${ic('shield', 14)} ${l.pay_online ? 'Pagamento seguro pelo app (Mercado Pago). O vendedor só recebe depois que o pagamento é confirmado.' : 'O pagamento é combinado direto entre comprador e vendedor pelo chat.'} Problemas? Toque nos três pontinhos e denuncie o anúncio.</p>` : '<span class="ldr"></span>'}</div>`;
}
function drawBuy() {
  const l = mt, B = $('#mtB'), o = l.my_order; let h;
  if (l.mine) h = l.status === 'removed' ? '' : `<a class="btn gh" href="#anunciar/${l.id}">${ic('edit', 18)}Editar</a><button class="btn gh" data-a="lPause">${l.status === 'paused' ? ic('play', 18) + 'Reativar' : ic('pause', 18) + 'Pausar'}</button>`;
  else if (!o) h = l.status !== 'active' || l.hidden ? '<div class="bst">Este anúncio não está disponível no momento.</div>' : `<button class="btn w" data-a="buy">${l.service ? 'Quero agendar' : 'Quero comprar'} · ${brl(l.price)}</button>`;
  else if (o.status === 'pending' && o.method !== 'direct') h = `<div class="bst">${ic('timer', 18)}<span>${o.pay_waiting ? 'Pagamento ainda não confirmado. Se você já pagou, a confirmação chega em alguns minutos.' : 'Pagamento não concluído. Toque em Pagar agora para tentar de novo.'}</span></div><button class="btn w" data-a="buy">${ic('card', 18)}Pagar agora</button><button class="btn gh" data-a="payCancel" data-id="${o.id}">Cancelar</button>`;
  else if (o.status === 'pending') h = `<div class="bst">${ic('timer', 18)}<span>${l.service ? 'Pedido enviado. Combine o horário e o pagamento na conversa.' : 'Pedido enviado. Combine o pagamento na conversa; o vendedor libera o acesso.'}</span></div><a class="btn w" href="#conversa/${o.conv_id}">${ic('chat', 18)}Abrir conversa</a>`;
  else h = `<a class="btn gh" href="#conversa/${o.conv_id}">${ic('chat', 18)}Conversa</a><button class="btn" data-a="rev">${ic('star', 18)}${o.reviewed ? 'Editar nota' : 'Avaliar'}</button>`;
  B.innerHTML = h; B.hidden = !h;
}
function drawMat() { LC.set(mt.id, Object.assign(LC.get(mt.id) || {}, mt)); $('#mtC').innerHTML = matH(mt); drawBuy(); }
async function rMaterial(id) {
  const C = $('#mtC'), c = LC.get(+id); $('#mtB').hidden = true; mt = null;
  C.innerHTML = c ? matH(Object.assign({}, c, { description: undefined })) : skel('post', 1);
  try {
    const l = await api('GET', '/shop/' + id);
    if (location.hash !== '#material/' + id) return;
    mt = l; drawMat();
    // Pedido pago pelo app ainda em aberto: confere com o Mercado Pago (caso o aviso tenha atrasado).
    if (l.my_order && l.my_order.status === 'pending' && l.my_order.method !== 'direct') {
      api('POST', '/pay/check', { listing_id: l.id }).then(st => { if (st.status === 'paid' && location.hash === '#material/' + id) { toast('Pagamento confirmado. Acesso liberado!'); shLoaded = false; rMaterial(id); } }).catch(() => {});
    }
  } catch (e) { if (location.hash !== '#material/' + id) return; C.innerHTML = !/não está mais disponível|não encontrad/.test(e.message) ? errH(e) : empty('Material indisponível', esc(e.message), 'bag', '<a class="btn gh sm" href="#loja">Ver materiais</a>'); }
}
let rvN = 0;
const rvStars = () => [1, 2, 3, 4, 5].map(i => `<button type="button" data-a="rvStar" data-v="${i}" aria-label="${i} ${i === 1 ? 'estrela' : 'estrelas'}" aria-pressed="${i <= rvN}">${star(i <= rvN, 38)}</button>`).join('');
function revSheet() {
  const v = mt.my_review || { stars: 0, text: '' }; rvN = v.stars;
  sheet(`<h3>${mt.service ? 'Avaliar monitoria' : 'Avaliar material'}</h3><p class="mut">Sua avaliação aparece sem o seu nome e ajuda outros estudantes a escolher.</p><div class="rvs" id="rvS">${rvStars()}</div><label class="fld">Comentário (opcional)<textarea id="rvT" maxlength="600" placeholder="O que você achou?" style="min-height:90px">${esc(v.text)}</textarea></label><button class="btn w" data-a="rvOk">Enviar avaliação</button>`);
}
const SHOP_REASONS = ['Prova oficial ou material de terceiros', 'Não recebi o material', 'Material diferente do anunciado', 'Golpe ou cobrança indevida', 'Revenda de material comprado', 'Conteúdo impróprio', 'Outro motivo'];

// ---------- Pagamento pelo app (Mercado Pago) ----------
function paySheet() {
  const sv = mt.service;
  sheet(`<h3>${sv ? 'Agendar monitoria' : 'Comprar material'}</h3><div class="ob-t">${coverH(mt, 'sm')}<div><b>${esc(mt.title)}</b><small>${brl(mt.price)}</small></div></div>
    <ol class="steps"><li><i>1</i><div><b>Você paga no Mercado Pago</b><span>Pix ou cartão, na página segura do Mercado Pago.</span></div></li><li><i>2</i><div><b>O app guarda o pagamento</b><span>O vendedor recebe o valor no saldo dele e não vê seus dados de pagamento.</span></div></li><li><i>3</i><div><b>${sv ? 'Conversa aberta na hora' : 'Acesso liberado na hora'}</b><span>${sv ? 'Combine o horário com o monitor pelo chat.' : 'O material aparece em Materiais > Compras.'}</span></div></li></ol>
    <p class="hint">${ic('lock', 14)} Sua compra é privada: só você e o vendedor ficam sabendo.</p>
    <button class="btn w" data-a="payGo">${ic('card', 18)}Pagar ${brl(mt.price)}</button><button class="btn gh w" data-a="closeSheet">Agora não</button>`);
}
async function payGo() {
  const r = await api('POST', '/pay/start', { listing_id: mt.id });
  toast('Abrindo o Mercado Pago…');
  location.href = r.url;
}
// Volta do Mercado Pago: confirma a situação (tenta algumas vezes enquanto o aviso chega).
let pyT;
function rPay(hash) {
  clearTimeout(pyT);
  if (!hash) { location.hash = 'loja/compras'; return; }
  $('#pyC').innerHTML = `<div class="seal"><span class="ldr"></span><h3>Confirmando seu pagamento…</h3><p class="mut">Isso leva só alguns segundos.</p></div>`;
  pyCheck(hash, 0);
}
// Produtos do próprio app (supabase/produtos.sql): para onde ir depois de pagar.
const APPPROD = {
  revalida: { to: 'revalida', ic: 'school', see: 'Abrir as provas', where: 'As provas do Revalida já estão abertas para você.' },
  enare: { to: 'enare', ic: 'school', see: 'Abrir as provas', where: 'As provas do Enare já estão abertas para você.' },
  rodadas_10: { to: 'jogo', ic: 'play', see: 'Jogar', where: 'Suas 10 rodadas extras já estão no jogo e não vencem.' },
};
async function pyCheck(hash, n) {
  clearTimeout(pyT);
  let st;
  try { st = await api('POST', '/pay/check', { hash }); }
  catch (e) { if (CUR === 'pagamento') $('#pyC').innerHTML = empty('Não foi possível confirmar', esc(e.message), 'card', `<button class="btn gh sm" data-a="payChk" data-k="${esc(hash)}">Tentar de novo</button>`); return; }
  if (CUR !== 'pagamento') return;
  const pd = APPPROD[st.product], to = pd ? pd.to : 'material/' + st.listing_id, go = `<a class="btn w" href="#${to}">${ic(pd ? pd.ic : 'bag', 18)}${pd ? pd.see : 'Ver o material'}</a>`;
  const open = st.status === 'waiting' || st.status === 'cancelled'; // link cancelado aqui ainda pode ter sido pago lá
  if (st.status === 'paid') {
    shLoaded = false; convsLoaded = false; ping(); buzz();
    $('#pyC').innerHTML = `<div class="seal"><span class="okc">${ic('check', 40)}</span><h3>Pagamento confirmado</h3><p class="mut">${brl(st.amount)} pagos. ${pd ? pd.where : 'Seu acesso já está liberado e fica guardado em Materiais > Compras.'}</p></div>${go}`;
  } else if (st.status === 'waiting' && n < (st.state === 'none' || st.state === 'rejected' ? 2 : 5)) {
    pyT = setTimeout(() => pyCheck(hash, n + 1), 4000);
  } else if (st.status === 'waiting' && (st.state === 'none' || st.state === 'rejected')) {
    $('#pyC').innerHTML = `<div class="seal"><span class="em-i">${ic('x', 32)}</span><h3>${st.state === 'none' ? 'Pagamento não concluído' : 'Pagamento não aprovado'}</h3><p class="mut">${st.state === 'none' ? 'O Mercado Pago ainda não recebeu nenhum pagamento. Se você acabou de pagar, verifique de novo em instantes.' : 'O Mercado Pago não aprovou o pagamento e nada foi cobrado. Tente de novo com Pix ou outro cartão.'}</p></div><a class="btn w" href="#${to}">${ic('back', 18)}Voltar e tentar de novo</a><button class="btn gh w" data-a="payChk" data-k="${esc(hash)}">${ic('refresh', 18)}Verificar de novo</button>`;
  } else if (open && (st.state === 'paid' || st.state === 'dispute')) {
    $('#pyC').innerHTML = `<div class="seal"><span class="em-i">${ic('help', 32)}</span><h3>Pagamento em conferência</h3><p class="mut">O Mercado Pago recebeu um pagamento, mas ele não pôde ser liberado sozinho. A administração vai conferir.</p></div>${go}`;
  } else if (st.status === 'reversed' || (open && st.state === 'refunded')) {
    $('#pyC').innerHTML = `<div class="seal"><span class="em-i">${ic('refresh', 32)}</span><h3>Pagamento devolvido</h3><p class="mut">O valor foi devolvido pelo Mercado Pago. Para ter acesso, é só comprar de novo.</p></div>${go}`;
  } else if (st.status === 'waiting' || (open && st.state === 'pending')) {
    $('#pyC').innerHTML = `<div class="seal"><span class="em-i">${ic('timer', 32)}</span><h3>Aguardando a confirmação</h3><p class="mut">Se você já pagou, a confirmação pode levar alguns minutos (no cartão em análise, até algumas horas). O acesso é liberado sozinho.</p></div><button class="btn w" data-a="payChk" data-k="${esc(hash)}">${ic('refresh', 18)}Verificar de novo</button><a class="btn gh w" href="#${to}">Voltar</a>`;
  } else if (st.status === 'duplicate') {
    $('#pyC').innerHTML = `<div class="seal"><span class="em-i">${ic('help', 32)}</span><h3>Pagamento recebido, mas não liberado</h3><p class="mut">Você já tinha pago por isto, ou o material saiu do ar. A administração vai devolver o valor pelo Mercado Pago.</p></div>${go}`;
  } else {
    $('#pyC').innerHTML = `<div class="seal"><span class="em-i">${ic('x', 32)}</span><h3>Pagamento não concluído</h3><p class="mut">Nada foi cobrado. Você pode tentar de novo quando quiser.</p></div>${go}`;
  }
}

// ---------- Saldo e saques do vendedor ----------
let WL = null, wlM = 'pix', wlD = {};
const WALLETS = ['Tigo Money', 'Billetera Personal', 'Claro Giros', 'Zimple', 'Outra'];
const PO_M = { pix: 'Pix', banco: 'Conta bancária', carteira: 'Carteira digital' };
const PO_S = { requested: ['pend', 'Em andamento'], processing: ['pend', 'Transferindo'], paid: ['ok', 'Transferido'], rejected: ['off', 'Recusado'], cancelled: ['off', 'Cancelado'] };
async function rWallet() {
  const C = $('#wlC'), who = ME.id; if (!WL) C.innerHTML = skel('row', 3);
  try { const w = await api('GET', '/wallet'); if (!ME || ME.id !== who) return; WL = w; if (CUR !== 'carteira') return; NEWS.wallet_news = 0; paintNews(); drawWallet(); }
  catch (e) { if (ME && ME.id === who) C.innerHTML = errH(e); }
}
function entryH(e) {
  const later = e.kind === 'sale' && e.available_at > Date.now();
  const t = { sale: 'Venda', reversal: 'Estorno', payout: 'Saque', payout_back: 'Saque devolvido' }[e.kind];
  const days = Math.max(1, Math.ceil((e.available_at - Date.now()) / 86400000));
  return `<li class="wle"><span class="wli ${e.amount < 0 ? 'neg' : ''}">${ic(e.kind === 'sale' ? 'bag' : e.kind === 'reversal' ? 'refresh' : 'wallet', 18)}</span><div><b>${t}${e.title ? ': ' + esc(e.title) : ''}</b><small>${rel(e.created_at)}${later ? (days > 365 ? ' · segurado: o comprador contestou o pagamento' : ` · libera em ${days} ${days === 1 ? 'dia' : 'dias'}`) : ''}</small></div><strong class="${e.amount < 0 ? 'neg' : ''}">${e.amount > 0 ? '+ ' : e.amount < 0 ? '− ' : ''}${brl(Math.abs(e.amount))}</strong></li>`;
}
function drawWallet() {
  const w = WL, op = w.open_payout, can = !op && w.available >= w.min_payout;
  $('#wlC').innerHTML = `<div class="wlb"><small>Saldo disponível</small><b>${brl(w.available)}</b><div class="wlb-s"><span><i>A liberar</i>${brl(w.held)}</span><span><i>Total ganho</i>${brl(w.earned)}</span><span><i>Já sacado</i>${brl(w.paid_out)}</span></div></div>
    <div style="padding:0 16px">${op ? `<div class="box"><div class="row">${ic('timer')}<div><b>Saque de ${brl(op.amount)} ${op.status === 'processing' ? 'sendo transferido' : 'em andamento'}</b><small>${PO_M[op.method]} · pedido ${rel(op.created_at)}. ${op.status === 'processing' ? 'A administração está fazendo a transferência agora.' : 'A transferência é feita pela administração.'}</small></div></div>${op.status === 'requested' ? `<button class="btn gh sm" data-a="wlCancel" data-id="${op.id}">Cancelar saque</button>` : ''}</div>`
      : `<button class="btn w" data-a="wlOut" ${can ? '' : 'disabled'}>${ic('wallet', 18)}Sacar</button>${can ? '' : `<p class="hint" style="text-align:center">O saque mínimo é de ${brl(w.min_payout)}.</p>`}`}</div>
    <div class="gnote">${ic('shield', 16)}<span>Você recebe ${100 - w.fee_percent}% de cada venda paga pelo app (o app fica com ${w.fee_percent}%). Cada venda fica ${w.hold_days} ${w.hold_days === 1 ? 'dia' : 'dias'} a liberar, para cobrir estornos.</span></div>
    ${w.payouts.length ? `<h4 class="sh4">Saques</h4><ul class="ol">${w.payouts.map(p => { const s = PO_S[p.status]; return `<li class="wle"><span class="wli">${ic('wallet', 18)}</span><div><b>${brl(p.amount)} · ${PO_M[p.method]}</b><small>${rel(p.created_at)}${p.note ? ' · ' + esc(p.note) : ''}</small></div><span class="os ${s[0]}">${s[1]}</span></li>`; }).join('')}</ul>` : ''}
    <h4 class="sh4">Extrato</h4>${w.entries.length ? `<ul class="ol">${w.entries.map(entryH).join('')}</ul>` : `<p class="mut" style="padding:0 16px">${w.pay_online ? 'Quando alguém comprar um material seu pelo app, o valor aparece aqui.' : 'O pagamento pelo app ainda não foi ligado. Por enquanto as vendas são combinadas pelo chat.'}</p>`}`;
}
function wlSync() {
  const g = id => document.getElementById(id); if (!g('wlA')) return;
  wlD.amount = g('wlA').value; ['holder', 'key', 'bank', 'account', 'doc', 'wallet', 'phone'].forEach(k => { if (g('wl_' + k)) wlD[k] = g('wl_' + k).value; });
}
function wlSheet() {
  if (!WL) return;
  if (!wlD.amount) { const l = WL.last_dest; wlD = Object.assign({ amount: reais(Math.max(0, WL.available)) }, l ? l.dest : {}); if (l) wlM = l.method; }
  const f = (k, label, ph, extra = '') => `<label class="fld">${label}<input id="wl_${k}" maxlength="120" value="${esc(wlD[k] || '')}" placeholder="${ph}" ${extra}></label>`;
  const m = wlM === 'pix' ? f('key', 'Chave Pix', 'CPF, e-mail, telefone ou chave aleatória')
    : wlM === 'banco' ? f('bank', 'Banco', 'Ex.: Itaú, Ueno, Continental') + f('account', 'Número da conta', '') + f('doc', 'CI do titular', 'Só números', 'inputmode="numeric"')
    : `<label class="fld">Carteira<select id="wl_wallet">${WALLETS.map(x => `<option ${wlD.wallet === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label>` + f('phone', 'Número da carteira', '+595 981 123456', 'type="tel"');
  sheet(`<h3>Sacar saldo</h3><p class="mut">Disponível: <b>${brl(WL.available)}</b>. A administração faz a transferência, normalmente em até 3 dias úteis.</p>
    <label class="fld">Valor (R$)<input id="wlA" data-money inputmode="decimal" autocomplete="off" value="${esc(wlD.amount)}"></label>
    <div><div class="lbl">Como quer receber?</div><div class="chips wrap">${Object.entries(PO_M).map(([k, v]) => `<button type="button" class="chip ${wlM === k ? 'on' : ''}" data-a="wlM" data-k="${k}" aria-pressed="${wlM === k}">${v}</button>`).join('')}</div></div>
    ${f('holder', 'Nome completo do titular', '')}${m}
    ${wlM === 'pix' ? '' : '<p class="hint">Em conta ou carteira do Paraguai, o valor é convertido para guaranis pela cotação do dia da transferência.</p>'}
    <button class="btn w" data-a="wlGo">${ic('check', 18)}Pedir saque</button><button class="btn gh w" data-a="closeSheet">Cancelar</button>`);
}
async function wlGo() {
  wlSync();
  const dest = { holder: wlD.holder || '' };
  ({ pix: ['key'], banco: ['bank', 'account', 'doc'], carteira: ['wallet', 'phone'] })[wlM].forEach(k => { dest[k] = (wlD[k] || '').trim(); });
  WL = await api('POST', '/wallet/payout', { amount: cents(wlD.amount), method: wlM, dest });
  close(); wlD = {}; drawWallet(); toast('Saque pedido. Você recebe um aviso quando for transferido.');
}

// ---------- Painel: pagamentos (só admin) ----------
function destH(p) {
  const d = p.dest || {}, rows = { holder: 'Titular', key: 'Chave Pix', bank: 'Banco', account: 'Conta', doc: 'CI', wallet: 'Carteira', phone: 'Número' };
  return Object.keys(rows).filter(k => d[k]).map(k => `<button class="wlcp" data-a="apCopy" data-v="${esc(d[k])}"><i>${rows[k]}</i><b>${esc(d[k])}</b>${ic('clip', 14)}</button>`).join('');
}
function admPayH(d) {
  const s = d.settings, t = d.totals, open = d.payouts.filter(p => p.status === 'requested' || p.status === 'processing'), done = d.payouts.filter(p => p.status !== 'requested' && p.status !== 'processing');
  const ISS = { unknown: 'Aviso de um pedido que o app não reconhece', amount: 'Valor pago menor que o do pedido', twice: 'Pago duas vezes no mesmo link: devolva um dos pagamentos', partial: 'Parte do valor foi devolvida ao comprador (o saldo do vendedor não mudou)', dispute: 'O comprador contestou o pagamento: responda no Mercado Pago (o valor do vendedor fica segurado até a decisão)' };
  return `<div class="ad"><label class="cfgsw" style="padding:0">${ic('card')}<span>Pagamento pelo app<small>${s.pay_online ? 'Ligado: as compras passam pelo Mercado Pago.' : 'Desligado: as compras são combinadas pelo chat. Ligue só depois de configurar o Mercado Pago.'}</small></span><span class="sw" style="flex:none"><input type="checkbox" id="apOn" ${s.pay_online ? 'checked' : ''} aria-label="Pagamento pelo app"><span></span></span></label>
      <div class="apg"><label class="fld">Comissão do app (%)<input id="apFee" inputmode="numeric" value="${s.fee_percent}"></label><label class="fld">Dias a liberar<input id="apHold" inputmode="numeric" value="${s.hold_days}"></label><label class="fld">Saque mínimo (R$)<input id="apMin" data-money inputmode="decimal" autocomplete="off" value="${reais(s.min_payout)}"></label></div>
      <button class="btn sm" data-a="apSave">Salvar</button></div>
    <div class="sstat apst"><div><b>${brl(t.gross)}</b><span>vendido pelo app (${t.sales})</span></div><div><b>${brl(t.fees)}</b><span>comissão do app</span></div><div><b>${brl(t.balances)}</b><span>saldo dos vendedores</span></div><div><b>${brl(t.paid_out)}</b><span>já transferido</span></div></div>
    ${t.duplicates ? `<p class="err" style="margin:0 16px 10px">${t.duplicates} ${t.duplicates === 1 ? 'pagamento precisa' : 'pagamentos precisam'} ser devolvido${t.duplicates === 1 ? '' : 's'} pelo painel do Mercado Pago (pago duas vezes ou material tirado do ar; veja "para devolver" abaixo).</p>` : ''}
    ${d.issues.length ? `<h4 class="sh4">Conferir no Mercado Pago (${d.issues.length})</h4>${d.issues.map(i => `<div class="ad"><b>${ISS[i.reason] || esc(i.reason)}</b><small class="mut" style="display:block">Pedido ${esc(i.hash)} · ${rel(i.created_at)}${i.amount != null ? ` · pago ${brl(i.amount)}` : ''}${i.expected != null ? ` · esperado ${brl(i.expected)}` : ''}</small><div class="ad-b"><button class="btn gh sm" data-a="apCopy" data-v="${esc(i.hash)}">${ic('clip', 16)}Copiar código</button><button class="btn sm" data-a="apIssue" data-id="${i.id}" ${i.reason === 'dispute' ? `data-h="${esc(i.hash)}">Ver se já foi decidida` : '>Já conferi'}</button></div></div>`).join('')}` : ''}
    <h4 class="sh4">Saques para transferir${open.length ? ` (${open.length} · ${brl(t.requested)})` : ''}</h4>
    ${open.length ? open.map(p => `<div class="ad"><div class="who">${av(p.user, 44)}<div><b>${esc(p.user.name)} · ${brl(p.amount)}</b><small>@${esc(p.user.username)} · ${esc(p.user.email)}</small><small>${PO_M[p.method]} · pedido ${rel(p.created_at)} · saldo agora: <b style="color:${p.balance < 0 ? 'var(--pink)' : 'inherit'}">${brl(p.balance)}</b></small></div></div>
      ${p.balance < 0 ? `<p class="err">${p.status === 'processing' ? 'Um estorno deixou o saldo negativo depois que você começou a transferir. Se já transferiu, marque "Já transferi" (a diferença fica descontada das próximas vendas); se não, recuse.' : 'O saldo ficou negativo por um estorno. Não transfira: recuse o saque.'}</p>` : ''}
      ${p.status === 'processing' ? `<div class="wlds">${destH(p)}</div><div class="ad-b"><button class="btn sm" data-a="apPaid" data-id="${p.id}" data-v="${brl(p.amount)}">${ic('check', 16)}Já transferi</button><button class="btn gh sm" data-a="apRej" data-id="${p.id}">Recusar</button></div>`
        : `<p class="hint">Ao tocar em "Vou transferir agora", o vendedor não pode mais cancelar e os dados para a transferência aparecem.</p><div class="ad-b"><button class="btn sm" data-a="apProc" data-id="${p.id}" ${p.balance < 0 ? 'disabled' : ''}>${ic('wallet', 16)}Vou transferir agora</button><button class="btn gh sm" data-a="apRej" data-id="${p.id}">Recusar</button></div>`}</div>`).join('') : empty('Nenhum saque pendente', 'Quando um vendedor pedir saque, ele aparece aqui com os dados para transferir.', 'wallet')}
    ${done.length ? `<h4 class="sh4">Saques resolvidos</h4><ul class="ol">${done.map(p => { const st = PO_S[p.status]; return `<li class="wle"><span class="wli">${ic('wallet', 18)}</span><div><b>${esc(p.user.name)} · ${brl(p.amount)}</b><small>${PO_M[p.method]} · ${rel(p.done_at || p.created_at)}${p.note ? ' · ' + esc(p.note) : ''}</small></div><span class="os ${st[0]}">${st[1]}</span></li>`; }).join('')}</ul>` : ''}
    ${d.payments.length ? `<h4 class="sh4">Últimos pagamentos</h4><ul class="ol">${d.payments.map(y => `<li class="wle"><span class="wli ${y.status === 'paid' ? '' : 'neg'}">${ic('card', 18)}</span><div><b>${esc(y.title)}</b><small>${rel(y.paid_at || y.created_at)}${y.method ? ' · ' + esc(y.method) : ''}${y.status === 'reversed' ? ' · estornado' : y.status === 'duplicate' ? ' · para devolver' : ''}</small></div><strong>${brl(y.amount)}<small>app ${brl(y.fee)}</small></strong></li>`).join('')}</ul>` : ''}`;
}
// O que o próprio app vende (supabase/produtos.sql).
const admAppH = x => (!x || !x.products.length ? '' : `<h4 class="sh4">Vendas do app</h4><ul class="ol">${x.products.map(p => `<li class="wle"><span class="wli">${ic('school', 18)}</span><div><b>${esc(p.title)}</b><small>${brl(p.price)}${p.active ? '' : ' · fora de venda'}</small></div><strong>${brl(p.gross)}<small>${p.sales} ${p.sales === 1 ? 'venda' : 'vendas'}</small></strong></li>`).join('')}</ul>${x.refund.map(s => `<p class="err" style="margin:0 16px 10px">Devolva ${brl(s.amount)} pelo painel do Mercado Pago (pago duas vezes). Pedido ${esc(s.hash)}</p>`).join('')}`);
async function apSave() {
  const fv = $('#apFee').value.trim(), hv = $('#apHold').value.trim(), mv = $('#apMin').value.trim();
  if (!/^\d{1,2}$/.test(fv)) throw new Error('A comissão precisa ser um número inteiro de 0 a 50 (sem vírgula).');
  if (!/^\d{1,2}$/.test(hv)) throw new Error('Os dias a liberar precisam ser um número inteiro de 0 a 30.');
  if (!cents(mv)) throw new Error('Informe o saque mínimo.');
  const fee = +fv, hold = +hv, min = cents(mv);
  const on = $('#apOn');
  if (on.checked && !on.defaultChecked) await api('POST', '/pay/ready'); // só liga se a chave do Mercado Pago estiver instalada e funcionando
  await api('POST', '/admin/pay-settings', { pay_online: $('#apOn').checked, fee_percent: fee, hold_days: hold, min_payout: min });
  toast('Configuração salva'); rAdmin();
}

// Anunciar / editar anúncio
const an0 = () => ({ id: null, category: 'resumo', title: '', description: '', subject: '', semester: '', price: '', preview_text: '', mode: 'file', link: '', file: null, fileInfo: null, cover: null, coverUrl: '', anon: false, showFac: true, declared: false });
let an = an0();
function anSync() {
  const g = id => document.getElementById(id); if (!g('anTi')) return;
  an.title = g('anTi').value; an.subject = g('anSu').value; an.semester = g('anSe').value; an.description = g('anDe').value; an.price = g('anPr').value; an.preview_text = g('anPv').value;
  if (g('anLk')) an.link = g('anLk').value.trim();
  an.anon = g('anAn').checked; if (g('anSf')) an.showFac = g('anSf').checked; if (g('anOk')) an.declared = g('anOk').checked;
}
function drawAn() {
  const ed = !!an.id, sv = an.category === 'monitoria', hasF = an.file || an.fileInfo;
  $('#anT').textContent = ed ? 'Editar anúncio' : 'Anunciar material'; $('#anB').textContent = ed ? 'Salvar' : 'Publicar';
  $('#anF').innerHTML = `<div><div class="lbl">O que você vai anunciar?</div><div class="chips wrap">${CATS.map(c => `<button type="button" class="chip ${an.category === c[0] ? 'on' : ''}" data-a="anCat" data-k="${c[0]}" aria-pressed="${an.category === c[0]}" ${ed && an.category !== c[0] ? 'disabled' : ''}>${ic(c[2], 16)}${c[3]}</button>`).join('')}</div></div>
    <label class="fld">Título<input id="anTi" type="text" maxlength="80" placeholder="${sv ? 'Ex.: Monitoria de Fisiologia (1 hora)' : 'Ex.: Resumo de Farmacologia I'}" value="${esc(an.title)}"></label>
    <label class="fld">Matéria (opcional)<input id="anSu" type="text" maxlength="40" placeholder="Ex.: Fisiologia" value="${esc(an.subject)}"></label>
    <label class="fld">Semestre (opcional)<select id="anSe">${semOpts(an.semester, 'Não informar')}</select><small class="mut">Ajuda quem procura material do próprio semestre.</small></label>
    <label class="fld">Descrição<textarea id="anDe" maxlength="2000" placeholder="${sv ? 'Como funciona a aula, por onde será e quais assuntos você cobre.' : 'O que tem no material, quantas páginas e para qual prova serve.'}">${esc(an.description)}</textarea></label>
    <label class="fld">Preço em reais<span class="money"><i>R$</i><input id="anPr" data-money type="text" inputmode="decimal" autocomplete="off" maxlength="12" placeholder="25,00" value="${esc(an.price)}"></span><small class="mut" id="anFee">${feeH()}</small></label>
    <div><div class="lbl">Prévia (todos veem antes de comprar)</div>
      <label class="drop">${an.coverUrl ? `<img src="${esc(an.coverUrl)}" alt="Capa escolhida">` : ic('image', 30)}<span>${an.coverUrl ? 'Toque para trocar a capa' : 'Foto de capa (opcional)'}</span><input type="file" id="anCv" accept="image/jpeg,image/png,image/webp"></label>
      <label class="fld" style="margin-top:12px">Trecho de amostra (opcional)<textarea id="anPv" maxlength="1500" style="min-height:84px" placeholder="Um pedaço do sumário ou um exemplo do conteúdo.">${esc(an.preview_text)}</textarea></label></div>
    ${sv ? `<div class="obn">${ic('chat', 16)}Monitoria e aula particular são combinadas pelo chat. Não precisa enviar arquivo.</div>`
      : `<div><div class="lbl">Material (só quem comprar recebe)</div><div class="seg"><button type="button" class="${an.mode === 'file' ? 'on' : ''}" data-a="anMode" data-k="file">Arquivo</button><button type="button" class="${an.mode === 'link' ? 'on' : ''}" data-a="anMode" data-k="link">Link</button></div>
        ${an.mode === 'file' ? `<label class="drop" style="margin-top:10px">${hasF ? fileH(an.file ? { name: an.file.name, size: an.file.size } : an.fileInfo, false) : ic('file', 30)}<span>${hasF ? 'Toque para trocar o arquivo' : `PDF, Word, PowerPoint ou Excel, até ${CFG.maxFileMb} MB`}</span><input type="file" id="anFi" accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt"></label>`
          : `<label class="fld" style="margin-top:10px">Link de acesso<input id="anLk" type="url" inputmode="url" autocapitalize="none" placeholder="https://" value="${esc(an.link)}"><small class="mut">Por exemplo, uma pasta do Drive ou um vídeo não listado. Só aparece para quem comprar.</small></label>`}</div>`}
    <div><div class="lbl">Identidade</div><div class="box">
      <div class="row">${ic('eyeoff')}<div><b>Anunciar como anônimo</b><small>${ed ? 'Não dá para mudar depois de publicado.' : 'Seu nome não aparece no anúncio nem na conversa do pedido.'}</small></div><label class="sw"><input type="checkbox" id="anAn" ${an.anon ? 'checked' : ''} ${ed ? 'disabled' : ''} aria-label="Anunciar como anônimo"><span></span></label></div>
      ${ed || !ME.faculty ? '' : `<div class="row" id="anFr" ${an.anon ? '' : 'hidden'}>${ic('school')}<div><b>Mostrar minha faculdade</b><small>Aparece “Anônimo · ${esc(ME.faculty)}”.</small></div><label class="sw"><input type="checkbox" id="anSf" ${an.showFac ? 'checked' : ''} aria-label="Mostrar minha faculdade"><span></span></label></div>`}</div>
      <p class="hint" id="anNt" style="margin-top:8px" ${an.anon ? '' : 'hidden'}>A administração pode identificar o vendedor em caso de denúncia, conforme os Termos.</p></div>
    ${ed ? '' : `<label class="chk"><input type="checkbox" id="anOk" ${an.declared ? 'checked' : ''}><span>Declaro que este material foi feito por mim e que não é prova oficial da faculdade nem material de outra pessoa. Li as <a href="termos.html#loja" target="_blank" style="color:var(--pink)">regras da loja</a>.</span></label>`}
    <div class="err" id="anErr" hidden></div>
    <button class="btn w" type="submit" id="anB2">${ed ? 'Salvar alterações' : 'Publicar anúncio'}</button>`;
}
async function rAnunciar(id) {
  if (id && an.id !== +id) {
    $('#anF').innerHTML = '<span class="ldr"></span>';
    try {
      const l = await api('GET', '/shop/' + id);
      if (!l.mine) throw new Error('Este anúncio não é seu.');
      an = Object.assign(an0(), { id: l.id, category: l.category, title: l.title, description: l.description, subject: l.subject, semester: l.semester || '', price: reais(l.price), preview_text: l.preview_text, coverUrl: l.cover_url || '', anon: l.anon, declared: true,
        mode: l.access && l.access.link ? 'link' : 'file', link: l.access && l.access.link || '', fileInfo: l.file_info });
    } catch (e) { $('#anF').innerHTML = empty('Não foi possível abrir o anúncio', esc(e.message), 'bag'); return; }
  } else if (!id && an.id) an = an0();
  drawAn();
  if (!PAYCFG) api('GET', '/wallet').then(w => { PAYCFG = { on: w.pay_online, fee: w.fee_percent }; const f = $('#anFee'); if (f) f.textContent = feeH(); }).catch(() => {});
}
// Comissão mostrada ao anunciar (Termos: o vendedor vê antes de vender).
let PAYCFG = null;
function feeH() {
  if (!PAYCFG || !PAYCFG.on) return 'O pagamento é combinado direto com o comprador, pelo chat.';
  const p = cents(an.price) || 0, net = Math.round(p * (100 - PAYCFG.fee) / 100);
  return `O comprador paga pelo app. Você recebe ${100 - PAYCFG.fee}%${p ? ` (${brl(net)})` : ''}; o app fica com ${PAYCFG.fee}%.`;
}
async function anPub() {
  anSync();
  const b = $('#anB'), b2 = $('#anB2'), er = $('#anErr'), ed = !!an.id, sv = an.category === 'monitoria';
  if (!b2 || b.disabled) return;
  const bad = m => { er.textContent = m; er.hidden = false; er.scrollIntoView({ block: 'center', behavior: 'smooth' }); };
  if (an.title.trim().length < 3) return bad('Escreva um título para o anúncio.');
  if (an.description.trim().length < 10) return bad('Descreva o material em pelo menos uma frase.');
  if (!(cents(an.price) >= 100)) return bad('Informe o preço em reais (mínimo R$ 1,00).');
  if (!sv && an.mode === 'file' && !an.file && !an.fileInfo) return bad('Envie o arquivo do material ou escolha “Link”.');
  if (!sv && an.mode === 'link' && !/^https:\/\/\S+$/i.test(an.link)) return bad('O link precisa começar com https://');
  if (!ed && !an.declared) return bad('Marque a declaração de que o material foi feito por você.');
  er.hidden = true;
  const p = { title: an.title, description: an.description, subject: an.subject, semester: an.semester, price: cents(an.price), preview_text: an.preview_text };
  if (!ed) Object.assign(p, { category: an.category, anon: an.anon, show_faculty: an.showFac, declared: true });
  if (!sv && an.mode === 'link') p.link = an.link;
  const fd = new FormData(); fd.append('data', JSON.stringify(p));
  if (an.cover) fd.append('cover', an.cover);
  if (!sv && an.mode === 'file' && an.file) fd.append('file', an.file);
  b.disabled = b2.disabled = true; b2.textContent = an.file || an.cover ? 'Enviando arquivos…' : 'Salvando…';
  try {
    const l = await api(ed ? 'PATCH' : 'POST', ed ? '/shop/' + an.id : '/shop', fd);
    LC.set(l.id, l); an = an0(); shLoaded = false; $('#pfC').dataset.u = '';
    toast(ed ? 'Anúncio atualizado' : 'Anúncio publicado'); go('material/' + l.id, true);
  } catch (e) { bad(e.message || String(e)); b2.textContent = ed ? 'Salvar alterações' : 'Publicar anúncio'; } finally { b.disabled = b2.disabled = false; }
}

// ---------- Login / cadastro ----------
let mode = 0;
function setMode(m) {
  mode = m;
  document.querySelectorAll('.su').forEach(e => { e.hidden = !m; });
  $('#m0').classList.toggle('on', !m); $('#m1').classList.toggle('on', !!m);
  $('#lgBtn').textContent = m ? 'Criar conta' : 'Entrar'; $('#lgT').textContent = m ? 'Criar conta' : 'Entrar';
  $('#senha').autocomplete = m ? 'new-password' : 'current-password';
  $('#lgErr').hidden = true; okMsg(''); $('#fgB').hidden = !!m;
}
async function submitLogin(e) {
  e.preventDefault();
  const err = $('#lgErr'); err.hidden = true;
  const b = $('#lgBtn'); b.disabled = true;
  try {
    if (mode) {
      const r = await api('POST', '/auth/register', { name: $('#nome').value, email: $('#email').value, password: $('#senha').value, faculty: $('#facSel').value, adult: $('#adulto').checked, accept_terms: $('#termos').checked });
      if (r.confirm) { $('#senha').value = ''; setMode(0); okMsg('Conta criada! Enviamos um link para o seu e-mail. Abra o link para confirmar e depois entre aqui.'); return; }
    } else await api('POST', '/auth/login', { email: $('#email').value, password: $('#senha').value });
    $('#senha').value = '';
    const bad = await boot(mode ? 'perfil' : 'feed');
    if (bad) { if (!NOBOOT) throw bad; return; } // sem internet: a tela de tentar de novo já apareceu
    if (mode) toast('Conta criada! Complete seu perfil quando quiser.');
  } catch (er) { err.textContent = er.message; err.hidden = false; } finally { b.disabled = false; }
}
function okMsg(t) { const e = $('#lgOk'); e.textContent = t; e.hidden = !t; }
function setupGoogle() { $('#social').hidden = !CFG.googleEnabled; }

// Quem entra com Google confirma 18+ e os Termos na primeira vez.
async function submitTerms(e) {
  e.preventDefault();
  try { ME = await api('POST', '/auth/accept-terms', { adult: $('#tAd').checked, accept_terms: $('#tOk').checked }); ME.has_password = false; await boot('feed'); }
  catch (er) { $('#tErr').textContent = er.message; $('#tErr').hidden = false; }
}

// ---------- Órbita da abertura ----------
// Fotos em fotos/1.webp a 15.webp (origem e licença em fotos/CREDITOS.md).
function orbit() {
  const rings = [[.56, 38, 26, [1, 2, 3, 4], 0], [.79, 44, 38, [5, 6, 7, 8, 9], 1], [1.0, 48, 54, [10, 11, 12, 13, 14, 15], 0]];
  $('#orbit').innerHTML = rings.map(([k, z, t, ids, rv]) => `<div class="ring ${rv ? 'rv' : ''}" style="--k:${k};--t:${t}s">${ids.map((n, i) => { const a = i * 360 / ids.length + (rv ? 20 : 0); return `<div class="sat" style="--a:${a}deg;--z:${z}px"><span class="up"><img src="fotos/${n}.webp" width="${z}" height="${z}" alt="" decoding="async"></span></div>`; }).join('')}<span class="dot" style="--a:${180 / ids.length}deg"></span></div>`).join('') + `<div class="core">M</div>`;
}

// ---------- Rotas ----------
const PUBLIC = ['inicio', 'entrar'];
const NAV = ['feed', 'ranking', 'turma', 'quizzes', 'loja', 'chat', 'perfil'];
// Pilha das telas visitadas: decide a direção da animação, o "voltar" e a posição da rolagem.
const HST = [], SCRL = new Map();
let DIR = 'tab';
try { history.scrollRestoration = 'manual'; } catch { /* navegador antigo */ }
const isRoot = h => { const [a, b] = (h || '').slice(1).split('/'); return NAV.includes(a) && (!b || a === 'loja'); };
function go(h, replace) {
  const t = '#' + h;
  if (replace) { history.replaceState(null, '', t); if (HST.length) HST[HST.length - 1] = t; DIR = 'tab'; route(); }
  else if (location.hash === t) { DIR = 'tab'; route(); }
  else location.hash = h;
}
function back(fb) { if (HST.length > 1) history.back(); else go(fb || 'feed', true); }
function onHash() {
  const h = location.hash || '#', prev = HST[HST.length - 1];
  if (JG && JG.hold(h, prev)) { // no meio da partida: volta para ela, de qualquer distância, e pergunta antes de sair
    history.pushState(null, '', prev);
    const k = HST.length > 1 ? HST.lastIndexOf(h, HST.length - 2) : -1;
    if (k < 0) HST.splice(HST.length - 1, 0, h); else { HST.length = k + 1; HST.push(prev); }
    return;
  }
  if (prev !== undefined) SCRL.set(prev, scrollY);
  if (HST.length > 1 && HST[HST.length - 2] === h) { HST.pop(); DIR = 'back'; }
  else if (prev !== h) { HST.push(h); if (HST.length > 40) HST.shift(); DIR = 'fwd'; }
  if (isRoot(h) && isRoot(prev)) DIR = 'tab';
  route();
}
// Telas de dentro acendem o item do menu a que pertencem.
const NAVUP = { ranking: 'turma', quizzes: 'estudar', loja: 'estudar', jogo: 'estudar', trinca: 'estudar', giro: 'estudar', ronda: 'estudar', caso: 'estudar', revalida: 'estudar', enare: 'estudar', material: 'estudar', anunciar: 'estudar', carteira: 'estudar', pagamento: 'estudar', conversa: 'chat', ajustes: 'perfil', editar: 'perfil', senha: 'perfil', selo: 'perfil', admin: 'perfil' };
function route() {
  let [h, arg] = (location.hash.slice(1) || '').split('/');
  if (h === 'rede') h = '';
  if (h === 'jogo' && arg) h = 'partida'; // #jogo/12 = partida; #jogo = início do jogo
  else if (h === 'partida') h = 'jogo';
  if (NOBOOT) h = 'rede';
  else if (!ME && h === 'caso') { /* link compartilhado: quem não tem conta vê a primeira pista */ }
  else if (!ME && !PUBLIC.includes(h)) { if (arg && ['post', 'perfil', 'material', 'partida'].includes(h)) ssSet('m_want', (h === 'partida' ? 'jogo' : h) + '/' + arg); h = 'inicio'; }
  if (ME && (PUBLIC.includes(h) || !h)) h = 'feed';
  if (ME && ME.needs_terms) h = 'aceite';
  if (ME && window.M_RECOVERY) h = 'senha';
  if (!document.getElementById('s-' + h)) h = ME ? 'feed' : 'inicio';
  if (!HST.length) HST.push(location.hash || '#');
  if (h !== 'conversa') { stopConv(); cv = null; } if (h !== 'conversa' && h !== 'chat') figTo = '';
  if (JG && h !== 'partida') JG.stop(); RVS.forEach(r => r.stop()); if (TV && h !== 'trinca') TV.stop(); if (GI && h !== 'giro') GI.stop(); if (RO && h !== 'ronda') RO.stop();
  CUR = h; document.documentElement.classList.toggle('ptr', h === 'feed'); // no Início quem atualiza é o app, não o navegador
  document.querySelectorAll('.scr').forEach(s => {
    const on = s.id === 's-' + h;
    if (on && s.hidden) { s.classList.remove('in-fwd', 'in-back', 'in-tab'); void s.offsetWidth; s.classList.add('in-' + DIR); }
    s.hidden = !on;
  });
  $('#nav').hidden = !ME || !NAV.includes(h);
  document.body.classList.toggle('desk', !!ME && h !== 'aceite' && !NOBOOT && !window.M_RECOVERY); document.body.dataset.v = h;
  const own = h === 'perfil' && (!arg || arg === String(ME && ME.id));
  document.querySelectorAll('#nav a[data-n]').forEach(a => { const on = a.dataset.n === h && (h !== 'perfil' || own) || NAVUP[h] === a.dataset.n; a.classList.toggle('on', on); if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
  const f = !ME ? null : h === 'feed' ? ['novo', 'Publicar'] : h === 'loja' && arg !== 'compras' ? ['anunciar', 'Anunciar'] : null;
  $('#fab').hidden = !f; if (f) { $('#fab').href = '#' + f[0]; $('#fabT').textContent = f[1]; }
  document.body.classList.toggle('fabon', !!f); document.body.classList.toggle('cmpin', h === 'feed'); // no topo do Início a caixa já faz esse papel
  close(); lbxClose(); instPaint();
  const R = { feed: () => feedLoaded ? (rOnlineStrip(), ping(), undefined) : rFeed(), ranking: rRank, turma: rTurma, quizzes: rQuizzes, jogo: () => JG && JG.home(), trinca: () => TV && TV.home(), giro: () => GI && GI.home(arg), ronda: () => RO && RO.home(), caso: () => CS && CS.home(arg), revalida: () => rvShow(h, arg), enare: () => rvShow(h, arg), partida: () => JG && JG.play(+arg), buscar: rBuscar, chat: rChats, conversa: () => { if (WIDE.matches) rChats(); return rConv(arg); }, post: () => rPost(arg), perfil: () => rProf(arg), editar: rEditar, ajustes: rCfg, avisos: rAvisos, senha: rSenha, selo: rSelo, admin: rAdmin, novo: () => { nvBack = nvText(); rNovo(); }, loja: () => rLoja(arg), material: () => rMaterial(arg), anunciar: () => rAnunciar(arg), carteira: rWallet, pagamento: () => rPay(arg) };
  const key = location.hash || '#', y = DIR === 'back' || DIR === 'tab' ? SCRL.get(key) || 0 : 0;
  const restore = () => { if ((location.hash || '#') === key && CUR === h) scrollTo(0, y); };
  const r = R[h] ? R[h]() : null;
  // Se a pessoa já rolou enquanto carregava, não puxa a tela de volta.
  if (h !== 'conversa') { if (y) { restore(); const at = scrollY; if (r && r.then) r.then(() => { if (scrollY === at || scrollY >= document.documentElement.scrollHeight - innerHeight - 2) restore(); }, () => {}); } else scrollTo(0, 0); }
  if (ME) { paintNews(); rSide(); }
}

// O botão + aparece quando a caixa de publicar sai da tela.
if ('IntersectionObserver' in window) new IntersectionObserver(es => { if (CUR === 'feed') document.body.classList.toggle('cmpin', es[es.length - 1].isIntersecting); }).observe($('#cmpAv'));
function paintMe() {
  $('#navMe').innerHTML = av(ME, 26);
  const c = $('#cmpAv'); c.querySelectorAll('.av,.i').forEach(x => x.remove());
  c.insertAdjacentHTML('afterbegin', av(ME, 40)); c.insertAdjacentHTML('beforeend', ic('image'));
}
let pingT;
async function ping() {
  if (!ME) return;
  try {
    const d = await api('GET', `/ping?feed=${SEEN.feed === null ? '' : SEEN.feed}&shop=${SEEN.shop === null ? '' : SEEN.shop}`);
    if (!ME) return;
    if (SEEN.feed === null && d.feed_top !== undefined) SEEN.feed = d.feed_top;
    if (SEEN.shop === null && d.shop_top !== undefined) SEEN.shop = d.shop_top;
    saveSeen();
    const before = NEWS.unread || 0, nt0 = NEWS.notices || 0; NEWS = d; paintNews(); if (JG) JG.ping(d);
    if (d.unread !== before && (CUR === 'chat' || CUR === 'conversa' && WIDE.matches)) rChats(CUR !== 'chat');
    if (CUR === 'avisos' && d.notices > nt0) rAvisos();
  } catch { /* sem rede: tenta de novo no próximo ciclo */ }
}
// Abre o app com a sessão guardada. Devolve o erro, se houver; sem internet, NOBOOT mostra "Tentar de novo" em vez da tela de quem não tem conta.
let NOBOOT = false, btN = 0;
async function boot(goTo, err) {
  const n = ++btN; let bad = null, me = null;
  try { if (err) throw err; me = await api('GET', '/me'); } catch (e) { bad = e; }
  if (n !== btN) return null;
  clearTimeout(bootT); ME = me; NOBOOT = !!bad && bad.status !== 401;
  if (NOBOOT) bootScr(errH(bad)); else if (bad) { recOff(); banned(bad, goTo); }
  if (ME) {
    leaving = false; const rec = ssGet('m_rec'); if (rec && rec !== ME.id) recOff();
    loadSeen(); loadNovo(); paintMe(); clearInterval(pingT); pingT = setInterval(() => { if (!document.hidden) ping(); }, 20000); ping(); pushSync();
    let back = null; try { back = sessionStorage.getItem('m_pay_back'); sessionStorage.removeItem('m_pay_back'); } catch { /* ok */ }
    if (back && !ME.needs_terms) goTo = 'pagamento/' + back;
    else if (!ME.needs_terms && !window.M_RECOVERY) { // link que a pessoa abriu antes de entrar
      const w = ssGet('m_want'); ssSet('m_want', null);
      if (w && (goTo || PUBLIC.includes(location.hash.slice(1) || 'inicio'))) goTo = w;
    }
    if (goTo) { if (location.hash === '#' + goTo) route(); else location.hash = goTo; return null; }
  }
  route();
  return bad;
}
const ssGet = k => { try { return sessionStorage.getItem(k); } catch { return null; } };
const ssSet = (k, v) => { try { if (v === null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, v); } catch { /* sem armazenamento */ } };
// "Criar nova senha" (link do e-mail) continua valendo se a pessoa recarregar a página.
const recOff = () => { window.M_RECOVERY = false; ssSet('m_rec', null); };
let bootT;
function bootScr(h) {
  let s = $('#s-rede');
  if (!s) { s = document.createElement('section'); s.className = 'scr'; s.id = 's-rede'; s.hidden = true; $('#s-inicio').before(s); }
  s.innerHTML = h;
}
// Recarrega porque a biblioteca de login espera 1 minuto depois de uma falha; sem internet, só tenta de novo.
const reboot = () => { if (navigator.onLine === false) boot(); else location.reload(); };
function signedOut() {
  if (ME && leaving) lsSet(nvKey(), null); // tocou em Sair: apaga do aparelho. Se a sessão só terminou, o rascunho espera a pessoa entrar de novo.
  PAYCFG = null; resetNovo(); nvOf = ''; paintDraft(); // rascunho não passa para a próxima conta
  ME = null; $('#lgForm').reset(); setMode(0); convs = []; convsLoaded = feedLoaded = shLoaded = false; PC.clear(); LC.clear(); NEWS = {}; fdReq++; tuReq++; rkReq++; bqReq++; poReq++; cmReq++; clearTimeout(bqT); picks.clear(); OPT.clear(); tu = 'online'; rk = 'week'; rkT = 'p'; $('#tuL').innerHTML = $('#rkL').innerHTML = $('#bL').innerHTML = $('#postC').innerHTML = ''; $('#bq').value = ''; $('#rkU').innerHTML = ''; an = an0(); shCat = shQ = shSem = shFac = shSub = ''; $('#shq').value = '';
  if (JG) JG.reset(); if (TV) TV.reset(); if (GI) GI.reset(); if (RO) RO.reset(); if (CS) CS.reset(); RVS.forEach(r => r.reset()); avReq++; pushStop(); $('#avL').innerHTML = $('#avP').innerHTML = ''; cmKeep = null;
  $('#feedL').innerHTML = ''; $('#chatL').innerHTML = ''; sideOk = false; $('#sdOl').hidden = $('#sdHot').hidden = true; $('#olS3').innerHTML = $('#sdHotL').innerHTML = ''; document.body.classList.remove('desk'); $('#shL').innerHTML = ''; $('#pfC').innerHTML = ''; $('#pfC').dataset.u = '';
  WL = null; wlM = 'pix'; wlD = {}; mt = null; cv = null; DRF.clear(); vEnd(false); vStop(); VFAIL.clear(); cinOf = ''; $('#cin').value = $('#cs').value = ''; window.M_FORGET(); adReq++; auReq++; recOff(); ssSet('m_want', null);
  ['#wlC', '#mtC', '#mtB', '#msgs', '#cvH', '#cvO', '#admC'].forEach(x => { $(x).innerHTML = ''; });
  clearInterval(pingT); HST.length = 0; SCRL.clear(); document.title = 'M · Rede de estudantes de medicina';
  try { if (navigator.clearAppBadge) navigator.clearAppBadge(); } catch { /* sem selo */ }
}

// ---------- Eventos ----------
// Uma ação por vez em cada botão (evita toque duplo) e erro sempre vira aviso.
const act = async (fn, b) => {
  if (b) { if (b.dataset.busy) return; b.dataset.busy = '1'; b.classList.add('busy'); }
  try { await fn(); } catch (e) { fail(e); } finally { if (b) { delete b.dataset.busy; b.classList.remove('busy'); } }
};
const copy = (u, ok) => (navigator.clipboard ? navigator.clipboard.writeText(u) : Promise.reject()).then(() => toast(ok), () => toast(u));
const REASONS_DEF = ['Informação falsa', 'Ofensa ou assédio', 'Exposição de uma pessoa', 'Spam ou golpe', 'Conteúdo impróprio', 'Direitos autorais', 'Outro motivo'];
const radios = (l, name) => l.map((r, i) => `<label class="rad"><input type="radio" name="${name}" value="${esc(r)}" ${i ? '' : 'checked'}>${r}</label>`).join('');
async function afterOrder() { if (CUR === 'conversa') { await refreshConv(); pollConv(false); } else if (CUR === 'loja') rLoja(shTab === 'v' ? 'vendas' : shTab === 'c' ? 'compras' : undefined); else if (CUR === 'material' && mt) rMaterial(mt.id); ping(); }
document.addEventListener('click', e => {
  const b = e.target.closest('[data-a]'); if (!b) return;
  const a = b.dataset.a, raw = b.dataset.id || '', id = /^\d+$/.test(raw) ? +raw : raw, q = PC.get(id); // posts: número; pessoas: código (uuid)
  switch (a) {
  case 'back': e.preventDefault(); back((b.getAttribute('href') || '#feed').slice(1)); break;
  case 'pushOn': b.disabled = true; pushOn().catch(fail).finally(pushPaint); break;
  case 'retry': if (NOBOOT) { reboot(); break; } DIR = 'tab'; route(); break;
  case 'inst': install(); break;
  case 'instHow': instSheet(); break;
  case 'instNo': instLater(); break;
  case 'instCopy': copy(BASE, 'Link copiado'); break;
  case 'mode': setMode(+b.dataset.m); break;
  case 'zoom': lbxOpen(b.dataset.src); break;
  case 'lbxClose': lbxClose(); break;
  case 'up': case 'dn': { if (!q) break; const v = a === 'up' ? 1 : -1, nv2 = q.my === v ? 0 : v;
    const n = Object.assign({}, q, { my: nv2, up: q.up - (q.my === 1 ? 1 : 0) + (nv2 === 1 ? 1 : 0), dn: q.dn - (q.my === -1 ? 1 : 0) + (nv2 === -1 ? 1 : 0) });
    optimistic(q, n, nv2 ? a : '', () => api('POST', `/posts/${id}/react`, { value: nv2 })); break; }
  case 'vote': { if (!q || !q.poll) break; const o = +b.dataset.o, P = q.poll; if (P.my_vote === o) break;
    const n = Object.assign({}, q, { poll: { my_vote: o, total: P.total + (P.my_vote === null ? 1 : 0), options: P.options.map(x => Object.assign({}, x, { votes: x.votes + (x.id === o ? 1 : 0) - (x.id === P.my_vote ? 1 : 0) })) } });
    optimistic(q, n, '', () => api('POST', `/posts/${id}/vote`, { option_id: o })); break; }
  case 'qzPick': if (q && q.quiz) { picks.set(q.id, +b.dataset.o); reActs(q); } break;
  case 'answer': if (q && q.quiz) answer(q, b); break;
  case 'qzClue': if (q) { clues.set(q.id, (clues.get(q.id) || 1) + 1); reActs(q); } break;
  case 'cmt': if (q) cmSheet(q); break;
  case 'cmDel': cmKeep = $('#cmI') && $('#cmI').value ? { id: +b.dataset.p, text: $('#cmI').value } : null; sheet(`<h3>Apagar comentário?</h3><p class="mut">Ele some para todo mundo.</p><button class="btn w" data-a="cmDelOk" data-id="${id}" data-p="${b.dataset.p}">Apagar</button><button class="btn gh w" data-a="cmt" data-id="${b.dataset.p}">Cancelar</button>`); break;
  case 'cmDelOk': act(async () => { await api('DELETE', '/comments/' + id); const n = await api('GET', '/posts/' + b.dataset.p); reActs(n); cmSheet(n); }, b); break;
  case 'msg': if (!q) break; if (q.anon) toast('Publicações anônimas não recebem mensagens'); else if (q.mine) toast('Esta publicação é sua'); else act(() => openChatWith(q.author.id), b); break;
  case 'chatWith': e.preventDefault(); act(() => openChatWith(id), b); break;
  case 'more': if (!q) break; sheet(`<h3>Publicação</h3>${q.mine && !(q.quiz && !q.quiz.ended) ? `<button class="rad" data-a="lock" data-id="${id}">${ic('lockc')}${q.comments_open ? 'Travar comentários' : 'Abrir comentários'}</button>` : ''}<button class="rad" data-a="save" data-id="${id}">${ic('bookmark')}${q.saved ? 'Tirar dos salvos' : 'Salvar publicação'}</button>${!q.mine && (q.following || (q.following === false && (q.comments_open || (q.quiz && !q.quiz.ended && q.quiz.will_open)))) ? `<button class="rad" data-a="follow" data-id="${id}">${ic(q.following ? 'belloff' : 'bell')}${q.following ? 'Deixar de acompanhar' : 'Acompanhar publicação'}</button>` : ''}<button class="rad" data-a="link" data-id="${id}">${ic('clip')}Copiar link</button>${q.mine ? `<button class="rad red" data-a="delPost" data-id="${id}">${ic('trash')}Apagar publicação</button>` : `<button class="rad red" data-a="rep" data-id="${id}">${ic('flag')}Denunciar</button>`}`); break;
  case 'lock': act(async () => { const n = await api('POST', `/posts/${id}/comments-open`, { open: !q.comments_open }); close(); rePost(n); toast(n.comments_open ? 'Comentários abertos' : 'Comentários travados'); }, b); break;
  case 'save': act(async () => { const n = await api('POST', `/posts/${id}/save`); close(); PC.set(n.id, keepQz(n)); toast(n.saved ? 'Salvo no seu perfil' : 'Removido dos salvos'); if (CUR === 'perfil' && pfTab === 's') rProf(); }, b); break;
  case 'follow': act(async () => { const n = await api('POST', `/posts/${id}/follow`, { on: !q.following }); close(); PC.set(n.id, keepQz(n)); toast(n.following ? 'Pronto! O sino avisa quando alguém comentar.' : 'Você não acompanha mais esta publicação'); }, b); break;
  case 'link': close(); copy(BASE + '#post/' + id, 'Link copiado'); break;
  case 'delPost': sheet(`<h3>Apagar publicação?</h3><p class="mut">Ela some do feed e do seu perfil.</p><button class="btn w" data-a="delPostOk" data-id="${id}">Apagar</button><button class="btn gh w" data-a="closeSheet">Cancelar</button>`); break;
  case 'delPostOk': act(async () => { await api('DELETE', '/posts/' + id); close(); PC.delete(id); document.querySelectorAll(`#p${id},[data-hr="${id}"]`).forEach(el => el.remove()); $('#pfC').dataset.u = ''; toast('Publicação apagada'); if (CUR === 'post') back('feed'); else if (CUR === 'perfil') rProf(); else if (CUR === 'feed' && !$('#feedL .post')) rFeed(); }, b); break;
  case 'closeSheet': close(); break;
  case 'avMenu': avMenu(); break;
  case 'avNow': act(avNow, b); break;
  case 'avDel': sheet('<h3>Remover a foto?</h3><p class="mut">No lugar dela volta o desenho do seu perfil.</p><button class="btn w" data-a="avDelOk">Remover foto</button><button class="btn gh w" data-a="closeSheet">Cancelar</button>'); break;
  case 'avDelOk': act(async () => { avDone(await api('PATCH', '/me', { avatar_url: null }), 'Foto removida'); close(); }, b); break;
  case 'avTurn': case 'avFlip': case 'avZero': if (ph) ph[a](); break;
  case 'avOk': act(avSave, b); break;
  case 'rep': sheet(`<h3>Denunciar publicação</h3><p class="mut">Sua denúncia é anônima. Publicações com muitas denúncias ficam ocultas até a moderação revisar.</p>${radios(REASONS_DEF, 'rep')}<button class="btn w" data-a="repok" data-id="${id}">Enviar denúncia</button>`); break;
  case 'repok': act(async () => { await api('POST', `/posts/${id}/report`, { reason: (sh.querySelector('input[name=rep]:checked') || {}).value }); close(); toast('Denúncia enviada. Obrigado por ajudar.'); }, b); break;
  case 'feedMore': feedMoreLoad(b); break;
  case 'myQz': e.preventDefault(); pfTab = 'q'; $('#pfC').dataset.u = ''; go('perfil'); break;
  case 'tema': M_TEMA.set(b.dataset.k); document.querySelectorAll('[data-a="tema"]').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); }); break;
  case 'qzMore': myQzMore(b); break;
  case 'pfMore': pfMore(b); break;
  case 'feedNew': scrollTo({ top: 0, behavior: 'smooth' }); NEWS.feed_new = 0; paintNews(); rFeed(); break;
  case 'timer': if (!cv) break; sheet(`<h3>Mensagens temporárias</h3><p class="mut">As novas mensagens somem para as duas pessoas depois do tempo escolhido, contado a partir de quando forem vistas. Por segurança, uma cópia fica guardada no servidor (veja os Termos).</p>${TIMERS.map(([s, l]) => `<button class="rad" data-a="tset" data-v="${s}">${ic('timer')}${l}${cv.timer === s ? ic('check', 18) : ''}</button>`).join('')}`); break;
  case 'tset': act(async () => { await api('POST', `/conversations/${cv.id}/timer`, { seconds: +b.dataset.v }); close(); pollConv(false); }, b); break;
  case 'vPlay': vPlay(id); break;
  case 'vSpeed': vaSp = VSP[(VSP.indexOf(vaSp) + 1) % VSP.length]; VA.playbackRate = vaSp; vPaint(); break;
  case 'figs': if (GI) sheet(GI.panel()); break;
  case 'figSend': close(); sendMsg(b.dataset.v); break;
  case 'figGo': close(); break;
  case 'nvFig': if (GI) sheet(GI.panel(true)); break;
  case 'nvFigS': close(); nv.fig = b.dataset.v; rNovo(); break;
  case 'nvDel': sheet('<h3>Apagar rascunho?</h3><p class="mut">O que você escreveu nesta publicação será apagado.</p><button class="btn w" data-a="nvDelOk">Apagar rascunho</button><button class="btn gh w" data-a="closeSheet">Cancelar</button>'); break;
  case 'nvDelOk': close(); resetNovo(); rNovo(); break;
  case 'nvFigX': nv.fig = ''; rNovo(); break;
  case 'figPost': nv.fig = GI.line(b.dataset.v); if (nv.type === 'quiz') nv.type = 'text'; go('novo'); break;
  case 'figChat': go('chat'); figTo = GI.line(b.dataset.v); toast('Escolha a conversa'); break;
  case 'vRetry': case 'vDrop': { const f = VFAIL.get(id), el = document.getElementById(id); VFAIL.delete(id); if (el) el.remove(); if (f && a === 'vRetry') sendMsg('', f.file); break; }
  case 'mMenu': if (e.target.closest('a')) break; sheet(`<h3>Mensagem</h3><button class="rad red" data-a="mDel" data-id="${id}">${ic('trash')}Apagar para todos</button><button class="rad" data-a="closeSheet">${ic('x')}Cancelar</button>`); break;
  case 'mDel': act(async () => { await api('DELETE', '/messages/' + id); close(); const el = document.querySelector(`[data-m="${id}"]`); if (el) el.remove(); toast('Mensagem apagada'); }, b); break;
  case 'ty': nv.type = b.dataset.k; nv.file = null; nv.preview = nv.lost = ''; rNovo(); break;
  case 'addopt': nv.opts.push(''); rNovo(); break;
  case 'qzK': nv.qz.kind = b.dataset.k; rNovo(); break;
  case 'qzH': nv.qz.hours = +b.dataset.h; document.querySelectorAll('[data-a="qzH"]').forEach(x => { const on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-pressed', on); }); break;
  case 'qzAns': nv.qz[ansK(nv.qz)] = +b.dataset.i; document.querySelectorAll('.qz-ok').forEach(x => { const on = +x.dataset.i === +b.dataset.i; x.classList.toggle('on', on); x.setAttribute('aria-pressed', on); }); break;
  case 'qzLv': nv.qz.level = nv.qz.level === b.dataset.k ? '' : b.dataset.k; rNovo(); break;
  case 'pub': publish(); break;
  case 'pt': pfTab = b.dataset.k; rProf(location.hash.split('/')[1]); break;
  case 'jgVis': if (JG) JG.vis(); break;
  case 'saved': pfTab = 's'; $('#pfC').dataset.u = ''; go('perfil'); break;
  case 'share': { const u = BASE + '#perfil/' + (pfUser ? pfUser.id : ME.id); (navigator.share ? navigator.share({ url: u }) : copy(u, 'Link do perfil copiado')).catch(() => {}); break; }
  case 'saveProf': saveProf(); break;
  case 'selo1': act(async () => { ME = await api('POST', '/me/verify-request'); rSelo(); toast('Pedido enviado'); }, b); break;
  case 'selo0': act(async () => { ME = await api('DELETE', '/me/verify-request'); rSelo(); }, b); break;
  case 'google': act(async () => { await api('POST', '/auth/google'); }, b); break;
  case 'forgot': act(async () => { const em = $('#email').value.trim(); if (!em) { $('#lgErr').textContent = 'Escreva seu e-mail acima e toque de novo em “Esqueci minha senha”.'; $('#lgErr').hidden = false; return; } await api('POST', '/auth/forgot', { email: em }); $('#lgErr').hidden = true; okMsg('Se existir uma conta com esse e-mail, enviamos um link para criar uma nova senha.'); }, b); break;
  case 'termsOut': case 'logout': act(async () => { leaving = true; await Promise.race([pushStop(), new Promise(ok => setTimeout(ok, 3000))]); await api('POST', '/auth/logout'); signedOut(); go('inicio'); }, b); break;
  case 'rk': rkT = b.dataset.k; rRank(); break;
  case 'hotAll': rkT = 'p'; rk = 'week'; break; // o link segue sozinho
  case 'tu': tu = b.dataset.k; rTurma(); break;
  case 'at': at = b.dataset.k; rAdmin(); break;
  case 'reveal': act(async () => { const u = await api('POST', `/admin/posts/${id}/reveal`); $('#who' + id).innerHTML = `Autor real: <b>${esc(u.name)}</b> (@${esc(u.username)} · ${esc(u.email)}). Visível só para administração; esta consulta fica registrada.`; b.remove(); }, b); break;
  case 'admHide': act(async () => { await api('POST', `/admin/posts/${id}/hide`); toast('Publicação ocultada'); rAdmin(); }, b); break;
  case 'keep': act(async () => { await api('POST', `/admin/posts/${id}/restore`); toast('Publicação mantida no feed'); rAdmin(); }, b); break;
  case 'rm': act(async () => { await api('POST', `/admin/posts/${id}/remove`); toast('Publicação removida'); rAdmin(); }, b); break;
  case 'ok': act(async () => { await api('POST', `/admin/users/${id}/verify`, { approve: true }); toast('Selo liberado'); admRe(); }, b); break;
  case 'no': act(async () => { await api('POST', `/admin/users/${id}/verify`, { approve: false }); toast('Pedido recusado'); rAdmin(); }, b); break;
  case 'unverify': act(async () => { await api('POST', `/admin/users/${id}/verify`, { approve: false }); toast('Selo retirado'); admRe(); }, b); break;
  case 'unmod': act(async () => { await api('POST', `/admin/users/${id}/role`, { role: 'user' }); rAdmin(); }, b); break;
  case 'addmod': sheet(`<h3>Nomear moderador</h3><p class="mut">Moderadores podem ocultar publicações e anúncios e analisar denúncias. Não veem o autor de posts anônimos.</p><div class="inl"><input type="search" id="mq" placeholder="Buscar estudante" aria-label="Buscar estudante"></div><div id="mL"></div>`, '#mq'); admUsers('', '#mL', true); break;
  case 'mod': act(async () => { await api('POST', `/admin/users/${id}/role`, { role: 'mod' }); close(); toast('Moderador(a) nomeado(a)'); rAdmin(); }, b); break;
  case 'ban': act(async () => { await api('POST', `/admin/users/${id}/ban`, { banned: b.dataset.v === '1' }); toast(b.dataset.v === '1' ? 'Conta suspensa' : 'Conta reativada'); admRe(); }, b); break;
  // Loja
  case 'shTab': go(b.dataset.k === 'p' ? 'quizzes' : b.dataset.k === 'c' ? 'loja/compras' : b.dataset.k === 'v' ? 'loja/vendas' : 'loja', true); break;
  case 'shCat': shCat = b.dataset.k; shLoaded = false; rLoja(); break;
  case 'shClr': shCat = shQ = shSem = shFac = shSub = ''; $('#shq').value = ''; shLoaded = false; rLoja(); break;
  case 'shSort': shSort = shSort === 'top' ? 'new' : 'top'; shLoaded = false; rLoja(); break;
  case 'shMore': shMoreLoad(b); break;
  case 'buy': if (!mt) break; if (mt.pay_online) { paySheet(); break; } sheet(`<h3>${mt.service ? 'Agendar monitoria' : 'Comprar material'}</h3><div class="ob-t">${coverH(mt, 'sm')}<div><b>${esc(mt.title)}</b><small>${brl(mt.price)}</small></div></div>
    <ol class="steps"><li><i>1</i><div><b>Você faz o pedido</b><span>Abrimos uma conversa entre você e o vendedor.</span></div></li><li><i>2</i><div><b>Vocês combinam o pagamento</b><span>Direto entre vocês, pelo chat. Nesta versão o app não recebe nem repassa dinheiro.</span></div></li><li><i>3</i><div><b>${mt.service ? 'O vendedor confirma a monitoria' : 'O vendedor libera o acesso'}</b><span>${mt.service ? 'Depois da aula você pode avaliar.' : 'O material aparece em Materiais > Compras e você pode avaliar.'}</span></div></li></ol>
    <p class="hint">${ic('lock', 14)} Sua compra é privada: só o vendedor fica sabendo.</p><button class="btn w" data-a="buyOk">Fazer pedido</button><button class="btn gh w" data-a="closeSheet">Agora não</button>`); break;
  case 'payGo': act(payGo, b); break;
  case 'payCancel': act(async () => { await api('POST', `/orders/${id}/cancel`); toast('Pedido cancelado'); rMaterial(mt.id); }, b); break;
  case 'payChk': pyCheck(b.dataset.k, 0); break;
  case 'wlOut': wlSheet(); break;
  case 'wlM': wlM = b.dataset.k; wlSync(); wlSheet(); break;
  case 'wlGo': act(wlGo, b); break;
  case 'wlCancel': act(async () => { WL = await api('POST', `/wallet/payouts/${id}/cancel`); drawWallet(); toast('Saque cancelado. O valor voltou para o seu saldo.'); }, b); break;
  case 'apSave': act(apSave, b); break;
  case 'apPaid': sheet(`<h3>Confirmar transferência</h3><p class="mut">Marque só depois de transferir ${esc(b.dataset.v)}. O vendedor recebe o aviso no app.</p><label class="fld">Observação (opcional)<input id="apN" maxlength="300" placeholder="Ex.: Pix enviado às 14h"></label><button class="btn w" data-a="apSet" data-k="paid" data-id="${id}">${ic('check', 18)}Já transferi</button><button class="btn gh w" data-a="closeSheet">Voltar</button>`); break;
  case 'apRej': sheet(`<h3>Recusar saque</h3><p class="mut">O valor volta para o saldo do vendedor. Diga o motivo para ele corrigir.</p><label class="fld">Motivo<input id="apN" maxlength="300" placeholder="Ex.: chave Pix não encontrada"></label><button class="btn w" data-a="apSet" data-k="rejected" data-id="${id}">Recusar saque</button><button class="btn gh w" data-a="closeSheet">Voltar</button>`); break;
  case 'apSet': act(async () => { await api('POST', `/admin/payouts/${id}/${b.dataset.k}`, { note: $('#apN').value }); close(); toast(b.dataset.k === 'paid' ? 'Saque marcado como pago' : 'Saque recusado'); rAdmin(); }, b); break;
  case 'apProc': act(async () => { await api('POST', '/pay/recheck', { payout_id: +id }); await api('POST', `/admin/payouts/${id}/processing`); toast('Pode transferir. O vendedor não consegue mais cancelar.'); rAdmin(); }, b); break;
  case 'apIssue': act(async () => { if (b.dataset.h) await api('POST', '/pay/recheck', { hash: b.dataset.h }); await api('POST', `/admin/pay-issues/${id}/done`); toast('Marcado como conferido'); rAdmin(); }, b); break;
  case 'apCopy': copy(b.dataset.v, 'Copiado'); break;
  case 'buyOk': act(async () => { const o = await api('POST', `/shop/${mt.id}/order`); close(); convsLoaded = false; toast('Pedido enviado ao vendedor'); go('conversa/' + o.conv_id); }, b); break;
  case 'oRel': sheet(`<h3>${b.dataset.sv ? 'Confirmar a monitoria?' : 'Liberar o acesso?'}</h3><p class="mut">${b.dataset.sv ? 'Confirme depois de combinar o horário e receber o pagamento.' : 'Confirme só depois de receber o pagamento. O comprador recebe o material na hora e isso não pode ser desfeito.'}</p><button class="btn w" data-a="oAct" data-k="release" data-id="${id}">${ic('check', 18)}${b.dataset.sv ? 'Confirmar monitoria' : 'Já recebi, liberar acesso'}</button><button class="btn gh w" data-a="closeSheet">Ainda não</button>`); break;
  case 'oAct': act(async () => { const k = b.dataset.k; await api('POST', `/orders/${id}/${k}`); close(); toast(k === 'release' ? 'Acesso liberado' : k === 'refuse' ? 'Pedido recusado' : 'Pedido cancelado'); await afterOrder(); }, b); break;
  case 'rev': if (mt) revSheet(); break;
  case 'rvStar': rvN = +b.dataset.v; $('#rvS').innerHTML = rvStars(); buzz(); break;
  case 'rvOk': if (!rvN) { toast('Toque nas estrelas para dar a nota'); break; } act(async () => { mt = await api('POST', `/orders/${mt.my_order.id}/review`, { stars: rvN, text: $('#rvT').value }); close(); drawMat(); shLoaded = false; toast('Avaliação enviada. Obrigado!'); }, b); break;
  case 'lMore': if (!mt) break; sheet(`<h3>Anúncio</h3><button class="rad" data-a="lLink">${ic('clip')}Copiar link</button>${mt.mine ? (mt.status === 'removed' ? '' : `<button class="rad red" data-a="lDel">${ic('trash')}Encerrar anúncio</button>`) : `<button class="rad red" data-a="lRep">${ic('flag')}Denunciar anúncio</button>`}`); break;
  case 'lLink': close(); copy(BASE + '#material/' + mt.id, 'Link copiado'); break;
  case 'lRep': sheet(`<h3>Denunciar anúncio</h3><p class="mut">Sua denúncia é anônima. Anúncios com muitas denúncias saem do ar até a moderação revisar.</p>${radios(SHOP_REASONS, 'lrep')}<button class="btn w" data-a="lRepOk">Enviar denúncia</button>`); break;
  case 'lRepOk': act(async () => { await api('POST', `/shop/${mt.id}/report`, { reason: (sh.querySelector('input[name=lrep]:checked') || {}).value }); close(); toast('Denúncia enviada. Obrigado por ajudar.'); }, b); break;
  case 'lDel': sheet('<h3>Encerrar anúncio?</h3><p class="mut">Ele sai da loja e os pedidos em aberto são cancelados. Quem já comprou continua com acesso.</p><button class="btn w" data-a="lDelOk">Encerrar anúncio</button><button class="btn gh w" data-a="closeSheet">Cancelar</button>'); break;
  case 'lDelOk': act(async () => { await api('DELETE', '/shop/' + mt.id); close(); LC.delete(mt.id); shLoaded = false; $('#pfC').dataset.u = ''; toast('Anúncio encerrado'); back('loja/vendas'); }, b); break;
  case 'lPause': act(async () => { mt = await api('PATCH', '/shop/' + mt.id, { status: mt.status === 'paused' ? 'active' : 'paused' }); shLoaded = false; drawMat(); toast(mt.status === 'paused' ? 'Anúncio pausado' : 'Anúncio no ar de novo'); }, b); break;
  case 'lReveal': act(async () => { const u = await api('POST', `/admin/shop/${id}/reveal`); $('#lwho' + id).innerHTML = `Vendedor real: <b>${esc(u.name)}</b> (@${esc(u.username)} · ${esc(u.email)}). Visível só para administração; esta consulta fica registrada.`; b.remove(); }, b); break;
  case 'lMod': act(async () => { const k = b.dataset.k; await api('POST', `/admin/shop/${id}/${k}`); toast(k === 'hide' ? 'Anúncio ocultado' : k === 'remove' ? 'Anúncio removido' : 'Anúncio mantido na loja'); rAdmin(); }, b); break;
  case 'anCat': if (b.disabled) break; anSync(); an.category = b.dataset.k; drawAn(); break;
  case 'anMode': anSync(); an.mode = b.dataset.k; drawAn(); break;
  case 'anPub': anPub(); break;
  }
});
// ---------- Puxar para baixo atualiza o Início ----------
{
  const F = $('#s-feed'), P = $('#ptr'), GO = 64, MAX = 96;
  let x0 = 0, y0 = 0, on = null, d = 0, busy = false; // on: null = ainda não sabe a direção
  const put = v => { d = v; P.style.transform = `translate(-50%,${v}px) rotate(${v * 3}deg)`; P.style.opacity = Math.min(1, v / 40); P.classList.toggle('go', v >= GO); };
  const rest = () => { P.classList.remove('drag', 'spin'); put(0); };
  F.addEventListener('touchstart', e => {
    on = busy || e.touches.length > 1 || scrollY > 0 || !shw.hidden || !$('#lbx').hidden ? false : null;
    x0 = e.touches[0].clientX; y0 = e.touches[0].clientY;
    if (!busy) d = 0;
  }, { passive: true });
  F.addEventListener('touchmove', e => {
    if (on === false) return;
    const dx = e.touches[0].clientX - x0, dy = e.touches[0].clientY - y0;
    if (e.touches.length > 1) { on = false; rest(); return; }
    if (on === null) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      on = dy > Math.abs(dx) && scrollY <= 0; if (!on) return;
      P.classList.add('drag');
    }
    if (e.cancelable) e.preventDefault();
    put(Math.max(0, Math.min(MAX, dy * .5)));
  }, { passive: false });
  const end = async e => {
    if (on !== true) return;
    on = false;
    if (e.type === 'touchcancel' || d < GO) { rest(); return; }
    busy = true; buzz(); P.classList.remove('drag'); put(GO); P.classList.add('spin');
    try { const r = await rFeed(); if (r && !r.news && !r.hot && CUR === 'feed') toast('Você já viu tudo por aqui'); } finally { busy = false; rest(); }
  };
  F.addEventListener('touchend', end); F.addEventListener('touchcancel', end);
}
// Tocar na aba em que você já está: volta ao topo e atualiza.
$('#nav').addEventListener('click', e => {
  const a = e.target.closest('a[data-n]'); if (!a) return;
  if (a.getAttribute('href') === (location.hash || '#')) {
    e.preventDefault(); scrollTo({ top: 0, behavior: 'smooth' });
    if (CUR === 'feed') rFeed(); else if (CUR === 'loja') { shLoaded = false; rLoja(); } else if (CUR === 'chat') rChats(); else if (CUR === 'turma') rTurma(); else if (CUR === 'perfil') rProf();
    ping();
  }
});
document.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('.msg[data-a]')) { e.preventDefault(); e.target.click(); } });

document.addEventListener('change', e => {
  const t = e.target;
  if (t.id === 'anon') $('#cmOk').checked = !t.checked;
  if (['anon', 'showFac', 'cmOk'].includes(t.id)) rPrev();
  if (t.id === 'puSw') { t.disabled = true; (t.checked ? pushOn() : pushOff()).catch(fail).finally(pushPaint); return; }
  if (t.id === 'onSw') act(async () => { try { ME = await api('PATCH', '/me', { show_online: t.checked }); } catch (er) { if (ME) t.checked = ME.show_online; throw er; } toast(ME.show_online ? 'Seu status online está visível' : 'Seu status online agora está oculto'); });
  const big = f => f && f.size > CFG.maxFileMb * 1048576 ? (toast(`Arquivo grande demais. O limite é ${CFG.maxFileMb} MB.`), true) : false;
  if (t.id === 'nvImg' && t.files[0] && !big(t.files[0])) { nv.lost = ''; nv.file = t.files[0]; nv.preview = URL.createObjectURL(nv.file); rNovo(); }
  if (t.id === 'nvFile' && t.files[0] && !big(t.files[0])) { nv.lost = ''; nv.file = t.files[0]; rNovo(); }
  if ((t.id === 'cf' || t.id === 'cim') && t.files[0]) { if (!cv) toast('Espere a conversa carregar e escolha de novo.'); else if (!big(t.files[0])) sendMsg('', t.files[0]); t.value = ''; }
  if ((t.id === 'avIn' || t.id === 'avCam') && t.files[0]) { const f = t.files[0]; t.value = ''; if (!big(f)) act(() => avEdit(f)); }
  if (t.id === 'lim') act(async () => { await api('POST', '/admin/settings', { report_threshold: +t.value }); toast('Limite salvo'); });
  if (t.id === 'anCv' && t.files[0] && !big(t.files[0])) { anSync(); an.cover = t.files[0]; an.coverUrl = URL.createObjectURL(an.cover); drawAn(); }
  if (t.id === 'anFi' && t.files[0] && !big(t.files[0])) { anSync(); an.file = t.files[0]; drawAn(); }
  if (t.id === 'rkP') { rk = t.value; rRank(); }
  if (['shSem', 'shFac', 'shSub'].includes(t.id)) { shSem = $('#shSem').value; shFac = $('#shFac').value; shSub = $('#shSub').value; shLoaded = false; paintShopFilters(); shExplore(); }
  if (t.id === 'anAn') { const r = $('#anFr'); if (r) r.hidden = !t.checked; $('#anNt').hidden = !t.checked; }
});
document.addEventListener('input', e => {
  const t = e.target;
  if (t.id === 'cin') window.M_FORGET('message'); else if (t.id === 'cmI') window.M_FORGET('comment');
  if (t.classList.contains('opt')) nv.opts[+t.dataset.i] = t.value;
  if (t.classList.contains('qzo')) nv.qz.opts[+t.dataset.i] = t.value;
  if (t.classList.contains('qzc')) nv.qz.clues[+t.dataset.i] = t.value;
  if (t.id === 'qzE') nv.qz.explain = t.value;
  if (t.id === 'lim') $('#limV').textContent = t.value;
  if (t.id === 'cs') { drawChats(); olChat(); }
  if (t.id === 'bq') { clearTimeout(bqT); bqT = setTimeout(rBuscar, 250); }
  if (t.id === 'auq') { clearTimeout(bqT); bqT = setTimeout(() => admUsers(t.value), 250); }
  if (t.id === 'mq') { clearTimeout(bqT); bqT = setTimeout(() => admUsers(t.value, '#mL', true), 250); }
  if (t.id === 'shq') { clearTimeout(shqT); shqT = setTimeout(() => { shQ = t.value.trim(); shLoaded = false; if (CUR === 'loja' && shTab === 'x') shExplore(); }, 300); }
  if ('money' in t.dataset) { const v = t.value.replace(/[^\d.,]/g, ''); if (v !== t.value) t.value = v; }
  if (t.id === 'anPr') { an.price = t.value; const f = $('#anFee'); if (f) f.textContent = feeH(); }
});
// Rascunho da publicação: qualquer mudança na tela já fica guardada (registrado por último, depois de nv ser atualizado).
['input', 'change', 'click'].forEach(k => document.addEventListener(k, e => { if (e.target.closest && e.target.closest('.nv')) saveNovo(); }));
// Ao sair do campo, "25" vira "25,00".
document.addEventListener('focusout', e => { const t = e.target; if (t.dataset && 'money' in t.dataset) { const c = cents(t.value); if (c != null) t.value = reais(c); } });
$('#cbar').addEventListener('submit', e => { e.preventDefault(); const i = $('#cin'), v = i.value.trim(); if (!v || !cv) return; i.value = ''; i.focus(); sendMsg(v); });
$('#lgForm').addEventListener('submit', submitLogin);
$('#edF').addEventListener('submit', e => { e.preventDefault(); saveProf(); });
$('#anF').addEventListener('submit', e => { e.preventDefault(); anPub(); });
$('#pwF').addEventListener('submit', e => { e.preventDefault(); act(async () => { const rec = window.M_RECOVERY; await api('POST', '/auth/password', { current: $('#pw0').value, next: $('#pw1').value }); recOff(); ME.has_password = true; toast('Senha alterada'); go(rec ? 'feed' : 'ajustes'); }, e.target); });
$('#tF').addEventListener('submit', submitTerms);
$('#lbx').addEventListener('click', lbxClose);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { ping(); qzTick(); tuLive(); if (CUR === 'conversa') pollConv(false); } });
const netState = () => { $('#offl').hidden = navigator.onLine !== false; if (navigator.onLine !== false) { if (ME) ping(); else if (NOBOOT) reboot(); } };
addEventListener('online', netState); addEventListener('offline', netState);

// Ícones estáticos
document.querySelectorAll('[data-i]').forEach(el => { if (el.tagName !== 'INPUT') el.insertAdjacentHTML('afterbegin', ic(el.dataset.i, +(el.dataset.s || 22))); });

// Início
orbit();
setMode(0);
instStart();
addEventListener('hashchange', onHash);
window.M_RECOVERY = !!ssGet('m_rec');
let leaving = false; // tocou em Sair
const byLink = /[?&#](code|access_token)=/.test(location.href); // o aviso de recuperação chega também às outras abas: só esta guarda
if (window.M_SB) bootT = setTimeout(() => { if (!ME && !CUR) { bootScr('<span class="ldr"></span>'); $('#s-rede').hidden = false; } }, 1500); // internet lenta: não deixa a tela vazia
api('GET', '/config').then(c => { CFG = c; $('#facSel').innerHTML = facOpts(''); setupGoogle(); $('#notCfg').hidden = c.configured; }).catch(() => {}).finally(async () => {
  let err;
  if (window.M_SB) {
    // Volta do Google, do link de confirmação ou de "esqueci a senha".
    window.M_SB.auth.onAuthStateChange((ev, s) => {
      if (ev === 'PASSWORD_RECOVERY') { window.M_RECOVERY = true; if (s && byLink) ssSet('m_rec', s.user.id); location.hash = 'senha'; }
      setTimeout(() => { // a biblioteca não pode ser chamada de dentro deste aviso
        if (!ME) { if (NOBOOT && (s || ev === 'INITIAL_SESSION' || ev === 'SIGNED_OUT')) boot(); return; }
        if (ev === 'SIGNED_OUT' && !leaving) { signedOut(); go('inicio'); toast('Sua sessão terminou. Entre de novo.'); } // senha trocada em outro aparelho, ou saiu em outra aba
        else if (s && s.user && s.user.id !== ME.id) location.reload(); // outra aba entrou com outra conta
      }, 0);
    });
    try { await window.M_SESSION(); } catch (e) { err = e; }
    const q = new URLSearchParams(location.search);
    if (q.has('error_description')) toast(q.get('error_description'));
    // Volta do Mercado Pago: ?pagamento=<código do pedido>
    if (/^[A-Za-z0-9_-]{8,200}$/.test(q.get('pagamento') || '')) { try { sessionStorage.setItem('m_pay_back', q.get('pagamento')); } catch { location.hash = 'pagamento/' + q.get('pagamento'); } }
    if (location.search) history.replaceState(null, '', location.pathname + location.hash);
  }
  boot(undefined, err);
});
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
