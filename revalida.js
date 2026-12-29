'use strict';
// Pacotes de provas (Revalida e Enare): cartão em Estudar > Praticar, tela do pacote (#revalida) e prova ou treino (#revalida/12).
// O banco só entrega questões a quem comprou, e a certa só depois da resposta (treino) ou do fim (prova).
// app.js cria um por pacote com window.M_REVAL(ajudas, chave). A chave é a do produto e a do endereço da tela.
const RV_PACKS = {
  revalida: { id: 'rv', name: 'Provas do Revalida', by: 'pelo Inep', of: 'do Inep', link: 'o Inep', src: 'Inep, provas do Revalida', url: 'https://www.gov.br/inep/pt-br/areas-de-atuacao/avaliacao-e-exames-educacionais/revalida/provas-e-gabaritos' },
  enare: { id: 'en', name: 'Provas do Enare', by: 'pela banca', of: 'da banca', link: 'a Ebserh', src: 'Ebserh, provas do Enare, acesso direto', url: 'https://www.gov.br/hubrasil/pt-br/ensino-e-pesquisa/exame-nacional-de-residencia-enare/edicoes-anteriores' },
};
window.M_REVAL = (K, KEY = 'revalida') => {
const { $, esc, ic, brl, api, go, back, sheet, close, toast, fail, skel, errH, act, cmItems, cur } = K;
const PK = RV_PACKS[KEY], I = '#' + PK.id, HOME = KEY === 'revalida' ? '/reval' : '/reval?pack=' + KEY; // I: começo dos ids desta tela
const L = 'ABCDE', n1 = (n, a, b) => `${n} ${n === 1 ? a : b}`;
const hm = ms => { const m = Math.max(0, Math.ceil(ms / 60000)), h = Math.floor(m / 60); return h ? `${h} h ${String(m % 60).padStart(2, '0')}` : `${m} min`; };
const clock = ms => { const s = Math.max(0, Math.ceil(ms / 1000)); return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map(x => String(x).padStart(2, '0')).join(':'); };
const CC = 'https://creativecommons.org/licenses/by-nd/3.0/deed.pt_BR';
const src = (t, u, cut) => `<p class="rv-src">Fonte: ${u ? `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(t)}</a>` : esc(t)}, ${cut ? 'texto sem alterações e sem a imagem' : 'sem alterações'}, licença <a href="${CC}" target="_blank" rel="noopener noreferrer">CC BY-ND 3.0</a>. Este app não tem vínculo com ${PK.link}.</p>`;
const here = () => !cur || cur() === KEY; // a tela deste pacote está aberta? O que chega atrasado não mexe na do outro
let H = null, R = null, at = 1, tick, req = 0, off = false; // H: pacote; R: prova aberta; at: questão na tela

// ---------- Cartão em Praticar ----------
const shown = () => !off && H && H.exams.length && (H.open || H.selling); // só aparece quando dá para abrir ou comprar
const rowH = () => `<div class="mqs"><a class="mq" href="#${KEY}"><span class="mq-i">${ic('school', 20)}</span><span><b>${PK.name}</b><small>${H.exams.reduce((s, x) => s + x.n, 0)} questões oficiais${H.open ? '' : ' · ' + brl(H.price)}</small></span></a></div>`;
function drawEntry() { $(I + 'E').innerHTML = shown() ? `<h3 class="qz-hd">Provas</h3>${rowH()}` : ''; }
async function load() { try { H = await api('GET', HOME); off = false; } catch (e) { if (/não foi ativada/.test(e.message)) off = true; } }
async function entry() { drawEntry(); await load(); drawEntry(); }
async function card() { if (!H) await load(); return shown() ? rowH() : ''; } // atalho em Materiais
async function owned() { await load(); return !!(shown() && H.open); } // linha em Compras

// ---------- Tela do pacote ----------
const top = (t, x = '') => { $(I + 'Top').innerHTML = `<button class="ib" data-rv="back" aria-label="Voltar">${ic('back')}</button><h2>${t}</h2>${x}`; };
const examH = x => {
  const p = x.runs.find(r => r.mode === 'prova'), t = x.runs.find(r => r.mode === 'treino');
  return `<div class="rv-c"><b>${esc(x.title)}</b><small>${x.n} questões${x.last ? ` · última prova: ${x.last.hits} de ${x.last.valid}` : ''}</small>
    ${H.open ? `<div class="rv-2"><button class="btn sm" data-rv="start" data-m="prova" data-k="${esc(x.key)}">${p ? `Continuar prova (${hm(p.left)})` : 'Fazer a prova'}</button><button class="btn gh sm" data-rv="start" data-m="treino" data-k="${esc(x.key)}">${t ? `Treino ${t.answered}/${x.n}` : 'Treinar'}</button></div>
    ${x.last ? `<button class="rv-a" data-rv="see" data-id="${x.last.id}">Ver o resultado da última prova</button>` : ''}` : ''}</div>`;
};
function drawHome() {
  const n = H.exams.reduce((s, x) => s + x.n, 0), m = H.exams[0] ? H.exams[0].minutes / 60 : 5;
  $(I + 'C').innerHTML = `<div class="rv-h">${H.open ? '' : `<div class="rv-c"><h3>${n1(H.exams.length, 'prova oficial', 'provas oficiais')}, ${n} questões</h3>
      <ul class="rv-l"><li>${ic('timer', 20)}<span><b>Prova</b>: ${m} horas no relógio e o resultado no fim</span></li><li>${ic('check', 20)}<span><b>Treino</b>: sem tempo, com a resposta na hora</span></li><li>${ic('doc', 20)}<span>Gabarito definitivo ${PK.of}</span></li><li>${ic('chat', 20)}<span><b>Comentários</b>: os alunos conversam sobre cada questão</span></li></ul>
      ${H.selling ? `<button class="btn w" data-rv="buy">${ic('card', 18)}Comprar por ${brl(H.price)}</button><small class="rv-n">Você paga uma vez, por Pix ou cartão, no Mercado Pago.</small>` : '<button class="btn w" disabled>A venda abre em breve</button>'}</div>`}
    ${H.exams.map(examH).join('')}${H.exams.length ? src(PK.src, PK.url) : '<p class="mut">As provas ainda estão sendo carregadas.</p>'}</div>`;
}
async function home() {
  const n = ++req; top(PK.name); if (H) drawHome(); else $(I + 'C').innerHTML = skel('row', 4);
  try { const d = await api('GET', HOME); if (n !== req) return; H = d; drawHome(); } catch (e) { if (n !== req) return; if (H) fail(e); else $(I + 'C').innerHTML = errH(e); return; }
  if (!H.open && H.selling) { // pagou e fechou a página antes de voltar? Confere os links abertos.
    try { const st = await api('POST', '/pay/check', { product: KEY }); if (st.status === 'paid' && n === req) { toast('Pagamento confirmado. Provas abertas!'); home(); } } catch { /* o aviso automático também libera */ }
  }
}
async function buy() { const r = await api('POST', '/pay/start', { product: KEY }); if (r.paid) { toast('Seu pagamento já tinha entrado. Provas abertas!'); return home(); } toast('Abrindo o Mercado Pago…'); location.href = r.url; }
const start = async (k, m) => { const r = await api('POST', '/reval', { exam: k, mode: m }); close(); go(KEY + '/' + r.id); };
function startAsk(k, m) {
  const x = H.exams.find(e => e.key === k);
  if (m === 'treino' || x.runs.some(r => r.mode === m)) return start(k, m);
  sheet(`<h3>${esc(x.title)}</h3><p>${x.n} questões em ${x.minutes / 60} horas. O relógio começa agora e não para se você sair. Dá para trocar as respostas até entregar.</p><button class="btn w" data-rv="go" data-m="${m}" data-k="${esc(k)}">Começar a prova</button><button class="btn gh w" data-rv="close">Agora não</button>`);
}

// ---------- Prova e treino ----------
const live = () => R && !R.done, prova = () => R.mode === 'prova', q = () => R.questions[at - 1], ans = x => R.answers[x.n];
const rev = () => /\/q$/.test(location.hash); // rev: revendo uma questão (#revalida/12/q ou #enare/12/q), para o Voltar do celular cair no resultado
const count = () => Object.keys(R.answers).length;
async function open(id) {
  stop(); const n = ++req; R = null; top(PK.name); $(I + 'C').innerHTML = skel('row', 5);
  try {
    const d = await api('GET', '/reval/' + id); if (n !== req) return;
    const k = /^enare-/.test(d.exam) ? 'enare' : 'revalida'; if (k !== KEY) return go(k + '/' + id, true); // link com o pacote trocado
    d.end = Date.now() + (d.left || 0); R = d;
    if (R.done) return rev() ? go(KEY + '/' + id, true) : result();
    const i = R.questions.findIndex(x => ans(x) === undefined); at = i < 0 ? R.questions.length : i + 1; draw();
    if (prova()) { tick = setInterval(time, 1000); time(); }
  } catch (e) { if (n === req) $(I + 'C').innerHTML = errH(e); }
}
function time() {
  const l = R.end - Date.now(), e = $(I + 'Tm'); if (e) { e.textContent = clock(l); e.classList.toggle('low', l < 600000); }
  if (l <= 0) { clearInterval(tick); act(async () => { try { await finish(true); } catch (x) { if (!here()) return; tick = setTimeout(() => { if (live() && here()) time(); }, 5000); throw x; } }); }
}
const optH = (x, i) => {
  const a = ans(x), show = 'right' in x, ok = show && x.right === i, no = show && a === i && x.right !== null && !ok;
  return `<button class="rv-o ${ok ? 'ok' : no ? 'no' : a === i ? 'on' : ''}" data-rv="opt" data-i="${i}" aria-pressed="${a === i}" ${show ? 'disabled' : ''}><i>${ok ? ic('check', 18) : no ? ic('x', 18) : L[i]}</i><span>${esc(x.options[i])}${ok ? '<small>Resposta certa</small>' : no ? '<small>Sua resposta</small>' : ''}</span></button>`;
};
const word = x => (!('right' in x) ? '' : x.right === null ? `Questão anulada ${PK.by}. Não conta no resultado.` : ans(x) === undefined ? 'Você deixou em branco.' : ans(x) === x.right ? 'Você acertou.' : `A certa é a ${L[x.right]}.`);
function draw(keep) {
  const x = q(), t = R.questions.length, last = at === t, y = scrollY, zoom = keep ? [...document.querySelectorAll(I + 'C .rv-im')].map(e => e.classList.contains('big') && [e.scrollLeft]) : [];
  top(R.done ? 'Correção' : esc(R.title), live() && prova() ? `<span class="rv-tm" id="${PK.id}Tm" role="timer" aria-label="Tempo restante"></span>` : '');
  if (live() && prova()) $(I + 'Tm').textContent = clock(R.end - Date.now());
  $(I + 'C').innerHTML = `<div class="rv-q"><div class="rv-b"><b>Questão ${at} de ${t}</b><button class="btn gh sm" data-rv="map">${ic('grid', 16)}Ver todas</button></div>
    <span class="rv-pg" aria-hidden="true"><i style="transform:scaleX(${(count() / t).toFixed(3)})"></i></span>
    <div class="rv-t">${x.body.map(b => (b.img ? `<button class="rv-im" data-rv="img" aria-label="Ampliar: ${esc(b.alt || 'figura da questão')}"><img src="${esc(b.img)}" alt="${esc(b.alt || `Figura da questão ${x.n}`)}"></button>` : `<p>${esc(b.t)}</p>`)).join('')}</div>
    <div class="rv-os">${x.options.map((_, i) => optH(x, i)).join('')}</div>${word(x) ? `<p class="rv-w">${word(x)}</p>` : ''}${talkB(x)}
    <div class="rv-2"><button class="btn gh" data-rv="to" data-n="${at - 1}" ${at === 1 ? 'disabled' : ''}>Anterior</button>${last ? (R.done ? '<button class="btn" data-rv="res">Ver o resultado</button>' : '<button class="btn" data-rv="end">Terminar</button>') : `<button class="btn" data-rv="to" data-n="${at + 1}">Próxima</button>`}</div>
    ${src(R.source, R.url, x.body.some(b => /^\[A imagem desta questão/.test(b.t || '')))}</div>`;
  document.querySelectorAll(I + 'C .rv-im').forEach((e, i) => { if (zoom[i]) { e.classList.add('big'); e.scrollLeft = zoom[i][0]; } }); // responder não desfaz a figura ampliada
  scrollTo(0, keep ? y : 0);
}
async function pick(i) {
  const r = R, x = q(); if (!live() || 'right' in x) return;
  if (x.busy) { if (prova()) { x.next = r.answers[x.n] = i; draw(true); } return; } // trocou enquanto salvava: vale a última
  let old = ans(x); x.busy = true; r.answers[x.n] = i; draw(true); // marca na hora; se não salvar, volta e avisa
  const job = (async () => {
    try {
      for (let o = i; ;) {
        x.next = undefined; const d = await api('POST', `/reval/${r.id}/answer`, { n: x.n, opt: o });
        if (d.done) { if (R === r) { close(); open(r.id); } return true; }
        old = d.opt; if (x.next !== undefined && x.next !== d.opt) { o = x.next; continue; }
        r.answers[x.n] = d.opt; if ('right' in d) { x.right = d.right; if ('talk' in d) x.talk = d.talk; } return true;
      }
    } catch (e) { if (old === undefined) delete r.answers[x.n]; else r.answers[x.n] = old; if (R === r) fail(e); return false; } finally { x.busy = false; x.next = undefined; }
  })();
  const jobs = r.jobs = r.jobs || new Set(); jobs.add(job); await job; jobs.delete(job);
  if (R === r && q() === x && $(I + 'C .rv-q')) { draw(true); $(I + 'Live').textContent = word(x); const b = document.querySelector(`${I}C [data-i="${r.answers[x.n]}"]`); if (b && !b.disabled && !$('.shw:not(.out)')) b.focus({ preventScroll: true }); }
}

// ---------- Comentários da questão ----------
// O banco só manda "talk" (quantos comentários há) junto com a resposta certa: antes disso, ou com o banco antigo, não há botão.
const talkB = x => ('talk' in x ? `<button class="btn gh rv-tk" data-rv="talk">${ic('chat', 18)}${x.talk ? n1(x.talk, 'comentário', 'comentários') : 'Comentar a questão'}</button>` : '');
const drafts = new Map(); let tkReq = 0; // rascunhos por questão; tkReq: só a última folha pedida pode abrir
const head = x => `<h3>Comentários da questão ${x.n}</h3>`;
const tkOpen = (r, x) => here() && R === r && q() === x && !!$('.shw:not(.out) [data-tk]');
const tkPaint = (r, x) => { const b = $(I + 'C .rv-tk'); if (b && R === r && q() === x) b.outerHTML = talkB(x); };
async function talk(sent) {
  const r = R, x = q(), n = ++tkReq, k = r.exam + ':' + x.n;
  if (!sent) sheet(`${head(x)}<span class="ldr" data-tk></span>`);
  let l; try { l = await api('GET', `/reval/${r.id}/talk/${x.n}`); } catch (e) {
    if (n !== tkReq || !tkOpen(r, x)) return; if (sent) throw e;
    sheet(`${head(x)}<p class="mut" data-tk>${esc(e.message)}</p><button class="btn gh w" data-rv="talk">Tentar de novo</button>`); return;
  }
  x.talk = l.length; tkPaint(r, x);
  if (n !== tkReq || !tkOpen(r, x)) return; // fechou ou mudou de questão enquanto carregava
  sheet(`${head(x)}${l.length ? `<div class="cms">${cmItems({}, l, 'data-rv="tkDel"')}</div><p class="rv-tn">Escrito por alunos. Vale o gabarito ${PK.of}.</p>` : '<p class="mut">Ninguém comentou ainda. Conte como você chegou à resposta.</p>'}
    <form class="cmf" data-tk><input type="text" id="tkI" placeholder="Escreva um comentário" aria-label="Escreva um comentário" autocomplete="off" maxlength="1000"><button class="send" type="submit" aria-label="Comentar">${ic('send', 20)}</button></form>`, l.length && !sent ? '' : '#tkI');
  const f = $('.sheet [data-tk]'), i = $('#tkI'), box = f.closest('.sheet'); i.value = drafts.get(k) || ''; box.scrollTop = box.scrollHeight;
  i.addEventListener('input', () => drafts.set(k, i.value));
  f.addEventListener('submit', async e => {
    e.preventDefault(); const t = i.value.trim(); if (!t || f.classList.contains('busy')) return; f.classList.add('busy');
    try { await api('POST', `/reval/${r.id}/talk/${x.n}`, { text: t }); } catch (er) { fail(er); f.classList.remove('busy'); return; }
    if (i.value.trim() === t) { drafts.delete(k); i.value = ''; } else drafts.set(k, i.value); // já foi salvo: se a lista não atualizar, tocar de novo não repete
    x.talk++; tkPaint(r, x); if (!tkOpen(r, x)) return;
    try { await talk(true); } catch { f.classList.remove('busy'); toast('Comentário enviado. Abra de novo para ver.'); }
  });
}
const cls = x => (!('right' in x) ? (ans(x) === undefined ? '' : 'on') : x.right === null ? 'nul' : ans(x) === undefined ? '' : ans(x) === x.right ? 'ok' : 'no');
const say = { '': 'em branco', on: 'respondida', ok: 'certa', no: 'errada', nul: 'anulada' };
const mapH = () => `<div class="rv-m">${R.questions.map((x, i) => `<button class="${cls(x)} ${i + 1 === at ? 'cur' : ''}" data-rv="to" data-n="${i + 1}" aria-label="Questão ${x.n}, ${say[cls(x)]}">${x.n}</button>`).join('')}</div>`;
function endAsk() {
  const left = R.questions.length - count();
  sheet(`<h3>${prova() ? 'Entregar a prova?' : 'Terminar o treino?'}</h3><p>${left ? `Você deixou ${n1(left, 'questão', 'questões')} em branco.` : 'Você respondeu todas as questões.'} ${prova() ? 'Depois de entregar não dá para mudar.' : 'Um treino novo começa do zero.'}</p><button class="btn w" data-rv="fin">${prova() ? 'Entregar' : 'Terminar'}</button><button class="btn gh w" data-rv="close">Continuar respondendo</button>`);
}
// Entrega só depois de salvar as respostas que ainda estão indo. up = o tempo acabou: espera pouco e entrega assim mesmo
async function finish(up) {
  const r = R; if (r.jobs && r.jobs.size) {
    const l = await Promise.race([Promise.all(r.jobs), new Promise(ok => setTimeout(ok, up ? 3000 : 10000))]); if (R !== r) return;
    if (!up && !l) throw new Error('Sua última resposta ainda está sendo salva. Tente entregar de novo.'); if (!up && l.includes(false)) throw new Error('Sua última resposta não foi salva. Marque de novo antes de entregar.');
  }
  const d = await api('POST', `/reval/${r.id}/finish`); if (R !== r) return; if (!here()) { R = H = null; return; } close(); clearInterval(tick); R = d; H = null; result();
}
// A nota do Inep nem sempre é o número de acertos. 2025/2: anulada vale ponto para todos (edital 86/2025, 15.2.8).
// 2026/2: nota calculada por modelo estatístico, sem as anuladas e sem estas quatro (edital 76/2026, 13.6 e 16.2; gabarito definitivo).
const SUM = '2025-2', SCALE = { '2026-2': 'questões 12, 33, 67 e 80' };
function cutH(nul) {
  if (R.cut == null) return '';
  const c = String(+R.cut).replace('.', ','), t = R.questions.length;
  if (SCALE[R.exam]) return `<p>Nota de corte desta edição: ${c} pontos. O Inep calculou essa nota por um modelo estatístico, então ela não é o número de acertos.</p><p class="mut">O Inep também tirou do cálculo as ${SCALE[R.exam]}. Aqui elas contam.</p>`;
  if (R.exam === SUM && nul) return `<p>Na conta do Inep: <b>${R.hits + nul} de ${t} pontos</b>, porque nesta edição cada anulada valeu 1 ponto para todos. Nota de corte: ${c}.</p>`;
  return `<p>Nota de corte desta edição: ${c} de ${t} pontos.</p>`;
}
function result() {
  const nul = R.questions.filter(x => x.right === null).length, by = c => R.questions.filter(x => cls(x) === c).length; at = 1;
  top('Resultado');
  $(I + 'C').innerHTML = `<div class="rv-h"><div class="rv-c rv-r"><small>${esc(R.title)} · ${prova() ? 'prova' : 'treino'}</small><h3>${R.hits} de ${R.valid}</h3><b>${R.valid ? Math.round(100 * R.hits / R.valid) : 0}% de acerto</b>
      <p class="mut">${n1(by('no'), 'errada', 'erradas')}, ${by('')} em branco${nul ? `, ${n1(nul, 'anulada', 'anuladas')} ${PK.by}` : ''}${prova() && R.took ? `. Tempo: ${hm(R.took)}` : ''}.</p>${cutH(nul)}</div>
    <h3>Toque numa questão para rever</h3>${mapH()}<button class="btn gh w" data-rv="home">Voltar às provas</button></div>`;
  $(I + 'Live').textContent = `Resultado: ${R.hits} de ${R.valid}`; scrollTo(0, 0);
}

function show(arg) { if (R && R.done && R.id === +arg) { if (rev()) draw(); else result(); } else if (/^\d+$/.test(arg || '')) open(+arg); else { R = null; home(); } }
function stop() { clearInterval(tick); req++; tkReq++; } // saiu da tela: o que ainda estava carregando não vale mais
function reset() { stop(); req++; tkReq++; drafts.clear(); H = R = null; [I + 'E', I + 'C', I + 'Top', I + 'Live'].forEach(x => { $(x).innerHTML = ''; }); }
document.addEventListener('click', e => {
  if (!here()) return; // há um destes por pacote, e só responde o da tela aberta
  const b = e.target.closest('[data-rv]'); if (!b) return; const d = b.dataset;
  switch (d.rv) {
  case 'back': if (R && R.done && $(I + 'C .rv-q')) back(KEY + '/' + R.id); else back('quizzes'); break;
  case 'home': go(KEY, true); break;
  case 'close': close(); break;
  case 'buy': act(buy, b); break;
  case 'start': act(async () => startAsk(d.k, d.m), b); break;
  case 'go': act(() => start(d.k, d.m), b); break;
  case 'see': go(KEY + '/' + d.id); break;
  case 'opt': pick(+d.i); break;
  case 'to': close(); if (!R) break; at = Math.min(R.questions.length, Math.max(1, +d.n)); if (R.done && !rev()) go(`${KEY}/${R.id}/q`); else draw(); break;
  case 'map': sheet(`<h3>Questões</h3><p class="mut">${R.done ? '' : `${count()} de ${R.questions.length} respondidas`}</p>${mapH()}${R.done ? '' : `<button class="btn w" data-rv="end">${prova() ? 'Entregar a prova' : 'Terminar o treino'}</button>`}`); break;
  case 'img': b.classList.toggle('big'); break;
  case 'end': endAsk(); break;
  case 'fin': act(() => finish(), b); break;
  case 'res': back(KEY + '/' + R.id); break;
  case 'talk': talk(); break;
  case 'tkDel': sheet(`<h3 data-tkc>Apagar comentário?</h3><p class="mut">Ele some para todo mundo.</p><button class="btn w" data-rv="tkDelOk" data-id="${d.id}">Apagar</button><button class="btn gh w" data-rv="talk">Cancelar</button>`); break;
  case 'tkDelOk': act(async () => { const r = R, x = q(); await api('DELETE', '/reval/talk/' + d.id); x.talk--; tkPaint(r, x); if (here() && R === r && q() === x && $('.shw:not(.out) [data-tkc]')) await talk(); }, b); break;
  }
});
return { key: KEY, name: PK.name, entry, card, owned, show, stop, reset };
};
