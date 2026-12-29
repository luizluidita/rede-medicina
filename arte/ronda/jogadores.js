// Jogadores simulados: medem a dificuldade e procuram travas. Uso: node arte/ronda/jogadores.js URL [partidas] [fase inicial]
const { chromium } = require('playwright');
const joga = async (b, nome, saber, erra, N, ini) => { const p = await b.newPage({ viewport: { width: 360, height: 694 } }); p.on("console", m => console.log(m.text())); p.on('pageerror', e => { console.log('ERRO', e.message); process.exitCode = 1; });
  await p.goto(process.argv[2]); await p.waitForFunction(() => RO.dev.arte);
  console.log(nome, JSON.stringify(await p.evaluate(async ([N, saber, erra, ini]) => {
    const R = RO.dev, G = R.G, W = 14, wrap = x => (x + W) % W, D = [[0, -1], [-1, 0], [0, 1], [1, 0]], fases = [], tempo = [], durFase = []; let trava = 0, ruim = 0; G.manual = true; const T0 = performance.now();
    const certas = new Set(RONDA_DADOS.FASES.flatMap(f => f.q.map(q => q.q + q.a[0])));
    for (let n = 0; n < N && performance.now() - T0 < 50000; n++) { R.novo(ini); let t = 0, last = '', tf = 0, nv = G.nivel;
      while (G.st !== 'over') {
        if (G.nivel !== nv) { durFase.push(t - tf); tf = t; nv = G.nivel; } if (nv > 14) break;
        if (G.st === 'card') { for (let i = 0; i < 50 && (!document.querySelector('.ro-op') || document.querySelector('.ro-op').disabled); i++) await new Promise(r => setTimeout(r)); const o = [...document.querySelectorAll('.ro-op')], q = document.querySelector('#roX h2').textContent, c = x => certas.has(q + x.querySelector('span').textContent); (Math.random() < saber ? o.find(c) : o.find(x => !c(x))).click(); await 0; await 0; document.querySelector('#roX .ro-go').click(); t += 6; continue; }
        const P = G.p, k = P.x + ',' + P.y + P.dx + P.dy + G.st;
        if ((k !== last && P.t > .4) || (!P.dx && !P.dy)) { last = k; const bx = wrap(P.x + P.dx), by = P.y + P.dy, fora = v => v.fora > 0 || v.medo;
          const risco = (x, y, d) => G.v.some(v => !fora(v) && (q => q < 1.3 || q < 3.6 - d * .8)(Math.hypot(v.x + v.dx - x, v.y + v.dy - y))), perto = G.v.some(v => !fora(v) && R.near(v, P) < 4), pega = G.v.filter(v => v.medo && v.fora <= 0);
          const goal = (x, y) => G.livre > 1.5 && pega.length ? pega.some(v => v.x === x && v.y === y) : G.food.has(y * W + x) || (perto && G.vac.has(y * W + x));
          const busca = () => { const q = [[bx, by, null, 0]], s = new Set([by * W + bx]); while (q.length) { const [x, y, f, d] = q.shift(); if (d && goal(x, y)) return f; for (const o of D) { const nx = wrap(x + o[0]), ny = y + o[1], i = ny * W + nx; if (!R.open(x + o[0], ny) || s.has(i) || risco(nx, ny, d)) continue; s.add(i); q.push([nx, ny, f || o, d + 1]); } } };
          let m = Math.random() < erra ? D[Math.floor(Math.random() * 4)] : busca(); if (!m) { const l = D.filter(o => R.open(bx + o[0], by + o[1])), z = o => Math.min(9, ...G.v.filter(v => !fora(v)).map(v => Math.hypot(v.x - bx - o[0], v.y - by - o[1]))); m = l.sort((a, c) => z(c) - z(a))[0]; } G.quer = m; }
        R.step(1 / 60); t += 1 / 60; if (!R.open(P.x, P.y) || G.v.some(v => !R.open(v.x, v.y))) ruim++; if (t - tf > 900) { trava++; break; }
      }
      fases.push(G.nivel + 1); tempo.push(Math.round(t)); }
    const c = {}; fases.forEach(f => { c[f] = (c[f] || 0) + 1; }); return { paraNaFase: c, segPorFase: Math.round(durFase.reduce((a, b) => a + b, 0) / (durFase.length || 1)), segPartida: tempo.sort((a, b) => a - b)[tempo.length >> 1], trava, ruim };
  }, [N, saber, erra, ini]))); await p.close(); };
(async () => { const b = await chromium.launch(), N = +process.argv[3] || 24, i = +process.argv[4] || 0; await Promise.all([joga(b, 'distraido', .4, .3, N, i), joga(b, 'medio', .6, .14, N, i), joga(b, 'esperto', .8, .04, N, i)]); await b.close(); })();
