'use strict';
// Plantão de Três (#trinca; nasceu como Trinca Vital, e o código guarda esse nome): juntar 3 peças do corpo humano, livre. Toda peça conta; ao encher a meta, vem a próxima fase, com outro tema.
// Acabaram as jogadas: uma pergunta. Acertou, volta com mais jogadas; errou, é o fim da partida.
// A pergunta vem do banco (supabase/trinca.sql), que só mostra a certa depois da resposta. Recorde, medalhas
// e missões ficam no aparelho. O ranking é só deste jogo e não vale prêmio, porque a pontuação do navegador poderia ser falsificada. Temas, peças e textos: trinca-dados.js.

// ---------- Regras (sem tela, para poder testar) ----------
const TRINCA = (() => {
const W = 7, H = 8, N = W * H;
const WORLDS = typeof module !== 'undefined' ? require('./trinca-dados.js') : TRINCA_DADOS;
let uid = 0;
const rnd = n => Math.floor(Math.random() * n);
const mk = k => ({ t: rnd(k), s: 0, id: ++uid });
// Fase n (a partir de 1): k = peças diferentes, moves = jogadas, need = peças para juntar. Os números saíram do teste com jogadores simulados.
const phase = n => ({ k: n < 4 ? 5 : 6, moves: 14, need: n < 4 ? 30 + n * 15 : Math.min(44 + n * 7, 160) });
const BACK = 6; // jogadas que a resposta certa devolve
const themeOf = (first, n) => (first + n - 1) % WORLDS.length;
const key = (w, o, n) => [w, o, n].join('.'); // tema, peça, curiosidade
// Curiosidade da peça, começando pelas que a pessoa ainda não viu e pelas mais fáceis
function fact(w, o, seen = {}) { return WORLDS[w].clues[o].map((c, n) => ({ w, o, n, v: (seen[key(w, o, n)] || 0) * 10 + c[0] })).sort((a, b) => a.v - b.v)[0]; }
function runs(g) {
  const out = [];
  const scan = (st, step, len) => { let a = 0; for (let i = 1; i <= len; i++) if (i === len || g[st + i * step].t !== g[st + a * step].t) { if (i - a > 2) out.push(Array.from({ length: i - a }, (_, j) => st + (a + j) * step)); a = i; } };
  for (let y = 0; y < H; y++) scan(y * W, 1, W);
  for (let x = 0; x < W; x++) scan(x, W, H);
  return out;
}
const near = (a, b) => a >= 0 && b >= 0 && a < N && b < N && (Math.abs(a - b) === W || Math.abs(a - b) === 1 && Math.floor(a / W) === Math.floor(b / W));
function lineAt(g, i) {
  const t = g[i].t, x = i % W, y = Math.floor(i / W); let h = 1, v = 1;
  for (let k = x - 1; k >= 0 && g[y * W + k].t === t; k--) h++;
  for (let k = x + 1; k < W && g[y * W + k].t === t; k++) h++;
  for (let k = y - 1; k >= 0 && g[k * W + x].t === t; k--) v++;
  for (let k = y + 1; k < H && g[k * W + x].t === t; k++) v++;
  return h > 2 || v > 2;
}
const sw = (g, a, b) => { const q = g[a]; g[a] = g[b]; g[b] = q; };
// Peças que se alinham com a troca (vazio = troca sem efeito)
function tryMove(g, a, b) { if (g[a].s && g[b].s || g[a].s === 2 || g[b].s === 2) return [g[a].t]; if (g[a].t === g[b].t) return []; sw(g, a, b); const r = [a, b].filter(i => lineAt(g, i)).map(i => g[i].t); sw(g, a, b); return r; }
function moves(g) {
  const out = [];
  for (let i = 0; i < N; i++) for (const j of [i % W < W - 1 ? i + 1 : -1, i + W < N ? i + W : -1]) { if (j < 0) continue; const m = tryMove(g, i, j); if (m.length) out.push([i, j, m]); }
  return out;
}
// Estoura as casas pedidas e tudo o que as peças especiais delas alcançam. calm = especiais já gastas, que saem sem disparar de novo
function fire(g, start, made = [], calm = [], fired = []) {
  const dead = new Set(calm), queue = [], kill = c => { if (!dead.has(c)) { dead.add(c); if (g[c].s) queue.push(c); } };
  start.forEach(kill);
  while (queue.length) {
    const c = queue.pop(), x = c % W, y = Math.floor(c / W); fired.push([c, g[c].s]);
    for (let i = 0; i < N; i++) if (g[c].s === 2 ? g[i].t === g[c].t : i % W === x || Math.floor(i / W) === y) kill(i);
  }
  return { dead, made, fired };
}
// Troca com peça especial (já trocadas de lugar): duas de choque limpam 3 linhas e 3 colunas; a de 5 leva todas da peça vizinha, ou dá choque
// em todas elas se a vizinha for de choque; duas de 5 limpam o tabuleiro. Vazio = troca comum
function power(g, a, b) {
  const p = g[a], q = g[b], all = [...Array(N).keys()]; if (!(p.s && q.s || p.s === 2 || q.s === 2)) return null;
  if (p.s === 2 && q.s === 2) return fire(g, all, [], all, [[a, 2], [b, 2]]);
  if (p.s === 1 && q.s === 1) { const x = b % W, y = Math.floor(b / W); return fire(g, all.filter(i => Math.abs(i % W - x) < 2 || Math.abs(Math.floor(i / W) - y) < 2), [], [a, b], [[a, 1], [b, 1]]); }
  const z = p.s === 2 ? a : b, o = z === a ? b : a, hit = all.filter(i => i !== z && g[i].t === g[o].t); if (!g[o].s) return fire(g, hit, [], [z], [[z, 2]]);
  return fire(g.map((c, i) => hit.includes(i) && !c.s ? { ...c, s: 1 } : c), hit, [], [z], [[z, 2]]);
}
// O que estoura agora: 4 juntas criam uma peça de choque (linha e coluna); 5 ou mais, uma que leva todas daquela peça
function blast(g, at = []) {
  const rs = runs(g); if (!rs.length) return null;
  const groups = [], made = [];
  for (const r of rs) { const m = new Set(r); for (const q of groups.filter(x => r.some(c => x.has(c)))) { q.forEach(c => m.add(c)); groups.splice(groups.indexOf(q), 1); } groups.push(m); }
  for (const q of groups) { const a = [...q]; if (a.length > 3) { const p = a.find(c => at.includes(c)) ?? a[a.length >> 1]; made.push([p, g[p].t, a.length > 4 ? 2 : 1]); } }
  return fire(g, groups.flatMap(q => [...q]), made);
}
// Transforma n peças comuns, sorteadas, em peças de choque; devolve as casas
function arm(g, n) { const c = g.map((_, i) => i).filter(i => !g[i].s); for (let i = c.length - 1; i > 0; i--) sw(c, i, rnd(i + 1)); return c.slice(0, n).map(i => { g[i] = { ...g[i], s: 1 }; return i; }); }
// Peças de choque no começo da fase, por fases vencidas em seguida sem precisar da pergunta
const streak = n => (n > 4 ? 3 : n > 2 ? 2 : n > 0 ? 1 : 0);

// Medalhas: [número acompanhado, nome, o que fazer ({n} = quanto), [bronze, prata, ouro], desenho: tema e peça]
const MEDALS = [
  ['far', 'Plantonista', 'Chegue à fase {n}', [5, 10, 15], [2, 0]],
  ['best', 'Recordista', 'Faça {n} pontos numa partida', [10000, 30000, 80000], [0, 0]],
  ['clean', 'De primeira', 'Vença {n} fases seguidas sem pergunta', [3, 6, 10], [0, 1]],
  ['back', 'De volta à vida', 'Acerte {n} perguntas para voltar', [1, 15, 60], [0, 2]],
  ['card', 'Colecionador', 'Abra {n} cartas', [5, 30, 98], [0, 5]],
  ['ch', 'Reação em cadeia', 'Faça {n} explosões seguidas', [4, 6, 8], [3, 2]],
  ['fire', 'Desfibrilador', 'Use {n} peças especiais', [10, 100, 500], [1, 0]],
  ['pair', 'Choque duplo', 'Troque especiais entre si {n} vezes', [1, 15, 60], [2, 4]],
  ['mis', 'Missão cumprida', 'Cumpra {n} missões do dia', [3, 30, 100], [3, 1]],
  ['days', 'Assíduo', 'Jogue {n} dias seguidos', [2, 7, 30], [3, 0]]
];
const grade = (m, v) => m[3].filter(x => v >= x).length; // 0 = nenhuma, 1 = bronze, 2 = prata, 3 = ouro
// Missões do dia, as mesmas para todos: [número acompanhado, texto, quanto, tema]. ch e clean valem pelo maior; as outras somam
const POOL = [['got', 'Junte 200 peças', 200], ['made', 'Crie 4 peças especiais', 4], ['clean', 'Vença 2 fases seguidas sem pergunta', 2], ['w', 'Junte 60 peças de ', 60], ['ch', 'Faça 4 explosões seguidas', 4], ['won', 'Vença 3 fases', 3], ['pair', 'Troque duas especiais entre si', 1], ['card', 'Abra 2 cartas novas', 2]];
const missions = d => [0, 1, 2].map(i => { const m = POOL[(d * 3 + i) % POOL.length], w = d % WORLDS.length; return m[0] === 'w' ? ['w' + w, m[1] + WORLDS[w].name, m[2]] : m; });
// Peças caem e entram novas, deixando pelo menos uma jogada possível
function drop(g, dead, made, k) {
  const base = g.slice(), from = {}; for (const c of dead) base[c] = null;
  for (const [p, t, s] of made) base[p] = { t, s, id: ++uid, made: true };
  for (let x = 0; x < W; x++) { let w = H - 1; for (let y = H - 1; y >= 0; y--) { const q = base[y * W + x]; if (q) { if (w !== y) { base[w * W + x] = q; base[y * W + x] = null; } w--; } } for (let y = w; y >= 0; y--) from[y * W + x] = y - w - 1; }
  let out; for (let n = 0; n < 60; n++) { out = base.map(q => q || mk(k)); if (moves(out).length) break; }
  return { g: out, from };
}
function fresh(k) { for (;;) { const g = Array.from({ length: N }, () => mk(k)); if (!runs(g).length && moves(g).length) return g; } }
function mix(g) { const o = g.slice(); for (let n = 0; n < 4000; n++) { for (let i = N - 1; i > 0; i--) sw(o, i, rnd(i + 1)); if (!runs(o).length && moves(o).length) return o; } return null; }
return { W, H, N, WORLDS, BACK, phase, themeOf, key, fact, runs, near, sw, tryMove, moves, power, blast, fire, arm, streak, drop, fresh, mix, MEDALS, grade, missions };
})();
if (typeof module !== 'undefined') module.exports = TRINCA;

if (typeof window !== 'undefined') window.M_TRINCA = K => {
const { $, esc, ic, av, api } = K, { W, H, N, WORLDS, BACK, phase, themeOf, key, fact, near, sw, tryMove, moves, power, blast, fire, arm, streak, drop, fresh, mix, MEDALS, grade, missions } = TRINCA;
// Tema em jogo e suas peças
let cw = 0;
const T = () => WORLDS[cw], COL = t => T().col[t], low = (t, w = cw) => WORLDS[w].pieces[t], NAME = (t, w = cw) => { const n = low(t, w).slice(2); return n[0].toUpperCase() + n.slice(1); }; // "o coração" -> "Coração"
const NCL = WORLDS.reduce((a, w) => a + w.clues.flat().length, 0);
const calm = () => matchMedia('(prefers-reduced-motion:reduce)').matches;
const wait = ms => new Promise(r => setTimeout(r, calm() ? ms / 2 : ms));

// ---------- Som ----------
// Feito na hora pelo aparelho, sem arquivo. Usa a mesma chave de liga e desliga do jogo de quiz (m_som, ligada de início).
const somOn = () => { try { return localStorage.getItem('m_som') !== '0'; } catch { return true; } };
let AC = null, OUT, ROOM, HISS;
function audio(ctx) {
  AC = ctx; const c = ctx.createDynamicsCompressor(), v = ctx.createWaveShaper(); c.threshold.value = -15; c.ratio.value = 5; c.attack.value = .003; c.release.value = .14;
  v.curve = Float32Array.from({ length: 1025 }, (_, i) => .95 * Math.tanh(1.3 * (i / 512 - 1)) / Math.tanh(1.3)); OUT = ctx.createGain(); OUT.connect(c); c.connect(v).connect(ctx.destination);
  HISS = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); const x = HISS.getChannelData(0); for (let i = 0; i < x.length; i++) x[i] = Math.random() * 2 - 1;
  // Eco de sala, para os sons não ficarem secos
  const n = Math.floor(ctx.sampleRate * 1.1), b = ctx.createBuffer(2, n, ctx.sampleRate), r = ctx.createConvolver(), g = ctx.createGain(); for (let k = 0; k < 2; k++) { const d = b.getChannelData(k); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 3.2; }
  r.buffer = b; g.gain.value = .32; ROOM = ctx.createGain(); ROOM.connect(r).connect(g).connect(OUT);
}
const env = (at, d, v, a = .005) => { const g = AC.createGain(), t = AC.currentTime + at; g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(v, t + a); g.gain.exponentialRampToValueAtTime(.0001, t + d); return g; };
function tone(f, at, d, { v = .25, w = 'sine', to = 0, lp = 0, wet = 0, a = .005 } = {}) {
  const o = AC.createOscillator(), g = env(at, d, v, a), t = AC.currentTime + at; o.type = w; o.frequency.setValueAtTime(f, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + d * .9);
  let n = o; if (lp) { const q = AC.createBiquadFilter(); q.type = 'lowpass'; q.frequency.value = lp; n = o.connect(q); } n.connect(g).connect(OUT); if (wet) g.connect(ROOM); o.start(t); o.stop(t + d + .03);
}
function air(at, d, { v = .2, f = 3000, to = 0, k = 'bandpass', q = .8, a = .005, wet = 0 } = {}) {
  const s = AC.createBufferSource(), b = AC.createBiquadFilter(), g = env(at, d, v, a), t = AC.currentTime + at; s.buffer = HISS; s.loop = true; b.type = k; b.Q.value = q; b.frequency.setValueAtTime(f, t); if (to) b.frequency.exponentialRampToValueAtTime(to, t + d);
  s.connect(b).connect(g).connect(OUT); if (wet) g.connect(ROOM); s.start(t, Math.random() * .5); s.stop(t + d + .03);
}
const mar = (f, at, v = .3) => { tone(f, at, .42, { v, wet: 1 }); tone(f * 3.93, at, .09, { v: v * .35 }); tone(f * 2, at, .16, { v: v * .25, w: 'triangle' }); }; // marimba
const kick = (at, v = .7, d = .2) => { tone(165, at, d, { v, to: 46 }); tone(340, at, .05, { v: v * .3, to: 100 }); }; // a segunda parte aparece no alto-falante pequeno
const brass = (f, at, d, v = .14) => { tone(f, at, d, { v, w: 'sawtooth', lp: 2600, wet: 1, a: .02 }); tone(f * 1.005, at, d, { v: v * .7, w: 'sawtooth', lp: 2000, a: .02 }); };
const PENTA = [523, 587, 659, 784, 880, 1047, 1175, 1319, 1568, 1760];
// Cada órgão tem o seu som
const ORG = [
  () => { kick(.05, .9); kick(.23, .65); }, // tum-tá
  () => { [880, 1320, 1100, 1760, 1480, 2217].forEach((f, i) => tone(f, .04 + i * .045, .07, { v: .1, w: 'square', lp: 5200, wet: 1 })); }, // faíscas
  () => { air(.04, .3, { v: .34, f: 500, to: 1900, a: .22, q: .6 }); air(.36, .34, { v: .22, f: 1500, to: 380, a: .04, q: .6 }); }, // inspira e expira
  () => { [1245, 988, 1480, 1865].forEach((f, i) => { tone(f, .05 + i * .075, .09, { v: .3, w: 'triangle', wet: 1 }); air(.05 + i * .075, .02, { v: .16, f: 2600 }); }); }, // xilofone
  () => { [[150, 330], [210, 120], [170, 390], [250, 140]].forEach(([f, to], i) => tone(f, .04 + i * .085, .12, { v: .42, to, lp: 900 })); }, // ronco
  () => { [1760, 2637, 3520].forEach((f, i) => tone(f, .05 + i * .07, .5, { v: .11, wet: 1 })); air(.05, .4, { v: .05, f: 7000, k: 'highpass', wet: 1 }); } // brilho
];
const xil = o => { const b = PENTA[o + 2]; [1, 1.5, 1.25, 2].forEach((k, i) => { tone(b * k, .05 + i * .075, .1, { v: .28, w: 'triangle', wet: 1 }); air(.05 + i * .075, .02, { v: .16, f: 2600 }); }); }; // osso
const ronco = o => { const b = 130 + o * 28; [[1, 2.2], [1.5, .8], [1.2, 2.6], [1.7, .9]].forEach(([f, to], i) => tone(b * f, .04 + i * .085, .12, { v: .42, to: b * to, lp: 1000 })); }; // barriga
const bolha = o => { kick(.03, .6); [0, 1, 2, 3].forEach(i => tone(300 + o * 60 + i * 70, .1 + i * .07, .1, { v: .3, to: 760 + o * 90 + i * 130 })); }; // sangue
const orgSom = o => (cw === 1 ? ronco(o) : cw === 2 ? xil(o) : cw === 3 ? bolha(o) : ORG[o]());
const SND = {
  swap: () => air(0, .11, { v: .13, f: 900, to: 2400 }),
  back: () => { tone(196, 0, .1, { v: .3, w: 'triangle', to: 150 }); tone(165, .09, .13, { v: .28, w: 'triangle', to: 120 }); },
  pop: ([n, big]) => { const f = PENTA[Math.min(n, 9)]; mar(f, 0, .34); mar(f * 1.5, .05, .22); mar(f * 2, .1, .16); kick(0, .5 + Math.min(n, 4) * .08, .15); air(0, .09, { v: .28, f: 1800, to: 500, q: .5 }); if (big) air(0, .3, { v: .2, f: 5000, to: 900, wet: 1 }); },
  boom: () => { tone(120, 0, .75, { v: .95, to: 34 }); kick(0, .9, .3); air(0, .65, { v: .6, f: 3800, to: 130, k: 'lowpass', wet: 1 }); [1568, 2093, 2637, 3136, 4186].forEach((f, i) => tone(f, .1 + i * .05, .4, { v: .09, wet: 1 })); },
  made: () => { air(0, .28, { v: .16, f: 600, to: 6500, a: .22 }); [784, 1175, 1568].forEach((f, i) => tone(f, .12 + i * .05, .45, { v: .15, w: 'triangle', wet: 1 })); },
  bad: () => { tone(220, 0, .2, { v: .34, w: 'triangle', to: 185 }); tone(156, .15, .34, { v: .36, w: 'triangle', to: 117 }); },
  clue: () => { [523, 659, 784, 1047, 1319].forEach((f, i) => mar(f, i * .06, .26)); [262, 392, 523].forEach(f => brass(f, .3, .7, .09)); kick(.3, .7); air(.3, .7, { v: .12, f: 7000, k: 'highpass', wet: 1 }); },
  low: () => { kick(0, .75); kick(.18, .5); },
  star: i => { const f = [784, 988, 1319][i]; mar(f, 0, .36); tone(f * 2, .02, .6, { v: .12, wet: 1 }); kick(0, .5); },
  win: () => { [[[392, 494, 587], 0, .17], [[392, 494, 587], .19, .17], [[440, 523, 659], .38, .3], [[523, 659, 784, 1047], .74, 1.3]].forEach(([c, t, d]) => { c.forEach(f => brass(f, t, d, .13)); tone(c[0] / 2, t, d, { v: .3, w: 'triangle' }); kick(t, .8); }); air(.74, 1.2, { v: .2, f: 6500, k: 'highpass', wet: 1 }); [1047, 1319, 1568, 2093, 2637].forEach((f, i) => mar(f, .86 + i * .08, .18)); },
  lose: () => { [[392, 0], [349, .24], [330, .48], [262, .76]].forEach(([f, t]) => { mar(f, t, .28); tone(f / 2, t, .4, { v: .2, w: 'triangle' }); }); }
};
function beep(k, a) {
  if (!somOn() || K.cur() !== 'trinca' || navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
  try { if (!AC) audio(new (window.AudioContext || window.webkitAudioContext)()); if (AC.state === 'suspended') AC.resume(); if (k === 'org') orgSom(a); else SND[k](a); } catch { /* sem som */ }
}
const shake = p => { try { if (navigator.vibrate) navigator.vibrate(p); } catch { /* sem vibração */ } };

// ---------- O que fica guardado neste aparelho ----------
// best = recorde de pontos, far = fase mais longe, seen = vezes que cada curiosidade apareceu, first = tema em que a partida começa, st = números das
// medalhas, md = grau já anunciado de cada medalha, day e days = último dia jogado e dias seguidos, mi = andamento das missões do dia, gift = peças de choque ganhas
let S = null;
const sKey = () => 'm_trinca_' + (K.me() ? K.me().id : '');
function load() { S = { best: 0, far: 0, seen: {}, first: 0, st: {}, md: null, day: 0, mi: [0, 0, 0], gift: 0 }; try { Object.assign(S, JSON.parse(localStorage.getItem(sKey()) || '{}')); } catch { /* sem armazenamento */ } if (!WORLDS[S.first]) S.first = 0; if (!S.md) S.md = MEDALS.map(m => grade(m, stat(m[0]))); }
const save = () => { try { localStorage.setItem(sKey(), JSON.stringify(S)); } catch { /* sem armazenamento */ } };
const num = n => n.toLocaleString('pt-BR');
const today = () => { const d = new Date(); return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5); };
const stat = k => (k === 'far' || k === 'best' ? S[k] : k === 'card' ? found() : S.st[k] || 0);
const MAX = { ch: 1, clean: 1, days: 1 }, TIER = ['', 'bronze', 'prata', 'ouro'];
let news = []; // o que a próxima janela anuncia
function newDay() { const d = today(); if (S.day === d) return; const n = S.day === d - 1 ? (S.dn || 0) + 1 : 1; S.day = d; S.dn = n; S.mi = [0, 0, 0]; bump('days', n); }
// Soma (ou guarda o maior) para as medalhas e para as missões do dia; missão cumprida vira uma peça de choque na próxima fase
function bump(k, n = 1) {
  if (!n) return; const add = v => (MAX[k] ? Math.max(v || 0, n) : (v || 0) + n); if (k !== 'card' && !/^(got|won|w\d)$/.test(k)) S.st[k] = add(S.st[k]);
  missions(S.day).forEach((m, i) => { if (m[0] !== k || S.mi[i] >= m[2]) return; S.mi[i] = Math.min(m[2], add(S.mi[i])); if (S.mi[i] < m[2]) return; S.gift++; S.st.mis = (S.st.mis || 0) + 1; toast = `Missão cumprida: ${m[1]}!`; news.push(`<div class="tv-nw"><i class="ok">${ic('check', 26)}</i><span><b>Missão cumprida!</b>${m[1]}. Você ganhou uma peça de choque.</span></div>`); });
}
let toast = '';
const medal = (m, t) => `<i class="tv-md t${t}">${pic(m[4][1], m[4][0])}</i>`;
function award() { MEDALS.forEach((m, i) => { const t = grade(m, stat(m[0])); if (t <= (S.md[i] || 0)) return; S.md[i] = t; news.push(`<div class="tv-nw">${medal(m, t)}<span><b>Medalha de ${TIER[t]}!</b>${m[1]}: ${goal(m, t - 1).toLowerCase()}.</span></div>`); }); }
const goal = (m, t) => { const n = m[3][t], s = m[2].replace('{n}', num(n)); return n > 1 ? s : s.replace('perguntas', 'pergunta').replace('vezes', 'vez'); };
const tell = () => { const h = news.join(''); news = []; if (h) setTimeout(() => beep('star', 2), 700); return h; };
const nMed = () => S.md.reduce((a, b) => a + b, 0);
const found = w => Object.keys(S.seen).filter(k => w == null || k.startsWith(w + '.')).length;

// ---------- Desenhos ----------
document.body.insertAdjacentHTML('beforeend', `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>${WORLDS.map((w, i) => w.art.map((a, o) => `<symbol id="tvp${i}${o}" viewBox="0 0 64 64">${a}</symbol>`).join('')).join('')}</defs></svg>`);
const pic = (t, w = cw) => `<svg viewBox="0 0 64 64" aria-hidden="true"><use href="#tvp${w}${t}"/></svg>`;

// ---------- Cartão em Praticar ----------
function entry() {
  if (!S) load(); $('#tvE').innerHTML = `<a class="tv-e" href="#trinca"><i aria-hidden="true">${pic(1, 0)}${pic(0, 0)}${pic(0, 2)}</i><span><b>Plantão de Três</b><small>${S.best ? `Recorde: ${num(S.best)} pontos` : 'Junte 3 peças do corpo'}</small></span><em>Jogar</em></a>`;
}

// ---------- Partida ----------
let B = null, FX, g = null, L, n0, pts, got, left, tally, helps, clean, on = false, busy = true, sel = -1, cur = -1, size = 48, els = new Map(), tipT, run = 0;
function build() {
  $('#tvH').innerHTML = `<section class="tv-mon" id="tvM"><div><small id="tvS"></small><b id="tvC"></b></div><div class="tv-mv"><b id="tvL"></b><small>jogadas</small></div>
    <div class="tv-pl"><svg viewBox="0 0 300 30" preserveAspectRatio="none" aria-hidden="true">${['', 'id="tvP" pathLength="100" stroke-dasharray="100 200" stroke-dashoffset="100"'].map(a => `<path ${a} d="M2 17H48l6-6 6 6h10l5 8 8-23 8 26 6-11h41l6-6 6 6h10l5 8 8-23 8 26 6-11h41l6-6 6 6h10l5 8 8-23 8 26 6-11h14"/>`).join('')}</svg><span id="tvN"></span></div></section>
    <div id="tvW"><div id="tvB" tabindex="0" role="application" aria-label="Tabuleiro. Use as setas para andar, Enter para escolher e uma seta para trocar."></div><canvas id="tvX" aria-hidden="true"></canvas><div id="tvO" aria-hidden="true"></div></div>
    <div id="tvY" aria-live="polite"></div><div id="tvV" role="dialog" aria-modal="true" aria-label="Plantão de Três" hidden></div>`;
  B = $('#tvB'); FX = $('#tvX').getContext('2d'); size = 0;
  B.addEventListener('pointerdown', down); B.addEventListener('keydown', keys); new ResizeObserver(fit).observe($('#tvW'));
}
const pos = (i, dy = 0) => `translate(${i % W * size}px,${(Math.floor(i / W) + dy) * size}px)`;
function make(q) { const e = document.createElement('div'); e.className = 'tv-p' + (q.s ? ' s' + q.s : ''); e.innerHTML = pic(q.t); e.style.cssText = `width:${size}px;height:${size}px;padding:${size * .06}px`; B.append(e); els.set(q.id, e); return e; }
function draw(from) {
  const live = new Set(g.map(q => q.id)); for (const [id, e] of els) if (!live.has(id)) { e.remove(); els.delete(id); }
  const late = [];
  g.forEach((q, i) => {
    let e = els.get(q.id); const isNew = !e; if (!e) e = make(q);
    if (isNew && from && from[i] !== undefined && !q.made) { e.style.transition = 'none'; e.style.transform = pos(i, from[i] - Math.floor(i / W)); late.push([e, i]); return; }
    if (q.made) { e.style.transition = 'none'; e.firstChild.animate([{ transform: 'scale(0) rotate(-180deg)' }, { transform: 'scale(1.35)', offset: .6 }, { transform: 'none' }], { duration: 420, easing: 'ease-out' }); late.push([e, i]); e.style.transform = pos(i); return; }
    e.classList.toggle('fall', !!from); e.style.transform = pos(i);
  });
  if (late.length) { void B.offsetWidth; for (const [e, i] of late) { e.style.transition = ''; e.classList.add('fall'); e.style.transform = pos(i); } }
  g.forEach(q => { delete q.made; });
}
function fit() {
  if (!B || !$('#tvW').clientWidth) return; const r = $('#tvW'), s = Math.floor(Math.min((r.clientWidth - 10) / W, (r.clientHeight - 14) / H)); if (s < 12) return;
  const cv = $('#tvX'), d = Math.min(2, devicePixelRatio || 1); cv.width = r.clientWidth * d; cv.height = r.clientHeight * d; FX.setTransform(d, 0, 0, d, 0, 0);
  if (s === size) return; size = s; B.style.width = W * s + 'px'; B.style.height = H * s + 'px';
  B.innerHTML = Array.from({ length: N }, (_, i) => `<i class="tv-h" style="left:${i % W * s + 2}px;top:${Math.floor(i / W) * s + 2}px;width:${s - 4}px;height:${s - 4}px"></i>`).join(''); els.clear(); if (g) draw();
}
function hud() {
  const n = Math.min(got, L.need); $('#tvS').textContent = `Fase ${n0} · ${T().name}`; $('#tvC').textContent = num(pts) + ' pontos';
  $('#tvL').textContent = left; $('#tvM').classList.toggle('low', left < 4); $('#tvN').textContent = n + '/' + L.need; $('#tvP').style.strokeDashoffset = 100 - n / L.need * 100;
}
const say = (t, txt) => { $('#tvY').innerHTML = `${t == null ? '' : pic(t)}<span>${txt}</span>`; };
const untip = () => { clearTimeout(tipT); els.forEach(e => e.classList.remove('tip')); };
function tips() {
  untip(); const m = moves(g); if (!m.length) return;
  const show = () => m[0].slice(0, 2).forEach(i => { const e = els.get(g[i].id); if (e) e.classList.add('tip'); });
  if (!S.far && n0 === 1 && !got) show(); else tipT = setTimeout(show, 8000);
}

// ---------- Explosões ----------
let parts = [], raf = 0;
function fxLoop() {
  const cv = $('#tvX'); if (!cv) { raf = 0; return; } FX.clearRect(0, 0, cv.width, cv.height); const now = performance.now();
  parts = parts.filter(p => now < p.t0 + p.d);
  for (const p of parts) {
    const k = (now - p.t0) / p.d; if (k < 0) continue; FX.globalAlpha = 1 - k * k; FX.fillStyle = FX.strokeStyle = p.c;
    if (p.k === 'ring') { FX.lineWidth = p.w * (1 - k); FX.beginPath(); FX.arc(p.x, p.y, p.r * (1 - (1 - k) ** 3), 0, 7); FX.stroke(); }
    else if (p.k === 'beam') { const h = p.w * (1 - k); if (p.v) FX.fillRect(p.x - h / 2, p.y, h, p.r); else FX.fillRect(p.x, p.y - h / 2, p.r, h); }
    else { const s = (now - p.t0) / 1000, x = p.x + p.vx * s, y = p.y + p.vy * s + 520 * s * s; FX.save(); FX.translate(x, y); FX.rotate(p.a + s * 9); const z = p.w * (1 - k * .6); if (p.k === 'bit') FX.fillRect(-z / 2, -z / 4, z, z / 2); else { FX.beginPath(); FX.arc(0, 0, z / 2, 0, 7); FX.fill(); } FX.restore(); }
  }
  FX.globalAlpha = 1; raf = parts.length ? requestAnimationFrame(fxLoop) : 0; if (!raf) FX.clearRect(0, 0, cv.width, cv.height);
}
const fx = p => { if (calm() || parts.length > 420) return; parts.push({ t0: performance.now(), ...p }); if (!raf) raf = requestAnimationFrame(fxLoop); };
const mid = i => [B.offsetLeft + (i % W + .5) * size, B.offsetTop + (Math.floor(i / W) + .5) * size];
function burst(i, t, pow = 1) {
  const [x, y] = mid(i); fx({ k: 'ring', x, y, r: size * (.75 + pow * .25), w: size * .16, c: COL(t), d: 380 });
  for (let n = 0; n < 6 + pow * 3; n++) { const a = Math.random() * 6.3, v = size * (2.2 + Math.random() * 3.4) * (.8 + pow * .3); fx({ k: n % 2 ? 'bit' : 'dot', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - size * 2, a, w: size * (.1 + Math.random() * .15), c: n % 4 ? COL(t) : '#fff', d: 480 + Math.random() * 320 }); }
}
function confetti() { const r = $('#tvW'); for (let n = 0; n < 90; n++) fx({ k: 'bit', x: r.clientWidth * (n % 2 ? .02 : .98), y: r.clientHeight * .75, vx: (n % 2 ? 1 : -1) * (60 + Math.random() * 330), vy: -(320 + Math.random() * 420), a: Math.random() * 6, w: 9 + Math.random() * 7, c: COL(n % 6), d: 1500 + Math.random() * 700 }); }
function quake(p) { if (calm()) return; const f = [{ transform: 'none' }]; for (let i = 0; i < 6; i++) f.push({ transform: `translate(${(Math.random() - .5) * p * (1 - i / 6)}px,${(Math.random() - .5) * p * (1 - i / 6)}px)` }); f.push({ transform: 'none' }); B.animate(f, { duration: 340 }); }
function shout(t, big) { const o = $('#tvO'); o.textContent = t; o.className = big ? 'big' : ''; o.animate([{ opacity: 0, transform: 'scale(.3) rotate(-8deg)' }, { opacity: 1, transform: 'scale(1.18) rotate(2deg)', offset: .28 }, { opacity: 1, transform: 'none', offset: .7 }, { opacity: 0, transform: 'scale(1.2)' }], { duration: 950, easing: 'ease-out' }); }
// As peças da pista voam até o contador
function fly(i, t, n) {
  if (calm() || n > 7) return; const a = B.getBoundingClientRect(), b = $('#tvN').getBoundingClientRect(), e = document.createElement('div'); e.className = 'tv-fl'; e.innerHTML = pic(t);
  const x = a.left + i % W * size, y = a.top + Math.floor(i / W) * size; e.style.cssText = `left:${x}px;top:${y}px;width:${size}px;height:${size}px`; $('#s-trinca').append(e);
  e.animate([{ transform: 'scale(1.1)' }, { transform: `translate(${(b.left - x) * .35}px,${(b.top - y) * .5 + 26}px) scale(1.25)`, offset: .45 }, { transform: `translate(${b.left - x}px,${b.top - y - size * .3}px) scale(.35)` }], { duration: 520 + n * 45, easing: 'ease-in-out' }).onfinish = () => { e.remove(); const c = $('#tvN'); if (c) c.animate([{ transform: 'scale(1.5)' }, { transform: 'none' }], { duration: 180 }); };
}
const PRAISE = ['', '', 'Boa!', 'Que reflexo!', 'Espetacular!', 'Lendário!'];

function start(w = S.first) { run++; S.first = w; newDay(); save(); on = true; pts = 0; helps = 0; clean = 0; news = []; api('POST', '/trinca/start').catch(() => {}); n0 = 0; nextPhase(); if (!S.far) say(null, 'Troque duas peças vizinhas para alinhar 3 iguais. As que balançam mostram uma troca que dá certo.'); }
function nextPhase() {
  n0++; cw = themeOf(S.first, n0); L = phase(n0); got = 0; left = L.moves; tally = Array(6).fill(0); sel = cur = -1; parts = []; hide(); untip();
  g = fresh(L.k); const nz = Math.min(4, streak(clean) + S.gift); S.gift = Math.max(0, S.gift - Math.max(0, nz - streak(clean))); save(); arm(g, nz); els.forEach(e => e.remove()); els.clear(); fit(); draw(); hud(); say(0, n0 < 3 ? `${T().name}: junte ${L.need} peças, quaisquer. Alinhar 4 cria uma peça de choque!` : `Agora é ${T().name}! Junte ${L.need} peças.`); if (nz) { beep('made'); say(0, `${nz > 1 ? `${nz} peças de choque` : 'Uma peça de choque'} para começar! Junte ${L.need} peças.`); } busy = false; tips();
}
// Estouro na tela: peças, raios das especiais, pontos e som
function explode(r, chain, cry) {
  const zap = r.fired.length, pow = zap ? 2 : Math.min(chain - 1, 2); let n = 0;
  for (const i of r.dead) { const t = g[i].t; tally[t]++; els.get(g[i].id).classList.add('pop'); burst(i, t, pow); fly(i, t, n++); }
  for (const [c, s] of r.fired.slice(0, 8)) { const [x, y] = mid(c); fx({ k: 'ring', x, y, r: size * 4.5, w: size * .5, c: '#fff', d: 560 }); if (s === 1) { fx({ k: 'beam', x: B.offsetLeft, y, r: B.offsetWidth, w: size * .8, c: '#fff', d: 380 }); fx({ k: 'beam', v: 1, x, y: B.offsetTop, r: B.offsetHeight, w: size * .8, c: '#fff', d: 380 }); } }
  bump('fire', zap); pts += r.dead.size * 10 * chain; hud(); if (zap) { beep('boom'); shake([40, 30, 60]); quake(18); shout(cry, true); } else beep('pop', [chain - 1 + (r.dead.size > 3 ? 1 : 0), r.dead.size > 5]);
}
async function play(a, b) {
  if (busy || !on || !near(a, b)) return; busy = true; sel = -1; mark(); untip(); const me = run, m = tryMove(g, a, b); beep('swap');
  sw(g, a, b); draw(); await wait(170); if (me !== run) return;
  if (!m.length) { sw(g, a, b); draw(); beep('back'); await wait(190); if (me !== run) return; busy = false; tips(); return; }
  left--; hud(); beep('org', m[0]); say(m[0], T().fact[m[0]]); let chain = 0, r; toast = ''; if (g[a].s && g[b].s) bump('pair');
  while ((r = !chain && power(g, a, b) || blast(g, chain ? [] : [a, b]))) {
    chain++; const zap = r.fired.length; got += r.dead.size; bump('got', r.dead.size); bump('w' + cw, r.dead.size); bump('made', r.made.length); bump('ch', chain);
    explode(r, chain, !zap ? '' : r.dead.size === N ? 'Plantão total!' : r.fired.length > 1 && chain === 1 && g[a].s && g[b].s ? 'Choque duplo!' : 'Choque!');
    if (!zap && chain > 1) { quake(3 + chain * 3); shake(20 + chain * 8); shout(PRAISE[Math.min(chain, 5)], chain > 3); }
    if (r.made.length) beep('made');
    await wait(zap ? 300 : 230); if (me !== run) return; const d = drop(g, r.dead, r.made, L.k); g = d.g; draw(d.from); await wait(300); if (me !== run) return;
  }
  save(); if (toast) { say(null, toast); beep('star', 2); }
  if (got >= L.need) { won(); return; }
  if (left <= 0) { ask(); return; }
  if (!moves(g).length) { g = mix(g) || fresh(L.k); draw(); say(null, 'Misturei as peças para você, sem gastar jogada.'); await wait(260); if (me !== run) return; }
  if (left < 4) beep('low'); busy = false; tips();
}

// ---------- Janelas ----------
function show(h) { const v = $('#tvV'); v.innerHTML = `<div class="tv-bx">${h}</div>`; v.hidden = false; v.scrollTop = 0; const f = v.querySelector('.btn,.tv-op'); if (f) f.focus({ preventScroll: true }); }
function hide() { const v = $('#tvV'); if (v) { v.hidden = true; v.innerHTML = ''; } }
const cardH = (f, tag) => { const c = WORLDS[f.w].clues[f.o][f.n]; return `<div class="tv-rv" style="--c:${WORLDS[f.w].col[f.o]}"><i class="w${f.w}o${f.o}">${pic(f.o, f.w)}</i><small>${tag}${NAME(f.o, f.w)}</small><h2>${c[2]}</h2><p>${c[3]}</p></div>`; };
// Fase vencida: cada jogada que sobrou vira uma peça de choque, estoura tudo, e a peça mais juntada conta uma curiosidade
async function won() {
  const me = run, o = tally.indexOf(Math.max(...tally)), n = left; clean++; bump('won'); bump('clean', clean); if (n0 > S.far) S.far = n0; save();
  if (n) { shout('Plantão extra!', true); await wait(500); if (me !== run) return; const at = arm(g, Math.min(n, 8)); at.forEach(i => els.get(g[i].id).classList.add('s1')); beep('made'); await wait(480); if (me !== run) return; left = 0; pts += n * 50; const r = fire(g, at); explode(r, 1, `+${num(n * 50 + r.dead.size * 10)}`); await wait(750); if (me !== run) return; }
  if (pts > S.best) S.best = pts; const f = fact(cw, o, S.seen), k = key(f.w, f.o, f.n), neu = !S.seen[k]; S.seen[k] = (S.seen[k] || 0) + 1; if (neu) bump('card'); award(); save(); hud(); api('POST', '/trinca/save', { far: n0, pts }).catch(() => {});
  beep('win'); shake([30, 50, 30, 50, 80]); confetti(); shout(`Fase ${n0}!`, true); await wait(1150); if (me !== run) return;
  const nx = WORLDS[themeOf(S.first, n0 + 1)].name; show(`${cardH(f, neu ? 'Carta nova: ' : '')}${tell()}<button class="btn w" data-tv="next">Próxima fase: ${nx}</button>`); beep('org', o);
}
// Sem jogadas: a pergunta que decide se a pessoa volta. Sem internet, sem o banco ativado ou no máximo de perguntas do dia, usa uma das curiosidades.
let Q = null;
function localQ() {
  const l = T().clues.flatMap((a, o) => a.map((c, n) => ({ o, c, s: S.seen[key(cw, o, n)] || 0, r: Math.random() }))).sort((a, b) => (b.s > 0) - (a.s > 0) || a.r - b.r)[0];
  const os = [l.o, ...[0, 1, 2, 3, 4, 5].filter(x => x !== l.o).sort(() => Math.random() - .5).slice(0, 3)].sort(() => Math.random() - .5);
  return { text: l.c[1].replace(/[.?]?$/, '?'), options: os.map(o => NAME(o)), subject: T().name, right: os.indexOf(l.o), explain: l.c[3] };
}
async function ask() {
  const me = run; beep('lose'); shake(120); await wait(500); if (me !== run) return; show('<h2>Acabaram as jogadas!</h2><p>Preparando a sua pergunta…</p>');
  let q = null; try { q = await Promise.race([api('POST', '/trinca', { theme: cw, step: helps }), new Promise((_, no) => setTimeout(no, 8000))]); } catch { /* usa a do aparelho */ }
  if (me !== run) return; Q = q && q.options ? q : localQ();
  show(`<h2>Sua última chance!</h2><p class="tv-hp">Acerte e volte com mais ${BACK} jogadas. Faltam ${L.need - got} peças.</p><small class="tv-sj">${esc(Q.subject)}</small><p class="tv-q" id="tvQ">${esc(Q.text)}</p><div class="tv-os" role="group" aria-labelledby="tvQ">${Q.options.map((o, i) => `<button class="tv-op" data-tv="op" data-o="${i}">${esc(o)}</button>`).join('')}</div><p class="err" id="tvQe" role="alert" hidden></p>`); beep('low');
}
async function answer(i) {
  const me = run, q = Q, bs = [...document.querySelectorAll('.tv-op')]; if (!q || q.sent) return; q.sent = true; $('#tvQe').hidden = true; bs.forEach((b, k) => { b.disabled = true; b.classList.toggle('on', k === i); });
  let d = q; if (q.right == null) { try { d = await api('POST', '/trinca/answer', { opt: i }); } catch (e) { if (me !== run) return; q.sent = false; bs.forEach(b => { b.disabled = false; b.classList.remove('on'); }); const x = $('#tvQe'); x.textContent = e.message; x.hidden = false; return; } }
  if (me !== run) return; const ok = d.right === i; Q = null; bs.forEach((b, k) => { b.classList.toggle('ok', k === d.right); b.classList.toggle('no', k === i && !ok); });
  if (ok) { beep('clue'); shake([25, 40, 25]); helps++; clean = 0; bump('back'); award(); save(); } else { beep('bad'); shake(200); on = false; }
  const x = document.querySelector('.tv-bx'); x.querySelector('h2').textContent = ok ? 'Você voltou!' : 'Game over'; x.querySelector('.tv-hp').textContent = ok ? `Mais ${BACK} jogadas para você.` : `A certa era: ${q.options[d.right]}.`;
  x.insertAdjacentHTML('beforeend', `${d.explain ? `<p class="tv-ex">${esc(d.explain)}</p>` : ''}<button class="btn w" data-tv="${ok ? 'back' : 'over'}">${ok ? 'Voltar ao jogo' : 'Ver meu resultado'}</button>`); const b = x.querySelector('.btn'); b.focus({ preventScroll: true }); b.scrollIntoView({ block: 'nearest' });
}
function back() { left = BACK; hide(); hud(); if (!moves(g).length) { g = mix(g) || fresh(L.k); draw(); } say(null, `Você voltou! Faltam ${L.need - got} peças.`); busy = false; tips(); }
function over() {
  const rec = pts > S.best; if (rec) { S.best = pts; confetti(); beep('win'); } if (n0 > S.far) S.far = n0; award(); save(); busy = true; g = null; const me = run; api('POST', '/trinca/save', { far: n0, pts }).then(d => { const e = $('#tvPos'); if (me === run && e && d.pos) { e.textContent = `Você está em ${d.pos}º no ranking da semana.`; e.hidden = false; } }).catch(() => {});
  show(`<h2>${rec ? 'Novo recorde!' : 'Fim de jogo'}</h2><div class="tv-sc"><span><b>${num(pts)}</b><small>pontos</small></span><span><b>${n0}</b><small>${n0 === 1 ? 'fase' : 'fases'}</small></span><span><b>${helps}</b><small>${helps === 1 ? 'volta' : 'voltas'}</small></span></div>${rec ? '' : `<p>Seu recorde é ${num(S.best)} pontos.</p>`}<p class="tv-bn" id="tvPos" role="status" hidden></p>${tell()}<button class="btn w" data-tv="again">Jogar de novo</button><button class="btn gh w" data-tv="rank">Ver ranking</button><button class="btn gh w" data-tv="menu">Voltar ao início</button>`);
}
const themes = (at, a) => `<div class="tv-wd" role="group" aria-label="Temas">${WORLDS.map((x, i) => `<button data-tv="${a}" data-w="${i}" class="${i === at ? 'on' : ''}" aria-pressed="${i === at}">${pic(0, i)}<span>${x.name}</span></button>`).join('')}</div>`;
function menu() {
  newDay(); save(); const ms = missions(S.day);
  show(`${S.best ? '' : `<div class="tv-hi" aria-hidden="true">${pic(1, 0)}${pic(0, 0)}${pic(4, 1)}${pic(0, 2)}</div>`}<h2>Plantão de Três</h2>${S.best ? `<div class="tv-sc"><span><b>${num(S.best)}</b><small>recorde</small></span><span><b>${S.far}</b><small>fase mais longe</small></span></div>` : '<p>Junte 3 peças, à vontade. Acabaram as jogadas? Acerte uma pergunta e volte. Errou, é game over.</p>'}${themes(S.first, 'first')}<button class="btn w" data-tv="again">Jogar</button>
    <h3>Missões de hoje</h3><ul class="tv-ms">${ms.map((m, i) => `<li class="${S.mi[i] >= m[2] ? 'ok' : ''}"><span>${m[1]}</span><b>${S.mi[i] >= m[2] ? ic('check', 20) + '<span class="sr">feita</span>' : S.mi[i] + '/' + m[2]}</b><i style="width:${S.mi[i] / m[2] * 100}%"></i></li>`).join('')}</ul><small class="tv-sj">Cada missão dá uma peça de choque.</small>
    <button class="btn gh w" data-tv="rank">${ic('trophy', 20)}Ranking</button><div class="tv-2"><button class="btn gh" data-tv="medals">Medalhas<small>${nMed()} de ${MEDALS.length * 3}</small></button><button class="btn gh" data-tv="cards">Cartas<small>${found()} de ${NCL}</small></button></div>`);
}
// Ranking só deste jogo: fase mais longe, depois pontos
async function rank(all = false) {
  const me = run, tab = (k, t) => `<button data-tv="rk" data-w="${k}" class="${all === !!k ? 'on' : ''}" aria-pressed="${all === !!k}">${t}</button>`;
  show(`<h2>Quem foi mais longe</h2><div class="jg-ch" role="group" aria-label="Período">${tab(0, 'Esta semana')}${tab(1, 'Geral')}</div><div id="tvR" aria-live="polite"><p>Carregando…</p></div><button class="btn w" data-tv="menu">Voltar</button>`);
  const box = $('#tvR'); let h; try {
    const d = await api('GET', '/trinca/rank?all=' + (all ? 1 : 0)), l = d.list;
    h = (l.length ? `<div class="jg-rks">${l.map(r => `<a href="#perfil/${esc(r.user.id)}" class="jg-rk ${r.me ? 'me' : ''}"><b class="${r.pos < 4 ? 'tv-p' + r.pos : ''}">${r.pos}</b>${av(r.user, 36)}<span><b>${r.me ? 'Você' : esc(r.user.name)}</b><small>${r.user.faculty ? `<span class="fx">${esc(r.user.faculty)}</span>` : ''}</small></span><em>Fase ${r.far}<small>${num(r.pts)} pts</small></em></a>`).join('')}</div>` : '<p>Ninguém jogou ainda. Seja o primeiro!</p>')
      + `<p class="jg-nt">${d.hidden ? 'Você saiu do ranking no Jogo de quiz e também não aparece aqui.' : all ? 'A melhor partida de cada um.' : 'Recomeça toda segunda-feira.'}</p>`;
  } catch (e) { h = `<p>${esc(e.message)}</p>`; }
  if (me === run && box.isConnected) box.innerHTML = h;
}
function medals() {
  show(`<h2>Medalhas</h2><p>${nMed()} de ${MEDALS.length * 3}. Cada uma tem bronze, prata e ouro.</p><ul class="tv-ls">${MEDALS.map((m, i) => { const t = S.md[i] || 0, v = stat(m[0]), to = m[3][Math.min(t, 2)]; return `<li>${medal(m, t)}<span><b>${m[1]}${t ? ` <em class="t${t}">${TIER[t]}</em>` : ''}</b>${goal(m, Math.min(t, 2))}${t > 2 ? '' : `<small>${num(Math.min(v, to))} de ${num(to)}</small><u><i style="width:${Math.min(100, v / to * 100)}%"></i></u>`}</span></li>`; }).join('')}</ul><button class="btn w" data-tv="menu">Voltar</button>`);
}
function cards(w = S.first) {
  const X = WORLDS[w], l = X.clues.flatMap((a, o) => a.map((c, n) => ({ o, c, k: key(w, o, n) }))).filter(x => S.seen[x.k]);
  show(`<h2>Minhas cartas</h2>${themes(w, 'cw')}<p>${found(w)} de ${X.clues.flat().length} em ${X.name}. Cada fase vencida abre uma.</p>${l.length ? `<ul class="tv-ls">${l.map(x => `<li>${pic(x.o, w)}<span><small>${NAME(x.o, w)}</small><b>${x.c[2]}</b>${x.c[3]}</span></li>`).join('')}</ul>` : ''}<button class="btn w" data-tv="menu">Voltar</button>`);
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-tv]'); if (!b || b.disabled) return; const w = +b.dataset.w;
  switch (b.dataset.tv) {
  case 'next': nextPhase(); break;
  case 'op': answer(+b.dataset.o); break;
  case 'back': back(); break;
  case 'over': over(); break;
  case 'again': start(); break;
  case 'menu': menu(); break;
  case 'cards': cards(); break;
  case 'medals': medals(); break;
  case 'rank': rank(); break;
  case 'rk': rank(!!w); document.querySelector('.tv-bx .on').focus({ preventScroll: true }); break;
  case 'first': S.first = w; save(); menu(); document.querySelector('.tv-wd .on').focus({ preventScroll: true }); break;
  case 'cw': cards(w); document.querySelector('.tv-wd .on').focus({ preventScroll: true }); break;
  }
});

// ---------- Toque e teclado ----------
function mark() { g.forEach((q, i) => { const e = els.get(q.id); if (e) { e.classList.toggle('sel', i === sel); e.classList.toggle('cur', i === cur); } }); }
let dr = null;
function down(e) {
  if (busy) return; const r = B.getBoundingClientRect(), x = Math.floor((e.clientX - r.left) / size), y = Math.floor((e.clientY - r.top) / size); if (x < 0 || y < 0 || x >= W || y >= H) return; const i = y * W + x; cur = -1;
  if (sel >= 0 && near(sel, i)) { dr = null; play(sel, i); return; } dr = { i, x: e.clientX, y: e.clientY, was: sel === i }; sel = i; mark();
}
addEventListener('pointermove', e => {
  if (!dr || busy) return; const x = e.clientX - dr.x, y = e.clientY - dr.y, i = dr.i; if (Math.max(Math.abs(x), Math.abs(y)) < size * .36) return;
  const j = Math.abs(x) > Math.abs(y) ? i + Math.sign(x) : i + Math.sign(y) * W; dr = null; if (near(i, j)) play(i, j); else { sel = -1; mark(); }
});
addEventListener('pointerup', () => { if (dr && dr.was) { sel = -1; mark(); } dr = null; }); addEventListener('pointercancel', () => { dr = null; });
function keys(e) {
  const v = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -W, ArrowDown: W }[e.key]; if (busy || !v && e.key !== 'Enter' && e.key !== ' ') return; e.preventDefault();
  if (cur < 0) { cur = 24; mark(); return; } if (!v) { sel = sel === cur ? -1 : cur; mark(); return; }
  const j = cur + v; if (!near(cur, j)) return; if (sel === cur) { cur = j; play(sel, j); } else { cur = j; mark(); }
}

function home() {
  if (!B) build(); if (!S) load(); const b = $('#tvSom'); b.innerHTML = ic(somOn() ? 'sound' : 'mute', 22); b.setAttribute('aria-label', somOn() ? 'Desligar o som do jogo' : 'Ligar o som do jogo'); b.setAttribute('aria-pressed', somOn());
  if (on) { fit(); if (!busy) tips(); } else if ($('#tvV').hidden) { cw = S.first; n0 = 1; L = phase(1); pts = got = 0; left = L.moves; g = fresh(L.k); fit(); draw(); hud(); say(null, 'Junte 3 iguais.'); busy = true; menu(); }
}
// Saiu da tela: a partida fica como estava e continua quando a pessoa volta
function stop() { clearTimeout(tipT); dr = null; }
window.M_TRINCA_ON = () => K.cur() === 'trinca' && on; // não atualizar o app no meio da partida
return { entry, home, stop, reset() { stop(); run++; on = false; busy = true; g = null; Q = null; S = null; hide(); $('#tvE').innerHTML = ''; } };
};
