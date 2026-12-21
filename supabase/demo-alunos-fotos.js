'use strict';
// Coloca as fotos de supabase/demo-fotos nos 20 alunos de teste, pelo mesmo caminho do app:
// entra com cada conta de teste, envia a foto e atualiza o perfil. Rode depois do demo-alunos.sql.
// Uso (Node 18+): node supabase/demo-alunos-fotos.js
const fs = require('node:fs');
const path = require('node:path');

global.window = {};
require('../config.js');
const { supabaseUrl: URL, supabaseAnonKey: KEY } = global.window.M_CONFIG;
const DIR = path.join(__dirname, 'demo-fotos');

async function call(url, token, body, type = 'application/json') {
  const r = await fetch(URL + url, { method: 'POST', headers: { apikey: KEY, authorization: 'Bearer ' + (token || KEY), 'content-type': type }, body: type === 'application/json' ? JSON.stringify(body) : body });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`${url}: ${r.status} ${JSON.stringify(j)}`);
  return j;
}

(async () => {
  for (const f of fs.readdirSync(DIR).filter(x => x.endsWith('.webp'))) {
    const nome = f.replace('.webp', '');
    const s = await call('/auth/v1/token?grant_type=password', '', { email: nome + '@exemplo.com', password: 'demo1234' });
    const p = `avatars/${s.user.id}/${Date.now()}.webp`;
    await call('/storage/v1/object/' + p, s.access_token, fs.readFileSync(path.join(DIR, f)), 'image/webp');
    await call('/rest/v1/rpc/update_me', s.access_token, { p: { avatar_url: `${URL}/storage/v1/object/public/${p}` } });
    console.log('ok', nome);
  }
})().catch(e => { console.error(e.message); process.exit(1); });
