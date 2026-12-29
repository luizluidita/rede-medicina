'use strict';
// Plantão de Três (#trinca; nasceu como Trinca Vital, e o código guarda esse nome): juntar 3 peças do corpo humano, livre. Toda peça conta; ao encher a meta, vem a próxima fase, com outro tema.
// Acabaram as jogadas: uma pergunta. Acertou, volta com mais jogadas; errou, é o fim da partida.
// A pergunta vem do banco (supabase/trinca.sql), que só mostra a certa depois da resposta. Recorde, medalhas
// e missões ficam no aparelho. O jogo não tem ranking (decisão do dono do app: ranking é só do quiz). Temas, peças e textos: trinca-dados.js.

// ---------- Regras (sem tela, para poder testar) ----------
const TRINCA = (() => {
const W = 7, H = 8, N = W * H;
const WORLDS = typeof module !== 'undefined' ? require('./trinca-dados.js') : TRINCA_DADOS, ILLS = WORLDS.ILLS;
let uid = 0;
const rnd = n => Math.floor(Math.random() * n);
const mk = k => ({ t: rnd(k), s: 0, id: ++uid });
// Fase n (a partir de 1): k = peças diferentes, moves = jogadas, need = peças para juntar. Os números saíram do teste com jogadores simulados.
// Modos, que se alternam: junte (quaisquer peças), pedido (duas peças certas), limpe (todos os obstáculos) e resgate (pacientes até embaixo)
const MODES = ['junte', 'pedido', 'limpe', 'resgate'];
const TURN = 24, lapOf = n => Math.floor((n - 1) / TURN), inLap = n => (n - 1) % TURN + 1; // fases de uma volta no mapa; na tela, a numeração recomeça em cada volta (1 a 24)
const phase = n => {
  const m = MODES[(n - 1) % 4], v = Math.floor((n - 1) / 4), r = Math.min(lapOf(n), 4); // v = quantas vezes já passou pelos quatro modos; r = voltas completas no mapa: cada uma aperta um pouco, até a quinta
  return { m, k: n < 4 ? 5 : 6, moves: m === 'resgate' ? 25 - r * 2 : 14, need: m === 'junte' ? (n < 4 ? 45 : Math.min(48 + n * 8, 120 + r * 12)) : m === 'pedido' ? Math.min(12 + v * 2, 16 + r) : m === 'limpe' ? Math.min(6 + v, 9 + r) : Math.min(2 + (v >> 1), 3) };
};
// Tabuleiros: . = fora, X = casa. Cada coluna é um trecho contínuo, para as peças caírem sem pular buracos
const MAPS = {
  cheio: ['XXXXXXX', 'XXXXXXX', 'XXXXXXX', 'XXXXXXX', 'XXXXXXX', 'XXXXXXX', 'XXXXXXX', 'XXXXXXX'],
  coracao: ['.XX.XX.', 'XXXXXXX', 'XXXXXXX', 'XXXXXXX', 'XXXXXXX', 'XXXXXXX', '.XXXXX.', '..XXX..'],
  cruz: ['..XXX..', '..XXX..', 'XXXXXXX', 'XXXXXXX', 'XXXXXXX', 'XXXXXXX', '..XXX..', '..XXX..'],
  dente: ['.XX.XX.', 'XXXXXXX', 'XXXXXXX', 'XXXXXXX', 'XXXXXXX', 'XXXXXXX', 'XXX.XXX', 'XX...XX'],
  pote: ['XX...XX', 'XXX.XXX', 'XXXXXXX', 'XXXXXXX', 'XXXXXXX', 'XXXXXXX', '.XXXXX.', '.XXXXX.'],
  cranio: ['..XXX..', '.XXXXX.', 'XXXXXXX', 'XXXXXXX', 'XXXXXXX', 'XXXXXXX', '.XXXXX.', '.XXXXX.'],
  osso: ['XX...XX', 'XXX.XXX', 'XXXXXXX', 'XXXXXXX', 'XXXXXXX', 'XXXXXXX', 'XXX.XXX', 'XX...XX'],
  gota: ['...X...', '..XXX..', '.XXXXX.', 'XXXXXXX', 'XXXXXXX', 'XXXXXXX', 'XXXXXXX', '.XXXXX.'],
  roda: ['..XXX..', '.XXXXX.', 'XXXXXXX', 'XXXXXXX', 'XXXXXXX', 'XXXXXXX', '.XXXXX.', '..XXX..']
};
const FORMS = [['coracao', 'cruz'], ['dente', 'pote'], ['cranio', 'osso'], ['gota', 'roda']]; // dois formatos por tema, que se alternam
// Obstáculos, nas fases de limpar e, da 5 em diante, também nas de juntar. Placas de gordura, só no Corpo e no Sangue (artérias): ocupam o fundo das colunas do meio e quebram com
// explosão ao lado; da fase 8 em diante, algumas pedem duas
const wall = n => { const L = phase(n); return L.m === 'limpe' ? L.need : L.m === 'junte' && n > 4 ? Math.min(n, 9) : 0; };
const fatN = (n, w) => (w === 1 || w === 2 ? 0 : wall(n));
function board(n, w) {
  const m = MAPS[n < 2 ? 'cheio' : FORMS[w][Math.floor((n - 1) / 4) % 2]], g = m.join('').split('').map((c, i) => (c === 'X' ? null : { t: -2 - i, x: 1, s: 0, id: -1 - i }));
  let left = fatN(n, w); for (let k = 0; left && k < 3; k++) for (const x of [3, 2, 4, 1, 5, 0, 6]) { if (!left) break; const col = [...Array(H).keys()].filter(y => !g[y * W + x]); if (col.length < 4) continue; const i = col.pop() * W + x; g[i] = { t: -2 - i, x: 2, hp: n > 8 && left % 2 ? 2 : 1, s: 0, id: -1 - i }; left--; }
  return g;
}
// Peças presas, só no Digestório (muco) e no Esqueleto (gesso), nas mesmas fases: não dá para arrastar; soltam ao entrar numa combinação ou num raio
const lockN = (n, w) => (w === 0 || w === 3 ? 0 : wall(n));
function lock(g, n) {
  const c = g.map((_, i) => i).filter(i => plain(g[i])); for (let k = 0; k < 80; k++) { for (let i = c.length - 1; i > 0; i--) sw(c, i, rnd(i + 1)); const at = new Set(c.slice(0, n)), o = g.map((q, i) => (at.has(i) ? { ...q, l: 1 } : q)); if (moves(o).length > 2) return o; } return null;
}
// Tabuleiro pronto da fase, com as peças presas e pelo menos 3 jogadas
function deal(n, w) {
  const L = phase(n), q = lockN(n, w); for (;;) {
    const b = board(n, w); if (L.m === 'resgate') { const top = [...Array(W).keys()].map(x => { const c = [...Array(H).keys()].map(y => y * W + x).filter(i => !b[i]); return c[Math.min(3, c.length - 3)]; }); for (let i = W - 1; i > 0; i--) sw(top, i, rnd(i + 1)); top.slice(0, L.need).forEach(i => { b[i] = patient(); }); }
    const g = fresh(L.k, b), o = q ? lock(g, q) : g; if (o) { box(o); if (L.m === 'pedido') for (let j = 0; j < 3; j++) { const v = cells(i => plain(o[i])), i = v[rnd(v.length)]; o[i] = { ...o[i], c: 1 }; } return o; }
  }
}
// Paciente: anda e cai como as outras, mas não combina nem explode; sai do tabuleiro ao chegar à última casa da coluna
const patient = () => ({ t: -1000 - ++uid, s: 0, p: 1, id: uid });
const exits = g => { const o = []; for (let x = 0; x < W; x++) for (let y = H - 1; y >= 0; y--) { const i = y * W + x; if (g[i].x === 1) continue; if (g[i].p) o.push(i); break; } return o; };
// Peça surpresa (b): combina como a comum, mas abre uma caixa. Há sempre uma no tabuleiro
const plain = q => !q.x && !q.s && !q.l && !q.p && !q.b && !q.c;
// Célula-tronco (c), nas fases de pedido: vira outra peça a cada jogada. Devolve as casas que mudaram
function stem(g, k) { const o = []; g.forEach((q, i) => { if (!q.c || q.l) return; const l = [...Array(k).keys()].filter(t => t !== q.t).sort(() => Math.random() - .5); for (const t of l) { const old = g[i]; g[i] = { ...q, t }; if (!lineAt(g, i)) { o.push(i); return; } g[i] = old; } }); return o; }
function box(g) { if (g.some(q => q.b)) return -1; const l = g.map((_, i) => i).filter(i => plain(g[i])); if (!l.length) return -1; const i = l[rnd(l.length)]; g[i] = { ...g[i], b: 1 }; return i; }
// O que a caixa pode fazer: [chave, nome]. corre = um glóbulo branco corre o tabuleiro e come uma por uma as peças iguais
const BOXES = [['corre', 'Glóbulo faminto!'], ['frota', 'Chamou reforço!'], ['tinta', 'Transfusão!'], ['vento', 'Atchim!'], ['mais', 'Mais 3 jogadas!'], ['kit', 'Kit de especiais!']];
// Aplica a surpresa a partir da casa c. Devolve o que mudou: r = estouro, g = tabuleiro novo, path = caminho do glóbulo, at = casas mudadas, more = jogadas
function surprise(g, c, k) {
  const n = {}, al = cells(i => plain(g[i]) || !g[i].x && !g[i].p && g[i].t >= 0); al.forEach(i => { n[g[i].t] = (n[g[i].t] || 0) + 1; }); const ts = Object.keys(n).map(Number).sort((a, b) => n[b] - n[a]);
  if (k === 'mais') return { more: 3 };
  if (k === 'kit') { const at = arm(g, 3); at.forEach((i, j) => { g[i].s = [1, 3, 4][j]; }); return { at }; }
  if (k === 'tinta') { const at = al.filter(i => g[i].t === ts[1]); return { at, g: g.map((q, i) => (at.includes(i) ? { ...q, t: ts[0] } : q)) }; }
  if (k === 'vento') { const y = Math.min(Math.max(Math.floor(c / W), 1), H - 2), at = cells(i => g[i].x !== 1 && Math.abs(Math.floor(i / W) - y) < 2); return { at, y, r: fire(g, at) }; }
  if (k === 'frota') { const skip = new Set(), go = [], hit = []; for (let j = 0; j < 4; j++) { const t = aim(g, skip); if (t < 0) break; skip.add(t); const l = [t, ...reach(g, t, 4).filter(i => i !== t)]; hit.push(...l); go.push([c, 4, l]); } return { r: fire(g, hit, [], [], go) }; }
  const path = [], left = al.filter(i => g[i].t === ts[0]); let p = c; while (left.length && path.length < 10) { left.sort((a, b) => Math.hypot(a % W - p % W, Math.floor(a / W) - Math.floor(p / W)) - Math.hypot(b % W - p % W, Math.floor(b / W) - Math.floor(p / W))); p = left.shift(); path.push(p); }
  return { path, t: ts[0], r: fire(g, path) };
}
const BACK = 6; // jogadas que a resposta certa devolve
// A resposta certa também resolve metade do que falta na fase, arredondando para cima: com pouco faltando, ela vence a fase.
// s = { got, tally, want, saved }. Devolve os números novos e as casas (placas, peças presas ou pacientes) que saem
function cure(g, L, s) {
  const half = n => Math.ceil(Math.max(0, n) / 2), tally = [...s.tally]; let got = s.got, at = [];
  if (L.m === 'junte') got += half(L.need - got); else if (L.m === 'pedido') s.want.forEach(t => { tally[t] += half(L.need - tally[t]); });
  else { at = cells(i => (L.m === 'limpe' ? g[i].x === 2 || g[i].l : g[i].p)); for (let i = at.length - 1; i > 0; i--) sw(at, i, rnd(i + 1)); at = at.slice(0, half(L.m === 'limpe' ? at.length : L.need - s.saved)); }
  return { got, tally, at };
}
const LEG = 6; // fases seguidas de cada tema no mapa
const themeOf = n => Math.floor((n - 1) / LEG) % WORLDS.length;
// Estrelas da fase: 1 com pergunta, 2 sem pergunta, 3 sem pergunta e com 4 jogadas ou mais de sobra
const starsOf = (left, aid) => (aid ? 1 : left > 3 ? 3 : 2);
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
// Quadrados de 2 x 2 da mesma peça
function squares(g) { const out = []; for (let i = 0; i < N - W; i++) if (i % W < W - 1 && g[i].t === g[i + 1].t && g[i].t === g[i + W].t && g[i].t === g[i + W + 1].t) out.push([i, i + 1, i + W, i + W + 1]); return out; }
const calmo = g => !runs(g).length && !squares(g).length; // nada para estourar
const near = (a, b) => a >= 0 && b >= 0 && a < N && b < N && (Math.abs(a - b) === W || Math.abs(a - b) === 1 && Math.floor(a / W) === Math.floor(b / W));
function lineAt(g, i) {
  const t = g[i].t, x = i % W, y = Math.floor(i / W); let h = 1, v = 1;
  for (let k = x - 1; k >= 0 && g[y * W + k].t === t; k--) h++;
  for (let k = x + 1; k < W && g[y * W + k].t === t; k++) h++;
  for (let k = y - 1; k >= 0 && g[k * W + x].t === t; k--) v++;
  for (let k = y + 1; k < H && g[k * W + x].t === t; k++) v++;
  if (h > 2 || v > 2) return true; const eq = (X, Y) => X >= 0 && X < W && Y >= 0 && Y < H && g[Y * W + X].t === t;
  return [-1, 1].some(a => [-1, 1].some(b => eq(x + a, y) && eq(x, y + b) && eq(x + a, y + b)));
}
const sw = (g, a, b) => { const q = g[a]; g[a] = g[b]; g[b] = q; };
// Peças que se alinham com a troca (vazio = troca sem efeito)
function tryMove(g, a, b) { if (g[a].x || g[b].x || g[a].l || g[b].l) return []; if (!g[a].p && !g[b].p && (g[a].s && g[b].s || g[a].s === 2 || g[b].s === 2)) return [g[a].t]; if (g[a].t === g[b].t) return []; sw(g, a, b); const r = [a, b].filter(i => lineAt(g, i)).map(i => g[i].t); sw(g, a, b); return r; }
function moves(g) {
  const out = [];
  for (let i = 0; i < N; i++) for (const j of [i % W < W - 1 ? i + 1 : -1, i + W < N ? i + W : -1]) { if (j < 0) continue; const m = tryMove(g, i, j); if (m.length) out.push([i, j, m]); }
  return out;
}
// Peças especiais (s): 1 e 5 choque deitado e em pé (4 em linha; a direção é a da troca), 2 coringa (5 em linha), 3 cápsula (L ou T), 4 ambulância (quadrado de 4)
const HELP = [null, ['Choque', 'limpa a linha toda'], ['Coringa', 'leva todas as iguais'], ['Cápsula', 'explode tudo em volta'], ['Ambulância', 'corre até onde você precisa'], ['Choque', 'limpa a coluna toda']];
const cells = f => [...Array(N).keys()].filter(f), away = (a, b) => Math.max(Math.abs(a % W - b % W), Math.abs(Math.floor(a / W) - Math.floor(b / W)));
const reach = (g, c, s) => cells(i => g[i].x !== 1 && (s === 1 ? Math.floor(i / W) === Math.floor(c / W) : s === 5 ? i % W === c % W : s === 3 ? away(i, c) < 3 : s === 4 ? i === c || near(i, c) : g[i].t === g[c].t));
// Para onde a ambulância vai: placa ou peça presa; sem elas, outra especial; sem especial, qualquer peça
function aim(g, skip) { const l = cells(i => g[i].x !== 1 && !g[i].p && !skip.has(i)); for (const f of [i => g[i].x === 2 || g[i].l, i => g[i].s, () => true]) { const o = l.filter(f); if (o.length) return o[rnd(o.length)]; } return -1; }
// Estoura as casas pedidas e tudo o que as peças especiais delas alcançam. calm = especiais já gastas, que saem sem disparar de novo
// fired = [casa, tipo, casas alcançadas (na ambulância, o destino vem primeiro)]; hits = placas atingidas, direto ou por explosão ao lado, e peças presas atingidas
function fire(g, start, made = [], calm = [], fired = []) {
  const dead = new Set(calm), hit = new Set(), queue = [], aimed = new Set(), kill = c => { if (g[c].p) return; if (g[c].x) { if (g[c].x === 2) hit.add(c); return; } if (g[c].l) { hit.add(c); return; } if (!dead.has(c)) { dead.add(c); if (g[c].s) queue.push(c); } };
  start.forEach(kill);
  while (queue.length) {
    const c = queue.shift(), s = g[c].s; let to; if (s === 4) { const t = aim(g, new Set([...dead, ...hit, ...aimed])); if (t < 0) { fired.push([c, 4, []]); continue; } aimed.add(t); to = [t, ...reach(g, t, 4).filter(i => i !== t && i !== c)]; } else to = reach(g, c, s).filter(i => i !== c);
    fired.push([c, s, to]); to.forEach(kill);
  }
  for (const c of dead) for (const j of [c - 1, c + 1, c - W, c + W]) if (near(c, j) && g[j].x === 2) hit.add(j);
  return { dead, made, fired, hits: [...hit], boxes: [...dead].filter(c => g[c].b) };
}
// Troca com peça especial (já trocadas de lugar). Coringa com comum leva todas dela; com outra especial, todas viram essa especial e disparam; dois coringas
// limpam o tabuleiro. Entre as outras três, os efeitos se somam, maiores. Vazio = troca comum
function power(g, a, b) {
  const p = g[a], q = g[b]; if (p.x || q.x || p.l || q.l || p.p || q.p || !(p.s && q.s || p.s === 2 || q.s === 2)) return null; const all = cells(i => g[i].x !== 1);
  if (p.s === 2 && q.s === 2) return fire(g, all, [], all.filter(i => !g[i].x && !g[i].l && !g[i].p), [[a, 2, all], [b, 2, all]]);
  if (p.s === 2 || q.s === 2) { const z = p.s === 2 ? a : b, o = z === a ? b : a, hit = all.filter(i => i !== z && g[i].t === g[o].t); return fire(g[o].s ? g.map((c, i) => hit.includes(i) && !c.s && !c.l ? { ...c, s: g[o].s === 1 || g[o].s === 5 ? 1 + 4 * (i % 2) : g[o].s } : c) : g, hit, [], [z], [[z, 2, hit]]); }
  const x = b % W, y = Math.floor(b / W), n5 = v => (v === 5 ? 1 : v), k = [n5(p.s), n5(q.s)].sort().join(''), cross = [[b, 1, reach(g, b, 1)], [b, 5, reach(g, b, 5)]];
  if (k === '11') return fire(g, cross.flatMap(f => f[2]), [], [a, b], cross);
  if (k === '13') return fire(g, all.filter(i => Math.abs(i % W - x) < 2 || Math.abs(Math.floor(i / W) - y) < 2), [], [a, b], [...cross, [b, 3, reach(g, b, 3)]]);
  if (k === '33') return fire(g, [...reach(g, a, 3), ...reach(g, b, 3)], [], [a, b], [[a, 3, reach(g, a, 3)], [b, 3, reach(g, b, 3)]]);
  // Três ambulâncias; se a outra for choque ou cápsula, cada uma leva esse efeito
  const skip = new Set([a, b]), go = [], hit = [], c0 = p.s === 4 ? q.s : p.s; for (let n = 0; n < 3; n++) { const t = aim(g, skip); if (t < 0) break; skip.add(t); const e = c0 === 4 ? 0 : c0 === 3 ? 3 : 1 + 4 * (n % 2), l = [t, ...reach(g, t, 4).filter(i => i !== t)]; hit.push(...l); go.push([b, 4, l]); if (e) { const m = reach(g, t, e); hit.push(...m); go.push([t, e, m]); } }
  return fire(g, hit, [], [a, b], go);
}
// O que estoura agora, e as peças especiais que nascem disso
function blast(g, at = []) {
  const rs = runs(g), all = [...rs, ...squares(g)]; if (!all.length) return null;
  const groups = [], made = [], join = {};
  for (const r of all) { const m = new Set(r); for (const q of groups.filter(x => r.some(c => x.has(c)))) { q.forEach(c => m.add(c)); groups.splice(groups.indexOf(q), 1); } groups.push(m); }
  for (const q of groups) {
    if (q.size < 4) continue; const l = rs.filter(r => q.has(r[0])), top = Math.max(0, ...l.map(r => r.length)), dir = new Set(l.map(r => r[1] - r[0])), s = top > 4 ? 2 : dir.size > 1 ? 3 : top > 3 ? (at.length ? (Math.abs(at[0] - at[1]) === 1 ? 1 : 5) : 1 + 4 * rnd(2)) : 4;
    const a = [...q].filter(c => !g[c].l), p = a.find(c => at.includes(c)) ?? a[a.length >> 1]; if (p !== undefined) { made.push([p, g[p].t, s]); join[p] = a; }
  }
  return { ...fire(g, groups.flatMap(q => [...q]), made), join }; // join = peças que se juntam para formar cada especial
}
// Transforma n peças comuns, sorteadas, em choques; devolve as casas
function arm(g, n) { const c = g.map((_, i) => i).filter(i => plain(g[i])); for (let i = c.length - 1; i > 0; i--) sw(c, i, rnd(i + 1)); return c.slice(0, n).map(i => { g[i] = { ...g[i], s: 1 + 4 * rnd(2) }; return i; }); }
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
  ['days', 'Assíduo', 'Jogue {n} dias seguidos', [2, 7, 30], [3, 0]],
  ['box', 'Caixinha de surpresas', 'Abra {n} surpresas', [5, 50, 200], [1, 5]]
];
const grade = (m, v) => m[3].filter(x => v >= x).length; // 0 = nenhuma, 1 = bronze, 2 = prata, 3 = ouro
// Missões do dia, as mesmas para todos: [número acompanhado, texto, quanto, tema]. ch e clean valem pelo maior; as outras somam
const POOL = [['got', 'Junte 200 peças', 200], ['made', 'Crie 4 peças especiais', 4], ['clean', 'Vença 2 fases seguidas sem pergunta', 2], ['w', 'Junte 60 peças de ', 60], ['ch', 'Faça 4 explosões seguidas', 4], ['won', 'Vença 3 fases', 3], ['pair', 'Troque duas especiais entre si', 1], ['card', 'Abra 2 cartas novas', 2]];
// open = temas que a pessoa já alcançou; cards = ainda dá para abrir carta nova (nas voltas das doenças não há cartas)
const missions = (d, open = WORLDS.length, cards = true) => [0, 1, 2].map(i => { const m = POOL[(d * 3 + i) % POOL.length], w = d % open; return m[0] === 'w' ? ['w' + w, m[1] + WORLDS[w].name, m[2]] : m[0] === 'card' && !cards ? ['box', 'Abra 3 caixas surpresa', 3] : m; });
// Peças caem e entram novas, deixando pelo menos uma jogada possível. Placa atingida perde uma camada; sem camadas, a casa se abre.
// from = linha de onde cada peça nova começa a cair
function drop(g, dead, made, k, hits = []) {
  const base = g.slice(), from = {}; for (const c of dead) base[c] = null; for (const c of hits) base[c] = g[c].l ? { ...g[c], l: 0 } : g[c].hp > 1 ? { ...g[c], hp: g[c].hp - 1 } : null;
  for (const [p, t, s] of made) base[p] = { t, s, id: ++uid, made: true };
  for (let x = 0; x < W; x++) {
    const v = []; for (let y = 0; y < H; y++) if (!base[y * W + x] || !base[y * W + x].x) v.push(y * W + x);
    const q = v.map(i => base[i]).filter(Boolean), n = v.length - q.length; v.forEach((i, j) => { base[i] = j < n ? null : q[j - n]; if (j < n) from[i] = Math.floor(v[0] / W) - n + j; });
  }
  let out; for (let n = 0; n < 60; n++) { out = base.map(q => q || mk(k)); if (moves(out).length) break; }
  return { g: out, from };
}
function fresh(k, b = Array(N).fill(null)) { for (;;) { const g = b.map(q => q || mk(k)); if (calmo(g) && moves(g).length) return g; } }
function mix(g) { const o = g.slice(), v = o.map((_, i) => i).filter(i => !o[i].x && !o[i].l && !o[i].p); for (let n = 0; n < 4000; n++) { for (let i = v.length - 1; i > 0; i--) sw(o, v[i], v[rnd(i + 1)]); if (calmo(o) && moves(o).length) return o; } return null; }
// Partida guardada: as peças voltam com números novos, para não repetir os das que ainda vão cair
const revive = g => g.map(q => { if (q.x) return q; const id = ++uid; return { ...q, id, t: q.p ? -1000 - id : q.t }; });
return { ILLS, TURN, lapOf, inLap, revive, cure, W, H, N, WORLDS, MAPS, FORMS, BACK, phase, board, fatN, lockN, deal, HELP, MODES, BOXES, box, exits, surprise, stem, LEG, themeOf, starsOf, key, fact, runs, squares, near, sw, tryMove, moves, power, blast, fire, arm, streak, drop, fresh, mix, MEDALS, grade, missions };
})();
if (typeof module !== 'undefined') module.exports = TRINCA;

if (typeof window !== 'undefined') window.M_TRINCA = K => {
const { $, esc, ic, api } = K, { W, H, N, WORLDS, BACK, HELP, phase, board, fatN, lockN, deal, BOXES, box, exits, surprise, stem, LEG, themeOf, starsOf, key, fact, near, sw, tryMove, moves, power, blast, fire, arm, streak, drop, fresh, mix, MEDALS, grade, missions, revive, cure, TURN, lapOf, inLap, ILLS } = TRINCA;
// Tema em jogo e suas peças
let cw = 0;
const T = () => WORLDS[cw], COL = t => T().col[t], low = (t, w = cw) => WORLDS[w].pieces[t], NAME = (t, w = cw) => { const n = low(t, w).slice(2); return n[0].toUpperCase() + n.slice(1); }; // "o coração" -> "Coração"
const NCL = WORLDS.reduce((a, w) => a + w.clues.flat().length, 0);
const MQ = matchMedia('(prefers-reduced-motion:reduce)'), calm = () => MQ.matches;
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
  zap: n => { for (let i = 0; i < Math.min(3 + n, 7); i++) { const t = i * .055; tone(1900 - i * 130, t, .1, { v: .13, w: 'sawtooth', to: 240, lp: 5200, wet: 1 }); air(t, .07, { v: .3, f: 5200, to: 1500, q: 2.5 }); } tone(74, 0, .5, { v: .3, w: 'square', to: 48, lp: 420 }); },
  box: () => { for (let i = 0; i < 9; i++) kick(i * .062, .22 + i * .05, .07); air(0, .6, { v: .16, f: 500, to: 5200, a: .5 }); },
  nhac: j => { tone(300 + j * 45, 0, .09, { v: .32, w: 'square', to: 130, lp: 1500 }); air(.02, .05, { v: .22, f: 2200 }); tone(PENTA[Math.min(j, 9)], .03, .16, { v: .16, w: 'triangle', wet: 1 }); },
  wind: () => { air(0, .22, { v: .3, f: 900, to: 3600, a: .2, q: .7 }); air(.24, .8, { v: .5, f: 3200, to: 350, q: .5, wet: 1 }); },
  win1: () => { [659, 784, 1047, 1319].forEach((f, i) => mar(f, i * .07, .3)); },
  // Voz da Boneca: uma sílaba por vogal, aguda e curtinha; e o latido
  fala: v => { const f = 560 + Math.random() * 130 + [0, 40, 90, -20, -60][v]; tone(f, 0, .095, { v: .15, w: 'sawtooth', lp: [2100, 2500, 3000, 1500, 1200][v], to: f * (.86 + Math.random() * .3), a: .014 }); tone(f * 2, 0, .07, { v: .05, w: 'triangle', a: .012 }); },
  auau: () => { [0, .17].forEach((t, i) => { tone(980 + i * 130, t, .1, { v: .26, w: 'square', to: 430, lp: 2600, wet: 1, a: .008 }); air(t, .05, { v: .16, f: 2400, to: 900 }); }); },
  up: j => { tone(700 + j * 110, 0, .16, { v: .24, w: 'triangle', to: 1100 + j * 150, wet: 1 }); },
  car: () => { for (let i = 0; i < 4; i++) tone(i % 2 ? 740 : 988, i * .11, .12, { v: .2, w: 'square', lp: 2600, wet: 1, a: .012 }); },
  crack: () => { kick(.05, .6, .12); [0, .04, .09].forEach((t, i) => air(.05 + t, .06, { v: .42 - i * .08, f: 1700 - i * 350, q: 1.6 })); tone(420, .06, .12, { v: .2, w: 'triangle', to: 160 }); },
  land: v => { tone(210 + Math.random() * 60, 0, .07, { v: .07 + v * .06, to: 120 }); },
  low: () => { kick(0, .75); kick(.18, .5); },
  // Passos no mapa, conforme o chão: tecido, mucosa, osso e sangue
  passo: ([w, k]) => { if (w === 2) { tone(k % 2 ? 1180 : 990, 0, .06, { v: .13, w: 'triangle', wet: 1 }); air(0, .02, { v: .16, f: 2600 }); } else if (w === 0) { tone(k % 2 ? 210 : 180, 0, .08, { v: .22, to: 110 }); air(0, .03, { v: .07, f: 900 }); } else { tone(k % 2 ? 340 : 290, 0, .09, { v: .15, to: w === 1 ? 150 : 620 }); air(0, .05, { v: .08, f: 1300, to: 500 }); } },
  star: i => { const f = [784, 988, 1319][i]; mar(f, 0, .36); tone(f * 2, .02, .6, { v: .12, wet: 1 }); kick(0, .5); },
  win: () => { [[[392, 494, 587], 0, .17], [[392, 494, 587], .19, .17], [[440, 523, 659], .38, .3], [[523, 659, 784, 1047], .74, 1.3]].forEach(([c, t, d]) => { c.forEach(f => brass(f, t, d, .13)); tone(c[0] / 2, t, d, { v: .3, w: 'triangle' }); kick(t, .8); }); air(.74, 1.2, { v: .2, f: 6500, k: 'highpass', wet: 1 }); [1047, 1319, 1568, 2093, 2637].forEach((f, i) => mar(f, .86 + i * .08, .18)); },
  lose: () => { [[392, 0], [349, .24], [330, .48], [262, .76]].forEach(([f, t]) => { mar(f, t, .28); tone(f / 2, t, .4, { v: .2, w: 'triangle' }); }); }
};
function beep(k, a) {
  if (!somOn() || K.cur() !== 'trinca' || navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
  try { if (!AC) audio(new (window.AudioContext || window.webkitAudioContext)()); if (AC.state !== 'running') AC.resume(); if (k === 'org') orgSom(a); else SND[k](a); } catch { /* sem som */ }
}
// Vibração do celular (Android; o iPhone não deixa um site vibrar). Liga e desliga no menu, e vale para todos os jogos. Cada peça tem o seu ritmo, junto com a animação
let buzzed = false; // só corta a vibração que este jogo começou
const shake = p => { if (K.cur() !== 'trinca') return; try { if (navigator.vibrate && localStorage.getItem('m_vib') !== '0') { buzzed = true; navigator.vibrate(p); } } catch { /* sem vibração */ } };
const canVib = () => typeof navigator.vibrate === 'function' && !/iP(hone|ad|od)/.test(navigator.userAgent), vibOn = () => { try { return localStorage.getItem('m_vib') !== '0'; } catch { return true; } };
const BUZ = { choque: [30, 25, 30, 25, 30, 25, 80], coringa: [60, 90, 60, 90, 150], capsula: [160], ambulancia: [45, 60, 45, 60, 45, 60, 45, 60, 100], dupla: [80, 40, 80, 40, 220], caixa: [18, 45, 18, 45, 18, 45, 18, 45, 18, 45, 18, 45, 18, 45], abriu: [70], nasceu: [28, 40, 45], vento: [320], quebra: [35], nao: [30, 50, 30], perdeu: [220], salvo: [40, 50, 90], ganhou: [50, 60, 50, 60, 50, 60, 260], pouso: [70], festa: [90, 50, 160] };
const buz = (k, d = 0) => { if (d) { const me = run; setTimeout(() => { if (me === run) shake(BUZ[k]); }, d); } else shake(BUZ[k]); };

// ---------- O que fica guardado neste aparelho ----------
// best = recorde de pontos, far = última fase vencida, at = parada onde a Boneca está, star = estrelas de cada fase, seen = vezes que cada curiosidade apareceu, st = números das
// medalhas, md = grau já anunciado de cada medalha, day e days = último dia jogado e dias seguidos, mi = andamento das missões do dia, gift = peças de choque ganhas,
// pz = prêmios de volta já abertos, wr = roupa da Boneca em uso, por lugar,
// run = pontos e fases limpas de quem acabou de vencer, que continuam na próxima, game = partida em andamento, para continuar se o celular fechar o app. first (tema inicial, de antes do mapa) some na primeira abertura
let S = null;
const sKey = () => 'm_trinca_' + (K.me() ? K.me().id : '');
const LOADED = () => ({ best: 0, far: 0, at: 0, star: {}, seen: {}, st: {}, md: null, day: 0, mi: [0, 0, 0], gift: 0, pz: 0, wr: {} });
const stored = () => { try { const o = JSON.parse(localStorage.getItem(sKey()) || '{}'); return o && typeof o === 'object' ? o : {}; } catch { return {}; } };
// Junta o que outra aba deste aparelho já conquistou: fica sempre o maior, para uma aba não apagar o progresso da outra
function blend(o) {
  for (const k of ['best', 'far', 'pz']) if (typeof o[k] === 'number' && o[k] > S[k]) S[k] = o[k]; for (const k of ['star', 'seen', 'st']) if (o[k] && typeof o[k] === 'object') for (const i in o[k]) if (o[k][i] > (S[k][i] || 0)) S[k][i] = o[k][i];
  if (Array.isArray(o.md) && S.md) o.md.forEach((t, i) => { if (t > (S.md[i] || 0)) S.md[i] = t; });
}
// Outra aba gravou: missões, presentes e roupa passam a ser os dela; a partida também, se aqui não houver uma aberta
addEventListener('storage', e => {
  if (!S || e.key !== sKey()) return; const o = stored(); blend(o); if (!o.star) return; for (const k of ['mi', 'gift', 'day', 'dn', 'mo', 'wr', ...(on ? [] : ['game', 'run'])]) if (k in o) S[k] = o[k];
  if (M) { M.wake(); if (!on && !ending && $('#s-trinca').classList.contains('mapa') && !$('#tvK').hidden) card(); }
});
function load() { S = { ...LOADED(), ...stored() }; for (const [k, v] of Object.entries(LOADED())) if (v != null && (S[k] == null || typeof S[k] !== typeof v || Array.isArray(S[k]) !== Array.isArray(v))) S[k] = v; if (S.md && !Array.isArray(S.md)) S.md = null; if (S.game && !(Array.isArray(S.game.g) && S.game.g.length === N && S.game.g.every(Boolean) && Array.isArray(S.game.tally) && Array.isArray(S.game.want) && S.game.n0 >= 1 && S.game.left >= 0)) S.game = null; if (S.run && !(S.run.pts >= 0 && S.run.clean >= 0)) delete S.run; if (S.first != null) { delete S.first; for (let n = 1; n <= S.far; n++) S.star[n] = 1; if (S.game) S.game.lost = 1; } while (S.star[S.far + 1]) S.far++; if (!(S.at >= 1 && S.at <= reach())) S.at = S.far + 1; if (S.game && S.game.lost) { S.best = Math.max(S.best, S.game.pts); S.game = null; } if (!S.md) S.md = MEDALS.map(m => grade(m, stat(m[0]))); }
const save = () => { blend(stored()); try { localStorage.setItem(sKey(), JSON.stringify(S)); } catch { /* sem armazenamento */ } };
const num = n => n.toLocaleString('pt-BR');
const today = () => { const d = new Date(); return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5); };
const stat = k => (k === 'far' || k === 'best' ? S[k] : k === 'card' ? found() : S.st[k] || 0);
const MAX = { ch: 1, clean: 1, days: 1 }, TIER = ['', 'bronze', 'prata', 'ouro'];
let news = []; // o que a próxima janela anuncia
const today3 = () => missions(S.day, ...(Array.isArray(S.mo) ? S.mo : able())); // S.mo = o que era possível quando o dia começou, para a missão não mudar no meio
const able = () => [Math.min(WORLDS.length, Math.floor((reach() - 1) / LEG) + 1), found() < NCL - 1 && !illOf(S.far + 1) && !illOf(S.far + 2)];
function newDay() { const d = today(); if (S.day === d) { if (!Array.isArray(S.mo)) S.mo = able(); return; } S.mo = able(); const n = S.day === d - 1 ? (S.dn || 0) + 1 : 1; S.day = d; S.dn = n; S.mi = [0, 0, 0]; bump('days', n); }
// Jogada em andamento: se ela não terminar, o que somou volta atrás, como o tabuleiro
let undo = null; const hold = () => { undo = undo || JSON.stringify([S.st, S.mi, S.gift]); }, unhold = () => { if (undo) { [S.st, S.mi, S.gift] = JSON.parse(undo); undo = null; news = []; toast = ''; } };
// Soma (ou guarda o maior) para as medalhas e para as missões do dia; missão cumprida vira uma peça de choque na próxima fase
function bump(k, n = 1) {
  if (!n) return; const add = v => (MAX[k] ? Math.max(v || 0, n) : (v || 0) + n); if (k !== 'card' && !/^(got|won|w\d)$/.test(k)) S.st[k] = add(S.st[k]);
  today3().forEach((m, i) => { if (m[0] !== k || S.mi[i] >= m[2]) return; S.mi[i] = Math.min(m[2], add(S.mi[i])); if (S.mi[i] < m[2]) return; S.gift++; S.st.mis = (S.st.mis || 0) + 1; toast = `Missão cumprida: ${m[1]}!`; news.push(`<div class="tv-nw"><i class="ok">${ic('check', 26)}</i><span><b>Missão cumprida!</b>${m[1]}. Você ganhou uma peça de choque.</span></div>`); });
}
let toast = '';
const medal = (m, t) => `<i class="tv-md t${t}">${pic(m[4][1], m[4][0])}</i>`;
function award() { MEDALS.forEach((m, i) => { const t = grade(m, stat(m[0])); if (t <= (S.md[i] || 0)) return; S.md[i] = t; news.push(`<div class="tv-nw">${medal(m, t)}<span><b>Medalha de ${TIER[t]}!</b>${m[1]}: ${goal(m, t - 1).toLowerCase()}.</span></div>`); }); }
const goal = (m, t) => { const n = m[3][t], s = m[2].replace('{n}', num(n)); return n > 1 ? s : s.replace('perguntas', 'pergunta').replace('vezes', 'vez'); };
const tell = () => { const h = news.join(''); news = []; if (h) setTimeout(() => beep('star', 2), 700); return h; };
const nMed = () => S.md.reduce((a, b) => a + b, 0);
const found = w => Object.keys(S.seen).filter(k => w == null || k.startsWith(w + '.')).length;

// ---------- Desenhos ----------
// Peças com volume, já prontas numa imagem só: 6 por tema, um tema por linha; na quinta, os obstáculos e a ambulância; na sexta, o paciente e as surpresas (feitas em arte/plantao)
const SHEET = 'trinca-pecas.webp', IMG = new Image(); let shOk = null;
const sheet = () => shOk || (shOk = new Promise(ok => { IMG.onload = () => ok(); IMG.onerror = () => { shOk = null; ok(); }; IMG.src = SHEET; }));
const pic = (t, w = cw) => `<svg viewBox="${t * 96} ${w * 96} 96 96" aria-hidden="true"><image href="${SHEET}" width="576" height="576"/></svg>`;

// ---------- Cartão em Praticar ----------
function entry() {
  if (!S) load(); $('#tvE').innerHTML = `<a class="tv-e" href="#trinca"><i aria-hidden="true">${pic(1, 0)}${pic(0, 0)}${pic(0, 2)}</i><span><b>Plantão de Três</b><small>${S.best ? `Recorde: ${num(S.best)} pontos` : 'Junte 3 peças do corpo'}</small></span><em>Jogar</em></a>`;
}

// ---------- Partida ----------
let want = [], tot = 0, saved = 0, lastBox = '', idleT; // pedido da fase, obstáculos no começo, pacientes salvos, última surpresa
let B = null, FX, g = null, L, n0, pts, got, left, tally, helps, clean, on = false, busy = true, sel = -1, cur = -1, size = 48, tipT, run = 0, aid = 0, owe = 0; // aid = perguntas usadas nesta fase; owe = resposta certa que ainda não ajudou no tabuleiro
function build() {
  $('#tvH').innerHTML = `<div id="tvZ"></div><section class="tv-mon" id="tvM"><div><small id="tvS"></small><b id="tvC"></b></div><div class="tv-mv"><b id="tvL"></b><small>jogadas</small></div>
    <div class="tv-pl"><svg viewBox="0 0 300 30" preserveAspectRatio="none" aria-hidden="true">${['', 'id="tvP" pathLength="100" stroke-dasharray="100 200" stroke-dashoffset="100"'].map(a => `<path ${a} d="M2 17H48l6-6 6 6h10l5 8 8-23 8 26 6-11h41l6-6 6 6h10l5 8 8-23 8 26 6-11h41l6-6 6 6h10l5 8 8-23 8 26 6-11h14"/>`).join('')}</svg><span id="tvN"></span></div></section>
    <div id="tvW"><canvas id="tvG" aria-hidden="true"></canvas><canvas id="tvX" aria-hidden="true"></canvas><div id="tvB" tabindex="0" role="application" aria-label="Tabuleiro. Use as setas para andar, Enter para escolher e uma seta para trocar."></div><div id="tvO" aria-hidden="true"></div><div id="tvI" aria-hidden="true"></div><div id="tvR" aria-hidden="true" hidden></div></div>
    <div id="tvY" aria-live="polite"></div><div id="tvV" role="dialog" aria-modal="true" aria-label="Plantão de Três" hidden></div><div id="tvK" hidden></div>`;
  B = $('#tvB'); FX = $('#tvX').getContext('2d'); size = 0; FN = getComputedStyle(B).getPropertyValue('--tvf').trim() || 'Inter,sans-serif';
  B.addEventListener('pointerdown', down); B.addEventListener('keydown', keys); new ResizeObserver(fit).observe($('#tvW'));
}
function fit() {
  if (!B || !$('#tvW').clientWidth) return; const r = $('#tvW'), s = Math.floor(Math.min((r.clientWidth - 16) / W, (r.clientHeight - 22) / H)); if (s < 12) return;
  DPR = Math.min(SHARP[lvl], devicePixelRatio || 1); for (const [id, m] of [['#tvX', 0], ['#tvG', 2 * GM]]) { const c = $(id), w = Math.round((r.clientWidth + m) * DPR), h = Math.round(r.clientHeight * DPR); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } }
  FX.setTransform(DPR, 0, 0, DPR, 0, 0); size = s; B.style.width = W * s + 'px'; B.style.height = H * s + 'px'; OX = B.offsetLeft; OY = B.offsetTop; cut(); tray(); wake();
}
function hud() {
  const n = Math.min(got, L.need), chip = (i, v) => `<i>${i}${v > 0 ? `<b>${v}</b>` : ic('check', 18)}</i>`; $('#tvS').textContent = `Fase ${inLap(n0)} · ${place_(n0)}`; $('#tvC').textContent = num(pts) + ' pontos';
  $('#tvL').textContent = left; $('#tvM').classList.toggle('low', left < 4); const h = L.m === 'junte' ? n + '/' + L.need : L.m === 'pedido' ? want.map(t => chip(pic(t), L.need - tally[t])).join('') : L.m === 'limpe' ? chip(wallPic(), walls()) : chip(pic(0, 5), L.need - saved);
  if ($('#tvN').dataset.h !== h) { $('#tvN').dataset.h = h; $('#tvN').innerHTML = h; } $('#tvP').style.strokeDashoffset = 100 - Math.min(1, part()) * 100;
}
const walls = () => (g ? g.filter(q => q.x === 2 || q.l).length : 0), fatty = () => cw === 0 || cw === 3, wallPic = () => (fatty() ? pic(0, 4) : pic(cw === 1 ? 4 : 3, 4));
const part = () => (L.m === 'junte' ? got / L.need : L.m === 'pedido' ? want.reduce((a, t) => a + Math.min(tally[t], L.need), 0) / 2 / L.need : L.m === 'limpe' ? (tot - walls()) / (tot || 1) : saved / L.need); // quanto da fase já foi, de 0 a 1
const lack = () => { const f = (n, a, b) => (n === 1 ? `Falta 1 ${a}` : `Faltam ${n} ${b}`), w = want.filter(t => tally[t] < L.need); return L.m === 'junte' ? f(L.need - got, 'peça', 'peças') : L.m === 'pedido' ? 'Faltam ' + w.map(t => `${L.need - tally[t]} de ${NAME(t)}`).join(' e ') : L.m === 'limpe' ? f(walls(), fatty() ? 'placa' : 'peça presa', fatty() ? 'placas' : 'peças presas') : f(L.need - saved, 'paciente', 'pacientes'); };
// Título e explicação do objetivo da fase
const aimOf = () => (L.m === 'junte' ? [`Junte ${L.need} peças`, 'Junte quaisquer peças. Mais de 3 criam uma peça que ajuda!'] : L.m === 'pedido' ? [`Junte ${L.need} de cada`, `Pedido: ${NAME(want[0])} e ${NAME(want[1])}. A célula-tronco muda a cada jogada!`] : L.m === 'limpe' ? (fatty() ? [`Quebre ${tot} placas`, 'Exploda peças ao lado das placas de gordura.'] : [`Solte ${tot} peças`, `Junte as peças presas no ${cw === 1 ? 'muco' : 'gesso'} com iguais.`]) : [`Salve ${L.need} pacientes`, 'Exploda as peças embaixo deles, até chegarem às setas.']);
const say = (t, txt) => { $('#tvY').innerHTML = `${t == null ? '' : pic(t)}<span>${txt}</span>`; };
const untip = () => { clearTimeout(tipT); clearTimeout(idleT); hint = null; };
// Com o tabuleiro parado, de vez em quando uma peça se mexe (quase sempre a da surpresa)
function idle() { clearTimeout(idleT); if (calm()) return; idleT = setTimeout(() => { if (busy || K.cur() !== 'trinca' || !g) return; const l = [...V.values()].filter(e => !e.fat && !e.l), b = l.find(e => e.b), e = b && Math.random() < .6 ? b : l[Math.floor(Math.random() * l.length)]; if (e) { e.vs = 5.5; wake(); } idle(); }, 2400); }
// A jogada que mais ajuda no objetivo da fase, olhando só o primeiro estouro
function best(m) {
  let top = -1, o = m[0]; for (const k of m) {
    const h = g.slice(); sw(h, k[0], k[1]); const c = power(h, k[0], k[1]) || blast(h, k); if (!c) continue; let v = c.dead.size + c.made.length * 3 + c.boxes.length * 5 + c.hits.length * 9;
    for (const i of c.dead) { if (L.m === 'pedido' && want.includes(h[i].t) && tally[h[i].t] < L.need) v += 3; if (L.m === 'resgate') for (let y = i - W; y >= 0; y -= W) if (h[y].p) v += 6; } if (v > top) { top = v; o = k; }
  } return o;
}
function tips() {
  untip(); idle(); const m = moves(g); if (!m.length) return; const end = left < 6 || L.m === 'limpe' && walls() < 3;
  const show = () => { const k = best(m); hint = [g[k[0]].id, g[k[1]].id]; if (end && (L.m === 'limpe' || L.m === 'resgate')) { g.forEach((q, i) => { if (q.l || q.x === 2 || q.p) { const e = V.get(q.id); if (e) e.kick = 1; flash(i, '#ffe066', 2.2); } }); say(null, `${lack()}. ${aimOf()[1]}`); } wake(); };
  if (!S.far && n0 === 1 && !got) show(); else tipT = setTimeout(show, end ? 4000 : 8000);
}

// ---------- Palco: peças, raios e explosões num canvas só ----------
// O navegador só desenha enquanto algo se mexe; com o tabuleiro parado, para, para poupar a bateria.
let DPR = 1, OX = 0, OY = 0, V = new Map(), parts = [], raf = 0, last = 0, hint = null, cuts = null, waits = [], landAt = 0, slow = 0, lvl = 0, lite = false;
// Começa na nitidez total da tela; se o celular engasgar, desce um degrau por vez. lite = último degrau, com menos gotas
const SHARP = [4, 3, 2, 1.25], GM = 8; // GM = sobra lateral para a sombra da moldura não ser cortada
const row = i => Math.floor(i / W), dist = (a, b) => Math.hypot(a % W - b % W, row(a) - row(b));
const FRAME = [['#ffe3ea', '#ff7fa3', '#b01f52'], ['#ffedb0', '#ffa63d', '#b3491a'], ['#ffffff', '#9fc4f5', '#3a5fae'], ['#ffd6cf', '#ff6b6b', '#74102b']]; // moldura: luz, cor, sombra
for (const C of [window.CanvasRenderingContext2D, window.Path2D]) if (C && !C.prototype.roundRect) C.prototype.roundRect = function (x, y, w, h) { this.rect(x, y, w, h); }; // aparelhos antigos: canto reto
const cvs = (w, h = w) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h)); return c; };
// Deixa as peças do tema prontas no tamanho exato da tela, com a sombra embaixo e uma versão branca para o clarão
function cut() {
  if (!IMG.naturalWidth) { sheet().then(() => { if (IMG.naturalWidth) { cut(); wake(); } else setTimeout(() => { if (K.cur() === 'trinca') cut(); }, 3000); }); return; }
  const z = Math.round(size * DPR), key = z + '/' + cw; if (cuts && cuts.key === key) return; const PX = IMG.naturalWidth / 6, p = Math.round(z * 1.3), o = (p - z * .95) / 2;
  const mk1 = (sx, sy) => { const c = cvs(p), x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.shadowColor = 'rgba(8,2,24,.55)'; x.shadowBlur = z * .09; x.shadowOffsetY = z * .055; x.drawImage(IMG, sx * PX, sy * PX, PX, PX, o, o, z * .95, z * .95); return c; };
  const wh = c => { const d = cvs(p), x = d.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(IMG, c * PX, cw * PX, PX, PX, o, o, z * .95, z * .95); x.globalCompositeOperation = 'source-in'; x.fillStyle = '#fff'; x.fillRect(0, 0, p, p); return d; };
  const six = [0, 1, 2, 3, 4, 5]; cuts = { key, k: p / z, img: six.map(t => mk1(t, cw)), white: six.map(wh), fat: [mk1(1, 4), mk1(0, 4)], car: mk1(2, 4), lock: mk1(cw === 1 ? 4 : 3, 4), siren: mk1(5, 4), pat: mk1(0, 5), box: mk1(1, 5), run: mk1(2, 5), wind: mk1(5, 5), pill: pill(p, z), arrow: arrow(p, z), dna: dna(p, z), glow: {}, blob: {}, orb: orb(p, z), halo: halo(p, z) };
}
// Bolha de vidro com anel colorido (peça de 5) e anel elétrico (peça de choque)
function orb(p, z) {
  const c = cvs(p), x = c.getContext('2d'), m = p / 2, r = z * .5, a = x.createConicGradient ? x.createConicGradient(0, m, m) : x.createLinearGradient(0, 0, p, p); ['#ff5a7a', '#ffd23f', '#4dffa6', '#4db8ff', '#c77dff', '#ff5a7a'].forEach((q, i) => a.addColorStop(i / 5, q));
  x.lineWidth = z * .085; x.strokeStyle = a; x.beginPath(); x.arc(m, m, r, 0, 7); x.stroke(); x.lineWidth = z * .025; x.strokeStyle = '#fff'; x.beginPath(); x.arc(m, m, r + z * .02, 0, 7); x.stroke(); return c;
}
// Aro de cápsula de remédio, metade vermelho e metade branco
function pill(p, z) {
  const c = cvs(p), x = c.getContext('2d'), m = p / 2, r = z * .5, arc = (q, w, a, b, R = r) => { x.strokeStyle = q; x.lineWidth = z * w; x.beginPath(); x.arc(m, m, R, a, b); x.stroke(); };
  x.fillStyle = 'rgba(255,255,255,.14)'; x.beginPath(); x.arc(m, m, r, 0, 7); x.fill(); arc('#4a0826', .16, 0, 7); arc('#ff2f55', .115, 1.57, 4.71); arc('#ffffff', .115, -1.57, 1.57); arc('rgba(255,255,255,.75)', .025, 3.5, 4.5, r + z * .02); arc('rgba(120,130,170,.55)', .025, .3, 1.4, r + z * .025); return c;
}
// Setas do choque (deitadas; em pé, giram) e aro da célula-tronco
function arrow(p, z) { const c = cvs(p), x = c.getContext('2d'), m = p / 2; x.lineJoin = x.lineCap = 'round'; for (const d of [-1, 1]) for (const [q, w] of [['#0a2b66', .12], ['#fff27a', .06]]) { x.strokeStyle = x.fillStyle = q; x.lineWidth = z * w; x.beginPath(); x.moveTo(m + d * z * .42, m - z * .13); x.lineTo(m + d * z * .56, m); x.lineTo(m + d * z * .42, m + z * .13); x.closePath(); x.stroke(); x.fill(); } return c; }
function dna(p, z) { const c = cvs(p), x = c.getContext('2d'), m = p / 2; x.lineCap = 'round'; for (const [q, w] of [[0, .12], [1, .075]]) for (let i = 0; i < 6; i++) { x.strokeStyle = q ? COL(i) : '#1a0f30'; x.lineWidth = z * w; x.beginPath(); x.arc(m, m, z * .49, i * 1.047, i * 1.047 + .72); x.stroke(); } return c; }
function halo(p, z) { const c = cvs(p), x = c.getContext('2d'), m = p / 2, a = x.createRadialGradient(m, m, z * .3, m, m, z * .62); a.addColorStop(0, 'rgba(120,225,255,0)'); a.addColorStop(.62, 'rgba(120,225,255,.75)'); a.addColorStop(.74, 'rgba(255,255,255,.95)'); a.addColorStop(.84, 'rgba(90,190,255,.6)'); a.addColorStop(1, 'rgba(90,190,255,0)'); x.fillStyle = a; x.fillRect(0, 0, p, p); return c; }
// Pontos que sobem do tabuleiro: escritos uma vez e só esticados depois
const label = (t, f, w) => { const id = t + f + w, o = cuts.txt || (cuts.txt = {}); if (o[id]) return o[id]; if (Object.keys(o).length > 40) cuts.txt = {}; const z = DPR * 1.15, F_ = `800 ${w}px ${FN}`; FX.font = F_; const b = FX.measureText(t).width + w * .5, c = cvs(b * z, w * 1.5 * z), x = c.getContext('2d'); x.scale(z, z); x.font = F_; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round'; x.lineWidth = w * .24; x.strokeStyle = '#2a0f52'; x.strokeText(t, b / 2, w * .75); x.fillStyle = f; x.fillText(t, b / 2, w * .75); c.w = b; return (cuts.txt[id] = c); };
const glow = c => cuts.glow[c] || (cuts.glow[c] = (() => { const d = cvs(96), x = d.getContext('2d'), a = x.createRadialGradient(48, 48, 0, 48, 48, 48); a.addColorStop(0, '#fff'); a.addColorStop(.25, c); a.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = a; x.fillRect(0, 0, 96, 96); return d; })());
const blob = c => cuts.blob[c] || (cuts.blob[c] = (() => { const d = cvs(32), x = d.getContext('2d'); x.fillStyle = c; x.beginPath(); x.arc(16, 16, 14, 0, 7); x.fill(); let a = x.createRadialGradient(12, 10, 2, 16, 16, 15); a.addColorStop(0, 'rgba(255,255,255,.75)'); a.addColorStop(.4, 'rgba(255,255,255,0)'); a.addColorStop(1, 'rgba(20,0,40,.5)'); x.fillStyle = a; x.beginPath(); x.arc(16, 16, 14, 0, 7); x.fill(); x.fillStyle = '#fff'; x.beginPath(); x.ellipse(11, 9, 3.6, 2.4, -.6, 0, 7); x.fill(); return d; })());
// Tabuleiro com moldura em relevo, no formato da fase
function tray() {
  const c = $('#tvG'), x = c.getContext('2d'); x.setTransform(DPR, 0, 0, DPR, GM * DPR, 0); x.clearRect(-GM, 0, c.width, c.height); if (!g) return; const on = i => g[i] && g[i].x !== 1, F = FRAME[cw];
  // União das casas: cada uma arredondada, mais uma faixa entre vizinhas, para só arredondar os cantos de fora
  const path = (e, r, dy = 0) => { const p = new Path2D(), h = size / 2; for (let i = 0; i < N; i++) { if (!on(i)) continue; const X0 = OX + i % W * size, Y0 = OY + row(i) * size + dy; p.roundRect(X0 - e, Y0 - e, size + 2 * e, size + 2 * e, r); if (i % W < W - 1 && on(i + 1)) p.rect(X0 + h, Y0 - e, size, size + 2 * e); if (i + W < N && on(i + W)) p.rect(X0 - e, Y0 + h, size + 2 * e, size); } return p; };
  const gr = (a, b, d) => { const q = x.createLinearGradient(0, OY, 0, OY + H * size); q.addColorStop(0, a); q.addColorStop(.5, b); q.addColorStop(1, d || b); return q; };
  x.save(); x.shadowColor = 'rgba(20,4,40,.55)'; x.shadowBlur = 22 * DPR; x.shadowOffsetY = 12 * DPR; x.fillStyle = F[2]; x.fill(path(7, 15, 5)); x.restore();
  x.fillStyle = gr(F[1], F[1], F[2]); x.fill(path(7, 15)); x.fillStyle = gr(F[0], F[1]); x.fill(path(5.5, 13, -1)); x.fillStyle = F[2]; x.fill(path(2.5, 10)); x.fillStyle = gr('#33215f', '#23154a', '#1b0f3c'); x.fill(path(1, 9, 1));
  for (let i = 0; i < N; i++) if (on(i)) { const X = OX + i % W * size, Y = OY + row(i) * size; x.fillStyle = (i % W + row(i)) % 2 ? 'rgba(255,255,255,.075)' : 'rgba(255,255,255,.13)'; x.beginPath(); x.roundRect(X + 1.5, Y + 1.5, size - 3, size - 3, size * .2); x.fill(); x.fillStyle = 'rgba(255,255,255,.07)'; x.beginPath(); x.roundRect(X + 3, Y + 2.5, size - 6, size * .3, size * .16); x.fill(); }
  if (L && L.m === 'resgate') for (let c0 = 0; c0 < W; c0++) for (let y = H - 1; y >= 0; y--) if (on(y * W + c0)) { const X0 = OX + (c0 + .5) * size, Y0 = OY + (y + 1) * size; x.lineCap = x.lineJoin = 'round'; for (const [q, w] of [['#0b5a3a', 7], ['#5dffab', 4]]) { x.strokeStyle = q; x.lineWidth = w; x.beginPath(); x.moveTo(X0 - size * .17, Y0 - 3); x.lineTo(X0, Y0 + size * .1); x.lineTo(X0 + size * .17, Y0 - 3); x.stroke(); } break; }
}
const newV = (q, i, y = row(i)) => { const e = { t: q.t, s: q.s, fat: q.x === 2 ? q.hp : 0, l: q.l, p: q.p, b: q.b, c: q.c, x: i % W, y, tx: i % W, ty: row(i), vy: 0, sq: 0, vs: 0, dly: 0, mode: '', kick: 0, top: y }; V.set(q.id, e); return e; };
// Põe todas as peças no lugar, sem queda
function place() { const old = V; V = new Map(); g.forEach((q, i) => { if (q.x === 1) return; const o = old.get(q.id), e = newV(q, i); if (o && (o.x !== e.x || o.y !== e.y)) { e.x0 = o.x; e.y0 = o.y; e.x = o.x; e.y = o.y; e.mode = 'tw'; e.t0 = performance.now(); e.d = 280; } }); wake(); }
function slide(a, b) { const n = performance.now(); for (const i of [a, b]) { const e = V.get(g[i].id); if (!e) continue; e.x0 = e.x; e.y0 = e.y; e.tx = i % W; e.ty = row(i); e.mode = 'tw'; e.t0 = n; e.d = calm() ? 60 : 165; } wake(); }
const topOf = x => { for (let y = 0; y < H; y++) if (g[y * W + x].x !== 1) return y; return 0; };
// Queda com gravidade: cada coluna solta um pouco depois da vizinha, e as de baixo antes das de cima
function fall(from) {
  const live = new Set(g.map(q => q.id)), n = performance.now(); for (const [id] of V) if (!live.has(id)) V.delete(id);
  for (let x = 0; x < W; x++) { let k = 0; for (let y = H - 1; y >= 0; y--) { const i = y * W + x, q = g[i]; if (q.x === 1) continue; let e = V.get(q.id); if (q.x) { if (e) e.fat = q.hp; else newV(q, i); continue; }
    if (!e) { e = newV(q, i, q.made ? y : from[i]); if (q.made) { delete q.made; e.kick = 1; flash(i, '#fff', 1.5); } } e.l = q.l; e.b = q.b; e.tx = x; e.ty = y; if (e.y < e.ty) { e.mode = 'fall'; e.x = x; e.vy = 0; e.dly = n + (calm() ? 0 : x * 9 + k++ * 16); } } }
  wake();
}
// Começo da fase: o tabuleiro enche de cima
function pour() { V = new Map(); g.forEach((q, i) => { if (q.x === 1) return; if (q.x) { newV(q, i); return; } newV(q, i, row(i) - H - .5); }); fall({}); }
const moving = () => { for (const e of V.values()) if (e.mode) return true; return false; };
const settled = () => new Promise(ok => { waits.push(ok); wake(); });
const wake = () => { rest_ = false; if (!raf && B) { last = 0; raf = requestAnimationFrame(frame); } };
function frame(now) {
  raf = 0; if (K.cur() !== 'trinca' || !g) return; if (rest_ && last && now - last < 30) { raf = requestAnimationFrame(frame); return; } if (!rest_ && last && !lite) { slow = now - last > 30 ? slow + 1 : Math.max(0, slow - .5); if (slow > 24) { slow = 0; lite = ++lvl === SHARP.length - 1; fit(); cancelAnimationFrame(raf); raf = 0; } } const dt = last ? Math.min(.034, (now - last) / 1000) : .016; last = now; let act = false, sp = false; const soft = calm();
  for (const e of V.values()) {
    if (e.mode === 'tw') { const k = Math.max(0, Math.min(1, (now - e.t0) / e.d)), q = 1 - (1 - k) ** 3; e.x = e.x0 + (e.tx - e.x0) * q; e.y = e.y0 + (e.ty - e.y0) * q; if (k >= 1) { e.mode = ''; e.x = e.tx; e.y = e.ty; } act = true; }
    else if (e.mode === 'fall') {
      act = true; if (now >= e.dly) { e.vy += 62 * dt; e.y += e.vy * dt; if (e.y >= e.ty) { const v = e.vy; e.y = e.ty; if (v > 6 && !soft && !e.hop) { e.vy = -v * .17; e.hop = 1; e.vs += Math.min(v, 20) * .42; if (now - landAt > 55) { landAt = now; beep('land', Math.min(1, v / 20)); } } else { e.vy = 0; e.hop = 0; e.mode = ''; } } }
    }
    if (e.sq || e.vs) { e.vs += (-e.sq * 420 - e.vs * 15) * dt; e.sq += e.vs * dt; if (Math.abs(e.sq) < .004 && Math.abs(e.vs) < .06) e.sq = e.vs = 0; else act = true; }
    if (e.kick) { e.kick = Math.max(0, e.kick - dt * 3.2); act = true; } if (e.die) act = true; if (e.s || e.c) sp = true;
  }
  paint(now); if (!moving() && waits.length) { const l = waits; waits = []; l.forEach(f => f()); }
  rest_ = !(act || parts.length || sel >= 0 || cur >= 0); if (!rest_ || sp && !soft || hint) raf = requestAnimationFrame(frame);
}
let rest_ = false, FN = 'Inter,sans-serif';
const X = x => OX + (x + .5) * size, Y = y => OY + (y + .5) * size;
function paint(now) {
  const cv = $('#tvX'); FX.clearRect(0, 0, cv.width, cv.height); if (!cuts) return; const z = size * cuts.k, soft = calm(), tm = now / 1000;
  const im = (c, x, y, w, h = w) => FX.drawImage(c, x - w / 2, y - h / 2, w, h), si = sel >= 0 && g[sel] ? g[sel].id : null;
  if (cur >= 0 || sel >= 0) for (const i of new Set([cur, sel])) if (i >= 0) { FX.lineWidth = 3; FX.strokeStyle = '#fff'; FX.setLineDash(i === cur && i !== sel ? [6, 5] : []); FX.beginPath(); FX.roundRect(OX + i % W * size + 2, OY + row(i) * size + 2, size - 4, size - 4, size * .22); FX.stroke(); FX.setLineDash([]); }
  for (const [id, e] of V) {
    let x = X(e.x), y = Y(e.y), k = 1, a = 1, wh = 0; if (e.y < e.ty && !e.fat) { const t = topOf(e.tx); if (e.y < t) a = Math.max(0, 1 - (t - e.y) * 1.6); } if (!a) continue;
    if (e.die) { const q = (now - e.die) / 150; if (q >= 1) { V.delete(id); continue; } if (q > 0) { k = 1 + .26 * Math.sin(q * 2.2); wh = q; } }
    if (e.fat) { FX.globalAlpha = 1; im(cuts.fat[e.fat - 1], x + (e.kick ? Math.sin(tm * 70) * 3 * e.kick : 0), y, z * 1.03); continue; }
    if (id === si) { k *= 1.1 + (soft ? 0 : .04 * Math.sin(tm * 9)); y -= size * .04; } if (e.kick) k *= 1 + .32 * Math.sin(e.kick * 3.1);
    if (hint && hint.includes(id)) { const o = V.get(hint[hint[0] === id ? 1 : 0]), q = soft ? .5 : Math.max(0, Math.sin(tm * 6)); if (o) { x += (o.tx - e.tx) * size * .13 * q; y += (o.ty - e.ty) * size * .13 * q; } k *= 1 + .06 * q; }
    const st = e.mode === 'fall' && e.vy > 0 ? Math.min(.13, e.vy * .007) : 0, sx = k * (1 + e.sq * .5 - st), sy = k * (1 - e.sq * .5 + st); y += (1 - sy / k) * size * .42; FX.globalAlpha = a;
    if (e.s === 1 || e.s === 5) { const q = soft ? 1 : 1 + .05 * Math.sin(tm * 8 + e.x), v = soft ? 0 : (tm * 1.4 + e.x * .3) % 1; im(cuts.halo, x, y, z * q); FX.save(); FX.translate(x, y); if (e.s === 5) FX.rotate(1.5708); im(cuts.arrow, 0, 0, z * (1 + .1 * Math.sin(v * 6.28))); FX.restore(); }
    if (e.c) { FX.save(); FX.translate(x, y); if (!soft) FX.rotate(tm * .7); im(cuts.dna, 0, 0, z); FX.restore(); }
    const fit1 = [1, .9, .86, .84, .92, .9][e.s]; if (e.s === 4) { const q = soft ? 0 : Math.sin(tm * 9 + e.x), al = FX.globalAlpha; FX.globalAlpha = al * (.55 + .3 * Math.abs(q)); im(glow(q > 0 ? '#ff3048' : '#3f8cff'), x, y - size * .1, size * 1.75); FX.globalAlpha = al; }
    im(e.p ? cuts.pat : cuts.img[e.t], x, y + (e.s === 4 ? size * .06 : 0), z * sx * fit1 * (e.b ? .9 : 1), z * sy * fit1 * (e.b ? .9 : 1));
    if (e.b) { FX.save(); FX.translate(x + size * .2, y + size * .2); FX.rotate(e.sq * 1.6); im(cuts.box, 0, 0, z * .56 * sx, z * .56 * sy); FX.restore(); }
    if (e.s === 3) { FX.save(); FX.translate(x, y); if (!soft) FX.rotate(.5 * Math.sin(tm * 2.2 + e.x)); im(cuts.pill, 0, 0, z * (soft ? 1 : 1 + .035 * Math.sin(tm * 6 + e.x))); FX.restore(); }
    if (e.s === 4) im(cuts.siren, x, y - size * .36, z * .46);
    if (e.l) FX.globalAlpha *= cw === 1 ? .8 : 1; if (e.l) im(cuts.lock, x + (e.kick ? Math.sin(tm * 70) * 3 * e.kick : 0), y, z * 1.04);
    if (e.s === 2) { FX.save(); FX.translate(x, y); if (!soft) FX.rotate(tm * 1.8); im(cuts.orb, 0, 0, z * (soft ? 1 : 1 + .03 * Math.sin(tm * 5))); FX.restore(); FX.globalAlpha = a * .5; FX.fillStyle = '#fff'; FX.beginPath(); FX.ellipse(x - size * .2, y - size * .3, size * .13, size * .06, -.6, 0, 7); FX.fill(); }
    if ((e.s === 1 || e.s === 5) && !soft) for (let j = 0; j < 2; j++) { const b = tm * 3 + j * 3.14 + e.x * 2; zigzag(x + Math.cos(b) * size * .46, y + Math.sin(b) * size * .46, x + Math.cos(b + .9) * size * .46, y + Math.sin(b + .9) * size * .46, .09, 1.6, '#8fe6ff', (now / 60 | 0) + j * 9 + e.x); }
    if (wh && !e.p) { FX.globalAlpha = wh; im(cuts.white[e.t], x, y, z * k); }
  }
  FX.globalAlpha = 1; parts = parts.filter(p => now < p.t0 + p.d); FX.globalCompositeOperation = 'lighter';
  for (const p of parts) {
    const k = (now - p.t0) / p.d; if (k < 0) continue;
    if (p.k === 'glow') { FX.globalAlpha = (1 - k) ** 1.5; im(glow(p.c), p.x, p.y, p.r * (.5 + k * .9)); }
    else if (p.k === 'ring') { FX.globalAlpha = 1 - k; FX.strokeStyle = p.c; FX.lineWidth = p.w * (1 - k); FX.beginPath(); FX.arc(p.x, p.y, p.r * (1 - (1 - k) ** 3), 0, 7); FX.stroke(); }
    else if (p.k === 'bolt') { const q = Math.min(1, k * p.d / 110), x = p.x + (p.x2 - p.x) * q, y = p.y + (p.y2 - p.y) * q; FX.globalAlpha = Math.min(1, (1 - k) * 2.2); zigzag(p.x, p.y, x, y, .1, p.w, p.c, p.n + (now / 45 | 0)); if (q < 1) im(glow(p.c), x, y, size * .9); }
    else if (p.k === 'beam') { const q = 1 - (1 - Math.min(1, k * 2.4)) ** 2, h = p.w * (k < .45 ? 1 : 1 - (k - .45) / .55), [x0, x1] = [p.x + (p.x1 - p.x) * q, p.x + (p.x2 - p.x) * q], [y0, y1] = [p.y + (p.y1 - p.y) * q, p.y + (p.y2 - p.y) * q]; FX.lineCap = 'round'; FX.globalAlpha = 1; for (const [w, c, al] of [[1.7, p.c, .22], [1, p.c, .5], [.42, '#fff', .95]]) { FX.globalAlpha = al; FX.strokeStyle = c; FX.lineWidth = Math.max(.5, h * w); FX.beginPath(); FX.moveTo(x0, y0); FX.lineTo(x1, y1); FX.stroke(); } FX.globalAlpha = .9; if (k < .6) { im(glow(p.c), x0, y0, size * 1.5); im(glow(p.c), x1, y1, size * 1.5); zigzag(x0, y0, x1, y1, .05, 2, '#fff', p.n + (now / 40 | 0)); } }
  }
  FX.globalCompositeOperation = 'source-over';
  for (const p of parts) {
    const s = (now - p.t0) / 1000, k = (now - p.t0) / p.d; if (k < 0) continue;
    if (p.k === 'car') { if (!cuts) continue; const q = k < .5 ? 2 * k * k : 1 - 2 * (1 - k) ** 2, l = p.x2 < p.x; FX.globalAlpha = 1; FX.save(); FX.translate(p.x + (p.x2 - p.x) * q, p.y + (p.y2 - p.y) * q - Math.sin(q * 3.14) * size * .9); FX.scale(l ? -1 : 1, 1); FX.rotate((q - .5) * .5); im(cuts[p.im || 'car'], 0, 0, z * (p.z || 1) * (1.15 + .35 * Math.sin(q * 3.14))); FX.restore(); }
    else if (p.k === 'run') { if (!cuts) continue; const j = Math.min(p.at.length - 2, Math.floor(s * 1000 / p.leg)), q = Math.min(1, s * 1000 / p.leg - j), [a, b] = [p.at[j], p.at[j + 1]], l = b[0] < a[0]; FX.globalAlpha = Math.min(1, (1 - k) * 8); FX.save(); FX.translate(a[0] + (b[0] - a[0]) * q, a[1] + (b[1] - a[1]) * q - Math.abs(Math.sin(q * 6.28)) * size * .16); FX.scale(l ? -1 : 1, 1); FX.rotate(.16 * Math.sin(q * 6.28)); const u = 1 + .14 * Math.sin(q * 6.28); im(cuts.run, 0, 0, z * 1.45 * u, z * 1.45 / u); FX.restore(); }
    else if (p.k === 'blob') { FX.globalAlpha = Math.min(1, (1 - k) * 2.5); im(blob(p.c), p.x + p.vx * s, p.y + p.vy * s + 620 * s * s, p.w * (1 - k * .5)); }
    else if (p.k === 'bit') { FX.globalAlpha = 1 - k * k; FX.save(); FX.translate(p.x + p.vx * s, p.y + p.vy * s + 520 * s * s); FX.rotate(p.a + s * 9); FX.scale(1, Math.cos(p.a + s * 11)); FX.fillStyle = p.c; FX.fillRect(-p.w / 2, -p.w / 3, p.w, p.w / 1.5); FX.restore(); }
    else if (p.k === 'num') { const q = Math.min(1, k * 5); FX.globalAlpha = Math.min(1, (1 - k) * 3); const c = label(p.c, p.f, p.w), w = c.w * (q < 1 ? .4 + q * .75 : 1.15 - Math.min(.15, k - .2)); im(c, p.x, p.y - k * size * .8, w, w * c.height / c.width); }
  }
  FX.globalAlpha = 1;
}
// Raio em zigue-zague: o sorteio muda poucas vezes por segundo, para tremer sem virar chuvisco
function zigzag(x0, y0, x1, y1, amp, w, c, seed) {
  const L2 = Math.hypot(x1 - x0, y1 - y0); if (L2 < 2) return; const n = Math.max(3, Math.min(12, Math.round(L2 / (size * .32)))), nx = -(y1 - y0) / L2, ny = (x1 - x0) / L2; let r = (seed * 9301 + 49297) % 233280; const p = [];
  for (let i = 1; i < n; i++) { r = (r * 9301 + 49297) % 233280; const o = (r / 233280 - .5) * 2 * (amp * L2 + size * .1) * Math.sin(i / n * 3.14); p.push([x0 + (x1 - x0) * i / n + nx * o, y0 + (y1 - y0) * i / n + ny * o]); }
  const al = FX.globalAlpha; FX.lineJoin = FX.lineCap = 'round'; for (const [k, q, a] of [[3.6, c, .28], [1.7, c, .8], [.8, '#fff', 1]]) { FX.globalAlpha = al * a; FX.strokeStyle = q; FX.lineWidth = w * k; FX.beginPath(); FX.moveTo(x0, y0); p.forEach(v => FX.lineTo(v[0], v[1])); FX.lineTo(x1, y1); FX.stroke(); } FX.globalAlpha = al;
}
const fx = (p, dly = 0) => { if (calm() && p.k !== 'num' || parts.length > (lite ? 160 : 460) || lite && p.k === 'blob' && Math.random() < .5) return; parts.push({ t0: performance.now() + dly, ...p }); wake(); };
const flash = (i, c, r = 1.8, d = 0) => fx({ k: 'glow', x: X(i % W), y: Y(row(i)), r: size * r, c, d: 320 }, d);
const score = (x, y, t, f, big) => fx({ k: 'num', x: Math.max(size, Math.min($('#tvW').clientWidth - size, X(x))), y: Y(y), c: t, f: '#fff', w: big ? 30 : 23, d: 900 }, 90);
// Uma peça vai embora: incha, fica branca e se parte em gotas da cor dela
function die(i, d, big, few) {
  const e = V.get(g[i].id); if (!e || e.die) return; e.die = performance.now() + d; const x = X(i % W), y = Y(row(i)), c = COL(g[i].t); flash(i, c, big ? 2.2 : 1.7, d + 70); fx({ k: 'ring', x, y, r: size * .85, w: size * .13, c, d: 330 }, d + 90);
  for (let n = 0; n < (few ? 2 : big ? 5 : 7); n++) { const a = Math.random() * 6.3, v = size * (1.6 + Math.random() * 3.2); fx({ k: 'blob', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - size * 2.4, w: size * (.13 + Math.random() * .2), c, d: 480 + Math.random() * 300 }, d + 90); } wake();
}
function crack(i, d) { const id = g[i].id, e = V.get(id), lk = g[i].l, col = !lk ? '#ffd45e' : cw === 1 ? '#7ddc3c' : '#fff3dc'; if (e) setTimeout(() => { e.kick = 1; if (lk) e.l = 0; else if (e.fat < 2 && V.get(id) === e) V.delete(id); wake(); }, d + 60); const x = X(i % W), y = Y(row(i)); flash(i, '#ffe27a', 1.6, d + 40); for (let n = 0; n < 8; n++) { const a = Math.random() * 6.3, v = size * (1.5 + Math.random() * 2.5); fx({ k: 'blob', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - size * 2, w: size * (.14 + Math.random() * .2), c: col, d: 560 }, d + 60); } }
// Raios: a de choque varre a linha ou a coluna; a de 5 manda um raio até cada peça atingida
const CAR = 430; // quanto a ambulância leva para chegar
function bolts(c, s, to, d) {
  const x = X(c % W), y = Y(row(c)), n = Math.random() * 999 | 0; fx({ k: 'glow', x, y, r: size * 4.2, c: s === 2 ? '#ffd76a' : '#7fe3ff', d: 480 }, d); fx({ k: 'ring', x, y, r: size * 2.8, w: size * .3, c: '#fff', d: 480 }, d);
  if (s === 1 || s === 5) { const q = { k: 'beam', x, y, w: size * .42, c: '#5fd4ff', n, d: 460 }; fx(s === 1 ? { ...q, x1: OX, x2: OX + W * size, y1: y, y2: y } : { ...q, x1: x, x2: x, y1: OY, y2: OY + H * size }, d); }
  else if (s === 3) { fx({ k: 'glow', x, y, r: size * 7, c: '#ff5a7a', d: 520 }, d); for (const [q, w, c2] of [[2.9, .5, '#ff5a7a'], [3.4, .22, '#fff']]) fx({ k: 'ring', x, y, r: size * q, w: size * w, c: c2, d: 520 }, d + 40); }
  else if (s === 4) { if (to.length) { const t = to[0]; fx({ k: 'car', x, y, x2: X(t % W), y2: Y(row(t)), d: CAR }, d); flash(t, '#7fb0ff', 3.4, d + CAR - 20); fx({ k: 'ring', x: X(t % W), y: Y(row(t)), r: size * 1.7, w: size * .24, c: '#fff', d: 380 }, d + CAR - 20); } }
  else to.slice(0, 26).forEach((i, j) => fx({ k: 'bolt', x, y, x2: X(i % W), y2: Y(row(i)), w: 3, c: ['#8fe9ff', '#ffe27a', '#ff9ad5'][j % 3], n: n + j * 17, d: 440 }, d + Math.min(j, 14) * 22));
}
function confetti() { const r = $('#tvW'); for (let n = 0; n < 90; n++) fx({ k: n % 3 ? 'bit' : 'blob', x: r.clientWidth * (n % 2 ? .02 : .98), y: r.clientHeight * .75, vx: (n % 2 ? 1 : -1) * (60 + Math.random() * 330), vy: -(320 + Math.random() * 420), a: Math.random() * 6, w: 9 + Math.random() * 8, c: COL(n % 6), d: 1500 + Math.random() * 700 }); }
function quake(p) { if (calm()) return; const f = [{ transform: 'none' }]; for (let i = 0; i < 6; i++) f.push({ transform: `translate(${(Math.random() - .5) * p * (1 - i / 6)}px,${(Math.random() - .5) * p * (1 - i / 6)}px)` }); f.push({ transform: 'none' }); for (const q of ['#tvG', '#tvX']) $(q).animate(f, { duration: 340 }); }
function shout(t, big) { const o = $('#tvO'); o.textContent = t; o.className = big ? 'big' : ''; o.animate([{ opacity: 0, transform: 'scale(.3) rotate(-8deg)' }, { opacity: 1, transform: 'scale(1.15) rotate(2deg)', offset: .28 }, { opacity: 1, transform: 'none', offset: .7 }, { opacity: 0, transform: 'scale(1.2)' }], { duration: 950, easing: 'ease-out' }); }
// As peças da pista voam até o contador
function fly(i, t, n, w = cw) {
  if (calm() || n > 4) return; const a = B.getBoundingClientRect(), b = $('#tvN').getBoundingClientRect(), e = document.createElement('div'); e.className = 'tv-fl'; e.innerHTML = pic(t, w);
  const x = a.left + i % W * size, y = a.top + Math.floor(i / W) * size; e.style.cssText = `left:${x}px;top:${y}px;width:${size}px;height:${size}px`; $('#s-trinca').append(e);
  e.animate([{ transform: 'scale(1.1)' }, { transform: `translate(${(b.left - x) * .35}px,${(b.top - y) * .5 + 26}px) scale(1.25)`, offset: .45 }, { transform: `translate(${b.left - x}px,${b.top - y - size * .3}px) scale(.35)` }], { duration: 520 + n * 45, easing: 'ease-in-out' }).onfinish = () => { e.remove(); const c = $('#tvN'); if (c) c.animate([{ transform: 'scale(1.5)' }, { transform: 'none' }], { duration: 180 }); };
}
const PRAISE = ['', '', 'Boa!', 'Que reflexo!', 'Espetacular!', 'Lendário!'];

// Guarda a partida a cada jogada. next = fase já vencida: continua na seguinte
function keep(next) { undo = null; S.run = next ? { pts, helps, clean } : null; S.game = next ? null : { g: g.map(q => ({ ...q })), n0, pts, got, left, tally: [...tally], // cópia: sair no meio de uma jogada volta para antes dela
    helps, aid, owe, clean, want, tot, saved, lastBox }; save(); }
// Partida que não vai continuar: os pontos dela ainda podem ser o recorde
function drop0() { if (S.game && S.game.pts > S.best) S.best = S.game.pts; S.game = null; }
function resume() {
  const s = S.game; if (!s) { start(S.at); return; } run++; on = true; news = []; newDay(); ({ n0, pts, helps, clean } = s); aid = s.aid || 0; owe = s.owe || 0;
  cw = themeOf(n0); L = phase(n0); ({ got, left, tally, want, tot, saved, lastBox } = s); tally = [...tally]; g = revive(s.g); sel = cur = -1; parts = []; busy = true; hide(); untip(); field(); fit(); pour(); hud(); say(null, lack() + '.');
  const me = run; settled().then(() => { if (me !== run) return; if (left <= 0) { ask(); return; } if (owe) { heal(); return; } if (!moves(g).length) { g = remix(); place(); } busy = false; tips(); });
}
const remix = () => mix(g) || fresh(L.k, g.map(q => (q.x || q.p ? q : null)));
// Começa a fase n. Os pontos e as fases sem pergunta continuam somando enquanto a pessoa vai vencendo; perder ou largar a fase zera
function start(n) {
  const r = S.run || { pts: 0, helps: 0, clean: 0 }; S.run = null; drop0(); run++; newDay(); on = true; ({ pts, helps, clean } = r); news = []; aid = owe = 0; n0 = S.at = n;
  cw = themeOf(n0); L = phase(n0); got = 0; left = L.moves; tally = Array(6).fill(0); sel = cur = -1; parts = []; hide(); untip(); field();
  g = deal(n0, cw); saved = 0; tot = walls(); want = [0, 1, 2, 3, 4, 5].slice(0, L.k).sort(() => Math.random() - .5).slice(0, 2);
  const nz = Math.min(4, streak(clean) + S.gift); S.gift = Math.max(0, S.gift - Math.max(0, nz - streak(clean))); arm(g, nz); keep(); busy = true; fit(); pour(); hud();
  const [t, x] = aimOf(); if (S.far) say(L.m === 'pedido' ? want[0] : L.m === 'junte' ? 0 : null, x); else say(null, 'Troque duas peças vizinhas para alinhar 3 iguais. As que balançam mostram uma troca que dá certo.'); intro(t, nz); if (nz) beep('made');
  const me = run; settled().then(() => { if (me === run) { busy = false; keep(); tips(); } });
}
// Estouro na tela: as peças somem em onda, a partir de onde a troca ou o raio começou. Devolve quanto a onda demora
function explode(r, chain, cry, at = {}) {
  const zap = r.fired.length, near1 = {};
  if (!calm()) for (const [p] of r.made) for (const i of (r.join && r.join[p]) || []) if (i !== p && r.dead.has(i) && !zap) near1[i] = p;
  let n = 0, max = 0; const w = calm() ? 0 : 1;
  r.fired.slice(0, 10).forEach(([c, s, to], k) => { const t0 = Math.min(at[c] ?? w * Math.min(k, 6) * 70, 1400); bolts(c, s, to, t0); to.forEach((i, j) => { const d = t0 + w * (s === 2 ? 130 + Math.min(j, 14) * 22 : s === 4 ? CAR + dist(to[0], i) * 50 : 60 + dist(c, i) * 34); if (at[i] === undefined || d < at[i]) at[i] = d; }); at[c] = Math.min(at[c] ?? 9e9, t0 + 40); });
  const l = [...r.dead], big = zap || l.length > 5; l.forEach((i, j) => { const t = g[i].t, d = at[i] ?? w * j * 14; tally[t]++; max = Math.max(max, d);
    if (near1[i] !== undefined) { const e = V.get(g[i].id); if (e) { e.x0 = e.x; e.y0 = e.y; e.tx = near1[i] % W; e.ty = row(near1[i]); e.mode = 'tw'; e.t0 = performance.now(); e.d = 170; } die(i, 130, false, true); max = Math.max(max, 130); } else die(i, d, big);
    if (L.m === 'junte' || L.m === 'pedido' && want.includes(t)) fly(i, t, n++); });
  for (const i of r.hits) { const d = at[i] ?? 90 * w; max = Math.max(max, d); crack(i, d); }
  const broke = r.hits.filter(i => g[i].l || g[i].hp < 2).length, v = l.length * 10 * chain + broke * 50; if (r.hits.length) { beep('crack'); if (!zap) buz('quebra'); }
  const cx = l.reduce((a, i) => a + i % W, 0) / l.length, cy = l.reduce((a, i) => a + Math.floor(i / W), 0) / l.length; if (l.length) score(cx, cy, '+' + num(v), T().col[g[l[0]].t], big);
  got += broke * 3; bump('fire', zap); pts += v; hud(); if (zap) { if (r.fired.some(f => f[1] === 4)) beep('car'); if (r.fired.some(f => f[1] % 4 < 3 && f[1] !== 4)) beep('zap', zap); beep('boom'); const f_ = r.fired.map(f => f[1] % 4); buz(zap > 2 || cry.startsWith('Combo') || Object.values(PAIR).includes(cry) ? 'dupla' : f_.includes(3) ? 'capsula' : f_.includes(2) ? 'coringa' : f_.includes(0) ? 'ambulancia' : 'choque'); quake(18); shout(cry, true); } else beep('pop', [chain - 1 + (l.length > 3 ? 1 : 0), l.length > 5]); return max;
}
const STUCK = () => `Peça presa no ${cw === 1 ? 'muco' : 'gesso'}! Solte juntando com iguais ou com uma explosão.`;
const PAIR = { 11: 'Choque duplo!', 15: 'Choque duplo!', 51: 'Choque duplo!', 55: 'Choque duplo!', 33: 'Cápsula dupla!', 44: 'Comboio!' };
// Cartaz com o objetivo, enquanto as peças caem
function intro(t, nz) {
  const o = $('#tvI'), i = L.m === 'pedido' ? want.map(q => pic(q)).join('') : L.m === 'limpe' ? wallPic() : L.m === 'resgate' ? pic(0, 5) : pic(0) + pic(1) + pic(2); o.innerHTML = `<div><small>${lapOf(n0) ? `Volta ${lapOf(n0) + 1} · ` : ''}Fase ${inLap(n0)}</small><span>${i}</span><b>${t}</b>${nz ? `<small>${nz > 1 ? `Começa com ${nz} choques` : 'Começa com 1 choque'}</small>` : ''}</div>`;
  o.animate([{ opacity: 0, transform: 'translateX(-60%) rotate(-6deg)' }, { opacity: 1, transform: 'none', offset: .16 }, { opacity: 1, transform: 'none', offset: .84 }, { opacity: 0, transform: 'translateX(60%) rotate(6deg)' }], { duration: 1900, easing: 'cubic-bezier(.3,1.2,.5,1)' });
}
// Caixa surpresa: treme, abre e mostra o que saiu. Devolve o estouro que ela causou, se houver, e a hora de cada casa
const BOXI = { corre: () => pic(2, 5), frota: () => pic(2, 4), tinta: () => pic(4, 5), vento: () => pic(5, 5), mais: () => pic(3, 5), kit: () => badge(1, 0, 2) }, BOXT = { corre: 'O glóbulo branco corre atrás das iguais e come tudo!', frota: 'Quatro ambulâncias a caminho!', tinta: 'Uma peça virou outra. Olha a reação!', vento: 'O espirro leva três linhas embora!', mais: 'Você ganhou 3 jogadas.', kit: 'Três peças especiais para você usar.' };
const sun = (o, h) => { o.innerHTML = '<i><canvas></canvas></i>' + h; window.BONECA.rays(o.querySelector('canvas'), 512, 24, [[0, 10, .34]], [[0, 1], [.141, 1], [.85, 0], [1, 0]], 'rgb(255,214,90)'); };
async function open(c) {
  const me = run, l = BOXES.filter(b => b[0] !== lastBox), k = window.TV_BOX || (lastBox !== 'corre' && Math.random() < .3 ? 'corre' : l[Math.floor(Math.random() * l.length)][0]), o = $('#tvR'); lastBox = k; bump('box'); beep('box'); buz('caixa');
  o.hidden = false; sun(o, `<span class="sh">${pic(1, 5)}</span>`); await wait(620); if (me !== run) { o.hidden = true; return null; }
  sun(o, `<span class="up">${BOXI[k]()}</span><b>${BOXES.find(b => b[0] === k)[1]}</b>`); beep('clue'); buz('abriu'); say(null, BOXT[k]); await wait(900); o.hidden = true; if (me !== run) return null;
  const z = surprise(g, c, k), at = {}, slow1 = calm() ? 0 : 1;
  if (z.more) { left += z.more; hud(); $('#tvL').animate([{ transform: 'scale(1.7)' }, { transform: 'none' }], { duration: 420 }); beep('star', 2); return null; }
  if (k === 'kit') { z.at.forEach((i, j) => { const e = V.get(g[i].id); e.s = g[i].s; e.kick = 1; flash(i, '#fff', 1.6, j * 90); }); wake(); beep('made'); await wait(420); return null; }
  if (k === 'tinta') { z.at.forEach((i, j) => { fx({ k: 'bolt', x: X(c % W), y: Y(row(c)), x2: X(i % W), y2: Y(row(i)), w: 3, c: '#ff5a7a', n: i * 7, d: 420 }, j * 35); }); beep('zap', 3); await wait(330); if (me !== run) return null; g = z.g; z.at.forEach(i => { const e = V.get(g[i].id); if (e) { e.t = g[i].t; e.kick = 1; } }); wake(); await wait(380); return null; }
  if (k === 'vento') { z.at.forEach(i => { at[i] = slow1 * (80 + i % W * 70); }); for (const d of [-1, 0, 1]) fx({ k: 'car', im: 'wind', z: 1.5, x: OX - size * 1.5, y: Y(z.y + d) + size * .4, x2: OX + (W + 2) * size, y2: Y(z.y + d) + size * .4, d: 760 }, (d + 1) * 60); beep('wind'); buz('vento', 60); }
  if (z.path) { const leg = 135, p = [c, ...z.path]; z.path.forEach((i, j) => { at[i] = slow1 * (j + 1) * leg; }); fx({ k: 'run', at: p.map(i => [X(i % W), Y(row(i))]), leg, d: leg * (p.length + .5) }); if (slow1) z.path.forEach((_, j) => setTimeout(() => { if (me === run) { beep('nhac', j); shake(30); } }, (j + 1) * leg)); }
  return { r: z.r, at };
}
// Na primeira vez de cada peça que ajuda, um cartaz mostra o que ela faz
async function teach([, t, s]) {
  const k = S.tu = S.tu || {}, q = s === 5 ? 1 : s; if (k[q]) return; k[q] = 1; const o = $('#tvR'), me = run;
  o.hidden = false; sun(o, `<span class="up">${badge(t, cw, s)}</span><b>${HELP[s][0]}</b><small>${HELP[s][1][0].toUpperCase() + HELP[s][1].slice(1)}.<br>${s === 2 ? 'Troque com qualquer peça para usar.' : 'Junte com 2 iguais para usar.'}</small>`); beep('clue'); await wait(2300); if (me === run) o.hidden = true;
}
// Paciente que chegou embaixo sai do tabuleiro
async function leave(ex) {
  const me = run;
  for (const i of ex) { saved++; pts += 500; score(i % W, row(i), '+500', '#5dffab', true); flash(i, '#5dffab', 2.6); fx({ k: 'ring', x: X(i % W), y: Y(row(i)), r: size * 1.8, w: size * .25, c: '#5dffab', d: 460 }); V.delete(g[i].id); fly(i, 0, 0, 5); }
  hud(); beep('win1'); buz('salvo'); shout('Salvo!', true); await wait(320); if (me !== run) return; const d = drop(g, new Set(ex), [], L.k); g = d.g; fall(d.from); await settled();
}
const done = () => (L.m === 'junte' ? got >= L.need : L.m === 'pedido' ? want.every(t => tally[t] >= L.need) : L.m === 'limpe' ? !walls() : saved >= L.need);
// A reação em cadeia, até o tabuleiro parar. a e b = casas da troca; sem elas, só o que já estiver alinhado. Falso = a partida mudou no meio
async function react(me, a, b) {
  hold(); const first1 = a != null; let chain = 0, r, boxes = [], first = first1;
  for (;;) {
    let at; r = first && power(g, a, b) || blast(g, first ? [a, b] : []); first = false;
    if (!r) {
      const ex = exits(g); if (ex.length) { await leave(ex); if (me !== run) return false; continue; }
      if (!boxes.length) return true; const z = await open(boxes.shift()); if (me !== run) return false; if (!z) continue; r = z.r; at = z.at;
    }
    chain++; boxes.push(...r.boxes); const zap = r.fired.length, sp = first1 && chain === 1 && g[a].s && g[b].s; got += r.dead.size; bump('got', r.dead.size); bump('w' + cw, r.dead.size); bump('made', r.made.length); bump('ch', chain);
    const tm = explode(r, chain, !zap ? '' : r.dead.size === g.filter(q => !q.x).length ? 'Plantão total!' : sp ? PAIR['' + g[a].s + g[b].s] || 'Combo!' : HELP[r.fired[0][1]][0] + '!', at);
    if (!zap && chain > 1) { quake(3 + chain * 3); shake(25 + Math.min(chain, 8) * 14); shout(PRAISE[Math.min(chain, 5)], chain > 3); }
    if (r.made.length) { beep('made'); if (!zap) buz('nasceu', 170); r.made.forEach(([p, , q]) => score(p % W, row(p) - .5, HELP[q][0] + '!', '#fff', true)); }
    await wait(tm + (zap ? 190 : 150)); if (me !== run) return false; const d = drop(g, r.dead, r.made, L.k, r.hits); g = d.g; hud(); fall(d.from); await settled(); if (me !== run) return false;
    if (r.made.length) { await teach(r.made[0]); if (me !== run) return false; }
  }
}
async function play(a, b) {
  if (busy || !on || !near(a, b)) return;
  if (g[a].l || g[b].l) { sel = -1; for (const i of [a, b]) if (g[i].l) V.get(g[i].id).kick = 1; wake(); beep('back'); buz('nao'); say(g[a].l ? g[a].t : g[b].t, STUCK()); return; }
  busy = true; sel = -1; mark(); untip(); const me = run, m = tryMove(g, a, b); beep('swap');
  sw(g, a, b); slide(a, b); await wait(175); if (me !== run) return;
  if (!m.length) { sw(g, a, b); slide(a, b); beep('back'); buz('nao'); await wait(190); if (me !== run) return; busy = false; tips(); return; }
  left--; hud(); beep('org', m[0]); say(m[0], T().fact[m[0]]); toast = ''; hold(); if (g[a].s && g[b].s) bump('pair'); if (!await react(me, a, b)) return;
  if (toast) { say(null, toast); beep('star', 2); }
  if (done()) { won(); return; }
  const st = stem(g, L.k); st.forEach(i => { const e = V.get(g[i].id); e.t = g[i].t; e.kick = .8; flash(i, COL(e.t), 1.6); }); if (st.length) wake();
  const nb = box(g); if (nb >= 0) { const e = V.get(g[nb].id); e.b = 1; e.kick = 1; flash(nb, '#c79dff', 2); wake(); }
  if (left <= 0) { keep(); ask(); return; }
  if (!moves(g).length) { g = remix(); place(); say(null, 'Misturei as peças para você, sem gastar jogada.'); await wait(320); if (me !== run) return; }
  if (left < 4) beep('low'); busy = false; keep(); tips();
}

// ---------- Janelas ----------
function show(h) { const v = $('#tvV'); v.innerHTML = `<div class="tv-bx">${h}</div>`; v.hidden = false; v.scrollTop = 0; vw++; $('#tvK').inert = true; const f = v.querySelector('.btn,.tv-op'); if (f) f.focus({ preventScroll: true }); }
function hide() {
  const v = $('#tvV'); if (!v) return; const had = v.contains(document.activeElement); if (!v.hidden) vw++; v.hidden = true; v.innerHTML = ''; $('#tvR').hidden = true; $('#tvK').inert = false;
  if (had) { const b = $('#s-trinca').classList.contains('mapa') ? $('#tvK [data-tv="play"]') : B; if (b) b.focus({ preventScroll: true }); }
}
// Toque duplo: se a tela mudou no primeiro toque, o segundo, no mesmo lugar, não vale. vw muda quando uma janela ou o mapa abre ou fecha
let vw = 0, tp = { t: -1e9, x: 0, y: 0, v: 0 }, ghost = false;
addEventListener('pointerdown', e => { const n = performance.now(); ghost = n - tp.t < 420 && Math.hypot(e.clientX - tp.x, e.clientY - tp.y) < 48 && vw !== tp.v; tp = { t: n, x: e.clientX, y: e.clientY, v: ghost ? tp.v : vw }; }, true);
addEventListener('keydown', e => { if (e.key !== 'Escape' || K.cur() !== 'trinca') return; const b = [...document.querySelectorAll('#tvV [data-tv="fecha"],#tvV .btn.w[data-tv="menu"]')].pop(); if (b) b.click(); });
// Fase vencida: cada jogada que sobrou vira uma peça de choque, estoura tudo, e a peça mais juntada conta uma curiosidade
async function won() {
  const me = run, o = tally.indexOf(Math.max(...tally)), n = left; clean++; bump('won'); bump('clean', clean); const st0 = S.star[n0] || 0, st1 = starsOf(n, aid); S.star[n0] = Math.max(st0, st1); fresh_ = owner() ? n0 === S.far + 1 : n0 > S.far; if (fresh_) S.far = n0; while (S.star[S.far + 1]) S.far++; S.at = n0 + 1; $('#tvMap').hidden = true; // na festa não há o que abrir no mapa
  const f = fact(cw, o, S.seen), k = key(f.w, f.o, f.n), neu = !S.seen[k], pts0 = pts; if (!illOf(n0)) { S.seen[k] = (S.seen[k] || 0) + 1; if (neu) bump('card'); } pts += n * 50; S.best = Math.max(S.best, pts); award(); keep(1); pts = pts0; // guarda tudo antes da animação: se o app fechar, nada se perde
  if (n || g.some(q => q.s)) {
    shout('Plantão extra!', true); await wait(520); if (me !== run) return; const r0 = $('#tvW').getBoundingClientRect(), l0 = $('#tvL').getBoundingClientRect();
    for (let j = 0; j < n; j++) { const [i] = arm(g, 1); left--; hud(); if (i === undefined || j > 9) continue; if (j % 3 === 2) g[i].s = 3; const e = V.get(g[i].id); fx({ k: 'bolt', x: l0.left - r0.left + l0.width / 2, y: l0.top - r0.top + 20, x2: X(i % W), y2: Y(row(i)), w: 3.4, c: '#ffe27a', n: j * 13, d: 300 }); const sn = g[i].s; setTimeout(() => { e.s = sn; e.kick = 1; wake(); }, 90); flash(i, '#fff', 1.8, 90); beep('up', j); await wait(Math.min(150, 900 / n)); if (me !== run) return; }
    await wait(260); if (me !== run) return; left = 0; pts += n * 50; const r = fire(g, g.map((_, i) => i).filter(i => g[i].s)), tm = explode(r, 1, `+${num(n * 50 + r.dead.size * 10)}`); await wait(tm + 380); if (me !== run) return;
  }
  if (pts > S.best) S.best = pts; award(); keep(1); hud();
  party(f, neu, st1);
}
let fresh_ = false; // a fase vencida abriu a próxima
// ---------- Festa: a Boneca comemora e conta a curiosidade ----------
// Um relógio só move tudo (boneca, boca, palavras, confete), assim a fala e a boca não se separam em aparelho lento
let F = null;
const MOUTH = { a: [1, 20], e: [.62, 23], i: [.36, 24], o: [.8, 13], u: [.46, 9] }, plainL = c => c.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
// Texto vira batidas: cada letra diz quanto dura, a forma da boca e, na vogal, o som da voz
function speech(els) {
  const l = []; let at = .12;
  els.forEach((el, i) => {
    const w = [...el.textContent]; l.push({ at, i }); w.forEach((c, j) => {
      const p = plainL(c), v = 'aeiou'.indexOf(p), pv = j && 'aeiou'.includes(plainL(w[j - 1]));
      if (v >= 0) { l.push({ at, m: MOUTH[p], v: pv ? -1 : v, nod: !pv && j < 3 && w.length > 4 }); at += pv ? .045 : .072; } else if (/[mbp]/.test(p)) { l.push({ at, m: [0, 17] }); at += .046; } else if (/[a-z0-9]/.test(p)) { l.push({ at, m: [/[0-9]/.test(p) ? .6 : .2, 18] }); at += /[0-9]/.test(p) ? .13 : .032; } else if (/[.!?:]/.test(c)) { l.push({ at, m: [0, 18] }); at += .32; } else if (/[,;]/.test(c)) { l.push({ at, m: [0, 17] }); at += .17; }
    }); at += .03;
  }); l.push({ at, m: [0, 18] }); return { l, end: at };
}
const words = s => s.split(' ').map(w => `<span>${w}</span>`).join(' ');
function party(f, neu, st) {
  const c = WORLDS[f.w].clues[f.o][f.n], ill = illOf(n0), go_ = n0 % TURN === 0 && (owed() || owner()) ? 'Ir até a chegada' : `Próxima fase: ${place_(n0 + 1)}`;
  if (ill) { feast(ill.won || 'Curou!', `<small>${WORLDS[themeOf(n0)].places[(n0 - 1) % LEG]}, ${ill.kind}</small><i class="tv-s3" role="img" aria-label="${st} de 3 estrelas">${star3(st)}</i><h2>${words(ill.name)}</h2><p>${words(ill.fact)}</p>`, `<svg x="-41" y="-42" width="84" height="84" viewBox="${ill.g * 300} 0 300 300"><image href="trinca-germes.webp" width="${ILLS.length * 300}" height="300"/></svg>`, WORLDS[f.w].col[f.o], 'next', go_); return; }
  feast(`Fase ${inLap(n0)}!`, `<small>${neu ? 'Carta nova: ' : ''}${NAME(f.o, f.w)}</small><i class="tv-s3" role="img" aria-label="${st} de 3 estrelas">${star3(st)}</i><h2>${words(c[2])}</h2><p>${words(c[3])}</p>`,
    `<svg x="-46" y="-46" width="92" height="92" viewBox="${f.o * 96} ${f.w * 96} 96 96"><image href="${SHEET}" width="576" height="576"/></svg>`, WORLDS[f.w].col[f.o], 'next', go_);
}
// A Boneca entra pulando e fala o texto. item = peça na pata; tv e label = o botão
function feast(title, text, item, col, tv, label) {
  const D = window.BONECA, me = run, soft = calm(), w = wear();
  show(`<b class="tv-wt" aria-hidden="true">${title}</b><div class="tv-bl" data-tv="skip">${text}</div><div class="tv-st" data-tv="pet"><i><canvas></canvas></i>${D.dance(soft ? 'done' : 'win', item, false, w)}</div>${tell()}<button class="btn w" data-tv="${tv}">${label}</button>`);
  const v = $('#tvV'), bx = v.querySelector('.tv-bx'), cv = document.createElement('canvas'); D.rays(bx.querySelector('.tv-st canvas'), 512, 30, [[0, 12, 1]], [[0, 1], [.17, 1], [.877, 0], [1, 0]]); bx.classList.add('tv-win'); bx.style.setProperty('--c', col); cv.className = 'tv-cf'; cv.setAttribute('aria-hidden', 'true'); v.append(cv);
  F = { me, bx, cv, d: D.doll(bx.querySelector('.gi-dc'), w), w: [...bx.querySelectorAll('.tv-bl span')], t: 0, say: -1, i: 0, p: [], ev: 0, last: 0 }; F.s = speech(F.w); beep('win'); buz('ganhou');
  if (soft) { F.say = 0; F.ev = FEST.length; bx.classList.add('sai', 'fala'); hush(); return; } requestAnimationFrame(festa);
}
// O que acontece em cada instante da comemoração
const FEST = [[.04, () => beep('swap')], [.6, () => { bits(46); beep('land', 6); buz('pouso'); }], [1, () => beep('auau')], [1.78, () => { bits(70); beep('boom'); buz('festa'); }], [2.35, () => beep('auau')], [2.3, () => F.bx.classList.add('sai')], [2.75, () => talkOn()]];
function talkOn() { if (!F || F.say >= 0) return; F.say = 0; F.ev = FEST.length; F.bx.classList.add('sai', 'fala'); F.d.go('talk'); }
function hush() { if (!F) return; F.w.forEach(e => e.classList.add('on')); F.i = F.s.l.length; F.d.mouth(.2, 21); F.d.go('done'); F.bx.classList.add('pronto'); }
function bits(n) { const w = F.cv.clientWidth, h = F.cv.clientHeight; for (let i = 0; i < n; i++) { const L = i % 2; F.p.push({ x: L ? -8 : w + 8, y: h * (.5 + Math.random() * .3), vx: (L ? 1 : -1) * (90 + Math.random() * 420), vy: -(260 + Math.random() * 620), a: Math.random() * 6, s: Math.random() * 6, q: 5 + Math.random() * 7, z: 7 + Math.random() * 7, c: COL(i % 6), r: i % 3 }); } }
function festa(now) {
  const q = F; if (!q || q.me !== run || !q.bx.isConnected) { F = null; return; } if (K.cur() !== 'trinca') { q.last = 0; q.off = true; return; }
  const dt = q.last ? Math.min(.05, (now - q.last) / 1000) : .016; q.last = now; q.t += dt;
  while (q.ev < FEST.length && q.t >= FEST[q.ev][0]) FEST[q.ev++][1]();
  if (q.say >= 0 && q.i < q.s.l.length) { q.say += dt; while (q.i < q.s.l.length && q.say >= q.s.l[q.i].at) { const e = q.s.l[q.i++]; if (e.i != null) q.w[e.i].classList.add('on'); if (e.m) q.d.mouth(...e.m); if (e.v >= 0) beep('fala', e.v); if (e.nod) q.d.nod(70); } if (q.i >= q.s.l.length) { hush(); beep('star', 2); } }
  q.d.step(dt); const x = q.cv.getContext('2d'), k = Math.min(2, devicePixelRatio || 1), w = q.cv.clientWidth, h = q.cv.clientHeight;
  if (q.p.length || q.dirty) {
    if (q.cv.width !== Math.round(w * k) || q.cv.height !== Math.round(h * k)) { q.cv.width = Math.round(w * k); q.cv.height = Math.round(h * k); } x.setTransform(k, 0, 0, k, 0, 0); x.clearRect(0, 0, w, h); q.dirty = q.p.length > 0;
    q.p = q.p.filter(p => { p.vx *= 1 - 1.5 * dt; p.vy += (p.vy < 0 ? 900 : 420) * dt; p.vy = Math.min(p.vy, 190); p.x += (p.vx + Math.sin(q.t * 3 + p.s) * 26) * dt; p.y += p.vy * dt; p.a += p.q * dt; x.save(); x.translate(p.x, p.y); x.rotate(p.a * .5); x.scale(1, Math.cos(p.a)); x.fillStyle = p.c; if (p.r) x.fillRect(-p.z / 2, -p.z * .3, p.z, p.z * .6); else { x.beginPath(); x.arc(0, 0, p.z * .42, 0, 7); x.fill(); } x.restore(); return p.y < h + 20; });
  }
  requestAnimationFrame(festa);
}
// Sem jogadas: a pergunta que decide se a pessoa volta. Sem internet, sem o banco ativado ou no máximo de perguntas do dia, usa uma das curiosidades.
let Q = null;
function localQ() {
  const l = T().clues.flatMap((a, o) => a.map((c, n) => ({ o, c, s: S.seen[key(cw, o, n)] || 0, r: Math.random() }))).sort((a, b) => (b.s > 0) - (a.s > 0) || a.r - b.r)[0];
  const os = [l.o, ...[0, 1, 2, 3, 4, 5].filter(x => x !== l.o).sort(() => Math.random() - .5).slice(0, 3)].sort(() => Math.random() - .5);
  return { text: l.c[1].replace(/[.?]?$/, '?'), options: os.map(o => NAME(o)), subject: T().name, right: os.indexOf(l.o), explain: l.c[3] };
}
async function ask() {
  const me = run; beep('lose'); buz('perdeu'); await wait(500); if (me !== run) return; show('<h2>Acabaram as jogadas!</h2><p>Preparando a sua pergunta…</p>');
  let q = null; try { q = await Promise.race([api('POST', '/trinca', { theme: cw, step: helps }), new Promise((_, no) => setTimeout(no, 8000))]); } catch { /* usa a do aparelho */ }
  if (me !== run) return; Q = q && q.options ? q : localQ(); Q.t = performance.now();
  show(`<h2>Sua última chance!</h2><p class="tv-hp">${rest() < 2 ? `${lack()}. Acerte e vença a fase!` : `${lack()}. Acerte e ganhe metade disso, mais ${BACK} jogadas.`}</p><small class="tv-sj">${esc(Q.subject)}</small>${askH(Q.text)}<div class="tv-os" role="group" aria-labelledby="tvQ">${Q.options.map((o, i) => `<button class="tv-op" data-tv="op" data-o="${i}">${esc(o)}</button>`).join('')}</div><p class="err" id="tvQe" role="alert" hidden></p>`); beep('low');
}
// Pergunta de pistas ("Quem sou eu?"): uma pista por linha
function askH(t) { const l = t.split('\n').map(x => x.trim()).filter(Boolean); return l.length < 2 ? `<p class="tv-q" id="tvQ">${esc(t)}</p>` : `<div id="tvQ"><p class="tv-q">Quem sou eu?</p><ol class="tv-pi">${l.map(x => `<li>${esc(x)}</li>`).join('')}</ol></div>`; }
async function answer(i) {
  const me = run, q = Q, bs = [...document.querySelectorAll('.tv-op')]; if (!q || q.sent || performance.now() - q.t < 500) return; q.sent = true; // meio segundo de folga para quem ainda estava tocando nas peças
  $('#tvQe').hidden = true; bs.forEach((b, k) => { b.disabled = true; b.classList.toggle('on', k === i); });
  let d = q; if (q.right == null) { try { d = await Promise.race([api('POST', '/trinca/answer', { opt: i }), new Promise((_, no) => setTimeout(() => no(new Error('A internet está lenta. Toque de novo na sua resposta.')), 8000))]); } catch (e) { if (me !== run) return; q.sent = false; bs.forEach(b => { b.disabled = false; b.classList.remove('on'); }); const x = $('#tvQe'); x.textContent = e.message; x.hidden = false; return; } }
  // Se a internet caiu na primeira vez, vale a resposta que o servidor já tinha guardado
  if (me !== run) return; if (d.opt != null && d.opt !== i) { i = d.opt; bs.forEach((b, k) => b.classList.toggle('on', k === i)); } const ok = d.right === i;
  Q = null; bs.forEach((b, k) => { b.classList.toggle('ok', k === d.right); b.classList.toggle('no', k === i && !ok); });
  if (ok) { beep('clue'); shake([25, 40, 25]); helps++; aid++; clean = 0; bump('back'); award(); left = BACK; owe = 1; keep(); } else { beep('bad'); shake(200); on = false; keep(); S.game.lost = 1; save(); }
  const x = document.querySelector('.tv-bx'); x.querySelector('h2').textContent = ok ? 'Você voltou!' : 'Game over'; x.querySelector('.tv-hp').textContent = ok ? (rest() < 2 ? 'E resolveu o que faltava!' : `Mais ${BACK} jogadas e metade do que faltava resolvida.`) : `A certa era: ${q.options[d.right]}.`;
  x.insertAdjacentHTML('beforeend', `${d.explain ? `<p class="tv-ex">${esc(d.explain)}</p>` : ''}<button class="btn w" data-tv="${ok ? 'back' : 'over'}">${ok ? 'Voltar ao jogo' : 'Ver meu resultado'}</button>`); const b = x.querySelector('.btn'); b.focus({ preventScroll: true }); b.scrollIntoView({ block: 'nearest' });
}
function back() { left = BACK; hide(); hud(); heal(); }
// Quanto falta para vencer; no pedido, da peça que falta mais
const rest = () => (L.m === 'junte' ? L.need - got : L.m === 'pedido' ? Math.max(...want.map(t => L.need - tally[t])) : L.m === 'limpe' ? walls() : L.need - saved);
// A resposta certa age no tabuleiro: metade do que falta sai na frente da pessoa
async function heal() {
  const me = run, c = cure(g, L, { got, tally, want, saved }); busy = true; untip(); await wait(250); if (me !== run) return;
  got = c.got; tally = c.tally; shout('Resposta certa!', true); beep('star', 2);
  if (L.m === 'resgate') await leave(c.at);
  else if (c.at.length) {
    const fat = c.at.filter(i => g[i].x); c.at.forEach((i, j) => { flash(i, '#5dffab', 2.4, j * 60); fx({ k: 'ring', x: X(i % W), y: Y(row(i)), r: size * 1.6, w: size * .22, c: '#5dffab', d: 460 }, j * 60); const e = V.get(g[i].id); if (g[i].x) V.delete(g[i].id); else { g[i] = { ...g[i], l: 0 }; e.l = 0; e.kick = 1; } });
    hud(); wake(); await wait(420); if (me !== run) return; if (fat.length) { const d = drop(g, new Set(fat), [], L.k); g = d.g; fall(d.from); await settled(); }
  }
  if (me !== run) return; hud(); await wait(450); if (me !== run) return; toast = ''; if (!await react(me)) return; owe = 0;
  if (done()) { won(); return; } if (!moves(g).length) { g = remix(); place(); } say(null, `${lack()}.`); busy = false; keep(); tips();
}

function over() {
  S.game = null; const rec = pts > S.best; if (rec) { S.best = pts; confetti(); beep('win'); } award(); save(); busy = true; g = null; on = false;
  show(`<h2>${rec ? 'Novo recorde!' : 'Fim de jogo'}</h2><div class="tv-sc"><span><b>${num(pts)}</b><small>pontos</small></span><span><b>${inLap(n0)}</b><small>${lapOf(n0) ? `fase, volta ${lapOf(n0) + 1}` : 'fase'}</small></span><span><b>${helps}</b><small>${helps === 1 ? 'pergunta' : 'perguntas'}</small></span></div>${rec ? '' : `<p>Seu recorde é ${num(S.best)} pontos.</p>`}${tell()}<button class="btn w" data-tv="again">Tentar a fase ${inLap(n0)} de novo</button><button class="btn gh w" data-tv="mapa">Voltar ao mapa</button>`);
}
const themes = (at, a) => `<div class="tv-wd" role="group" aria-label="Temas">${WORLDS.map((x, i) => `<button data-tv="${a}" data-w="${i}" class="${i === at ? 'on' : ''}" aria-pressed="${i === at}">${pic(0, i)}<span>${x.name}</span></button>`).join('')}</div>`;
function menu() {
  newDay(); save(); const ms = today3(), v = lapOf(at_()), won = Object.keys(S.star).filter(n => S.star[n] && lapOf(+n) === v).length;
  show(`<h2>Plantão de Três</h2><div class="tv-sc"><span><b>${num(S.best)}</b><small>recorde</small></span><span><b>${won} de ${TURN}</b><small>${v ? `fases da volta ${v + 1}` : 'fases vencidas'}</small></span></div>
    <h3>Missões de hoje</h3><ul class="tv-ms">${ms.map((m, i) => `<li class="${S.mi[i] >= m[2] ? 'ok' : ''}"><span>${m[1]}</span><b>${S.mi[i] >= m[2] ? ic('check', 20) + '<span class="sr">feita</span>' : S.mi[i] + '/' + m[2]}</b><i style="width:${S.mi[i] / m[2] * 100}%"></i></li>`).join('')}</ul><small class="tv-sj">Cada missão dá uma peça de choque.</small>
    ${owner() ? `<h3>Ir para a volta</h3><div class="tv-vo">${WEAR.map((_, i) => `<button class="btn gh" data-tv="volta" data-w="${i}" aria-label="Volta ${i + 1}" ${i === lapOf(at_()) ? 'aria-current="true"' : ''}>${i + 1}</button>`).join('')}</div>` : ''}<button class="btn gh" data-tv="help">Peças que ajudam</button><button class="btn gh" data-tv="roupas">Roupas da Boneca: ${nWear()} de ${WEAR.length}</button><div class="tv-2"><button class="btn gh" data-tv="medals">Medalhas<small>${nMed()} de ${MEDALS.length * 3}</small></button><button class="btn gh" data-tv="cards">Cartas<small>${found()} de ${NCL}</small></button></div>${canVib() ? `<button class="btn gh" data-tv="vibra" role="switch" aria-checked="${vibOn()}">Vibração: ${vibOn() ? 'ligada' : 'desligada'}</button>` : ''}<button class="btn w" data-tv="fecha">Voltar ao mapa</button>`);
}
// Desenho de uma peça com o seu enfeite, para a tela de ajuda
function badge(t, w, s, o) {
  if (!IMG.naturalWidth) return pic(t, w); const p = 132, z = 101, c = cvs(p), x = c.getContext('2d'), q = IMG.naturalWidth / 6, put = (a, b, k, dy = 0) => x.drawImage(IMG, a * q, b * q, q, q, p / 2 - z * k / 2, p / 2 - z * k / 2 + dy, z * k, z * k); x.imageSmoothingQuality = 'high';
  if (s === 1 || s === 5) x.drawImage(halo(p, z), 0, 0); if (s === 6) x.drawImage(dna(p, z), 0, 0); if (t >= 0) put(t, w, [1, .8, .8, .78, .86, .8, .84][s || 0], s === 4 ? 8 : 0); if (s === 1 || s === 5) { if (s === 5) { x.translate(p, 0); x.rotate(1.5708); } x.drawImage(arrow(p, z), 0, 0); } if (s === 2) x.drawImage(orb(p, z), 0, 0); if (s === 3) x.drawImage(pill(p, z), 0, 0); if (s === 4) put(5, 4, .44, -38); if (o != null) put(o, 4, 1);
  return `<img src="${c.toDataURL()}" alt="" width="58" height="58">`;
}
function help() {
  if (!IMG.naturalWidth) sheet().then(() => { if (IMG.naturalWidth && $('#tvV .tv-he')) help(); }); // os desenhos chegam depois
  const li = (i, b, t) => `<li>${i}<span><b>${b}</b>${t}</span></li>`, how = [, '4 em linha', '5 em linha', 'L ou T', 'quadrado de 4'];
  show(`<h2>Peças que ajudam</h2><ul class="tv-ls tv-he">${li(pic(1, 5), 'Caixa surpresa', 'Sempre tem uma. Cada vez faz algo diferente!')}${[[1, 0], [4, 2], [3, 4], [2, 1]].map(([s, t]) => li(badge(t, 0, s), `${HELP[s][0]} <em>${how[s]}</em>`, s === 1 ? 'Limpa a linha ou a coluna, como a seta mostra.' : HELP[s][1][0].toUpperCase() + HELP[s][1].slice(1) + '.')).join('')}${li(badge(5, 0, 6), 'Célula-tronco', 'Vira outra peça a cada jogada.')}</ul><p>Troque uma dessas quatro com outra delas: o efeito é bem maior!</p>
    <h3>Para quebrar</h3><ul class="tv-ls tv-he">${li(badge(-1, 0, 0, 0), 'Placa de gordura', 'Exploda peças ao lado.')}${li(badge(0, 2, 0, 3), 'Gesso e muco', 'Prendem a peça. Junte com iguais.')}</ul><small class="tv-sj">Sons do coração e do sangue: CirCor DigiScope, PhysioNet (ODC-By 1.0).</small><button class="btn w" data-tv="menu">Voltar</button>`);
}
function medals() {
  show(`<h2>Medalhas</h2><p>${nMed()} de ${MEDALS.length * 3}. Cada uma tem bronze, prata e ouro.</p><ul class="tv-ls">${MEDALS.map((m, i) => { const t = S.md[i] || 0, v = stat(m[0]), to = m[3][Math.min(t, 2)]; return `<li>${medal(m, t)}<span><b>${m[1]}${t ? ` <em class="t${t}">${TIER[t]}</em>` : ''}</b>${goal(m, Math.min(t, 2))}${t > 2 ? '' : `<small>${num(Math.min(v, to))} de ${num(to)}</small><u><i style="width:${Math.min(100, v / to * 100)}%"></i></u>`}</span></li>`; }).join('')}</ul><button class="btn w" data-tv="menu">Voltar</button>`);
}
function cards(w = themeOf(S.at)) {
  const X = WORLDS[w], l = X.clues.flatMap((a, o) => a.map((c, n) => ({ o, c, k: key(w, o, n) }))).filter(x => S.seen[x.k]);
  show(`<h2>Minhas cartas</h2>${themes(w, 'cw')}<p>${found(w)} de ${X.clues.flat().length} em ${X.name}. Cada fase vencida abre uma, menos nas voltas das doenças.</p>${l.length ? `<ul class="tv-ls">${l.map(x => `<li>${pic(x.o, w)}<span><small>${NAME(x.o, w)}</small><b>${x.c[2]}</b>${x.c[3]}</span></li>`).join('')}</ul>` : ''}<button class="btn w" data-tv="menu">Voltar</button>`);
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-tv]'); if (!b || b.disabled || ghost && e.detail) return; const w = +b.dataset.w;
  switch (b.dataset.tv) {
  case 'next': beep('swap'); F = null; mapa(n0); break;
  case 'segue': beep('swap'); F = null; mapa(); break;
  case 'roupas': tellOff(); closet(); break;
  case 'veste': { const [, k] = WEAR[w]; if (S.wr[k] === w) delete S.wr[k]; else S.wr[k] = w; save(); beep('swap'); M.redress(); const y = $('#tvV').scrollTop; closet(); $('#tvV').scrollTop = y; document.querySelector(`.tv-rp [data-w="${w}"]`).focus({ preventScroll: true }); break; }
  case 'op': answer(+b.dataset.o); break;
  case 'skip': if (F) { if (F.say < 0) talkOn(); else if (F.i < F.s.l.length) hush(); } break;
  case 'pet': if (F && F.i >= F.s.l.length) { F.d.go('yay', true); beep('auau'); } else if (F && F.say < 0) talkOn(); break;
  case 'back': back(); break;
  case 'over': over(); break;
  case 'again': start(n0); break;
  case 'play': { const n = at_(); goto_ = 0; if (S.game && S.game.n0 === n) resume(); else start(n); break; } // andando, vale a fase que o cartão mostra
  case 'mapa': toMap(); break;
  case 'fecha': hide(); break;
  case 'volta': S.at = w * TURN + 1; goto_ = 0; save(); beep('swap'); mapa(); break;
  case 'antes': case 'depois': tap(at_() + (b.dataset.tv === 'depois' ? 1 : -1)); break;
  case 'aqui': M.look(S.at); break;
  case 'som': somNext(); break;
  case 'menu': tellOff(); menu(); break;
  case 'vibra': { const o = !vibOn(); try { localStorage.setItem('m_vib', o ? '1' : '0'); } catch { /* sem armazenamento */ } dispatchEvent(new Event('m-vib')); if (o) buz('nasceu'); const b = $('#tvV [data-tv="vibra"]'); b.textContent = `Vibração: ${o ? 'ligada' : 'desligada'}`; b.setAttribute('aria-checked', o); break; }
  case 'cards': cards(); break;
  case 'medals': medals(); break;
  case 'help': help(); break;
  case 'cw': cards(w); document.querySelector('.tv-wd .on').focus({ preventScroll: true }); break;
  }
});

// ---------- Toque e teclado ----------
const mark = () => wake();
let dr = null;
function down(e) {
  if (busy || !e.isPrimary) return; const r = B.getBoundingClientRect(), x = Math.floor((e.clientX - r.left) / size), y = Math.floor((e.clientY - r.top) / size); if (x < 0 || y < 0 || x >= W || y >= H) return; const i = y * W + x; cur = -1;
  if (sel >= 0 && near(sel, i)) { dr = null; play(sel, i); return; } dr = { i, x: e.clientX, y: e.clientY, was: sel === i }; sel = i; mark();
}
addEventListener('pointermove', e => {
  if (!dr || busy || !e.isPrimary) return; const x = e.clientX - dr.x, y = e.clientY - dr.y, i = dr.i; if (Math.max(Math.abs(x), Math.abs(y)) < size * .36) return;
  const j = Math.abs(x) > Math.abs(y) ? i + Math.sign(x) : i + Math.sign(y) * W; dr = null; if (near(i, j)) play(i, j); else { sel = -1; mark(); }
});
addEventListener('pointerup', () => { if (dr && dr.was) { sel = -1; mark(); } dr = null; }); addEventListener('pointercancel', () => { dr = null; });
function keys(e) {
  const v = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -W, ArrowDown: W }[e.key]; if (busy || !v && e.key !== 'Enter' && e.key !== ' ') return; e.preventDefault();
  if (cur < 0) { cur = 24; mark(); return; } if (!v) { sel = sel === cur ? -1 : cur; mark(); return; }
  const j = cur + v; if (!near(cur, j)) return; if (sel === cur) { cur = j; play(sel, j); } else { cur = j; mark(); }
}

// ---------- Mapa ----------
// O mapa (trinca-mapa.js) fica sempre atrás: é a tela de escolher a fase e, de perto, o fundo da partida
let M = null, goto_ = 0;
// Volta das doenças (2ª, 4ª...): cada lugar tem uma doença, e o causador vai embora quando a fase é vencida
const illOf = n => (lapOf(n) % 2 ? ILLS[(n - 1) % TURN] : null), place_ = n => (illOf(n) || {}).name || WORLDS[themeOf(n)].places[(n - 1) % LEG], star3 = n => [0, 1, 2].map(i => `<svg viewBox="0 0 24 24" class="${i < n ? 'on' : ''}" aria-hidden="true"><path d="M12 2.500l2.900 6.200 6.800.800-5 4.600 1.300 6.700L12 17.500l-6 3.300 1.300-6.700-5-4.600 6.800-.800Z"/></svg>`).join('');
const goalOf = n => { const p = phase(n), f = fatN(n, themeOf(n)); return p.m === 'junte' ? `Junte ${p.need} peças` : p.m === 'pedido' ? `Junte ${p.need} de cada peça do pedido` : p.m === 'limpe' ? (f ? `Quebre ${p.need} placas de gordura` : `Solte ${p.need} peças presas`) : `Salve ${p.need} pacientes`; };
function theMap() { return M || (M = window.TRINCA_MAPA({ root: $('#tvZ'), D: window.BONECA, names: WORLDS.map(w => w.places), name: place_, ill: illOf, themes: WORLDS.map(w => w.name), font: () => FN, cur: () => K.cur() === 'trinca', got: n => (S.pz || 0) >= Math.min(n / TURN, WEAR.length), far: front, top: reach, stars: n => S.star[n] || 0, step: (w, k) => beep('passo', [w, k]), tap, seen, wear, gift: (x, X, Y, z) => { const q = IMG.naturalWidth / 6; if (q) x.drawImage(IMG, q, q * 5, q, q, X, Y, z, z); } })); }
function field() { tellOff(); vw++; if ($('#tvK').contains(document.activeElement)) B.focus({ preventScroll: true }); $('#tvK').hidden = true; $('#s-trinca').classList.remove('mapa'); $('#tvMap').hidden = false; $('#tvMn').hidden = true; theMap().match(n0); amb(cw); }
const at_ = () => goto_ || S.at;
// ---------- Prêmio de cada volta no mapa: uma roupa nova para a Boneca ----------
const WEAR = GIRO_DADOS.WEAR, laps = () => Math.min(WEAR.length, Math.floor(S.far / TURN)), owed = () => S.pz < laps(), nWear = () => (owner() ? WEAR.length : S.pz);
// Conta do dono do app: todas as roupas e todas as fases abertas. Estrelas, prêmios e fases vencidas continuam sendo só o que ele jogou
let ownU, ownV = false; const owner = () => { const u = (K.me() || {}).id; if (u !== ownU) { ownU = u; ownV = GIRO_DADOS.owner(K.me()); } return ownV; }, reach = () => { let n = Math.max(S.far, owner() ? TURN * WEAR.length : 0) + 1; while (S.star[n]) n++; return n; };
const front = () => { if (!owner()) return S.far; let n = lapOf(at_()) * TURN + 1; const e = n + TURN; while (n < e && S.star[n]) n++; return n - 1; }; // até onde o caminho já foi vencido, na volta que está na tela
// O que ela está usando
function wear(o = S.wr) { const w = {}; for (const k of ['cp', 'ht', 'ct']) { const q = WEAR[o[k]]; if (!q || q[1] !== k || o === S.wr && o[k] >= nWear()) continue; if (k === 'cp') w.cape = q[2]; else if (k === 'ht') w.h = w.hb = q[2]; else w.ct = q[2]; } return w; }
function prize(v = S.pz + 1) {
  const i = v - 1, [t, k] = WEAR[i]; if (owed()) S.pz++; S.wr = { ...S.wr, [k]: i }; S.at = Math.max(S.at, v * TURN + 1); delete S.pend; save(); if (M) M.redress();
  feast(`Volta ${v}!`, `<small>Prêmio da volta ${v}</small><h2>${words(t)}</h2><p>${words(`${v * TURN > S.far ? `Você chegou ao fim da volta ${v}!` : `Você venceu as ${TURN} fases da volta ${v}!`} Agora eu tenho ${/^(Asas)/.test(t) ? 'asas novas' : k === 'ct' ? 'um jaleco novo' : k === 'ht' ? 'uma coroa' : 'uma capa'}.${v < WEAR.length ? ' A próxima volta é mais difícil e tem outro prêmio!' : ' Você ganhou todos os prêmios!'}`)}</p>`, '', '#ffb400', 'segue', 'Continuar');
}
// Guarda-roupa: toque para vestir ou tirar; os que faltam aparecem apagados
function closet() {
  const li = WEAR.map(([t, k], i) => { const has = i < nWear(), w = has && S.wr[k] === i; return `<button class="${has ? '' : 'no'}${w ? ' on' : ''}" ${has ? `data-tv="veste" data-w="${i}" aria-pressed="${w}"` : 'disabled'}>${window.BONECA.dance('ok', '', false, wear({ [k]: i }))}<b>${t}</b><small>${w ? 'Usando' : has ? 'Tocar para vestir' : `Complete a volta ${i + 1}`}</small></button>`; }).join('');
  show(`<h2>Roupas da Boneca</h2><p>${owner() ? 'Todas liberadas para você.' : `Uma roupa nova a cada volta de ${TURN} fases.`}</p><div class="tv-rp">${li}</div><button class="btn w" data-tv="fecha">Voltar ao mapa</button>`);
}
// Cartão de baixo: a fase onde a Boneca está
function card() {
  const n = at_(), k = $('#tvK'), w = themeOf(n), a = (n - 1) - (n - 1) % LEG + 1, tot_ = [0, 1, 2, 3, 4, 5].reduce((t, i) => t + (S.star[a + i] || 0), 0), cont = S.game && S.game.n0 === n, todo = TURN - S.far % TURN, was = k.contains(document.activeElement) && document.activeElement.dataset.tv;
  k.innerHTML = `<div class="tv-kt"><b>${WORLDS[w].name}</b><span aria-label="${tot_} de 18 estrelas">${star3(3).split('</svg>')[0]}</svg>${tot_}/18</span></div><button class="btn sm tv-aq" data-tv="aqui" hidden>Voltar para a Boneca</button>${owner() ? `<button class="tv-pz" data-tv="roupas">${pic(1, 5)}<span>Roupas da Boneca</span></button>` : S.far < TURN * WEAR.length ? `<button class="tv-pz" data-tv="roupas" aria-label="Prêmio: ${todo === 1 ? 'falta 1 fase' : `faltam ${todo} fases`}. Ver os prêmios">${pic(1, 5)}<span>${S.far >= TURN ? `Volta ${Math.floor(S.far / TURN) + 1}: ` : ''}${todo === 1 ? 'falta 1 fase' : `faltam ${todo} fases`}</span><i><u style="width:${(TURN - todo) / TURN * 100}%"></u></i></button>` : ''}
    <div class="tv-kb"><div class="tv-kn"><b><small>${inLap(n)}</small>${place_(n)}</b><span>${S.star[n] ? `<i class="tv-s3" role="img" aria-label="${S.star[n]} de 3 estrelas">${star3(S.star[n])}</i>` : ''}${lapOf(n) ? `Volta ${lapOf(n) + 1} · ` : ''}${goalOf(n)}</span></div><button class="btn" data-tv="play">${cont ? 'Continuar' : 'Jogar'}</button>
    <button class="sr" data-tv="antes" ${n < 2 ? 'disabled' : ''}>Voltar uma fase</button><button class="sr" data-tv="depois" ${n >= reach() ? 'disabled' : ''}>Avançar uma fase</button></div>`; k.hidden = false; if (was) { const b = k.querySelector(`[data-tv="${was}"]`); (b && !b.disabled && !b.hidden ? b : k.querySelector('[data-tv="play"]')).focus({ preventScroll: true }); } return k.querySelector('.tv-kb').offsetHeight + 12;
}
const PIN = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 4L3 6.500V20l6-2.500 6 2.500 6-2.500V4l-6 2.500L9 4ZM9 4v13.500M15 6.500V20"/></svg>';
let seenW = -1; // nome do tema e botão de voltar, conforme a parte do mapa que está na tela
function seen(n, away) { const b = $('#tvK .tv-aq'); if (b && b.hidden === away) b.hidden = !away; const w = themeOf(n); if (w !== seenW) { seenW = w; amb(w); } }
// Mostra o mapa. from = fase que a pessoa acabou de vencer: abre a próxima e a Boneca vai andando até ela
function mapa(from) {
  vw++; run++; on = false; busy = true; untip(); hide(); g = null; goto_ = 0; ending = false; $('#s-trinca').classList.add('mapa'); $('#tvMap').hidden = true; $('#tvMn').hidden = false; if (from) S.at = from; const m = theMap(), h = card(); seenW = -1; m.open(S.at, h); amb(themeOf(S.at)); FX.clearRect(0, 0, 9999, 9999);
  if (!from && (owed() || S.pend)) { prize(S.pend); return; }
  if (!from) { if (S.far && S.at % TURN && (S.walk || 0) < 3) setTimeout(() => { if (!on && !m.moving() && $('#tvV').hidden && K.cur() === 'trinca') tellUp('Toque no mapa para ela andar'); }, 900); m.say('hello'); setTimeout(() => { if (!on && !m.moving()) m.say('ok'); }, 2600); return; }
  const me = run, was = fresh_; fresh_ = false; m.say('yay'); m.pop(from); beep('star', 1); if (from % TURN === 0 && (owed() || owner())) { arrival(from); return; } setTimeout(() => { if (me !== run) return; if (K.cur() !== 'trinca') { S.at = from + 1; save(); return; } if (was) { m.pop(from + 1); beep('clue'); } if (!goto_) go(from + 1); }, was ? 1150 : 700);
}
function toMap() { unhold(); if (S.game && S.game.lost) drop0(); if (S.game) S.at = S.game.n0; else if (n0) S.at = Math.min(n0, reach()); save(); mapa(); }
// Última fase da volta: ela caminha até o portal e ganha o prêmio; a volta seguinte começa num mapa novo
let ending = false;
async function arrival(n) {
  const m = theMap(), me = run; ending = true; if (owner()) { S.pend = Math.min(n / TURN, WEAR.length); save(); } $('#tvK').hidden = $('#tvMn').hidden = true; await wait(1300); if (me !== run || !await m.walk(n + .82) || me !== run) return; m.say('win'); m.pop(n + .82); beep('win1'); buz('ganhou'); await wait(1500); if (me !== run || K.cur() !== 'trinca') return; prize(S.pend);
}
// A Boneca caminha até a fase n
async function go(n) {
  const m = theMap(), me = run; if (lapOf(n) !== lapOf(S.at) && lapOf(n) !== lapOf(at_())) { S.at = n; goto_ = 0; save(); $('#tvZ').animate([{ opacity: 1 }, { opacity: 0 }], { duration: calm() ? 0 : 260, fill: 'forwards' }).onfinish = e => { if (me === run && !on) mapa(); $('#tvZ').animate([{ opacity: 0 }, { opacity: 1 }], { duration: calm() ? 0 : 420 }); e.target.cancel(); }; return; } goto_ = n; m.foot(card()); beep('swap'); if (!await m.walk(n) || on || me !== run) return; S.at = n; goto_ = 0; save(); m.say(S.star[n] ? 'hello' : 'joy'); if (!S.star[n]) { beep('star', 2); shake(20); } else beep('win1'); setTimeout(() => { if (!on && !m.moving()) m.say('ok'); }, 2200);
}
// Toque no mapa: n = parada tocada (ou nenhuma); d = lado do toque, à frente (1) ou atrás (-1) da Boneca
function tap(n, d = 0) {
  if (on || ending || ghost || !$('#tvV').hidden) return; const me = at_(), top = reach(); if (n == null) n = M.next(d, goto_); if (n < 1) { if (me > 1) n = 1; else { beep('back'); return; } }
  if (n > top) { if (me < top) n = top; else { beep('back'); shake(40); M.say('ok'); nudge(); tellUp(`Vença a fase ${inLap(top)} para seguir`); return; } }
  if (n === me) { if (M.moving()) return; M.say('yay'); beep('auau'); nudge(); M.look(n); return; } S.walk = (S.walk || 0) + 1; tellOff(); go(n);
}
const nudge = () => $('#tvK [data-tv="play"]').animate([{ transform: 'scale(1)' }, { transform: 'scale(1.12)' }, { transform: 'none' }], { duration: 340 });
const tellOff = () => { const o = $('#tvU'); if (o) o.classList.remove('on'); };
let upT; function tellUp(t) { const o = $('#tvU') || $('#tvH').appendChild(Object.assign(document.createElement('div'), { id: 'tvU' })); o.setAttribute('role', 'status'); o.textContent = t; o.classList.add('on'); clearTimeout(upT); upT = setTimeout(() => o.classList.remove('on'), 2300); }

// ---------- Botão de som: tudo ligado > sem música > tudo desligado ----------
const musOn = () => { try { return localStorage.getItem('m_mus') !== '0'; } catch { return true; } };
const NOTE = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18V6l11-2v12"/><circle cx="6.500" cy="18" r="2.500"/><circle cx="17.500" cy="16" r="2.500"/></svg>';
function somShow() { const b = $('#tvSom'), s = !somOn() ? 0 : musOn() ? 2 : 1; b.innerHTML = s === 2 ? NOTE : ic(s ? 'sound' : 'mute', 22); b.setAttribute('aria-label', ['Som desligado. Ligar tudo', 'Só os sons do jogo. Desligar tudo', 'Música e sons ligados. Desligar a música'][s]); return s; }
function somNext() {
  const s = somShow(); try { localStorage.setItem('m_som', s === 1 ? '0' : '1'); localStorage.setItem('m_mus', s === 2 ? '0' : '1'); } catch { /* sem armazenamento */ } dispatchEvent(new Event('m-som')); somShow(); tellUp(s === 2 ? 'Música desligada. Toque de novo para desligar tudo' : s === 1 ? 'Todos os sons desligados' : 'Música e sons ligados'); amb(ambW); if (s !== 1) beep('swap');
}
// Música e som ambiente do tema (trinca-som0 a 3.mp3): entra e sai aos poucos, e repete sem emenda
let ambW = -1, amN = null; const amB = {}, PRE = .25, BARS = [32, 64 * 60 / 108, 64 * 60 / 132, 30]; // PRE = sobra no começo do arquivo; BARS = duração de cada volta
function amb(w) {
  if (w >= 0) ambW = w; const want_ = ambW >= 0 && somOn() && musOn() && K.cur() === 'trinca' && !document.hidden; if (amN && (!want_ || amN.w !== ambW)) { const q = amN; amN = null; try { q.g.gain.cancelScheduledValues(AC.currentTime); q.g.gain.setTargetAtTime(0, AC.currentTime, .35); q.s.stop(AC.currentTime + 1.8); } catch { /* já parou */ } }
  if (!want_) return; if (amN) { amN.g.gain.setTargetAtTime(on ? .30 : .55, AC.currentTime, .5); return; } if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
  try { if (!AC) audio(new (window.AudioContext || window.webkitAudioContext)()); if (AC.state !== 'running') AC.resume(); } catch { return; }
  const k = ambW; if (!amB[k]) { for (const o in amB) delete amB[o]; // guarda uma música por vez, para poupar memória
    amB[k] = (window.TV_SOM ? window.TV_SOM(k) : fetch(`trinca-som${k}.mp3`).then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); })).then(b => new Promise((ok, no) => AC.decodeAudioData(b, ok, no))); amB[k].catch(() => { setTimeout(() => { delete amB[k]; }, 5000); }); }
  amB[k].then(b => { if (amN || ambW !== k || !somOn() || !musOn() || K.cur() !== 'trinca' || document.hidden) return; const s = AC.createBufferSource(), v = AC.createGain(); s.buffer = b; s.loop = true; s.loopStart = PRE; s.loopEnd = PRE + BARS[k]; v.gain.value = 0; v.gain.setTargetAtTime(on ? .30 : .55, AC.currentTime, .7); s.connect(v).connect(AC.destination); s.start(0, PRE); amN = { w: k, s, g: v }; }).catch(() => { /* sem música */ });
}
document.addEventListener('visibilitychange', () => { if (B) amb(-1); }); addEventListener('pointerup', () => { if (B && K.cur() === 'trinca' && !amN) setTimeout(() => amb(-1), 30); });

let other = false; // entrou outra conta: a Boneca troca de roupa
function home() {
  if (!B) build(); sheet(); if (!S) load(); if (other) { other = false; if (M) M.redress(); } somShow(); $('#tvMap').innerHTML = PIN; $('#tvMn').innerHTML = ic('trophy', 22);
  if (F && F.off) { F.off = false; requestAnimationFrame(festa); }
  if (on) { fit(); wake(); theMap().match(n0); amb(cw); if (!busy) tips(); } else if (!M || $('#tvK').hidden || !$('#s-trinca').classList.contains('mapa')) { if ($('#tvV').hidden || !n0) { newDay(); save(); mapa(); } } else { M.open(S.at, card()); amb(themeOf(S.at)); }
}
// Saiu da tela: a partida fica como estava e continua quando a pessoa volta
function stop() { if (buzzed) try { buzzed = false; navigator.vibrate(0); } catch { /* sem vibração */ } clearTimeout(tipT); clearTimeout(idleT); dr = null; if (goto_) { S.at = goto_; goto_ = 0; save(); } if (M) M.stop(); if (B) setTimeout(() => amb(-1), 0); setTimeout(() => { if (AC && AC.state === 'running' && K.cur() !== 'trinca') AC.suspend(); }, 2500); }
window.M_TRINCA_ON = () => K.cur() === 'trinca' && on; // não atualizar o app no meio da partida
return { entry, home, stop, reset() { stop(); run++; on = false; busy = true; g = null; Q = null; S = null; hide(); n0 = 0; goto_ = 0; undo = null; other = true; if (B) $('#tvK').hidden = true; $('#tvE').innerHTML = ''; } };
};
