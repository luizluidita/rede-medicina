'use strict';
// Giro Vital (#giro): três tambores giram e 3 iguais em linha dão ponto. Não juntou, perdeu o giro. De vez em quando, por sorte, dá para salvar empurrando uma coluna.
// Não há aposta, moeda nem dinheiro: não juntar só gasta um giro da fase, e a fase pode ser tentada quantas vezes quiser.
// A cada 2 giros perdidos vem uma pergunta de estudo: acertou, ganha 1 giro.
// Acertou: as peças explodem e caem outras (cascata, x2 e x3). Cada acerto conta uma curiosidade, e responder à pergunta sobre ela dobra os pontos do giro. A primeira fase vencida do dia dá uma volta na roleta, que só tem prêmio de brincadeira (figurinhas, fotos, ajudas), nunca desconto.
// Os prêmios são raros de propósito (pedido do dono do app): dão motivo para voltar outro dia.
// Tudo fica guardado só neste aparelho. Temas, peças, textos e desenhos: giro-dados.js.

// ---------- Regras (sem tela, para poder testar) ----------
// A Boneca só para na tela quando vai crescer (BIG): ocupa a coluna inteira e vale por qualquer peça. Assim ela nunca aparece à toa.
// Coluna = 5 peças de cima para baixo: a primeira e a última são as que aparecem espremidas na curva do tambor; as 3 do meio valem.
const GIRO = (() => {
const DATA = typeof module !== 'undefined' ? require('./giro-dados.js') : GIRO_DADOS;
const WILD = 6, NP = 6, STEPS = 5, TOTAL = DATA.THEMES.length * STEPS;
const LINES = [[2, 2, 2], [1, 1, 1], [3, 3, 3], [1, 2, 3], [3, 2, 1]];
const rnd = n => Math.floor(Math.random() * n);
const pick = k => (Math.random() < .045 ? WILD : rnd(k));
const col = k => Array.from({ length: 5 }, () => rnd(k));
// Fase n (a partir de 1): k = peças diferentes, spins = giros, need = pontos, win = chance de já parar com 3 iguais, luck = chance de sair o empurrão da sorte,
// time = segundos para achar o encaixe, two = chance de o empurrão precisar de 2 colunas
// EVERY = giros perdidos até vir uma pergunta que vale 1 giro. A meta (need) conta com isso: quem acerta 6 de cada 10 vence tanto quanto antes delas
const EVERY = 2;
const phase = n => ({ n, th: Math.floor((n - 1) / STEPS) % DATA.THEMES.length, st: (n - 1) % STEPS, k: n < 2 ? 4 : n < 5 ? 5 : 6, spins: 12, need: 15 + Math.floor((n - 1) / 4) + (n % STEPS ? 0 : 1), win: .3 - (n - 1) * .005, luck: .1, time: Math.max(7, 16 - Math.floor((n - 1) * .5)), two: n < 4 ? 0 : Math.min(.5, .1 + n * .02) });
// Linhas formadas: [{ cells: [linha de cada coluna], s: peça }]
function lines(cs, star = 0) {
  const out = [];
  for (const l of LINES) { const t = l.map((r, c) => cs[c][r]), o = [...new Set(t.filter(x => x !== WILD))]; if (o.length < 2) out.push({ cells: l, s: o.length ? o[0] : star }); }
  return out;
}
const points = (ls, star) => ls.reduce((a, l) => a + (l.s === star ? 2 : 1), 0);
// Empurra a coluna: d = 1 desce, -1 sobe; nu = peça que aparece na ponta
const nudge = (c, d, nu) => (d > 0 ? [nu, ...c.slice(0, 4)] : d < 0 ? [...c.slice(1), nu] : c);
// Todos os jeitos de acertar com até m empurrões em colunas diferentes, do melhor para o pior
function solve(cs, m, star = 0) {
  const out = [], D = [0, -1, 1];
  for (const a of D) for (const b of D) for (const c of D) {
    const d = [a, b, c], n = d.filter(Boolean).length; if (!n || n > m) continue;
    const ls = lines(cs.map((x, i) => nudge(x, d[i], -1 - i)), star); if (ls.length) out.push({ d, n, pts: points(ls, star) });
  }
  return out.sort((x, y) => x.n - y.n || y.pts - x.pts);
}
// Sorteia o que sai no giro: 'win' = 3 iguais, 'luck' = empurrão da sorte, 'none' = nada
const fate = L => { const x = Math.random(); return x < L.win ? 'win' : x < L.win + L.luck ? 'luck' : 'none'; };
// Sorteia os tambores até combinar com o que saiu: mv = empurrões necessários (só no empurrão da sorte)
function deal(L, star = 0, out = fate(L)) {
  const mv = out !== 'luck' ? 0 : Math.random() < L.two ? 2 : 1, big = out === 'win' && Math.random() < BIG;
  for (;;) {
    const cs = [col(L.k), col(L.k), col(L.k)]; if (big) cs[rnd(3)][1 + rnd(3)] = WILD;
    const now = lines(grown(cs), star); if (!now.length !== (out !== 'win')) continue;
    if (!mv) return { cs, mv, out }; const s = solve(cs, mv, star); if (s.length && s[0].n === mv) return { cs, mv, out };
  }
}
// Paciente da fase: melhora conforme os pontos. 0 = mal, 1, 2 e 3 = alta
const health = (got, need) => (got >= need ? 3 : Math.min(2, Math.floor(got / need * 3)));
// Hospital: cada parte pede um total de estrelas, e só dá para erguer uma por dia (motivo para voltar). n = partes prontas, day = dia da última
const total = st => Object.values(st).reduce((a, x) => a + x, 0);
const site = (st, n, day, now) => { const h = DATA.HOSP[n], miss = h ? Math.max(0, h[0] - total(st)) : 0; return { full: !h, miss, wait: !!h && !miss && day === now, can: !!h && !miss && day !== now }; };
// Boneca gigante: a coluna onde ela parou vira toda Boneca
const BIG = .2, bigAt = cs => cs.findIndex(c => c.slice(1, 4).includes(WILD)), grown = cs => { const b = bigAt(cs); return cs.map((c, i) => (i === b ? [c[0], WILD, WILD, WILD, c[4]] : c)); };
// Cascata: tira as casas que acertaram, desce o que está acima e completa com peças sorteadas. Se formar linha de novo, é sorte mesmo
const fall = (L, cs, hit) => cs.map((c, i) => { const k = c.filter((_, r) => !hit.some(([a, b]) => a === i && b === r)); return [...Array.from({ length: 5 - k.length }, () => rnd(L.k)), ...k]; });
const stars = left => (left > 2 ? 3 : left > 0 ? 2 : 1);
// Festa da Boneca: uma peça só, que gruda onde cai; sempre fecha pelo menos uma linha. Devolve as casas (0 a 8) que caem em cada rodada
function party(s) {
  const g = Array(9).fill(null), steps = [];
  for (let n = 0; n < 4; n++) { const hit = []; g.forEach((v, i) => { if (v == null && Math.random() < .3) { g[i] = Math.random() < .12 ? WILD : s; hit.push(i); } }); if (hit.length || n < 2) steps.push(hit); }
  const cs = () => [0, 1, 2].map(c => [-9, g[c] ?? -1 - c, g[3 + c] ?? -4 - c, g[6 + c] ?? -7 - c, -9]);
  const full3 = () => lines(cs(), s).filter(l => l.cells.every((r, c) => g[(r - 1) * 3 + c] != null)); // duas Bonecas e uma casa vazia não são linha
  if (!full3().length) { const l = LINES.map(x => x.map((r, c) => (r - 1) * 3 + c)).sort((a, b) => b.filter(i => g[i] != null).length - a.filter(i => g[i] != null).length)[0], hit = l.filter(i => g[i] == null); hit.forEach(i => { g[i] = s; }); steps.push(hit); }
  const ls = full3(), full = g.every(x => x != null); return { s, g, steps, ls, full, pts: full ? 5 : Math.min(3, ls.length) };
}
return { DATA, WILD, NP, STEPS, TOTAL, EVERY, LINES, phase, lines, points, nudge, solve, fate, deal, bigAt, grown, fall, stars, health, total, site, party, pick, rnd };
})();
if (typeof module !== 'undefined') module.exports = GIRO;

if (typeof window !== 'undefined') window.M_GIRO = K => {
const { $, esc, ic } = K, { DATA, WILD, STEPS, TOTAL, EVERY, LINES, phase, lines, points, nudge, solve, deal, bigAt, grown, fall, stars, health, total, site, party, pick, rnd } = GIRO, { THEMES, ASK, QUEST, STICKERS, PHOTOS, PATIENTS, HOSP, patient, hospital, svg } = DATA;
const MQ = matchMedia('(prefers-reduced-motion:reduce)'), calm = () => MQ.matches;
const wait = ms => new Promise(r => setTimeout(r, ms)), clamp = (v, a, b) => Math.min(b, Math.max(a, v)), num = n => n.toLocaleString('pt-BR');
const PH = K.photos || (f => `giro/${f}.webp`);

// ---------- Som ----------
// Feito na hora pelo aparelho, sem arquivo. Usa a mesma chave de liga e desliga dos outros jogos (m_som, ligada de início).
const somOn = () => { try { return localStorage.getItem('m_som') !== '0'; } catch { return true; } };
let AC = null, OUT, HISS;
function audio(ctx) {
  AC = ctx; const c = ctx.createDynamicsCompressor(); c.threshold.value = -16; c.ratio.value = 5; OUT = ctx.createGain(); OUT.gain.value = .85; OUT.connect(c).connect(ctx.destination);
  HISS = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); const x = HISS.getChannelData(0); for (let i = 0; i < x.length; i++) x[i] = Math.random() * 2 - 1;
}
const env = (at, d, v) => { const g = AC.createGain(), t = AC.currentTime + at; g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(v, t + .006); g.gain.exponentialRampToValueAtTime(.0001, t + d); g.connect(OUT); return g; };
const tone = (f, at, d, v = .25, w = 'sine', to = 0) => { const o = AC.createOscillator(), t = AC.currentTime + at; o.type = w; o.frequency.setValueAtTime(f, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + d * .9); o.connect(env(at, d, v)); o.start(t); o.stop(t + d + .03); };
const air = (at, d, v, f, to = 0, k = 'bandpass') => { const s = AC.createBufferSource(), b = AC.createBiquadFilter(), t = AC.currentTime + at; s.buffer = HISS; s.loop = true; b.type = k; b.frequency.setValueAtTime(f, t); if (to) b.frequency.exponentialRampToValueAtTime(to, t + d); s.connect(b).connect(env(at, d, v)); s.start(t, Math.random() * .5); s.stop(t + d + .03); };
const bell = (f, at, v = .28) => { tone(f, at, .5, v); tone(f * 2.76, at, .16, v * .35); tone(f * 2, at, .22, v * .3, 'triangle'); };
const SC = [523, 587, 659, 784, 880, 1047, 1175, 1319, 1568, 1760];
const SND = {
  tap: () => tone(700, 0, .06, .16, 'triangle', 980),
  spin: () => { air(0, .5, .3, 400, 2600); tone(180, 0, .4, .22, 'triangle', 520); },
  tick: v => tone(1500 + v * 500, 0, .03, .07, 'square'),
  stop: c => { tone(150 + c * 24, 0, .16, .8, 'sine', 52); air(0, .06, .3, 1700); tone(SC[c], .01, .16, .12, 'triangle'); },
  push: () => { air(0, .1, .22, 900, 2200); tone(330, .02, .1, .22, 'triangle', 440); },
  hit: n => { const b = Math.min(n, 5); [0, 2, 4, 5].forEach((k, i) => bell(SC[Math.min(9, b + k - (k ? 1 : 0))], i * .075)); tone(110, 0, .25, .6, 'sine', 48); air(.05, .5, .08, 7000, 0, 'highpass'); },
  miss: () => { tone(240, 0, .2, .26, 'triangle', 180); tone(170, .16, .32, .28, 'triangle', 110); },
  hurry: () => tone(990, 0, .07, .16, 'square'),
  stick: n => { bell(SC[Math.min(9, n)], 0, .3); tone(120, 0, .12, .5, 'sine', 60); },
  party: () => { [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => { tone(f, i * .1, .22, .16, 'sawtooth'); bell(f * 2, i * .1, .1); }); [0, .2, .4, .6].forEach(t => tone(140, t, .18, .7, 'sine', 46)); },
  heart: () => { [0, .42, .84, 1.2].forEach(t => { tone(66, t, .16, .9, 'sine', 40); tone(58, t + .15, .14, .6, 'sine', 38); }); tone(392, .1, 1.2, .07, 'triangle', 784); },
  boom: () => { air(0, .3, .5, 1800, 200, 'lowpass'); tone(130, 0, .28, .8, 'sine', 40); [1319, 1760, 2093].forEach((f, i) => tone(f, .03 + i * .04, .12, .1, 'triangle')); },
  peg: () => { tone(1250, 0, .035, .2, 'triangle', 800); air(0, .02, .16, 3000); },
  win: () => { [[523, 659, 784], [587, 740, 880], [659, 784, 1047, 1319]].forEach((c, i) => { c.forEach(f => tone(f, i * .22, i === 2 ? 1 : .24, .12, 'sawtooth')); tone(c[0] / 4, i * .22, .3, .6, 'sine'); }); [1047, 1319, 1568, 2093].forEach((f, i) => bell(f, .5 + i * .08, .18)); },
  gift: () => { air(0, .35, .14, 700, 6000); [784, 988, 1175, 1568, 1976].forEach((f, i) => bell(f, .15 + i * .07, .2)); },
  lose: () => [[392, 0], [349, .2], [294, .42]].forEach(([f, t]) => { bell(f, t, .22); })
};
function beep(k, a = 0) {
  if (!somOn() || K.cur() !== 'giro' || navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
  try { if (!AC) audio(new (window.AudioContext || window.webkitAudioContext)()); if (AC.state === 'suspended') AC.resume(); SND[k](a); } catch { /* sem som */ }
}
// ---------- Vibração ----------
// Mesma chave de liga e desliga do Plantão de Três (m_vib, ligada de início). O iPhone não deixa um site vibrar: lá o botão nem aparece.
const canVib = typeof navigator.vibrate === 'function', vibOn = () => { try { return localStorage.getItem('m_vib') !== '0'; } catch { return true; } };
// Tempos em milésimos: vibra, para, vibra... Cada um segue a animação ou o som do mesmo nome
const VIB = {
  tap: 12, spin: [22, 60, 14], stop: i => [24, 30, 46][i], push: 18, hurry: 28, stick: 24, fall: 18, peg: 9, miss: 80, lose: [60, 90, 40],
  heart: [35, 115, 22, 248, 35, 115, 22, 248, 35, 115, 22, 188, 45, 105, 28], // as batidas de SND.heart
  hit: [22, 34, 30], slap: f => Math.round(40 + 24 * f), land: 20, boom: [48, 26, 22], big: [30, 40, 40, 40, 100],
  party: [50, 150, 50, 150, 50, 150, 100], win: [60, 160, 60, 160, 170], gift: [22, 60, 26, 60, 70]
};
let buzzed = false;
function shake(k, a) { if (!canVib || !vibOn() || K.cur() !== 'giro' || document.hidden) return; buzzed = true; try { const v = VIB[k]; navigator.vibrate(typeof v === 'function' ? v(a) : v); } catch { /* sem vibração */ } }
const still = () => { if (buzzed) try { buzzed = false; navigator.vibrate(0); } catch { /* sem vibração */ } };
const PHONE = on => `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 4h6a1.500 1.500 0 0 1 1.500 1.500v13A1.500 1.500 0 0 1 15 20H9a1.500 1.500 0 0 1-1.500-1.500v-13A1.500 1.500 0 0 1 9 4Z"/>${on ? '<path d="M4 9v6M1 10.500v3M20 9v6M23 10.500v3"/>' : '<path d="M3 3l18 18"/>'}</svg>`;
function vibShow() { const b = $('#giVb'), on = vibOn(); if (!b) return; b.innerHTML = PHONE(on); b.setAttribute('aria-label', on ? 'Vibração ligada. Desligar' : 'Vibração desligada. Ligar'); b.setAttribute('aria-pressed', on); }
function vibFlip() { try { localStorage.setItem('m_vib', vibOn() ? '0' : '1'); } catch { /* sem armazenamento */ } dispatchEvent(new Event('m-vib')); vibShow(); if (vibOn()) shake('hit'); else still(); }

// ---------- O que fica guardado neste aparelho ----------
// st = estrelas de cada fase, seen = vezes que cada curiosidade apareceu, ph = fotos, fig = figurinhas (nomes), tips = dicas, up = ajudas para a próxima fase, day = dia da última roleta, hn = partes prontas do hospital, hd = dia da última parte, hits = acertos, qz = vezes que cada pergunta que vale giro foi acertada
let S = null, sOf = '';
// Conta do dono do app (owner, no giro-dados.js): vem com todas as figurinhas, fotos e ajudas, e com as fases abertas. As estrelas continuam só das fases vencidas.
let boss = false;
const gift = () => { S.fig = STICKERS.map(f => f.name); S.ph = PHOTOS.map(p => p[0]); S.tips = Math.max(S.tips, 20); if (!S.gift) { S.gift = 1; S.up = { spin: 1, party: 1 }; } };
const sKey = () => 'm_giro_' + (K.me() ? K.me().id : '');
function load() { const k = sKey(); if (S && sOf === k) return; sOf = k; S = { st: {}, seen: {}, ph: [], fig: [], tips: 2, up: {}, day: '', hn: 0, hd: '', hits: 0, qz: {} }; try { Object.assign(S, JSON.parse(localStorage.getItem(k) || '{}')); } catch { /* sem armazenamento */ } fix(); S.fig = [...new Set(S.fig.map(n => DATA.WAS[n] || n))]; boss = DATA.owner(K.me()); if (boss) gift(); }
// Dado estragado volta ao valor inicial, em vez de travar o jogo
function fix() { const D0 = { st: {}, seen: {}, ph: [], fig: [], tips: 2, up: {}, day: '', hn: 0, hd: '', hits: 0, qz: {} }; for (const [k, v] of Object.entries(D0)) if (S[k] == null || typeof S[k] !== typeof v || Array.isArray(S[k]) !== Array.isArray(v)) S[k] = v; if (S.dc && typeof S.dc.a !== 'string') delete S.dc; if (S.due && !PZ.some(p => p[0] === S.due)) S.due = ''; }
// Outra aba deste aparelho gravou: usa o que ela guardou, para uma não apagar o progresso da outra
let stale = false; addEventListener('storage', e => { if (S && e.key === sKey()) { S = null; load(); stale = true; } });
const save = () => { try { localStorage.setItem(sKey(), JSON.stringify(S)); } catch { /* sem armazenamento */ } };
const done = n => S.st[n] > 0, next = () => { for (let n = 1; n <= TOTAL; n++) if (!done(n)) return n; return TOTAL; }, open = n => boss || n === 1 || done(n - 1) || done(n);
const today = () => new Date().toLocaleDateString('sv'), wheelOk = () => S.day !== today();
const plot = () => site(S.st, S.hn, S.hd, today());
const found = t => Object.keys(S.seen).filter(k => t == null || k.startsWith(t + '.')).length, NF = THEMES.reduce((a, t) => a + t.facts.flat().length, 0);
const own = (n, list = S.fig) => list.includes(n);

// ---------- Desenhos ----------
// No começo da página: os degradês daqui valem mesmo que outra tela, escondida, repita os ids
document.body.insertAdjacentHTML('afterbegin', `<svg width="0" height="0" style="position:absolute" aria-hidden="true">${DATA.DEFS}${THEMES.map((t, i) => t.art.map((a, o) => `<symbol id="gip${i}${o}" viewBox="-6 -10 112 118">${a}</symbol>`).join('')).join('')}<symbol id="gipw" viewBox="0 0 100 100">${DATA.WILD}</symbol></svg>`);
const pic = (t, o) => `<svg viewBox="0 0 112 118" aria-hidden="true"><use href="#gip${o === WILD ? 'w' : '' + t + o}"/></svg>`;
const figS = f => `<svg class="gi-fig" viewBox="-14 -24 228 228" aria-hidden="true">${f.art}</svg>`;
const figH = f => `<span class="gi-st" role="img" aria-label="Figurinha: ${esc(f.name)}">${figS(f)}<b>${esc(f.name)}</b></span>`;
const star = on => `<svg class="gi-sr ${on ? 'on' : ''}" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l3 6.500 7 .8-5.200 4.800 1.400 7L12 17.600 5.800 21.100l1.400-7L2 9.300l7-.8Z"/></svg>`;
// ---------- Boneca em movimento (boneca.js) ----------
const { dance, doll } = window.BONECA;
// Um relógio só para todas; para quando nenhuma está à vista
let dolls = [], beat = 0, was_ = 0;
const alive = () => { if (!beat && !calm()) { was_ = 0; beat = requestAnimationFrame(pulse); } };
function pulse(t) { beat = 0; const dt = was_ ? (t - was_) / 1000 : .016; was_ = t; dolls = dolls.filter(d => d.svg.isConnected); if (K.cur() !== 'giro' || !dolls.length) return; const v = $('#giV'), over = v && !v.hidden; for (const d of dolls) if (!over || v.contains(d.svg)) d.step(dt); beat = requestAnimationFrame(pulse); }
const wake = box => { for (const e of box.querySelectorAll('.gi-dc')) dolls.push(doll(e)); alive(); };
let ca = null;
function mood(m, again) { const e = $('#giCa'); if (!e) return; if (!ca || !ca.svg.isConnected) { e.innerHTML = dance(m); ca = doll(e.firstChild); dolls.push(ca); } else ca.go(m, again); alive(); }

// Peças viram imagem uma vez por tema: na telha do tambor, borrada (girando), solta e a sombra que dá a espessura
let SP = null, spOf = '';
const img = s => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(s); });
const cvs = (w, h) => { const c = document.createElement('canvas'); c.width = Math.ceil(w); c.height = Math.ceil(h); return c; };
const RAW = {};
async function sprites(th) {
  const key = `${th}|${CW}|${CH}|${D}`; if (spOf === key && SP) return;
  if (!RAW[th]) RAW[th] = await Promise.all([...THEMES[th].art.map(a => img(svg(a, '-6 -10 112 118', 'width="672" height="708"'))), img(svg(DATA.WILD, '-6 -6 112 112', 'width="708" height="708"'))]);
  const w = CW * D, h = CH * D, [t1, t2] = THEMES[th].tile, s = Math.min(h * 1.0, w * .92);
  const tile = RAW[th].map((im, i) => { const c = cvs(w, h), g = c.getContext('2d'), G = g.createLinearGradient(0, 0, 0, h); if (i === WILD) { G.addColorStop(0, '#fff3b0'); G.addColorStop(1, '#ffc84a'); } else { G.addColorStop(0, t1); G.addColorStop(1, t2); } g.fillStyle = G; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(255,255,255,.8)'; g.fillRect(0, 0, w, h * .022); g.fillStyle = 'rgba(40,10,60,.22)'; g.fillRect(0, h * .978, w, h * .022); g.drawImage(im, (w - s * .95) / 2, (h - s) / 2, s * .95, s); return c; });
  const blur = RAW[th].map((im, i) => { const c = cvs(w / 2, h / 2), g = c.getContext('2d'); g.scale(.5, .5); g.fillStyle = i === WILD ? '#ffdc7a' : t2; g.fillRect(0, 0, w, h); g.globalAlpha = .17; for (let k = -4; k <= 4; k++) g.drawImage(im, (w - s * .95) / 2, (h - s) / 2 + k * h * .1, s * .95, s); return c; });
  { const c = cvs(w, h), g = c.getContext('2d'), G = g.createLinearGradient(0, 0, 0, h); G.addColorStop(0, t1); G.addColorStop(1, t2); g.fillStyle = G; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(40,10,60,.22)'; g.fillRect(0, h * .978, w, h * .022); tile[NONE] = blur[NONE] = c; }
  const Z = Math.ceil(h * 1.3), solo = RAW[th].map(im => { const c = cvs(Z, Z); c.getContext('2d').drawImage(im, Z * .025, 0, Z * .95, Z); return c; });
  const edge = solo.map(o => { const c = cvs(Z, Z), g = c.getContext('2d'); g.drawImage(o, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = '#5b2a7a'; g.fillRect(0, 0, Z, Z); return c; });
  SP = { tile, blur, solo, edge, Z }; spOf = key; dirty = true;
}

// ---------- Tela ----------
let R0 = null, cx, fc, W = 0, H = 0, CW = 1, CH = 1, D = 1, FD = 1, TOP = 4, RAD = 1, dirty = true, bw = 0, bh = 0, ox = 0, oy = 0;
const STEP = 31 * Math.PI / 180, EDGE = 77 * Math.PI / 180;
// Fachos de luz do palco, desenhados uma vez
const lasers = () => document.querySelectorAll('#giH .gi-lz').forEach(c => { c.width = 95; c.height = 165; const x = c.getContext('2d'), g = x.createLinearGradient(0, 0, 0, 165); g.addColorStop(0, 'rgba(255,255,255,.42)'); g.addColorStop(.92, 'rgba(255,255,255,0)'); x.fillStyle = g; x.beginPath(); x.moveTo(41.8, 0); x.lineTo(53.2, 0); x.lineTo(95, 165); x.lineTo(0, 165); x.fill(); });
function build() {
  $('#giH').innerHTML = `<div class="gi-bg" id="giBg" aria-hidden="true"><canvas class="gi-ray"></canvas><canvas class="gi-spd"></canvas><div id="giFl"></div><canvas class="gi-lz a"></canvas><canvas class="gi-lz b"></canvas><i class="gi-flr"></i></div>
  <section class="gi-hud"><small id="giG"></small><div class="gi-sp"><b id="giL"></b><small id="giL2"></small></div><div class="gi-br" id="giBr"><svg class="gi-ecg" viewBox="0 0 120 26" preserveAspectRatio="none" aria-hidden="true"><path id="giEc"/></svg><i></i><span id="giP"></span></div><div class="gi-pa" id="giPa" role="img"></div></section>
  <div class="gi-mc" id="giMc"><div class="gi-top"><div id="giCa" aria-hidden="true"></div><div class="gi-sy" id="giSy" aria-live="polite"></div></div>
    <div class="gi-pv"><div class="gi-bx" id="giBx"><div class="gi-lt" id="giLt" aria-hidden="true"></div>
      <div class="gi-wn" id="giWn"><canvas id="giC" role="img" aria-label="Tambores"></canvas><i class="gi-gls" aria-hidden="true"></i></div>
      <div class="gi-ar">${[0, 1, 2].map(c => `<div>${[['up', 'cima'], ['down', 'baixo']].map(([k, t]) => `<button data-gi="${k}" data-c="${c}" aria-label="Empurrar a coluna ${c + 1} para ${t}">${ic('chup', 24)}</button>`).join('')}</div>`).join('')}</div></div></div></div>
  <div class="gi-cd" id="giCd" aria-live="polite"></div>
  <div class="gi-ct"><button class="gi-hp" data-gi="tip" id="giTp" aria-label="Usar uma dica"></button><button class="gi-go" data-gi="go" id="giGo"><svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="54"/><circle id="giRg" cx="60" cy="60" r="54" pathLength="100" stroke-dasharray="100 200"/></svg><span id="giGt">Girar</span></button><div class="gi-pt" id="giPt"></div></div>
  <canvas id="giX" aria-hidden="true"></canvas><div class="gi-ov" id="giV" role="dialog" aria-modal="true" aria-label="Giro Vital" hidden></div>`;
  R0 = $('#giC'); cx = R0.getContext('2d'); fc = $('#giX').getContext('2d');
  const lamp = i => { const p = i / 26 * 4, s = Math.floor(p), f = (p - s) * 100; return `<i style="${s === 0 ? `left:${f}%;top:0` : s === 1 ? `left:100%;top:${f}%` : s === 2 ? `left:${100 - f}%;top:100%` : `left:0;top:${100 - f}%`}"></i>`; }; $('#giLt').innerHTML = [0, 1, 2].map(k => `<p>${Array.from({ length: 26 }, (_, i) => (i % 3 === k ? lamp(i) : '')).join('')}</p>`).join('');
  window.BONECA.rays($('.gi-ray'), 512, 22.5, [[0, 8, 1]], [[0, 1], [.113, 1], [.877, 0], [1, 0]]); window.BONECA.rays($('.gi-spd'), 1024, 11, [[0, .7, .75], [7, 7.4, .5]], [[0, 0], [.368, 0], [.622, 1], [1, 1]]); lasers();
  $('#giSom').insertAdjacentHTML('beforebegin', `<button class="gi-fb" id="giFb" data-gi="figs" type="button">Figurinhas</button>${canVib ? '<button class="ib" id="giVb" data-gi="vib" type="button"></button>' : ''}`);
  R0.addEventListener('pointerdown', grab); new ResizeObserver(fit).observe($('#giWn')); new ResizeObserver(fit).observe($('#giH'));
}
function fit() {
  const w = $('#giWn').clientWidth, h = $('#giWn').clientHeight, H0 = $('#giH'); if (w < 40 || h < 40) return;
  D = Math.min(TOP, devicePixelRatio || 1); FD = Math.min(2, D); bw = H0.clientWidth; bh = H0.clientHeight; const X = $('#giX'); if (X.width !== Math.round(bw * FD) || X.height !== Math.round(bh * FD)) { X.width = Math.round(bw * FD); X.height = Math.round(bh * FD); }
  const a = H0.getBoundingClientRect(), b = $('#giWn').getBoundingClientRect(); ox = b.left - a.left; oy = b.top - a.top;
  if (w !== W || h !== H || R0.width !== Math.round(w * D)) { W = w; H = h; R0.width = Math.round(w * D); R0.height = Math.round(h * D); RAD = H / 2 / Math.sin(EDGE); CW = W / 3; CH = RAD * STEP; shade = null; }
  dirty = true; if (L) sprites(L.th).then(run); else run();
}
const mid = (c, r) => [CW * (c + .5), H / 2 + Math.sin(r * STEP) * RAD]; // centro da casa: r = -1, 0, 1

// ---------- Tambores ----------
const NONE = WILD + 1; // telha sem peça, para a cascata
// reel = { arr, p }: a peça arr[p] está no meio; arr[p + 1] aparece acima dela
let reels = [0, 1, 2].map(() => ({ arr: [0, 1, 2, 3, 4], p: 2, v: 0 })), popW = null, fest = null, drops = null, shade = null;
const at = (a, i) => a[((i % a.length) + a.length) % a.length];
const rest = c => { const n = [rnd(L.k), rnd(L.k)]; return { arr: [n[0], ...[...c].reverse(), n[1]], p: 3, v: 0 }; };
function drawReel(r, c, w, h) {
  const x0 = c * w, set = r.v > .012 ? SP.blur : SP.tile, st = r.v > .012 ? Math.ceil(D * 2) : Math.max(2, Math.round(D)), cy = h / 2, R = RAD * D, sh = set[0].height, sw = set[0].width;
  for (let y = 0; y < h; y += st) {
    const th = Math.asin(clamp((y + st / 2 - cy) / R, -1, 1)), q = r.p - th / STEP + .5, i = Math.floor(q), f = 1 - (q - i), co = Math.cos(th), k = .9 + .1 * co, d = st / (R * co * STEP) * sh;
    cx.drawImage(set[at(r.arr, i)], 0, clamp(f * sh - d / 2, 0, sh - d), sw, d, x0 + w * (1 - k) / 2, y, w * k, st);
  }
}
// Aro dourado entre os tambores: os dentes giram junto, e dão a noção de cilindro
function drawRims() {
  const w = R0.width / 3, h = R0.height, R = RAD * D, z = Math.max(5 * D, w * .055); [0, 1, 2, 3].forEach(i => {
    const r = reels[Math.min(2, i)], x = clamp(i * w, z / 2, R0.width - z / 2), G = cx.createLinearGradient(x - z / 2, 0, x + z / 2, 0); G.addColorStop(0, '#6a2f04'); G.addColorStop(.45, '#ffdf7d'); G.addColorStop(1, '#8a4306'); cx.fillStyle = G; cx.fillRect(x - z / 2, 0, z, h); cx.fillStyle = 'rgba(70,24,0,.75)';
    const S1 = STEP / 3, o = ((r.p % 1) + 1) % 1 * STEP; for (let k = -9; k <= 9; k++) { const a = k * S1 + o % S1; if (Math.abs(a) > EDGE) continue; cx.fillRect(x - z / 2, h / 2 + Math.sin(a) * R, z, Math.max(1, 2.4 * D * Math.cos(a))); }
  });
}
function drawFlash(now) { flash.forEach((t, i) => { const u = (now - t) / 230; if (u < 0 || u > 1) return; const w = R0.width / 3, G = cx.createLinearGradient(0, 0, 0, R0.height); G.addColorStop(0, 'rgba(255,240,170,0)'); G.addColorStop(1, `rgba(255,240,170,${.75 * (1 - u)})`); cx.fillStyle = G; cx.fillRect(i * w, 0, w, R0.height); }); }
// Suspense: escurece os dois tambores parados, o par pulsa e a coluna que falta fica acesa
function drawTense(now) {
  const u = (now - tense.t0) / 1000, w = R0.width / 3, h = R0.height; cx.fillStyle = `rgba(18,4,40,${.6 * Math.min(1, u * 5)})`; cx.fillRect(0, 0, w * 2, h);
  const q = .5 + .5 * Math.sin(u * 13), G = cx.createLinearGradient(w * 2, 0, w * 3, 0); G.addColorStop(0, `rgba(255,214,80,${.55 + .35 * q})`); G.addColorStop(.18, 'rgba(255,214,80,0)'); G.addColorStop(.82, 'rgba(255,214,80,0)'); G.addColorStop(1, `rgba(255,214,80,${.55 + .35 * q})`); cx.fillStyle = G; cx.fillRect(w * 2, 0, w, h);
  tense.cells.forEach(([c, r, s]) => { const [x, y] = mid(c, r - 2); coin(s, x * D, y * D, Math.sin(u * 5) * .25, .84 + .1 * q); });
}
function drawShade(w, h) {
  const c = cvs(w, h), g = c.getContext('2d'), G = g.createLinearGradient(0, 0, 0, h);
  [[0, 'rgba(20,4,40,.86)'], [.13, 'rgba(20,4,40,.4)'], [.3, 'rgba(20,4,40,0)'], [.72, 'rgba(20,4,40,0)'], [.88, 'rgba(20,4,40,.42)'], [1, 'rgba(20,4,40,.9)']].forEach(([a, b]) => G.addColorStop(a, b)); g.fillStyle = G; g.fillRect(0, 0, w, h);
  const T = g.createLinearGradient(0, h * .16, 0, h * .46); T.addColorStop(0, 'rgba(255,255,255,0)'); T.addColorStop(.5, 'rgba(255,255,255,.34)'); T.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = T; g.fillRect(0, h * .16, w, h * .3);
  for (const x of [1, 2]) { const s = w / 60, B = g.createLinearGradient(x * w / 3 - s, 0, x * w / 3 + s, 0); B.addColorStop(0, 'rgba(20,4,40,0)'); B.addColorStop(.5, 'rgba(20,4,40,.95)'); B.addColorStop(1, 'rgba(20,4,40,0)'); g.fillStyle = B; g.fillRect(x * w / 3 - s, 0, s * 2, h); }
  return c;
}
// Peça solta, com espessura, girando em pé (a = ângulo) e aumentada (z)
function coin(s, x, y, a, z) {
  const S0 = SP.Z * z, c = Math.cos(a), k = Math.max(.06, Math.abs(c)), t = Math.sin(a) * CH * D * .07; cx.save(); cx.translate(x, y);
  for (let i = 5; i > 0; i--) cx.drawImage(SP.edge[s], -S0 * k / 2 + t * i / 5 * 1.6, -S0 / 2 + i * .5 * D, S0 * k, S0);
  if (c < 0 && s !== WILD) cx.scale(-1, 1); cx.drawImage(SP.solo[s], -S0 * k / 2, -S0 / 2, S0 * k, S0); cx.restore();
}
const back = u => 1 + 2.2 * (u - 1) ** 3 + 1.2 * (u - 1) ** 2;
function drawPop(now) {
  const u = (now - popW.t0) / 1000, w = CW * D; cx.fillStyle = `rgba(22,6,44,${.62 * Math.min(1, u * 5)})`; cx.fillRect(0, 0, R0.width, R0.height);
  popW.ls.forEach((l, n) => { const a = mid(0, l.cells[0] - 2), b = mid(2, l.cells[2] - 2), e = clamp(u * 3.2 - n * .3, 0, 1); cx.lineCap = 'round'; [[.2, 'rgba(255,190,40,.35)'], [.1, 'rgba(255,225,110,.8)'], [.035, '#fff']].forEach(([z, k]) => { cx.strokeStyle = k; cx.lineWidth = CH * D * z; cx.beginPath(); cx.moveTo(a[0] * D - w * .2, a[1] * D); cx.lineTo((a[0] + (b[0] - a[0]) * e) * D + w * .2 * e, (a[1] + (b[1] - a[1]) * e) * D); cx.stroke(); }); });
  popW.cells.forEach(([c, r, s], i) => { const t = clamp((u - i * .07) / .38, 0, 1); if (t <= 0 || popW.fly && s !== WILD && now > popW.t0 + 300 + i * 55) return; const [x, y] = mid(c, r - 2), z = .78 + .3 * back(t), sp = u - .1 - i * .09, a = sp > 0 && sp < .75 && !calm() ? (1 - (1 - sp / .75) ** 3) * Math.PI * 2 : calm() ? 0 : Math.sin(u * 3 + i) * .22; coin(s, x * D, (y - Math.sin(clamp(u * 2.2 - i * .12, 0, 1) * Math.PI) * CH * .3) * D, a, z); });
}
function drawFest(now) {
  const w = R0.width / 3, h = R0.height / 3, g = cx.createRadialGradient(R0.width / 2, R0.height / 2, 0, R0.width / 2, R0.height / 2, R0.height * .8); g.addColorStop(0, '#8a2be0'); g.addColorStop(1, '#2a0a5e'); cx.fillStyle = g; cx.fillRect(0, 0, R0.width, R0.height);
  fest.c.forEach((q, i) => {
    const x = i % 3 * w, y = Math.floor(i / 3) * h, p = 4 * D; cx.fillStyle = q.s != null ? 'rgba(255,214,90,.34)' : 'rgba(255,255,255,.08)'; cx.beginPath(); if (cx.roundRect) cx.roundRect(x + p, y + p, w - 2 * p, h - 2 * p, 14 * D); else cx.rect(x + p, y + p, w - 2 * p, h - 2 * p); cx.fill();
    if (q.s != null) { const u = clamp((now - q.t) / 420, 0, 1); coin(q.s, x + w / 2, y + h / 2, calm() ? 0 : (1 - u) ** 2 * 7 + (fest.end ? Math.sin(now / 260 + i) * .35 : 0), .72 + .22 * back(u)); }
    else if (fest.spin) { cx.save(); cx.beginPath(); cx.rect(x + p, y + p, w - 2 * p, h - 2 * p); cx.clip(); const f = (now / 95 + i * .37) % 1; [-1, 0, 1].forEach(k => { if ((Math.floor(now / 95 + i * .37) + k + i) % 3) return; cx.globalAlpha = .55; cx.drawImage(SP.solo[fest.s], x + (w - h * .9) / 2, y + (f + k) * h, h * .9, h * .9); }); cx.globalAlpha = 1; cx.restore(); }
  });
}
// Cascata: as peças soltas descem pela curva do tambor até a casa nova. drops = { t0, l: [{ c, s, from, to, w }] }
function drawDrops(now) {
  const z = Math.min(CH * D, CW * D * .92);
  for (const q of drops.l) {
    const u = clamp((now - drops.t0 - q.w) / 400, 0, 1), e = q.from === q.to ? 1 : u < .72 ? (u / .72) ** 2 : 1 - Math.sin((u - .72) / .28 * Math.PI) * .13, a = (q.from + (q.to - q.from) * e - 2) * STEP, k = Math.cos(Math.max(a, -1.4)), y = a < -1.4 ? H / 2 - RAD * (.985 - (a + 1.4) * .7) : H / 2 + Math.sin(a) * RAD, w = z * .95 * (.9 + .1 * k), h = z * k;
    if (y > -CH) cx.drawImage(SP.solo[q.s], CW * (q.c + .5) * D - w / 2, y * D - h / 2, w, h);
  }
}
let snap = null;
function paint(now) {
  if (!SP || !W) return; dirty = false; if (fest) { drawFest(now); if (popW) drawPop(now); return; }
  // Na comemoração os tambores estão parados: ficam guardados numa imagem, em vez de redesenhados a cada quadro
  const hold = popW && !drops && !tense && !moves.size, key = hold && reels.map(r => r.p + ':' + r.arr).join('|') + spOf + R0.width + '/' + R0.height; if (hold && snap && snap.key === key) { cx.drawImage(snap, 0, 0); drawFlash(now); drawPop(now); return; }
  cx.fillStyle = '#1a0830'; cx.fillRect(0, 0, R0.width, R0.height); reels.forEach((r, c) => drawReel(r, c, R0.width / 3, R0.height));
  if (!shade || shade.width !== R0.width || shade.height !== R0.height) shade = drawShade(R0.width, R0.height); if (drops) drawDrops(now); drawRims(); cx.drawImage(shade, 0, 0); if (hold) { if (!snap || snap.width !== R0.width || snap.height !== R0.height) snap = cvs(R0.width, R0.height); snap.key = key; snap.getContext('2d').drawImage(R0, 0, 0); } drawFlash(now); if (tense) drawTense(now); if (popW) drawPop(now);
}

// ---------- Confete, faíscas e peças que voam ----------
let parts = [];
const fx = p => { if (parts.length < 260 && !calm()) { parts.push({ t0: performance.now(), ...p }); run(); } };
const CONF = ['#ffd23e', '#ff5fa9', '#4be3c1', '#8b6bff', '#5bb8ff', '#ffffff'];
function sparks(x, y, n, pow = 1) { for (let i = 0; i < n; i++) { const a = Math.random() * 6.3, v = (90 + Math.random() * 260) * pow; fx({ k: i % 3 ? 'bit' : 'star', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 120, a, w: 5 + Math.random() * 7, c: CONF[i % 6], d: 600 + Math.random() * 500 }); } fx({ k: 'ring', x, y, r: 90 * pow, c: '#ffe680', d: 420 }); }
function rain(n = 110) { for (let i = 0; i < n; i++) fx({ k: 'bit', x: bw * (i % 2 ? -.02 : 1.02), y: bh * .72, vx: (i % 2 ? 1 : -1) * (40 + Math.random() * 430), vy: -(330 + Math.random() * 520), a: Math.random() * 6, w: 8 + Math.random() * 8, c: CONF[i % 6], d: 1700 + Math.random() * 900 }); }
function paintFx(now) {
  fc.setTransform(FD, 0, 0, FD, 0, 0); fc.clearRect(0, 0, bw, bh); parts = parts.filter(p => now < p.t0 + p.d);
  for (const p of parts) {
    const u = (now - p.t0) / p.d, s = (now - p.t0) / 1000; if (u < 0) continue; fc.globalAlpha = Math.min(1, (1 - u) * 2.2); fc.fillStyle = fc.strokeStyle = p.c;
    if (p.k === 'ring') { fc.lineWidth = 12 * (1 - u); fc.beginPath(); fc.arc(p.x, p.y, p.r * (1 - (1 - u) ** 3), 0, 7); fc.stroke(); continue; }
    if (p.k === 'fly') {
      const A = clamp(u / .42, 0, 1), B = clamp((u - .5) / .5, 0, 1), o = 1 - (1 - A) ** 3, e = B * B * B, x = p.x + (p.mx - p.x) * o + (p.tx - p.mx) * e, y = p.y + (p.my - p.y) * o + (p.ty - p.my) * e, z = p.w * (1 + .55 * o) * (1 - .72 * e), c = Math.cos(o * Math.PI * 2), k = Math.max(.08, Math.abs(c)); fc.globalAlpha = 1;
      if (B > 0) for (let q = 3; q > 0; q--) { const b = Math.max(0, B - q * .07), f = b * b * b, zz = z * (1 - q * .14); fc.globalAlpha = .16; fc.drawImage(SP.solo[p.s], p.mx + (p.tx - p.mx) * f - zz / 2, p.my + (p.ty - p.my) * f - zz / 2, zz, zz); } fc.globalAlpha = 1;
      for (let q = 4; q > 0; q--) fc.drawImage(SP.edge[p.s], x - z * k / 2 + Math.sin(o * Math.PI * 2) * q * 1.6, y - z / 2 + q, z * k, z); fc.save(); fc.translate(x, y); if (c < 0) fc.scale(-1, 1); fc.drawImage(SP.solo[p.s], -z * k / 2, -z / 2, z * k, z); fc.restore(); continue;
    }
    fc.save(); fc.translate(p.x + p.vx * s * (1 - u * .35), p.y + p.vy * s + 480 * s * s); fc.rotate(p.a + s * 5); fc.scale(1, Math.cos(s * 9 + p.a)); if (p.k === 'star') { fc.beginPath(); for (let i = 0; i < 10; i++) { const q = i % 2 ? p.w * .45 : p.w; fc.lineTo(Math.cos(i * .628) * q, Math.sin(i * .628) * q); } fc.fill(); } else fc.fillRect(-p.w / 2, -p.w / 3, p.w, p.w * .66); fc.restore();
  }
  fc.globalAlpha = 1;
}

// ---------- Relógio: um só laço, que para quando não há nada mexendo ----------
let where = ''; // parte do endereço depois de #giro/
let inMap = false; // a tela inicial do jogo está aberta
let raf = 0, last = 0, hadFx = false; const moves = new Set();
let inLoop = false; // dentro do laço, `last` já é a hora deste quadro
function run() { if (!raf && K.cur() === 'giro') { if (!inLoop) last = performance.now(); raf = requestAnimationFrame(loop); } }
// Celular que não acompanha: baixa a nitidez um degrau por giro, em vez de travar
let slow = 0, seen = 0, lower = false;
function pace(ms) { seen++; if (ms > 24) slow++; if (seen < 50) return; if (slow > 25 && D > 2) { TOP = Math.ceil(D) - 1; lower = true; } seen = slow = 0; }
function loop(now) {
  raf = 0; inLoop = true; const raw = Math.max(0, now - last), dt = Math.min(60, raw); if (state === 'spin' && moves.size) pace(raw); last = now; for (const m of [...moves]) m(now, dt);
  if (state === 'pick') clock(dt); if (moves.size || popW || fest || drops) dirty = true; if (dirty) paint(now);
  if (lower && !moves.size) { lower = false; fit(); }
  if (parts.length || hadFx) { hadFx = parts.length > 0; paintFx(now); }
  if (moves.size || popW || fest || drops || parts.length || hadFx || state === 'pick') run(); inLoop = false;
}
// Anima de 0 a 1 em ms; f recebe o andamento
const anim = (ms, f) => new Promise(ok => { let t0 = 0; const m = (now, dt) => { if (!t0) t0 = now; const u = clamp((now - t0) / ms, 0, 1); f(u, dt); if (u >= 1) { moves.delete(m); dirty = true; ok(); } }; moves.add(m); run(); });
const tilt = (x, y, ms = 420) => { if (!calm()) $('#giBx').animate([{ transform: 'none' }, { transform: `rotateX(${x}deg) rotateY(${y}deg) translateZ(${Math.abs(x) + Math.abs(y)}px)`, offset: .28 }, { transform: `rotateX(${-x * .35}deg) rotateY(${-y * .35}deg)`, offset: .62 }, { transform: 'none' }], { duration: ms, easing: 'ease-out' }); };

// ---------- Partida ----------
let L = null, state = 'off', cs, mv, left, got, combo, target, T0, Tl, sec = 0, tipped, run_ = 0, first1 = false, taught = false, extra = 0, tries = 0, lost_ = 0, qs = [], quest_ = null, due = false; // due = está na hora da pergunta; lost_ = giros perdidos na fase, qs = perguntas já feitas nela, quest_ = a que está na tela
const say = (t, k = '') => { const e = $('#giSy'); e.className = 'gi-sy ' + k; e.innerHTML = t; if (!calm()) e.animate([{ transform: 'scale(.7)', opacity: .3 }, { transform: 'scale(1.06)', offset: .6 }, { transform: 'none', opacity: 1 }], { duration: 300 }); };
const TH = () => THEMES[L.th];
function card(h, neu) { const e = $('#giCd'); e.innerHTML = h; e.classList.toggle('neu', !!neu); e.classList.add('on'); } // aparece por cima da máquina quando os tambores param; o próximo giro recolhe
function hud() {
  if (!inMap) $('#giT').innerHTML = `${TH().name}<small>Fase ${L.st + 1} de ${STEPS}</small>`; $('#giL').textContent = Math.max(0, left); $('#giL2').textContent = left === 1 ? 'giro' : 'giros'; $('#giP').textContent = `${Math.min(got, L.need)} de ${L.need}`; $('#giBr i').style.width = Math.min(100, got / L.need * 100) + '%'; bed();
  $('#giG').innerHTML = `${pic(L.th, target)}vale 2`; $('#giTp').innerHTML = `${ic('bulb', 24)}<span>Dica</span><b>${S.tips}</b>`; $('#giTp').disabled = state !== 'pick' || !S.tips || tipped;
  $('#giPt').innerHTML = `<span>${[0, 1, 2].map(i => `<i class="${combo > i ? 'on' : ''}"></i>`).join('')}</span><small>3 seguidos: Festa da Boneca</small>`;
  const st = $('#s-giro'); st.dataset.st = state; $('#giGo').disabled = state !== 'idle'; $('#giGt').textContent = state === 'pick' ? sec : 'Girar'; document.querySelectorAll('.gi-ar button').forEach(b => { b.disabled = state !== 'pick' || used[+b.dataset.c]; });
}
// O paciente e o monitor no alto. O traço só é ilustração: quanto melhor, mais alto e regular
const who = () => PATIENTS[(L.n - 1) % PATIENTS.length], BEAT = ['h8l3-5 3 9 3-4h13', 'h7l3-9 4 15 3-6h13', 'h7l3-13 4 19 3-6h13', 'h7l3-16 4 22 3-6h13'];
let bedK = '';
function bed() {
  const v = health(got, L.need), k = L.n + '.' + v, e = $('#giPa'); if (bedK === k) return; const up = bedK.startsWith(L.n + '.') && v > +bedK.split('.')[1]; bedK = k; e.innerHTML = patient((L.n - 1) % PATIENTS.length, v); e.setAttribute('aria-label', `${who()[0]}: ${['muito mal', 'um pouco melhor', 'quase bom', 'de alta'][v]}`);
  $('#giBr').dataset.v = v; $('#giEc').setAttribute('d', 'M0 19' + BEAT[v].repeat(8));
  if (up && !calm()) e.animate([{ transform: 'none' }, { transform: 'translateY(-9px) scale(1.25) rotate(-5deg)', offset: .3 }, { transform: 'scale(1.1,.88)', offset: .6 }, { transform: 'none' }], { duration: 620, easing: 'ease-out' });
}
let used = [false, false, false];
let ask_ = null; // pergunta que dobra: { th, s, i, pts }
const label = () => R0.setAttribute('aria-label', 'Tambores. ' + [1, 2, 3].map(r => ['Em cima', 'No meio', 'Embaixo'][r - 1] + ': ' + cs.map(c => name(c[r])).join(', ')).join('. ') + '. Escondida acima: ' + cs.map(c => name(c[0])).join(', ') + '. Escondida abaixo: ' + cs.map(c => name(c[4])).join(', '));
const name = s => (s === WILD ? 'Boneca, que vale por qualquer peça' : TH().pieces[s]);
function scene(th) {
  const t = THEMES[th], s = $('#s-giro').style; s.setProperty('--g1', t.bg[0]); s.setProperty('--g2', t.bg[1]); s.setProperty('--g3', t.bg[2]);
  $('#giFl').innerHTML = [0, 1, 2, 3, 4, 5].map(i => `<i style="left:${[4, 78, 14, 84, 40, 60][i]}%;top:${[10, 6, 46, 40, 74, 22][i]}%;--z:${[54, 70, 40, 48, 64, 36][i]}px;animation-duration:${9 + i * 1.7}s;animation-delay:${-i * 2.3}s">${pic(th, i)}</i>`).join('');
}
async function start(n) {
  moves.clear(); $('#s-giro').classList.remove('fest', 'gi-hot', 'gi-go_', 'gi-tn'); $('#giLt').classList.remove('fast'); // sobras de uma fase largada no meio
  run_++; const me = run_; L = phase(n); got = 0; combo = 0; left = L.spins + extra; tries = extra; T0 = L.time * 1000; target = rnd(L.k); popW = fest = drops = ask_ = quest_ = tense = null; lost_ = 0; qs = []; due = false; small(); hintGet(); first1 = n === 1 && !S.st[1]; hide(); scene(L.th); mood('ok');
  // O prêmio da roleta só é gasto no primeiro giro: recarregar antes disso não o perde
  const up = S.up, got_ = []; if (up.spin) { left += 2; got_.push('+2 giros'); } if (up.time) { T0 *= 2; got_.push('tempo em dobro'); }
  cs = deal(L, target, 'none').cs; reels = cs.map(rest); state = 'wait'; hud(); fit(); await sprites(L.th); if (me !== run_) return;
  card(first1 ? `<i>${pic(L.th, 0)}</i><div><b>Junte 3 iguais e salve ${who()[0]}</b><p>Não juntou, perdeu o giro. A cada ${EVERY} perdidos vem uma pergunta: acertou, ganha 1 giro.</p></div>` : `<i>${pic(L.th, target)}</i><div><b>${got_.length ? 'Prêmio da roleta: ' + got_.join(' e ') : `${who()[0]}: ${who()[1]}`}</b><p>Faça ${L.need} pontos em ${left} giros para dar alta. ${TH().pieces[target]} vale 2.</p></div>`);
  say(first1 ? 'Toque em Girar!' : 'Vamos lá!'); if (up.party) { state = 'busy'; hud(); await wait(700); if (me === run_) await feast(); return; } state = 'idle'; hud(); run();
}
// Suspense honesto: só quando os dois primeiros tambores já mostram um par no meio ou da peça que vale 2. Não muda o sorteio, só a demora do terceiro
let tense = null; const flash = [0, 0, 0];
const calmDown = () => { tense = null; $('#s-giro').classList.remove('gi-go_', 'gi-tn'); };
function near(c, t) { for (const l of LINES) { const a = c[0][l[0]], b = c[1][l[1]]; if ((a === b || a === WILD || b === WILD) && (l === LINES[0] || a === t || b === t)) return [[0, l[0], a], [1, l[1], b]]; } return null; }
// Tambor para: tranco, clarão na coluna e faíscas na base
function slam(i) { flash[i] = performance.now(); beep('stop', i); shake('stop', i); if (calm()) return; anim(240, () => { dirty = true; }); $('#giMc').animate([{ translate: '0 0' }, { translate: '0 7px', offset: .25 }, { translate: '0 -2px', offset: .6 }, { translate: '0 0' }], { duration: 260 }); for (let k = 0; k < 9; k++) fx({ k: 'bit', x: ox + CW * (i + .15 + Math.random() * .7), y: oy + H, vx: (Math.random() - .5) * 190, vy: -(70 + Math.random() * 170), a: Math.random() * 6, w: 4 + Math.random() * 4, c: k % 2 ? '#fff3b8' : '#ffb31f', d: 460 }); }
// Clarão e tremor do acerto; f = força
function blast(f) { if (calm()) return; const e = document.createElement('i'); e.className = 'gi-bo'; $('#giH').append(e); e.animate([{ opacity: Math.min(.95, .5 * f), transform: 'scale(.4)' }, { opacity: 0, transform: 'scale(1.7)' }], { duration: 480, easing: 'ease-out' }).finished.catch(() => {}).then(() => e.remove()); const q = 5 * f; $('#giMc').animate([[0, 0], [-q, q * .6], [q, -q * .5], [-q * .6, -q * .4], [q * .4, q * .3], [0, 0]].map(([x, y]) => ({ translate: `${x}px ${y}px` })), { duration: 380 }); }
async function spin() {
  if (state !== 'idle') return; const me = run_; if (Object.keys(S.up).length) { S.up = {}; save(); } state = 'spin'; left--; popW = ask_ = null; const db = $('.gi-db'); if (db) db.remove(); const d = deal(L, target); used = [false, false, false]; tipped = false; $('#giCd').classList.remove('on'); hud(); say('Girando...'); $('#s-giro').classList.add('gi-go_'); const hot = near(d.cs, target); mood('spin'); beep('spin'); shake('spin'); tilt(7, 0, 700); $('#giLt').classList.add('fast');
  const stops = d.cs.map((c, i) => {
    const old = reels[i], slow_ = i === 2 && hot && !calm(), n = calm() ? 6 : 15 + i * 6 + (slow_ ? 9 : 0), ms = calm() ? 260 : 820 + i * 300 + (slow_ ? 1250 : 0), arr = [...old.arr]; while (arr.length < n) arr.push(pick(L.k)); const to = arr.length + 3; arr.push(...rest(c).arr, 0); const from = old.p, dist = to - from; reels[i] = { arr, p: from, v: 0 }; let tk = 0;
    // Puxa um pouco para trás, dispara e assenta com um tranco
    return anim(ms, (u, dt) => { const r = reels[i], b = r.p, e = u < .1 ? -.35 * Math.sin(u / .1 * Math.PI / 2) : u < .9 ? -.35 + (dist + .35 + .24) * (1 - (1 - (u - .1) / .8) ** 1.9) : dist + .24 * Math.cos((u - .9) / .1 * Math.PI / 2); r.p = from + e; r.v = Math.abs(r.p - b) / Math.max(1, dt); if (i === 2 && Math.floor(r.p) !== tk) { tk = Math.floor(r.p); beep('tick', 1 - u); } })
      .then(() => { if (me !== run_) return; reels[i] = rest(c); slam(i); if (i === 1 && hot && !calm()) { tense = { cells: hot, t0: performance.now() }; mood('wow'); say('Será que vem?', 'ask'); beep('heart'); shake('heart'); $('#s-giro').classList.add('gi-tn'); } });
  });
  await Promise.all(stops); if (me !== run_) return; calmDown(); $('#giLt').classList.remove('fast'); cs = d.cs; mv = d.mv; label();
  if (d.out === 'win') { hit(); return; } if (d.out === 'none') { blank(); return; }
  Tl = T0 + (mv > 1 ? 4000 : 0); sec = Math.ceil(Tl / 1000); state = 'pick'; hud(); mood('wow'); say(`Deu sorte! Empurre ${mv > 1 ? '2 colunas' : '1 coluna'}`, 'ask'); beep('peg'); if (first1 && !taught) { taught = true; hint(); } run();
}
function clock(dt) {
  if (document.hidden || !$('#giV').hidden) return; Tl -= dt; const s = Math.max(0, Math.ceil(Tl / 1000)); $('#giRg').style.strokeDashoffset = 100 - clamp(Tl / (T0 + (mv > 1 ? 4000 : 0)), 0, 1) * 100;
  if (s !== sec) { sec = s; $('#giGt').textContent = s; $('#s-giro').classList.toggle('gi-hot', s < 4); if (s < 4 && s) { beep('hurry'); shake('hurry'); } } if (Tl <= 0) miss('O tempo acabou!');
}
// Mostra o encaixe com a seta piscando
function hint() { const s = solve(cs, 3, target).filter(x => x.n <= mv && x.d.every((d, i) => !d || !used[i]))[0]; if (!s) return; const c = s.d.findIndex(Boolean); document.querySelectorAll('.gi-ar button').forEach(b => b.classList.toggle('tip', +b.dataset.c === c && b.dataset.gi === (s.d[c] < 0 ? 'up' : 'down'))); }
const unhint = () => document.querySelectorAll('.gi-ar .tip').forEach(b => b.classList.remove('tip'));
async function push(c, d, from) {
  if (state !== 'pick' || used[c]) return; free(); const me = run_, r = reels[c], p0 = r.p; state = 'push'; used[c] = true; unhint(); hud(); beep('push'); shake('push'); tilt(d * -3, (c - 1) * 3, 300); const nu = d > 0 ? r.arr[6] : r.arr[0];
  await anim(from == null ? 260 : 170, u => { r.p = p0 + (3 + d - p0) * (calm() ? u : back(u)); }); if (me !== run_) return;
  cs[c] = nudge(cs[c], d, nu); reels[c] = rest(cs[c]); mv--; label(); if (lines(cs, target).length) { hit(); return; }
  if (mv > 0 && solve(cs, 3).some(x => x.n <= mv && x.d.every((q, i) => !q || !used[i]))) { state = 'pick'; hud(); say('Falta mais uma!', 'ask'); if (tipped) hint(); run(); return; }
  miss(mv > 0 ? 'Assim não fecha!' : 'Não encaixou!');
}
function fact(s) {
  if (s === WILD) s = target; const f = TH().facts[s], k = i => `${L.th}.${s}.${i}`, i = f.map((_, n) => n).sort((a, b) => (S.seen[k(a)] || 0) - (S.seen[k(b)] || 0) || a - b)[0], neu = !S.seen[k(i)]; S.seen[k(i)] = (S.seen[k(i)] || 0) + 1; ask_ = { th: L.th, s, i, pts: 0 };
  card(`<i>${pic(L.th, s)}</i><div>${neu ? '<em>Nova</em>' : ''}<b>${esc(f[i][0])}</b><p>${esc(f[i][1])}</p></div>`, neu);
}
const CHEER = ['Boa!', 'Isso!', 'Três iguais!', 'Que giro!', 'Mandou bem!'], NOPE = ['Não veio!', 'Nada ainda!', 'Dessa vez não!'];
function pop(ls) { const seen = {}; ls.forEach(l => l.cells.forEach((r, c) => { seen[c + '.' + r] = [c, r, cs[c][r]]; })); popW = { t0: performance.now(), ls, cells: Object.values(seen) }; }
// Pontos voam das peças para a barra
function gain(cells, pts) {
  // As peças saltam para perto da tela, batem uma na outra e voam até o paciente
  const a = $('#giH').getBoundingClientRect(), b = $('#giPa').getBoundingClientRect(), n = cells.length, z = Math.min(CH, CW) * 1.05; if (popW && !calm()) popW.fly = true; got += pts; cells.forEach(([x, y, s], i) => { sparks(ox + x, oy + y, 9); fx({ k: 'fly', s, x: ox + x, y: oy + y, mx: ox + W / 2 + (i - (n - 1) / 2) * Math.min(86, W / (n + .6)), my: oy + H * .46, tx: b.left - a.left + b.width / 2, ty: b.top - a.top + b.height / 2, w: z, d: 1050, t0: performance.now() + 300 + i * 55 }); });
  setTimeout(() => { if (L && state !== 'off' && !inMap) { blast(.8 + Math.min(pts, 6) * .18); if (!calm()) shake('slap', Math.min(pts, 6) / 3); fx({ k: 'ring', x: ox + W / 2, y: oy + H * .46, r: 170, c: '#fff', d: 460 }); } }, 740);
  setTimeout(() => { if (L && state !== 'off') { if (!calm()) shake('land'); hud(); $('#giBr').animate([{ transform: 'scale(1.12)' }, { transform: 'none' }], { duration: 260 }); const q = $('#giPa').getBoundingClientRect(), h = $('#giH').getBoundingClientRect(); sparks(q.left - h.left + q.width / 2, q.top - h.top + q.height / 2, 10, .7); } }, calm() ? 0 : 1370);
}
// Boneca gigante: sai da casa dela e ocupa a coluna
let big = null;
async function grow(c) {
  const b = document.createElement('div'); b.className = 'gi-gb'; b.style.left = c / 3 * 100 + '%'; b.setAttribute('aria-hidden', 'true'); b.innerHTML = dance('star'); $('#giWn').append(b); big = b; dolls.push(doll(b.firstChild)); alive();
  const y = mid(c, cs[c].indexOf(WILD, 1) - 2)[1], t = clamp((y - CH / 2) / H * 100, 0, 100), u = clamp(100 - (y + CH / 2) / H * 100, 0, 100); cs = grown(cs); label(); mood('wow'); say('Boneca gigante!', 'ok'); beep('party'); shake('big');
  if (!calm()) await b.animate([{ clipPath: `inset(${t}% 0 ${u}% 0 round 10px)`, transform: 'scale(.9)' }, { clipPath: `inset(${t * .7}% 0 ${u * .7}% 0 round 10px)`, transform: 'scale(1.14)', offset: .4 }, { clipPath: 'inset(0% 0 0% 0 round 0px)', transform: 'none' }], { duration: 620, easing: 'ease-out' }).finished.catch(() => {});
  sparks(ox + CW * (c + .5), oy + H / 2, 22, 1.2);
}
function small() { const b = big; if (!b) return; big = null; if (calm()) b.remove(); else b.animate([{ transform: 'none', opacity: 1 }, { transform: 'scale(1.12)', opacity: 1, offset: .4 }, { transform: 'scale(.3)', opacity: 0 }], { duration: 260, easing: 'ease-in' }).finished.catch(() => {}).then(() => b.remove()); }
// Explode as casas que acertaram, desce o que está acima e completa com peças novas
async function tumble(cells) {
  const me = run_, b = bigAt(cs), was = cs, hit = cells.map(([c, r]) => [c, r]); if (b >= 0) [1, 2, 3].forEach(r => { if (!hit.some(h => h[0] === b && h[1] === r)) hit.push([b, r]); });
  const cols = [0, 1, 2].filter(c => hit.some(h => h[0] === c)), nx = fall(L, was, hit), l = [];
  cols.forEach((c, i) => { const gone = hit.filter(h => h[0] === c).map(h => h[1]), old = [0, 1, 2, 3, 4].filter(r => !gone.includes(r)), n = gone.length; nx[c].forEach((s, to) => l.push({ c, s, from: to < n ? to - n - .4 : old[to - n], to, w: i * 70 })); reels[c] = { arr: Array(7).fill(NONE), p: 3, v: 0 }; });
  popW = null; small(); beep('boom'); shake('boom'); hit.forEach(([c, r]) => { const [x, y] = mid(c, r - 2); sparks(ox + x, oy + y, 8, .8); });
  drops = { t0: performance.now() + (calm() ? -2000 : 130), l }; run(); await wait(calm() ? 60 : 530 + cols.length * 70); if (me !== run_) return;
  cs = nx; cols.forEach(c => { reels[c] = rest(cs[c]); }); drops = null; dirty = true; beep('stop', 1); shake('fall'); label(); run();
}
async function hit(cry) {
  const me = run_, b = bigAt(cs); let total = 0, m = 1; state = 'show'; $('#s-giro').classList.remove('gi-hot'); combo++; hud(); if (b >= 0) { await grow(b); if (me !== run_) return; }
  for (;;) {
    const ls = lines(cs, target), pts = points(ls, target) * m; total += pts; S.hits++; pop(ls); beep('hit', combo + m - 1); shake('hit'); tilt(-6, 0, 600); mood(combo > 1 || m > 1 || b >= 0 ? 'star' : 'joy', 1);
    say(`${m > 1 ? `Cascata x${m}!` : b >= 0 ? 'Boneca gigante!' : cry || (ls.length > 1 ? 'Linha dupla!' : CHEER[rnd(5)])} <b>+${pts}</b>`, 'ok'); if (m > 1) { rain(24 * m); boost(`x${m}`); }
    const cells = popW.cells; if (m === 1) { popW.cells = cells.filter(([, , s]) => s !== WILD); fact((ls.find(l => l.s === target) || ls[0]).s); }
    gain(cells.filter(([, , s]) => s !== WILD).map(([c, r, s]) => [...mid(c, r - 2), s]), pts); save(); hud(); await wait(calm() ? 1250 : 1560); if (me !== run_) return;
    if (got >= L.need) break; await tumble(cells); if (me !== run_) return; if (!lines(cs, target).length) break; m = Math.min(3, m + 1);
  }
  if (ask_) ask_.pts = total; after();
}
// Texto grande que pula no meio dos tambores
function boost(t) { const e = document.createElement('b'); e.className = 'gi-x'; e.textContent = t; $('#giWn').append(e); (calm() ? wait(900) : e.animate([{ transform: 'translate(-50%,-50%) scale(.2) rotate(-14deg)', opacity: 0 }, { transform: 'translate(-50%,-50%) scale(1.3) rotate(4deg)', opacity: 1, offset: .25 }, { transform: 'translate(-50%,-50%) scale(1)', opacity: 1, offset: .75 }, { transform: 'translate(-50%,-90%) scale(.8)', opacity: 0 }], { duration: 1150 }).finished.catch(() => {})).then(() => e.remove()); }
// ---------- Pergunta que dobra ----------
// Depois do acerto, o cartão da curiosidade ganha um botão. Certo dobra os pontos daquele giro; errado não tira nada; girar de novo dispensa a pergunta.
function offer() { $('#giCd').insertAdjacentHTML('beforeend', `<button class="gi-db" data-gi="ask">Dobrar <b>+${ask_.pts}</b></button>`); }
function ask(end) {
  if (!ask_ || !ask_.pts || state !== 'idle') return; const [q, a, b] = ASK[ask_.th][ask_.s][ask_.i], o = Math.random() < .5 ? [a, b] : [b, a]; state = 'ask'; hud(); mood('wow'); say(end ? 'Acerte e vença a fase!' : 'Vale o dobro!', 'ask'); beep('peg');
  card(`<div class="gi-as"><b>${esc(q)}</b><div>${o.map(x => `<button data-gi="ans" data-ok="${x === a ? 1 : 0}">${esc(x)}</button>`).join('')}</div></div>`); if ($('#giV').hidden) $('.gi-as button').focus({ preventScroll: true });
}
const mark = b => document.querySelectorAll('.gi-as button').forEach(x => { x.disabled = true; x.classList.add(x.dataset.ok === '1' ? 'ok' : x === b ? 'no' : 'off'); }); // mostra a certa
async function answer(b) {
  if (state !== 'ask') return; if (quest_) { reply(b); return; } if (!ask_) return; const me = run_, q = ask_, ok = b.dataset.ok === '1'; ask_ = null; state = 'show'; hud(); mark(b);
  if (ok) { const r = b.getBoundingClientRect(), a = $('#giH').getBoundingClientRect(); beep('hit', 4); shake('hit'); mood('star', 1); say(`Dobrou! <b>+${q.pts}</b>`, 'ok'); gain([[r.left - a.left + r.width / 2 - ox, r.top - a.top + r.height / 2 - oy, q.s]], q.pts); save(); }
  else { beep('miss'); mood('sad'); say('Era a outra!', 'no'); }
  await wait(ok ? 1300 : 1700); if (me !== run_) return; after();
}
// ---------- Pergunta que vale giro ----------
// A cada EVERY giros perdidos na fase. Certo devolve um giro; errado mostra a certa e o porquê. Vêm primeiro as menos acertadas, sem repetir na mesma fase.
function quest() {
  const t = L.th, list = QUEST[t].map((_, i) => i).filter(i => !qs.includes(i)), n = i => S.qz[`${t}.${i}`] || 0; if (!list.length) qs = [];
  const i = (list.length ? list : QUEST[t].map((_, k) => k)).map(k => [n(k), Math.random(), k]).sort((a, b) => a[0] - b[0] || a[1] - b[1])[0][2]; qs.push(i); quest_ = { t, i }; const [q, a, x, y, z] = QUEST[t][i], o = [a, x, y, z].map(v => [Math.random(), v]).sort((u, v) => u[0] - v[0]).map(v => v[1]);
  state = 'ask'; hud(); mood('talk'); say(left <= 0 ? 'Acerte e ganhe mais 1 giro!' : 'Vale 1 giro!', 'ask'); beep('peg'); shake('push');
  card(`<div class="gi-as q4"><b>${esc(q)}</b><div>${o.map(v => `<button data-gi="ans" data-ok="${v === a ? 1 : 0}">${esc(v)}</button>`).join('')}</div></div>`); if ($('#giV').hidden) $('.gi-as button').focus({ preventScroll: true });
}
async function reply(b) {
  const me = run_, { t, i } = quest_, ok = b.dataset.ok === '1', [, a, , , , why] = QUEST[t][i]; quest_ = null; state = 'show'; hud(); mark(b);
  if (ok) { left++; S.qz[`${t}.${i}`] = (S.qz[`${t}.${i}`] || 0) + 1; save(); beep('gift'); shake('gift'); mood('star', 1); say('Certo! <b>+1 giro</b>', 'ok'); boost('+1 giro'); rain(26); hud(); if (!calm()) $('#giL').animate([{ transform: 'none' }, { transform: 'scale(1.7)', offset: .35 }, { transform: 'none' }], { duration: 620 }); }
  else { beep('miss'); shake('miss'); mood('sad'); say('Não era essa!', 'no'); }
  await wait(ok ? 1200 : 1700); if (me !== run_) return; state = 'wait'; hud(); card(`<i>${pic(t, L.st)}</i><div><b>${esc(a)}</b><p>${esc(why)}</p></div>`); if (left <= 0) { await wait(2600); if (me !== run_) return; } after();
}
async function miss(t) {
  free(); const me = run_; state = 'show'; combo = 0; lost_++; due = lost_ % EVERY === 0; unhint(); $('#s-giro').classList.remove('gi-hot'); if (!used.some(Boolean)) hint(); beep('miss'); shake('miss'); mood('sad'); say(t, 'no'); hud(); tilt(0, 9, 360); run(); await wait(1100); if (me !== run_) return; after();
}
// Girou e não juntou: perde o giro e a sequência, sem demora para poder girar de novo
async function blank() {
  const me = run_; state = 'show'; combo = 0; lost_++; due = lost_ % EVERY === 0; beep('miss'); mood('sad'); say(solve(cs, 1, target).length ? 'Quase!' : NOPE[rnd(3)], 'no'); hud(); run(); await wait(650); if (me !== run_) return; after();
}
function after() {
  unhint(); small(); popW = null; dirty = true; run();
  if (got >= L.need) { won(); return; } if (combo >= 3) { combo = 0; feast(); return; } if (due) { due = false; quest(); return; }
  const q = !!ask_ && ask_.pts > 0; state = 'idle'; if (left <= 0) { if (q && got + ask_.pts >= L.need) ask(true); else lost(); return; } // no último giro, a pergunta ainda pode salvar a fase
  mood('ok'); hud(); say(left === 1 ? 'Último giro!' : left < 4 ? `Só mais ${left} giros` : q ? 'Quer dobrar?' : 'Gire de novo!'); if (q) offer(); if ($('#giV').hidden) $('#giGo').focus({ preventScroll: true });
}
// Festa da Boneca: rodada automática de presente, depois de 3 acertos seguidos
async function feast() {
  const me = run_, f = party(rnd(L.k)), ok = () => me === run_; state = 'party'; popW = null; hud(); mood('party', 2); beep('party'); shake('party'); say('Festa da Boneca!', 'ok'); $('#s-giro').classList.add('fest'); rain(70); $('#giLt').classList.add('fast');
  fest = { s: f.s, c: Array.from({ length: 9 }, () => ({ s: null, t: 0 })), spin: true, end: false }; run(); await wait(900); let n = 0;
  for (const st of f.steps) { if (!ok()) return; fest.spin = true; beep('spin'); await wait(calm() ? 200 : 620); if (!ok()) return; for (const i of st) { fest.c[i] = { s: f.g[i], t: performance.now() }; beep('stick', ++n); shake('stick'); sparks(ox + CW * (i % 3 + .5), oy + H / 3 * (Math.floor(i / 3) + .5), 7, .8); tilt(-2, (i % 3 - 1) * 3, 240); await wait(130); if (!ok()) return; } }
  fest.spin = false; fest.end = true; say(`${f.full ? 'Tela cheia!' : 'Festa boa!'} <b>+${f.pts}</b>`, 'ok'); beep('hit', 5); shake('hit'); mood('party', 2); fact(f.s); ask_.pts = f.pts; save(); rain(f.full ? 160 : 60);
  gain(f.ls[0].cells.map((r, c) => [CW * (c + .5), H / 3 * (r - .5), f.g[(r - 1) * 3 + c]]), f.pts); await wait(1700); if (!ok()) return; fest = null; dirty = true; $('#s-giro').classList.remove('fest'); $('#giLt').classList.remove('fast'); after();
}

// ---------- Arrastar a coluna com o dedo ----------
let drag = null;
const free = () => { if (drag) reels[drag.c].p = 3; drag = null; dirty = true; }; // solta a coluna que estava no dedo
function grab(e) { if (state !== 'pick' || drag) return; const c = clamp(Math.floor((e.clientX - R0.getBoundingClientRect().left) / R0.getBoundingClientRect().width * 3), 0, 2); if (used[c]) return; drag = { c, y: e.clientY, id: e.pointerId }; try { R0.setPointerCapture(e.pointerId); } catch { /* ponteiro já solto */ } }
addEventListener('pointermove', e => { if (!drag || e.pointerId !== drag.id) return; const q = clamp((e.clientY - drag.y) / CH, -1, 1); reels[drag.c].p = 3 + q; dirty = true; run(); });
const drop = e => { if (!drag || e.pointerId !== drag.id) return; const { c } = drag, q = reels[c].p - 3; drag = null; if (Math.abs(q) > .32) push(c, Math.sign(q), true); else anim(120, u => { reels[c].p = 3 + q * (1 - u); }); };
addEventListener('pointerup', drop); addEventListener('pointercancel', drop);

// ---------- Janelas ----------
function show(h, k = '') { const v = $('#giV'); v.className = 'gi-ov ' + k; v.innerHTML = `<div class="gi-m">${h}</div>`; v.hidden = false; v.scrollTop = 0; wake(v); $('#giFb').hidden = true; const b = v.querySelector('.btn:not(:disabled)'); if (b) b.focus({ preventScroll: true }); }
function hide() { const v = $('#giV'); if (v) { v.hidden = true; v.innerHTML = ''; $('#giFb').hidden = false; } inMap = false; }
let prize = [];
// Botões para seguir jogando depois de vencer
const goOn = () => { if (!L || !done(L.n)) return '<button class="btn w" data-gi="map">Ver as fases</button>'; const n = L.n < TOTAL ? L.n + 1 : 0; return `<button class="btn w" data-gi="${n ? 'next' : 'map'}">${n ? `Fase ${phase(n).st + 1}: ${THEMES[phase(n).th].name}` : 'Ver as fases'}</button>${plot().can ? '<button class="btn gh w" data-gi="site">Construir no hospital</button>' : n ? '<button class="btn gh w" data-gi="map">Ver as fases</button>' : ''}`; };
// Dica do fim da fase: a resposta de uma pergunta do quiz ou o assunto de uma questão do Revalida (tip_next, no schema.sql).
// É pedida no começo da fase e guardada (S.dc), para já estar pronta no fim. Sem internet, sem conta ou no máximo do dia, a fase termina sem dica.
const hintH = t => `<div class="gi-hi ${t.src === 'reval' ? 'rv' : ''}"><small>${t.src === 'reval' ? `Caiu no Revalida ${esc(t.exam)}` : `Dica do quiz${t.subject ? ': ' + esc(t.subject) : ''}`}</small>${t.q ? `<p>${esc(t.q)}</p>` : ''}<b>${esc(t.a)}</b><p>${esc(t.d)}</p></div>`;
let tipGo = ''; // conta com um pedido de dica a caminho
async function hintGet() { const k = sOf, th = L.th; if (S.dc || !K.api || tipGo === k) return; tipGo = k; try { const t = await K.api('POST', '/tips', { theme: th }); if (t && t.a && S && sOf === k) { S.dc = t; save(); } } catch { /* fica sem dica nesta fase */ } if (tipGo === k) tipGo = ''; }
const hint1 = () => { const t = S.dc; if (!t || !t.a) return ''; delete S.dc; return hintH(t); };
let tipN = 0;
async function hints() {
  const me = ++tipN; tabs(8, '<p id="giHl">Buscando suas dicas...</p>'); let d = null; try { d = K.api && await K.api('GET', '/tips'); } catch { /* sem internet */ }
  const e = $('#giHl'); if (me !== tipN || !e) return;
  if (!d) e.textContent = 'Não deu para buscar suas dicas agora. Tente de novo daqui a pouco.'; else if (!d.tips.length) e.textContent = 'Cada fase que você termina traz uma dica do quiz ou do Revalida. Elas ficam guardadas aqui.';
  else e.outerHTML = `<p>${d.tips.length === 1 ? '1 dica' : d.tips.length < 60 ? `${d.tips.length} dicas` : 'Suas 60 dicas mais recentes'}. As do quiz voltam como pergunta quando você joga sozinho.</p>${d.tips.map(hintH).join('')}`;
}
function won() {
  const n = L.n, s = Math.min(stars(left), tries ? 2 : 3), last = L.st === STEPS - 1, new_ = !done(n); state = 'off'; inMap = false; hud(); S.st[n] = Math.max(S.st[n] || 0, s); extra = 0; prize = []; if (wheelOk()) S.can = today();
  if (last && new_) { const f = STICKERS.find(x => x.own === L.th); if (f && !own(f.name)) { S.fig.push(f.name); prize.push(f); } if ([...Array(TOTAL)].every((_, i) => done(i + 1))) { const z = STICKERS.find(x => x.own === 'fim'); if (!own(z.name)) { S.fig.push(z.name); prize.push(z); } } }
  const tip = hint1(); save(); beep('win'); rain(); shake('win'); mood('star', 3);
  show(`<div class="gi-3s" role="img" aria-label="${s} de 3 estrelas">${[0, 1, 2].map(i => `<i style="animation-delay:${.15 + i * .22}s">${star(i < s)}</i>`).join('')}</div><div class="gi-dw gi-vs">${dance('star')}${patient((L.n - 1) % PATIENTS.length, 3)}</div><h2>${last ? `${TH().name} completo!` : `Alta para ${who()[0]}!`}</h2><p>${last ? `${who()[0]} teve alta. Você fechou as 5 fases deste tema.` : left > 0 ? `Sobraram ${left} ${left === 1 ? 'giro' : 'giros'}.` : 'Foi no último giro!'}</p>
    ${prize.map(f => `<div class="gi-pz">${figH(f)}<p>Figurinha especial! Já dá para usar no chat.</p></div>`).join('')}${tip}${wheelOk() ? '<button class="btn w" data-gi="wheel">Girar a roleta do dia</button>' : `<p>A roleta volta amanhã.</p>${goOn()}`}`);
}
function lost() {
  state = 'off'; inMap = false; hud(); beep('lose'); shake('lose'); mood('sad'); const d = L.need - got; extra = Math.min(2, extra + 1); const tip = hint1(); save();
  show(`<div class="gi-dw gi-vs">${dance('sad')}${patient((L.n - 1) % PATIENTS.length, Math.min(1, health(got, L.need)))}</div><h2>${d < 3 ? 'Faltou pouco!' : `${who()[0]} ainda precisa de você!`}</h2><p>${d === 1 ? 'Faltou 1 ponto' : `Faltaram ${d} pontos`}. Tente de novo com ${extra === 1 ? 'mais 1 giro' : `mais ${extra} giros`}.</p>${tip}<button class="btn w" data-gi="again">Tentar de novo</button><button class="btn gh w" data-gi="map">Ver as fases</button>`);
}

// ---------- Roleta ----------
// Todas as fatias têm a mesma chance. Só prêmio de brincadeira: nada de desconto ou dinheiro aqui (decisão do dono do app).
const PZ = [['fig', 'Figurinha', '#ff4f9a'], ['no', 'Nada', '#6d6485'], ['tips', '2 dicas', '#ffb31f'], ['photo', 'Foto rara', '#7b4dff'], ['fig', 'Figurinha', '#12bfa0'], ['no', 'Nada', '#6d6485'], ['spin', '+2 giros', '#ff6a3d'], ['party', 'Festa', '#2f8df0']];
const PI = { no: () => `<svg viewBox="-14 -24 228 228">${DATA.fit(.62, DATA.boneca({ e: 'sad', o: 'sad' }, { hy: 9, hr: 5, el: -46, er: 46, lx: 118, ly: 262, rx: 182, ry: 262 }))}</svg>`, fig: () => figS(STICKERS[0]), tips: () => `<svg viewBox="0 0 100 100"><path d="M50 6C28 6 16 22 16 40 16 56 28 62 32 74H68C72 62 84 56 84 40 84 22 72 6 50 6Z" fill="url(#gr-gold)" stroke="#2a1440" stroke-width="4"/><path d="M34 74H66V86Q66 94 50 94T34 86Z" fill="url(#gl-sil)" stroke="#2a1440" stroke-width="4"/><path d="M40 44L50 54 60 44M50 54V72" fill="none" stroke="#c56a00" stroke-width="5"/></svg>`, photo: () => `<svg viewBox="0 0 100 100"><g transform="rotate(-7 50 50)"><rect x="12" y="8" width="76" height="86" rx="6" fill="#fffef6" stroke="#2a1440" stroke-width="4"/><rect x="20" y="16" width="60" height="56" fill="url(#gl-sky)" stroke="#2a1440" stroke-width="3"/><circle cx="50" cy="38" r="11" fill="url(#gr-brown)"/><path d="M28 72Q32 52 50 52T72 72Z" fill="url(#gl-ink)"/></g></svg>`, spin: () => `<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="42" fill="url(#gr-red)" stroke="#2a1440" stroke-width="4"/><path d="M30 50H54M42 38V62M62 40Q74 36 74 46 74 54 60 64H76" fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/></svg>`, party: () => `<svg viewBox="0 0 100 100"><use href="#gipw"/></svg>` };
let wh = null;
async function wheel() {
  const me = run_, N = PZ.length, Z = 640, q = Math.min(2, Math.max(1, D * .56)), c = cvs(Z * q, Z * q), g = c.getContext('2d'), A = Math.PI * 2 / N;
  show(`<h2>Roleta da Boneca</h2><div class="gi-wp"><div class="gi-wt"><i class="gi-we"></i><div id="giWh"></div><i class="gi-wc">${pic(0, WILD)}</i></div><svg id="giPn" viewBox="0 -14 60 90" aria-hidden="true"><path d="M30 72L6 26A26 26 0 1 1 54 26Z" fill="url(#gl-red)" stroke="#2a1440" stroke-width="4" stroke-linejoin="round"/><circle cx="30" cy="24" r="9" fill="url(#gr-gold)" stroke="#2a1440" stroke-width="3"/></svg></div><p id="giWs">Toque no botão ou empurre a roleta com o dedo.</p><button class="btn w" data-gi="roll" id="giRl" disabled>Girar</button>`, 'whl');
  const ims = {}; for (const k of Object.keys(PI)) { const s = PI[k]().replace(/class="[^"]*" /, ''); ims[k] = await img(k === 'party' ? svg(DATA.WILD, '0 0 100 100', 'width="360" height="360"') : s.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" width="360" height="360" ').replace('>', '>' + DATA.DEFS)); }
  await Promise.race([document.fonts.load('600 32px Fredoka'), wait(800)]).catch(() => {});
  if (me !== run_ || !$('#giWh')) return; g.scale(q, q); g.translate(Z / 2, Z / 2);
  PZ.forEach(([k, t, col], i) => { g.save(); g.rotate(i * A - Math.PI / 2); g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, 306, -A / 2, A / 2); g.closePath(); const G = g.createRadialGradient(0, 0, 60, 0, 0, 306); G.addColorStop(0, '#fff'); G.addColorStop(.16, col); G.addColorStop(1, col); g.fillStyle = G; g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 5; g.stroke(); g.rotate(Math.PI / 2); g.drawImage(ims[k], -44, -224, 88, 88); g.fillStyle = '#fff'; g.strokeStyle = 'rgba(42,20,64,.75)'; g.lineWidth = 8; g.lineJoin = 'round'; g.textAlign = 'center'; g.font = '600 32px Fredoka,Inter,system-ui,sans-serif'; g.strokeText(t, 0, -246); g.fillText(t, 0, -246); g.restore(); });
  g.strokeStyle = '#ffbe26'; g.lineWidth = 16; g.beginPath(); g.arc(0, 0, 310, 0, 7); g.stroke(); for (let i = 0; i < N * 2; i++) { const a = i * A / 2 + A / 2 - Math.PI / 2; g.fillStyle = i % 2 ? '#fff' : '#fff6c4'; g.beginPath(); g.arc(Math.cos(a) * 310, Math.sin(a) * 310, 6.500, 0, 7); g.fill(); }
  const w = $('#giWh'); w.append(c); wh = { a: 0, el: w, done: false, y: null }; $('#giRl').disabled = false; $('#giRl').focus({ preventScroll: true });
  const ang = e => { const r = w.getBoundingClientRect(); return Math.atan2(e.clientY - r.top - r.height / 2, e.clientX - r.left - r.width / 2); };
  w.onpointerdown = e => { if (wh.done) return; wh.y = ang(e); wh.t = 0; try { w.setPointerCapture(e.pointerId); } catch { /* ponteiro já solto */ } };
  w.onpointermove = e => { if (wh.y == null || wh.done) return; const n = ang(e); let d = n - wh.y; if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; wh.y = n; wh.t += d; turn(wh.a + d); }; w.onpointerup = w.onpointercancel = () => { if (wh.y == null) return; wh.y = null; if (Math.abs(wh.t) > .25) roll(Math.sign(wh.t)); };
}
let pegN = 0;
function turn(a) { wh.a = a; wh.el.style.transform = `rotate(${a}rad)`; const p = Math.floor(a / (Math.PI / PZ.length) + .5); if (p !== pegN) { pegN = p; beep('peg'); shake('peg'); const n = $('#giPn'); if (n && !calm()) n.animate([{ transform: 'rotate(-22deg)' }, { transform: 'none' }], { duration: 130 }); } }
async function roll(dir = 1) {
  if (!wh || wh.done) return; wh.done = true; const i = rnd(PZ.length); S.day = today(); S.due = PZ[i][0]; save(); const me = run_, A = Math.PI * 2 / PZ.length, from = wh.a, goal = -i * A + (Math.random() - .5) * A * .7, T = Math.PI * 2; let to = goal + Math.ceil((from - goal) / T) * T + T * 5; if (dir < 0) to = goal - Math.ceil((goal - from) / T) * T - T * 5;
  $('#giRl').disabled = true; $('#giWs').textContent = 'Rodando...'; await anim(calm() ? 700 : 4300, u => { if (wh.el.isConnected) turn(from + (to - from) * (1 - (1 - u) ** 3.2)); }); if (me !== run_) return; await wait(350); if (me === run_) award(PZ[i][0]);
}
// S.due = prêmio sorteado e ainda não mostrado: quem sai com a roleta girando recebe ao voltar
function award(k) {
  S.due = '';
  const pool = STICKERS.filter(f => f.own === undefined && !own(f.name)), ph = PHOTOS.filter(p => !own(p[0], S.ph)); if (k === 'fig' && !pool.length || k === 'photo' && !ph.length) k = 'tips';
  let h; if (k === 'fig') { const f = pool[rnd(pool.length)]; S.fig.push(f.name); h = `<div class="gi-pz">${figH(f)}</div><h2>Figurinha nova!</h2><p>Use nas suas conversas: toque na carinha, ao lado da mensagem.</p>`; }
  else if (k === 'photo') { const p = ph[rnd(ph.length)]; S.ph.push(p[0]); h = `<h2>Foto rara!</h2>${photo(p)}`; }
  else { const t = { tips: ['2 dicas para você!', 'A dica mostra qual coluna empurrar.'], spin: ['+2 giros!', 'Valem na próxima fase.'], no: ['Nada hoje!', 'Vença uma fase amanhã e gire de novo.'], party: ['Festa da Boneca!', 'A próxima fase já começa com ela.'] }[k]; if (k === 'tips') S.tips += 2; else if (k !== 'no') S.up[k] = 1; h = `<div class="gi-big">${PI[k]()}</div><h2>${t[0]}</h2><p>${t[1]}</p>`; }
  save(); if (k === 'no') beep('lose'); else { beep('gift'); rain(60); shake('gift'); } show(h + goOn(), 'gift');
}
const photo = p => `<figure class="gi-ft"><img src="${PH(p[0])}" alt="${esc(p[1])}" loading="lazy"><figcaption><b>${esc(p[1])}</b><small>${esc(p[2])}</small><p>${esc(p[3])}</p></figcaption></figure>`;

// ---------- Fases, figurinhas e curiosidades ----------
// ---------- Palco giratório dos 4 níveis ----------
// Tudo em 2D: lugar, tamanho e sombra de cada cena saem do ângulo do palco (a perspectiva do navegador embaça o desenho)
const N4 = THEMES.length; let spot = 0, face = 0, now_ = 1; // spot = ângulo do palco, em níveis; face = nível da frente
const steps = () => { const t = THEMES[face], a = face * STEPS + 1, all = done(TOTAL) && next() === TOTAL; return [0, 1, 2, 3, 4].map(k => { const m = a + k; return `<button data-gi="play" data-n="${m}" ${open(m) ? '' : 'disabled'} class="${m === now_ && !all ? 'now' : done(m) ? 'ok' : ''}" aria-label="${t.name}, fase ${k + 1}${done(m) ? `, ${S.st[m]} de 3 estrelas` : open(m) ? '' : ', fechada'}"><b>${k + 1}</b>${done(m) ? `<i>${[0, 1, 2].map(q => star(q < S.st[m])).join('')}</i>` : ''}</button>`; }).join(''); };
const plate = () => { const a = face * STEPS + 1, on = open(a), g = [0, 1, 2, 3, 4].reduce((q, k) => q + (S.st[a + k] || 0), 0); return `<h2>${THEMES[face].name}</h2><small>Nível ${face + 1} de ${N4} ${on ? `${star(true)}${g} de 15` : `${ic('lock', 15)}${face ? `Vença ${THEMES[face - 1].name}` : ''}`}</small>`; };
function stand(n) {
  now_ = n; face = phase(n).th; spot = face;
  return `<section class="gi-pl" id="giPl" aria-label="Níveis"><canvas class="gi-lz a"></canvas><canvas class="gi-lz b"></canvas><div class="gi-dk" aria-hidden="true"><i id="giDk"></i></div>${THEMES.map((_, i) => `<div class="gi-di ${open(i * STEPS + 1) ? '' : 'lk'}" data-th="${i}">${DATA.stage(i, pic(i, 3), pic(i, 0))}</div>`).join('')}<div class="gi-gd" aria-hidden="true">${dance('hello')}</div>
    <button class="gi-sd l" data-gi="lvl" data-d="-1" aria-label="Nível anterior">${ic('back', 24)}</button><button class="gi-sd r" data-gi="lvl" data-d="1" aria-label="Próximo nível">${ic('back', 24)}</button></section>
    <div class="gi-pn" id="giPn_" aria-live="polite">${plate()}</div><div class="gi-nd" id="giNd">${steps()}</div>`;
}
function lay() {
  const p = $('#giPl'); if (!p) return; const w = p.clientWidth; if (!p.lz) { p.lz = 1; lasers(); }
  for (const e of p.querySelectorAll('.gi-di')) { const a = (+e.dataset.th - spot) * Math.PI * 2 / N4, z = Math.cos(a), k = (z + 1) / 2; e.style.transform = `translate(${(Math.sin(a) * w * .4).toFixed(1)}px,${(-84 * (1 - k)).toFixed(1)}px) scale(${(.34 + .66 * k).toFixed(3)})`; e.style.zIndex = Math.round(k * 10); e.style.setProperty('--dim', (.5 + .5 * k).toFixed(2)); }
  $('#giDk').style.transform = `rotate(${-spot * 360 / N4}deg)`;
}
function front() { const f = ((Math.round(spot) % N4) + N4) % N4; if (f === face) return; face = f; beep('peg'); $('#giPn_').innerHTML = plate(); $('#giNd').innerHTML = steps(); scene(face); if (!calm()) for (const [i, b] of [...$('#giNd').children].entries()) b.animate([{ transform: 'translateY(26px) scale(.6)', opacity: 0 }, { transform: 'translateY(-5px) scale(1.06)', opacity: 1, offset: .7 }, {}], { duration: 340, delay: i * 45, fill: 'backwards' }); }
let hold = null, turnN = 0;
async function level(to, ms = 620) { const me = ++turnN, a = spot; await anim(calm() ? 1 : ms, u => { if (me !== turnN || !$('#giPl')) return; spot = a + (to - a) * (calm() ? 1 : 1 + 1.7 * (u - 1) ** 3 + .7 * (u - 1) ** 2); lay(); front(); }); if (me === turnN) { spot = ((Math.round(to) % N4) + N4) % N4; if ($('#giPl')) lay(); } }
document.addEventListener('pointerdown', e => { const p = e.target.closest && e.target.closest('#giPl'); if (!p || e.target.closest('button')) return; turnN++; hold = { x: e.clientX, a: spot, id: e.pointerId, w: p.clientWidth, t: performance.now() }; try { p.setPointerCapture(e.pointerId); } catch { /* ponteiro já solto */ } });
addEventListener('pointermove', e => { if (!hold || e.pointerId !== hold.id || !$('#giPl')) return; spot = hold.a - (e.clientX - hold.x) / hold.w * 1.7; lay(); front(); });
const letgo = e => { if (!hold || e.pointerId !== hold.id) return; const d = hold.x - e.clientX, q = performance.now() - hold.t < 260 && Math.abs(d) > 24 ? Math.round(hold.a) + Math.sign(d) : Math.round(spot); hold = null; if ($('#giPl')) level(q, 420); };
addEventListener('pointerup', letgo); addEventListener('pointercancel', letgo);
// Entra na fase: a câmera avança para dentro do prédio
async function enter(n) {
  const p = $('#giPl'), e = p && p.querySelector(`[data-th="${phase(n).th}"]`), me = run_; if (e && !calm() && face === phase(n).th) { beep('spin'); $('#giV').firstElementChild.animate([{ opacity: 1 }, { opacity: 1, offset: .45 }, { opacity: 0 }], { duration: 430, fill: 'forwards' }); await e.animate([{ transform: e.style.transform }, { transform: 'translateY(60px) scale(2.7)' }], { duration: 430, easing: 'cubic-bezier(.5,0,.9,.6)' }).finished.catch(() => {}); if (me !== run_ || !inMap || K.cur() !== 'giro') return; }
  start(n); if (K.open) K.open();
}
let toSite = false; // abrir a tela inicial já no hospital
function map() {
  // Com uma fase em andamento, esta tela só pausa: "Continuar a fase" volta para o mesmo giro
  const live = state !== 'off'; if (!live) { run_++; popW = fest = drops = ask_ = tense = null; small(); $('#s-giro').classList.remove('fest', 'gi-hot', 'gi-go_', 'gi-tn'); }
  inMap = true; $('#giT').textContent = 'Giro Vital'; if (!live && S.due) { scene(phase(next()).th); award(S.due); return; } const n = live ? L.n : next(), all = [...Array(TOTAL)].every((_, i) => done(i + 1)); scene(phase(n).th);
  if (S.hits) $('#giT').innerHTML = `Giro Vital<small>${num(S.hits)} ${S.hits === 1 ? 'acerto' : 'acertos'}</small>`;
  show(`${stand(n, all)}
    <button class="btn w" data-gi="play" data-n="${n}">${live ? `Continuar a fase ${L.st + 1}` : all ? 'Jogar a última fase' : n > 1 ? `Jogar a fase ${phase(n).st + 1}` : 'Jogar'}<small>${THEMES[phase(n).th].name}</small></button>
    ${!live && wheelOk() && S.can === today() ? '<button class="btn gh w" data-gi="wheel">Girar a roleta do dia</button>' : ''}<div class="gi-2"><button class="btn gh" data-gi="figs">Figurinhas<small>${S.fig.length} de ${STICKERS.length}</small></button><button class="btn gh" data-gi="facts" data-t="0">Curiosidades<small>${found()} de ${NF}</small></button></div>
    <section class="gi-ho" id="giHo">${works()}</section>`, 'map'); lay();
  if (toSite) { toSite = false; const v = $('#giV'); v.scrollTop = $('#giHo').offsetTop - 60; }
}
// ---------- Hospital ----------
function works() {
  const p = plot(), h = HOSP[S.hn], s = total(S.st);
  return `<div class="gi-hv">${hospital(S.hn)}<span class="gi-hc">${star(true)}${s}</span></div><div class="gi-hf"><div><b>${p.full ? 'Seu hospital está pronto!' : 'Seu hospital'}</b><small>${p.full ? `${HOSP.length} de ${HOSP.length} partes` : p.miss ? `${h[1]}: ${p.miss === 1 ? 'falta 1 estrela' : `faltam ${p.miss} estrelas`}` : p.wait ? `${h[1]}: volte amanhã` : `Pronto para erguer: ${h[1]}`}</small></div>${p.can ? '<button class="gi-hb" data-gi="raise">Construir</button>' : `<em>${S.hn} de ${HOSP.length}</em>`}</div>`;
}
async function raise() {
  if (!plot().can) return; const me = run_, i = S.hn, box = $('#giHo'); S.hn++; S.hd = today(); const end = S.hn >= HOSP.length, f = STICKERS.find(x => x.own === 'hosp'), won_ = end && !own(f.name); if (won_) S.fig.push(f.name); save();
  box.innerHTML = works(); const g = box.querySelector(`[data-p="${i}"]`), nx = box.querySelector('.gi-gho'); beep('push'); shake('gift');
  if (!calm()) { if (nx) nx.animate([{ opacity: 0 }, { opacity: 0, offset: .7 }, {}], { duration: 1300 }); await g.animate([{ transform: 'translateY(-90px) scale(.6)', opacity: 0 }, { transform: 'translateY(0) scale(1.12,.78)', opacity: 1, offset: .5 }, { transform: 'scale(.95,1.09)', offset: .74 }, { transform: 'none' }], { duration: 640, easing: 'ease-in' }).finished.catch(() => {}); }
  if (me !== run_ || !g.isConnected) return; const a = $('#giH').getBoundingClientRect(), b = g.getBoundingClientRect(); beep(end ? 'win' : 'hit', 3); sparks(b.left - a.left + b.width / 2, b.top - a.top + b.height * .7, 24, 1.2); if (end) rain(120); run();
  if (won_) { await wait(1500); if (me === run_ && g.isConnected) show(`<div class="gi-pz">${figH(f)}</div><h2>Hospital pronto!</h2><p>Figurinha especial! Já dá para usar no chat.</p><button class="btn w" data-gi="site">Ver o hospital</button>`, 'gift'); }
}
function figs() {
  show(`<h2>Figurinhas</h2><p>São raras: saem na roleta, uma vez por dia, ao completar um tema e ao terminar o hospital. Toque para ver grande, publicar ou salvar.</p><div class="gi-gr">${STICKERS.map(f => (own(f.name) ? `<button type="button" data-gi="fig" data-n="${esc(f.name)}" aria-label="Ver ${esc(f.name)}">${figH(f)}</button>` : `<div class="no">${figS(f)}<small>${f.own === undefined ? 'Roleta' : f.own === 'fim' ? 'Os 4 temas' : f.own === 'hosp' ? 'Hospital' : THEMES[f.own].name}</small></div>`)).join('')}</div><button class="btn gh w" data-gi="${inMap ? 'map' : 'keep'}">${inMap ? 'Voltar' : 'Continuar a fase'}</button>`);
}
const tabs = (t, h) => show(`<h2>Curiosidades</h2><div class="gi-tb" role="group" aria-label="Temas">${THEMES.map((x, i) => `<button data-gi="facts" data-t="${i}" class="${i === t ? 'on' : ''}" aria-pressed="${i === t}">${pic(i, 0)}<span>${x.name}</span></button>`).join('')}<button data-gi="facts" data-t="8" class="${t === 8 ? 'on' : ''}" aria-pressed="${t === 8}">${PI.tips()}<span>Dicas</span></button><button data-gi="facts" data-t="9" class="${t === 9 ? 'on' : ''}" aria-pressed="${t === 9}">${PI.photo()}<span>Fotos</span></button></div>${h}<button class="btn w" data-gi="map">Voltar</button>`);
function facts(t) {
  if (t === 8) { hints(); return; } const X = THEMES[t];
  tabs(t, t === 9 ? `<p>${S.ph.length} de ${PHOTOS.length} fotos raras</p>${PHOTOS.filter(p => own(p[0], S.ph)).map(photo).join('') || '<p>Elas saem na roleta do dia.</p>'}` : `<p>${found(t)} de ${X.facts.flat().length} em ${X.name}</p><ul class="gi-ls">${X.facts.flatMap((a, o) => a.map((f, i) => (S.seen[`${t}.${o}.${i}`] ? `<li>${pic(t, o)}<span><b>${esc(f[0])}</b>${esc(f[1])}</span></li>` : ''))).join('') || '<li>Jogue este tema para descobrir.</li>'}</ul>`);
}
// ---------- Uma figurinha: ver grande, mandar, salvar e publicar ----------
// O site não consegue instalar pacote de figurinhas no WhatsApp (só aplicativo do Android ou do iPhone): vai como imagem.
let pics = null;
function one(name) {
  const f = STICKERS.find(x => x.name === name); if (!f || !own(name)) return; const v = esc(name), app = !!K.open; pics = { name, go: Promise.all([png(f, true), png(f, false)]).then(a => { if (pics && pics.name === name) pics.a = a; return a; }) }; pics.go.catch(() => {});
  show(`<div class="gi-pz gi-one">${figH(f)}</div><button class="btn w" data-gi="wpp">Mandar no WhatsApp</button><button class="btn gh w" data-gi="save">Salvar no celular</button>
    ${app ? `<div class="gi-2"><button class="btn gh" data-a="figPost" data-v="${v}">Publicar</button><button class="btn gh" data-a="figChat" data-v="${v}">Enviar no chat</button></div>` : ''}
    <p class="gi-hw" id="giHw">No WhatsApp ela chega como imagem. Para virar figurinha: salve aqui, abra uma conversa lá, toque em Figurinhas, depois em Criar, e escolha a imagem.</p><button class="btn gh w" data-gi="figs">Voltar</button>`);
}
// Imagem da figurinha com contorno branco. card = fundo branco, para o WhatsApp não trocar a transparência por preto; sem card = fundo transparente, 512 x 512
async function png(f, card) {
  const N = card ? 1024 : 512, u = N / 512, im = await img(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="-14 -24 228 228" width="${440 * u}" height="${440 * u}">${DATA.DEFS}${f.art}</svg>`);
  await Promise.race([document.fonts.load('600 44px Fredoka'), wait(1500)]).catch(() => {});
  const a = cvs(N, N), g = a.getContext('2d'); g.scale(u, u); g.drawImage(im, 36, 8, 440, 440);
  let z = 46; do { g.font = `600 ${z}px Fredoka,Inter,system-ui,sans-serif`; z -= 2; } while (g.measureText(f.name).width > 400); const w = g.measureText(f.name).width + 52;
  g.beginPath(); if (g.roundRect) g.roundRect(256 - w / 2, 418, w, 72, 36); else g.rect(256 - w / 2, 418, w, 72); g.fillStyle = '#fff'; g.fill(); g.strokeStyle = '#24163c'; g.lineWidth = 6; g.stroke(); g.fillStyle = '#24163c'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(f.name, 256, 456);
  const b = cvs(N, N), h = b.getContext('2d'); for (let i = 0; i < 24; i++) h.drawImage(a, Math.cos(i * Math.PI / 12) * 9 * u, Math.sin(i * Math.PI / 12) * 9 * u); h.globalCompositeOperation = 'source-in'; h.fillStyle = '#fff'; h.fillRect(0, 0, N, N); h.globalCompositeOperation = 'source-over'; h.drawImage(a, 0, 0);
  if (card) { h.globalCompositeOperation = 'destination-over'; h.fillStyle = '#fff'; h.fillRect(0, 0, N, N); }
  const file = 'figurinha-' + f.name.normalize('NFD').replace(/[^A-Za-z0-9 ]/g, '').trim().toLowerCase().replace(/ +/g, '-') + '.png';
  return new Promise((ok, no) => b.toBlob(x => (x ? ok(new File([x], file, { type: 'image/png' })) : no(new Error('png'))), 'image/png'));
}
const note = t => { const e = $('#giHw'); if (e) { e.textContent = t; e.classList.add('on'); } };
async function sendPic() {
  if (!pics) return; let a; try { a = pics.a || await pics.go; } catch { note('Não deu para preparar a imagem. Tente de novo.'); return; }
  const d = { files: [a[0]] }; if (!navigator.canShare || !navigator.canShare(d)) { note('Este navegador não abre o WhatsApp com a imagem. Toque em Salvar no celular e escolha a imagem na conversa.'); return; }
  try { await navigator.share(d); } catch (e) { if (e.name !== 'AbortError') note('Não deu para abrir. Toque em Salvar no celular e escolha a imagem na conversa.'); }
}
async function savePic() {
  if (!pics) return; let a; try { a = pics.a || await pics.go; } catch { note('Não deu para preparar a imagem. Tente de novo.'); return; }
  const l = document.createElement('a'), u = URL.createObjectURL(a[1]); l.href = u; l.download = a[1].name; document.body.append(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(u), 20000); note('Imagem baixada. Ela fica na pasta Downloads e aparece na galeria. No WhatsApp: Figurinhas, depois Criar.');
}
// Volta para a fase que estava em andamento
function keep() { hide(); scene(L.th); hud(); fit(); run(); }
document.addEventListener('click', e => {
  const b = e.target.closest('[data-gi]'); if (!b || b.disabled) return; const d = b.dataset;
  switch (d.gi) {
  case 'go': spin(); break;
  case 'vib': vibFlip(); break;
  case 'up': push(+d.c, -1); break;
  case 'down': push(+d.c, 1); break;
  case 'ask': ask(); break;
  case 'ans': answer(b); break;
  case 'tip': if (state === 'pick' && S.tips && !tipped) { S.tips--; tipped = true; save(); beep('tap'); hud(); hint(); } break;
  case 'play': beep('tap'); if (state !== 'off' && +d.n === L.n) keep(); else { extra = 0; if (inMap) { enter(+d.n); break; } start(+d.n); } if (K.open) K.open(); break;
  case 'lvl': shake('tap'); level(Math.round(spot) + +d.d); break;
  case 'next': beep('tap'); start(L.n + 1); if (K.open) K.open(); break;
  case 'again': beep('tap'); start(L.n); if (K.open) K.open(); break;
  case 'wheel': beep('tap'); wheel(); break;
  case 'roll': roll(); break;
  case 'map': beep('tap'); if (inMap && where !== 'figs' || !K.leave) map(); else K.leave(); break;
  case 'site': beep('tap'); toSite = true; if (inMap || !K.leave) map(); else K.leave(); break;
  case 'raise': raise(); break;
  case 'keep': beep('tap'); keep(); break;
  case 'figs': beep('tap'); figs(); break;
  case 'fig': beep('tap'); one(d.n); break;
  case 'wpp': sendPic(); break;
  case 'save': savePic(); break;
  case 'facts': tipN++; beep('tap'); facts(+d.t); break;
  }
});

// ---------- Ligação com o app ----------
function letter() { if ($('#giF')) return; const l = document.createElement('link'); l.id = 'giF'; l.rel = 'stylesheet'; l.href = 'https://fonts.googleapis.com/css2?family=Fredoka:wght@500;600;700&display=swap'; document.head.append(l); }
function entry() { letter(); load(); const n = next(); $('#giE').innerHTML = `<a class="gi-e" href="#giro"><i aria-hidden="true">${pic(0, 0)}${pic(0, WILD)}${pic(3, 4)}</i><span><b>Giro Vital</b><small>${done(1) ? `${THEMES[phase(n).th].name}, fase ${phase(n).st + 1}` : 'Gire e alinhe 3 iguais'}</small></span><em>Jogar</em></a>`; }
// #giro = tela inicial do jogo; #giro/fase = jogando; #giro/figs = coleção de figurinhas. Assim a seta e o voltar do celular vão da fase para a tela inicial, e dela para Estudar.
function home(at) {
  where = at || '';
  const was = sOf; letter(); if (!R0) build(); load(); const b = $('#giSom'); if (b) { b.innerHTML = ic(somOn() ? 'sound' : 'mute', 22); b.setAttribute('aria-label', somOn() ? 'Desligar o som do jogo' : 'Ligar o som do jogo'); b.setAttribute('aria-pressed', somOn()); } vibShow();
  if (was !== sOf) state = 'off';
  if (at !== 'fase' && K.leave) { const due = state === 'off' && S.due; map(); if (at === 'figs' && !due) figs(); } else if (state === 'off' && ($('#giV').hidden || inMap)) { if (K.leave) K.leave(); else map(); } else if (inMap) keep();
  fit(); run(); alive();
}
function stop() { free(); still(); }
// Voltou para o app com a tela inicial do jogo aberta: outro dia ou outra aba mudam a roleta, o hospital e as estrelas
let dayOn = today(); document.addEventListener('visibilitychange', () => { if (document.hidden || K.cur() !== 'giro' || !S || !stale && dayOn === today()) return; const v = $('#giV'); if (v && !v.hidden && v.classList.contains('map')) { const y = v.scrollTop; map(); $('#giV').scrollTop = y; } stale = false; dayOn = today(); });
document.addEventListener('error', e => { if (e.target.matches && e.target.matches('.gi-ft img')) e.target.hidden = true; }, true); // foto rara sem internet: fica só a legenda
window.M_GIRO_ON = () => K.cur() === 'giro' && state !== 'off'; // não atualizar o app no meio da fase
// Figurinha no chat: a mensagem vai como texto ("Figurinha: Oi!"), e o app troca pelo desenho
const PRE = 'Figurinha: ', byText = t => (t && t.startsWith(PRE) ? STICKERS.find(f => f.name === (DATA.WAS[t.slice(PRE.length).trim()] || t.slice(PRE.length).trim())) : null);
const chat = t => { const f = byText(t); return f ? figH(f) : ''; };
// Publicação: a figurinha é a última linha do texto
const tail = t => { const i = String(t || '').lastIndexOf('\n') + 1, f = byText(String(t || '').slice(i)); return f ? { text: t.slice(0, i).trimEnd(), fig: figH(f), name: f.name } : { text: t, fig: '' }; };
// post = escolher para a publicação; sem post = enviar na conversa
const panel = post => { load(); return `<h3>Figurinhas</h3>${S.fig.length ? `<div class="gi-gr">${STICKERS.filter(f => own(f.name)).map(f => `<button data-a="${post ? 'nvFigS' : 'figSend'}" data-v="${esc(PRE + f.name)}" aria-label="${post ? 'Escolher' : 'Enviar'} ${esc(f.name)}">${figH(f)}</button>`).join('')}</div>` : `<div class="gi-0">${figS(STICKERS[0])}<p>Você ainda não tem figurinhas. Ganhe jogando o Giro Vital.</p></div>`}<a class="btn ${S.fig.length ? 'gh ' : ''}w" href="#giro${S.fig.length ? '/figs' : ''}" data-a="figGo">${S.fig.length ? 'Ver a coleção e salvar' : 'Jogar agora'}</a>`; };
return { entry, home, stop, chat, panel, tail, line: n => PRE + n, reset() { stop(); run_++; state = 'off'; popW = fest = drops = ask_ = quest_ = tense = null; small(); S = null; sOf = ''; extra = 0; if (R0) { $('#s-giro').classList.remove('fest', 'gi-hot', 'gi-go_', 'gi-tn'); hide(); } $('#giE').innerHTML = ''; } };
};
