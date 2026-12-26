'use strict';
// Caso do Dia (#caso, #caso/base, #caso/clin): um paciente por dia, até 5 pistas, resultado para o WhatsApp.
// Caso da Semana (#caso/sem): só aos domingos, um para todos os semestres, valendo o dobro.
// O monitor mostra o estado do paciente: cada tentativa gasta o deixa mais grave e vale menos pontos. Sons e confete são os do jogo.js.
// O banco guarda os casos e só manda a próxima pista depois de uma tentativa; aqui fica só a tela.
// Quem abre o link sem ter conta vê a primeira pista e entra para responder.
window.M_CASO = K => {
const { $, esc, ic, api, go, toast, fail, skel, empty, errH } = K;
const fx = (k, ...a) => { const f = K.fx(); if (f) f[k](...a); };
const calm = () => matchMedia('(prefers-reduced-motion:reduce)').matches;
const num = n => Number(n || 0).toLocaleString('pt-BR');
const TR = { base: ['Início do curso', '1º ao 5º semestre'], clin: ['Clínico', '6º semestre em diante'], sem: ['Caso da Semana', 'Todos os semestres'] };
const DAY = ['base', 'clin'];
const ST = ['Estável', 'Em observação', 'Atenção', 'Grave', 'Crítico'];
const MED = { estreia: ['play', 'Primeiro plantão', 'Termine seu primeiro caso'], primeira: ['eye', 'Olho clínico', 'Acerte um caso na 1ª pista'], faro: ['search', 'Bom de faro', 'Acerte 5 casos usando no máximo 2 pistas'],
  fio: ['timer', 'Por um fio', 'Acerte um caso na 5ª pista'], dobrado: ['cards', 'Plantão dobrado', 'Acerte os dois casos do mesmo dia'], dez: ['shield', '10 pacientes', 'Acerte 10 casos'],
  dias3: ['flame', '3 dias seguidos', 'Jogue 3 dias seguidos'], dias7: ['flame', '7 dias seguidos', 'Jogue 7 dias seguidos'], dias30: ['flame', '30 dias seguidos', 'Jogue 30 dias seguidos'],
  semana: ['star', 'Caso da Semana', 'Acerte um Caso da Semana'], semana4: ['trophy', 'Rei do domingo', 'Acerte 4 Casos da Semana'], ouro: ['bolt', 'Domingo de ouro', 'Acerte um Caso da Semana usando no máximo 2 pistas'] };
const SQ = { ok: '🟩', no: '🟥', tip: '🟨', off: '⬜' };
let H = null, off = false, tr = '', sel = -1, req = 0, busy = false, tick = 0;
const missing = e => /não foi ativada/.test(e && e.message);
const guest = () => !K.me();
const C = () => H && H.cases[tr];
const mark = c => Array.from({ length: 5 }, (_, i) => (i >= c.picks.length ? 'off' : c.picks[i] === -1 ? 'tip' : c.won && i === c.picks.length - 1 ? 'ok' : 'no'));
const leftT = ms => { const m = Math.max(1, Math.ceil(ms / 60000)); return m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}` : m + ' min'; };
const left = () => H.end - Date.now();
const val = (k, used) => (5 - used) * (k === 'sem' ? 200 : 100); // quanto vale acertar agora; a regra de verdade é _caso_pts, no banco
const scoreT = c => (c.won ? (c.picks.length === 1 ? 'Acertei na 1ª pista!' : `Acertei na ${c.picks.length}ª pista`) : 'Esse caso me venceu');
// Trilha que combina com o semestre do perfil. Sem semestre, começa pela do início do curso.
const mineT = () => { const s = parseInt((K.me() || {}).semester, 10); return s >= 6 ? 'clin' : 'base'; };
// Por onde começar: no domingo, pelo Caso da Semana, se ainda não foi feito.
const firstT = () => (H && H.cases.sem && !H.cases.sem.done ? 'sem' : mineT());

const weekT = () => (H.week === 1 ? 'Amanhã tem Caso da Semana' : H.week ? `Caso da Semana em ${H.week} dias` : '');

// ---------- Desenhos ----------
const beat = x => `M${x} 34h34l5-5 5 5h14l5 7 9-37 9 50 6-20h20l7-8 7 8h29`;
const ECG = beat(0) + beat(150);
const HEART = '<svg class="cs-ht" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 21S3.5 15.5 3.5 9.3A4.8 4.8 0 0 1 12 6.3a4.8 4.8 0 0 1 8.5 3C20.5 15.5 12 21 12 21z"/></svg>';
const mb = n => ic(MED[n][0], 24);
const medH = (k, on, v) => `<button class="jg-md ${on ? 'on' : ''}" data-c="med" data-k="${k}" aria-label="${MED[k][1]}: ${on ? 'conquistada' : 'ainda não'}"><i>${mb(k)}</i><span>${MED[k][1]}</span>${!on && v && v[1] > 1 ? `<small>${v[0]} de ${v[1]}</small>` : ''}</button>`;
const medsH = () => { if (!H.medals) return ''; const l = Object.keys(MED).filter(k => H.medals[k]), on = k => H.medals[k][0] >= H.medals[k][1]; return `<h3>Medalhas <em>${l.filter(on).length} de ${l.length}</em></h3><div class="cs-c jg-mds">${l.map(k => medH(k, on(k), H.medals[k])).join('')}</div>`; };
// Monitor do paciente. lv = tentativas gastas (0 a 4), ou ok / no no fim.
function monH(c, lv, m) {
  const end = typeof lv === 'string', t = end ? (c.won ? 'Paciente salvo!' : 'Desta vez não deu') : ST[lv];
  const lives = 5 - c.picks.length + (c.won ? 1 : 0);
  return `<div class="cs-mon s${lv}" id="csM"><div class="cs-mt"><b class="cs-s">${HEART}${t}</b>
    <div class="cs-ln" aria-hidden="true"><svg viewBox="0 0 600 60" preserveAspectRatio="none"><path d="${ECG}${beat(300)}${beat(450)}"/></svg></div>
    <span class="cs-v"><small>${end ? 'Pontos' : 'Vale'}</small> <b id="csV">${num(end ? c.pts : val(tr, lv))}</b></span></div>
    <div class="cs-hd"><span class="cs-m" role="img" aria-label="${lives} de 5 vidas">${m.map((_, i) => `<i class="${i < lives ? 'on' : ''}">${HEART}</i>`).join('')}</span><span class="cs-nr">Caso nº ${c.n}${H.streak ? `<span class="cs-fl ${H.today ? 'on' : ''}">${ic('flame', 16)}${H.streak} ${H.streak === 1 ? 'dia' : 'dias'}</span>` : ''}</span></div></div>`;
}

async function get() {
  const n = ++req, d = await api('GET', guest() ? '/caso/preview' : '/caso'); if (n !== req) return null;
  d.end = Date.now() + d.left; H = d; off = false; return d;
}

// ---------- Cartão em Praticar ----------
function drawEntry() {
  const el = $('#csE'), l = Object.keys(TR).filter(k => H && H.cases[k]); if (off || !l.length) { el.innerHTML = ''; return; }
  const un = l.filter(k => !H.cases[k].done), wk = un.includes('sem'), all = !un.length;
  const t = wk ? `Só hoje e vale o dobro: até ${num(val('sem', 0))} pontos` : un.length === l.length || un.length === 2 ? (H.streak ? `${H.streak} ${H.streak === 1 ? 'dia' : 'dias seguidos'}${H.today ? '' : ' · jogue hoje para não perder'}` : 'Descubra com menos pistas') : un.length ? `Falta o caso ${TR[un[0]][0].toLowerCase()}` : H.week ? `Feito! ${weekT()}` : `Feito. Novo caso em ${leftT(left())}`;
  el.innerHTML = `<a class="cs-e ${wk ? 'wk' : ''}" href="#caso"><svg class="cs-eg" viewBox="0 0 300 60" preserveAspectRatio="none" aria-hidden="true"><path d="${ECG}"/></svg><i>${wk ? ic('star', 26) : HEART}</i><span><b>${wk ? 'Caso da Semana' : 'Caso do Dia'}</b><small>${t}</small></span><em>${all ? 'Ver' : 'Jogar'}</em></a>`;
}
async function entry() { if (H && left() > 0) drawEntry(); try { if (await get()) drawEntry(); } catch (e) { if (missing(e)) { off = true; drawEntry(); } } }

// ---------- Tela ----------
async function home(arg) {
  if (TR[arg]) { if (tr !== arg) sel = -1; tr = arg; } else if (!tr) tr = H && left() > 0 ? firstT() : '';
  fx('somB');
  $('#csBk').setAttribute('href', guest() ? '#inicio' : '#quizzes');
  if (H && left() > 0) draw(); else $('#csH').innerHTML = skel('row', 4);
  try { if (await get()) draw(); } catch (e) { if (!H || missing(e)) $('#csH').innerHTML = missing(e) ? empty('O Caso do Dia ainda não está no ar', '', 'pulse') : errH(e); else fail(e); }
}
function draw(fresh) {
  if (!tr) tr = firstT();
  const c = C(), el = $('#csH'), wk = H.cases.sem; el.className = tr === 'sem' ? 'sem' : ''; $('#csT').textContent = tr === 'sem' ? 'Caso da Semana' : 'Caso do Dia';
  const tabs = `${wk ? `<button class="cs-wk ${tr === 'sem' ? 'on' : ''}" data-c="tr" data-k="sem" aria-pressed="${tr === 'sem'}">${ic(wk.done ? 'check' : 'star', 26)}<span><b>Caso da Semana</b><small>${wk.done ? 'Feito. Domingo que vem tem outro' : `Só hoje · até ${num(val('sem', 0))} pontos`}</small></span></button>` : ''}<div class="cs-t" role="group" aria-label="Tipo de caso">${DAY.map(k => [k, TR[k]]).map(([k, [n, s]]) => `<button data-c="tr" data-k="${k}" class="${k === tr ? 'on' : ''}" aria-pressed="${k === tr}"><b>${n}${H.cases[k] && H.cases[k].done ? ic('check', 15) : ''}</b><small>${s}</small></button>`).join('')}</div>`;
  if (!c) { el.innerHTML = tabs + (tr === 'sem' ? empty('O Caso da Semana abre no domingo', 'Enquanto isso, jogue o caso de hoje.', 'star', `<button class="btn sm" data-c="tr" data-k="${mineT()}">Jogar o caso de hoje</button>`) : empty('Sem caso hoje', 'Volte amanhã.', 'pulse')); return; }
  const used = c.picks.length, m = mark(c);
  const clues = `<ol class="cs-cl ${c.done ? 'all' : ''}">${c.clues.map((x, i) => `<li class="${fresh && i === c.clues.length - 1 && !c.done ? 'new' : ''}"><i aria-hidden="true">${i + 1}</i><span>${esc(x)}</span></li>`).join('')}</ol>`;
  const head = monH(c, used, m), cost = val(tr, 0) / 5;
  if (!guest() && c.done) { el.innerHTML = tabs + doneH(c, m) + `<h3>O caso</h3><div class="cs-k">${clues}</div>`; return; }
  const last = used === 4;
  // A pista trancada é o próprio botão de abrir. "Responder" só aparece depois de escolher.
  el.innerHTML = `${tabs}${head}<div class="cs-k"><h3 id="csQ">${esc(c.q)}</h3>${clues}${last ? '' : `<button class="cs-op" data-c="tip">${ic('lock', 18)}<b>Abrir pista ${used + 2}</b><small>−1 vida e −${cost} pontos</small></button>`}</div>
    <p class="cs-n">${guest() ? 'Crie sua conta grátis para responder e ver as outras pistas.' : last ? 'Última vida! Não dá mais para errar.' : 'Toque na resposta. Errar custa o mesmo que abrir uma pista.'}</p>
    <div class="cs-os" role="group" aria-labelledby="csQ">${c.options.map((o, i) => { const no = c.picks.includes(i); return `<button data-c="op" data-o="${i}" class="cs-o ${no ? 'no' : ''} ${i === sel ? 'on' : ''}" aria-pressed="${i === sel}" ${no ? 'disabled' : ''}>${no ? ic('x', 17) + '<span class="sr">Errada: </span>' : ''}<span>${esc(o)}</span></button>`; }).join('')}</div>
    <div class="cs-a" ${sel < 0 ? 'hidden' : ''}><button class="btn" data-c="ok">Responder<span id="csP">${sel < 0 ? '' : esc(c.options[sel])}</span></button></div>`;
}
function doneH(c, m) {
  const mx = Math.max(1, ...c.dist), mineI = c.won ? c.picks.length - 1 : 5, oth = ['sem', ...DAY].find(k => k !== tr && H.cases[k] && !H.cases[k].done), nw = (H.new || []).filter(k => MED[k]);
  return `${monH(c, c.won ? 'ok' : 'no', m)}<div class="cs-r ${c.won ? 'ok' : ''}">
      <h2 tabindex="-1" id="csR">${c.won ? (c.picks.length === 1 ? 'Acertou na 1ª pista!' : `Acertou na ${c.picks.length}ª pista`) : 'Não foi dessa vez'}</h2>
      <p class="cs-rt">${ic('check', 20)}<b>${esc(c.options[c.right])}</b></p><p>${esc(c.explain)}</p><small>${esc(c.subject)}</small>${nw.length ? `<div class="jg-nm"><small>${nw.length === 1 ? 'Medalha nova!' : 'Medalhas novas!'}</small><div class="jg-mds">${nw.map(k => medH(k, true)).join('')}</div></div>` : ''}</div>
    ${oth ? `<button class="cs-ot ${oth === 'sem' ? 'wk' : ''}" data-c="tr" data-k="${oth}"><span><b>${oth === 'sem' ? 'Jogar o Caso da Semana' : 'Jogar outro caso de hoje'}</b><small>${oth === 'sem' ? 'Só hoje, e vale o dobro' : `${TR[oth][0]} · ${TR[oth][1]}`}</small></span>${ic('chev', 20)}</button>` : ''}
    <a class="btn w cs-w" data-c="wa" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(shareT(c))}">Mandar no WhatsApp</a>
    <button class="btn gh w" data-c="cp">Copiar resultado</button>
    <div class="cs-c"><div class="cs-st"><span><b>${H.streak}</b><small>${H.streak === 1 ? 'dia seguido' : 'dias seguidos'}</small></span><span><b>${H.won}</b><small>${H.won === 1 ? 'caso resolvido' : 'casos resolvidos'}</small></span><span><b>${num(H.points)}</b><small>pontos</small></span></div></div>
    ${medsH()}
    <h3>Como a turma foi hoje</h3><div class="cs-c">${c.better === null ? '' : `<p class="cs-bt">${c.better ? `Você foi melhor que ${c.better}% de quem jogou.` : `Desta vez a turma foi melhor. ${tr === 'sem' ? 'Domingo' : 'Amanhã'} tem outro.`}</p>`}
      <dl class="cs-d">${c.dist.map((v, i) => `<div class="${i === mineI ? 'me' : ''}"><dt>${i < 5 ? `${i + 1}ª pista` : 'Não acertou'}</dt><dd><i style="width:${Math.round(100 * v / mx)}%"></i><b>${v}</b></dd></div>`).join('')}</dl></div>
    <p class="cs-n">${tr === 'sem' ? 'O próximo Caso da Semana abre no domingo que vem.' : `Novo caso em <span id="csL">${leftT(left())}</span>.${H.week ? ` ${weekT()}.` : ''}`} É um jogo de estudo e não serve para diagnosticar pessoas.</p>`;
}
const link = () => K.base + '#caso/' + tr;
// O texto não entrega a resposta.
const shareT = c => `${tr === 'sem' ? `Caso da Semana nº ${c.n}` : `Caso do Dia nº ${c.n} · ${TR[tr][0]}`}\n${mark(c).map(x => SQ[x]).join('')} ${scoreT(c)}${c.pts ? ` · ${num(c.pts)} pontos` : ''}\nE você, precisa de quantas pistas?\n${link()}`;

async function send(opt) {
  const c = C(); if (busy || !c || c.done) return; busy = true;
  const t = tr, step = c.picks.length; document.querySelectorAll('.cs-a .btn,.cs-op').forEach(b => { b.disabled = true; }); req++;
  const mon = $('#csM'); if (opt >= 0) { mon.classList.add('chk'); fx('beep', 'beat', 2); } // suspense: o coração acelera enquanto confere
  try {
    const [d] = await Promise.all([api('POST', '/caso', { track: t, day: c.day, step, opt }), new Promise(ok => setTimeout(ok, opt < 0 || calm() ? 0 : 750))]); if (!K.me()) return;
    req++; d.end = Date.now() + d.left; H = d; sel = -1; if (K.cur() !== 'caso' || tr !== t) return;
    const n = C(); draw(true);
    party(n, opt);
    if (n.done) { $('#csLive').textContent = scoreT(n); scrollTo({ top: 0 }); $('#csR').focus({ preventScroll: true }); }
    else {
      $('#csLive').textContent = `${opt < 0 ? '' : 'Não é essa. '}Nova pista: ${n.clues[n.clues.length - 1]}`; if (opt >= 0) toast('Não é essa. Abriu uma pista nova.');
      const li = document.querySelector('.cs-cl li:last-child'); if (li) li.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });
    }
  } catch (e) { mon.classList.remove('chk'); fail(e); if (K.me() && K.cur() === 'caso' && tr === t) { if (/meia-noite/.test(e.message)) { H = null; sel = -1; home(); } else draw(); } } finally { busy = false; }
}
// O que se vê e ouve depois de cada jogada
function party(c, opt) {
  const box = $('#csFx'), mon = $('#csM'), late = (f, ms) => setTimeout(() => { if (K.cur() === 'caso') f(); }, ms), cls = k => { mon.classList.add(k); setTimeout(() => mon.classList.remove(k), 700); };
  if (c.done && c.won) {
    fx('beep', 'win'); fx('shake', [40, 40, 80]); fx('confetti', tr === 'sem' ? 110 : 70, box); late(() => fx('confetti', 40, box), 600);
    if (!calm()) { const el = $('#csV'), t0 = performance.now(), f = t => { const k = Math.min(1, (t - t0) / 900); el.textContent = num(Math.round(c.pts * (1 - (1 - k) ** 3))); if (k < 1 && el.isConnected) requestAnimationFrame(f); }; requestAnimationFrame(f); }
  } else if (opt >= 0) { fx('beep', c.done ? 'end' : 'no'); fx('shake', [60, 50, 60]); cls('hit'); }
  else { fx('beep', 'clue'); fx('shake', 20); }
  if (c.done) { if ((H.new || []).length) late(() => { fx('beep', 'open'); fx('shake', 40); }, c.won ? 1900 : 900); } else { if (opt >= 0) late(() => fx('beep', 'clue'), 600); if (c.picks.length > 2) late(() => fx('beep', 'beat', c.picks.length - 1), 1100); }
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-c]'); if (!b || b.disabled) return;
  switch (b.dataset.c) {
  case 'tr': if (busy) break; if (tr !== b.dataset.k) { sel = -1; go('caso/' + b.dataset.k, true); } break;
  case 'op': {
    if (busy) break; sel = +b.dataset.o === sel ? -1 : +b.dataset.o; fx('beep', 'tap');
    document.querySelectorAll('.cs-o').forEach(x => { const on = +x.dataset.o === sel; x.classList.toggle('on', on); x.setAttribute('aria-pressed', on); });
    $('#csP').textContent = sel < 0 ? '' : C().options[sel]; document.querySelector('.cs-a').hidden = sel < 0;
    if (sel >= 0) b.scrollIntoView({ block: 'nearest', behavior: calm() ? 'auto' : 'smooth' }); break; // a barra não pode cobrir a escolhida
  }
  case 'tip': case 'ok':
    if (guest()) { K.want('caso/' + tr); toast('Crie sua conta grátis para responder.'); go('entrar'); break; }
    send(b.dataset.c === 'tip' ? -1 : sel); break;
  case 'med': toast(`${MED[b.dataset.k][1]}: ${MED[b.dataset.k][2].toLowerCase()}`); break;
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
