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
const hhmm = ts => new Date(ts).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

// ---------- API ----------
// As telas pedem "rotas"; o arquivo backend.js transforma cada uma em chamada ao Supabase.
async function api(method, url, body) {
  try { return await window.M_API(method, url, body); } catch (e) {
    if (e.status === 401 && ME) { ME = null; location.hash = 'inicio'; }
    throw e;
  }
}
const BASE = location.origin + location.pathname;
const fail = e => toast(e.message || String(e));

// ---------- Ícones (mesmos do protótipo) ----------
const I = {
home:'M3 10l9-7 9 7v10a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z',plus:'M12 5v14M5 12h14',plusq:'M4 4h16v16H4zM12 8v8M8 12h8',
chat:'M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z',user:'M20 21a8 8 0 0 0-16 0M12 13a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
up:'M7 10v11H3V10zM7 10l4-8a3 3 0 0 1 3 3v4h5.5a2 2 0 0 1 2 2.3l-1.4 8A2 2 0 0 1 18 21H7',
fofoca:'M3 10v4l11 5V5zM14 8h2a4 4 0 0 1 0 8h-2M6 15.5l1.5 4.5h3l-1-3.6',lockc:'M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4',
send:'M22 2L11 13M22 2l-7 20-4-9-9-4z',more:'M5 12h.01M12 12h.01M19 12h.01',flag:'M4 22V4M4 4h13l-2 4 2 4H4',
clip:'M21 11l-8.5 8.5a5 5 0 0 1-7-7L14 4a3.5 3.5 0 0 1 5 5l-8.5 8.5a2 2 0 0 1-3-3L15 7',
image:'M3 5h18v14H3zM3 16l5-5 5 5 3-3 5 5M15.5 9.5h.01',poll:'M5 20V10M12 20V4M19 20v-7',
file:'M14 3H6v18h12V7zM14 3v4h4M9 13h6M9 17h6',text:'M4 6h16M4 12h16M4 18h10',back:'M15 18l-6-6 6-6',
timer:'M12 8v5l3 2M12 22a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9 2h6',lock:'M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4',
shield:'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z',
eyeoff:'M3 3l18 18M10.6 6.1A9.8 9.8 0 0 1 12 6c6 0 10 6 10 6a17 17 0 0 1-3.2 3.8M6.6 6.6C3.8 8.4 2 12 2 12s4 6 10 6a9.6 9.6 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2',
mail:'M3 5h18v14H3zM3 6l9 7 9-7',bell:'M6 16v-5a6 6 0 0 1 12 0v5l2 2H4zM10 21h4',search:'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM21 21l-5-5',
camera:'M3 7h4l2-3h6l2 3h4v13H3zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',x:'M6 6l12 12M18 6L6 18',menu:'M4 6h16M4 12h16M4 18h16',
logout:'M9 21H4V3h5M16 17l5-5-5-5M21 12H9',grid:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',bookmark:'M6 3h12v18l-6-4-6 4z',
help:'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.7M12 17h.01',
school:'M2 9l10-5 10 5-10 5zM6 11v5c3 2 9 2 12 0v-5',check:'M5 12l5 5 9-10',dl:'M12 3v12M7 10l5 5 5-5M5 21h14',
edit:'M4 20h4L19 9l-4-4L4 16zM13 7l4 4',chev:'M9 6l6 6-6 6',star:'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z',
doc:'M7 3h10v18H7zM10 7h4',key:'M15 7a4 4 0 1 1-3.9 5H3v3h3v3h3v-3h2.1A4 4 0 0 1 15 7z',
users:'M16 21a6 6 0 0 0-12 0M10 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM22 21a6 6 0 0 0-4-5.6M16 4.2a4 4 0 0 1 0 7.6',trash:'M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14'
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
const anonAv = s => `<span class="anav" style="width:${s}px;height:${s}px">${ic('eyeoff', Math.round(s * .45))}</span>`;
const ringAv = (u, s) => { const st = u.presence && u.presence.state; return `<span class="rg ${st === 'online' ? 'on' : st === 'recent' ? 'rc' : ''}">${av(u, s)}${st === 'online' ? '<i></i>' : ''}</span>`; };
function seen(u) {
  if (!u.presence) return '';
  const p = u.presence; if (p.state === 'online') return 'Online agora';
  const m = Math.round((Date.now() - p.last_seen) / 60000);
  return m < 60 ? `Visto há ${m} min` : m < 1440 ? `Visto há ${Math.round(m / 60)} h` : m < 2880 ? 'Visto ontem' : `Visto há ${Math.round(m / 1440)} dias`;
}

// ---------- Estado ----------
let ME = null, CFG = { faculties: [], maxFileMb: 20 };
const PC = new Map(); // cache de publicações exibidas

// ---------- Folha (sheet) e aviso ----------
const shw = $('#shw'), sh = $('#sheet');
function sheet(h) { sh.innerHTML = h; shw.hidden = false; const f = sh.querySelector('input[type=text],textarea,button,input'); if (f) f.focus(); }
const close = () => { shw.hidden = true; };
shw.addEventListener('click', e => { if (e.target === shw) close(); });
addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
let tt;
function toast(m) { const t = $('#toast'); t.textContent = m; t.hidden = false; clearTimeout(tt); tt = setTimeout(() => { t.hidden = true; }, 3000); }
const loading = el => { el.innerHTML = '<span class="ldr" aria-label="Carregando"></span>'; };
const empty = (t, s = '') => `<div class="empty"><b>${t}</b>${s ? `<span>${s}</span>` : ''}</div>`;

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
function whoH(q, s = 44) {
  if (q.anon) return { img: anonAv(s), name: '<b>Anônimo</b>', sub: q.anon_faculty ? esc(q.anon_faculty) : 'Faculdade oculta' };
  const u = q.author;
  return { img: `<a href="#perfil/${u.id}" aria-label="Perfil de ${esc(u.name)}">${av(u, s)}</a>`, name: `<a href="#perfil/${u.id}" style="color:inherit;text-decoration:none"><b>${esc(u.name)}</b></a>${u.verified ? badge() : ''}`, sub: '@' + esc(u.username) + (u.faculty ? ' · ' + esc(u.faculty) : '') };
}
function actsH(q) {
  const lock = !q.comments_open;
  return `<button class="ac ${q.my === 1 ? 'on' : ''}" data-a="up" data-id="${q.id}" aria-label="Gostei" aria-pressed="${q.my === 1}">${ic('up', 20)}${fmt(q.up)}</button>`
  + `<button class="ac dn ${q.my === -1 ? 'on' : ''}" data-a="dn" data-id="${q.id}" aria-label="Não gostei" aria-pressed="${q.my === -1}">${ic('down', 20)}${fmt(q.dn)}</button>`
  + `<button class="ac fo ${q.my_fofoca ? 'on' : ''}" data-a="fo" data-id="${q.id}" aria-label="Marcar como fofoca" aria-pressed="${q.my_fofoca}">${ic('fofoca', 16)}Fofoca${q.fofoca ? ' ' + fmt(q.fofoca) : ''}</button>`
  + `<button class="ac ${lock ? 'off' : ''}" data-a="cmt" data-id="${q.id}" aria-label="Comentários">${ic(lock ? 'lockc' : 'chat', 20)}${lock ? '' : fmt(q.comment_count)}</button>`
  + `<button class="ac ${q.anon || q.mine ? 'off' : ''}" data-a="msg" data-id="${q.id}" aria-label="Enviar mensagem ao autor">${ic('send', 20)}</button>`;
}
function postH(q) {
  PC.set(q.id, q);
  if (q.hidden) return `<article class="post hid" id="p${q.id}">${ic('eyeoff')}<div><b>Publicação ocultada</b><p>${q.hidden_reason === 'auto' ? 'Ocultada automaticamente após várias denúncias. A moderação está revisando.' : 'Ocultada pela moderação.'}</p></div></article>`;
  const w = whoH(q);
  let m = '';
  if (q.type === 'photo' && q.file) m = `<img class="ph-img" src="${esc(q.file.url)}" alt="Foto publicada" loading="lazy">`;
  else if (q.file) m = fileH(q.file);
  if (q.type === 'poll' && q.poll) m += pollH(q);
  return `<article class="post" id="p${q.id}"><header class="ph">${w.img}<div class="pm"><div class="pn">${w.name}${q.fofoca > 0 ? `<span class="fof">${ic('fofoca', 14)}Fofoca</span>` : ''}</div><div class="ps">${w.sub} · <a href="#post/${q.id}" style="color:inherit;text-decoration:none">${rel(q.created_at)}</a></div></div><button class="ib" data-a="more" data-id="${q.id}" aria-label="Mais opções">${ic('more')}</button></header>${q.text ? `<div class="pt">${esc(q.text)}</div>` : '<div style="height:10px"></div>'}${m}<div class="acts">${actsH(q)}</div></article>`;
}
const rePost = q => { PC.set(q.id, q); document.querySelectorAll('#p' + q.id).forEach(el => { el.outerHTML = postH(q); }); };

let feedMore = false, feedLast = 0;
async function rFeed() {
  const L = $('#feedL'); if (!L.children.length) loading(L);
  rOnlineStrip();
  try {
    const d = await api('GET', '/posts');
    feedMore = d.more; feedLast = d.posts.length ? d.posts[d.posts.length - 1].id : 0;
    L.innerHTML = d.posts.length ? d.posts.map(postH).join('') + moreBtn() : empty('Nada por aqui ainda', 'Seja a primeira pessoa a compartilhar um resumo, uma dúvida ou uma prova.');
  } catch (e) { L.innerHTML = empty('Não foi possível carregar', esc(e.message)); }
}
const moreBtn = () => feedMore ? '<button class="btn gh sm more" data-a="feedMore">Carregar mais</button>' : '';
async function feedMoreLoad(b) {
  b.disabled = true;
  try { const d = await api('GET', '/posts?before=' + feedLast); feedMore = d.more; if (d.posts.length) feedLast = d.posts[d.posts.length - 1].id; b.outerHTML = d.posts.map(postH).join('') + moreBtn(); } catch (e) { fail(e); b.disabled = false; }
}
async function rOnlineStrip() {
  try {
    const d = await api('GET', '/users?filter=online');
    const l = d.users.filter(u => !u.me);
    $('#olWrap').hidden = !l.length;
    $('#olS').innerHTML = l.map(u => `<a href="#perfil/${u.id}">${ringAv(u, 52)}<span>${esc(u.name.split(' ')[0])}</span></a>`).join('');
  } catch { $('#olWrap').hidden = true; }
}

async function rPost(id) {
  const C = $('#postC'); loading(C);
  try { C.innerHTML = postH(await api('GET', '/posts/' + id)); } catch (e) { C.innerHTML = empty('Publicação indisponível', esc(e.message)); }
}

// ---------- Comentários ----------
async function cmSheet(q) {
  sheet('<h3>Comentários</h3><span class="ldr"></span>');
  let list = [];
  try { list = await api('GET', `/posts/${q.id}/comments`); } catch (e) { sheet(`<h3>Comentários</h3><p class="mut">${esc(e.message)}</p>`); return; }
  const canDel = c => c.mine || q.mine || (ME.role !== 'user');
  const lh = list.length ? `<div class="cms">${list.map(c => `<div class="cm">${c.anon_author ? anonAv(36) : av(c.author, 36)}<div><b>${c.anon_author ? 'Autor (anônimo)' : esc(c.author.name)}</b>${c.author && c.author.verified ? badge(14) : ''}<small>${rel(c.created_at)}</small>${canDel(c) ? `<button class="x" data-a="cmDel" data-id="${c.id}" data-p="${q.id}">apagar</button>` : ''}<p>${esc(c.text)}</p></div></div>`).join('')}</div>` : '<p class="mut">Nenhum comentário ainda.</p>';
  const lockMsg = q.anon && !q.comments_open ? 'Publicação anônima: comentários desativados.' : 'O autor travou os comentários desta publicação.';
  sheet(`<h3>Comentários</h3>${!q.comments_open ? `<div class="lockd">${ic('lockc', 20)}${lockMsg}</div>` : ''}${lh}${q.comments_open ? `<form class="cmf" id="cmF"><input type="text" id="cmI" placeholder="Escreva um comentário" aria-label="Escreva um comentário" autocomplete="off" maxlength="1000"><button class="send" type="submit" aria-label="Comentar">${ic('send', 20)}</button></form>` : ''}`);
  const f = $('#cmF');
  if (f) {
    $('#cmI').focus();
    f.addEventListener('submit', async e => {
      e.preventDefault(); const v = $('#cmI').value.trim(); if (!v) return;
      try { await api('POST', `/posts/${q.id}/comments`, { text: v }); const nq = await api('GET', '/posts/' + q.id); rePost(nq); cmSheet(nq); } catch (er) { fail(er); }
    });
  }
}

// ---------- Ranking ----------
let rk = 'week';
async function rRank() {
  document.querySelectorAll('#rkC .chip').forEach(c => c.classList.toggle('on', c.dataset.k === rk));
  const L = $('#rkL'); loading(L);
  try {
    const l = await api('GET', '/ranking?period=' + rk);
    L.innerHTML = l.length ? l.map((q, i) => {
      PC.set(q.id, q);
      const w = whoH(q, 28), pc = Math.round(q.up / ((q.up + q.dn) || 1) * 100);
      return `<li><span class="pos">${i + 1}º</span><div><div class="ps" style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">${w.name} · ${w.sub}</div><a href="#post/${q.id}" style="color:inherit;text-decoration:none"><p>${esc(q.text || (q.file ? q.file.name : ''))}</p></a><div class="bar"><i style="width:${pc}%"></i></div><small>${fmt(q.up)} gostei · ${fmt(q.dn)} não gostei · ${pc}% acharam útil</small></div></li>`;
    }).join('') : `<li style="background:none">${empty('Ainda sem ranking neste período', 'Os posts com mais Gostei (menos Não gostei) aparecem aqui.')}</li>`;
  } catch (e) { L.innerHTML = empty('Não foi possível carregar', esc(e.message)); }
}

// ---------- Comunidade ----------
let tu = 'online';
async function rTurma() {
  document.querySelectorAll('#tuC .chip').forEach(c => c.classList.toggle('on', c.dataset.k === tu));
  const L = $('#tuL'); loading(L);
  try {
    const d = await api('GET', '/users?filter=' + tu);
    const num = tu === 'top';
    const you = tu !== 'top' ? `<div class="you">${ic(ME.show_online ? 'users' : 'eyeoff', 20)}<div>${ME.show_online ? 'Você aparece como <b>online</b> para os outros estudantes.' : 'Seu status online está <b>oculto</b>. Você também não vê quando os outros foram vistos por último.'}</div><a href="#ajustes">Mudar</a></div>` : '';
    const l = d.users;
    L.innerHTML = you + (l.length ? `<ul class="stl">${l.map((u, i) => `<li><a class="st ${num && i < 3 ? 'g' + (i + 1) : ''}" href="#perfil/${u.id}" style="text-decoration:none">${num ? `<span class="n">${i + 1}</span>` : ''}${ringAv(u, 52)}<span class="m"><b>${esc(u.name)}${u.me ? ' (você)' : ''}${u.verified ? badge() : ''}</b><small>${ic('school', 14)}${u.faculty ? esc(u.faculty) : 'Faculdade não informada'}</small>${u.presence ? `<span class="sta ${u.presence.state === 'online' ? '' : 'off'}">${seen(u)}</span>` : ''}</span><span class="ct"><b>${fmt(u.week_likes)}</b><br><span>gostei na semana</span></span></a></li>`).join('')}</ul>`
      : empty(tu === 'online' ? 'Ninguém online agora' : tu === 'recent' ? 'Ninguém visto recentemente' : 'Ainda sem destaques nesta semana', d.hidden_self && tu !== 'top' ? 'Ligue “Mostrar quando estou online” para ver o status dos outros.' : ''));
  } catch (e) { L.innerHTML = empty('Não foi possível carregar', esc(e.message)); }
}

let bqT;
async function rBuscar() {
  const q = $('#bq').value.trim(); const L = $('#bL');
  if (!q) { L.innerHTML = empty('Encontre estudantes', 'Busque pelo nome, @usuário ou faculdade para ver o perfil ou conversar.'); return; }
  try {
    const d = await api('GET', '/users?q=' + encodeURIComponent(q));
    L.innerHTML = d.users.length ? `<ul class="cl">${d.users.map(u => `<li><a href="#perfil/${u.id}">${ringAv(u, 48)}<div><b>${esc(u.name)}${u.verified ? badge() : ''}</b><span>@${esc(u.username)}${u.faculty ? ' · ' + esc(u.faculty) : ''}</span></div></a></li>`).join('')}</ul>` : empty('Ninguém encontrado');
  } catch (e) { L.innerHTML = empty('Erro na busca', esc(e.message)); }
}

// ---------- Nova publicação ----------
const nv = { type: 'text', file: null, preview: '', opts: ['', ''] };
const TY = [['text', 'Texto', 'text'], ['photo', 'Foto', 'image'], ['file', 'Arquivo', 'file'], ['poll', 'Enquete', 'poll']];
function rNovo() {
  $('#types').innerHTML = TY.map(t => `<button type="button" class="${nv.type === t[0] ? 'on' : ''}" data-a="ty" data-k="${t[0]}" aria-pressed="${nv.type === t[0]}">${ic(t[2])}${t[1]}</button>`).join('');
  $('#txtL').textContent = nv.type === 'poll' ? 'Pergunta da enquete' : 'Texto';
  let x = '';
  if (nv.type === 'photo') x = `<label class="drop">${nv.preview ? `<img src="${nv.preview}" alt="Prévia da foto">` : ic('image', 32)}<span>${nv.preview ? 'Toque para trocar a foto' : 'Toque para escolher uma foto'}</span><input type="file" id="nvImg" accept="image/jpeg,image/png,image/webp,image/gif"></label>`;
  if (nv.type === 'file') x = `<label class="drop">${nv.file ? fileH({ name: nv.file.name, size: nv.file.size }, false) : ic('file', 32)}<span>${nv.file ? 'Toque para trocar o arquivo' : `PDF, Word, PowerPoint ou Excel, até ${CFG.maxFileMb} MB`}</span><input type="file" id="nvFile" accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt"></label>`;
  if (nv.type === 'poll') x = `<div class="opts">${nv.opts.map((o, i) => `<label class="fld">Opção ${i + 1}<input type="text" class="opt" data-i="${i}" value="${esc(o)}" placeholder="Escreva a opção" maxlength="80"></label>`).join('')}${nv.opts.length < 6 ? '<button type="button" class="btn gh" data-a="addopt">Adicionar opção</button>' : ''}</div>`;
  $('#extra').innerHTML = x;
  $('#facS').textContent = ME.faculty ? `Aparece “Anônimo · ${ME.faculty}”.` : 'Você não informou faculdade no perfil.';
  rPrev();
}
function rPrev() {
  const an = $('#anon').checked, sf = $('#showFac').checked;
  $('#facRow').hidden = !an || !ME.faculty;
  $('#cmS').textContent = $('#cmOk').checked ? 'Comentários abertos. Você pode travar depois.' : (an ? 'Anônimo: comentários desligados por padrão.' : 'Comentários travados.');
  $('#anonNote').hidden = !an;
  const w = whoH(an ? { anon: 1, anon_faculty: sf ? ME.faculty : '' } : { author: ME });
  $('#prev').innerHTML = `<div class="ph">${w.img}<div class="pm"><div class="pn">${w.name}</div><div class="ps">${w.sub} · agora</div></div></div>`;
}
function resetNovo() { $('#txt').value = ''; nv.type = 'text'; nv.file = null; nv.preview = ''; nv.opts = ['', '']; $('#anon').checked = false; $('#cmOk').checked = true; $('#showFac').checked = true; }
async function publish() {
  const fd = new FormData();
  fd.append('type', nv.type); fd.append('text', $('#txt').value.trim());
  fd.append('anon', $('#anon').checked ? '1' : '0'); fd.append('show_faculty', $('#showFac').checked ? '1' : '0');
  fd.append('comments_open', $('#cmOk').checked ? '1' : '0');
  if (nv.type === 'poll') fd.append('options', JSON.stringify(nv.opts.map(s => s.trim()).filter(Boolean)));
  if ((nv.type === 'photo' || nv.type === 'file') && nv.file) fd.append('file', nv.file);
  const b = $('#pubB'); b.disabled = true; b.textContent = 'Enviando…';
  try {
    const an = $('#anon').checked;
    await api('POST', '/posts', fd);
    resetNovo(); location.hash = 'feed'; toast(an ? 'Publicado como anônimo' : 'Publicado');
  } catch (e) { fail(e); } finally { b.disabled = false; b.textContent = 'Publicar'; }
}

// ---------- Chat ----------
let convs = [];
async function rChats() {
  const L = $('#chatL'); if (!convs.length) loading(L);
  try { convs = await api('GET', '/conversations'); drawChats(); } catch (e) { L.innerHTML = empty('Não foi possível carregar', esc(e.message)); }
}
function drawChats() {
  const q = ($('#cs').value || '').toLowerCase();
  const l = convs.filter(c => c.other.name.toLowerCase().includes(q));
  $('#chatL').innerHTML = l.length ? l.map(c => `<li><a href="#conversa/${c.id}">${ringAv(c.other, 52)}<div><b>${esc(c.other.name)}${c.other.verified ? badge() : ''}</b><span>${c.timer ? ic('timer', 14) : ''}${esc(c.last)}</span></div><em>${rel(c.last_at)}${c.unread ? `<span class="un">${c.unread}</span>` : ''}</em></a></li>`).join('')
    : `<li>${empty(convs.length ? 'Nenhuma conversa encontrada' : 'Nenhuma conversa ainda', 'Toque no lápis acima ou no perfil de alguém para começar.')}</li>`;
}

let cv = null, cvLast = 0, cvPoll = null;
const TIMERS = [[0, 'Desligado'], [3600, '1 hora'], [86400, '24 horas'], [604800, '7 dias']];
const tLabel = s => (TIMERS.find(t => t[0] === s) || [0, 'Desligado'])[1];
async function rConv(id) {
  stopConv();
  $('#msgs').innerHTML = '<span class="ldr"></span>'; $('#cvH').innerHTML = '';
  try {
    cv = await api('GET', '/conversations/' + id);
    const u = cv.other;
    $('#cvH').innerHTML = `<a href="#perfil/${u.id}">${av(u, 40)}</a><div><b>${esc(u.name)}${u.verified ? badge() : ''}</b><small>${u.faculty ? esc(u.faculty) : ''}${u.faculty && seen(u) ? ' · ' : ''}${esc(seen(u).replace('Online agora', 'online'))}</small></div>`;
    $('#msgs').innerHTML = ''; cvLast = 0;
    await pollConv(true);
    cvPoll = setInterval(() => pollConv(false), 3000);
  } catch (e) { $('#msgs').innerHTML = empty('Conversa indisponível', esc(e.message)); }
}
function stopConv() { if (cvPoll) clearInterval(cvPoll); cvPoll = null; }
async function pollConv(first) {
  if (!cv || document.hidden && !first) return;
  try {
    const d = await api('GET', `/conversations/${cv.id}/messages?after=${cvLast}`);
    cv.timer = d.timer; $('#tmrB').innerHTML = ic('timer', 16) + tLabel(d.timer);
    const vis = new Set(d.visible);
    document.querySelectorAll('#msgs [data-m]').forEach(el => { if (!vis.has(+el.dataset.m)) el.remove(); });
    if (d.messages.length) {
      const atBottom = innerHeight + scrollY >= document.body.scrollHeight - 80;
      $('#msgs').insertAdjacentHTML('beforeend', d.messages.map(msgH).join(''));
      cvLast = d.messages[d.messages.length - 1].id;
      if (first || atBottom) requestAnimationFrame(() => scrollTo(0, document.body.scrollHeight));
    } else if (first) $('#msgs').innerHTML = `<div class="sys">${ic('lock', 16)}Início da conversa. Diga oi!</div>`;
    if (first) ping();
  } catch { /* tenta de novo no próximo ciclo */ }
}
function msgH(m) {
  if (m.kind === 'sys') return `<div class="sys" data-m="${m.id}">${ic('timer', 16)}${esc(m.text)}</div>`;
  let c = '';
  if (m.file && m.file.image) c = `<a href="${esc(m.file.url)}" target="_blank" rel="noopener"><img src="${esc(m.file.url)}" alt="Foto enviada" loading="lazy"></a>`;
  else if (m.file) c = fileH(m.file);
  if (m.text) c += esc(m.text);
  return `<div class="msg ${m.mine ? 'me' : ''}" data-m="${m.id}">${c}<span class="mt">${m.timer ? ic('timer', 12) : ''}${hhmm(m.created_at)}${m.mine ? `<button class="x" data-a="mDel" data-id="${m.id}">apagar</button>` : ''}</span></div>`;
}
async function sendMsg(text, file) {
  if (!cv) return;
  const fd = new FormData(); fd.append('text', text || ''); if (file) fd.append('file', file);
  try {
    const m = await api('POST', `/conversations/${cv.id}/messages`, fd);
    const s = $('#msgs .sys'); if (s && s.textContent.startsWith('Início da conversa')) s.remove();
    if (m.id > cvLast) { $('#msgs').insertAdjacentHTML('beforeend', msgH(m)); cvLast = m.id; }
    scrollTo(0, document.body.scrollHeight);
  } catch (e) { fail(e); }
}
async function openChatWith(userId) {
  try { const r = await api('POST', '/conversations', { user_id: userId }); location.hash = 'conversa/' + r.id; } catch (e) { fail(e); }
}

// ---------- Perfil ----------
let pfTab = 'g', pfUser = null;
async function rProf(id) {
  const own = !id || id === String(ME.id);
  const C = $('#pfC'); loading(C);
  $('#pfTop').innerHTML = own
    ? `<h2 style="font:700 20px Inter,sans-serif">${esc(ME.username)}</h2><a class="ib" href="#novo" aria-label="Nova publicação">${ic('plusq')}</a><a class="ib" href="#ajustes" aria-label="Menu e configurações">${ic('menu')}</a>`
    : `<button class="ib" data-a="back" aria-label="Voltar">${ic('back')}</button><h2 style="font:700 20px Inter,sans-serif" id="pfUn"></h2>`;
  if (own) pfTab = pfTab || 'g'; else pfTab = 'g';
  try {
    const d = await api('GET', '/users/' + (own ? ME.id : id));
    pfUser = d.user;
    if (!own) $('#pfUn').textContent = d.user.username;
    let list = d.posts;
    if (own && pfTab === 'a') list = await api('GET', '/me/anon-posts');
    if (own && pfTab === 's') list = await api('GET', '/me/saved');
    const u = d.user;
    const TB = ['linear-gradient(140deg,#efe4ff,#ffd9ea)', 'linear-gradient(140deg,#ffe3f0,#fff)', 'linear-gradient(140deg,#dcd0ff,#f6efff)', 'linear-gradient(140deg,#ffd2e6,#ead9ff)'];
    const ik = { file: 'file', poll: 'poll', text: 'text', photo: 'image' };
    const tiles = list.map((q, i) => { PC.set(q.id, q); return q.hidden ? `<a class="tile" href="#post/${q.id}" style="background:var(--lil)">${ic('eyeoff', 20)}<span>Ocultada</span></a>`
      : q.type === 'photo' && q.file ? `<a class="tile ph" href="#post/${q.id}"><img src="${esc(q.file.url)}" alt="" loading="lazy"></a>`
        : `<a class="tile" href="#post/${q.id}" style="background:${TB[i % 4]}">${ic(ik[q.type], 20)}<span>${esc(q.text || (q.file ? q.file.name : ''))}</span></a>`; }).join('');
    C.innerHTML = `<div class="pf"><div class="pf-h"><div class="pf-av">${av(u, 86)}${own ? `<label aria-label="Trocar foto">${ic('camera', 16)}<input type="file" id="avIn" accept="image/jpeg,image/png,image/webp"></label>` : ''}</div><div class="stats"><div><b>${fmt(d.stats.posts)}</b><span>publicações</span></div><div><b>${fmt(d.stats.likes)}</b><span>gostei recebidos</span></div><div><b>${d.stats.rank ? d.stats.rank + 'º' : '–'}</b><span>no ranking da semana</span></div></div></div>
      <h3>${esc(u.name)}${u.verified ? badge() : ''}</h3>${u.faculty || u.semester ? `<div class="fac">${ic('school', 16)}${esc([u.faculty, u.semester].filter(Boolean).join(' · '))}</div>` : ''}${u.bio ? `<p>${esc(u.bio)}</p>` : ''}${!own && seen(u) ? `<p class="hint">${esc(seen(u))}</p>` : ''}
      ${own && ME.verify_status === 'pending' ? `<a class="pend" href="#selo" style="text-decoration:none">${ic('timer', 16)}Pedido de selo enviado. Aguardando análise.</a>` : ''}
      <div class="pfb">${own ? '<a class="btn gh" href="#editar">Editar perfil</a><button class="btn gh" data-a="share">Compartilhar perfil</button>' : `<button class="btn" data-a="chatWith" data-id="${u.id}">${ic('chat', 18)}Mensagem</button><button class="btn gh" data-a="share">Compartilhar</button>`}</div></div>
      ${own ? `<div class="tabs"><button class="${pfTab === 'g' ? 'on' : ''}" data-a="pt" data-k="g" aria-label="Publicações">${ic('grid')}</button><button class="${pfTab === 's' ? 'on' : ''}" data-a="pt" data-k="s" aria-label="Salvos">${ic('bookmark')}</button><button class="${pfTab === 'a' ? 'on' : ''}" data-a="pt" data-k="a" aria-label="Minhas anônimas">${ic('eyeoff')}</button></div>` : '<div class="tabs" style="grid-template-columns:1fr"><button class="on" aria-label="Publicações">' + ic('grid') + '</button></div>'}
      ${pfTab === 'a' ? `<div class="gnote">${ic('lock', 16)}Só você vê suas publicações anônimas aqui.</div>` : pfTab === 's' ? `<div class="gnote">${ic('lock', 16)}Só você vê o que salvou.</div>` : ''}
      ${list.length ? `<div class="grid">${tiles}</div>` : empty(pfTab === 's' ? 'Nada salvo ainda' : pfTab === 'a' ? 'Nenhuma publicação anônima' : 'Nenhuma publicação ainda')}`;
  } catch (e) { C.innerHTML = empty('Perfil indisponível', esc(e.message)); }
}

function rEditar() {
  const f = $('#edF');
  f.innerHTML = `<label class="fld">Nome<input id="edN" maxlength="60" value="${esc(ME.name)}"></label>
    <label class="fld">Nome de usuário<input id="edU" maxlength="24" value="${esc(ME.username)}" autocapitalize="none"></label>
    <label class="fld">Faculdade<select id="edF2">${facOpts(ME.faculty)}</select><small class="mut">Aparece nas suas publicações. Em post anônimo você escolhe se mostra.</small></label>
    <label class="fld">Semestre (opcional)<input id="edS" maxlength="30" value="${esc(ME.semester)}" placeholder="Ex.: 5º semestre"></label>
    <label class="fld">Bio<textarea id="edB" maxlength="300" style="min-height:90px">${esc(ME.bio)}</textarea></label>
    <button class="btn w" type="submit">Salvar</button>`;
}
const facOpts = sel => `<option value="">Prefiro não informar</option>` + CFG.faculties.map(x => `<option ${x === sel ? 'selected' : ''}>${esc(x)}</option>`).join('') + (sel && !CFG.faculties.includes(sel) ? `<option selected>${esc(sel)}</option>` : '');
async function saveProf() {
  try {
    ME = await api('PATCH', '/me', { name: $('#edN').value, username: $('#edU').value, faculty: $('#edF2').value, semester: $('#edS').value, bio: $('#edB').value });
    paintMe(); toast('Perfil atualizado'); location.hash = 'perfil';
  } catch (e) { fail(e); }
}

// ---------- Configurações ----------
function rCfg() {
  const isMod = ME.role === 'mod' || ME.role === 'admin';
  const S = [
    ['Sua conta', [['user', 'Editar perfil', '', '#editar'], ['key', 'Senha e segurança', '', '#senha']]],
    ['Como você usa', [['bookmark', 'Salvos', '', 'saved'], ['users', 'Buscar estudantes', '', '#buscar']]],
    ['Verificação', [['star', ME.verified ? 'Perfil verificado' : 'Pedir selo de verificado', ME.verified ? '✓' : ME.verify_status === 'pending' ? 'Em análise' : '', '#selo']]],
    ...(isMod ? [['Moderação', [['shield', 'Painel de moderação', ME.role === 'admin' ? 'Admin' : 'Moderador', '#admin']]]] : []),
    ['Suporte', [['doc', 'Termos de uso e privacidade', '', 'termos.html']]],
  ];
  $('#cfgL').innerHTML = `<div class="sec"><h4>Privacidade</h4><label class="cfgsw">${ic('users')}<span>Mostrar quando estou online<small>Se desligar, ninguém vê seu status e você também não vê o dos outros.</small></span><span class="sw" style="flex:none"><input type="checkbox" id="onSw" ${ME.show_online ? 'checked' : ''} aria-label="Mostrar quando estou online"><span></span></span></label></div>`
    + S.map(s => `<div class="sec"><h4>${s[0]}</h4>${s[1].map(r => /^#|\.html$/.test(r[3]) ? `<a class="lnk" href="${r[3]}">${ic(r[0])}<span>${r[1]}</span><small>${r[2]}</small>${ic('chev', 18)}</a>` : `<button class="lnk" data-a="${r[3]}">${ic(r[0])}<span>${r[1]}</span><small>${r[2]}</small>${ic('chev', 18)}</button>`).join('')}</div>`).join('')
    + `<div class="sec"><button class="lnk red" data-a="logout">${ic('logout')}<span>Sair</span></button><p class="hint" style="padding:6px">Conectado como ${esc(ME.email)}</p></div>`;
}
function rSenha() { $('#pwCur').hidden = !ME.has_password || !!window.M_RECOVERY; $('#pwT').textContent = window.M_RECOVERY ? 'Criar nova senha' : 'Senha e segurança'; $('#pw0').value = ''; $('#pw1').value = ''; }

function rSelo() {
  const p = ME.verify_status === 'pending', v = ME.verified;
  const st = [['Faça o pedido aqui', 'Um toque no botão abaixo.'], ['Envie seus documentos por e-mail', 'Carteirinha de estudante ou comprovante de matrícula, e um documento com foto.'], ['A administração analisa', 'Conferência manual, normalmente em poucos dias.'], ['Selo liberado', 'O selo aparece ao lado do seu nome em todo o app.']];
  const done = v ? 4 : p ? 1 : 0;
  $('#seloC').innerHTML = `<div class="seal">${badge(64)}<h3 style="font-size:24px">${v ? 'Seu perfil é verificado' : 'Mostre que você é estudante de verdade'}</h3><p class="mut">Perfis verificados passam mais confiança nos resumos e provas que compartilham.</p></div>
  <ol class="steps">${st.map((s, i) => `<li class="${i < done ? 'ok' : ''}"><i>${i < done ? ic('check', 16) : i + 1}</i><div><b>${s[0]}</b><span>${s[1]}</span></div></li>`).join('')}</ol>
  ${v ? '' : p ? `<div class="box"><div class="row">${ic('mail')}<div><b>Envie para ${esc(CFG.verifyEmail)}</b><small>Use o e-mail da sua conta (${esc(ME.email)}) no assunto.</small></div></div></div><button class="btn gh w" data-a="selo0">Cancelar pedido</button>`
    : `${ME.verify_status === 'rejected' ? '<p class="err">Seu último pedido foi recusado. Você pode pedir de novo com outros documentos.</p>' : ''}<button class="btn w" data-a="selo1">Pedir selo de verificado</button>`}`;
}

// ---------- Painel admin / moderação ----------
let at = 'den';
async function rAdmin() {
  if (ME.role === 'user') { location.hash = 'feed'; return; }
  const isAdmin = ME.role === 'admin';
  const tabs = [['den', 'Denúncias'], ...(isAdmin ? [['selos', 'Selos'], ['mods', 'Equipe'], ['users', 'Usuários']] : [])];
  if (!tabs.some(t => t[0] === at)) at = 'den';
  $('#atB').style.gridTemplateColumns = `repeat(${tabs.length},1fr)`;
  $('#atB').innerHTML = tabs.map(t => `<button class="${at === t[0] ? 'on' : ''}" data-a="at" data-k="${t[0]}">${t[1]}</button>`).join('');
  const C = $('#admC'); loading(C);
  try {
    if (at === 'den') {
      const [sum, list] = await Promise.all([api('GET', '/admin/summary'), api('GET', '/admin/reports')]);
      C.innerHTML = (isAdmin ? `<div class="ad"><label class="rng" for="lim"><b>Ocultar automaticamente com <span id="limV">${sum.report_threshold}</span> denúncias</b><input type="range" id="lim" min="2" max="30" value="${sum.report_threshold}"></label></div>` : '')
        + (list.length ? list.map(d => { const q = d.post; PC.set(q.id, q); const who = q.anon ? 'Anônimo' : '@' + q.author.username;
          return `<div class="ad"><div class="ad-h"><span class="tag p">${d.count} ${d.count === 1 ? 'denúncia' : 'denúncias'}</span>${d.auto_hidden ? '<span class="tag">Ocultado automaticamente</span>' : q.hidden ? '<span class="tag">Ocultado</span>' : ''}<span class="mut">${esc(Object.entries(d.reasons).map(([r, n]) => n > 1 ? `${r} (${n})` : r).join(', '))}</span></div>
          <p>${esc(q.text || '')}</p>${q.file ? (q.file.image ? `<img class="ph-img" src="${esc(q.file.url)}" alt="Foto denunciada">` : fileH(q.file)) : ''}
          <p class="mut" style="font-size:14px" id="who${q.id}">Autor: ${esc(who)}</p>
          <div class="ad-b">${q.anon && isAdmin ? `<button class="btn gh sm" data-a="reveal" data-id="${q.id}">Ver autor real</button>` : ''}${q.hidden ? '' : `<button class="btn gh sm" data-a="admHide" data-id="${q.id}">Ocultar</button>`}<button class="btn gh sm" data-a="keep" data-id="${q.id}">${q.hidden ? 'Restaurar' : 'Manter'}</button><button class="btn sm" data-a="rm" data-id="${q.id}">Remover</button></div></div>`; }).join('') : empty('Nenhuma denúncia pendente', 'Tudo em ordem por aqui.'));
    } else if (at === 'selos') {
      const l = await api('GET', '/admin/verifications');
      C.innerHTML = `<p class="hint" style="padding:0 16px 10px">Confira os documentos que chegaram em ${esc(CFG.verifyEmail)} antes de liberar.</p>` + (l.length ? l.map(u => `<div class="ad"><div class="who">${av(u, 44)}<div><b>${esc(u.name)}</b><small>@${esc(u.username)}${u.faculty ? ' · ' + esc(u.faculty) : ''} · ${esc(u.email)}</small><small>Pedido ${rel(u.requested_at)}</small></div></div><div class="ad-b"><button class="btn sm" data-a="ok" data-id="${u.id}">Liberar selo</button><button class="btn gh sm" data-a="no" data-id="${u.id}">Recusar</button></div></div>`).join('') : empty('Nenhum pedido de selo pendente'));
    } else if (at === 'mods') {
      const l = await api('GET', '/admin/users?role=mod');
      C.innerHTML = (l.length ? l.map(u => `<div class="ad"><div class="who">${av(u, 44)}<div><b>${esc(u.name)}</b><small>Moderador(a)${u.faculty ? ' · ' + esc(u.faculty) : ''}</small></div><button class="btn gh sm" data-a="unmod" data-id="${u.id}">Remover</button></div></div>`).join('') : empty('Nenhum moderador ainda', 'Moderadores podem ocultar publicações e analisar denúncias.'))
        + `<div style="padding:0 12px"><button class="btn w" data-a="addmod">Nomear moderador</button></div>`;
    } else {
      C.innerHTML = `<div style="padding:0 12px 10px" class="inl"><input type="search" id="auq" placeholder="Buscar por nome, @usuário ou e-mail" aria-label="Buscar usuário"></div><div id="auL"></div>`;
      admUsers('');
    }
  } catch (e) { C.innerHTML = empty('Não foi possível carregar', esc(e.message)); }
}
async function admUsers(q, target = '#auL', pick = false) {
  try {
    const l = await api('GET', '/admin/users?q=' + encodeURIComponent(q));
    $(target).innerHTML = l.length ? l.map(u => pick
      ? `<button class="nw" data-a="mod" data-id="${u.id}">${av(u, 36)}<div><b>${esc(u.name)}</b><small>@${esc(u.username)} · ${esc(u.email)}</small></div></button>`
      : `<div class="ad"><div class="who">${av(u, 44)}<div><b>${esc(u.name)}${u.verified ? badge() : ''}</b><small>@${esc(u.username)} · ${esc(u.email)}</small><small>${u.role === 'admin' ? 'Administrador' : u.role === 'mod' ? 'Moderador(a)' : 'Estudante'}${u.banned ? ' · <b style="color:var(--pink)">Suspenso</b>' : ''}</small></div></div>${u.role === 'admin' ? '' : `<div class="ad-b"><button class="btn gh sm" data-a="ban" data-id="${u.id}" data-v="${u.banned ? 0 : 1}">${u.banned ? 'Reativar conta' : 'Suspender conta'}</button>${u.verified ? `<button class="btn gh sm" data-a="unverify" data-id="${u.id}">Tirar selo</button>` : `<button class="btn gh sm" data-a="ok" data-id="${u.id}">Dar selo</button>`}</div>`}</div>`).join('') : empty('Ninguém encontrado');
  } catch (e) { fail(e); }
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
    await boot(mode ? 'perfil' : 'feed');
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
function orbit() {
  const rings = [[.56, 34, 26, [1, 2, 3, 4], 0], [.79, 40, 38, [5, 6, 7, 8, 9], 1], [1.0, 44, 54, [10, 11, 12, 13, 14, 15], 0]];
  $('#orbit').innerHTML = rings.map(([k, z, t, ids, rv]) => `<div class="ring ${rv ? 'rv' : ''}" style="--k:${k};--t:${t}s">${ids.map((n, i) => { const a = i * 360 / ids.length + (rv ? 20 : 0); return `<div class="sat" style="--a:${a}deg;--z:${z}px"><span class="up">${avSvg(n, z)}</span></div>`; }).join('')}<span class="dot" style="--a:${180 / ids.length}deg"></span></div>`).join('') + `<div class="core">M</div>`;
}

// ---------- Rotas ----------
const PUBLIC = ['inicio', 'entrar'];
const NAV = ['feed', 'ranking', 'turma', 'chat', 'perfil'];
function route() {
  let [h, arg] = (location.hash.slice(1) || '').split('/');
  if (!ME && !PUBLIC.includes(h)) h = h === 'entrar' ? 'entrar' : 'inicio';
  if (ME && (PUBLIC.includes(h) || !h)) h = 'feed';
  if (ME && ME.needs_terms) h = 'aceite';
  if (ME && window.M_RECOVERY) h = 'senha';
  if (!document.getElementById('s-' + h)) h = ME ? 'feed' : 'inicio';
  if (h !== 'conversa') stopConv();
  document.querySelectorAll('.scr').forEach(s => { s.hidden = s.id !== 's-' + h; });
  $('#nav').hidden = !ME || !NAV.includes(h);
  const own = h === 'perfil' && (!arg || arg === String(ME?.id));
  document.querySelectorAll('#nav a[data-n]').forEach(a => a.classList.toggle('on', a.dataset.n === h && (h !== 'perfil' || own) || (h === 'ranking' && a.dataset.n === 'turma')));
  close();
  const R = { feed: rFeed, ranking: rRank, turma: rTurma, buscar: rBuscar, chat: rChats, conversa: () => rConv(arg), post: () => rPost(arg), perfil: () => rProf(arg), editar: rEditar, ajustes: rCfg, senha: rSenha, selo: rSelo, admin: rAdmin, novo: rNovo };
  if (R[h]) R[h]();
  if (h !== 'conversa') scrollTo(0, 0);
}

function paintMe() {
  $('#navMe').innerHTML = av(ME, 28);
  const c = $('#cmpAv'); c.querySelectorAll('.av,.i').forEach(x => x.remove());
  c.insertAdjacentHTML('afterbegin', av(ME, 40)); c.insertAdjacentHTML('beforeend', ic('image'));
}
let pingT;
async function ping() {
  if (!ME) return;
  try { const d = await api('GET', '/ping'); $('#navBd').hidden = !d.unread; document.title = (d.unread ? `(${d.unread}) ` : '') + 'M · Rede de estudantes de medicina'; } catch { /* sem rede */ }
}
async function boot(goTo) {
  try { ME = await api('GET', '/me'); } catch { ME = null; }
  if (ME) {
    paintMe(); clearInterval(pingT); pingT = setInterval(ping, 20000); ping();
    if (goTo) { if (location.hash === '#' + goTo) route(); else location.hash = goTo; return; }
  }
  route();
}

// ---------- Eventos ----------
const act = async (fn) => { try { await fn(); } catch (e) { fail(e); } };
const REASONS_DEF = ['Informação falsa', 'Ofensa ou assédio', 'Exposição de uma pessoa', 'Spam ou golpe', 'Conteúdo impróprio', 'Direitos autorais', 'Outro motivo'];
document.addEventListener('click', e => {
  const b = e.target.closest('[data-a]'); if (!b) return;
  const a = b.dataset.a, raw = b.dataset.id || '', id = /^\d+$/.test(raw) ? +raw : raw, q = PC.get(id); // posts: número; pessoas: código (uuid)
  switch (a) {
  case 'back': history.length > 1 ? history.back() : (location.hash = 'feed'); break;
  case 'mode': setMode(+b.dataset.m); break;
  case 'up': case 'dn': { const v = a === 'up' ? 1 : -1; act(async () => rePost(await api('POST', `/posts/${id}/react`, { value: q.my === v ? 0 : v }))); break; }
  case 'fo': act(async () => { const n = await api('POST', `/posts/${id}/fofoca`); rePost(n); if (n.my_fofoca) toast('Você marcou como Fofoca'); }); break;
  case 'vote': act(async () => rePost(await api('POST', `/posts/${id}/vote`, { option_id: +b.dataset.o }))); break;
  case 'cmt': cmSheet(q); break;
  case 'cmDel': act(async () => { await api('DELETE', '/comments/' + id); const n = await api('GET', '/posts/' + b.dataset.p); rePost(n); cmSheet(n); }); break;
  case 'msg': if (q.anon) toast('Publicações anônimas não recebem mensagens'); else if (q.mine) toast('Esta publicação é sua'); else openChatWith(q.author.id); break;
  case 'chatWith': openChatWith(id); break;
  case 'more': sheet(`<h3>Publicação</h3>${q.mine ? `<button class="rad" data-a="lock" data-id="${id}">${ic('lockc')}${q.comments_open ? 'Travar comentários' : 'Abrir comentários'}</button>` : ''}<button class="rad" data-a="save" data-id="${id}">${ic('bookmark')}${q.saved ? 'Tirar dos salvos' : 'Salvar publicação'}</button><button class="rad" data-a="link" data-id="${id}">${ic('clip')}Copiar link</button>${q.mine ? `<button class="rad" style="color:var(--pink);font-weight:600" data-a="delPost" data-id="${id}">${ic('trash')}Apagar publicação</button>` : `<button class="rad" style="color:var(--pink);font-weight:600" data-a="rep" data-id="${id}">${ic('flag')}Denunciar</button>`}`); break;
  case 'lock': act(async () => { const n = await api('POST', `/posts/${id}/comments-open`, { open: !q.comments_open }); close(); rePost(n); toast(n.comments_open ? 'Comentários abertos' : 'Comentários travados'); }); break;
  case 'save': act(async () => { const n = await api('POST', `/posts/${id}/save`); close(); rePost(n); toast(n.saved ? 'Salvo no seu perfil' : 'Removido dos salvos'); }); break;
  case 'link': { const u = BASE + '#post/' + id; close(); (navigator.clipboard ? navigator.clipboard.writeText(u) : Promise.reject()).then(() => toast('Link copiado'), () => toast(u)); break; }
  case 'delPost': sheet(`<h3>Apagar publicação?</h3><p class="mut">Ela some do feed e do seu perfil.</p><button class="btn w" data-a="delPostOk" data-id="${id}">Apagar</button><button class="btn gh w" data-a="closeSheet">Cancelar</button>`); break;
  case 'delPostOk': act(async () => { await api('DELETE', '/posts/' + id); close(); document.querySelectorAll('#p' + id).forEach(el => el.remove()); toast('Publicação apagada'); if (location.hash.startsWith('#post/')) location.hash = 'feed'; }); break;
  case 'closeSheet': close(); break;
  case 'rep': sheet(`<h3>Denunciar publicação</h3><p class="mut">Sua denúncia é anônima. Publicações com muitas denúncias ficam ocultas até a moderação revisar.</p>${REASONS_DEF.map((r, i) => `<label class="rad"><input type="radio" name="rep" value="${esc(r)}" ${i ? '' : 'checked'}>${r}</label>`).join('')}<button class="btn w" data-a="repok" data-id="${id}">Enviar denúncia</button>`); break;
  case 'repok': act(async () => { await api('POST', `/posts/${id}/report`, { reason: (sh.querySelector('input[name=rep]:checked') || {}).value }); close(); toast('Denúncia enviada. Obrigado por ajudar.'); }); break;
  case 'feedMore': feedMoreLoad(b); break;
  case 'timer': sheet(`<h3>Mensagens temporárias</h3><p class="mut">As novas mensagens somem para as duas pessoas depois do tempo escolhido, contado a partir de quando forem vistas. Por segurança, uma cópia fica guardada no servidor (veja os Termos).</p>${TIMERS.map(([s, l]) => `<button class="rad" data-a="tset" data-v="${s}">${ic('timer')}${l}${cv && cv.timer === s ? ' ✓' : ''}</button>`).join('')}`); break;
  case 'tset': act(async () => { await api('POST', `/conversations/${cv.id}/timer`, { seconds: +b.dataset.v }); close(); pollConv(false); }); break;
  case 'mDel': act(async () => { await api('DELETE', '/messages/' + id); const el = document.querySelector(`[data-m="${id}"]`); if (el) el.remove(); toast('Mensagem apagada'); }); break;
  case 'ty': nv.type = b.dataset.k; nv.file = null; nv.preview = ''; rNovo(); break;
  case 'addopt': nv.opts.push(''); rNovo(); break;
  case 'pub': publish(); break;
  case 'pt': pfTab = b.dataset.k; rProf(); break;
  case 'saved': pfTab = 's'; location.hash = 'perfil'; break;
  case 'share': { const u = BASE + '#perfil/' + (pfUser ? pfUser.id : ME.id); (navigator.share ? navigator.share({ url: u }) : navigator.clipboard.writeText(u).then(() => toast('Link do perfil copiado'))).catch(() => {}); break; }
  case 'saveProf': saveProf(); break;
  case 'selo1': act(async () => { ME = await api('POST', '/me/verify-request'); rSelo(); toast('Pedido enviado'); }); break;
  case 'selo0': act(async () => { ME = await api('DELETE', '/me/verify-request'); rSelo(); }); break;
  case 'google': act(async () => { await api('POST', '/auth/google'); }); break;
  case 'forgot': act(async () => { const em = $('#email').value.trim(); if (!em) { $('#lgErr').textContent = 'Escreva seu e-mail acima e toque de novo em “Esqueci minha senha”.'; $('#lgErr').hidden = false; return; } await api('POST', '/auth/forgot', { email: em }); $('#lgErr').hidden = true; okMsg('Se existir uma conta com esse e-mail, enviamos um link para criar uma nova senha.'); }); break;
  case 'termsOut': case 'logout': act(async () => { await api('POST', '/auth/logout'); ME = null; $('#lgForm').reset(); setMode(0); convs = []; PC.clear(); $('#feedL').innerHTML = ''; $('#chatL').innerHTML = ''; clearInterval(pingT); location.hash = 'inicio'; route(); }); break;
  case 'rk': rk = b.dataset.k; rRank(); break;
  case 'tu': tu = b.dataset.k; rTurma(); break;
  case 'at': at = b.dataset.k; rAdmin(); break;
  case 'reveal': act(async () => { const u = await api('POST', `/admin/posts/${id}/reveal`); $('#who' + id).innerHTML = `Autor real: <b>${esc(u.name)}</b> (@${esc(u.username)} · ${esc(u.email)}). Visível só para administração; esta consulta fica registrada.`; b.remove(); }); break;
  case 'admHide': act(async () => { await api('POST', `/admin/posts/${id}/hide`); toast('Publicação ocultada'); rAdmin(); }); break;
  case 'keep': act(async () => { await api('POST', `/admin/posts/${id}/restore`); toast('Publicação mantida no feed'); rAdmin(); }); break;
  case 'rm': act(async () => { await api('POST', `/admin/posts/${id}/remove`); toast('Publicação removida'); rAdmin(); }); break;
  case 'ok': act(async () => { await api('POST', `/admin/users/${id}/verify`, { approve: true }); toast('Selo liberado'); rAdmin(); }); break;
  case 'no': act(async () => { await api('POST', `/admin/users/${id}/verify`, { approve: false }); toast('Pedido recusado'); rAdmin(); }); break;
  case 'unverify': act(async () => { await api('POST', `/admin/users/${id}/verify`, { approve: false }); toast('Selo retirado'); rAdmin(); }); break;
  case 'unmod': act(async () => { await api('POST', `/admin/users/${id}/role`, { role: 'user' }); rAdmin(); }); break;
  case 'addmod': sheet(`<h3>Nomear moderador</h3><p class="mut">Moderadores podem ocultar publicações e analisar denúncias. Não veem o autor de posts anônimos.</p><div class="inl"><input type="search" id="mq" placeholder="Buscar estudante" aria-label="Buscar estudante"></div><div id="mL"></div>`); admUsers('', '#mL', true); break;
  case 'mod': act(async () => { await api('POST', `/admin/users/${id}/role`, { role: 'mod' }); close(); toast('Moderador(a) nomeado(a)'); rAdmin(); }); break;
  case 'ban': act(async () => { await api('POST', `/admin/users/${id}/ban`, { banned: b.dataset.v === '1' }); toast(b.dataset.v === '1' ? 'Conta suspensa' : 'Conta reativada'); admUsers($('#auq').value); }); break;
  }
});

document.addEventListener('change', e => {
  const t = e.target;
  if (t.id === 'anon') $('#cmOk').checked = !t.checked;
  if (['anon', 'showFac', 'cmOk'].includes(t.id)) rPrev();
  if (t.id === 'onSw') act(async () => { ME = await api('PATCH', '/me', { show_online: t.checked }); toast(ME.show_online ? 'Seu status online está visível' : 'Seu status online agora está oculto'); });
  const big = f => f && f.size > CFG.maxFileMb * 1048576 ? (toast(`Arquivo grande demais. O limite é ${CFG.maxFileMb} MB.`), true) : false;
  if (t.id === 'nvImg' && t.files[0] && !big(t.files[0])) { nv.file = t.files[0]; nv.preview = URL.createObjectURL(nv.file); rNovo(); }
  if (t.id === 'nvFile' && t.files[0] && !big(t.files[0])) { nv.file = t.files[0]; rNovo(); }
  if ((t.id === 'cf' || t.id === 'cim') && t.files[0]) { if (!big(t.files[0])) sendMsg('', t.files[0]); t.value = ''; }
  if (t.id === 'avIn' && t.files[0]) { const fd = new FormData(); fd.append('file', t.files[0]); act(async () => { ME = await api('POST', '/me/avatar', fd); paintMe(); rProf(); toast('Foto atualizada'); }); }
  if (t.id === 'lim') act(async () => { await api('POST', '/admin/settings', { report_threshold: +t.value }); toast('Limite salvo'); });
});
document.addEventListener('input', e => {
  const t = e.target;
  if (t.classList.contains('opt')) nv.opts[+t.dataset.i] = t.value;
  if (t.id === 'lim') $('#limV').textContent = t.value;
  if (t.id === 'cs') drawChats();
  if (t.id === 'bq') { clearTimeout(bqT); bqT = setTimeout(rBuscar, 250); }
  if (t.id === 'auq') { clearTimeout(bqT); bqT = setTimeout(() => admUsers(t.value), 250); }
  if (t.id === 'mq') { clearTimeout(bqT); bqT = setTimeout(() => admUsers(t.value, '#mL', true), 250); }
});
$('#cbar').addEventListener('submit', e => { e.preventDefault(); const i = $('#cin'), v = i.value.trim(); if (!v) return; i.value = ''; sendMsg(v); });
$('#lgForm').addEventListener('submit', submitLogin);
$('#edF').addEventListener('submit', e => { e.preventDefault(); saveProf(); });
$('#pwF').addEventListener('submit', e => { e.preventDefault(); act(async () => { const rec = window.M_RECOVERY; await api('POST', '/auth/password', { current: $('#pw0').value, next: $('#pw1').value }); ME.has_password = true; toast('Senha alterada'); location.hash = rec ? 'feed' : 'ajustes'; }); });
$('#tF').addEventListener('submit', submitTerms);
document.addEventListener('visibilitychange', () => { if (!document.hidden) ping(); });

// Ícones estáticos
document.querySelectorAll('[data-i]').forEach(el => { if (el.tagName !== 'INPUT') el.insertAdjacentHTML('afterbegin', ic(el.dataset.i, +(el.dataset.s || 22))); });

// Início
orbit();
setMode(0);
addEventListener('hashchange', route);
api('GET', '/config').then(c => { CFG = c; $('#facSel').innerHTML = facOpts(''); setupGoogle(); $('#notCfg').hidden = c.configured; }).catch(() => {}).finally(async () => {
  if (window.M_SB) {
    // Volta do Google, do link de confirmação ou de "esqueci a senha".
    window.M_SB.auth.onAuthStateChange(ev => { if (ev === 'PASSWORD_RECOVERY') { window.M_RECOVERY = true; location.hash = 'senha'; } });
    try { await window.M_SB.auth.getSession(); } catch { /* segue sem sessão */ }
    const q = new URLSearchParams(location.search);
    if (q.has('error_description')) toast(q.get('error_description'));
    if (location.search) history.replaceState(null, '', location.pathname + location.hash);
  }
  boot();
});
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
