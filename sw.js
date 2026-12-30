// Service worker: deixa o app instalável e abre rápido. Nunca guarda dados da API.
const CACHE = 'm-v58';
// Sem 'index.html' na lista: a Cloudflare manda esse endereço para './', e o navegador recusa cópia guardada de endereço redirecionado.
const ASSETS = ['./', 'app.css', 'jogo.css', 'trinca.css', 'giro.css', 'ronda.css', 'caso.css', 'revalida.css', 'tema.js', 'app.js', 'jogo.js', 'trinca-dados.js', 'giro-dados.js', 'boneca.js', 'trinca-mapa.js', 'trinca.js', 'giro.js', 'ronda-dados.js', 'ronda.js', 'caso.js', 'revalida.js', 'backend.js', 'config.js', 'vendor-supabase.js', 'trinca-pecas.webp', 'ronda-arte.webp', 'ronda-premios.webp', 'icon.svg', 'manifest.webmanifest'];
// Arquivos do app: sempre confere com o servidor. Sem isso o navegador reaproveita por até 10 minutos a cópia antiga (padrão do GitHub Pages).
const CORE = /\.(html|js|css|webmanifest)$/;
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll([...ASSETS, 'atualizar.js'].map(a => new Request(a, { cache: 'reload' })))).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== CACHE).map(x => caches.delete(x)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const q = e.request, u = new URL(q.url), nav = q.mode === 'navigate';
  if (q.method !== 'GET' || u.origin !== location.origin) return; // Supabase (outro endereço) nunca passa pelo cache
  // atualizar.js lendo a cópia que a página acabou de abrir
  if (q.cache === 'force-cache') { e.respondWith(fetch(q).catch(() => caches.match(q, { ignoreSearch: true }).then(r => r || Response.error()))); return; }
  const req = q.cache === 'default' && (nav || CORE.test(u.pathname)) ? new Request(q, { cache: 'no-cache' }) : q;
  // Rede primeiro (endereço guardado sem o que vem depois do "?", que pode ter o código do login); se estiver sem internet, usa a cópia guardada.
  e.respondWith(fetch(req).then(r => {
    if (r.ok) { const c = r.clone(); e.waitUntil(caches.open(CACHE).then(x => x.put(nav ? u.origin + u.pathname : q, c)).catch(() => {})); }
    return r;
  }).catch(err => {
    if (q.headers.has('x-conferir')) throw err; // conferência de versão: cópia guardada não vale como resposta
    return caches.match(q).then(r => r || (nav ? caches.match('./') : null) || Response.error());
  }));
});

// ---------- Notificações do celular ----------
// Com o app aberto na tela, o próprio app mostra a novidade e o celular não toca (no iPhone, a Apple exige mostrar sempre).
const APPLE = /iPhone|iPad|iPod|Macintosh.*Version\//.test(self.navigator.userAgent);
self.addEventListener('push', e => {
  let d = {}; try { d = e.data.json(); } catch { /* sem conteúdo */ }
  e.waitUntil((async () => {
    const tag = d.tag || 'm', open = (await self.clients.matchAll({ type: 'window' })).filter(c => c.visibilityState === 'visible');
    open.forEach(c => c.postMessage({ push: true }));
    if (open.length && !APPLE && tag !== 'hello') return;
    // Várias mensagens seguidas da mesma conversa trocam o aviso sem tocar de novo.
    const old = (await self.registration.getNotifications({ tag }))[0];
    await self.registration.showNotification(d.title || 'M', { body: d.body || '', tag, renotify: !old || Date.now() - old.timestamp > 60000,
      icon: 'icon-192.png', badge: 'badge-96.png', lang: 'pt-BR', timestamp: Date.now(), data: { url: d.url || 'avisos' } });
  })());
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const go = (e.notification.data && e.notification.data.url) || 'avisos';
  e.waitUntil((async () => {
    const c = (await self.clients.matchAll({ type: 'window' }))[0];
    if (c) { c.postMessage({ go }); return c.focus(); }
    return self.clients.openWindow('./#' + go);
  })());
});
