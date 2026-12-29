'use strict';
// Mapa das fases do Plantão de Três: a Boneca caminha por dentro do corpo, uma parte do corpo por fase, seis fases por tema.
// O chão (trinca-chao0 a 3.webp) é uma foto de tecido vista em perspectiva de verdade, por WebGL; sem WebGL, sai em faixas no canvas comum.
// Por cima dele, outro canvas desenha as paradas, os órgãos (trinca-marcos0 a 3.webp) e as faíscas, menores conforme a distância. A Boneca é a de boneca.js.
// Medidas em "passos": 1 passo = 1 px na parada onde a Boneca está, numa tela de 390 px. u = distância andada; x = lado.
window.TRINCA_MAPA = K => {
const LEG = 6, GAP = 260, LEN = LEG * GAP, OV = 160, WID = 780, F = 1294, HT = 1100, TILT = HT / F; // OV e WID: iguais aos de arte/plantao/chao.py
const { D, names } = K, calm = D.calm, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), $ = s => K.root.querySelector(s);
const at = n => (n - 1) * GAP + 130, path = u => 78 * Math.sin(u * 2 * Math.PI / 780) + 24 * Math.sin(u * 2 * Math.PI / 520 + 1), world = n => Math.floor((n - 1) / LEG) % 4, spot = n => (n - 1) % LEG;
const FOG = [[.17, .03, .08], [.26, .08, .13], [.06, .04, .17], [.20, .02, .07]], TINT = ['#ff8f9c', '#ffb4a6', '#a9c8ff', '#ff6b78'], css = c => `rgb(${c.map(v => Math.round(v * 255)).join()})`;
const cvs = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

// ---------- Tela ----------
K.root.innerHTML = '<canvas class="tm-g" aria-hidden="true"></canvas><canvas class="tm-o" aria-hidden="true"></canvas><div class="tm-b" aria-hidden="true"></div>';
let GC = $('.tm-g'), gl = null, prog, U_ = {}, tex = {}, flat = null; const OC = $('.tm-o'), O = OC.getContext('2d'), DOG = $('.tm-b');
let W = 0, H = 0, Z = 1, vh = 0, mid = 0, foot = 0, dpr = 1, y0 = 0, base = 0, slip = 0, free = false; // free = a pessoa arrastou o mapa no meio da caminhada; slip = ajuste de altura que ainda falta deslizar
// Z = zoom da tela; vh = altura em passos; y0 e mid = onde a Boneca fica na tela
let gq = 0, lag = 0, pace = 16, slow = 0, full = false; const SOFT = [1, .7, .5]; // se o celular não acompanha, só o chão perde nitidez, um degrau por vez; letras, órgãos e Boneca ficam como estão. Se nem assim acelera (celular preso em 30 quadros por segundo), volta ao nítido e fica
let on = false, mode = 'mapa', raf = 0, last = 0, lastD = 0, tm = 0, pos = 130, cam = 130, goal = null, trip = null, parts = [], arrive = {}, still = 0, need = true;
const TURN = LEG * 4; let lap = 0; // o mapa mostra uma volta de cada vez, da largada à chegada
const mine = () => K.far() + 1; // fase da vez
function size() {
  const w = K.root.clientWidth, h = K.root.clientHeight; if (!w || !h) return; const d = Math.min(2, devicePixelRatio || 1); if (w !== W || h !== H || d !== dpr) { W = w; H = h; dpr = d; OC.width = Math.round(w * d); OC.height = Math.round(h * d); grain(); clean(); }
  const wide = W > H * 1.2; Z = wide ? clamp(H / 560, .55, 1.35) : clamp(W / 390, .8, 1.35); vh = H / Z; mid = (wide && mode !== 'jogo' ? .27 : .5) * W / Z; base = mode === 'jogo' ? vh * .60 : wide ? vh * .84 : (H - foot) / Z * .70; y0 = base + slip; need = true; // deitado, o cartão fica do lado direito
}
const grain = () => { const k = dpr * (gl ? SOFT[gq] : 1); GC.width = Math.round(W * k); GC.height = Math.round(H * k); };
const s_ = u => F / Math.max(260, F + u - cam), camX = () => path(cam) * .55, yOf = s => y0 - HT + HT * s;
const P = (u, x) => { const s = s_(u); return { s, x: mid + (x - camX()) * s, y: yOf(s) }; };
const uAt = y => { const s = Math.max(.2, (y - y0 + HT) / HT); return F / s - F + cam; };

// ---------- Chão ----------
const VS = '#version 300 es\nin vec2 a;out vec2 p;void main(){p=a*.5+.5;gl_Position=vec4(a,0.,1.);}';
const FS = `#version 300 es
precision highp float;in vec2 p;out vec4 o;uniform vec2 R;uniform float cam,cx,mx,y0,t,dim;uniform ivec2 w;uniform vec3 fa,fb;uniform float sk,hl;uniform bool two;uniform sampler2D A,B;
const float L=${LEN}.,V=${OV}.,W=${WID}.,F=${F}.,H=${HT}.;
float path(float u){return 78.*sin(u*6.2831853/780.)+24.*sin(u*6.2831853/520.+1.);}
vec2 uv(float x,float u){return vec2(x/W+.5,(L-u)/(L+V));}
vec4 tx(int k,float x,float u){vec2 q=uv(x,u);return k==0?texture(A,q):texture(B,q);}
vec4 ground(int k,int th,float x,float u){
  float a=x-path(u),e=abs(a);
  if(th==1){float r=1.+.085*sin(u*.034-t*2.6)*(1.-smoothstep(56.,96.,e));x=path(u)+a/r;}
  vec4 c=tx(k,x,u);
  if(th==3&&e<62.){float m=1.-smoothstep(46.,56.,e),sp=95.,p1=fract(t*.45),p2=fract(t*.45+.5);
    float u1=clamp(u-(p1-.5)*sp,-150.,1480.),u2=clamp(u-(p2-.5)*sp,-150.,1480.);
    vec4 f=mix(tx(k,path(u1)+a,u1),tx(k,path(u2)+a,u2),abs(p1-.5)*2.);c.rgb=mix(c.rgb,f.rgb,m);}
  if(th==1)c.rgb*=mix(vec3(1.06,1.04,1.02),vec3(.74,.62,.64),smoothstep(50.,66.,abs(x-path(u))));
  if(th==0){float w1=pow(max(0.,sin(u*.0135-t*3.93)),10.);c.rgb*=1.+.55*w1*(1.-smoothstep(38.,56.,e));}
  if(th==2){float w1=pow(max(0.,sin(u*.006-t*.9+x*.004)),24.);c.rgb*=1.+.5*w1;}
  return c;}
void main(){
  float y=R.y*(1.-p.y),s=max((y-y0+H)/H,.12),d=F/s,u=cam+d-F,x=(p.x*R.x-mx)/s+cx; vec3 c;
  float al=1.;c=ground(0,w.x,x,min(u,L)).rgb;if(two){al=1.-smoothstep(L-150.,L-3.,u);c=mix(ground(1,w.y,x,u-L).rgb,c,al);}
  vec3 fg=mix(fb,fa,al);
  if(sk>0.){float w1=sin(x*.021+sin(u*.013)*2.1)*sin(u*.017+sin(x*.011)*1.7+t*.12),q=smoothstep(hl-40.,hl+190.,u)*sk;c=mix(c,vec3(dot(c,vec3(.36,.42,.22)))*mix(vec3(.78,.92,.42),vec3(.62,.40,.86),smoothstep(-.35,.45,w1))*1.35,q*(.50+.28*abs(w1)));fg=mix(fg,vec3(.10,.13,.07),q*.8);}float r=length(vec2(x-path(cam),(u-cam)*.8));
  c*=mix(.66,1.12,exp(-r*r/150000.));float fog=smoothstep(480.,1130.,u-cam);c=mix(c,fg,fog*.92);
  float ed=smoothstep(.62,1.,abs(p.x-.5)*2.);c*=1.-.42*ed;c*=1.-.25*smoothstep(.75,1.,1.-p.y);c=mix(c,fg*.8,dim);o=vec4(c,1.);}`;
let MAX = 2048, ANI = null;
function setup() {
  gl = GC.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'low-power' }); if (!gl) return false;
  const sh = (t, s) => { const q = gl.createShader(t); gl.shaderSource(q, s); gl.compileShader(q); return q; }; prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { gl = null; return false; } gl.useProgram(prog); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); const a = gl.getAttribLocation(prog, 'a'); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
  for (const k of ['R', 'cam', 'cx', 'mx', 'y0', 't', 'dim', 'w', 'fa', 'fb', 'sk', 'hl', 'two', 'A', 'B']) U_[k] = gl.getUniformLocation(prog, k); MAX = gl.getParameter(gl.MAX_TEXTURE_SIZE); ANI = gl.getExtension('EXT_texture_filter_anisotropic'); if (ANI) ANI.n = Math.min(4, gl.getParameter(ANI.MAX_TEXTURE_MAX_ANISOTROPY_EXT));
  tex.none = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex.none); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([70, 24, 44, 255])); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); return true;
}
// Sem WebGL (ou se o aparelho desistir dele no meio): outro canvas, com o chão em faixas
function plain() { gl = null; tex = {}; up = null; const c = cvs(GC.width, GC.height); c.className = 'tm-g'; GC.replaceWith(c); GC = c; flat = c.getContext('2d'); need = true; }
let up = null; // fundo que está subindo para a placa de vídeo
if (!setup()) plain(); else GC.addEventListener('webglcontextlost', () => { plain(); wake(); });
// As imagens abrem fora da linha principal, para a caminhada não travar quando um tema novo aparece. Devolve { ok, b = imagem aberta, w, h }
const IMG = {}, ready = i => i.ok;
async function bitmap(src) {
  if (window.createImageBitmap) try { const r = await fetch(src); if (r.ok) return await createImageBitmap(await r.blob()); } catch { /* sem fetch aqui: vai pela imagem comum */ }
  const i = new Image(); i.src = src; if (i.decode) await i.decode(); else await new Promise((ok, no) => { i.onload = ok; i.onerror = no; }); return i;
}
function load(src) {
  if (IMG[src]) return IMG[src]; const e = IMG[src] = { ok: false };
  bitmap(src).then(b => { e.b = b; e.w = b.naturalWidth || b.width; e.h = b.naturalHeight || b.height; e.ok = true; need = true; wake(); }, () => { setTimeout(() => { delete IMG[src]; wake(); }, 4000); }); return e;
}
// Fundo do tema w. A imagem é grande (19 MB aberta): sobe em fatias, uma por quadro, em vez de tudo de uma vez
const SLICE = 256;
function texture(w) {
  if (tex[w]) return tex[w]; const src = `trinca-chao${w}.webp`, i = load(src); if (!ready(i)) return tex.none; if (up && up.w !== w) return tex.none;
  if (!up) { let b = i.b, W_ = i.w, H_ = i.h; if (H_ > MAX) { W_ = Math.round(W_ * MAX / H_); H_ = MAX; b = cvs(W_, H_); b.getContext('2d').drawImage(i.b, 0, 0, W_, H_); } up = { w, b, W: W_, H: H_, y: 0, t: gl.createTexture() }; gl.bindTexture(gl.TEXTURE_2D, up.t); gl.texStorage2D(gl.TEXTURE_2D, Math.floor(Math.log2(Math.max(W_, H_))) + 1, gl.RGBA8, W_, H_); }
  const q = up, h = Math.min(SLICE, q.H - q.y); need = true; gl.bindTexture(gl.TEXTURE_2D, q.t);
  if (h > 0) { gl.pixelStorei(gl.UNPACK_SKIP_ROWS, q.y); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, q.y, q.W, h, gl.RGBA, gl.UNSIGNED_BYTE, q.b); gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0); q.y += h; return tex.none; }
  gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.MIRRORED_REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); if (ANI) gl.texParameterf(gl.TEXTURE_2D, ANI.TEXTURE_MAX_ANISOTROPY_EXT, ANI.n);
  up = null; if (i.b.close) i.b.close(); delete IMG[src]; return (tex[w] = q.t);
}
// Busca o tema vizinho antes de ele aparecer
function ahead() { if (mode === 'jogo') return; for (const c of [cam, cam - 700, cam + 1400]) { const w = Math.floor(Math.max(0, c) / LEN) % 4; load(`trinca-marcos${w}.webp`); if (gl && !tex[w] && (!up || up.w === w)) { texture(w); return; } } }
function ground() { try { paint(); } catch (e) { if (!gl) throw e; plain(); paint(); } }
function paint() {
  const low = uAt(vh), r = Math.max(0, Math.floor(low / LEN)), a = r % 4, b = (r + 1) % 4, base = r * LEN;
  if (gl) {
    gl.viewport(0, 0, GC.width, GC.height); gl.activeTexture(gl.TEXTURE0); const ta = texture(a); ahead(); gl.bindTexture(gl.TEXTURE_2D, ta); gl.activeTexture(gl.TEXTURE1); const tb = uAt(0) > base + LEN - OV ? texture(b) : tex[b] || ta; gl.bindTexture(gl.TEXTURE_2D, tb); gl.uniform1i(U_.two, uAt(0) - base > LEN - 150 ? 1 : 0); gl.uniform1i(U_.A, 0); gl.uniform1i(U_.B, 1);
    gl.uniform2f(U_.R, W / Z, vh); gl.uniform1f(U_.cam, cam - base); gl.uniform1f(U_.cx, camX()); gl.uniform1f(U_.mx, mid); gl.uniform1f(U_.y0, y0); gl.uniform1f(U_.t, calm() ? 0 : tm % 4000); gl.uniform1f(U_.dim, mode === 'jogo' ? .30 : 0); gl.uniform2i(U_.w, a, b); gl.uniform1f(U_.sk, lap % 2 ? 1 : 0); gl.uniform1f(U_.hl, at(mine()) - base); gl.uniform3fv(U_.fa, FOG[a]); gl.uniform3fv(U_.fb, FOG[b]); gl.drawArrays(gl.TRIANGLES, 0, 3); return;
  }
  const x = flat, k = dpr * Z; x.setTransform(1, 0, 0, 1, 0, 0); x.fillStyle = css(FOG[a]); x.fillRect(0, 0, GC.width, GC.height); x.setTransform(k, 0, 0, k, 0, 0); const st = 2 / Z;
  for (const [i, bs] of [[load(`trinca-chao${b}.webp`), base + LEN], [load(`trinca-chao${a}.webp`), base]]) { if (!ready(i)) continue; const q = i.h / (LEN + OV); for (let y = 0; y < vh; y += st) { const s = (y - y0 + HT) / HT, u1 = uAt(y) - bs, u2 = uAt(y + st) - bs; if (s < .1 || u1 > LEN || u2 < -OV) continue; const w = WID * s, l = mid + (-WID / 2 - camX()) * s, row = () => x.drawImage(i.b, 0, (LEN - u1) * q, i.w, Math.max(.5, (u1 - u2) * q), l, y, w, st + .4);
    for (let j = Math.floor(-l / w); l + j * w < W / Z; j++) { if (j % 2) x.setTransform(-k, 0, 0, k, (2 * l + (j + 1) * w) * k, 0); else x.setTransform(k, 0, 0, k, j * w * k, 0); row(); } x.setTransform(k, 0, 0, k, 0, 0); } } // tela larga: espelha o chão dos lados, como no WebGL
  const g = x.createLinearGradient(0, 0, 0, vh); g.addColorStop(0, css(FOG[a])); g.addColorStop(.35, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, W / Z, vh); if (lap % 2) { x.fillStyle = 'rgba(70,96,30,.34)'; x.fillRect(0, 0, W / Z, P(at(mine()) + 60, 0).y); } if (mode === 'jogo') { x.fillStyle = 'rgba(20,4,30,.3)'; x.fillRect(0, 0, W / Z, vh); }
}

// ---------- Paradas e órgãos ----------
const cut = {}; // órgão pronto; dark = a versão apagada, das fases que ainda não abriram
function germ(g, dark) {
  const id = 'g' + g + (dark ? 'd' : ''); if (cut[id]) return cut[id]; const i = load('trinca-germes.webp'); if (!ready(i)) return null; const z = i.h, c = cvs(z, z), x = c.getContext('2d'); x.drawImage(i.b, g * z, 0, z, z, 0, 0, z, z); if (dark) { x.globalCompositeOperation = 'source-atop'; x.fillStyle = 'rgba(26,12,48,.62)'; x.fillRect(0, 0, z, z); } return (cut[id] = c);
}
function organ(w, k, dark) {
  const id = w + '.' + k + (dark ? 'd' : ''); if (cut[id]) return cut[id]; const i = load(`trinca-marcos${w}.webp`); if (!ready(i)) return null; const z = i.w / 3, c = cvs(z, z), x = c.getContext('2d'); x.drawImage(i.b, k % 3 * z, Math.floor(k / 3) * z, z, z, 0, 0, z, z);
  if (dark) { x.globalCompositeOperation = 'source-atop'; x.fillStyle = 'rgba(26,12,48,.74)'; x.fillRect(0, 0, z, z); } return (cut[id] = c);
}
const star5 = (x, X, Y, r, c) => { x.beginPath(); for (let i = 0; i < 10; i++) { const a = -1.571 + i * .6283, q = i % 2 ? r * .47 : r; x.lineTo(X + Math.cos(a) * q, Y + Math.sin(a) * q); } x.closePath(); x.lineJoin = 'round'; x.lineWidth = r * .55; x.strokeStyle = '#5a2b00'; x.stroke(); x.fillStyle = c; x.fill(); };
// Letras, estrelas e luz prontas em imagem. Escrever em tamanhos que mudam a cada quadro era o que mais pesava na caminhada: o navegador refazia cada letra
let READY = {}; const clean = () => { READY = {}; }, NEAR = 1.3; // NEAR = maior aumento, perto da tela
function made(id, w, h, draw) { let c = READY[id]; if (c) return c; const z = dpr * Z * NEAR; c = cvs(Math.ceil(w * z), Math.ceil(h * z)); const x = c.getContext('2d'); x.scale(z, z); x.translate(w / 2, h / 2); x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round'; draw(x); c.w = w; c.h = h; return (READY[id] = c); }
const wide = (t, font) => { O.font = font; return O.measureText(t).width; }, stamp = (c, x, y, k = 1) => O.drawImage(c, x - c.w * k / 2, y - c.h * k / 2, c.w * k, c.h * k);
const number = (n, ink) => made('n' + n + ink, 66, 40, x => { x.font = `700 27px ${K.font()}`; x.fillStyle = ink; x.fillText(n, 0, 0); });
const plate = (t, shut) => READY['p' + shut + t] || (() => { const w = wide(t, `600 15px ${K.font()}`) + 19.5; return made('p' + shut + t, w + 4, 28, x => { x.font = `600 15px ${K.font()}`; x.fillStyle = shut ? 'rgba(40,26,66,.88)' : 'rgba(255,255,255,.95)'; x.beginPath(); x.roundRect(-w / 2, -12, w, 24, 12); x.fill(); x.fillStyle = shut ? '#cfc6e4' : '#3a1446'; x.fillText(t, 0, .9); }); })();
const star = (X, Y, r, c) => stamp(made('s' + c, 34, 34, x => star5(x, 0, 0, 12, c)), X, Y, r / 12);
const halo = () => made('h', 100, 100, x => { const g = x.createRadialGradient(0, 0, 0, 0, 0, 50); g.addColorStop(0, 'rgba(255,240,220,.34)'); g.addColorStop(1, 'rgba(255,240,220,0)'); x.fillStyle = g; x.fillRect(-50, -50, 100, 100); });
if (document.fonts && document.fonts.addEventListener) document.fonts.addEventListener('loadingdone', () => { clean(); need = true; wake(); }); // a letra do jogo pode chegar depois
const side = n => (path(at(n)) > 0 ? -1 : 1); // o órgão fica do lado oposto da curva
function node(n) {
  const u = at(n), p = P(u, path(u)), k = p.s, st = K.stars(n), now = n === mine(), shut = n > K.top(), pop = arrive[n] ? clamp((tm - arrive[n]) / .5, 0, 1) : 1, b = 1 + (now && !calm() ? .05 * Math.sin(tm * 4.2) : 0) + (pop < 1 ? .45 * Math.sin(pop * Math.PI) : 0), rx = 33 * k * b, ry = rx * TILT * k, h = 10 * k; if (p.y < -40 || p.y > vh + 60) return;
  const [c1, c2, c3] = shut ? ['#7d7396', '#4d4467', '#241b3a'] : now ? ['#ff9fd0', '#ee1d86', '#7c0a4a'] : ['#fff0a6', '#ffb71b', '#96560a'], el = (y, a, r, f) => { O.fillStyle = f; O.beginPath(); O.ellipse(p.x, y, a, r, 0, 0, 7); O.fill(); };
  if (now && !calm()) { const q = tm * .7 % 1; O.globalAlpha = (1 - q) * .8; O.strokeStyle = '#ffd3ea'; O.lineWidth = 4 * k; O.beginPath(); O.ellipse(p.x, p.y, rx * (1 + q * .9), ry * (1 + q * .9), 0, 0, 7); O.stroke(); O.globalAlpha = 1; }
  el(p.y + h + 5 * k, rx * 1.16, ry * 1.12, 'rgba(12,2,24,.42)'); el(p.y + h, rx, ry, c3); O.fillStyle = c3; O.fillRect(p.x - rx, p.y, rx * 2, h); const g = O.createLinearGradient(0, p.y - ry, 0, p.y + ry); g.addColorStop(0, c1); g.addColorStop(1, c2); el(p.y, rx, ry, g); O.strokeStyle = 'rgba(255,255,255,.75)'; O.lineWidth = 2.2 * k; O.beginPath(); O.ellipse(p.x, p.y, rx * .84, ry * .82, 0, 0, 7); O.stroke();
  O.save(); O.translate(p.x, p.y); O.scale(1, .5 + TILT * k * .5);
  if (shut) { O.strokeStyle = '#d9d2ea'; O.fillStyle = '#d9d2ea'; O.lineWidth = 3.4 * k; O.beginPath(); O.arc(0, -4 * k, 6 * k, Math.PI, 0); O.stroke(); O.beginPath(); O.roundRect(-9 * k, -4 * k, 18 * k, 14 * k, 3 * k); O.fill(); }
  else stamp(number((n - 1) % TURN + 1, now ? '#fff' : '#6b3500'), 0, 1.5 * k, k); O.restore();
  if (st) for (let i = 0; i < 3; i++) { const z = 7.6 * k * (i === 1 ? 1.15 : 1) * (pop < 1 ? pop * 1.5 : 1); star(p.x + (i - 1) * 19 * k, p.y + ry + h + (i === 1 ? 9 : 5) * k, z, i < st ? '#ffd735' : '#6d5a86'); }
}
function mark(n) {
  const w = world(n), k = spot(n), u = at(n) + 34, sd = side(n), p = P(u, path(u) + sd * 134), s = p.s, shut = n > K.top(), i = organ(w, k, shut), pop = arrive[n] ? clamp((tm - arrive[n]) / .7, 0, 1) : 1; if (p.y < -30 || p.y > vh + 150 * s) return;
  let a = 1, b = 1, lift = 0; if (!calm() && !shut) { const t = tm + n * .7; if (w === 0 && k === 3) { const q = tm % .8 / .8; a = b = 1 + .09 * Math.exp(-(((q - .08) / .06) ** 2)) + .05 * Math.exp(-(((q - .42) / .06) ** 2)); } else if (w === 0 && k === 2) { a = 1 + .045 * Math.sin(t * 1.5); b = 1 + .025 * Math.sin(t * 1.5); } else if (w === 1) { a = 1 + .025 * Math.sin(t * 2.4); b = 1 - .025 * Math.sin(t * 2.4); } else lift = 3 + 3 * Math.sin(t * 1.8); }
  if (pop < 1) { const q = 1 + .35 * Math.sin(pop * 9.4) * (1 - pop); a *= q; b *= 2 - q; }
  const z = 146 * s; O.fillStyle = 'rgba(10,2,22,.40)'; O.beginPath(); O.ellipse(p.x + 5 * s, p.y, z * .40 * (1 - lift * .012), z * .12, 0, 0, 7); O.fill();
  if (!shut) stamp(halo(), p.x, p.y - z * .5, z * .0144);
  if (i) O.drawImage(i, p.x - z * a / 2, p.y - z * b * .97 - lift * s, z * a, z * b);
  if (K.ill(n) && (shut || !K.stars(n))) germs(n, p, s, shut);
  if (mode === 'jogo') return; const t = shut || !K.stars(n) ? K.name(n) : names[w][k], fs = Math.max(11.5, 15 * s), k_ = fs / 15, c = plate(t, shut), tw = (c.w - 4) * k_; stamp(c, clamp(p.x, tw / 2 + 5, W / Z - tw / 2 - 5), p.y + 12 * s, k_);
}
// Volta das doenças: o causador ronda o lugar até a fase ser vencida
function germs(n, p, s, shut) {
  const i = germ(K.ill(n).g, shut); if (!i) return; for (const [a, b, z, v] of [[-52, 96, 62, 0], [50, 58, 50, 2.1], [30, 128, 38, 4.2]]) { const t = calm() ? v : tm * .9 + v, X = p.x + (a + 9 * Math.sin(t * 1.3)) * s, Y = p.y - (b + 8 * Math.sin(t * 1.9)) * s, r = z * s; O.save(); O.translate(X, Y); O.rotate(.35 * Math.sin(t * .7)); O.drawImage(i, -r / 2, -r / 2, r, r); O.restore(); }
}
// Nome do tema pintado no chão, na entrada de cada região
function title(r) { const u = r * LEN + 52, p = P(u, path(u)), s = p.s; if (p.y > vh + 40) return; const t = K.themes[r % 4], l = r % 4 || r < 4 ? '' : `Volta ${r / 4 + 1}`, F1 = `700 46px ${K.font()}`;
  const c = READY['t' + r] || made('t' + r, wide(t, F1) + 24, 160, x => { x.font = F1; x.lineWidth = 11; x.strokeStyle = 'rgba(30,6,44,.72)'; x.strokeText(t, 0, 0); x.fillStyle = '#fff'; x.fillText(t, 0, 0); if (l) { x.font = `700 34px ${K.font()}`; x.strokeText(l, 0, 44); x.fillStyle = '#ffd735'; x.fillText(l, 0, 44); } });
  O.save(); O.translate(p.x, p.y); O.scale(s, s * s * TILT); stamp(c, 0, 0); O.restore(); }
// Fim do caminho: um portal de chegada depois da última fase da volta, com o prêmio embaixo até a pessoa ganhar. O que vem depois some na luz
function gate() {
  const n = (lap + 1) * TURN, u = at(n) + 222, x0 = path(u), p = P(u, x0), s = p.s, w = 128 * s, h = 190 * s, py = p.y, hw = w + 24 * s; p.x = hw * 2 > W / Z ? mid : clamp(p.x, hw, W / Z - hw); if (py < -30 || py > vh + 240 * s) return; const got = K.got(n);
  const lg = O.createLinearGradient(0, py - 330 * s, 0, py + 26 * s); lg.addColorStop(0, 'rgba(255,214,120,0)'); lg.addColorStop(.35, 'rgba(255,226,150,.75)'); lg.addColorStop(.7, 'rgba(255,246,214,.92)'); lg.addColorStop(.88, 'rgba(255,240,190,.45)'); lg.addColorStop(1, 'rgba(255,240,190,0)'); O.fillStyle = lg; O.fillRect(0, py - 330 * s, W / Z, 356 * s);
  if (!calm()) { O.save(); O.translate(p.x, py - h * .55); O.rotate(tm * .12); O.fillStyle = 'rgba(255,255,255,.35)'; for (let i = 0; i < 12; i++) { O.rotate(.5236); O.beginPath(); O.moveTo(0, 0); O.lineTo(-20 * s, -210 * s); O.lineTo(20 * s, -210 * s); O.fill(); } O.restore(); }
  for (const d of [-1, 1]) { const X = p.x + d * w; O.fillStyle = 'rgba(10,2,22,.35)'; O.beginPath(); O.ellipse(X, py, 30 * s, 9 * s, 0, 0, 7); O.fill(); const g = O.createLinearGradient(X - 13 * s, 0, X + 13 * s, 0); g.addColorStop(0, '#ff9fd0'); g.addColorStop(.4, '#ee1d86'); g.addColorStop(1, '#8d0b55'); O.fillStyle = g; O.beginPath(); O.roundRect(X - 13 * s, py - h, 26 * s, h, 9 * s); O.fill(); O.fillStyle = 'rgba(255,255,255,.85)'; for (let k = 0; k < 4; k++) { O.beginPath(); O.moveTo(X - 13 * s, py - (18 + k * 44) * s); O.lineTo(X + 13 * s, py - (32 + k * 44) * s); O.lineTo(X + 13 * s, py - (48 + k * 44) * s); O.lineTo(X - 13 * s, py - (34 + k * 44) * s); O.fill(); } O.fillStyle = '#ffd735'; O.beginPath(); O.arc(X, py - h - 8 * s, 17 * s, 0, 7); O.fill(); O.strokeStyle = '#96560a'; O.lineWidth = 3 * s; O.stroke(); }
  const by = py - h - 6 * s, bh = 62 * s, q = 15.5 * s; O.fillStyle = '#fff'; O.strokeStyle = '#4a1240'; O.lineWidth = 4 * s; O.beginPath(); O.roundRect(p.x - w - 4 * s, by, w * 2 + 8 * s, bh, 12 * s); O.fill(); O.stroke(); O.save(); O.clip(); O.fillStyle = '#2a1440'; for (let r = 0; r < 4; r++) for (let c = 0; c < 18; c++) if ((r + c) % 2 && (r === 0 || r === 3)) O.fillRect(p.x - w - 4 * s + c * q, by + r * q, q, q); O.restore();
  stamp(made('fim', 210, 50, x => { x.font = `700 32px ${K.font()}`; x.fillStyle = '#e8157f'; x.lineWidth = 7; x.strokeStyle = '#fff'; x.strokeText('CHEGADA', 0, 0); x.fillText('CHEGADA', 0, 0); }), p.x, by + bh * .53, s);
  if (got) return; const z = 112 * s, X = p.x + side(n) * 58 * s, b = calm() ? 0 : Math.abs(Math.sin(tm * 2.6)) * 9 * s; O.fillStyle = 'rgba(10,2,22,.35)'; O.beginPath(); O.ellipse(X, py + 6 * s, z * .36, z * .1, 0, 0, 7); O.fill(); K.gift(O, X - z / 2, py + 6 * s - z * .93 - b, z);
}
function over() {
  O.setTransform(dpr * Z, 0, 0, dpr * Z, 0, 0); O.clearRect(0, 0, W / Z, vh); const lo = Math.max(lap * TURN + 1, Math.floor((uAt(vh + 150) - 130) / GAP) + 1), hi = Math.min((lap + 1) * TURN, Math.floor((uAt(0) - 130) / GAP) + 1); if (mode !== 'jogo') gate();
  for (let n = hi; n >= lo; n--) { const u = at(n), a = mode === 'jogo' ? 1 : clamp((yOf(s_(u)) - 66 / Z) / 60, 0, 1); if (!a) continue; O.globalAlpha = a; mark(n); if (mode === 'jogo') continue; node(n); }
  if (mode !== 'jogo') for (let n = hi; n >= lo; n--) if (spot(n) === 0) { O.globalAlpha = clamp((yOf(s_(at(n) - 78)) - 66 / Z) / 60, 0, 1); title(Math.floor((n - 1) / LEG)); } O.globalAlpha = 1; // por cima dos órgãos, para ler inteiro
  parts = parts.filter(p => tm < p.t0 + p.d); for (const p of parts) { const q = (tm - p.t0) / p.d; if (q < 0) continue; const g = P(p.u, p.x), s = g.s, X = g.x + p.vx * q * s, Y = g.y - (p.h + p.vy * q - p.g * q * q) * s; O.globalAlpha = p.k === 'ring' ? 1 - q : Math.min(1, (1 - q) * 2); if (p.k === 'star') star(X, Y, p.r * s, p.c); else if (p.k === 'ring') { O.strokeStyle = p.c; O.lineWidth = 7 * s * (1 - q); O.beginPath(); O.ellipse(X, Y, p.r * s * q, p.r * s * s * TILT * q, 0, 0, 7); O.stroke(); } else { O.fillStyle = p.c; O.beginPath(); O.arc(X, Y, p.r * s * (p.k === 'dust' ? .5 + q : 1), 0, 7); O.fill(); } } O.globalAlpha = 1;
}
const spark = (o, d = 0) => { if (!calm()) parts.push({ t0: tm + d, u: pos, x: path(pos), vx: 0, vy: 0, g: 0, h: 0, r: 5, d: .5, c: '#fff', k: 'dot', ...o }); };
function burst(n, u = at(n), x = path(u), h = 10) { for (let i = 0; i < 26; i++) { const a = Math.random() * 6.3, v = 50 + Math.random() * 110; spark({ u, x, h, k: i % 3 ? 'dot' : 'star', vx: Math.cos(a) * v, vy: 90 + Math.random() * 150, g: 190, r: 4 + Math.random() * 5, d: .8 + Math.random() * .5, c: ['#ffd735', '#fff', TINT[world(n)], '#ff5fa9'][i % 4] }); } spark({ u, x, k: 'ring', r: 120, d: .6, c: '#fff' }); }

// ---------- Boneca ----------
// Duas: de frente, quando para ou volta, e de costas, quando avança. Ao virar, a troca acontece no meio do giro
let dolls = null, back = false, turn = 0, lean = 0;
function dress() { if (dolls) return; const w = K.wear(); DOG.innerHTML = D.dance('hello', '', false, w) + D.dance('walk', '', true, w); dolls = [...DOG.children].map(e => D.doll(e, w)); dolls[back ? 0 : 1].svg.style.display = 'none'; }
const say = m => { dress(); dolls[0].go(m); };
let side_ = false; // para que lado ela deve ficar
function face(b) { side_ = b; if (b !== back && turn <= 0) turn = 1; }
function dog(dt, sp) {
  dress(); if (turn > 0) { const q = turn; turn = Math.max(0, turn - dt * (calm() ? 99 : 5.5)); if (q > .5 && turn <= .5 && back !== side_) { back = side_; dolls[0].svg.style.display = back ? 'none' : ''; dolls[1].svg.style.display = back ? '' : 'none'; } }
  else if (back !== side_) turn = 1; const p = P(pos, path(pos)), s = p.s * Z, d = dolls[back ? 1 : 0], sl = (path(pos + 6) - path(pos - 6)) / 12, to = sp ? clamp(sl * (back ? 13 : -13), -9, 9) : 0; lean += (to - lean) * ease(dt, 8); d.step(sp ? dt * clamp(sp / 235, .4, 1.9) : dt); // o passo acompanha a velocidade, para o pé não escorregar
  const f = Math.max(.06, Math.abs(1 - 2 * turn)); DOG.style.transform = `translate(${(p.x * Z).toFixed(2)}px,${((p.y - 3 * p.s) * Z).toFixed(2)}px) scale(${(s * f).toFixed(4)},${s.toFixed(4)}) rotate(${lean.toFixed(2)}deg)`; DOG.style.visibility = p.y < -10 || p.s < .5 ? 'hidden' : '';
}

// ---------- Caminhada ----------
// Vai da parada atual até a fase n, para a frente ou para trás. Um toque no meio do caminho só muda o destino, sem parar.
// Devolve true se chegou (false = outro toque tomou o lugar)
let v = 0;
function walk(n) {
  const old = trip, to = at(n); trip = null; if (old) old.ok(false); goal = null; free = !!(drag && drag.mv); if (Math.abs(to - pos) < 1 && Math.abs(v) < 5) { face(false); if (!free) goal = to; wake(); return Promise.resolve(true); } if (calm()) { pos = cam = to; v = 0; need = true; wake(); return Promise.resolve(true); }
  const b = to > pos; if (b !== back || !old) { face(b); if (b) dolls && dolls[1].go('walk'); else say('walk'); } return new Promise(ok => { trip = { to, ok }; wake(); });
}
let foot_ = 0, trail = 0;
function stride(dt) {
  if (!trip) return 0; const q = trip, d = q.to - pos, l = Math.abs(d), dir = Math.sign(d), max = 235 + Math.max(0, l - 300) * .55, want = turn > .5 ? 0 : dir * Math.min(max, Math.sqrt(2 * 520 * l) + 12); v += clamp(want - v, -1100 * dt, 1100 * dt); const was = pos; pos += v * dt;
  trail += Math.abs(pos - was); if (trail > 67) { trail -= 67; foot_++; K.step(world(Math.max(1, Math.round((pos - 130) / GAP) + 1)), foot_); for (let i = 0; i < 3; i++) spark({ x: path(pos) + (foot_ % 2 ? 13 : -13), vx: (Math.random() - .5) * 34, vy: 10 + Math.random() * 14, g: 8, r: 4 + Math.random() * 3, k: 'dust', d: .45, c: TINT[Math.floor(Math.max(0, pos) / LEN) % 4] }); }
  if ((q.to - pos) * dir <= .6 && dir * v > 0) { pos = q.to; const sp = Math.abs(v); v = 0; trip = null; if (back) face(false); if (!free) goal = q.to; spark({ k: 'ring', r: 70, d: .4, c: '#fff' }); q.ok(true); return sp * .5; } return Math.abs(v);
}

// ---------- Relógio ----------
const ease = (dt, k) => 1 - Math.exp(-dt * k); // a mesma suavidade em tela de 60 ou de 120 quadros por segundo
const wake = () => { if (!raf && on) { last = lastD = 0; raf = requestAnimationFrame(frame); } };
function frame(now) {
  raf = 0; if (!on || !K.cur()) return; if (!W || K.root.clientHeight !== H || K.root.clientWidth !== W) size(); if (!W) return;
  if (mode === 'jogo') { if (need || cam !== goal) { const dt = last ? Math.min(.04, (now - last) / 1000) : .016; last = now; tm += dt; cam += (goal - cam) * ease(dt, 5); if (Math.abs(goal - cam) < .5 || calm()) cam = goal; need = false; ground(); over(); if (cam !== goal || need) raf = requestAnimationFrame(frame); } return; } // na partida o fundo fica parado, para poupar a bateria
  const act = trip || drag || Math.abs(vel) > 4 || goal != null || parts.length || turn > 0 || slip; const live = () => { const d = lastD ? Math.min(.05, (now - lastD) / 1000) : .016; lastD = now; return d; };
  if (!act && last && now - last < 30) { if (!calm() && now - lastD > 12) dog(live(), 0); raf = requestAnimationFrame(frame); return; } // parada, só ela mexe em todos os quadros; o cenário, pela metade
  if (act && last && gl && !full) {
    const ms = Math.min(100, now - last); pace += (ms - pace) * .1; lag = ms > 25 ? lag + 1 : Math.max(0, lag - .5);
    if (lag > 20) { lag = 0; if (!gq) slow = pace; if (gq < SOFT.length - 1) gq++; else { full = true; if (pace > slow * .85) gq = 0; } grain(); }
  }
  const dt = last ? Math.min(.05, (now - last) / 1000) : .016; last = now; tm += dt; const sp = stride(dt); if (slip) { slip *= Math.exp(-dt * 9); if (Math.abs(slip) < .4) slip = 0; y0 = base + slip; need = true; }
  if ((trip || sp) && !free && !(drag && drag.mv)) { cam += (pos - cam) * ease(dt, 7); vel = 0; } else if (goal != null && !(drag && drag.mv)) { cam += (goal - cam) * ease(dt, 6); if (Math.abs(goal - cam) < 1) { cam = goal; goal = null; } } else if (!drag && Math.abs(vel) > 4) { cam += vel * dt; vel *= Math.exp(-dt * 3.2); }
  cam = clamp(cam, at(lap * TURN + 1) - 40, top()); ground(); over(); dog(live(), sp); K.seen(clamp(Math.round((cam - 130) / GAP) + 1, lap * TURN + 1, (lap + 1) * TURN), Math.abs(cam - pos) > 320 || P(pos, 0).y * Z > (W > H * 1.2 ? H : H - foot) + 12); if (!calm() || act || need) { need = false; raf = requestAnimationFrame(frame); }
}
const top = () => Math.min(at(K.top()) + 620, Math.max(at((lap + 1) * TURN) + 130, pos)); // dá para espiar um pouco à frente

// ---------- Toque ----------
let drag = null, vel = 0; const E = K.root;
E.addEventListener('pointerdown', e => { if (mode !== 'mapa') return; if (!e.isPrimary) { if (drag) drag.two = true; return; } drag = { y: e.clientY, x: e.clientX, cam, t: performance.now(), ly: e.clientY, mv: false }; vel = 0; goal = null; wake(); });
addEventListener('pointermove', e => { if (!drag || !e.isPrimary) return; if (!drag.mv) { if (Math.hypot(e.clientY - drag.y, e.clientX - drag.x) < 8) return; drag.mv = true; drag.cam = cam; drag.y = drag.ly = e.clientY; if (trip) free = true; } const dy = e.clientY - drag.y; const n = performance.now(), k = 1.25 / Z; vel = vel * .6 + (e.clientY - drag.ly) * k / Math.max(.008, (n - drag.t) / 1000) * .4; drag.t = n; drag.ly = e.clientY; cam = drag.cam + dy * k; wake(); });
addEventListener('pointerup', e => {
  if (!drag || !e.isPrimary) return; const d = drag; drag = null; if (d.two && !d.mv) return; if (d.mv) { if (performance.now() - d.t > 90) vel = 0; vel = clamp(vel, -2600, 2600); return; } const r = E.getBoundingClientRect(), x = (e.clientX - r.left) / Z, y = (e.clientY - r.top) / Z, me = P(pos, path(pos)), u = uAt(y); let b = null, bd = 1e9;
  spark({ u, x: camX() + (x - mid) / s_(u), k: 'ring', r: 46, d: .45, c: '#fff' }); if (!trip && Math.abs(x - me.x) < 46 * me.s && y > me.y - 118 * me.s && y < me.y + 34 * me.s) { K.tap(api.at()); return; }
  for (let n = Math.max(1, Math.floor((cam - 130) / GAP) - 1); n < (cam - 130) / GAP + 6; n++) { const u = at(n), a = P(u, path(u)), m = P(u + 34, path(u + 34) + side(n) * 134); for (const [q, z] of [[Math.hypot(x - a.x, (y - a.y) * 1.1), Math.max(30, 44 * a.s)], [Math.hypot(x - m.x, y - m.y + 66 * m.s), 66 * m.s]].slice(0, !trip && n === api.at() ? 1 : 2)) if (q < z && q / z < bd) { bd = q / z; b = n; } } // o órgão de onde ela está fica à frente dela: tocar nele avança
  K.tap(b, y < me.y ? 1 : -1); // fora de uma parada: à frente dela avança uma fase, atrás volta uma
});
addEventListener('pointercancel', () => { drag = null; }); new ResizeObserver(() => { size(); wake(); }).observe(E);

const api = { redress() { dolls = null; dress(); wake(); }, LEG, world, spot, walk, burst, say, wake,
  open(n, h) { on = true; mode = 'mapa'; foot = h; lap = Math.floor((n - 1) / TURN); E.dataset.m = 'mapa'; if (trip) trip.ok(false); trip = null; vel = v = 0; goal = null; pos = cam = at(n); side_ = free = false; slip = 0; size(); dress(); if (back) { back = false; dolls[0].svg.style.display = ''; dolls[1].svg.style.display = 'none'; } turn = 0; wake(); },
  // Fundo da partida: o mesmo lugar do mapa, visto de perto
  match(n) { if (trip) trip.ok(false); trip = null; v = slip = 0; mode = 'jogo'; lap = Math.floor((n - 1) / TURN); on = true; E.dataset.m = 'jogo'; goal = at(n) - 20; if (Math.abs(cam - goal) > 900) cam = goal - 260; size(); wake(); },
  pop(n) { arrive[n] = tm; burst(n); }, look(n) { free = false; goal = at(n); wake(); }, foot(h) { if (h !== foot) { const o = y0; foot = h; slip = 0; size(); slip = calm() ? 0 : o - base; y0 = base + slip; wake(); } }, stop() { on = false; drag = null; }, moving: () => !!trip,
  // Parada seguinte para o lado d; andando, conta do destino (mesmo lado) ou de onde ela está (meia-volta)
  next(d, to) { const q = (pos - 130) / GAP + 1, r = Math.round(q), same = to && Math.sign(to - q) === d; return same ? to + d : Math.abs(q - r) < .04 ? r + d : d > 0 ? Math.ceil(q) : Math.floor(q); }, at: () => Math.min(Math.round((pos - 130) / GAP) + 1, (lap + 1) * TURN), st: () => ({ pos, cam, back, v, gl: !!gl, at: P(pos, path(pos)), Z }) };
return api;
};
