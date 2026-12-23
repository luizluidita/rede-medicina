'use strict';
// Caso do Dia (#caso, #caso/base, #caso/clin): um paciente por dia, até 5 pistas, resultado para o WhatsApp.
// O banco guarda os casos e só manda a próxima pista depois de uma tentativa; aqui fica só a tela.
// Quem abre o link sem ter conta vê a primeira pista e entra para responder.
window.M_CASO = K => {
const { $, esc, ic, api, go, toast, fail, skel, empty, errH } = K;
const TR = { base: ['Início do curso', '1º ao 5º semestre'], clin: ['Clínico', '6º semestre em diante'] };
const SQ = { ok: '🟩', no: '🟥', tip: '🟨', off: '⬜' };
let H = null, off = false, tr = '', sel = -1, req = 0, busy = false, tick = 0;
const missing = e => /não foi ativada/.test(e && e.message);
const guest = () => !K.me();
const C = () => H && H.cases[tr];
const mark = c => Array.from({ length: 5 }, (_, i) => (i >= c.picks.length ? 'off' : c.picks[i] === -1 ? 'tip' : c.won && i === c.picks.length - 1 ? 'ok' : 'no'));
const leftT = ms => { const m = Math.max(1, Math.ceil(ms / 60000)); return m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}` : m + ' min'; };
const left = () => H.end - Date.now();
const scoreT = c => (c.won ? (c.picks.length === 1 ? 'Acertei na 1ª pista!' : `Acertei na ${c.picks.length}ª pista`) : 'Esse caso me venceu');
// Trilha que combina com o semestre do perfil. Sem semestre, começa pela do início do curso.
const mineT = () => { const s = parseInt((K.me() || {}).semester, 10); return s >= 6 ? 'clin' : 'base'; };

async function get() {
  const n = ++req, d = await api('GET', guest() ? '/caso/preview' : '/caso'); if (n !== req) return null;
  d.end = Date.now() + d.left; H = d; off = false; return d;
}

// ---------- Cartão na aba Quizzes ----------
function drawEntry() {
  const el = $('#csE'), any = H && (H.cases.base || H.cases.clin); if (off || !any) { el.innerHTML = ''; return; }
  const l = Object.keys(TR).filter(k => H.cases[k]), dn = l.filter(k => H.cases[k].done);
  const t = !dn.length ? 'Descubra com menos pistas' : dn.length < l.length ? `Falta o caso ${TR[l.find(k => !H.cases[k].done)][0].toLowerCase()}` : `Feito. Novo caso em ${leftT(left())}`;
  el.innerHTML = `<a class="cs-e" href="#caso"><i>${ic('pulse', 24)}</i><span><b>Caso do Dia</b><small>${t}</small></span><em class="btn sm ${dn.length === l.length ? 'gh' : ''}">${dn.length === l.length ? 'Ver' : 'Jogar'}</em></a>`;
}
async function entry() { if (H && left() > 0) drawEntry(); try { if (await get()) drawEntry(); } catch (e) { if (missing(e)) { off = true; drawEntry(); } } }

// ---------- Tela ----------
async function home(arg) {
  if (TR[arg]) { if (tr !== arg) sel = -1; tr = arg; } else if (!tr) tr = mineT();
  $('#csBk').setAttribute('href', guest() ? '#inicio' : '#quizzes');
  if (H && left() > 0) draw(); else $('#csH').innerHTML = skel('row', 4);
  try { if (await get()) draw(); } catch (e) { if (!H || missing(e)) $('#csH').innerHTML = missing(e) ? empty('O Caso do Dia ainda não está no ar', '', 'pulse') : errH(e); else fail(e); }
}
function draw(fresh) {
  const c = C(), el = $('#csH');
  const tabs = `<div class="cs-t" role="group" aria-label="Tipo de caso">${Object.entries(TR).map(([k, [n, s]]) => `<button data-c="tr" data-k="${k}" class="${k === tr ? 'on' : ''}" aria-pressed="${k === tr}"><b>${n}${H.cases[k] && H.cases[k].done ? ic('check', 15) : ''}</b><small>${s}</small></button>`).join('')}</div>`;
  if (!c) { el.innerHTML = tabs + empty('Sem caso hoje', 'Volte amanhã.', 'pulse'); return; }
  const used = c.picks.length, m = mark(c);
  const clues = `<ol class="cs-cl">${c.clues.map((x, i) => `<li class="${fresh && i === c.clues.length - 1 && !c.done ? 'new' : ''}"><i aria-hidden="true">${i + 1}</i><span>${esc(x)}</span></li>`).join('')}</ol>`;
  const head = `<div class="cs-hd"><b>Caso nº ${c.n}</b><span class="cs-m" role="img" aria-label="${used} de 5 tentativas usadas">${m.map(x => `<i class="${x}"></i>`).join('')}</span></div>`;
  if (!guest() && c.done) { el.innerHTML = tabs + doneH(c, m) + `<h3>O caso</h3>${clues}`; return; }
  const last = used === 4;
  el.innerHTML = `${tabs}${head}${clues}<h3 id="csQ">${esc(c.q)}</h3>
    <div class="cs-os" role="group" aria-labelledby="csQ">${c.options.map((o, i) => { const no = c.picks.includes(i); return `<button data-c="op" data-o="${i}" class="cs-o ${no ? 'no' : ''} ${i === sel ? 'on' : ''}" aria-pressed="${i === sel}" ${no ? 'disabled' : ''}>${no ? ic('x', 17) + '<span class="sr">Errada: </span>' : ''}<span>${esc(o)}</span></button>`; }).join('')}</div>
    <p class="cs-n">${guest() ? 'Crie sua conta grátis para responder e ver as outras pistas.' : last ? 'Última tentativa.' : `Errar ou pedir outra pista gasta uma tentativa. ${5 - used === 1 ? 'Resta 1' : `Restam ${5 - used}`}.`}</p>
    <div class="cs-a">${last ? '' : `<button class="btn gh" data-c="tip">Mais uma pista</button>`}<button class="btn" data-c="ok" ${sel < 0 ? 'disabled' : ''}>Responder</button></div>`;
}
function doneH(c, m) {
  const mx = Math.max(1, ...c.dist), mineI = c.won ? c.picks.length - 1 : 5, oth = tr === 'base' ? 'clin' : 'base', o = H.cases[oth];
  return `<div class="cs-r ${c.won ? 'ok' : ''}"><span class="cs-m big" role="img" aria-label="${esc(scoreT(c))}">${m.map(x => `<i class="${x}"></i>`).join('')}</span>
      <h2 tabindex="-1" id="csR">${c.won ? (c.picks.length === 1 ? 'Acertou na 1ª pista!' : `Acertou na ${c.picks.length}ª pista`) : 'Não foi dessa vez'}</h2>
      <p class="cs-rt">${ic('check', 20)}<b>${esc(c.options[c.right])}</b></p><p>${esc(c.explain)}</p><small>${esc(c.subject)}</small></div>
    <a class="btn w cs-w" data-c="wa" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(shareT(c))}">Mandar no WhatsApp</a>
    <button class="btn gh w" data-c="cp">Copiar resultado</button>
    ${o && !o.done ? `<button class="cs-ot" data-c="tr" data-k="${oth}"><span><b>Jogar o outro caso de hoje</b><small>${TR[oth][0]} · ${TR[oth][1]}</small></span>${ic('chev', 20)}</button>` : ''}
    <div class="cs-c"><div class="cs-st"><span><b>${H.streak}</b><small>${H.streak === 1 ? 'dia seguido' : 'dias seguidos'}</small></span><span><b>${H.won}</b><small>${H.won === 1 ? 'caso resolvido' : 'casos resolvidos'}</small></span><span><b>${H.played}</b><small>${H.played === 1 ? 'caso jogado' : 'casos jogados'}</small></span></div></div>
    <h3>Como a turma foi hoje</h3><div class="cs-c">${c.better === null ? '' : `<p class="cs-bt">${c.better ? `Você foi melhor que ${c.better}% de quem jogou.` : 'Desta vez a turma foi melhor. Amanhã tem outro.'}</p>`}
      <dl class="cs-d">${c.dist.map((v, i) => `<div class="${i === mineI ? 'me' : ''}"><dt>${i < 5 ? `${i + 1}ª pista` : 'Não acertou'}</dt><dd><i style="width:${Math.round(100 * v / mx)}%"></i><b>${v}</b></dd></div>`).join('')}</dl></div>
    <p class="cs-n">Novo caso em <span id="csL">${leftT(left())}</span>. É um jogo de estudo e não serve para diagnosticar pessoas.</p>`;
}
const link = () => K.base + '#caso/' + tr;
// O texto não entrega a resposta.
const shareT = c => `Caso do Dia nº ${c.n} · ${TR[tr][0]}\n${mark(c).map(x => SQ[x]).join('')} ${scoreT(c)}\nE você, precisa de quantas pistas?\n${link()}`;

async function send(opt) {
  const c = C(); if (busy || !c || c.done) return; busy = true;
  const t = tr, step = c.picks.length; document.querySelectorAll('.cs-a .btn').forEach(b => { b.disabled = true; }); req++;
  try {
    const d = await api('POST', '/caso', { track: t, day: c.day, step, opt }); if (!K.me()) return;
    req++; d.end = Date.now() + d.left; H = d; sel = -1; if (K.cur() !== 'caso' || tr !== t) return;
    const n = C(); draw(true);
    if (n.done) { $('#csLive').textContent = scoreT(n); scrollTo({ top: 0 }); $('#csR').focus({ preventScroll: true }); }
    else {
      $('#csLive').textContent = `${opt < 0 ? '' : 'Não é essa. '}Nova pista: ${n.clues[n.clues.length - 1]}`; if (opt >= 0) toast('Não é essa. Veja a nova pista.');
      const li = document.querySelector('.cs-cl li:last-child'); if (li) li.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });
    }
  } catch (e) { fail(e); if (K.me() && K.cur() === 'caso' && tr === t) { if (/meia-noite/.test(e.message)) { H = null; sel = -1; home(); } else draw(); } } finally { busy = false; }
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-c]'); if (!b || b.disabled) return;
  switch (b.dataset.c) {
  case 'tr': if (busy) break; if (tr !== b.dataset.k) { sel = -1; go('caso/' + b.dataset.k, true); } break;
  case 'op': {
    if (busy) break; sel = +b.dataset.o === sel ? -1 : +b.dataset.o;
    document.querySelectorAll('.cs-o').forEach(x => { const on = +x.dataset.o === sel; x.classList.toggle('on', on); x.setAttribute('aria-pressed', on); });
    document.querySelector('[data-c="ok"]').disabled = sel < 0; break;
  }
  case 'tip': case 'ok':
    if (guest()) { K.want('caso/' + tr); toast('Crie sua conta grátis para responder.'); go('entrar'); break; }
    send(b.dataset.c === 'tip' ? -1 : sel); break;
  case 'cp': K.copy(shareT(C()), 'Resultado copiado'); break;
  }
});
// Contagem para o próximo caso e troca à meia-noite.
setInterval(() => {
  if (!H || document.hidden || K.cur() !== 'caso' || busy) return;
  if (left() <= 0) { if (Date.now() - tick > 30000) { tick = Date.now(); sel = -1; home(); } } else { const s = $('#csL'); if (s) s.textContent = leftT(left()); }
}, 15000);

return { entry, home, reset() { H = null; off = false; tr = ''; sel = -1; req++; $('#csE').innerHTML = $('#csH').innerHTML = ''; } };
};
