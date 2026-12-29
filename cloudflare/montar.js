'use strict';
// Monta a pasta dist/ que a Cloudflare Pages publica: só os arquivos que o navegador usa.
// Banco (supabase/), desenhos originais (arte/), guias (.md) e testes nunca entram.
// Uso: ENDERECO_APP=https://nome.pages.dev/ node cloudflare/montar.js [pasta de saída]
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const OUT = path.resolve(process.argv[2] || path.join(ROOT, 'dist'));
const SITE = process.env.ENDERECO_APP || '';
if (SITE && !/^https:\/\/[a-z0-9.-]+\/$/.test(SITE)) throw new Error('ENDERECO_APP precisa ser assim: https://nome.pages.dev/');

// Na raiz: páginas, códigos, imagens e sons. Nas outras pastas: só imagens e sons.
const MEDIA = /\.(webp|png|jpe?g|svg|mp3|m4a|woff2)$/, PAGE = /\.(html|css|js|webmanifest)$/;
const SKIP = new Set(['supabase', 'arte', 'cloudflare', 'node_modules', 'dist']);

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
const put = (from, to) => { fs.mkdirSync(path.dirname(path.join(OUT, to)), { recursive: true }); fs.copyFileSync(path.join(ROOT, from), path.join(OUT, to)); };
for (const e of fs.readdirSync(ROOT, { withFileTypes: true })) {
  if (e.name.startsWith('.') || SKIP.has(e.name)) continue;
  if (e.isFile() && (MEDIA.test(e.name) || PAGE.test(e.name))) put(e.name, e.name);
  if (e.isDirectory()) for (const f of fs.readdirSync(path.join(ROOT, e.name), { recursive: true })) if (MEDIA.test(f)) put(path.join(e.name, f), path.join(e.name, f));
}
for (const f of ['_headers', '404.html', 'chegada/index.html', 'chegada/chegada.js']) put('cloudflare/' + f, f);

// Créditos que as licenças pedem (o coração do Plantão de Três exige citar a fonte).
fs.writeFileSync(path.join(OUT, 'creditos.txt'), ['fotos/CREDITOS.md', 'quiz/CREDITOS.md', 'arte/plantao/FONTES-SONS.md', 'arte/ronda/FONTES.md'].map(f => fs.readFileSync(path.join(ROOT, f), 'utf8').trim()).join('\n\n') + '\n');

const edit = (f, fn) => { const p = path.join(OUT, f), a = fs.readFileSync(p, 'utf8'), b = fn(a); if (a === b) throw new Error('nada mudou em ' + f); fs.writeFileSync(p, b); };
// O manifesto aponta para o próprio endereço: é o que esconde o aviso de instalar para quem já instalou.
edit('manifest.webmanifest', t => { const m = JSON.parse(t); if (SITE) m.related_applications[0].url = SITE + 'manifest.webmanifest'; else delete m.related_applications; return JSON.stringify(m, null, 2) + '\n'; });
edit('termos.html', t => t.replace('no GitHub Pages', 'na Cloudflare'));

// Trava: a publicação para se algo que identifica a conta do GitHub ou um arquivo interno escapar.
const list = fs.readdirSync(OUT, { recursive: true }).filter(f => fs.statSync(path.join(OUT, f)).isFile());
for (const f of list) {
  if (/\.(sql|md|ts|py|json)$/.test(f)) throw new Error('arquivo interno na publicação: ' + f);
  if (/\.(html|css|js|webmanifest|svg|txt)$/.test(f) && /luizluidita|github\.io/i.test(fs.readFileSync(path.join(OUT, f), 'utf8'))) throw new Error('endereço antigo ou conta do GitHub em ' + f);
}
console.log(`${list.length} arquivos em ${OUT}`);
