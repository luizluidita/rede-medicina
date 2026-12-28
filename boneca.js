'use strict';
// A Boneca, chihuahua médica, em movimento: usada pelo Giro Vital (giro.js) e pelo Plantão de Três (trinca.js). O desenho fica no giro-dados.js.
window.BONECA = (() => {
const DATA = GIRO_DADOS, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), MQ = matchMedia('(prefers-reduced-motion:reduce)'), calm = () => MQ.matches; // uma consulta só: criar outra a cada quadro pesa
// Cada jeito: rosto e uma função do tempo que diz para onde o corpo vai. Molas levam até lá, por isso orelhas e braços atrasam um pouco.
const MOOD = { ok: { o: 'ok' }, hello: { o: 'open' }, joy: { e: 'joy', o: 'open' }, star: { e: 'star', o: 'open' }, sad: { e: 'sad', o: 'sad' }, wow: { e: 'wow', o: 'oh' }, party: { o: 'open', h: DATA.HAT.shades }, spin: { o: 'open' },
  win: { e: 'star', o: 'open' }, talk: { o: 'talk' }, done: { o: 'talk' }, walk: { e: 'joy', o: 'open' }, yay: { e: 'joy', o: 'open' } };
// Muda o atributo só quando o valor muda: escrever de novo o mesmo valor também faz o navegador trabalhar
const put = (e, k, v) => { const o = e._v || (e._v = {}); if (o[k] !== v) { o[k] = v; e.setAttribute(k, v); } }, css = (e, k, v) => { const o = e._v || (e._v = {}); if (o[k] !== v) { o[k] = v; e.style[k] = v; } };
const jump = c => (c < .2 ? [0, 1 - .16 * Math.sin(c / .2 * Math.PI / 2)] : c < .72 ? [-150 * (c - .2) / .52 * (1 - (c - .2) / .52), 1 + .1 * Math.abs(1 - 2 * (c - .2) / .52)] : c < .82 ? [0, .82] : [0, 1]); // [altura, esticar]
const swing = a => { const w = Math.sin(a * 11); return { hr: -7 + w * 1.6, rx: 262 + w * 15, ry: 158 - Math.abs(w) * 4, br: -3, el: -5, er: 5, tw: 1.5, wag: 13 }; };
const hop = a => { const c = a % .98, [y, sq] = jump(c), up = c > .14 && c < .78, n = Math.floor(a / .98) % 2; return { y, sq, lx: up ? 38 : 84, ly: up ? 170 : 256, rx: up ? 262 : 216, ry: up ? 170 : 256, hr: up ? (n ? 7 : -7) : 0, hy: c > .7 && c < .84 ? 9 : 0, tw: 1.8, wag: 19 }; };
// Festa da fase vencida: entra num pulo vindo de baixo, dá uma cambalhota e dança
const win = a => {
  if (a < .6) { const q = a / .6; return { y: 400 * (1 - q) - 560 * q * (1 - q), sq: 1.1, lx: 46, ly: 158, rx: 254, ry: 158, wag: 19 }; }
  if (a < 1) return { sq: a < .72 ? .74 : a < .82 ? 1.02 : .78, hy: 8, lx: 74, ly: 266, rx: 226, ry: 266, wag: 19 };
  if (a < 1.78) { const q = (a - 1) / .78, s = q * q * (3 - 2 * q); return { y: -640 * q * (1 - q), fl: -360 * s, sq: q < .2 || q > .85 ? 1.1 : .97, lx: 84, ly: 214, rx: 216, ry: 214, el: 12, er: -12, wag: 19 }; }
  if (a < 1.92) return { sq: .74, hy: 9, lx: 62, ly: 190, rx: 238, ry: 190, wag: 19 };
  return ACT.party(a);
};
// Contando a curiosidade: a pata esquerda segura a peça, a direita gesticula; cada gesto dura um pouco mais de um segundo
const HANDS = [[250, 204, 5, 0], [238, 156, -6, -4], [184, 262, 4, 2], [256, 186, 8, 3], [214, 232, -5, 0], [244, 150, 6, -3]];
const talk = a => { const [rx, ry, hr, br] = HANDS[Math.floor(a / 1.25) % HANDS.length], up = Math.floor(a / 1.25) % 3 === 1, w = Math.sin(a * 8.4); return { rx: rx + w * 5, ry: ry - Math.abs(w) * 9, lx: 46 + w * 2, ly: (up ? 172 : 214) + Math.sin(a * 3.1) * 5, hr: hr + Math.sin(a * 4.2) * 2, hx: br, br: br * .8 + Math.sin(a * 2.1) * 1.4, el: up ? 9 : 0, er: up ? -9 : 0, tw: 1.3, wag: 11 }; };
const done = a => { const c = a % 6; return { ...(c > .5 && c < 2.6 ? swing(a) : { hr: Math.sin(a * 1.5) * 4 }), lx: 50, ly: 206 + Math.sin(a * 2.4) * 6, tw: 1.3, wag: 10 }; };
const ACT = {
  // Andando: um passo de cada pé (ft), braços trocados e corpo balançando
  walk: a => { const w = Math.sin(a * 11); return { y: -Math.abs(w) * 9, ft: w, br: w * 4, hr: -w * 5, lx: 103 + w * 9, ly: 262 - w * 13, rx: 197 + w * 9, ry: 262 + w * 13, tw: 1.6, wag: 17 }; },
  win, talk, done, yay: a => (a < 1.96 ? hop(a) : done(a)),
  ok: a => { const c = a % 9; return c > 4 && c < 6 ? { hr: 13, hx: 4, el: 12, er: 16, tw: 1.2, wag: 9 } : c > 7.2 ? swing(a) : {}; },
  hello: a => (a % 5 < 2.4 ? swing(a) : {}), joy: hop, star: hop,
  sad: a => ({ hy: 11 + Math.sin(a * 2.1) * 1.5, hr: 5 + Math.sin(a * 1.3) * 3, br: 1.5, sq: .955, el: -46, er: 46, lx: 118, ly: 262, rx: 182, ry: 262, tw: .1, wag: 1.4 }),
  wow: a => ({ hr: 6, hx: 5, br: 3, el: 9, er: -4, rx: 262 + Math.sin(a * 12) * 9, ry: 214, lx: 92, ly: 256, tw: 1.5, wag: 15 }),
  spin: a => { const w = Math.sin(a * 13); return { y: -Math.abs(w) * 7, hy: 4, hr: 4 + w * 2, br: w * 2, lx: 72 + w * 10, ly: 226 - w * 22, rx: 228 + w * 10, ry: 226 + w * 22, tw: 1.6, wag: 17 }; },
  party: a => { const w = Math.sin(a * 7.6), l = w > 0; return { y: -Math.abs(Math.cos(a * 7.6)) * 12, br: w * 7, hr: -w * 9, hx: w * 5, lx: l ? 44 : 62, ly: l ? 164 : 236, rx: l ? 238 : 256, ry: l ? 236 : 164, tw: 1.8, wag: 18 }; }
};
const STIFF = { hr: [120, 13], hy: [190, 15], hx: [120, 14], br: [130, 13], sq: [330, 15], el: [130, 8], er: [110, 7.5], lx: [150, 15], ly: [150, 15], rx: [150, 15], ry: [150, 15], ln: [150, 15], gx: [200, 24], gy: [200, 24], tw: [60, 14], mo: [1500, 62], mw: [1100, 56] }, HOME = { hr: 0, hy: 0, hx: 0, br: 0, sq: 1, el: 0, er: 0, lx: 101, ly: 277, rx: 199, ry: 277, ln: 66, tw: 1 };
// bk = de costas; w = roupa que ela está usando: { h, hb, cape, ct }, de WEAR no giro-dados.js
const guise = (m, w = {}) => ({ ...MOOD[m], h: (MOOD[m].h || '') + (w.h || '') });
const dance = (m, item = '', bk, w = {}) => `<svg class="gi-dc" data-m="${m}" viewBox="-10 -16 324 357" aria-hidden="true">${bk ? DATA.costas({ ...w, ...guise(m, w) }) : DATA.boneca({ ...w, ...guise(m, w), shadow: true, mid: item && `<g class="bo-it">${item}</g>` })}</svg>`;
function doll(svg, w = {}) {
  const all = c => [...svg.querySelectorAll('.bo-' + c)], one = c => all(c)[0], P = {}, F = { rt: all('rt'), hd: all('hd'), el: all('el'), er: all('er'), pl: all('pl'), pr: all('pr') }, Q = { al: all('al'), ao: all('ao'), ar: all('ar'), aq: all('aq'), tl: all('tl'), tt: all('tt') }, sh = one('sh'), f1 = one('fl'), f2 = one('fr'), fc = one('fc'), it = one('it'), cp = one('cp'), bk = fc.style.display === 'none';
  for (const k in STIFF) P[k] = { x: HOME[k] || 0, v: 0, t: HOME[k] || 0 }; P.mw.x = P.mw.t = 17;
  let m = svg.dataset.m, t0 = 0, now = Math.random() * 3, nb = now + 1.5, look = 0, tail = 0, py = 0, y = 0, fl = 0, ft = 0, m1, m2, bl, ld, gl, tr;
  const refs = () => { bl = all('bl'); ld = all('ld'); gl = all('gl'); tr = one('tr'); m1 = one('m1'); m2 = one('m2'); }; refs(); t0 = now;
  function tick(dt) {
    now += dt; const a = now - t0, T = { ...HOME, hr: Math.sin(now * .9) * 2.2, hx: Math.sin(now * .9) * 1.5, y: 0, wag: 7, ...ACT[m](a) }; y = T.y; fl = T.fl || 0; ft = T.ft || 0; if (T.sq !== 1) P.sq.x += (T.sq - P.sq.x) * Math.min(1, dt * 26);
    for (const k in HOME) P[k].t = T[k];
    if (now > look) { look = now + 1.2 + Math.random() * 1.6; const f = Math.random() < .45; P.gx.t = f ? 0 : (Math.random() - .5) * 9; P.gy.t = f ? 0 : (Math.random() - .5) * 5; } if (m === 'spin') { P.gx.t = 5; P.gy.t = 9; }
    const kick = clamp((y - py) / Math.max(dt, .001) * 1.1 + P.hy.v * 2.2, -900, 900) * .85; py = y; P.el.v += (kick - P.hr.v * 5) * dt * 2.2; P.er.v += (-kick - P.hr.v * 5) * dt * 2.2;
    if (m === 'ok' && Math.random() < dt * .35) P[Math.random() < .5 ? 'el' : 'er'].v += Math.random() < .5 ? -150 : 150;
    for (const k in P) { const s = P[k], [q, d] = STIFF[k]; s.v += ((s.t - s.x) * q - s.v * d) * dt; s.x += s.v * dt; }
    P.el.x = clamp(P.el.x, -62, 30); P.er.x = clamp(P.er.x, -30, 62); tail += dt * T.wag;
  }
  function draw() {
    const br = Math.sin(now * 2.5), w = Math.sin(tail) * P.tw.x, w2 = Math.sin(tail - .8) * 24 * P.tw.x, up = clamp(P.tw.x, 0, 1), p = { y, sy: P.sq.x * (1 + br * .009), sx: 1 + (1 - P.sq.x) * .55 - br * .004, tx: 246 + w * 10, ty: 306 - 34 * up, ex: 250 + w2, ey: 304 - 74 * up };
    for (const k in HOME) p[k] = P[k].x; p.hy -= br * 1.6; const G = DATA.geo(bk ? DATA.behind(p) : p);
    for (const k in F) for (const e of F[k]) put(e, 'transform', k === 'rt' && fl ? `translate(0 ${y.toFixed(1)}) rotate(${fl.toFixed(1)} 150 214) translate(0 ${(-y).toFixed(1)}) ${G[k]}` : G[k]); for (const k in Q) for (const e of Q[k]) put(e, 'd', G[k]);
    put(f1, 'transform', `translate(0 ${(-Math.max(0, ft) * 20).toFixed(1)})`); put(f2, 'transform', `translate(0 ${(-Math.max(0, -ft) * 20).toFixed(1)})`);
    put(sh, 'rx', Math.max(20, 66 + Math.min(0, y) * .22)); put(sh, 'opacity', y > 8 ? 0 : Math.max(.05, .22 + y * .0014));
    let b = 1; if (now > nb) { const q = (now - nb) / .17; b = q < 1 ? Math.abs(1 - 2 * q) : 1; if (q >= 1) nb = now + (Math.random() < .2 ? .12 : 1.8 + Math.random() * 2.6); } const off = b < .2;
    for (const e of bl) { put(e, 'transform', `translate(0 140) scale(1 ${Math.max(.06, b).toFixed(2)}) translate(0 -140)`); css(e, 'opacity', off ? '0' : '1'); } for (const e of ld) css(e, 'display', off ? '' : 'none');
    for (const e of gl) put(e, 'transform', `translate(${(P.gx.x * (e.classList.contains('bo-gm') ? -.35 : .35)).toFixed(1)} ${(P.gy.x * .35).toFixed(1)})`);
    if (cp) put(cp, 'transform', `translate(150 212) skewX(${clamp(-p.br * .9 - P.hr.v * .04 + Math.sin(now * 2.7) * 2, -14, 14).toFixed(1)}) scale(${(1 + Math.sin(now * 3.4) * .025 + Math.max(0, -y) * .0006).toFixed(3)} ${clamp(1 + y * .0012, .72, 1).toFixed(3)}) translate(-150 -212)`); // a capa e as asas balançam e abrem no pulo
    if (it) put(it, 'transform', `translate(${p.lx.toFixed(1)} ${(p.ly - 34).toFixed(1)}) rotate(${(p.hr * .8).toFixed(1)})`); if (m1) { const o = Math.max(0, P.mo.x), w = Math.max(6, P.mw.x), h = o * 25, b = 180.5 + h; put(m1, 'd', `M${(150 - w).toFixed(1)} 177Q150 184 ${(150 + w).toFixed(1)} 177C${(150 + w).toFixed(1)} ${(181 + h * 1.34).toFixed(1)} ${(150 - w).toFixed(1)} ${(181 + h * 1.34).toFixed(1)} ${(150 - w).toFixed(1)} 177Z`); css(m2, 'opacity', h > 7 ? '1' : '0'); put(m2, 'd', `M${(150 - w * .56).toFixed(1)} ${(b - h * .16).toFixed(1)}Q150 ${(b - h * .72).toFixed(1)} ${(150 + w * .56).toFixed(1)} ${(b - h * .16).toFixed(1)}Q150 ${(b + 2).toFixed(1)} ${(150 - w * .56).toFixed(1)} ${(b - h * .16).toFixed(1)}Z`); }
    const q = m === 'sad' ? (now - t0) % 1.5 / 1.5 : 1; put(tr, 'opacity', m === 'sad' ? Math.min(1, (1 - q) * 3).toFixed(2) : 0); put(tr, 'transform', `translate(${(-4 * q).toFixed(1)} ${(26 * q * q).toFixed(1)})`);
  }
  const step = dt => { for (let r = Math.min(dt, .05); r > 0; r -= 1 / 120) tick(Math.min(r, 1 / 120)); draw(); }, still = () => { for (let i = 0; i < 24; i++) step(.05); };
  if (calm()) still();
  return { svg, step, mood: () => m,
    // Boca: abertura de 0 a 1 e metade da largura; nod = um aceno curto com a cabeça, na sílaba forte
    mouth(o, w) { P.mo.t = o; P.mw.t = w; }, nod(v) { P.hy.v += v; P.sq.v -= v * .004; },
    go(k, again) { if (m !== k) { m = svg.dataset.m = k; fc.innerHTML = DATA.face(guise(k, w)); refs(); t0 = now; } else if (again) t0 = now; if (calm()) still(); } };
}
// Luz que gira ou corre atrás das figuras: desenhada uma vez numa imagem pequena, que a placa de vídeo só estica. Com máscara em CSS, a tela inteira era refeita a cada quadro.
// beams = [[começo, fim, força], ...] em graus, repetidos a cada `turn` graus; fade = [[distância do centro de 0 a 1, força], ...]
function rays(c, z, turn, beams, fade, color = '#fff') {
  c.width = c.height = z; const x = c.getContext('2d'), m = z / 2, g = x.createRadialGradient(m, m, 0, m, m, m); x.fillStyle = color;
  for (let a = 0; a < 360; a += turn) for (const [p, q, f] of beams) { x.globalAlpha = f; x.beginPath(); x.moveTo(m, m); x.arc(m, m, m, (a + p - 90) * Math.PI / 180, (a + q - 90) * Math.PI / 180); x.fill(); }
  x.globalAlpha = 1; for (const [at, f] of fade) g.addColorStop(at, `rgba(0,0,0,${f})`); x.globalCompositeOperation = 'destination-in'; x.fillStyle = g; x.fillRect(0, 0, z, z);
}
return { dance, doll, calm, rays };
})();
