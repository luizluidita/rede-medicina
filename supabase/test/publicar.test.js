'use strict';
// O que a Cloudflare Pages publica: tudo que o app usa e nada interno. Não precisa de banco.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const ROOT = path.join(__dirname, '..', '..');
const build = env => { const out = fs.mkdtempSync(path.join(os.tmpdir(), 'site-')); execFileSync('node', [path.join(ROOT, 'cloudflare/montar.js'), out], { env: { ...process.env, ENDERECO_APP: '', ...env }, stdio: 'pipe' }); return out; };

test('só o site vai para a publicação', () => {
  const out = build({ ENDERECO_APP: 'https://exemplo.pages.dev/' });
  const files = fs.readdirSync(out, { recursive: true }).filter(f => fs.statSync(path.join(out, f)).isFile()), read = f => fs.readFileSync(path.join(out, f), 'utf8');
  assert.deepEqual(files.filter(f => /\.(sql|md|ts|py|json)$|^(supabase|arte|cloudflare)\//.test(f)), []);
  for (const f of files.filter(x => !/\.(webp|png|mp3)$/.test(x))) assert.ok(!/luizluidita|github\.io/i.test(read(f)), f);
  // Páginas, códigos e o que o service worker guarda precisam existir (addAll falha inteiro se faltar um).
  const need = [...read('index.html').matchAll(/(?:src|href)="([\w./-]+\.\w+)"/g)].map(m => m[1]).concat(eval(/const ASSETS = (\[.*?\]);/.exec(read('sw.js'))[1]).filter(a => a !== './'));
  for (const f of new Set(need)) assert.ok(files.includes(f), 'falta ' + f);
  // Toda imagem e todo som que o Git guarda para o site
  for (const f of execFileSync('git', ['ls-files'], { cwd: ROOT, encoding: 'utf8' }).split('\n').filter(x => /\.(webp|png|svg|mp3)$/.test(x) && !/^(arte|supabase)\//.test(x))) assert.ok(files.includes(f), 'falta ' + f);
  assert.equal(JSON.parse(read('manifest.webmanifest')).related_applications[0].url, 'https://exemplo.pages.dev/manifest.webmanifest');
  assert.match(read('termos.html'), /na Cloudflare/);
  assert.match(read('creditos.txt'), /ODC Attribution/);
});

test('sem o endereço definido, o manifesto não aponta para lugar nenhum; endereço errado para a publicação', () => {
  assert.equal(JSON.parse(fs.readFileSync(path.join(build(), 'manifest.webmanifest'), 'utf8')).related_applications, undefined);
  assert.throws(() => build({ ENDERECO_APP: 'http://exemplo.pages.dev' }));
});
