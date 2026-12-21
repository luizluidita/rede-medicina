// Service worker: deixa o app instalável e abre rápido. Nunca guarda dados da API.
const CACHE = 'm-v5';
const ASSETS = ['./', 'index.html', 'app.css', 'app.js', 'backend.js', 'config.js', 'vendor-supabase.js', 'icon.svg', 'manifest.webmanifest'];
// Arquivos do app: sempre confere com o servidor. Sem isso o navegador reaproveita por até 10 minutos a cópia antiga (padrão do GitHub Pages).
const CORE = /\.(html|js|css|webmanifest)$/;
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll([...ASSETS, 'atualizar.js'].map(a => new Request(a, { cache: 'reload' })))).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== CACHE).map(x => caches.delete(x)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const q = e.request, u = new URL(q.url), nav = q.mode === 'navigate';
  if (q.method !== 'GET' || u.origin !== location.origin) return; // Supabase (outro endereço) nunca passa pelo cache
  if (q.cache === 'force-cache') return; // atualizar.js lendo a cópia que a página acabou de abrir
  const req = q.cache === 'default' && (nav || CORE.test(u.pathname)) ? new Request(q, { cache: 'no-cache' }) : q;
  // Rede primeiro; se estiver sem internet, usa a cópia guardada.
  e.respondWith(fetch(req).then(r => {
    if (r.ok) { const c = r.clone(); e.waitUntil(caches.open(CACHE).then(x => x.put(q, c)).catch(() => {})); }
    return r;
  }).catch(() => caches.match(q).then(r => r || (nav ? caches.match('index.html') : null) || Response.error())));
});
