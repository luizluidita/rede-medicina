// Substitui a biblioteca do Supabase nos testes locais: mesma interface que o app usa,
// mas falando com o servidor local (server.js), que roda as funções num PostgreSQL de teste.
(() => {
  const KEY = 'fake_session';
  const sess = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } };
  const uid = () => (sess() ? sess().user.id : '');
  const call = async (path, body) => {
    const r = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json', 'x-user': uid() }, body: JSON.stringify(body || {}) });
    return r.json();
  };
  const fileUrl = (b, p, o) => '/__file/' + b + '/' + p + '?u=' + uid() + (o && o.download ? '&download=' + encodeURIComponent(o.download) : '');
  const keep = r => { localStorage.setItem(KEY, JSON.stringify(r)); return r; };
  window.supabase = { createClient: () => ({
    rpc: (fn, args) => call('/__rpc/' + fn, args),
    auth: {
      getSession: async () => ({ data: { session: sess() } }),
      getUser: async () => ({ data: { user: sess() && sess().user } }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
      signInWithPassword: async c => { const r = await call('/__login', c); return r.error ? { error: r.error } : { data: keep(r), error: null }; },
      signUp: async c => { const r = await call('/__signup', { email: c.email, meta: c.options.data }); return r.error ? { data: {}, error: r.error } : { data: { user: r.user, session: keep(r) }, error: null }; },
      signOut: async () => { localStorage.removeItem(KEY); return { error: null }; },
      signInWithOAuth: async () => ({ error: { message: 'Unsupported provider' } }),
      resetPasswordForEmail: async () => ({ error: null }),
      updateUser: async () => ({ error: null }),
    },
    storage: { from: b => ({
      upload: async (path, file, o) => {
        const r = await fetch('/__upload/' + b + '/' + path, { method: 'POST', headers: { 'content-type': o.contentType, 'x-user': uid() }, body: file });
        const j = await r.json();
        return j.error ? { error: j.error } : { data: { path }, error: null };
      },
      getPublicUrl: (p, o) => ({ data: { publicUrl: fileUrl(b, p, o) } }),
      createSignedUrl: async (p, t, o) => ({ data: { signedUrl: fileUrl(b, p, o) } }),
      createSignedUrls: async ps => ({ data: ps.map(p => ({ signedUrl: fileUrl(b, p) })) }),
    }) },
  }) };
})();
