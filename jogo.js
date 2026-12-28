'use strict';
// Jogo de quiz: início do jogo (#jogo), partida (#jogo/12), convite de duelo e cartão em Estudar > Praticar.
// O banco manda uma pergunta por vez, conta o tempo e confere a resposta; aqui fica só a tela.
// app.js cria tudo com window.M_JOGO(ajudas) e avisa quando a tela muda (stop) e quando chega o ping.
window.M_JOGO = K => {
const { $, esc, fmt, ic, av, api, go, back, sheet, close, toast, fail, skel, empty, errH } = K;
const num = n => String(Math.round(n || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
const first = n => { const l = String(n || '').trim().split(/\s+/); return /^(dra?|profa?)\.?$/i.test(l[0]) && l[1] ? l[0] + ' ' + l[1] : l[0]; };
const MQ = matchMedia('(prefers-reduced-motion:reduce)'), calm = () => MQ.matches;
const nb = s => esc(s).replace(/-(?=\p{L}{1,2}(?!\p{L}))/gu, '\u2060-\u2060'); // "anti-D" não quebra no hífen
const wait = ms => new Promise(r => setTimeout(r, ms));

// ---------- Som e vibração ----------
// Tudo feito na hora pelo aparelho, sem arquivo de áudio. Começa ligado; a escolha da pessoa fica guardada.
let som = true, AC = null, OUTG, HURG; try { som = localStorage.getItem('m_som') !== '0'; } catch { /* sem armazenamento */ }
function audio(ctx) { // compressor e uma curva suave no fim: alto, sem estourar
  const c = ctx.createDynamicsCompressor(), v = ctx.createWaveShaper(); c.threshold.value = -16; c.ratio.value = 6; c.attack.value = .002; c.release.value = .12; v.curve = Float32Array.from({ length: 1025 }, (_, i) => .97 * Math.tanh(1.5 * (i / 512 - 1)) / Math.tanh(1.5));
  OUTG = ctx.createGain(); OUTG.gain.value = 1.15; HURG = ctx.createGain(); OUTG.connect(c); HURG.connect(OUTG); c.connect(v).connect(ctx.destination); AC = ctx;
}
// Uma nota: frequência, começo, duração e { v volume, w onda, to frequência final, lp corte do agudo }
function note(f, at, d, { v = .3, w = 'triangle', to = 0, lp = 0, out = OUTG } = {}) {
  const o = AC.createOscillator(), g = AC.createGain(), t = AC.currentTime + at; o.type = w; o.frequency.setValueAtTime(f, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + d);
  g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(v, t + .008); g.gain.exponentialRampToValueAtTime(.0001, t + d);
  let n = o; if (lp) { const q = AC.createBiquadFilter(); q.type = 'lowpass'; q.frequency.value = lp; n = o.connect(q); } n.connect(g).connect(out); o.start(t); o.stop(t + d + .03);
}
// Um sopro de chiado: pratos, brilho, subida
let HISS = null;
function hiss(at, d, { v = .2, f = 6000, to = 0, k = 'bandpass', q = .8, out = OUTG } = {}) {
  if (!HISS || HISS.sampleRate !== AC.sampleRate) { HISS = AC.createBuffer(1, AC.sampleRate, AC.sampleRate); const x = HISS.getChannelData(0); for (let i = 0; i < x.length; i++) x[i] = Math.random() * 2 - 1; }
  const s = AC.createBufferSource(), b = AC.createBiquadFilter(), g = AC.createGain(), t = AC.currentTime + at; s.buffer = HISS; s.loop = true; b.type = k; b.Q.value = q; b.frequency.setValueAtTime(f, t); if (to) b.frequency.exponentialRampToValueAtTime(to, t + d);
  g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(v, t + (to > f ? d * .8 : .006)); g.gain.exponentialRampToValueAtTime(.0001, t + d); s.connect(b).connect(g).connect(out); s.start(t); s.stop(t + d + .02);
}
const kick = (at, v = .7, out = OUTG) => { note(150, at, .16, { v, w: 'sine', to: 48, out }); note(320, at, .05, { v: v * .35, to: 90, out }); }; // a segunda nota aparece no alto-falante pequeno do celular
const up = (n, k) => n * 2 ** (k / 12);
const SND = {
  tap: () => { note(520, 0, .1, { v: .7, to: 780 }); },
  tick: () => { kick(0, .6); note(660, 0, .2, { v: .6, w: 'square', lp: 2600 }); note(1320, 0, .12, { v: .25 }); },
  go: () => { hiss(0, .3, { v: .3, f: 500, to: 7000 }); [523, 659, 784, 1047].forEach(f => note(f, .24, .5, { v: .2, w: 'sawtooth', lp: 3800 })); kick(.24); hiss(.24, .4, { v: .16, f: 7000, k: 'highpass' }); },
  // Acerto: cada acerto seguido toca um pouco mais agudo
  ok: (c = 1) => { const b = up(523, Math.min(c - 1, 5) * 2); [0, 4, 7, 12].forEach((k, i) => { note(up(b, k), i * .065, .3, { v: .34 }); note(up(b, k + 12), i * .065, .22, { v: .13, w: 'sine' }); }); note(up(b, 19), .26, .5, { v: .2, w: 'sine' }); hiss(.2, .35, { v: .1, f: 8000, k: 'highpass' }); if (c > 2) { kick(0, .6); kick(.26, .6); } },
  // Sequência no Desafio Mestre (n = 2 a 5): sopro de fogo, acorde que sobe de tom e mais batidas a cada degrau; no x3, fanfarra
  fire: n => {
    const k = n - 2, b = up(392, k * 3), v = .2 + k * .03; hiss(0, .32, { v: .2 + k * .05, f: 300, to: 3000 + k * 1500 });
    for (let i = 0; i < n; i++) kick(.3 + i * .09, .55 + k * .08);
    [0, 4, 7, 12, 16].slice(0, 3 + Math.min(k, 2)).forEach((x, i) => note(up(b, x), .3 + i * .055, .45 + k * .1, { v, w: 'sawtooth', lp: 2600 + k * 700 })); note(up(b, 24), .5, .5, { v: .14, w: 'sine' });
    if (n > 4) { [0, 4, 7, 12].forEach(x => note(up(b, x + 5), .78, .8, { v: .18, w: 'sawtooth', lp: 4600 })); note(b / 4, .78, .8, { v: .5, w: 'sine' }); kick(.78, .9); hiss(.78, .9, { v: .2, f: 6500, k: 'highpass' }); }
  },
  cold: () => hiss(.1, .7, { v: .26, f: 5000, to: 300 }), // errou com a sequência acesa: o fogo apaga
  no: () => { kick(0, .6); note(233, 0, .22, { v: .42, w: 'sawtooth', to: 208, lp: 1500 }); note(175, .2, .5, { v: .46, w: 'sawtooth', to: 104, lp: 1300 }); note(88, .2, .45, { v: .3, w: 'square', to: 55, lp: 500 }); },
  time: () => { [0, .13, .26].forEach(t => note(880, t, .11, { v: .36, w: 'square', lp: 3000 })); note(440, .4, .6, { v: .42, w: 'sawtooth', to: 82, lp: 1500 }); kick(.4); },
  // Últimos segundos: coração batendo e alarme cada vez mais agudo e mais rápido (n = segundos que faltam)
  hurry: n => { const out = HURG, f = [0, 1175, 1047, 932, 831, 740][n], reps = n > 3 ? 1 : n > 1 ? 2 : 4; kick(0, .8, out); kick(.17, .55, out); for (let i = 0; i < reps; i++) { const at = i / reps * .96; note(f, at, .12, { v: .3 + (5 - n) * .04, w: 'square', lp: 3400, out }); note(f * 1.5, at, .08, { v: .12, out }); } if (n <= 3) kick(.5, .7, out); if (n === 1) hiss(0, .95, { v: .16, f: 700, to: 6000, out }); },
  win: () => { [[523, 0], [523, .12], [523, .24], [698, .36], [659, .58], [698, .7], [784, .82]].forEach(([f, t]) => { note(f, t, .22, { v: .3, w: 'sawtooth', lp: 3200 }); note(f / 2, t, .2, { v: .2 }); }); [523, 659, 784, 1047, 1319].forEach(f => note(f, 1.02, 1.1, { v: .16, w: 'sawtooth', lp: 4200 })); kick(0); kick(.36); kick(1.02, .8); hiss(1.02, 1, { v: .2, f: 6500, k: 'highpass' }); },
  end: () => { note(392, 0, .25, { v: .5 }); note(330, .2, .25, { v: .5 }); note(262, .4, .6, { v: .55 }); },
  shake: () => { for (let i = 0; i < 6; i++) { note(i % 2 ? 210 : 260, i * .13, .09, { v: .6, w: 'square', lp: 1500 }); hiss(i * .13, .05, { v: .16, f: 2600 }); } },
  open: () => { hiss(0, .5, { v: .28, f: 400, to: 8000 }); [659, 784, 988, 1175, 1319, 1568].forEach((f, i) => note(f, .25 + i * .06, .4, { v: .24 })); kick(.25); },
  spin: () => { for (let t = 0, i = 0; t < 2.9; t += .045 + (t / 2.9) ** 3 * .3, i++) note(i % 2 ? 1500 : 1250, t, .04, { v: .5, w: 'square', lp: 4200 }); },
  // Caso da Semana: n batidas do coração e uma pista se abrindo
  beat: (n = 1) => { for (let i = 0; i < n; i++) { kick(i * .36, .85); kick(i * .36 + .15, .55); } },
  clue: () => { hiss(0, .22, { v: .24, f: 700, to: 5200 }); [659, 988, 1319].forEach((f, i) => note(f, .14 + i * .07, .32, { v: .3 })); },
  call: () => { [0, .5].forEach(t => { note(784, t, .16, { v: .34, w: 'square', lp: 3000 }); note(1047, t + .15, .26, { v: .36, w: 'square', lp: 3000 }); }); },
};
function beep(k, a) {
  if (!som || navigator.userActivation && !navigator.userActivation.hasBeenActive) return; // o navegador só toca depois do primeiro toque
  try { if (!AC) audio(new (window.AudioContext || window.webkitAudioContext)()); if (AC.state === 'suspended') AC.resume(); if (k === 'hurry') HURG.gain.setValueAtTime(1, AC.currentTime); SND[k](a); } catch { /* sem som */ }
}
const calmDown = () => { try { if (AC) HURG.gain.setTargetAtTime(0, AC.currentTime, .015); } catch { /* sem som */ } }; // respondeu: o alarme para na hora
const shake = p => { try { if (navigator.vibrate && localStorage.getItem('m_vib') !== '0') navigator.vibrate(p); } catch { /* sem vibração */ } };
addEventListener('m-som', () => { try { som = localStorage.getItem('m_som') !== '0'; } catch { /* sem armazenamento */ } }); // mudou no Plantão de Três
const somB = () => document.querySelectorAll('[data-j="som"]').forEach(b => { b.innerHTML = ic(som ? 'sound' : 'mute', 22); b.setAttribute('aria-label', som ? 'Desligar o som do jogo' : 'Ligar o som do jogo'); b.setAttribute('aria-pressed', som); });

// ---------- Desenhos ----------
// Cada alternativa tem cor e forma próprias (a cor nunca é o único sinal).
const SHP = ['<path d="M12 21S3.5 15.5 3.5 9.3A4.8 4.8 0 0 1 12 6.3a4.8 4.8 0 0 1 8.5 3C20.5 15.5 12 21 12 21z"/>', '<path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6z"/>', '<path d="M12 2.5c4 5 7 8.3 7 12a7 7 0 0 1-14 0c0-3.7 3-7 7-12z"/>', '<path d="M12 2l9 5.2v9.6L12 22l-9-5.2V7.2z"/>'];
const shp = (i, s = 26) => `<svg class="i" width="${s}" height="${s}" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${SHP[i % 4]}</svg>`;
const LG = ['Bronze', 'Prata', 'Ouro', 'Diamante'];
const LVN = ['Calouro', 'Monitor', 'Plantonista', 'Interno', 'Residente', 'Especialista', 'Preceptor', 'Professor', 'Lenda'];
const lvn = l => LVN[Math.min(l, LVN.length) - 1];
const lgB = l => `<span class="jg-lg l${l}">${ic('shield', 14)}${LG[l]}</span>`;
const MED = { estreia: ['play', 'Estreia', 'Termine sua primeira rodada'], vitoria: ['swords', 'Primeira vitória', 'Vença um duelo'], combo5: ['bolt', '5 seguidas', 'Acerte 5 perguntas seguidas'], combo10: ['bolt', '10 seguidas', 'Acerte 10 perguntas seguidas'],
  perfeita: ['star', 'Rodada perfeita', 'Acerte todas as perguntas de uma rodada'], raio: ['timer', 'Relâmpago', 'Acerte 5 perguntas em menos de 4 segundos cada, na mesma rodada'], coracao: ['up', 'Rei do Coração', 'Acerte 20 perguntas diferentes de Coração'],
  mestre: ['trophy', 'Mestre', 'Acerte 15 perguntas em um Desafio Mestre'],
  dias3: ['flame', '3 dias seguidos', 'Jogue 3 dias seguidos'], dias7: ['flame', '7 dias seguidos', 'Jogue 7 dias seguidos'], duelos10: ['trophy', '10 duelos', 'Vença 10 duelos'] };
// Baú, com a tampa separada para abrir
const chestI = (s, k = '') => `<svg class="jg-chi ${k}" width="${s}" height="${Math.round(s * .84)}" viewBox="0 0 120 100" aria-hidden="true"><path d="M12 48h96v36a8 8 0 0 1-8 8H20a8 8 0 0 1-8-8z" fill="#a24d12"/><path d="M26 48h12v44H26zM82 48h12v44H82z" fill="#ffc93c"/><g class="lid"><path d="M12 50V36a24 24 0 0 1 24-24h48a24 24 0 0 1 24 24v14z" fill="#c9661c"/><path d="M26 50V14.4a24 24 0 0 1 10-2.4h2v38zM82 50V12h2a24 24 0 0 1 10 2.4V50z" fill="#ffc93c"/><path d="M10 44h100v8H10z" fill="#ffd866"/></g><path d="M50 42h20v20a10 10 0 0 1-20 0z" fill="#fff1c2" stroke="#8a5a00" stroke-width="3"/><circle cx="60" cy="56" r="3.6" fill="#8a5a00"/></svg>`;
const pl = (n, a, b) => `${n} ${n === 1 ? a : b}`;
const PZ = { rodada: ['1 rodada extra', () => ic('play', 24)], ficha: ['1 ficha de desafio', () => ic('swords', 24)], rodada2: ['2 rodadas extras', () => ic('cards', 24)], vida: ['1 vida extra no Desafio Mestre', () => shp(0, 24)], tema: ['1 tema de cores', () => ic('star', 24)] };
const SK = [['', 'Normal'], ['oceano', 'Oceano'], ['floresta', 'Floresta'], ['aurora', 'Aurora'], ['noite', 'Noite'], ['brasa', 'Brasa']];
const medI = k => (k === 'coracao' ? shp(0, 24) : k === 'mestre' ? shp(3, 24) : ic(MED[k][0], 24));
const medH = (k, on) => `<button class="jg-md ${on ? 'on' : ''}" data-j="med" data-k="${k}" aria-label="${MED[k][1]}: ${on ? 'conquistada' : 'ainda não'}"><i>${medI(k)}</i><span>${MED[k][1]}</span></button>`;
const barH = (v, max, cls = '') => `<span class="jg-b ${cls}"><i style="transform:scaleX(${max > 0 ? Math.max(0, Math.min(1, v / max)).toFixed(4) : 0})"></i></span>`;
const leftT = ms => { const m = Math.max(1, Math.ceil(ms / 60000)); return m >= 2880 ? Math.round(m / 1440) + ' dias' : m >= 120 ? Math.round(m / 60) + ' h' : m + ' min'; };

// ---------- Cartão em Praticar ----------
let H = null, hReq = 0, off = false, rkT = 'all';
const missing = e => /não foi ativada/.test(e && e.message);
const mine = d => d.open.filter(x => !x.started && (!x.owner || x.rival.done)); // duelos esperando a minha parte
const duelH = x => {
  const r = x.rival, n = esc(first(r.user.name)), my = !x.started && (!x.owner || r.done);
  const t = my ? (r.done ? `${n} já jogou. É a sua vez` : x.rematch ? `${n} quer revanche` : `${n} desafiou você`) : x.quit ? `Você saiu do duelo com ${n}` : x.done ? `Esperando ${n} jogar` : x.started ? `Duelo com ${n} em andamento` : `Esperando ${n} aceitar`;
  return `<a class="jg-row ${my ? 'my' : ''}" href="#jogo/${x.id}">${av(r.user, 42)}<span><b>${t}</b><small>${esc(x.theme_name)}${my && r.here ? ' · está esperando agora' : x.started && !x.done ? '' : ` · expira em ${leftT(x.left)}`}</small></span><em class="btn sm ${my || x.started && !x.done ? '' : 'gh'}">${my ? 'Jogar' : x.started && !x.done ? 'Voltar' : 'Ver'}</em></a>`;
};
// Desafio meu que o outro ainda não começou: dá para cancelar daqui
const duelX = x => (x.owner && !x.rival.started && (!x.started || x.done) ? `<div class="jg-rx">${duelH(x)}<button class="ib" data-j="cx" data-id="${x.id}" aria-label="Cancelar desafio a ${esc(first(x.rival.user.name))}">${ic('x', 20)}</button></div>` : duelH(x));
function drawEntry() {
  const el = $('#jgE'); if (off) { el.innerHTML = ''; return; }
  const s = H && H.me;
  el.innerHTML = `<a class="jg-e" href="#jogo"><i aria-hidden="true">${shp(0, 40)}${shp(1, 34)}${shp(2, 30)}${shp(3, 26)}</i><span><b>Jogo de quiz</b><small>${s && s.streak ? `${ic('flame', 15)}${s.streak} ${s.streak === 1 ? 'dia' : 'dias'}${s.today ? '' : ' · jogue hoje para não perder'}` : 'Jogue sozinho ou desafie um colega'}</small></span><em>Jogar</em></a>${H && mine(H).length ? `<div class="jg-l">${mine(H).slice(0, 3).map(duelH).join('')}</div>` : ''}`;
}
const FASE = { 'fase:base': '1º ao 5º semestre', 'fase:clin': '6º em diante' }; // a mesma divisão do Caso da Semana (caso.js)
const isFase = t => t.k in FASE;
const ord = t => (!t.k ? 0 : isFase(t) ? 1 + Object.keys(FASE).indexOf(t.k) / 2 : t.k === 'Variadas' ? 3 : 2);
async function getHome() {
  const n = ++hReq, d = await api('GET', '/game'); if (n !== hReq || !K.me()) return null;
  d.themes = d.themes.filter(t => !t.k.startsWith('sem:')); // banco antigo ainda manda um tema por semestre
  d.themes.sort((a, b) => ord(a) - ord(b) || a.name.localeCompare(b.name, 'pt', { numeric: true })); H = d; off = false; K.news({ duels: mine(d).length }); return d;
}
async function entry() { drawEntry(); try { if (await getHome()) drawEntry(); } catch (e) { if (missing(e)) { off = true; drawEntry(); } } }

// ---------- Início do jogo ----------
async function home() {
  somB(); const el = $('#jgH'); if (!H || !el.firstElementChild) el.innerHTML = skel('row', 5); else drawHome();
  try { if (await getHome()) { drawHome(); lateBuy().catch(() => mark(true)); } } catch (e) { if (!H) el.innerHTML = errH(e); else fail(e); }
}
const facH = u => u.faculty ? `<span class="fx">${esc(u.faculty)}</span>` : ''; // como nas publicações; sem faculdade no perfil, nada aparece
const crown = r => (r.crown ? '<svg class="jg-cw" width="17" height="17" viewBox="0 0 24 24" role="img" aria-label="Coroa de Mestre"><path d="M3 7.5l4.6 3.8L12 4l4.4 7.3L21 7.5 19.3 18H4.7z"/><path d="M4.7 19.4h14.6V21H4.7z"/></svg>' : '');
const rkUser = r => `<a href="#perfil/${esc(r.user.id)}" class="jg-rk ${r.me ? 'me' : ''}"><b>${r.pos}</b>${av(r.user, 36)}<span><b>${r.me ? 'Você' : esc(r.user.name)}${crown(r)}</b><small>${facH(r.user)}<span>${r.user.faculty ? '· ' : ''}Nível ${r.level}</span></small></span>${lgB(r.league)}<em>${num(r.xp)} XP</em></a>`;
function podH(l) { // 2º, 1º, 3º
  return `<div class="jg-pod">${[1, 0, 2].map(i => { const r = l[i]; return r ? `<a href="#perfil/${esc(r.user.id)}" class="p${i + 1}" aria-label="${i + 1}º lugar: ${esc(r.user.name)}${r.user.faculty ? `, ${esc(r.user.faculty)}` : ''}, ${num(r.xp)} XP${r.crown ? ', coroa de Mestre' : ''}"><span class="jg-pa">${av(r.user, i ? 56 : 70)}<i>${i + 1}</i></span><b>${r.me ? 'Você' : esc(first(r.user.name))}${crown(r)}</b>${facH(r.user)}<small>${num(r.xp)} XP</small><u></u></a>` : `<span class="p${i + 1} no"><span class="jg-pa"><span class="jg-q">?</span></span><b>Vaga</b><small>jogue e entre</small><u></u></span>`; }).join('')}</div>`;
}
function rankH() {
  const l = rkT === 'all' ? H.rank : H.rank_lg, lg = H.me.league;
  return `<div class="jg-ch" role="group" aria-label="Ranking"><button class="${rkT === 'all' ? 'on' : ''}" data-j="rk" data-k="all" aria-pressed="${rkT === 'all'}">Todos</button><button class="${rkT === 'lg' ? 'on' : ''}" data-j="rk" data-k="lg" aria-pressed="${rkT === 'lg'}">Liga ${LG[lg]}</button></div>`
    + (l.length ? podH(l) + (l.length > 3 ? `<div class="jg-rks">${l.slice(3).map(rkUser).join('')}</div>` : '') : `<p class="jg-em">Ninguém pontuou ${rkT === 'all' ? 'nesta semana' : 'na sua liga'} ainda. Termine uma rodada e fique em primeiro.</p>`)
    + `<p class="jg-nt">${rkT === 'lg' && lg < 3 ? `Os 3 primeiros com 100 XP ou mais sobem para a liga ${LG[lg + 1]}. ` : ''}${rkT === 'lg' && lg ? 'Com 10 ou mais jogando, os últimos 20% descem. ' : ''}A semana termina em ${leftT(H.week_left)}. Contam as 10 primeiras rodadas de cada dia.</p>${H.hidden === undefined ? '' : H.hidden ? wouldH(H.would) : `<button class="jg-how jg-vz" data-j="vis">${ic('eye', 18)}Você aparece no ranking</button>`}`;
}
const wouldH = n => `<div class="jg-wd">${ic('eye', 20)}<span>${n ? `Só você vê: estaria em <b>${n}º</b> esta semana.` : 'Você está fora do ranking. Só você vê a sua pontuação.'}</span><button class="btn sm" data-j="visOn">Voltar ao ranking</button></div>`;
function drawHome() {
  const s = H.me, nt = s.note, op = H.open, md = Object.keys(MED);
  $('#jgH').innerHTML = `<div class="jg-h">
    <div class="jg-me"><span class="jg-lv" aria-hidden="true">${s.level}</span><div><b>Nível ${s.level} · ${lvn(s.level)}</b>${barH(s.xp - s.from, s.to - s.from)}<small>Faltam ${num(s.to - s.xp)} XP para o nível ${s.level + 1}</small></div>
      <span class="jg-fl ${s.streak && s.today ? 'on' : ''}" title="Dias seguidos">${ic('flame', 26)}<b>${s.streak}</b><small>${s.streak === 1 ? 'dia' : 'dias'}</small></span></div>
    ${wallH()}${nt ? `<div class="jg-nw l${nt.to}">${ic(nt.to > nt.from ? 'trophy' : 'shield', 22)}<span>${nt.to > nt.from ? `Você ficou em ${nt.pos}º e subiu para a liga <b>${LG[nt.to]}</b>!` : `Você desceu para a liga <b>${LG[nt.to]}</b>. Dá para voltar nesta semana.`}</span></div>` : ''}
    ${H.solo ? `<a class="jg-row my" href="#jogo/${H.solo.id}"><span class="jg-ri">${ic('play', 22)}</span><span><b>Continuar a rodada</b><small>${esc(H.solo.theme_name)} · ${H.solo.pos}${H.solo.master ? '' : ` de ${H.solo.n}`} ${H.solo.pos === 1 ? 'respondida' : 'respondidas'}</small></span><em class="btn sm">Voltar</em></a>` : ''}
    <div class="jg-2"><button class="jg-go a" data-j="solo"><i>${shp(2, 34)}</i><b>Jogar sozinho</b><small>10 a 20 perguntas</small></button><button class="jg-go b" data-j="duel"><i>${ic('swords', 34)}</i><b>Desafiar colega</b><small>Duelo ao vivo</small></button></div>
    ${masterH(s)}<button class="jg-how" data-j="how">${ic('help', 18)}Como funciona</button>
    ${op.length ? `<h3>Duelos</h3><div class="jg-l">${op.map(duelX).join('')}</div>` : ''}
    <h3>Ranking do jogo na semana</h3><div class="jg-c" id="jgR">${rankH()}</div>
    <h3>Medalhas <em>${md.filter(k => s.medals[k]).length} de ${md.length}</em></h3><div class="jg-c jg-mds">${md.map(k => medH(k, s.medals[k])).join('')}</div>
    ${H.past.length ? `<h3>Últimos duelos</h3><div class="jg-l">${H.past.map(x => `<a class="jg-row" href="#jogo/${x.id}">${av(x.rival.user, 42)}<span><b>${x.result === 'win' ? 'Você venceu' : x.result === 'draw' ? 'Empate com' : 'Vitória de'} ${esc(first(x.rival.user.name))}</b><small>${num(x.points)} x ${num(x.rival.points)} · ${esc(x.theme_name)}</small></span><i class="jg-rs ${x.result}">${ic(x.result === 'win' ? 'trophy' : x.result === 'draw' ? 'shield' : 'x', 18)}</i></a>`).join('')}</div>` : ''}
  </div>`;
}

// ---------- Rodadas do dia, fichas e prêmios ----------
const wal = () => (H && H.wallet) || null;
const noLeft = () => { const w = wal(); return !!w && w.left < 1; };
function wallH() {
  const w = wal(); if (!w) return ''; const c = w.chests.length, x = w.bonus + w.bought;
  return `<button class="jg-wl" data-j="prem" aria-label="Meus prêmios: ${w.free} de ${w.of} rodadas grátis hoje, ${x} extras, ${pl(w.fichas, 'ficha', 'fichas')} de desafio${c ? `, ${pl(c, 'baú', 'baús')} para abrir` : ''}"><span>${ic('play', 20)}<b>${w.free}/${w.of}${x ? `<u>+${x}</u>` : ''}</b><small>${w.free === 1 ? 'grátis resta' : 'grátis restam'}</small></span><span>${ic('swords', 20)}<b>${w.fichas}</b><small>${w.fichas === 1 ? 'ficha' : 'fichas'}</small></span><span>${chestI(26)}<b>Prêmios</b><small>${c ? 'baú esperando' : 'ver todos'}</small></span></button>${c ? chestB(w.chests[0], c) : ''}`;
}
const chestB = (c, n = 1) => `<button class="jg-cx" data-j="chest" data-id="${c.id}" data-k="${c.kind}">${chestI(58, 'shk')}<span><b>${n > 1 ? `Você tem ${n} baús para abrir` : c.kind === 'goal' ? 'Meta batida: baú ganho!' : 'Você ganhou um baú da sorte!'}</b><small>Toque para abrir</small></span></button>`;
const META = 'um baú com 1 rodada extra e 1 ficha';
// O que não cabe no resumo de Meus prêmios. Números iguais aos de _game_cfg (supabase/schema.sql).
const RULES = [['Rodadas', 'as grátis de um dia não passam para o outro. As extras só são usadas depois delas.'],
  ['Fichas', 'você guarda até 5. No duelo, elas chegam quando os dois terminam. Se o duelo não acontecer, a ficha gasta volta.'],
  ['Baú da sorte', 'com 4 fichas ou mais, ou com 3 rodadas extras ou mais guardadas, a chance cai pela metade. Pódio é estar entre os 3 primeiros da semana, no geral ou na sua liga. São até 3 baús por semana.'],
  ['Meta', 'vale com 80% de acertos ou mais, menos no Desafio Mestre. O prêmio vem em um baú. Se você já tiver 5 fichas, ganha 30 XP no lugar da ficha.']];
const premH = () => {
  const w = wal(), c = w.chests.length, x = w.bonus + w.bought, own = k => !k || w.skins.includes(k);
  return `<h3>Meus prêmios</h3>${c ? chestB(w.chests[0], c) : ''}<div class="jg-hw">
    <div>${ic('play', 22)}<span><b>Rodadas: ${w.free} de ${w.of} grátis hoje${x ? ` e ${pl(x, 'extra', 'extras')}` : ''}</b><small>Você tem 3 grátis por dia. No nível 4 são 2, e do 5 em diante, 1. As extras não vencem.</small></span></div>
    <div>${ic('swords', 22)}<span><b>Fichas de desafio: ${w.fichas} de ${w.fichas_max}</b><small>Cada desafio gasta 1. Termine uma rodada ou duelo para ganhar 1. Se vencer o duelo, ganha 2.</small></span></div>
    ${w.lives ? `<div>${shp(0, 22)}<span><b>${pl(w.lives, 'vida extra', 'vidas extras')}</b><small>Entra sozinha na próxima tentativa do Desafio Mestre.</small></span></div>` : ''}
    <div>${chestI(24)}<span><b>Baús da sorte: ${w.week} de ${w.week_max} nesta semana</b><small>Entre no ranking e jogue sua 1ª rodada grátis do dia para concorrer. No pódio, a chance dobra.</small></span></div>
    <div>${ic('check', 22)}<span><b>Meta da rodada extra${w.goal ? '' : ': feita hoje'}</b><small>Acerte 80% em uma rodada extra e ganhe 1 rodada e 1 ficha. Vale 1 vez por dia.</small></span></div></div>
    <details class="jg-rg"><summary>Ver regras completas</summary><ul>${RULES.map(([t, x]) => `<li><b>${t}:</b> ${x}</li>`).join('')}</ul></details>
    <p class="jg-lb" id="jgSkL">Cores da partida</p><div class="jg-sk" role="group" aria-labelledby="jgSkL">${SK.map(([k, n]) => `<button class="${w.skin === k ? 'on' : ''}" data-j="skin" data-k="${k}" ${own(k) ? '' : 'disabled'} aria-pressed="${w.skin === k}"><i class="sk-${k || 'n'}">${own(k) ? (w.skin === k ? ic('check', 20) : '') : ic('lock', 18)}</i>${n}</button>`).join('')}</div>
    <p class="jg-lb">O que pode sair no baú da sorte</p><div class="jg-pz">${w.prizes.map(([k, p]) => `<span>${PZ[k][1]()}<b>${PZ[k][0]}</b><em>${p}%</em></span>`).join('')}</div><p class="jg-nt">Se você já tem todos os temas ou 2 vidas, sai 1 rodada extra. Com 5 fichas, saem 30 XP. Baú não se compra.</p>${buyH()}`;
};
async function premSheet() { await getHome(); if (wal()) sheet(premH(), '.jg-cx'); }
// Venda de rodadas: só aparece se estiver ligada no banco
const buyH = () => { const b = H && H.shop; return b ? `<div class="jg-by"><button class="btn gh w" data-j="buy">${ic('card', 20)}${b.n} rodadas extras por ${K.brl(b.price)}</button><p class="jg-nt">Pix ou cartão, pelo Mercado Pago. Não vencem. Valem XP, mas não contam no ranking nem no baú da sorte.</p></div>` : ''; };
const paidMsg = async () => { toast('Seu pagamento foi confirmado. As rodadas já estão com você.'); await getHome(); if (K.cur() === 'jogo') drawHome(); };
const mark = v => { try { if (v === undefined) return localStorage.getItem('m_compra') === K.me().id; if (v) localStorage.setItem('m_compra', K.me().id); else localStorage.removeItem('m_compra'); } catch { /* sem armazenamento */ } return false; };
// Abriu o Mercado Pago e não voltou pelo link: ao entrar no jogo, confere se foi pago.
async function lateBuy() { if (!mark() || !H.shop) return; mark(false); const r = await api('POST', '/pay/check', { product: H.shop.product }); if (r.status === 'paid') await paidMsg(); else if (r.status === 'waiting') mark(true); }
async function buy() { const r = await api('POST', '/pay/start', { product: H.shop.product }); if (r.paid) { close(); await paidMsg(); return; } mark(true); toast('Abrindo o Mercado Pago…'); location.href = r.url; }
// Acabaram as rodadas: o que ainda dá para fazer hoje
async function doneSheet() {
  await getHome(); const w = wal(), m = mine(H)[0]; if (!w) return; if (w.left > 0) { close(); return; }
  sheet(`<h3>Suas rodadas de hoje acabaram</h3><p>Amanhã você tem mais ${pl(w.next, 'rodada grátis', 'rodadas grátis')}. Duelo não gasta rodada:</p>
    ${w.chests.length ? chestB(w.chests[0], w.chests.length) : ''}${m ? duelH(m) : ''}${w.fichas ? `<button class="btn w" data-j="duel">${ic('swords', 20)}Desafiar colega</button><p class="jg-nt">Você tem ${pl(w.fichas, 'ficha', 'fichas')} de desafio.</p>` : m ? '' : '<p class="mut">Você está sem fichas para desafiar, mas pode aceitar o duelo de um colega.</p>'}${buyH()}<button class="btn gh w" data-j="stay">Entendi</button>`, m || w.chests.length ? '.jg-cx,.jg-row' : '.btn');
}
const spent = e => /rodadas de hoje acabaram/.test(e && e.message);
// Começa uma rodada; se não houver mais nenhuma, explica em vez de só dar erro
const begin = async fn => { try { await start(await fn()); } catch (e) { if (spent(e)) await doneSheet(); else throw e; } };
// A próxima rodada sai das extras: a meta e o prêmio aparecem antes de começar
const extraH = () => { const w = wal(); return !w || w.free || !w.left ? '' : `<p class="jg-xt">${ic('star', 18)}<span>Rodada extra${w.goal ? `: acerte 80% ou mais e ganhe ${META}.` : '.'}${w.bonus ? '' : ' Vale XP, mas não conta no ranking.'}</span></p>`; };

// Sair do ranking
async function visSheet() {
  await getHome(); if (H.hidden) { sheet(`<h3>Você está fora do ranking</h3><p>Ao voltar, a pontuação desta semana já conta, e você concorre de novo às ligas e ao baú da sorte.</p><button class="btn w" data-j="visOn">Voltar ao ranking</button><button class="btn gh w" data-j="stay">Continuar fora</button>`, '.btn'); return; }
  const me = H.rank.find(r => r.me);
  sheet(`<h3>Aparecer no ranking</h3>${me ? `<p>Você está em <b>${me.pos}º</b> esta semana.</p>` : ''}<p>Se sair, você fica sem:</p><div class="jg-hw"><div>${ic('trophy', 22)}<span><b>Pódio da semana</b></span></div><div>${ic('shield', 22)}<span><b>Subir de liga</b></span></div><div>${chestI(24)}<span><b>Baú da sorte</b></span></div></div><p class="jg-nt">Pontos, nível, medalhas e dias seguidos continuam, e só você vê. No duelo o colega ainda vê o seu nome. Dá para voltar quando quiser.</p><button class="btn w" data-j="stay">Continuar no ranking</button><button class="btn gh w" data-j="visOff">Sair do ranking</button>`, '.btn');
}
async function setVis(on) {
  await api('POST', '/game/visible', { on }); close(); toast(on ? 'Você voltou ao ranking' : 'Você saiu do ranking');
  if (K.cur() === 'partida') { const e = document.querySelector('.jg-end .jg-wd'); if (e) e.remove(); H = null; return; }
  await getHome(); if (K.cur() === 'jogo') drawHome();
}

// ---------- Abrir o baú ----------
// O banco sorteia e guarda o prêmio; a roleta só mostra, com fatias do tamanho da chance de cada um.
let CH = null;
const WC = ['#2456d6', '#c2156b', '#b54700', '#0b756f', '#5b21d6'];
function wheelH(pz) {
  let a = 0; const tot = pz.reduce((x, p) => x + p[1], 0), sl = pz.map(([k, p], i) => { const o = { k, i, a, m: (a + p / tot / 2) * 360, w: p / tot }; a += p / tot; return o; });
  return [sl, `<div class="jg-whl"><div class="jg-wh" style="background:conic-gradient(${sl.map(o => `${WC[o.i % 5]} ${o.a * 360}deg ${(o.a + o.w) * 360}deg`).join(',')})">${sl.map(o => `<span style="transform:rotate(${o.m}deg)">${PZ[o.k][1]()}</span>`).join('')}</div><i class="pin"></i><i class="hub"></i></div>`];
}
const prizeT = z => [z.rounds && pl(z.rounds, 'rodada extra', 'rodadas extras'), z.fichas && pl(z.fichas, 'ficha de desafio', 'fichas de desafio'), z.lives && '1 vida extra no Desafio Mestre', z.skin && `Tema ${(SK.find(x => x[0] === z.skin) || [])[1]}`, z.xp && `${z.xp} XP`].filter(Boolean);
const prizeN = z => (z.k === 'tema' && !z.skin ? 'Você já tem todos os temas, então virou rodada.' : z.k === 'vida' && !z.lives ? 'Você já tem 2 vidas guardadas, então virou rodada.' : (z.k === 'ficha' || z.k === 'meta') && !z.fichas ? 'Suas fichas estão no máximo, então vieram XP.' : z.skin ? 'Escolha em Meus prêmios.' : 'Já está guardado para você.');
function chestOff() { if (!CH) return; CH.el.remove(); CH = null; if (K.cur() === 'jogo' && H) drawHome(); }
async function openChest(id, kind) {
  if (CH) return; close(); const el = document.createElement('div'), me = CH = { el, id, skip: false }; el.className = 'jg-op'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', 'Abrindo o baú');
  el.innerHTML = `<div class="jg-opi"><div class="jg-glw">${chestI(170, 'shk')}</div></div><div class="jg-fx" aria-hidden="true"></div>`; document.body.append(el); el.tabIndex = -1; el.focus({ preventScroll: true }); shake([30, 60, 30, 60, 30]); beep('shake');
  const nap = async ms => { const t = Date.now() + ms; while (CH === me && !me.skip && Date.now() < t) await wait(40); };
  try {
    const [d] = await Promise.all([api('POST', '/game/chest/' + id), calm() ? 0 : nap(900)]); if (CH !== me) return;
    const box = el.querySelector('.jg-opi');
    if (H) H.wallet = d.wallet; if (P && P.s) { P.s.chest_id = null; P.s.wallet = d.wallet; }
    const fx = calm() || me.skip;
    if (!fx) { box.querySelector('.jg-glw').classList.add('open'); beep('open'); await nap(750); if (CH !== me) return; }
    if (!fx && !me.skip && d.kind === 'lucky') {
      const [sl, h] = wheelH(d.wallet.prizes), o = sl.find(x => x.k === d.prize.k); box.innerHTML = `<h2>Baú da sorte</h2>${h}`;
      const w = box.querySelector('.jg-wh'), to = 360 * 5 - o.m + (Math.random() - .5) * o.w * 180; void w.offsetWidth; w.style.transition = 'transform 3s cubic-bezier(.12,.7,.15,1)'; w.style.transform = `rotate(${to}deg)`; beep('spin'); await nap(3250); if (CH !== me) return;
    }
    const z = d.prize, big = z.skin ? `<i class="jg-pi sk-${z.skin}">${ic('star', 44)}</i>` : `<i class="jg-pi">${(PZ[z.k] ? (z.rounds ? PZ.rodada : PZ[z.k])[1]() : ic('trophy', 24)).replace(/(width|height)="\d+"/g, '$1="48"')}</i>`;
    box.innerHTML = `<div class="jg-card c jg-won">${big}<small>Você ganhou</small><h2>${prizeT(z).join(' e ')}</h2><p class="mut">${prizeN(z)}</p>${z.skin ? `<button class="btn w" data-j="skin" data-k="${z.skin}">Usar agora</button>` : ''}<button class="btn ${z.skin ? 'gh ' : ''}w" data-j="chX">Continuar</button></div>`;
    el.setAttribute('aria-label', 'Você ganhou ' + prizeT(z).join(' e ')); me.done = true; box.querySelector('.btn').focus({ preventScroll: true }); beep('win'); shake([40, 40, 80]); confetti(70, el.querySelector('.jg-fx'));
    const b = document.querySelector('.jg-end .jg-cx'); if (b) b.outerHTML = `<p class="jg-nt">Baú aberto: ${prizeT(z).join(' e ')}.</p>`; const l = $('#jgLf'); if (l) l.textContent = leftN(d.wallet);
  } catch (e) { if (CH === me) { chestOff(); fail(e); } } // o baú continua guardado
}
addEventListener('hashchange', chestOff);

// ---------- Desafio Mestre e regras ----------
const hearts = (n, gone, max = 3) => `<span class="jg-hs" role="img" aria-label="${n} de ${max} vidas">${Array.from({ length: max }, (x, i) => i).map(i => `<i class="${i < n ? '' : gone && i === n ? 'off now' : 'off'}">${shp(0, 20)}</i>`).join('')}</span>`;
const tries = n => (n > 1 ? `Restam ${n} tentativas hoje` : n ? 'Resta 1 tentativa hoje' : 'Amanhã tem mais');
const mLeft = () => { const w = wal(); return w ? Math.min(H.master.left, w.left) : H.master.left; }; // cada tentativa gasta uma rodada
const mLives = () => (wal() && wal().lives ? 4 : 3);
function masterH(s) {
  const m = H.master; if (!m) return '';
  if (s.level < m.level) { const at = 50 * m.level * (m.level - 1); return `<div class="jg-ms lk"><i>${ic('lock', 26)}</i><span><b>Desafio Mestre</b><small>Abre no nível ${m.level}. Faltam ${num(at - s.xp)} XP</small>${barH(s.xp, at)}</span></div>`; }
  return `<button class="jg-ms" data-j="master"><i>${shp(3, 30)}</i><span><b>Desafio Mestre</b><small>${s.master ? `Melhor marca: ${s.master} ${s.master === 1 ? 'acerto' : 'acertos'}` : 'Até onde você chega?'}</small><small>${tries(mLeft())}</small></span>${hearts(mLives(), false, mLives())}</button>`;
}
async function masterSheet() {
  await getHome(); const m = H.master, b = H.me.master, w = wal(), l = mLives(); if (m.left && noLeft()) return doneSheet();
  sheet(`<div class="jg-mt">${shp(3, 40)}<h3>Desafio Mestre</h3>${hearts(l, false, l)}</div><p>Todas as matérias: 5 perguntas médias e depois só difíceis. Cada acerto seguido aumenta o multiplicador, até x3. Vale até 500 XP. Com 15 acertos, você ganha a coroa de Mestre no ranking da semana. No ${l > 3 ? 'quarto' : 'terceiro'} erro, acaba.${l > 3 ? ' Sua vida extra entra agora.' : ''}</p><p><b>Sem pesquisar:</b> sair do jogo ou abrir a busca do Google com a pergunta na tela custa a pergunta e 1 vida. Atender uma ligação também conta.</p>${b ? `<p class="mut">Sua melhor marca: ${b} ${b === 1 ? 'acerto' : 'acertos'}.</p>` : ''}<p class="mut">${m.left ? `${tries(mLeft())}. Cada uma gasta 1 rodada${w && !w.free ? ' extra' : ''}.` : 'Você já fez as 3 tentativas de hoje. Amanhã tem mais.'}</p>${m.left ? '<button class="btn w jg-gd" data-j="masterGo">Começar</button>' : '<button class="btn gh w" data-j="stay">Entendi</button>'}`, '.btn');
}
const HOW = [['timer', 'Pontos e níveis', 'Rapidez e acertos seguidos valem mais. Os pontos viram XP, e no nível 4 abre o Desafio Mestre.'],
  ['play', 'Rodadas', 'São 3 grátis por dia, 2 no nível 4 e 1 do 5 em diante. Baús dão extras.'], ['swords', 'Fichas', 'Desafiar gasta 1. Terminar uma rodada ou duelo dá 1, e vencer dá mais 1.'],
  ['trophy', 'Ranking', 'Os 3 primeiros da liga sobem na segunda. No ranking, você concorre ao baú da sorte.'], ['refresh', 'Perguntas novas', 'A que você já viu descansa 30 dias. São até 100 por dia.']];
const howSheet = () => sheet(`<h3>Como funciona</h3><div class="jg-hw">${HOW.map(([i, t, x]) => `<div>${ic(i, 22)}<span><b>${t}</b><small>${x}</small></span></div>`).join('')}</div><button class="btn w" data-j="stay">Entendi</button>`, '.btn');

// ---------- Escolher tema e adversário ----------
const LVQ = { facil: ['fácil', 'fáceis'], media: ['média', 'médias'], dificil: ['difícil', 'difíceis'] };
// O que muda em cada nível. Os segundos são a mediana do banco: cada pergunta tem o tempo dela (_game_secs), que chega junto com ela.
const RL = { '': 'difíceis valem x2', facil: 'cerca de 20 s cada', media: 'cerca de 19 s cada · pontos x1,5', dificil: 'cerca de 17 s cada · pontos x2' };
const rule = n => `${n} perguntas · ${RL[lv]}`;
const plan = t => (t.plan && t.plan[lv]) || { n: Math.min(10, t.n), same: 10 }; // o banco diz como fica a rodada para esta pessoa: n, same (do nível) e rep (repete)
const howMany = t => { const p = plan(t); return p.n < 5 ? 'poucas perguntas neste nível' : p.rep ? `${p.n} perguntas, algumas repetidas` : `${p.n} perguntas${lv && p.same < p.n ? `, ${p.same || 'nenhuma'} ${LVQ[lv][p.same < 2 ? 0 : 1]}` : ''}`; };
const thB = (t, i) => `<button class="jg-th c${i % 4}" data-j="theme" data-k="${esc(t.k)}" ${plan(t).n < 5 ? 'disabled' : ''}>${shp(i, 22)}<span><b>${esc(t.name)}</b><small>${howMany(t)}</small></span></button>`;
const LVS = [['', 'Todos'], ['facil', 'Fácil'], ['media', 'Médio'], ['dificil', 'Difícil']];
let th = '', lv = '', uReq = 0, uT = 0; // tema e nível ficam lembrados enquanto o app está aberto
const themes = async () => { if (!H) await getHome(); return H ? H.themes : []; };
const lvH = () => LVS.map(([k, n]) => `<button class="${k === lv ? 'on' : ''}" data-j="lv" data-k="${k}" aria-pressed="${k === lv}">${n}</button>`).join('');
const soloH = l => {
  const fs = l.filter(isFase), rest = l.filter(t => t.k && !isFase(t));
  return `<h3>Jogar sozinho</h3><p class="jg-lb" id="jgLvL">Nível</p><div class="jg-ch four" role="group" aria-labelledby="jgLvL">${lvH()}</div><p class="jg-nt">${rule(plan(l[0]).n)}${plan(l[0]).n > 10 ? '. Rodada cheia em Tudo misturado; uma matéria só tem até 10.' : ''}</p>${extraH()}${l[0].k ? '' : `<button class="jg-th c0 all" data-j="theme" data-k="">${shp(3, 26)}<span><b>Tudo misturado</b><small>${howMany(l[0])}</small></span>${ic('play', 22)}</button>`}
    ${fs.length ? `<p class="jg-lb">Por fase do curso</p><div class="jg-fs">${fs.map(t => `<button data-j="theme" data-k="${esc(t.k)}" ${plan(t).n < 5 ? 'disabled' : ''}><b>${esc(t.name)}</b><span>${FASE[t.k]}</span><small>${howMany(t)}</small></button>`).join('')}</div>` : ''}
    <p class="jg-lb">Por matéria</p><div class="jg-ths">${rest.map((t, i) => thB(t, i)).join('')}</div>`;
};
async function soloSheet() { if (!H) await getHome(); if (noLeft()) return doneSheet(); const l = await themes(); if (!l.length) { toast('As perguntas do jogo ainda não foram carregadas.'); return; } sheet(soloH(l), '.jg-th.all'); }
const duelNote = () => { const e = $('#jgLvN'), t = H && H.themes.find(x => x.k === th), p = t && plan(t); if (e && p) e.textContent = p.n < 5 ? 'Este tema tem poucas perguntas neste nível. Escolha outro.' : `${p.n > 10 ? 'Até ' : ''}${rule(p.n)}${p.rep ? '. Você já viu quase tudo deste tema: algumas vão repetir.' : lv && p.same < p.n ? `. Só ${p.same} ${p.same === 1 ? 'é' : 'são'} do nível.` : ''}`; };
async function duelSheet() {
  if (!H || (wal() && !wal().fichas)) await getHome();
  const l = await themes(); if (!l.length) { toast('As perguntas do jogo ainda não foram carregadas.'); return; }
  if (!l.some(t => t.k === th)) th = l[0].k;
  const op = t => `<option value="${esc(t.k)}" ${t.k === th ? 'selected' : ''}>${esc(t.name)}</option>`;
  const w = wal(); if (w && !w.fichas) { const m = mine(H)[0]; sheet(`<h3>Você está sem fichas</h3><p>Cada desafio gasta 1 ficha. Termine uma rodada para ganhar outra.</p>${m ? duelH(m) : ''}${w.left ? '<button class="btn w" data-j="solo">Jogar sozinho</button>' : '<p class="mut">Amanhã você começa o dia com 1 ficha.</p>'}<button class="btn gh w" data-j="stay">Entendi</button>`, '.btn'); return; }
  sheet(`<h3>Desafiar colega</h3><div class="jg-f"><label>Tema<select id="jgTh">${l.filter(t => !t.k).map(op).join('')}<optgroup label="Por fase do curso">${l.filter(isFase).map(op).join('')}</optgroup><optgroup label="Por matéria">${l.filter(t => t.k && !isFase(t)).map(op).join('')}</optgroup></select></label><label>Nível<select id="jgLv">${LVS.map(([k, n]) => `<option value="${k}" ${k === lv ? 'selected' : ''}>${n}</option>`).join('')}</select></label></div><p class="jg-nt" id="jgLvN"></p>${w ? `<p class="jg-xt">${ic('swords', 18)}<span>Você tem <b>${pl(w.fichas, 'ficha', 'fichas')}</b>. Desafiar gasta 1; terminar uma rodada dá outra.</span></p>` : ''}<label class="srch jg-s">${ic('search')}<input type="search" id="jgU" placeholder="Buscar estudante" aria-label="Buscar estudante" autocomplete="off"></label><div id="jgUL"></div>`, '#jgTh');
  duelNote(); users('');
}
async function users(q) {
  const n = ++uReq, L = $('#jgUL'); if (!L) return; if (!L.firstElementChild) L.innerHTML = skel('row', 3);
  try {
    let l = [], t = '';
    if (q) l = (await api('GET', '/users?q=' + encodeURIComponent(q))).users;
    else {
      const [a, b] = await Promise.all(['online', 'recent'].map(f => api('GET', '/users?filter=' + f)));
      l = [...a.users, ...b.users]; if (a.users.some(u => !u.me)) t = 'Quem está online joga na hora. Os outros têm 48 h.';
      if (!l.some(u => !u.me)) l = (await api('GET', '/users')).users;
    }
    if (n !== uReq || !L.isConnected) return; l = l.filter(u => !u.me && u.id !== K.me().id).slice(0, 30);
    L.innerHTML = l.length ? (t ? `<p class="jg-nt">${t}</p>` : '') + l.map(u => `<button class="jg-row" data-j="vs" data-id="${esc(u.id)}">${av(u, 40)}<span><b>${esc(u.name)}</b><small>${u.presence && u.presence.state === 'online' ? '<i class="jg-on"></i>Online agora' : esc(u.faculty || '@' + u.username)}</small></span>${ic('swords', 20)}</button>`).join('') : empty('Ninguém encontrado', 'Confira o nome e tente de novo.', 'users');
  } catch (e) { if (n === uReq && L.isConnected) L.innerHTML = `<p class="jg-nt">${esc(e.message)}</p>`; }
}
const start = async s => { close(); H = null; if (K.cur() === 'partida') go('jogo/' + s.id, true); else go('jogo/' + s.id); };

// ---------- Partida ----------
let P = null, tok = 0, leaving = false;
const alive = t => P && P.t === t && K.cur() === 'partida';
const box = () => $('#jgP');
const say = t => { $('#jgLive').textContent = t; };
const midGame = () => !!P && ['count', 'ask', 'q', 'res'].includes(P.ph) && !(P.ph === 'res' && P.s.done);
window.M_PLAYING = () => !!P && P.ph !== 'end' && P.ph !== 'off'; // atualizar.js não recarrega a página
// Avisa o banco que a pessoa saiu da tela: sem isso o duelo poderia começar sem ela, e o aviso do resultado não viria.
const gone = () => { if (P && P.s && P.s.kind === 'duel' && P.ph !== 'off') api('POST', `/game/${P.id}/leave`).catch(() => {}); };
function stop(keep) {
  if (!P) return; if (!keep) gone(); clearInterval(P.tick); calmDown(); clearTimeout(P.pk); clearTimeout(P.auto); clearInterval(P.autoI); P = null; tok++; H = null; $('#s-partida').classList.remove('mst'); $('#s-partida').dataset.h = 0; $('#jgFx').innerHTML = ''; say(''); box().innerHTML = '';
}
// Pressionou voltar (ou mudou o endereço) no meio da partida: true = app.js devolve o endereço da partida e ela continua na tela.
function hold(h, prev) {
  if (leaving || !midGame() || h === prev || !/^#jogo\/\d/.test(prev || '')) return false;
  quitSheet(); return true;
}
const quitSheet = () => sheet(`<h3>Sair da partida?</h3><p class="mut">${P.s.level === 'mestre' ? 'A tentativa termina aqui e não dá XP.' : P.s.kind !== 'duel' ? 'A rodada termina aqui e os pontos dela não contam.' : P.rv && !P.rv.started ? 'Se você sair agora, o duelo é cancelado.' : 'Se você sair agora, perde o duelo.'} O tempo continua correndo.</p><button class="btn w" data-j="stay">Continuar jogando</button><button class="btn gh w" data-j="quit">Sair</button>`, '.btn');
const noNet = e => !e.code && (!e.status || /conexão|internet/i.test(e.message));
async function quit() {
  const id = P.id; close();
  try { await api('POST', `/game/${id}/quit`); } catch (e) { if (!noNet(e)) { fail(e); return; } toast('Você saiu sem conexão. A partida termina sozinha quando o prazo acabar.'); } // sem internet também dá para sair
  leaving = true; stop(); leave(); setTimeout(() => { leaving = false; }, 400);
}
const leave = () => (K.prev() === '#jogo' ? back('jogo') : go('jogo', true)); // quem veio do sino ou do convite também cai no início do jogo

async function play(id) {
  if (P && P.id === id) return; // mesma partida já na tela
  stop(); const t = ++tok; P = { id, t, ph: 'load', s: null, rv: null, ghost: 0 }; box().innerHTML = '<span class="ldr" aria-label="Carregando"></span>';
  try { const s = await api('GET', '/game/' + id); if (alive(t)) step(s); } catch (e) { if (alive(t)) { P.ph = 'off'; box().innerHTML = topH() + `<div class="jg-card c">${errH(e).replace('data-a="retry"', 'data-j="reload"')}</div>`; } }
}
const heat = s => (s.level === 'mestre' && !s.done && s.combo > 1 ? Math.min(s.combo, 5) : 0), xf = x => 'x' + String(x).replace('.', ','); // chama da sequência: 0 apagada, 2 a 5
const cbT = s => (s.combo < 2 ? '' : s.streak ? xf(s.streak) : s.combo + ' seguidas');
const topH = (mid = '') => `<div class="jg-top"><button class="ib" data-j="leave" aria-label="Sair">${ic('x')}</button>${mid || '<span></span>'}<button class="ib" data-j="som"></button></div>`;
function put(h, keep) { if (!keep) box().className = 'jg-in'; box().innerHTML = h; somB(); $('#s-partida').scrollTop = 0; }
function merge(s) { P.s = s; const sc = $('#s-partida'), mst = s.level === 'mestre'; sc.classList.toggle('mst', mst); SK.forEach(([k]) => k && sc.classList.toggle('sk-' + k, !mst && s.skin === k)); sc.dataset.h = heat(s); if (s.rival) P.rv = s.rival; if (s.imgs) s.imgs.forEach(x => { if (!P['i' + x]) { P['i' + x] = new Image(); P['i' + x].src = x; } }); }
function step(s) {
  merge(s); clearInterval(P.tick); clearTimeout(P.auto); clearInterval(P.autoI);
  if (s.kind === 'duel') peekOn();
  if (s.done) return end();
  if (!s.started) return lobby();
  if (s.starts_in > 0) return count(s.starts_in);
  ask(s.pos);
}

// Adversário: consulta leve a cada segundo, só com o duelo na tela e o app aberto.
// Esperando há muito tempo, consulta mais devagar (na sala de espera, sempre em menos de 7 s: é isso que diz "está esperando agora").
const peekMs = () => {
  if (P.ph !== P.wph) { P.wph = P.ph; P.wt = Date.now(); }
  const w = Date.now() - P.wt, done = P.ph === 'end' && P.s.status === 'done';
  return done ? 2500 : P.ph !== 'lobby' && P.ph !== 'end' || w < 60000 ? 1000 : w < 300000 ? 3000 : P.ph === 'lobby' ? 5000 : 10000;
};
async function peek() {
  const t = P.t; clearTimeout(P.pk);
  if (!document.hidden) { try { const d = await api('GET', `/game/${P.id}/peek`); if (alive(t)) onPeek(d); } catch { /* tenta de novo */ } }
  if (alive(t) && P.pk !== 0) { clearTimeout(P.pk); P.pk = setTimeout(peek, peekMs()); }
}
function peekOn() { if (P.pk) return; P.pn = 0; P.pk = setTimeout(peek, 700); }
// Enquanto a pergunta está na tela: sem menu de toque longo, sem copiar, e ela some se o app perder o foco. O tempo
// continua correndo e a pergunta volta sozinha. Isto só dificulta: site nenhum consegue impedir print ou busca pela tela.
const veil = on => { if (on && (!P || P.ph !== 'q')) return; $('#s-partida').classList.toggle('veil', on); };
addEventListener('blur', () => veil(true)); addEventListener('focus', () => veil(document.hidden));
document.addEventListener('visibilitychange', () => veil(document.hidden));
for (const n of ['contextmenu', 'copy', 'cut', 'dragstart', 'selectstart']) document.addEventListener(n, e => { if (P && P.ph === 'q' && e.target.nodeType && $('#s-partida').contains(e.target)) e.preventDefault(); });
addEventListener('keyup', e => { if (e.key === 'PrintScreen' && P && P.ph === 'q') { veil(true); setTimeout(() => veil(!document.hasFocus()), 1500); } });
// Sair do app (ou trocar de aba) por 2 segundos ou mais com a pergunta na tela: na 1ª vez avisa, na 2ª a pergunta é perdida.
// No Desafio Mestre perde já na 1ª (e com ela uma vida), e conta também o app sem foco com algo por cima, como a busca do Google na tela.
// Guardado também no aparelho, para fechar e abrir o app não escapar. Outro aparelho ao lado não dá para perceber.
const AWAY = 2000, outK = v => { try { if (v === undefined) return JSON.parse(sessionStorage.getItem('m_fora') || 'null'); if (v) sessionStorage.setItem('m_fora', JSON.stringify(v)); else sessionStorage.removeItem('m_fora'); } catch { /* sem armazenamento */ } return null; };
const isM = () => !!P && !!P.s && P.s.level === 'mestre';
const outOf = () => { const o = outK(); if (P && P.ph === 'q' && P.pick === null && !(o && o.id === P.id && o.pos === P.s.q.pos)) outK({ id: P.id, pos: P.s.q.pos, at: Date.now() }); };
document.addEventListener('visibilitychange', () => { if (document.hidden) outOf(); else backIn(); });
addEventListener('blur', () => { if (isM()) outOf(); }); addEventListener('focus', () => { if (isM()) backIn(); });
async function backIn() {
  const o = outK(); if (!o || !P || P.id !== o.id || !P.s || document.hidden) return; outK(null); if (Date.now() - o.at < AWAY) return;
  const t = P.t, seen = P.s.away || 0, lose = (seen > 0 || isM()) && P.ph === 'q' && P.pick === null && P.s.q.pos === o.pos;
  if (lose) { P.pick = -1; clearInterval(P.tick); calmDown(); document.querySelectorAll('.jg-o').forEach(b => { b.setAttribute('aria-disabled', 'true'); b.classList.add('dim'); }); }
  const s = await sure(t, () => api('POST', `/game/${P.id}/away`, { pos: o.pos, seen })); if (!s || !alive(t)) return; P.s.away = s.away;
  if (lose) { if (!s.res) return step(s); P.fora = true; result(s); return; }
  if (s.away === 1 && !isM()) { toast('Você saiu do jogo. Se sair de novo, perde a pergunta.'); say('Você saiu do jogo. Se sair de novo, perde a pergunta.'); }
}
document.addEventListener('visibilitychange', () => { if (!P || !P.pk) return; if (document.hidden) gone(); else peek(); });
function onPeek(d) {
  const old = P.rv; P.rv = d.rival;
  if (P.ph === 'lobby') { if (d.started) { reload(); return; } if (d.status !== P.s.status || old.started !== d.rival.started || old.done !== d.rival.done || old.here !== d.rival.here) { P.s.status = d.status; lobby(); } return; }
  if (P.ph === 'end') { if (d.status !== P.s.status) { reload(); return; } if (P.s.status !== 'done') paintWait(); else { if ((d.rematch || null) !== (P.rem || null)) { P.rem = d.rematch || null; paintRem(); } if (++P.pn > 120) { clearTimeout(P.pk); P.pk = 0; } } return; }
  paintRival();
}
// O outro pediu revanche (ou desistiu dela): muda o botão e mostra ou tira a faixa no alto, porque o botão pode estar fora da tela.
// Pedir revanche gasta ficha; aceitar a do outro, não.
const remN = () => { const w = P.s.wallet; return P.rem || !w ? '' : w.fichas ? `Pedir revanche gasta 1 ficha. Você tem ${w.fichas}.` : 'Você está sem fichas para pedir revanche. Jogue uma rodada e ganhe 1.'; };
const remH = () => ic('swords', 20) + (P.rem ? `Aceitar revanche de ${esc(first(P.rv.user.name))}` : 'Revanche');
function paintRem() {
  const b = $('#jgRm'), n = first(P.rv.user.name); if (b) { b.innerHTML = remH(); b.classList.toggle('jg-pulse', !!P.rem); $('#jgRn').textContent = remN(); }
  if (P.rem) { say(`${n} quer revanche`); banner({ id: P.rem, name: P.rv.user.name, avatar: P.rv.user.avatar, uid: P.rv.user.id }, 'quer revanche'); } else if (invId) invOff();
}
async function reload() { const t = P.t; try { const s = await api('GET', '/game/' + P.id); if (alive(t)) step(s); } catch (e) { fail(e); } }

function lobby() {
  const s = P.s, r = P.rv, n = esc(first(r.user.name)), me = K.me(); P.ph = 'lobby';
  const ov = { declined: s.owner ? [`${n} não quis o duelo desta vez`, 'Que tal chamar outra pessoa?'] : ['Desafio recusado', ''], cancelled: s.owner && r.quit ? [`${n} saiu do duelo`, 'Ninguém perde pontos. Desafie de novo quando quiser.'] : ['Este duelo foi cancelado', ''], expired: ['O prazo deste duelo acabou', 'Desafie de novo quando quiser.'] }[s.status];
  if (ov) { P.ph = 'off'; clearTimeout(P.pk); P.pk = 0; }
  const vs = `<div class="jg-vs"><span>${av(me, 92)}<b>Você</b></span><i aria-hidden="true">VS</i><span class="${r.here || r.started ? '' : 'dim'}">${av(r.user, 92)}<b>${n}</b></span></div>`;
  let t, x, b;
  if (ov) { [t, x] = ov; b = '<button class="btn w" data-j="leave">Voltar ao jogo</button>'; }
  else if (!s.owner) { t = s.again ? `${n} quer revanche!` : `${n} desafiou você!`; x = r.done ? `${n} já jogou. Agora é a sua vez.` : r.started ? `${n} já começou. Entre agora!` : r.here ? `${n} está esperando: os dois começam juntos.` : `Jogue agora e ${n} joga depois.`; b = `<button class="btn w" data-j="goR">Aceitar e jogar</button><button class="btn gh w" data-j="no">Agora não</button>`; }
  else if (r.started) { t = r.done ? `${n} já jogou!` : `${n} já está jogando!`; x = 'Falta a sua parte.'; b = '<button class="btn w" data-j="goR">Jogar agora</button>'; }
  else { t = `Esperando ${n}…`; x = `Quando ${n} aceitar, os dois começam juntos. Sem esperar, você joga primeiro e ${n} tem 48\u00a0h para responder.`; b = '<button class="btn gh w" data-j="no">Cancelar desafio</button><button class="jg-lk" data-j="goR">Começar sem esperar</button>'; }
  if (!ov && s.full) { x = `Você já viu ${s.full} perguntas hoje. Este duelo espera você até amanhã.`; b = `<button class="btn w" data-j="leave">Voltar ao jogo</button>${r.started ? '' : `<button class="btn gh w" data-j="no">${s.owner ? 'Cancelar desafio' : 'Agora não'}</button>`}`; }
  const had = box().contains(document.activeElement) && document.activeElement.dataset.j;
  put(`${topH()}<div class="jg-mid">${vs}<div class="jg-card c"><h2>${t}</h2><p class="jg-tg">${esc(s.theme_name)} · ${s.n} perguntas</p>${x ? `<p>${x}</p>` : ''}${ov ? '' : s.repeats ? '<p class="jg-nt">Vocês já viram quase tudo deste tema: algumas vão repetir.</p>' : s.mixed ? '<p class="jg-nt">Inclui perguntas de outros níveis, porque o tema tem poucas do nível escolhido.</p>' : ''}${s.owner && !r.started && !ov ? '<span class="jg-dots" aria-hidden="true"><i></i><i></i><i></i></span>' : ''}${b}</div></div>`);
  if (had) { const f = box().querySelector(`[data-j="${had}"]`); if (f) f.focus(); } say(box().querySelector('.jg-card h2').textContent);
}

function count(ms) {
  P.ph = 'count'; const t = P.t, at = Date.now() + ms; let last = '';
  put(`${topH()}<div class="jg-mid"><p class="jg-tg w">${esc(P.s.theme_name)}</p><div class="jg-n" id="jgN" aria-hidden="true"></div>${P.rv ? `<p class="jg-tg w">Você x ${esc(first(P.rv.user.name))}</p>` : P.s.level === 'mestre' ? `<p class="jg-tg w">${hearts(P.s.lives, false, P.s.lives_max || 3)}</p>` : `<p class="jg-tg w">${P.s.n} perguntas</p>`}${P.s.repeats ? '<p class="jg-tg w">Você já viu quase tudo deste tema: algumas vão repetir.</p>' : ''}${P.s.goal ? `<p class="jg-tg w">Meta: acerte ${P.s.goal} de ${P.s.n} e ganhe ${META}.</p>` : ''}<p class="jg-tg w jg-st">${isM() ? 'Fique no jogo: se sair ou abrir a busca do Google com a pergunta na tela, você perde a pergunta e 1 vida.' : 'Fique no app: na 2ª vez que sair com a pergunta na tela, você perde ela.'}</p></div>`); say(`Prepare-se. A partida vai começar. ${isM() ? 'Fique no jogo: quem sai ou abre outra coisa durante a pergunta perde a pergunta e uma vida.' : 'Fique no app: quem sai durante a pergunta recebe um aviso e, na segunda vez, perde a pergunta.'}`);
  const f = () => {
    if (!alive(t)) return; const l = at - Date.now(), v = l > 3000 ? 'Prepare-se' : l > 0 ? String(Math.ceil(l / 1000)) : 'Já!';
    if (v !== last) { last = v; const e = $('#jgN'); e.innerHTML = `<b class="${v.length > 3 ? 'sm' : ''}">${v}</b>`; if (v.length < 2) { beep('tick'); shake(15); } }
    if (l <= 0) { clearInterval(P.tick); beep('go'); ask(P.s.pos); }
  };
  f(); P.tick = setInterval(f, 100);
}

// Pede ao banco até conseguir: repetir não muda o resultado, então internet ruim não estraga a partida.
async function sure(t, fn) {
  for (let k = 0, odd = 0; ; k++) {
    try { return await fn(); } catch (e) {
      if (!alive(t)) return null;
      // Recusa do próprio jogo (P0001) ou conta desconectada: mostra. Outro erro do servidor (fila, deadlock) costuma passar: tenta mais algumas vezes.
      if (!noNet(e) && (e.code === 'P0001' || e.status === 401 || ++odd > 6)) { P.ph = 'off'; put(`${topH()}<div class="jg-mid"><div class="jg-card c"><h2>Não deu para continuar</h2><p>${odd ? 'O servidor não respondeu direito. Sua partida está guardada.' : esc(e.message)}</p><button class="btn w" data-j="reload">Tentar de novo</button></div></div>`); return null; }
      const n = $('#jgNet'); if (n) n.hidden = false; await Promise.race([wait(Math.min(1500 + k * 500, 4000)), new Promise(r => addEventListener('online', r, { once: true }))]); if (!alive(t)) return null;
    }
  }
}
async function ask(pos) {
  P.ph = 'ask'; const t = P.t; const ex = $('#jgEx');
  if (ex) { ex.querySelector('.btn').classList.add('busy'); ex.insertAdjacentHTML('beforeend', '<small id="jgNet" hidden>Sem conexão. Tentando de novo…</small>'); } else put(`${hud()}<div class="jg-mid"><span class="ldr" aria-label="Carregando"></span><p id="jgNet" class="jg-tg w" hidden>Sem conexão. Tentando de novo…</p></div>`, true);
  const s = await sure(t, () => api('POST', `/game/${P.id}/next`, { pos })); if (!s || !alive(t)) return;
  if (s.done || !s.started) return step(s);
  if (s.starts_in > 0 && !s.q) return step(s);
  merge(s); if (s.q) return question(s); // a conta de perguntas pode ter andado se o tempo acabou com o app fechado
  if (s.pos !== pos) return ask(s.pos);
  await wait(400); if (alive(t)) ask(s.pos);
}
const hud = () => { const s = P.s; return `${topH(`<span class="jg-pr"><small id="jgPos">Pergunta ${Math.min(s.pos + (P.ph === 'res' ? 0 : 1), s.n)}${s.level === 'mestre' ? '' : ` de ${s.n}`}</small>${barH(s.pos, s.n)}</span>`)}<div class="jg-sc"><span><small>Seus pontos</small><b id="jgPts">${num(P.show ?? s.points)}</b></span>${s.level === 'mestre' ? `<span id="jgHs">${hearts(s.lives, false, s.lives_max || 3)}</span>` : ''}<span class="jg-cb ${s.combo > 1 ? 'on' : ''}" id="jgCb">${ic('flame', 18)}<b>${cbT(s)}</b></span></div>${P.rv ? `<div class="jg-rv" id="jgRv">${rivalH()}</div>` : ''}`; };
const lost = r => r.started && !r.done && !r.here && P.ph !== 'count'; // caiu a internet ou saiu da tela
const rivalH = () => { const r = P.rv, n = P.s.n; return `${av(r.user, 34)}<div><span><b>${esc(first(r.user.name))}</b><small>${r.done && !r.ghost ? (r.quit ? 'saiu da partida' : 'terminou') : r.ghost ? `${r.answered} de ${n} · já jogou` : r.started ? `${r.answered} de ${n}${lost(r) ? ' · sem sinal' : ''}` : 'joga depois'}</small></span>${barH(r.answered, n, 'rv')}</div><em>${num(r.points)}</em>`; };
function paintRival() { const e = $('#jgRv'); if (!e) return; const b = e.querySelector('.jg-b i'), h = rivalH(); if (e.dataset.h === h) return; const old = b && b.style.transform; e.dataset.h = h; e.innerHTML = h; const nb = e.querySelector('.jg-b i'), to = nb.style.transform; if (old && old !== to) { nb.style.transform = old; void nb.offsetWidth; nb.style.transform = to; e.classList.remove('hop'); void e.offsetWidth; e.classList.add('hop'); } }

// Aperta a tela aos poucos até a pergunta, as alternativas e o relógio caberem sem rolar (celular pequeno, texto longo, foto ou pistas).
function fit(q) {
  const b = box(), sc = $('#s-partida'), steps = ['f1', 'f2', 'f3', 'f4'], over = () => b.offsetHeight > sc.clientHeight;
  b.className = 'jg-in'; if (q.img) b.classList.add('ft'); for (const k of steps) { if (!over()) break; b.classList.add(k); }
}
addEventListener('resize', () => { if (P && P.ph === 'q') fit(P.s.q); });
function question(s) {
  const q = s.q, tot = q.total || 20000, t = P.t, two = q.options.length === 2; P.ph = 'q'; P.pick = null; P.end = Date.now() + q.left; P.show = s.points; P.low = false; veil(document.hidden);
  const clues = q.kind === 'pistas' ? q.text.split('\n').map(x => x.trim()).filter(Boolean) : null;
  put(`${hud()}<div class="jg-q"><div class="jg-t" id="jgT"><b id="jgS">${Math.ceil(q.left / 1000)}</b><span class="jg-b"><i id="jgTb"></i></span></div>
    <div class="jg-card q" id="jgQ" tabindex="-1">${LVQ[q.level] ? `<small class="jg-ql ${q.level}">${LVS.find(x => x[0] === q.level)[1]}${q.x > 1 ? `<b>x${String(q.x).replace('.', ',')}</b>` : ''}</small>` : ''}${clues ? `<small class="jg-k">Quem sou eu?</small><ol class="jg-cl" lang="pt-BR">${clues.map((c, i) => `<li ${i ? 'class="hid"' : ''} data-at="${i * 4000}">${esc(c)}</li>`).join('')}</ol>` : `<h2>${nb(q.text)}</h2>`}${q.img ? `<img src="${esc(q.img)}" alt="Imagem da pergunta" draggable="false">` : ''}<small class="jg-wm" aria-hidden="true">@${esc(K.me().username)}</small></div>
    <div class="jg-os ${two ? 'two' : ''}" role="group" aria-label="Alternativas">${q.options.map((o, i) => `<button class="jg-o c${i % 4}" data-j="opt" data-o="${i}" style="--d:${i * 50}ms"><i>${shp(i)}</i><span>${nb(o)}</span></button>`).join('')}</div><p id="jgNet" class="jg-tg w" hidden>Sem conexão. Enviando de novo…</p></div>`, true); fit(q);
  $('#jgQ').focus({ preventScroll: true }); say(`Pergunta ${q.pos + 1} de ${s.n}.`);
  const f = () => {
    if (!alive(t) || P.ph !== 'q') return; const l = Math.max(0, P.end - Date.now()), n = Math.ceil(l / 1000), sx = $('#jgS');
    $('#jgTb').style.transform = `scaleX(${Math.min(1, l / tot).toFixed(4)})`; if (sx.textContent !== String(n)) { sx.textContent = n; if (n <= 5 && n > 0 && P.pick === null) { beep('hurry', n); if (!P.low) { P.low = true; say('5 segundos'); } } }
    $('#jgT').classList.toggle('low', l <= 5000);
    if (clues) document.querySelectorAll('.jg-cl .hid').forEach(x => { if (tot - l >= +x.dataset.at) { x.classList.remove('hid'); say('Pista: ' + x.textContent); } });
    if (l <= 0 && P.pick === null) answer(null);
  };
  f(); P.tick = setInterval(f, 200); backIn(); // saiu e o app recarregou na volta
}
async function answer(o) {
  if (P.ph !== 'q' || P.pick !== null) return; P.pick = o === null ? -1 : o; const t = P.t, pos = P.s.q.pos; clearInterval(P.tick); calmDown(); if (o !== null) beep('tap');
  document.querySelectorAll('.jg-o').forEach((b, i) => { b.setAttribute('aria-disabled', 'true'); b.classList.toggle('sel', i === o); b.classList.toggle('dim', i !== o); });
  const s = await sure(t, () => api('POST', `/game/${P.id}/answer`, { pos, opt: o })); if (!s || !alive(t)) return;
  if (!s.res) return step(s); // a partida fechou enquanto a pessoa respondia
  result(s);
}
function result(s) {
  const r = s.res, from = P.s.points, was = heat(P.s); close(); merge(s); P.ph = 'res'; veil(false); const t = P.t, last = s.done, gain = r.points;
  document.querySelectorAll('.jg-o').forEach((b, i) => { b.classList.remove('sel', 'dim'); b.classList.add(i === r.right ? 'ok' : i === r.opt ? 'no' : 'out'); if (i === r.right || i === r.opt) b.insertAdjacentHTML('beforeend', `<em>${ic(i === r.right ? 'check' : 'x', 24)}<span class="sr">${i === r.right ? 'Resposta certa' : 'Sua resposta'}</span></em>`); b.setAttribute('aria-disabled', 'true'); });
  document.querySelectorAll('.jg-cl .hid').forEach(x => x.classList.remove('hid'));
  const net = $('#jgNet'); if (net) net.remove(); const tm = $('#jgT'); if (tm) tm.classList.add('off');
  const pr = document.querySelector('.jg-pr .jg-b i'); if (pr) pr.style.transform = `scaleX(${s.pos / s.n})`;
  const cb = $('#jgCb'); cb.classList.toggle('on', s.combo > 1); cb.querySelector('b').textContent = cbT(s); cb.classList.toggle('jg-hot', s.combo > 1);
  paintRival();
  const late = r.opt === null && P.pick >= 0; // escolheu, mas a internet só entregou depois do prazo
  const isMst = s.level === 'mestre', fora = P.fora; P.fora = false; const title = fora ? (isMst ? 'Você saiu: perdeu a pergunta e 1 vida' : 'Você saiu do jogo e perdeu esta') : late ? 'Sua resposta não chegou a tempo' : r.ok ? ['Boa!', 'Certíssimo!', 'Mandou bem!', 'É isso!'][s.pos % 4] : r.opt === null ? 'O tempo acabou' : 'Não foi dessa vez';
  const hot = s.streak && r.ok && r.combo > 1 ? Math.min(r.combo, 5) : 0, extra = !hot && r.combo > 1 ? Math.round(Math.min(r.combo - 1, 5) * 100 * (r.x || 1)) : 0, hs = $('#jgHs');
  if (hs) hs.innerHTML = hearts(s.lives, !r.ok, s.lives_max || 3);
  box().querySelector('.jg-q').insertAdjacentHTML('beforeend', `<div class="jg-ex ${r.ok ? 'ok' : 'no'}" id="jgEx"><b>${ic(r.ok ? 'check' : 'x', 22)}${title}${r.ok ? `<em>+${num(gain)}</em>` : ''}</b>${r.ok ? (hot ? `<small>${r.combo} seguidas: pontos ${xf(s.streak)}</small>` : extra ? `<small>Inclui ${extra} de bônus por ${r.combo} seguidas</small>` : '') : `<small>Resposta certa: <strong>${esc(r.options[r.right])}</strong></small>`}<p>${esc(r.explain)}</p>${r.tip ? '<small class="jg-tip">Você já tinha visto esta dica no Giro Vital</small>' : ''}<button class="btn w" data-j="next">${s.kind === 'duel' ? '<i></i>' : ''}<span>${last ? 'Ver resultado' : 'Continuar'}</span></button></div>`);
  if (r.ok) { beep('ok', r.combo); shake(40); confetti(r.combo >= 3 ? 46 : 26); flash('ok'); if (hot) { beep('fire', hot); burst(hot, xf(s.streak), '+' + num(gain)); } else fly('+' + num(gain)); } else { if (was) beep('cold'); beep(r.opt === null && !late ? 'time' : 'no'); shake([60, 50, 60]); flash('no'); const q = $('#jgQ'); q.classList.add('jg-shk'); }
  P.rdy = Date.now() + 500; roll($('#jgPts'), from, s.points); say(`${title}. ${r.ok ? `Mais ${gain} pontos.${hot ? ` ${r.combo} seguidas, pontos vezes ${String(s.streak).replace('.', ',')}.` : ''}` : `Resposta certa: ${r.options[r.right]}.`} ${r.explain}${hs ? ` ${s.lives} de ${s.lives_max || 3} vidas.` : ''}`);
  const nb = $('#jgEx .btn'); nb.focus({ preventScroll: true });
  if (box().offsetHeight > $('#s-partida').clientHeight) box().querySelector('.jg-q').classList.add('jg-tight'); // não coube: some com as alternativas que não importam mais
  requestAnimationFrame(() => { const sc = $('#s-partida'), ex = $('#jgEx'); if (ex && sc && alive(t)) sc.scrollTo({ top: sc.scrollHeight, behavior: calm() ? 'auto' : 'smooth' }); });
  if (s.kind === 'duel' && !last) { // no duelo segue sozinho, para ninguém ficar esperando
    let k = 12; const sp = nb.querySelector('span'); P.autoI = setInterval(() => { if (!alive(t) || P.ph !== 'res') return clearInterval(P.autoI); if (!sheetOn()) k--; sp.textContent = `Continuar (${k})`; if (k <= 0) next(); }, 1000);
  }
}
const sheetOn = () => !$('#shw').hidden;
function next() { if (P.ph !== 'res') return; clearInterval(P.autoI); if (P.s.done) return end(true); P.show = P.s.points; ask(P.s.pos); }

// ---------- Efeitos (só transform e opacity) ----------
const CF = ['#ffd23f', '#ff4f9a', '#3ddc97', '#4cc3ff', '#ff8a3d', '#fff'];
function confetti(n, f = $('#jgFx')) {
  if (calm()) return; const d = document.createElement('div');
  d.innerHTML = Array.from({ length: n }, (x, i) => `<i style="left:${50 + (Math.random() - .5) * 40}%;background:${CF[i % CF.length]};--x:${((Math.random() - .5) * 90).toFixed(1)}vw;--y:${(-20 - Math.random() * 45).toFixed(1)}vh;--r:${Math.round(Math.random() * 1080 - 540)}deg;--s:${(.9 + Math.random() * .7).toFixed(2)}s;${i % 3 ? '' : 'border-radius:50%'}"></i>`).join('');
  f.append(d); setTimeout(() => d.remove(), 1800);
}
const flash = k => { const d = document.createElement('div'); d.className = 'jg-fsh ' + k; $('#jgFx').append(d); setTimeout(() => d.remove(), 600); };
const fly = t => { if (calm()) return; const d = document.createElement('b'); d.className = 'jg-fly'; d.textContent = t; $('#jgFx').append(d); setTimeout(() => d.remove(), 1100); };
// O multiplicador da sequência explode no meio da tela, maior e com mais faíscas a cada degrau.
function burst(n, x, pts) {
  if (calm()) return; const d = document.createElement('div'); d.className = 'jg-bu h' + n;
  d.innerHTML = `<u></u>${n > 3 ? '<u class="b"></u>' : ''}${Array.from({ length: n * 5 }, (_, i) => `<s style="--a:${Math.round(360 / (n * 5) * i + Math.random() * 10)}deg;--l:${-Math.round(80 + Math.random() * 26 * n)}px"></s>`).join('')}<b>${x}</b><em>${pts}</em>`;
  $('#jgFx').append(d); setTimeout(() => d.remove(), 1400);
}
function roll(el, a, b) { if (!el) return; if (calm() || a === b) { el.textContent = num(b); return; } const t0 = performance.now(), f = t => { const k = Math.min(1, (t - t0) / 600); el.textContent = num(a + (b - a) * (1 - (1 - k) ** 3)); if (k < 1 && el.isConnected) requestAnimationFrame(f); }; requestAnimationFrame(f); }

// ---------- Fim ----------
function xpH(s) {
  // Conta só com o que esta partida deu, para um duelo antigo não mostrar o nível de hoje.
  const at = l => 50 * l * (l - 1), of = x => Math.floor((1 + Math.sqrt(1 + 4 * x / 50)) / 2), a = s.xp_before, b = a + s.xp, l0 = of(a), l = of(b), bar = x => (x - at(l)) / (at(l + 1) - at(l));
  P.xp = { from: l0 < l ? 0 : bar(a), to: bar(b) };
  return `<div class="jg-xp"><span><b>+${num(s.xp)} XP</b><small>Nível ${l} · ${lvn(l)}</small></span><span class="jg-b"><i id="jgXp" style="transform:scaleX(${Math.max(0, Math.min(1, P.xp.from)).toFixed(4)})"></i></span>${l0 < l ? `<p class="jg-up">${ic('star', 18)}Você subiu para o nível ${l}!</p>` : ''}${s.xp && !s.counted && (s.pos >= s.n || s.lives === 0) ? `<small>${s.paid === 'bought' ? 'Rodada comprada vale XP, mas não conta no ranking da semana.' : 'Esta vale XP, mas não conta no ranking: contam 10 rodadas por dia e 3 duelos com a mesma pessoa.'}</small>` : ''}</div>`;
}
const fichN = (s, w) => { const n = (s.result === 'win') + (s.pos >= s.n && !s.quit); return !n || w.fichas >= w.fichas_max ? '' : `<p class="jg-nt">+${pl(n, 'ficha', 'fichas')} de desafio.</p>`; };
// Baú, lugar para quem está fora do ranking e ficha, no fim da partida
function extraEnd(s) {
  const w = s.wallet; if (!w) return ''; const duel = s.kind === 'duel';
  return (s.chest_id ? chestB({ id: s.chest_id, kind: s.chest }) : s.chest === 'no' ? '<p class="jg-nt">O baú não veio hoje. Amanhã tem outra chance.</p>' : s.chest === 'max' ? `<p class="jg-nt">Você já ganhou os ${w.week_max} baús da sorte desta semana.</p>` : '')
    + (s.would ? wouldH(s.would) : '') + (!duel || s.status !== 'done' ? '' : fichN(s, w));
}
const matsH = s => (s.mats && s.mats.length ? `<div class="jg-card jg-mat"><b>Para reforçar ${esc(s.mats[0].subject)}</b>${s.mats.map(m => `<a href="#material/${m.id}">${ic('bag', 20)}<span>${esc(m.title)}</span><em>${K.brl(m.price)}</em></a>`).join('')}</div>` : '');
const leftN = w => (w.left ? `${w.left === 1 ? 'Resta' : 'Restam'} ${pl(w.left, 'rodada', 'rodadas')}${w.free ? '' : w.left === 1 ? ' extra' : ' extras'}` : 'Suas rodadas de hoje acabaram');
function end(fresh) {
  const s = P.s, r = P.rv, duel = s.kind === 'duel', mst = s.level === 'mestre', me = K.me(), open = duel && s.status === 'live', n = duel ? esc(first(r.user.name)) : ''; const was = P.ph; P.ph = 'end'; clearInterval(P.tick);
  const pc = s.n ? s.hits / s.n : 0;
  let hd;
  if (duel && s.status === 'done') {
    const w = s.result, a = [me, s.points, 'Você', s.hits], b = [r.user, r.points, n, r.hits], [x, y] = w === 'loss' ? [b, a] : [a, b];
    const col = ([u, p, nm, h], k) => `<div class="p${k}"><span class="jg-pa">${av(u, k === 1 || w === 'draw' ? 84 : 66)}<i>${w === 'draw' ? '=' : k}</i></span><b>${nm}</b><small>${num(p)} pts · ${h}/${s.n}</small><u></u></div>`;
    hd = `<div class="jg-tr ${w}">${ic(w === 'draw' ? 'shield' : 'trophy', 52)}</div><h2>${w === 'win' ? 'Você venceu!' : w === 'draw' ? 'Empate!' : `${n} venceu`}</h2>${r.quit ? `<p>${n} saiu da partida.</p>` : s.quit ? '<p>Você saiu da partida.</p>' : w === 'loss' ? `<p>${r.points - s.points < 1500 ? 'Foi por pouco. ' : ''}Peça revanche!</p>` : ''}<div class="jg-pod d2 ${w === 'draw' ? 'eq' : ''}">${col(y, 2)}${col(x, 1)}</div>`;
  } else if (duel) {
    const ex = { expired: `${n} não jogou a tempo. Seus pontos valeram XP.`, declined: `${n} não quis o duelo. Seus pontos valeram XP.`, cancelled: 'Este duelo foi cancelado.' }[s.status];
    hd = `<div class="jg-tr">${ic('timer', 52)}</div><h2>${ex ? 'Duelo encerrado' : s.quit ? 'Você saiu do duelo' : 'Você terminou!'}</h2><p class="jg-big">${num(s.points)} <small>pontos · ${s.hits} de ${s.n} certas</small></p>${ex ? `<p>${ex}</p>` : s.quit ? `<p>A vitória fica com ${n}. Quando a partida acabar, dá para pedir revanche.</p>` : `<div class="jg-rv in" id="jgRv">${rivalH()}</div><p id="jgW"></p>`}`;
  } else if (mst) {
    const top = s.hits > 0 && s.stats.master === s.hits;
    hd = `<div class="jg-tr ${s.hits >= 15 || top ? 'win' : ''}">${shp(3, 52)}</div><h2>${s.hits >= 15 ? 'Você é Mestre!' : s.lives ? 'Desafio encerrado' : 'Acabaram as vidas'}</h2><p class="jg-big">${s.hits} <small>${s.hits === 1 ? 'acerto' : 'acertos'} · ${num(s.points)} pontos</small></p>${top || s.stats.master ? `<p class="jg-bm">${top ? `${ic('star', 18)}É a sua melhor marca!` : `Melhor marca: ${s.stats.master}`}</p>` : ''}${s.hits >= 15 && s.paid !== 'bought' ? '<p>A coroa de Mestre é sua no ranking até domingo.</p>' : ''}`;
  } else hd = `<div class="jg-tr ${pc >= .5 ? 'win' : ''}">${ic(pc >= .5 ? 'trophy' : 'flame', 52)}</div><h2>${s.quit || s.pos < s.n ? 'Rodada encerrada' : pc === 1 ? 'Rodada perfeita!' : pc >= .7 ? 'Mandou muito bem!' : pc >= .4 ? 'Boa rodada!' : 'Continue treinando!'}</h2><p class="jg-big">${num(s.points)} <small>pontos</small></p>`;
  const st = s.stats;
  put(`${topH()}<div class="jg-end"><div class="jg-card c">${hd}
    ${duel && s.status === 'done' ? '' : `<div class="jg-sts"><span><b>${s.hits}/${mst ? s.pos : s.n}</b>certas</span><span><b>${s.best}</b>${s.best === 1 ? 'seguida' : 'seguidas'}</span><span><b>${st.streak}</b>${st.streak === 1 ? 'dia' : 'dias'}</span></div>`}
    ${xpH(s)}${s.medals.length ? `<div class="jg-nm"><small>${s.medals.length === 1 ? 'Medalha nova' : 'Medalhas novas'}</small><div class="jg-mds">${s.medals.map(k => medH(k, true)).join('')}</div></div>` : ''}${extraEnd(s)}</div>${matsH(s)}
    <div class="jg-bt">${duel ? (s.status === 'done' ? `<button class="btn w" data-j="rem" id="jgRm">${remH()}</button><p class="jg-tg w" id="jgRn">${remN()}</p>` : '') : mst ? `<button class="btn w jg-gd" data-j="master">Tentar de novo</button>` : `<button class="btn w" data-j="again">${ic('refresh', 20)}Jogar de novo</button>${s.wallet ? `<p class="jg-tg w" id="jgLf">${leftN(s.wallet)}</p>` : ''}`}<button class="btn gh w" data-j="leave">${open && !s.quit ? 'Sair e esperar o aviso' : 'Início do jogo'}</button></div></div>`);
  if (open) paintWait();
  const x = P.xp; setTimeout(() => { const e = $('#jgXp'); if (e) e.style.transform = `scaleX(${Math.max(0, Math.min(1, x.to)).toFixed(4)})`; }, 350);
  const good = duel ? s.result === 'win' : mst ? s.hits > 0 && s.stats.master === s.hits : pc >= .5 && !s.quit; const h2 = $('.jg-end h2'); say(h2.textContent); h2.tabIndex = -1; if (!sheetOn()) h2.focus({ preventScroll: true });
  if (fresh && !good && !open) beep('end');
  if ((fresh || was === 'end') && good && !P.party) { P.party = true; beep('win'); confetti(70); shake([40, 40, 80]); setTimeout(() => { if (P) confetti(40); }, 600); }
}
function paintWait() { paintRival(); const w = $('#jgW'), r = P.rv, n = first(r.user.name); if (w) w.textContent = r.started ? (lost(r) ? `${n} está sem sinal. Se não voltar em cerca de 1 minuto, a partida fecha com os pontos que fez.` : `Esperando ${n} terminar…`) : `${n} tem ${leftT(P.s.left)} para jogar. Você recebe o aviso com o resultado.`; }

// ---------- Convite chegando (só quando o colega está esperando agora) ----------
const asked = new Set(); let invT, invP, invId = 0;
function banner(x, what) {
  let e = $('#jgInv'); if (!e) { e = document.createElement('div'); e.id = 'jgInv'; e.className = 'jg-inv'; e.setAttribute('role', 'alert'); document.body.append(e); }
  e.innerHTML = `${av({ id: x.uid, avatar: x.avatar }, 40)}<span><b>${esc(first(x.name))} ${what}</b><small>Esperando você</small></span><button class="btn sm" data-j="inv" data-id="${x.id}">Jogar</button><button class="ib" data-j="invX" aria-label="Fechar">${ic('x', 20)}</button>`; e.hidden = false; shake(30);
  beep('call'); invId = x.id; asked.add(x.id); clearTimeout(invT); invT = setTimeout(invOff, 15000);
}
// Entre um ping e outro (20 s), confere só os convites: a cada 5 s em Comunidade, em Praticar e no jogo, a cada 10 s no resto do app.
let callN = 0, callB = false;
setInterval(async () => {
  const c = K.cur(); if (!K.me() || off || callB || document.hidden || navigator.onLine === false || invId || c === 'partida') return;
  if (!['turma', 'quizzes', 'jogo', 'ranking'].includes(c) && ++callN % 2) return;
  const u = K.me().id; callB = true;
  try { const d = await api('GET', '/game/calls'); if (K.me() && K.me().id === u && d.calls) { K.news({ duels: d.duels }); onPing(d); } } catch (e) { if (missing(e)) off = true; } finally { callB = false; }
}, 5000);
function onPing(d) {
  const l = d.calls || [], playing = K.cur() === 'partida' && P && P.ph !== 'end' && P.ph !== 'off';
  if (invId && !l.some(x => x.id === invId) && !(P && P.rem === invId)) invOff(); // quem chamou desistiu
  const x = !invId && l.find(c => !asked.has(c.id));
  if (x && !playing && !sheetOn()) { banner(x, x.rematch ? 'quer revanche' : 'desafiou você'); clearInterval(invP); invP = setInterval(() => { if (!document.hidden) K.ping(); }, 3000); } // com a faixa na tela, confere logo se ainda vale
  if (!H && K.cur() === 'jogo') home(); // a internet voltou com o erro na tela
  // Listas de duelos na tela: atualiza se algo mudou (o outro jogou, aceitou, desistiu)
  if (H && !sheetOn() && (K.cur() === 'jogo' || K.cur() === 'quizzes') && (H.open.length || d.duels)) fresh();
}
async function fresh() {
  const k = d => JSON.stringify([d.open.map(x => [x.id, x.started, x.done, x.rival.started, x.rival.done, x.rival.here]), d.past.map(x => x.id)]), old = H && k(H), c = K.cur();
  try { const d = await getHome(); if (!d || K.cur() !== c || sheetOn() || k(d) === old) return; if (c === 'jogo') { if (!$('#jgH').contains(document.activeElement) && !CH) drawHome(); } else drawEntry(); } catch { /* na próxima */ }
}
const invOff = () => { invId = 0; clearInterval(invP); clearTimeout(invT); const e = $('#jgInv'); if (e) e.hidden = true; };

// ---------- Toques ----------
let busy = false;
const once = async (b, fn) => { if (busy) return; busy = true; b.classList.add('busy'); try { await fn(); } catch (e) { fail(e); } finally { busy = false; b.classList.remove('busy'); } };
document.addEventListener('click', e => {
  const b = e.target.closest('[data-j]'); if (!b) return; const id = b.dataset.id;
  switch (b.dataset.j) {
  case 'som': som = !som; try { localStorage.setItem('m_som', som ? '1' : '0'); } catch { /* sem armazenamento */ } somB(); beep('ok'); break;
  case 'solo': once(b, soloSheet); break;
  case 'duel': once(b, duelSheet); break;
  case 'how': howSheet(); break;
  case 'master': once(b, masterSheet); break;
  case 'masterGo': once(b, () => begin(() => api('POST', '/game/master'))); break;
  case 'prem': once(b, premSheet); break;
  case 'chest': openChest(id, b.dataset.k); break;
  case 'chX': chestOff(); break;
  case 'buy': once(b, buy); break;
  case 'skin': once(b, async () => { const k = b.dataset.k, w = await api('POST', '/game/skin', { skin: k }); if (H) H.wallet = w; if (CH) { chestOff(); toast('Tema escolhido'); } else { const c = b.closest('.sheet'), y = c.scrollTop; c.innerHTML = premH(); c.scrollTop = y; c.querySelector(`[data-j="skin"][data-k="${k}"]`).focus({ preventScroll: true }); } }); break;
  case 'vis': once(b, visSheet); break;
  case 'visOn': case 'visOff': once(b, () => setVis(b.dataset.j === 'visOn')); break;
  case 'cx': { const x = H && H.open.find(o => String(o.id) === id); if (x) sheet(`<h3>Cancelar o desafio?</h3><p class="mut">${esc(first(x.rival.user.name))} ainda não começou. ${x.done ? 'Como você já jogou a sua parte, a ficha não volta.' : 'Sua ficha volta.'}</p><button class="btn w" data-j="stay">Manter</button><button class="btn gh w" data-j="cxGo" data-id="${x.id}">Cancelar desafio</button>`, '.btn'); break; }
  case 'cxGo': once(b, async () => { await api('POST', `/game/${id}/decline`); close(); toast('Desafio cancelado'); await getHome(); if (K.cur() === 'jogo') drawHome(); }); break;
  case 'theme': once(b, () => begin(() => api('POST', '/game/solo', { theme: b.dataset.k, level: lv }))); break;
  case 'lv': { lv = b.dataset.k; const c = b.closest('.sheet'), y = c.scrollTop; c.innerHTML = soloH(H.themes); c.scrollTop = y; c.querySelector(`[data-j="lv"][data-k="${lv}"]`).focus({ preventScroll: true }); break; }
  case 'vs': once(b, async () => start(await api('POST', '/game/challenge', { user_id: id, theme: th, level: lv }))); break;
  case 'rk': rkT = b.dataset.k; $('#jgR').innerHTML = rankH(); $(`#jgR [data-k="${rkT}"]`).focus(); break;
  case 'med': { const k = b.dataset.k; toast(`${MED[k][1]}: ${MED[k][2].toLowerCase()}`); break; }
  case 'leave': if (midGame()) quitSheet(); else leave(); break;
  case 'stay': close(); break;
  case 'quit': if (P) once(b, quit); break;
  case 'reload': { const i = P && P.id; if (i) { stop(true); play(i); } break; }
  case 'goR': once(b, async () => { const t = P.t, s = await api('POST', `/game/${P.id}/go`); if (alive(t)) step(s); }); break;
  case 'no': once(b, async () => { const t = P.t, s = await api('POST', `/game/${P.id}/decline`); if (alive(t)) { toast(s.status === 'cancelled' ? 'Desafio cancelado' : 'Desafio recusado'); leave(); } }); break;
  case 'opt': if (b.getAttribute('aria-disabled') !== 'true') { if (P) P.tap = { x: e.clientX, y: e.clientY, at: Date.now() }; answer(+b.dataset.o); } break;
  case 'next': { // segundo toque sem querer no mesmo lugar da alternativa: a tela rolou e o botão ficou embaixo do dedo
    const p = P && P.tap, same = p && e.clientX && Math.hypot(e.clientX - p.x, e.clientY - p.y) < 40 && Date.now() - p.at < 750;
    if (!same && P && Date.now() >= (P.rdy || 0)) next(); break;
  }
  case 'again': once(b, () => begin(() => api('POST', '/game/solo', { theme: P.s.theme, level: P.s.level }))); break;
  case 'rem': invOff(); once(b, async () => start(await api('POST', `/game/${P.id}/rematch`))); break;
  case 'inv': invOff(); if (K.cur() === 'partida') go('jogo/' + id, true); else go('jogo/' + id); break;
  case 'invX': invOff(); break;
  }
});
document.addEventListener('input', e => { if (e.target.id === 'jgU') { clearTimeout(uT); uT = setTimeout(() => users(e.target.value.trim()), 250); } });
document.addEventListener('change', e => { if (e.target.id === 'jgTh') th = e.target.value; else if (e.target.id === 'jgLv') lv = e.target.value; else return; duelNote(); });
// Tocar em qualquer lugar pula a animação do baú; Esc fecha depois do prêmio.
document.addEventListener('pointerdown', e => { if (CH && !CH.done && CH.el.contains(e.target)) CH.skip = true; });
document.addEventListener('keydown', e => { if (!CH) return; if (e.key === 'Tab' && !CH.done) e.preventDefault(); if (['Escape', 'Enter', ' '].includes(e.key)) { if (!CH.done) { CH.skip = true; e.preventDefault(); } else if (e.key === 'Escape') chestOff(); } });
// Teclado no computador: 1 a 4 respondem.
document.addEventListener('keydown', e => { if (P && P.ph === 'q' && !sheetOn() && /^[1-4]$/.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) { const b = document.querySelector(`.jg-o[data-o="${e.key - 1}"]`); if (b) b.click(); } });

return { fx: { beep, shake, confetti, somB }, entry, home, play, stop, hold, ping: onPing, vis: () => visSheet().catch(fail), reset() { stop(); chestOff(); H = null; off = false; th = lv = ''; hReq++; asked.clear(); invOff(); $('#jgE').innerHTML = $('#jgH').innerHTML = ''; } };
};
