'use strict';
// Ronda Vital (#ronda): labirinto de comer visto de cima. A Catarina come as vitaminas, foge dos vilões da fase e, quando come a seringa, fica brava e pega todos eles.
// Seis fases, cada uma dentro de um lugar do corpo, com o órgão vivo no meio. Ao vencer a fase vem algo para estudar; pergunta, só quando as vidas acabam, e só para quem quiser. Não entra em ranking.
// Recorde e fases abertas ficam só neste aparelho. Fases, cores e textos: ronda-dados.js. Desenhos e música: arte/ronda.

// ---------- Labirinto (sem tela, para poder testar) ----------
// 7 x 12 cruzamentos, igual dos dois lados, com o lugar do órgão vazio no meio. Todo caminho se liga e não há beco sem saída.
const RONDA = (() => {
const W = 14, NR = 12, H = NR * 2 - 1, TUN = 14, MEIO = [37, 38, 39, 44, 45, 46]; // MEIO = cruzamentos (y * 7 + x) onde fica o órgão
const DIRS = [[0, -1], [-1, 0], [0, 1], [1, 0]], INI = [6, 16], PORTA = [6, 8], SEEDS = [4, 9, 5, 12, 7, 3];
const seeded = s => () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const shuffle = (a, r = Math.random) => { a = [...a]; for (let i = a.length; i > 1;) { const j = Math.floor(r() * i--);[a[i], a[j]] = [a[j], a[i]]; } return a; };
const wrap = x => (x + W) % W;
function maze(seed) {
  const r = seeded(seed), N = NR * 7, fora = new Set(MEIO), E = new Map(), add = (a, b) => { if (!fora.has(a) && !fora.has(b)) E.set(a * 100 + b, [a, b]); };
  for (let y = 0; y < NR; y++) for (let x = 0; x < 7; x++) { if (x < 6) add(y * 7 + x, y * 7 + x + 1); if (y < NR - 1) add(y * 7 + x, y * 7 + x + 7); }
  const m = n => Math.floor(n / 7) * 7 + 6 - n % 7, flip = ([a, b]) => { a = m(a); b = m(b); return Math.min(a, b) * 100 + Math.max(a, b); };
  // tudo ligado e nenhuma passagem única (ponte)
  const bom = () => { const adj = Array.from({ length: N }, () => []); for (const [k, [a, b]] of E) { adj[a].push([b, k]); adj[b].push([a, k]); } const num = [], low = []; let c = 0, ok = true; const dfs = (v, p) => { num[v] = low[v] = ++c; for (const [w, k] of adj[v]) { if (k === p) continue; if (num[w]) low[v] = Math.min(low[v], num[w]); else { dfs(w, k); low[v] = Math.min(low[v], low[w]); if (low[w] > num[v]) ok = false; } } }; dfs(0, -1); return ok && c === N - fora.size; };
  let g = 0; for (const [k, e] of shuffle([...E], r)) { if (g >= 30) break; if (!E.has(k)) continue; const f = flip(e), h = E.get(f), n = E.size; E.delete(k); E.delete(f); if (bom()) g += n - E.size; else { E.set(k, e); E.set(f, h); } }
  const open = new Set(), edges = [...E.values()]; for (const [a, b] of edges) { for (const q of [a, b]) open.add(Math.floor(q / 7) * 2 * W + q % 7 * 2); open.add((Math.floor(a / 7) + Math.floor(b / 7)) * W + a % 7 + b % 7); }
  open.add(TUN * W + 13); return { open, edges };
}
const livre = (L, x, y) => y >= 0 && y < H && L.open.has(y * W + wrap(x)) && (y === TUN || (x >= 0 && x < W - 1));
return { W, H, TUN, DIRS, INI, PORTA, SEEDS, seeded, shuffle, wrap, maze, livre };
})();
if (typeof module !== 'undefined') module.exports = RONDA;

if (typeof window !== 'undefined') window.M_RONDA = K => {
const { $, esc, ic } = K, { W, H, TUN, DIRS, INI, PORTA, SEEDS, seeded, shuffle, wrap, maze, livre } = RONDA, { FASES, VOLTA, SONS, PREMIOS } = RONDA_DADOS, NF = FASES.length;
const num = n => n.toLocaleString('pt-BR'), calm = matchMedia('(prefers-reduced-motion:reduce)').matches, arq = K.arq || (f => f), LET = ['A', 'B', 'C'];

// ---------- Guardado no aparelho ----------
let S = null, dono = null;
const key = () => 'm_ronda_' + (K.me() ? K.me().id : 0);
function load() { const k = key(); if (S && dono === k) return; let d = null; try { d = JSON.parse(localStorage.getItem(k)); } catch { /* sem armazenamento */ } dono = k; S = { rec: d && +d.rec || 0, far: Math.min(NF, Math.max(0, d && Math.floor(+d.far) || 0)), jogo: d && d.jogo || null, q: d && d.q || {}, e: d && d.e || {}, l: d && d.l || {}, w: d && Array.isArray(d.w) ? d.w : FASES.map((_, i) => i).filter(i => d && i < +d.far), z: d && +d.z || 0, u: d && Number.isInteger(d.u) ? d.u : -1 }; if (K.todas) S.far = NF; sel = Math.min(S.far, NF - 1); if (S.far >= NF) sel = 0; }
// Prêmios: w = fases já vencidas, z = fases vencidas sem perder vida, u = o que ela está usando (-1 = nada)
const tem = i => (i < NF ? S.w.includes(i) : i === NF ? S.w.length >= NF : S.z >= PREMIOS[i].n), meus = () => PREMIOS.map((_, i) => i).filter(tem), uso = () => (S && S.u >= 0 && S.u < PREMIOS.length && tem(S.u) ? S.u : -1);
const save = () => { try { localStorage.setItem(dono, JSON.stringify(S)); } catch { /* sem armazenamento */ } };

// A partida em andamento também fica guardada: se o celular fechar o app, ela volta em pausa
function guarda() {
  if (!S || !G.f || G.dono !== dono || G.st === 'home') return; const venceu = G.ganhou; recorde();
  S.jogo = G.st === 'over' || (G.vidas < 1 && !G.chance) ? null : { n: G.nivel + (venceu ? 1 : 0), p: G.pts, v: G.vidas, ...(venceu ? {} : { f: [...G.food], c: [...G.vac], s: G.salvou ? 1 : 0, m: G.limpa ? 0 : 1 }) }; save();
}
function retoma() {
  const j = S.jogo, int = (x, a, b) => Number.isInteger(x) && x >= a && x <= b; S.jogo = null; if (!j || !int(j.n, 0, 999) || !int(j.p, 0, 1e8) || !int(j.v, 0, 3)) return false;
  novo(j.n % NF, j.n); G.pts = j.p; G.vidas = j.v; G.salvou = !!j.s; G.limpa = !j.m;
  if (Array.isArray(j.f) && Array.isArray(j.c)) { const f = j.f.filter(x => G.food.has(x)), c = j.c.filter(x => G.vac.has(x)); if (f.length) { G.food = new Set(f); G.vac = new Set(c); cena(); } }
  hud(); if (G.vidas) pausa(); else acabou(); return true;
}

// ---------- Som, música e vibração ----------
const lig = k => { try { return localStorage.getItem(k) !== '0'; } catch { return true; } }, somOn = () => lig('m_som'), musOn = () => lig('m_mus');
let AC = null, OUT, sp = null, vibrou = false; const mus = {}; let toca = null, bravaN = null;
const aqui = () => K.cur() === 'ronda' && !document.hidden;
function wake() { if (!somOn()) return; try { if (!AC) { AC = new (window.AudioContext || window.webkitAudioContext)(); OUT = AC.createDynamicsCompressor(); OUT.threshold.value = -14; OUT.ratio.value = 4; OUT.connect(AC.destination); } if (AC.state !== 'running') AC.resume(); if (!sp) { sp = pega('sons'); sp.catch(() => { sp = null; }); } } catch { /* sem som */ } }
const pega = n => (K.som ? K.som(n) : fetch(arq(`ronda-${n}.mp3`)).then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); })).then(b => new Promise((ok, no) => AC.decodeAudioData(b, ok, no)));
let spB = null;
function som(n, v = .9) { if (!somOn() || !AC || !aqui()) return; if (!spB) { if (sp) sp.then(b => { spB = b; }).catch(() => { }); if (!spB) return; } const [t, d] = SONS[n], s = AC.createBufferSource(), g = AC.createGain(); s.buffer = spB; g.gain.value = v; s.connect(g).connect(OUT); s.start(0, t, d); }
const buf = n => mus[n] || (mus[n] = pega(n).catch(e => { setTimeout(() => { delete mus[n]; }, 5000); throw e; }));
function solta(n, cb) { buf(n).then(b => { const s = AC.createBufferSource(), g = AC.createGain(); s.buffer = b; s.loop = true; s.loopStart = .25; s.loopEnd = .25 + VOLTA[n]; g.gain.value = 0; s.connect(g).connect(OUT); if (cb({ n, s, g })) { s.start(0, .25); } musica(); /* o jogo pode ter mudado enquanto a música chegava */ }).catch(() => { /* sem música */ }); }
const cala = (x, t = .3) => { try { x.g.gain.cancelScheduledValues(AC.currentTime); x.g.gain.setTargetAtTime(0, AC.currentTime, t); x.s.stop(AC.currentTime + t * 6); } catch { /* já parou */ } };
// A música da fase continua por baixo, calada, enquanto a Catarina está brava
function musica() {
  const quer = somOn() && musOn() && aqui() && !!cvA && !!AC, n = 'musica' + G.nivel % 2, brava = quer && G.livre > 0 && G.st === 'play';
  if (toca && (!quer || toca.n !== n)) { cala(toca); toca = null; for (const k in mus) if (k !== n && k !== 'brava') delete mus[k]; } // guarda uma música por vez, para poupar memória
  if (bravaN && !brava) { cala(bravaN, .12); bravaN = null; }
  if (!quer) return; const vol = brava ? .0001 : ['play', 'ready', 'home'].includes(G.st) ? .34 : .15;
  if (toca) toca.g.gain.setTargetAtTime(vol, AC.currentTime, .15); else if (!musica.vai) { musica.vai = true; solta(n, x => { musica.vai = false; if (toca || !(somOn() && musOn() && aqui()) || n !== 'musica' + G.nivel % 2) return false; toca = x; return true; }); setTimeout(() => { musica.vai = false; }, 4000); }
  if (bravaN) bravaN.g.gain.setTargetAtTime(.4, AC.currentTime, .12);
  if (brava && !bravaN && !musica.bv) { musica.bv = true; solta('brava', x => { musica.bv = false; if (bravaN || !(G.livre > 0 && G.st === 'play' && somOn() && musOn() && aqui())) return false; bravaN = x; return true; }); setTimeout(() => { musica.bv = false; }, 1500); }
}
const vib = p => { try { if (aqui() && navigator.vibrate && lig('m_vib')) { vibrou = true; navigator.vibrate(p); } } catch { /* sem vibração */ } };

// ---------- Estado e regras ----------
const G = { st: 'home', nivel: 0, pts: 0, vidas: 3, todas: [], vistas: new Set(), v: [], food: new Set(), vac: new Set(), livre: 0 };
let L, clock = 0, sel = 0;
const open = (x, y) => livre(L, x, y), pos = e => [e.x + e.dx * e.t, e.y + e.dy * e.t];
const near = (a, b) => { const [x, y] = pos(a), [u, v] = pos(b); let d = Math.abs(x - u); d = Math.min(d, W - d); return Math.hypot(d, y - v); };
// Dificuldade: a primeira fase é folgada e aperta aos poucos até a sexta. Depois dela, na segunda volta, segue subindo.
const folga = () => Math.max(0, 1 - G.nivel / 5); // 1 na primeira fase, 0 da sexta em diante
const quantos = () => Math.min(4, 3 + Math.floor(G.nivel / 3)); // vilões na fase: 3, 3, 3 e depois 4
const vacina = () => Math.max(4.5, 7 + 2 * folga() - Math.max(0, G.nivel - 5) * .35); // segundos brava: 9 na primeira, 7 na sexta
const volta = () => 6 + 4 * folga() - (G.nivel > 5 ? 1 : 0), AVISO = 1.2; // segundos fora, contados depois que ela se acalma: 10 na primeira, 6 na sexta. AVISO = tempo em que ele cresce na porta antes de sair
const ritmo = () => Math.min(.95, .7 + G.nivel * .026 - .08 * folga()); // velocidade do vilão perto da dela
const speed = () => 5.6 + Math.min(1.2, G.nivel * .1);
function fase(n) {
  G.nivel = n; G.f = FASES[n % NF]; L = maze(SEEDS[n % NF]); G.salvou = G.ganhou = G.chance = false; G.limpa = true; G.novos = []; G.livre = 0; G.seq = 0;
  G.vac = new Set([[0, 0], [12, 0], [0, 20], [12, 20]].map(([x, y]) => y * W + x));
  G.food = new Set([...L.open].filter(f => !G.vac.has(f) && f !== INI[1] * W + INI[0] && f !== TUN * W + 13)); G.total = G.food.size;
  lugar(); cena(); hud(); musica();
}
function lugar() {
  G.p = { x: INI[0], y: INI[1], dx: 0, dy: 0, t: 0, pula: true }; if (!(clock - G.hq < .6)) G.quer = null; const n = quantos();
  G.v = Array.from({ length: n }, (_, i) => ({ i, x: PORTA[0], y: PORTA[1], dx: 0, dy: 0, t: 0, solta: clock + (G.st === 'home' ? 0 : 1.2) + i * 1.7, medo: false, fora: 0, pula: true }));
}
const TARDE = .12, VENCE = .9; // segundos: quanto se pode atrasar na esquina, e até quando um pedido sem saída fica guardado
function step(dt) {
  if (G.st === 'pause') return; // o relógio para junto, senão os vilões saem todos de uma vez
  clock += dt; const demo = G.st === 'home';
  if (G.st === 'ready' && clock > G.ate) { G.st = 'play'; musica(); }
  if (G.st === 'dead' && clock > G.ate) return depois();
  if (G.st === 'win' && clock > G.ate) return venceu();
  if (G.st !== 'play' && !demo) return;
  const p = G.p, s = demo ? 3.6 : speed();
  if (G.livre > 0) { G.livre -= dt; if (G.livre <= 0) { G.livre = 0; G.v.forEach(v => { v.medo = false; }); musica(); } }
  if (demo && !p.dx && !p.dy) passeia(p);
  if (G.quer) {
    const [dx, dy] = G.quer, anda = p.dx || p.dy;
    if (anda && dx === -p.dx && dy === -p.dy) { p.x = wrap(p.x + p.dx); p.y += p.dy; p.dx = dx; p.dy = dy; p.t = 1 - p.t; }
    else if ((dx !== p.dx || dy !== p.dy) && p.t < s * TARDE && open(p.x + dx, p.y + dy)) { p.dx = dx; p.dy = dy; p.t = Math.min(.2, p.t * .5); } // virou um tiquinho depois da esquina: vale
    else if (anda && (dx !== p.dx || dy !== p.dy)) { if (G.q0 !== G.quer) { G.q0 = G.quer; G.qt = 0; } if ((G.qt += dt) > VENCE) G.quer = null; } // pedido velho não vira sozinho lá na frente
  }
  move(p, s * dt, demo ? () => passeia(p) : chega);
  for (const v of G.v) {
    if (G.st !== 'play' && !demo) return;
    if (v.fora > 0) { if (G.livre > 0 && v.fora < volta() - 1) continue; /* com ela brava, ninguém volta */ v.fora -= dt; if (v.fora <= AVISO && v.fora + dt > AVISO && Math.hypot(p.x - PORTA[0], p.y - PORTA[1]) < 3 && v.mais < 2) { v.fora += .3; v.mais += .3; } if (v.fora <= 0) { v.x = PORTA[0]; v.y = PORTA[1]; v.dx = v.dy = v.t = v.fora = 0; v.medo = false; } continue; }
    if (v.solta > clock) continue; if (!v.dx && !v.dy) pensa(v);
    move(v, s * dt * (demo ? [.9, .82, .74, .66][v.i] : v.medo ? .5 : v.y === TUN && (v.x < 1 || v.x > 11) ? .5 : ritmo()), () => pensa(v));
    if (!demo && near(v, p) < .72) { if (v.medo) pegaVilao(v); else return perde(); }
  }
}
function move(e, d, cb) { if (!e.dx && !e.dy) return; e.t += d; while (e.t >= 1) { e.t -= 1; e.x = wrap(e.x + e.dx); e.y += e.dy; cb(); if ((G.st !== 'play' && G.st !== 'home') || (!e.dx && !e.dy)) { e.t = 0; return; } } }
function passeia(p) { const ops = DIRS.filter(([a, b]) => open(p.x + a, p.y + b) && wrap(p.x + a) !== 13 && !(a === -p.dx && b === -p.dy && (p.dx || p.dy)));[p.dx, p.dy] = ops.find(([a, b]) => a === p.dx && b === p.dy && Math.random() < .4) || ops[Math.floor(Math.random() * ops.length)]; }
function chega() {
  const p = G.p, f = p.y * W + p.x;
  if (G.food.delete(f)) { G.pts += 10; tira(f); som('come' + G.food.size % 2, .5); hud(); }
  else if (G.vac.delete(f)) {
    G.pts += 50; G.livre = vacina(); G.seq = 0; G.v.forEach(v => { if (v.fora <= 0 && v.solta <= clock) { v.medo = true; } });
    faisca(p.x, p.y, '#5affd6', 18); som('seringa'); vib([30, 30, 60]); hud(); diz('Agora ela ficou brava!'); musica();
  }
  if (G.quer && open(p.x + G.quer[0], p.y + G.quer[1])) [p.dx, p.dy] = G.quer; else if (!open(p.x + p.dx, p.y + p.dy)) p.dx = p.dy = 0;
  if (!G.food.size) {
    G.st = 'win'; G.ganhou = true; G.ate = clock + 2; p.dx = p.dy = p.t = 0; G.livre = 0; if (G.nivel + 1 > S.far) S.far = Math.min(NF, G.nivel + 1); const tinha = meus(); if (!S.w.includes(G.nivel % NF)) S.w.push(G.nivel % NF); if (G.limpa) S.z++; G.novos = meus().filter(i => !tinha.includes(i)); recorde(); save();
    som('vence'); vib([40, 40, 40, 40, 120]); diz(`${G.f.nome}: fase vencida!`); musica();['#ff4f9a', '#ffd23e', '#4fb0ff', '#5affd6', '#ffffff'].forEach(c => faisca(p.x, p.y, c, 14, 1.6));
  }
}
// Cada vilão tem um jeito: 0 vai direto, 1 corta o caminho, 2 vigia as seringas, 3 vai e volta. De tempos em tempos todos se espalham.
function pensa(v) {
  const p = G.p, ops = DIRS.filter(([dx, dy]) => open(v.x + dx, v.y + dy) && !(dx === -v.dx && dy === -v.dy && (v.dx || v.dy))); let a = [p.x, p.y];
  if (v.i === 1) a = [p.x + p.dx * 4, p.y + p.dy * 4]; if (v.i === 2 && G.vac.size && near(v, p) > 4) { const q = [...G.vac], f = q[Math.floor(clock / 7) % q.length]; a = [f % W, Math.floor(f / W)]; } if (v.i === 3 && clock % 12 < 6) a = [12 - p.x, H - 1 - p.y];
  if (G.st === 'home' || (clock + v.i * 3) % 22 < 7) a = [[12, 0], [0, 0], [12, H - 1], [0, H - 1]][(v.i + (G.st === 'home' ? Math.floor(clock / 6) : 0)) % 4];
  const d = o => Math.hypot(v.x + o[0] - a[0], v.y + o[1] - a[1]), far = o => -Math.hypot(v.x + o[0] - p.x, v.y + o[1] - p.y);
  const m = v.medo ? (Math.random() < .6 ? ops.sort((x, y) => far(x) - far(y))[0] : ops[Math.floor(Math.random() * ops.length)]) : ops.sort((x, y) => d(x) - d(y))[0];
  if (m) [v.dx, v.dy] = m; else { v.dx = -v.dx; v.dy = -v.dy; }
}
function pegaVilao(v) { G.seq++; const n = 200 * G.seq, [x, y] = pos(v); G.pts += n; v.de = [x, y]; v.fora = volta(); v.mais = 0; v.medo = false; v.dx = v.dy = v.t = 0; faisca(x, y, '#ffffff', 10); faisca(x, y, '#7cc4ff', 10); pop('+' + n, x, y); som('virus'); vib(40); hud(); }
function perde() { G.st = 'dead'; G.ate = clock + 1.7; G.vidas--; G.limpa = false; G.livre = 0; G.v.forEach(v => { v.medo = false; }); som('morre'); vib([80, 50, 140]); hud(); musica(); }
function pronto(s, novaFase) { fecha(); G.st = 'ready'; G.ate = clock + s; if (novaFase) mostra(); som('pronto', .6); musica(); }
function depois() { if (G.vidas > 0) { lugar(); return pronto(1.2); } if (G.salvou) return fim(); G.salvou = true; acabou(); }

// ---------- Pergunta: só quando as vidas acabam, e só se a pessoa quiser ----------
// Sempre do tema da fase, com perguntas próprias (ronda-dados.js). A que a pessoa errou volta quando ela responder de novo nessa mesma fase.
function sorteia() {
  const i = G.nivel % NF, q = G.f.q, u = (S.q[i] ||= []).filter(k => q[k]), e = (S.e[i] ||= []).filter(k => q[k] && !G.vistas.has(q[k])); let l = q.map((_, k) => k).filter(k => !u.includes(k)); if (!l.length) { u.length = 0; l = q.map((_, k) => k).filter(k => !G.vistas.has(q[k])); if (!l.length) l = q.map((_, k) => k); }
  const volta = e.length > 0, k = volta ? e[0] : l[Math.floor(Math.random() * l.length)], o = shuffle([0, 1, 2]); if (!u.includes(k)) u.push(k); S.q[i] = u; G.vistas.add(q[k]); save(); return { i, k, volta, t: q[k].q, op: o.map(j => q[k].a[j]), c: o.indexOf(0), w: q[k].w };
}
// Ao vencer: uma informação nova do tema para estudar. Só repete depois de mostrar todas.
function estudo() { const i = G.nivel % NF, e = G.f.e, u = (S.l[i] ||= []).filter(k => e[k]); let l = e.map((_, k) => k).filter(k => !u.includes(k)); if (!l.length) { l = e.map((_, k) => k).filter(k => k !== u[u.length - 1]); u.length = 0; } const k = l[Math.floor(Math.random() * l.length)]; u.push(k); S.l[i] = u; save(); return e[k]; }
// Prêmio novo: um cartão para cada, antes do que estudar
function ganhou(i) {
  G.st = 'card'; musica(); const q = PREMIOS[i]; som('certo'); vib([30, 40, 60]);
  cartao(`<h2>Você ganhou!</h2><div class="ro-gd">${cara(5, i)}</div><p class="ro-pn">${q.t}</p>${q.d ? `<p>${q.d}</p>` : ''}`); botao('Usar agora', () => { S.u = i; save(); venceu(); }); outro('Guardar', venceu);
}
function armario() {
  const n = meus().length; cartao(`<h2>Prêmios da Catarina</h2><p>${n ? 'Toque para ela usar ou tirar' : 'Vença uma fase para ganhar o primeiro'}</p><div class="ro-pr">${PREMIOS.map((q, i) => { const t = tem(i), u = uso() === i; return `<button class="ro-pi${u ? ' on' : ''}" data-p="${i}" ${t ? `aria-pressed="${u}"` : 'disabled'}>${cara(u ? 5 : 0, i)}<b>${q.t}</b><small>${u ? 'Usando' : t ? 'Usar' : q.como}</small></button>`; }).join('')}</div>`);
  $('#roX .ro-pr').onclick = e => { const b = e.target.closest('.ro-pi'); if (!b || b.disabled) return; const i = +b.dataset.p, y = $('#roX').scrollTop; wake(); som('toque', .5); S.u = uso() === i ? -1 : i; save(); armario(); $('#roX').scrollTop = y; trocou = 0; }; botao('Pronto', () => { fecha(); fases(); });
}
function venceu() {
  if (G.novos.length) return ganhou(G.novos.shift());
  G.st = 'card'; const e = estudo(), vida = G.vidas < 3; if (vida) G.vidas++; else G.pts += 500; recorde(); save(); hud(); musica();
  cartao(`${cara(5)}<h2>${G.f.nome}: fase vencida!</h2><p>${num(G.pts)} pontos, com ${vida ? '1 vida' : '500'} de prêmio</p><div class="ro-est"><small>Para estudar</small><b>${esc(e.t)}</b><p>${esc(e.d)}</p></div>`); botao('Próxima fase', seguinte);
}
function acabou() { G.st = 'card'; G.chance = true; musica(); cartao(`${cara(4)}<h2>Suas vidas acabaram</h2><p>Acerte uma pergunta e volte com 1 vida</p>`); botao('Responder', quiz); outro('Terminar a partida', fim); }
function quiz() {
  const q = sorteia(); G.st = 'card';
  cartao(`${cara(4)}<p class="ro-tag">${q.volta ? 'Esta voltou para você lembrar' : 'Acerte e volte com 1 vida'}</p><h2>${esc(q.t)}</h2><div class="ro-ops">${q.op.map((o, i) => `<button class="ro-op" data-o="${i}"><b>${LET[i]}</b><span>${esc(o)}</span></button>`).join('')}</div>`);
  const bs = [...$('#roX').querySelectorAll('.ro-op')]; bs.forEach((b, eu) => { b.onclick = () => {
    if (G.st !== 'card' || b.disabled) return; wake(); G.chance = false; const ok = eu === q.c, e = S.e[q.i].filter(k => k !== q.k); bs.forEach((o, i) => { o.disabled = true; o.classList.add(i === q.c ? 'sim' : i === eu ? 'nao' : 'outra'); });
    if (ok) { som('certo'); vib([30, 40, 60]); G.vidas = 1; } else { som('erro'); vib(120); e.push(q.k); } S.e[q.i] = e;
    G.todas.push({ t: q.t, r: q.op[q.c] }); recorde(); save(); hud(); const t = $('#roX .ro-tag'); t.textContent = ok ? 'Certa!' : 'Não foi dessa vez'; t.className = 'ro-tag ' + (ok ? 'ok' : 'no'); $('#roX .ro-cara').className = 'ro-cara c' + (ok ? 5 : 4);
    $('#roX').insertAdjacentHTML('beforeend', `<p class="ro-por">${esc(q.w)}</p>`); botao(ok ? 'Voltar ao jogo' : 'Ver resultado', ok ? () => { lugar(); pronto(1.3); } : fim);
  }; });
}
function seguinte() { fase(G.nivel + 1); sel = G.nivel % NF; pronto(2.6, true); }
function recorde() { if (G.pts > S.rec) { S.rec = G.pts; G.novo = true; } }
function fim() {
  G.st = 'over'; G.chance = false; guarda(); musica();
  cartao(`${cara(G.novo ? 5 : 4)}<h2>${num(G.pts)} pontos</h2><p>${G.novo ? 'Seu novo recorde!' : 'Seu recorde é ' + num(S.rec)}</p>${G.todas.length ? `<ul class="ro-res">${G.todas.slice(-3).reverse().map(v => `<li><span>${esc(v.t)}</span><b>${esc(v.r)}</b></li>`).join('')}</ul>` : ''}`);
  botao('Jogar de novo', () => novo(G.nivel % NF)); outro('Escolher outra fase', () => { sel = G.nivel % NF; inicio(); });
}
function novo(n, nivel = n) { wake(); G.pts = 0; G.vidas = 3; G.todas = []; G.novo = false; G.vistas = new Set(); sel = n; $('#roH').classList.remove('ini'); G.st = 'ready'; fase(nivel); pronto(2.6, true); }
// Abertura: a cena viva atrás, o nome, as fases abertas e o botão Jogar
function inicio() { if (!$('#roC').hidden) trocaTela(); fecha(); G.st = 'home'; $('#roH').classList.add('ini'); G.pts = 0; G.vidas = 3; fase(sel); fases(); }
function fases() {
  $('#roF').innerHTML = FASES.map((f, i) => { const on = i <= S.far; return `<button class="ro-f${i === sel ? ' on' : ''}" data-f="${i}"${on ? '' : ' disabled'} aria-label="${f.nome}${on ? '' : ', fechada'}"${i === sel ? ' aria-current="true"' : ''}><i class="o${f.org}"></i>${on ? '' : ic('lock', 16) || ''}</button>`; }).join('');
  $('#roN').textContent = `Fase ${sel + 1}: ${FASES[sel].nome}`; $('#roR').textContent = S.rec ? 'Recorde: ' + num(S.rec) : ''; $('#roG').innerHTML = `${cara(0)}<span>Prêmios: ${meus().length} de ${PREMIOS.length}</span>`;
}

// ---------- Desenho ----------
// Três folhas: o cenário (pintado uma vez por fase), as vitaminas (só apaga a que foi comida) e quem se mexe (a cada quadro).
const C = 360 / 14, X = a => (a + 1) * C, Y = b => (b + 1) * C; // medidas do desenho: 360 de largura por 24 casas de altura
let arte = null, artP = null, cvB, cvP, cvA, bx, px, ax, LW = 0, LH = 0, k = 1, ox = 0, oy = 0, dB = 2, dA = 2, corte = 1, sujo = false; const SP = {}, cam = [];
const folha = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d')); return c; };
const brilho = (r, cor) => folha(r * 2, r * 2, x => { const g = x.createRadialGradient(r, r, 2, r, r, r); g.addColorStop(0, cor[0]); g.addColorStop(1, cor[1]); x.fillStyle = g; x.fillRect(0, 0, r * 2, r * 2); });
function carrega() {
  if (artP) return artP; artP = new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = arq('ronda-arte.webp'); }).then(i => i.decode().catch(() => { }).then(() => {
    arte = i; for (let n = 0; n < 24; n++) { SP['g' + n] = folha(200, 200, x => x.drawImage(i, n % 8 * 200, Math.floor(n / 8) * 200, 200, 200, 0, 0, 200, 200)); }
    [[800, 1000], [1065, 1000], [1330, 1000], [0, 1400], [265, 1400], [530, 1400]].forEach(([a, b], n) => { SP['c' + n] = folha(262, 262, x => x.drawImage(i, a, b, 262, 262, 0, 0, 262, 262)); });
    for (let n = 0; n < 6; n++) SP['o' + n] = folha(400, 400, x => { x.shadowColor = 'rgba(20,0,30,.5)'; x.shadowBlur = 14; x.shadowOffsetY = 8; x.drawImage(i, n % 4 * 400, 600 + Math.floor(n / 4) * 400, 400, 400, 8, 4, 384, 384); });
    SP.verm = brilho(64, ['rgba(255,60,80,.95)', 'rgba(255,60,80,0)']); SP.azul = brilho(64, ['rgba(80,150,255,.95)', 'rgba(80,150,255,0)']); SP.verde = brilho(64, ['rgba(90,255,214,.85)', 'rgba(90,255,214,0)']); SP.som = brilho(64, ['rgba(10,0,20,.5)', 'rgba(10,0,20,0)']);
    SP.vac = folha(200, 200, x => { x.translate(100, 100); x.scale(4.2, 4.2); x.rotate(.7); x.lineCap = 'round'; const R = (c, a, b, w, h, q) => { x.fillStyle = c; x.beginPath(); x.roundRect ? x.roundRect(a, b, w, h, q) : x.rect(a, b, w, h); x.fill(); }; x.lineWidth = 2.4; x.strokeStyle = '#24103a'; x.beginPath(); x.moveTo(0, 10); x.lineTo(0, 17); x.stroke(); R('#24103a', -7.2, -10.2, 14.4, 21.4, 4.5); R('#24103a', -3.3, -16, 6.6, 7, 2); R('#24103a', -7.5, -18, 15, 5, 2.2); R('#fff', -5.3, -8.4, 10.6, 17.6, 3); R('#12cfa9', -5.3, -2, 10.6, 11.2, 3); R('#ff4f9a', -5.7, -16.5, 11.4, 2.2, 1); R('rgba(255,255,255,.75)', -3.5, -6.5, 2.2, 13, 1); });
    // com medo: o mesmo micróbio pintado de azul (e de branco, quando está acabando)
    for (const f of FASES) for (const n of f.g) { SP['m' + n] = pinta(SP['g' + n], '#2457ff', .72); SP['r' + n] = pinta(SP['g' + n], '#8a1fe0', .7); SP['b' + n] = pinta(SP['g' + n], '#ffffff', .8); }
    sujo = true; tamanho(); const h = new Image(); h.onload = () => PREMIOS.forEach((_, n) => { SP['h' + n] = folha(276, 176, x => x.drawImage(h, -(n % 5) * 276, -Math.floor(n / 5) * 176)); }); h.src = arq('ronda-premios.webp'); // sem ela o jogo roda igual, só que sem o prêmio na cabeça
  })).catch(e => { artP = null; throw e; }); return artP;
}
const pinta = (s, cor, al) => folha(200, 200, x => { x.drawImage(s, 0, 0); x.globalCompositeOperation = 'source-atop'; x.globalAlpha = al; x.fillStyle = cor; x.fillRect(0, 0, 200, 200); });
function tamanho() {
  const b = $('#roH'); if (!b || !cvB) return; const w = b.clientWidth, h = b.clientHeight; if (!w || !h) return; const cs = getComputedStyle(b), topo = parseFloat(cs.paddingTop) || 0, pe = parseFloat(cs.paddingBottom) || 0;
  LW = w; LH = h; const c = Math.min(w / 14, (h - topo - pe) / 24); k = c / C; ox = (w - 14 * c) / 2; oy = topo + (h - topo - pe - 24 * c) / 2;
  const d = devicePixelRatio || 1; dB = Math.min(4, d, 3000 / Math.max(w, h)); dA = Math.max(1, Math.min(3.5, d, 2600 / Math.max(w, h)) * corte);
  for (const [q, e] of [[cvB, dB], [cvP, dB], [cvA, dA]]) { q.width = Math.round(w * e); q.height = Math.round(h * e); } sujo = true; cenario();
}
const base = (x, d) => x.setTransform(k * d, 0, 0, k * d, ox * d, oy * d);
function cena() { sujo = true; const b = $('#roH'); if (b) { b.style.setProperty('--rc', G.f.chip); b.style.setProperty('--rf', G.f.par[1]); } cenario(); }
function cenario() {
  if (!arte || !sujo || !G.f || !LW) return; sujo = false; const S = G.f, r = seeded(5 + G.nivel % NF), x = bx, Q = k * dB, x0 = -ox / k, y0 = -oy / k, x1 = x0 + LW / k, y1 = y0 + LH / k, ww = x1 - x0, hh = y1 - y0;
  const grad = (c, g) => { const a = g.createLinearGradient(0, y0, 60, y1); a.addColorStop(0, c[0]); a.addColorStop(1, c[1]); return a; }, P = new Path2D();
  for (const [a, b] of L.edges) { P.moveTo(X(a % 7 * 2), Y(Math.floor(a / 7) * 2)); P.lineTo(X(b % 7 * 2), Y(Math.floor(b / 7) * 2)); } const ponta = ox < 2 ? 40 : 0; P.moveTo(X(-1) - ponta, Y(TUN)); P.lineTo(X(0), Y(TUN)); P.moveTo(X(12), Y(TUN)); P.lineTo(X(13) + ponta, Y(TUN));
  x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, cvB.width, cvB.height); base(x, dB); x.fillStyle = grad(S.chao, x); x.fillRect(x0, y0, ww, hh); x.lineCap = x.lineJoin = 'round'; x.strokeStyle = S.fio; x.lineWidth = C * .42; x.globalAlpha = .55; x.stroke(P); x.globalAlpha = 1;
  for (const [a, b] of L.edges) {
    const t = r(), u = X(a % 7 * 2) + (X(b % 7 * 2) - X(a % 7 * 2)) * t, v = Y(Math.floor(a / 7) * 2) + (Y(Math.floor(b / 7) * 2) - Y(Math.floor(a / 7) * 2)) * t, dd = b - a !== 1; x.save();
    if (S.m === 'ar') { x.translate(u, v); if (dd) x.rotate(1.571); x.strokeStyle = '#bff0ff'; x.globalAlpha = .28; x.lineWidth = 1.5; x.beginPath(); x.moveTo(-13, -5); x.bezierCurveTo(-4, -9, 4, 0, 13, -4); x.stroke(); }
    else if (S.m === 'bolha') for (let j = 0; j < 3; j++) { x.globalAlpha = .4; x.fillStyle = '#c9ee4a'; x.beginPath(); x.arc(u + (r() - .5) * 17, v + (r() - .5) * 17, 1.3 + r() * 2.6, 0, 7); x.fill(); }
    else if (S.m === 'cerebro' && r() < .3) { x.translate(u, v); if (dd) x.rotate(1.571); x.strokeStyle = '#7df3ff'; x.lineWidth = 1.5; x.globalAlpha = .55; x.beginPath(); x.moveTo(-15, 2); for (let j = -10; j <= 15; j += 5) x.lineTo(j, (r() - .5) * 13); x.stroke(); } x.restore();
  }
  const par = folha(cvB.width, cvB.height, w => {
    base(w, dB); w.lineCap = w.lineJoin = 'round'; w.fillStyle = grad(S.par, w); w.fillRect(x0, y0, ww, hh);
    if (S.m === 'noite') { for (let a = x0 + 4; a < x1; a += 9.5) for (let b = y0 + 4; b < y1; b += 11) { const q = r() < .2; w.globalAlpha = q ? .8 : .12; w.fillStyle = q ? '#ffd873' : '#8f86e0'; w.fillRect(a, b, 4.6, 6); } }
    else if (S.m === 'cerebro') { w.strokeStyle = '#c04f92'; w.lineWidth = 2.6; w.globalAlpha = .26; for (let a = x0 - 10; a < x1 + 20; a += 15) { w.beginPath(); for (let b = y0 - 10; b < y1 + 10; b += 3) w.lineTo(a + Math.sin(b * .13 + a) * 6 + Math.sin(b * .05 + a * 2) * 5, b); w.stroke(); } }
    else if (S.m === 'osso') { w.strokeStyle = '#4fb4bd'; w.globalAlpha = .16; w.lineWidth = 1; w.beginPath(); for (let a = x0; a < x1; a += C / 2) { w.moveTo(a, y0); w.lineTo(a, y1); } for (let b = y0; b < y1; b += C / 2) { w.moveTo(x0, b); w.lineTo(x1, b); } w.stroke(); }
    else if (S.m === 'bolha') { w.strokeStyle = '#c94a30'; w.lineWidth = 5; w.globalAlpha = .17; for (let b = y0 - 40; b < y1 + 40; b += 15) { w.beginPath(); for (let a = x0 - 10; a < x1 + 20; a += 4) w.lineTo(a, b + Math.sin(a * .045 + b) * 9); w.stroke(); } }
    else for (let i = 0; i < 260; i++) { w.globalAlpha = .08; w.fillStyle = S.m === 'ar' ? '#fff' : '#8f1735'; w.beginPath(); w.arc(x0 + r() * ww, y0 + r() * hh, 3 + r() * 9, 0, 7); w.fill(); }
    w.globalAlpha = 1; const s = (c, z, al = 1) => { w.globalAlpha = al; w.strokeStyle = c; w.lineWidth = C * z; w.stroke(P); w.globalAlpha = 1; };
    if (S.bol) w.setLineDash([0, C * .5]); const g = S.bol ? .07 : 0; if (S.m === 'osso') { s('#04121a', 1.62, .5); s(S.rim2, 1.5); s('#fffdf4', 1.42); s(S.rim, 1.34); s('#dcc79c', 1.1); } else { s(S.rim2, 1.42 + g, .35); s(S.rim2, 1.27 + g); s(S.rim, 1.15 + g); } w.globalCompositeOperation = 'destination-out'; s('#000', .93 + g);
  });
  x.save(); x.shadowColor = S.som; x.shadowBlur = 7 * Q; x.shadowOffsetY = 4 * Q; x.drawImage(par, x0, y0, ww, hh); x.restore(); par.width = 0;
  const lz = x.createRadialGradient(X(6), Y(11), 2, X(6), Y(11), 92); lz.addColorStop(0, S.luz + 'd0'); lz.addColorStop(1, S.luz + '00'); x.fillStyle = lz; x.fillRect(X(6) - 92, Y(11) - 92, 184, 184);
  SP.pil = folha(Math.ceil(24 * Q), Math.ceil(24 * Q), g => { g.scale(Q, Q); g.shadowColor = S.pg; g.shadowBlur = 6 * Q; g.fillStyle = S.pil; g.beginPath(); g.arc(12, 12, 3.2, 0, 7); g.fill(); g.fill(); });
  px.setTransform(1, 0, 0, 1, 0, 0); px.clearRect(0, 0, cvP.width, cvP.height); base(px, dB); for (const f of G.food) px.drawImage(SP.pil, X(f % W) - 12, Y(Math.floor(f / W)) - 12, 24, 24);
}
function tira(f) { if (px) px.clearRect(X(f % W) - 12, Y(Math.floor(f / W)) - 12, 24, 24); }
let part = []; function faisca(x, y, c, n, f = 1) { if (calm) n = Math.ceil(n / 3); for (let i = 0; i < n; i++) { const a = Math.random() * 6.3, s = (30 + Math.random() * 80) * f; part.push({ x: X(x), y: Y(y), a: Math.cos(a) * s, b: Math.sin(a) * s - 30, t: .5 + Math.random() * .5, z: 2 + Math.random() * 2.6, c }); } if (part.length > 90) part.splice(0, part.length - 90); }
const dese = (x, s, a, b, z, rot = 0, sx = 1, sy = 1, h = null) => { x.save(); x.translate(a, b); if (rot) x.rotate(rot); x.scale(sx, sy); x.drawImage(s, -z / 2, -z / 2, z, z); if (h) { const q = z / 262; x.drawImage(h, -z / 2, -z / 2 - 44 * q, 276 * q, 176 * q); } x.restore(); };
// O órgão do meio, vivo
const ECG = new Path2D(); ECG.moveTo(X(2.7), Y(11)); [[4.1, 11], [4.4, 10], [4.8, 12.2], [5.1, 11], [7.1, 11], [7.4, 9.7], [7.9, 12.3], [8.2, 11], [9.3, 11]].forEach(([a, b]) => ECG.lineTo(X(a), Y(b)));
const sino = (p, c, l) => Math.exp(-(((p - c) / l) ** 2));
function orgao(x, t) {
  const m = G.f.m, a = X(6), b = Y(11), Z = 124, am = calm ? .35 : 1, rapido = G.livre > 0 || G.st === 'win' ? 1.7 : 1; orgao.t = (orgao.t || 0) + t * rapido; const T = orgao.t; x.lineCap = x.lineJoin = 'round';
  if (m === 'sangue') {
    const p = T * 1.15 % 1, s = (sino(p, .1, .055) + .55 * sino(p, .32, .07)) * am, o = p - .1;
    if (o > 0 && o < .6 && !calm) { x.strokeStyle = '#ffb3b8'; x.globalAlpha = .55 * (1 - o / .6); x.lineWidth = 4; x.beginPath(); x.arc(a, b, 48 + o * 42, 0, 7); x.stroke(); }
    x.strokeStyle = '#fff'; x.lineWidth = 2.4; x.globalAlpha = .3; x.stroke(ECG); x.globalAlpha = 1; x.lineWidth = 3.4; x.setLineDash([46, 260]); x.lineDashOffset = 46 - p * 306; x.stroke(ECG); x.setLineDash([]); dese(x, SP.o0, a, b, Z, 0, 1 + s * .13, 1 + s * .1);
  } else if (m === 'ar') {
    const s = Math.sin(T * 1.9), v = Math.cos(T * 1.9) > 0 ? 1 : -1; dese(x, SP.o1, a, b, Z, 0, 1 + s * .085 * am, 1 + s * .05 * am); x.fillStyle = '#e8fbff';
    for (let i = 0; i < 7; i++) { const p = (T * .75 + i / 7) % 1, q = v > 0 ? p : 1 - p, y = b - 92 + q * 34; x.globalAlpha = Math.sin(p * Math.PI) * .9; x.beginPath(); x.arc(a + Math.sin(i * 2.4) * (12 - q * 9), y, 2.6, 0, 7); x.fill(); } x.globalAlpha = 1;
  } else if (m === 'bolha') {
    dese(x, SP.o2, a, b, Z, Math.sin(T * 2.6) * .07 * am, 1 + Math.sin(T * 5.2) * .05 * am, 1 - Math.sin(T * 5.2) * .05 * am); for (let i = 0; i < 6; i++) { const p = (T * .5 + i * .37) % 1; x.globalAlpha = Math.min(1, (1 - p) * 2) * .85; x.fillStyle = '#d8ff5e'; x.strokeStyle = '#5b8a08'; x.lineWidth = 1.3; x.beginPath(); x.arc(a + 14 + Math.sin(i * 2.1 + p * 5) * 17, b + 26 - p * 72, 2.6 + i % 3 * 1.5, 0, 7); x.fill(); x.stroke(); } x.globalAlpha = 1;
  } else if (m === 'cerebro') {
    const s = Math.sin(T * 3.2); dese(x, SP.o3, a, b, Z * .97, Math.sin(T * 1.6) * .03 * am, 1 + s * .035 * am, 1 + s * .035 * am); const j = Math.floor(T * 5), q = seeded(j); x.strokeStyle = j % 2 ? '#fff27a' : '#7df3ff'; x.lineWidth = 2.6; x.globalAlpha = 1 - (T * 5 % 1) * .8;
    for (let i = 0; i < (calm ? 1 : 3); i++) { const g = q() * 6.283, c = Math.cos(g), n = Math.sin(g) * .72; x.beginPath(); for (let u = 0; u < 5; u++) { const R = 50 + u * 7, z = u % 2 ? 6 : -6; x.lineTo(a + c * R - n * z, b + n * R + c * z); } x.stroke(); } x.globalAlpha = 1;
  } else if (m === 'osso') {
    const c = T % 3.4, ri = c < 1.3 ? Math.abs(Math.sin(c * 14.5)) * am : 0, z = Z / 400, [u, v] = G.p.vx === undefined ? [6, 16] : [G.p.vx, G.p.vy], d = Math.hypot(u - 6, v - 11) || 1; x.save(); x.translate(a, b - ri * 2); x.rotate(Math.sin(T * 1.4) * .05 * am + (ri ? Math.sin(c * 14.5) * .03 : 0));
    x.drawImage(SP.o4, 0, 322, 400, 78, -200 * z, 122 * z + ri * 7, 400 * z, 78 * z); x.drawImage(SP.o4, 0, 0, 400, 324, -200 * z, -200 * z, 400 * z, 324 * z);
    for (const e of [-65, 60]) { x.fillStyle = '#fff'; x.beginPath(); x.arc(e * z, -8 * z, 9.5, 0, 7); x.fill(); x.fillStyle = '#0c2633'; x.beginPath(); x.arc(e * z + (u - 6) / d * 4.6, -8 * z + (v - 11) / d * 4.6, 4.4, 0, 7); x.fill(); } x.restore();
  } else {
    const pu = Math.abs(Math.sin(T * 7)) * 2.6 * am, j = Math.floor(T * 5) % 2; x.strokeStyle = '#cfc6ff'; x.lineWidth = 2.6; for (let i = 0; i < 4; i++) { const p = (T * 1.5 + i * .27) % 1; x.globalAlpha = (1 - p) * .7; x.beginPath(); x.moveTo(a - 58 - p * 24, b - 14 + i * 14); x.lineTo(a - 74 - p * 24, b - 14 + i * 14); x.stroke(); } x.globalAlpha = 1;
    dese(x, SP.o5, a, b - pu, Z, Math.sin(T * 7) * .02 * am); if (calm) return; x.globalAlpha = .85; x.drawImage(j ? SP.verm : SP.azul, a - 34 + (j ? -13 : 13), b - pu - 74, 68, 68); x.globalAlpha = 1;
  }
}
function olhos(x, u0, v0, dx, dy, medo) {
  x.lineCap = 'round'; for (const t of [-1, 1]) { const u = u0 + t * 5.6 + dx * 1.4, v = v0 - 2 + dy * 1.2; x.fillStyle = '#fff'; x.strokeStyle = '#24103a'; x.lineWidth = 1.5; x.beginPath(); x.ellipse(u, v, 5, medo ? 6.6 : 5.8, 0, 0, 7); x.fill(); x.stroke(); x.fillStyle = '#24103a'; x.beginPath(); x.arc(u + dx * 1.6, v + dy * 1.6 + .5, medo ? 1.6 : 2.6, 0, 7); x.fill(); if (!medo) { x.lineWidth = 2.6; x.beginPath(); x.moveTo(u - t * 4.8, v - 3.8); x.lineTo(u + t * 4.8, v - 7.8); x.stroke(); } }
}
function boca(x, u, v, medo) { x.strokeStyle = '#24103a'; x.lineWidth = medo ? 1.8 : 1.4; x.beginPath(); if (medo) { x.moveTo(u - 6, v + 8.5); for (let i = -4; i <= 6; i += 2) x.lineTo(u + i, v + (i % 4 ? 8.5 : 6.5)); x.stroke(); return; } x.fillStyle = '#7a0f2c'; x.moveTo(u - 6.4, v + 6); x.quadraticCurveTo(u, v + 8, u + 6.4, v + 6); x.quadraticCurveTo(u, v + 15.5, u - 6.4, v + 6); x.fill(); x.stroke(); x.fillStyle = '#fff'; x.beginPath(); x.moveTo(u - 4.4, v + 6.9); x.lineTo(u - 2.7, v + 10); x.lineTo(u - 1, v + 7.3); x.moveTo(u + 4.4, v + 6.9); x.lineTo(u + 2.7, v + 10); x.lineTo(u + 1, v + 7.3); x.fill(); }
const some = x => Math.min(1, Math.max(.05, Math.min(x + 1.05, 13.05 - x) / .7)), ease = p => p * p * (3 - 2 * p), chegue = (a, b, dt) => a + (b - a) * (1 - Math.exp(-28 * dt));
function vis(e, dt) { let [x, y] = pos(e); if (x > 13) x -= W; /* sai pela direita, entra pela esquerda */ if (e.pula || e.vx === undefined) { e.vx = x; e.vy = y; e.pula = false; } else { if (Math.abs(x - e.vx) > 6) e.vx += x > e.vx ? W : -W; /* túnel: o desenho troca de lado e segue andando */ e.vx = chegue(e.vx, x, dt); e.vy = chegue(e.vy, y, dt); } }
function vilao(x, v, dt, t) {
  const n = G.f.g[v.i], z = [3, 4, 7, 17].includes(n) ? 60 : 53, cx = 6 + (v.i - (G.v.length - 1) / 2) * 1.5, cy = 11.4; let u, w, e = 1, so = false;
  if (v.fora > 0) { const p = volta() - v.fora; if (p < 1) { const q = ease(p); u = v.de[0] + (cx - v.de[0]) * q; w = v.de[1] + (cy - v.de[1]) * q; so = true; } else if (v.fora > AVISO) return; else { const q = ease(1 - v.fora / AVISO); u = cx + (6 - cx) * q; w = cy + (8 - cy) * q; e = .4 + .6 * q; } v.vx = u; v.vy = w; }
  else if (v.solta > clock) { const f = v.solta - clock, q = f < .5 ? ease(1 - f / .5) : 0; if (!q) return; u = cx + (6 - cx) * q; w = cy + (8 - cy) * q; e = .4 + .6 * q; v.vx = u; v.vy = w; }
  else { vis(v, dt); u = v.vx; w = v.vy; e = some(u); }
  const a = X(u), b = Y(w) + (calm ? 0 : Math.sin(t * 6 + v.i * 2) * 1.6), fim = v.medo && G.livre < 2 && t * 6 % 2 < 1; x.save(); x.translate(a, b); x.scale(e, e);
  if (!so) { x.drawImage(SP.som, -20, 8, 40, 15); const s = v.medo ? (fim ? 'b' : G.f.m === 'ar' ? 'r' : 'm') + n : 'g' + n, g = calm ? 0 : Math.sin(t * (v.medo ? 26 : 5) + v.i) * (v.medo ? .07 : .1), q = calm ? 0 : Math.sin(t * 9 + v.i) * .04; dese(x, SP[s], 0, 0, z, g, 1 + q, 1 - q); }
  const [dx, dy] = v.medo ? [0, 0] : so ? [0, 1] : [v.dx, v.dy]; olhos(x, 0, 0, dx, dy, v.medo); if (!so) boca(x, dx * 1.2, dy, v.medo); x.restore();
}
function catarina(x, dt, t) {
  const p = G.p, st = G.st, brava = G.livre > 0, anda = (p.dx || p.dy) && (st === 'play' || st === 'home'); vis(p, dt); let e = some(p.vx) * (brava ? 1.14 : 1), rot = 0, sx = 1, sy = 1, alto = 0, n;
  if (st === 'dead' || st === 'over' || (st === 'card' && !G.vidas)) { n = 4; if (st === 'dead') { const q = Math.min(1, 1 - (G.ate - clock) / 1.7); alto = Math.sin(Math.min(1, q * 1.4) * Math.PI) * 22; rot = calm ? 0 : Math.sin(q * 20) * .3 * (1 - q); } }
  else if (st === 'win' || G.ganhou) { n = 5; if (!calm) { alto = Math.abs(Math.sin(t * 6)) * 12; rot = Math.sin(t * 6) * .14; } }
  else { const ab = anda && t * 8.5 % 1 < .52; n = brava ? (ab ? 3 : 2) : ab ? 1 : 0; if (anda && !calm) { rot = p.dx * .1 + Math.sin(t * 17) * .05; sy = 1 + Math.sin(t * 17) * .035; sx = 2 - sy; } if (brava && !calm) rot += Math.sin(t * 40) * .035; }
  const a = X(p.vx), b = Y(p.vy) - 2; x.drawImage(SP.som, a - 22 * e, b + 12, 44 * e, 16);
  if (brava && (G.livre > 1.8 || t * 7 % 2 < 1)) { const z = 84 + (calm ? 0 : Math.sin(t * 9) * 6); x.drawImage(SP.verde, a - z / 2, b - z / 2, z, z); }
  const uu = uso(); if (uu === NF && anda && !calm && t - (catarina.t || 0) > .07) { catarina.t = t; part.push({ x: a + (Math.random() - .5) * 18, y: b + 6 + Math.random() * 10, a: 0, b: -46, t: .7, z: 1.6 + Math.random() * 2, c: Math.random() < .5 ? '#ffe14d' : '#fff' }); } if (catarina.t > t) catarina.t = 0; // rastro da Coroa Vital
  dese(x, SP['c' + n], a, b - alto, 60 * e, rot, sx, sy, uu < 0 ? null : SP['h' + uu]);
  if (brava && !calm) { x.fillStyle = '#fff'; for (const l of [-1, 1]) for (let i = 0; i < 2; i++) { const q = (t * 1.6 + i * .5) % 1; x.globalAlpha = (1 - q) * .85; x.beginPath(); x.arc(a + l * (23 + q * 13), b - 16 - q * 14, 2.4 + q * 4.6, 0, 7); x.fill(); } x.globalAlpha = 1; }
}
function quadro(dt) {
  if (!arte || !LW) return; const x = ax, t = clock; x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, cvA.width, cvA.height); base(x, dA); orgao(x, dt);
  for (const f of G.vac) { const a = X(f % W), b = Y(Math.floor(f / W)), s = calm ? 1 : 1 + Math.sin(t * 5 + f) * .1; x.drawImage(SP.verde, a - 24 * s, b - 24 * s, 48 * s, 48 * s); dese(x, SP.vac, a, b, 47, calm ? 0 : Math.sin(t * 2.4 + f) * .18, s, s); }
  const acabou = G.st === 'win' || G.ganhou || G.st === 'over' || (G.st === 'card'); if (!acabou) for (const v of G.v) if (!(G.st === 'dead' && G.ate - clock < 1.1)) vilao(x, v, dt, t); catarina(x, dt, t);
  if (part.length) { part = part.filter(p => (p.t -= dt) > 0); for (const p of part) { p.x += p.a * dt; p.y += p.b * dt; p.b += 130 * dt; x.globalAlpha = Math.min(1, p.t * 2.5); x.fillStyle = p.c; x.beginPath(); x.arc(p.x, p.y, p.z, 0, 7); x.fill(); } x.globalAlpha = 1; }
}
// Se o aparelho não acompanhar, baixa a nitidez de quem se mexe em vez de travar
let vez = 0, ult = 0, soma = 0, qt = 0, antes = 0;
function anima(t) {
  vez = 0; if (!aqui()) return; vez = requestAnimationFrame(anima); const b = (t - ult) / 1000, dt = Math.min(.05, Math.max(0, b) || 0); ult = t; if (G.manual) return;
  if (b < .25) { soma += b; if (++qt === 60) { const m = soma / 60; soma = qt = 0; if (antes && m > antes * .88) { antes = -1; nitidez(1); } /* não adiantou (ex.: economia de bateria limita a 30 quadros): volta a nitidez */ else if (antes >= 0 && m > .0215 && corte > .5 && dA > 1) { antes = m; nitidez(Math.max(.5, corte - .25)); } else if (antes > 0) antes = 0; } }
  if (arte) { step(dt); quadro(dt); }
}
function nitidez(n) { corte = n; dA = Math.max(1, Math.min(3.5, devicePixelRatio || 1, 2600 / Math.max(LW, LH)) * corte); cvA.width = Math.round(LW * dA); cvA.height = Math.round(LH * dA); }
const roda = () => { if (!vez && aqui()) { ult = performance.now(); soma = qt = 0; vez = requestAnimationFrame(anima); } };

// ---------- Tela ----------
const CORA = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21C3 14 2 10 2 7.500 2 4.500 4.500 2.500 7 2.500c2.200 0 4 1.200 5 3 1-1.800 2.800-3 5-3 2.500 0 5 2 5 5 0 2.500-1 6.500-10 13.500Z"/></svg>', NOTA = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18V6l11-2v12"/><circle cx="6.500" cy="18" r="2.500"/><circle cx="17.500" cy="16" r="2.500"/></svg>', PAUSA = '<svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4h3.500v16H7zM13.500 4H17v16h-3.500z" fill="currentColor"/></svg>';
const cara = (n, p = uso()) => `<i class="ro-cara c${n}" aria-hidden="true">${p < 0 ? '' : `<i class="ro-ch" style="--x:${p % 5};--y:${Math.floor(p / 5)}"></i>`}</i>`;
function letra() { if (document.getElementById('roL')) return; document.head.append(Object.assign(document.createElement('link'), { id: 'roL', rel: 'stylesheet', href: 'https://fonts.googleapis.com/css2?family=Fredoka:wght@500;600;700&display=swap' })); }
function monta() {
  const b = $('#roH'); b.style.setProperty('--arte', `url("${arq('ronda-arte.webp')}")`); b.style.setProperty('--prem', `url("${arq('ronda-premios.webp')}")`);
  b.innerHTML = `<canvas id="roB"></canvas><canvas id="roP"></canvas><canvas id="roA"></canvas><div id="roO"></div>
<div class="ro-hd"><a class="ro-i" href="#quizzes" data-a="back" aria-label="Voltar">${ic('back', 22)}</a><b id="roS" class="ro-jg">0</b><span id="roV" class="ro-jg" role="img">${CORA.repeat(3)}</span><button class="ro-i" id="roM"></button><button class="ro-i ro-jg" id="roZ" aria-label="Pausar">${PAUSA}</button></div>
<div id="roD" role="status"></div><div id="roQ" hidden></div>
<div class="ro-in"><h1>Ronda<br>Vital</h1><div><p id="roN"></p><div id="roF"></div><button class="ro-go" id="roJ">Jogar</button><button id="roG"></button><p id="roR"></p></div></div>
<div id="roC" hidden><div id="roX" role="dialog" aria-modal="true" aria-label="Ronda Vital" tabindex="-1"></div></div>`;
  [cvB, cvP, cvA] = ['#roB', '#roP', '#roA'].map($);[bx, px, ax] = [cvB, cvP, cvA].map(c => c.getContext('2d'));
  $('#roJ').onclick = () => { if (!arte) return carrega().then(() => novo(sel)).catch(semArte); novo(sel); }; $('#roZ').onclick = pausa; $('#roG').onclick = () => { wake(); som('toque', .5); armario(); }; $('#roM').onclick = somNext;
  $('#roF').onclick = e => { const f = e.target.closest('.ro-f'); if (!f || f.disabled || +f.dataset.f === sel) return; wake(); som('toque', .5); sel = +f.dataset.f; fase(sel); fases(); };
  // Cada dedo tem a sua origem. A primeira direção sai com 12 px; trocar sem levantar o dedo pede 24, para o fim torto do gesto não virar sem querer.
  const dedos = new Map(); b.addEventListener('pointerdown', e => { wake(); if (!toca) musica(); if (!e.target.closest('button,a,#roC')) dedos.set(e.pointerId, { x: e.clientX, y: e.clientY, d: null }); });
  b.addEventListener('pointermove', e => {
    const o = dedos.get(e.pointerId); if (!o) return; const x = e.clientX - o.x, y = e.clientY - o.y, X = Math.abs(x), Y = Math.abs(y), m = Math.max(X, Y), d = X > Y ? [Math.sign(x), 0] : [0, Math.sign(y)], igual = o.d && o.d[0] === d[0] && o.d[1] === d[1];
    const outra = o.d && !igual; if (m < (outra ? 24 : 12) || (outra ? Math.min(X, Y) > m * .5 : m < 26 && Math.min(X, Y) > m * .75)) return; /* bem na diagonal: espera decidir */ if (!igual) vira(d); o.d = d; o.x = e.clientX; o.y = e.clientY;
  });
  for (const n of ['pointerup', 'pointercancel']) addEventListener(n, e => {
    const o = dedos.get(e.pointerId); dedos.delete(e.pointerId); if (o && !o.d && n === 'pointerup') { const x = e.clientX - o.x, y = e.clientY - o.y, p = G.p, a = [Math.sign(x), 0], c = [0, Math.sign(y)]; if (Math.max(Math.abs(x), Math.abs(y)) >= 12) { const l = Math.abs(x) > Math.abs(y) ? [a, c] : [c, a]; vira(Math.min(Math.abs(x), Math.abs(y)) >= 12 && l.find(([u, v]) => (u || v) && !(u === p.dx && v === p.dy) && open(p.x + u, p.y + v)) || l[0]); } } // curta e torta: vale a que tem saída
    if (K.cur() === 'ronda' && !toca) setTimeout(() => { wake(); musica(); }, 30);
  });
  b.addEventListener('click', e => { if (e.isTrusted && e.detail && performance.now() - trocou < 400 && e.target.closest('#roX button,#roJ,.ro-f')) { e.preventDefault(); e.stopPropagation(); } }, true); // toque duplo não aperta o botão que acabou de aparecer
  addEventListener('keydown', e => {
    if (K.cur() !== 'ronda' || e.ctrlKey || e.metaKey || e.altKey) return; const c = $('#roC').hidden, i = ['ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight'].indexOf(e.key), j = 'wasd'.indexOf(e.key.toLowerCase()), n = i >= 0 ? i : e.key.length === 1 ? j : -1;
    if (n >= 0 && c && G.st !== 'home') { e.preventDefault(); wake(); vira(DIRS[n]); } else if ((e.key === 'Escape' || e.key === 'p') && c) pausa(); else if (e.key === 'Enter' && !e.target.closest('button,a')) { const g = !c ? $('#roX .ro-go') : G.st === 'home' ? $('#roJ') : null; if (g) { e.preventDefault(); g.click(); } }
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) { pausa(); guarda(); } musica(); if (AC) { if (document.hidden) AC.suspend(); else if (aqui() && somOn()) AC.resume(); } roda(); });
  new ResizeObserver(() => { if (b.clientWidth && (b.clientWidth !== LW || b.clientHeight !== LH)) tamanho(); }).observe(b);
}
const semArte = () => { cartao(cara(4) + '<h2>Não deu para abrir o jogo</h2><p>Confira a internet e tente de novo.</p>'); botao('Tentar de novo', () => { $('#roX .ro-go').textContent = 'Abrindo...'; carrega().then(() => { if (G.st === 'pause') emPausa(); else if (G.chance) acabou(); else fecha(); roda(); }).catch(semArte); }); }; // a partida guardada continua no lugar
const vira = d => { if ($('#roC').hidden && G.st !== 'home') { G.quer = d; G.hq = clock; } };
let trocou = 0; const trocaTela = () => { trocou = performance.now(); };
let hp = -1, hv = -1; function hud() { if (!cvA) return; if (hp !== G.pts) $('#roS').textContent = num(hp = G.pts); if (hv !== G.vidas) { hv = G.vidas;[...$('#roV').children].forEach((s, i) => s.classList.toggle('on', i < hv)); $('#roV').setAttribute('aria-label', hv === 1 ? '1 vida' : hv + ' vidas'); } }
function cartao(h) { mostra(false); $('#roD').classList.remove('on'); $('#roX').innerHTML = h; $('#roC').hidden = false; $('#roX').scrollTop = 0; $('#roX').focus({ preventScroll: true }); trocaTela(); }
const fecha = () => { $('#roC').hidden = true; };
function botao(t, f) { $('#roX').insertAdjacentHTML('beforeend', `<button class="ro-go">${t}</button>`); const g = $('#roX .ro-go'); g.onclick = () => { wake(); som('toque', .5); f(); }; trocaTela(); if ($('#roX .ro-por')) $('#roX').scrollTop = 1e4; }
const outro = (t, f) => { $('#roX').insertAdjacentHTML('beforeend', `<button class="ro-lk">${t}</button>`); $('#roX .ro-lk').onclick = () => { wake(); som('toque', .5); f(); }; };
function pausa() { if (!['play', 'ready'].includes(G.st)) return; G.st = 'pause'; musica(); emPausa(); }
function emPausa() { cartao(`${cara(0)}<h2>Pausa</h2>`); botao('Continuar', () => pronto(.8)); outro('Sair desta partida', () => { recorde(); S.jogo = null; save(); sel = G.nivel % NF; inicio(); }); }
// Nome da fase e quem são os vilões dela
function mostra(on = true) { const q = $('#roQ'); if (!on) { q.hidden = true; return; } const n = quantos(); q.innerHTML = `<small>Fase ${G.nivel + 1}</small><b>${G.f.nome}</b><div>${G.f.g.slice(0, n).map((g, i) => `<span><i style="--x:${g % 8};--y:${Math.floor(g / 8)}"></i>${G.f.n[i]}</span>`).join('')}</div>`; q.hidden = false; clearTimeout(mostra.t); mostra.t = setTimeout(() => { q.hidden = true; }, 2500); }
function diz(t) { const e = $('#roD'); e.textContent = t; e.classList.remove('on'); void e.offsetWidth; e.classList.add('on'); }
function pop(t, x, y) { const e = document.createElement('b'); e.textContent = t; e.style.left = Math.max(46, Math.min(LW - 46, X(x) * k + ox)) + 'px'; e.style.top = Y(y) * k + oy + 'px'; $('#roO').append(e); setTimeout(() => e.remove(), 900); }
function somShow() { const b = $('#roM'), s = !somOn() ? 0 : musOn() ? 2 : 1; b.innerHTML = s === 2 ? NOTA : ic(s ? 'sound' : 'mute', 22); b.setAttribute('aria-label', ['Som desligado. Ligar tudo', 'Só os sons do jogo. Desligar tudo', 'Música e sons ligados. Desligar a música'][s]); return s; }
function somNext() { const s = somShow(); try { localStorage.setItem('m_som', s === 1 ? '0' : '1'); localStorage.setItem('m_mus', s === 2 ? '0' : '1'); } catch { /* sem armazenamento */ } dispatchEvent(new Event('m-som')); somShow(); wake(); musica(); diz(s === 2 ? 'Música desligada' : s === 1 ? 'Sons desligados' : 'Música e sons ligados'); som('toque', .5); }

function entry() { load(); const j = S.jogo, n = j ? j.n : S.far ? sel : -1; const D = window.GIRO_DADOS || (typeof GIRO_DADOS !== 'undefined' ? GIRO_DADOS : null); $('#roE').innerHTML = `<a class="ro-e" href="#ronda"><i aria-hidden="true">${D ? `<svg viewBox="-6 -36 312 312">${D.boneca({ e: 'ok', o: 'open' })}</svg>` : ''}</i><span><b>Ronda Vital</b><small>${n >= 0 ? `Fase ${n + 1}: ${FASES[n % NF].nome}` : 'Coma tudo e fuja dos vilões'}</small></span><em>${j ? 'Continuar' : 'Jogar'}</em></a>`; }
function home() { letra(); load(); const novoB = !cvA; if (novoB) monta(); somShow(); if (novoB || G.dono !== dono) { G.dono = dono; inicio(); if (S.jogo) retoma(); } tamanho(); carrega().then(roda).catch(semArte); if (navigator.userActivation && navigator.userActivation.hasBeenActive) wake(); musica(); roda(); }
// Saiu da tela: a partida fica em pausa e continua quando a pessoa volta
function stop() { if (!cvA) return; pausa(); guarda(); if (vibrou) { vibrou = false; try { navigator.vibrate(0); } catch { /* sem vibração */ } } setTimeout(() => { musica(); setTimeout(() => { if (AC && AC.state === 'running' && K.cur() !== 'ronda') AC.suspend(); }, 2200); }, 0); }
window.M_RONDA_ON = () => K.cur() === 'ronda' && G.st !== 'home'; // não atualizar o app no meio da partida
return { entry, home, stop, reset() { stop(); S = null; dono = null; G.dono = null; G.st = 'home'; $('#roE').innerHTML = ''; }, dev: { G, step, quadro, fase, open, near, novo, get arte() { return arte; }, get dA() { return dA; }, get ac() { return [AC && AC.state, toca && toca.n, !!bravaN, !!spB]; } } };
};
