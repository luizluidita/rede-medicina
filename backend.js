'use strict';
// Liga as telas do app ao Supabase. Cada "rota" usada pelas telas vira uma
// chamada ao banco (funções RPC), ao login (Supabase Auth) ou aos arquivos (Storage).
(() => {
const C = window.M_CONFIG || {};
const configured = C.supabaseUrl && C.supabaseAnonKey && !/COLE_AQUI/.test(C.supabaseUrl + C.supabaseAnonKey);
const sb = configured ? window.supabase.createClient(C.supabaseUrl, C.supabaseAnonKey, {
  auth: { flowType: 'pkce', detectSessionInUrl: true, persistSession: true, autoRefreshToken: true },
}) : null;
window.M_SB = sb;
const HERE = location.origin + location.pathname;

class ApiError extends Error { constructor(msg, status, code) { super(msg); this.status = status; this.code = code; } }

// Mensagens do Supabase em português.
function pt(e) {
  const m = (e && (e.message || e.error_description || e.msg)) || String(e);
  if (/Invalid login credentials/i.test(m)) return 'E-mail ou senha incorretos.';
  if (/Email not confirmed/i.test(m)) return 'Confirme seu e-mail: abra o link que enviamos para a sua caixa de entrada.';
  if (/already registered|already exists/i.test(m)) return 'Já existe uma conta com este e-mail. Toque em Entrar.';
  if (/Password should be at least/i.test(m)) return 'A senha precisa ter pelo menos 8 caracteres.';
  if (/rate limit|too many/i.test(m)) return 'Muitas tentativas. Espere alguns minutos e tente de novo.';
  if (/provider is not enabled|Unsupported provider/i.test(m)) return 'O login com Google ainda não foi ativado no Supabase.';
  if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return 'Sem conexão com o servidor. Confira sua internet.';
  if (/out of range for type|invalid input syntax for type/i.test(m)) return 'Página não encontrada.'; // link cortado ou adulterado
  if (/maximum allowed size|Payload too large|exceeded/i.test(m)) return `Arquivo grande demais. O limite é ${C.maxFileMb || 20} MB.`;
  if (/mime type|invalid_mime/i.test(m)) return 'Tipo de arquivo não aceito. Use foto, PDF, Word, PowerPoint ou Excel.';
  if (/Could not find the function|PGRST202|schema cache/i.test(m)) return 'Esta parte do app ainda não foi ativada no servidor. Rode o arquivo supabase/schema.sql atualizado no Supabase.';
  return m;
}
async function rpc(fn, args) {
  if (!sb) throw new ApiError('O app ainda não foi ligado ao Supabase (veja o arquivo config.js).', 503);
  const { data, error } = await sb.rpc(fn, args || {});
  if (error) {
    // Sem sessão a biblioteca chama o banco como visitante e ele recusa (42501). Pode ser só a internet:
    // se a sessão acabou mesmo, quem avisa é o SIGNED_OUT (app.js).
    if (error.code === '42501') throw new ApiError(pt('Failed to fetch'), 0);
    const status = error.code === '28000' || /Entre na sua conta|JWT/i.test(error.message) ? 401 : 400;
    throw new ApiError(pt(error), status, error.code);
  }
  return data;
}

// Publicação, comentário, mensagem e anúncio levam um código. Se o envio falhar, tentar de novo com o mesmo
// conteúdo usa o mesmo código, e o banco não grava duas vezes o que já tinha salvo antes de a internet cair.
const FAILED = new Map(); // conteúdo que falhou -> { key, at }
const sigOf = b => JSON.stringify(b instanceof FormData ? [...b].map(([k, v]) => [k, v instanceof File ? [v.name, v.size, v.type] : v]) : b);
async function once(sig, send) {
  const f = FAILED.get(sig), key = f && Date.now() - f.at < 600000 ? f.key : rid();
  FAILED.delete(sig); // enquanto envia, outro igual é um envio novo
  try { return await send(key); } catch (e) { FAILED.set(sig, { key, at: Date.now() }); throw e; }
}
const sendOnce = (kind, id, body, args, old) => once(kind + ':' + id + ':' + sigOf(body), async key => {
  const p = await args();
  try { return await rpc('send_once', { p_key: key, p_kind: kind, p }); }
  catch (e) { if (!/ainda não foi ativada/.test(e.message)) throw e; return await old(p); } // banco antigo
});
// A pessoa mexeu no texto que tinha voltado para o campo (ou saiu da conta): o próximo envio é outro.
window.M_FORGET = kind => { for (const k of [...FAILED.keys()]) if (!kind || k.startsWith(kind + ':')) FAILED.delete(k); };

// ---------- Arquivos ----------
const EXT_MIME = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', pdf: 'application/pdf',
  doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  ppt: 'application/vnd.ms-powerpoint', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', txt: 'text/plain' };
const VOICE_MIME = { m4a: 'audio/mp4', webm: 'audio/webm', ogg: 'audio/ogg' }; // áudio gravado, só no chat
const extOf = n => (String(n).split('.').pop() || '').toLowerCase();
const rid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));

// Fotos são redesenhadas antes de enviar: some a localização, o modelo do celular e o nome original,
// a rotação é mantida e fica mais leve. PDF e Word seguem como estão.
const IMG_EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
async function cleanPhoto(file, mime, side, limit) {
  if (mime === 'image/gif' && await file.slice(0, 4).text() === 'GIF8') return new File([file], 'foto.gif', { type: mime }); // redesenhar pararia a animação
  const bad = () => new ApiError('Não foi possível ler esta foto. Envie em JPG ou PNG.'), url = URL.createObjectURL(file), c = document.createElement('canvas');
  try {
    const im = new Image();
    await new Promise((ok, no) => { im.onload = ok; im.onerror = no; im.src = url; }).catch(() => { throw bad(); });
    const w = im.naturalWidth, h = im.naturalHeight, long = Math.max(w, h), short = Math.min(w, h);
    if (!w || !h) throw bad();
    // Print comprido (conversa, página rolada) não encolhe até ficar ilegível: vale também o lado menor.
    const k = Math.min(1, Math.max(side / long, side * .5625 / short), Math.sqrt(16e6 / (w * h)), 16000 / long);
    c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
    const g = c.getContext('2d'); if (!g) throw bad();
    const white = () => { g.globalCompositeOperation = 'destination-over'; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); };
    g.imageSmoothingQuality = 'high'; g.drawImage(im, 0, 0, c.width, c.height);
    const save = t => new Promise(ok => c.toBlob(ok, t, .92));
    if (mime === 'image/jpeg' || mime === 'image/gif') { mime = 'image/jpeg'; white(); }
    let b = await save(mime);
    if (b && b.size > limit) { white(); b = await save('image/jpeg'); }
    if (!b || !IMG_EXT[b.type]) throw bad(); // nunca envia o original no lugar
    return new File([b], 'foto.' + IMG_EXT[b.type], { type: b.type });
  } finally { URL.revokeObjectURL(url); c.width = c.height = 0; }
}

async function upload(bucket, folder, file, imagesOnly) {
  let ext = extOf(file.name);
  let mime = EXT_MIME[ext] || (bucket === 'chat' && VOICE_MIME[ext]);
  if (!mime || (imagesOnly && !mime.startsWith('image/'))) throw new ApiError(imagesOnly ? 'Envie uma foto (JPG, PNG, WEBP ou GIF).' : 'Tipo de arquivo não aceito. Use foto, PDF, Word, PowerPoint ou Excel.');
  if (file.size > (C.maxFileMb || 20) * 1048576) throw new ApiError(`Arquivo grande demais. O limite é ${C.maxFileMb || 20} MB.`);
  if (mime.startsWith('image/')) {
    file = await cleanPhoto(file, mime, bucket === 'avatars' ? 1024 : bucket === 'shop' ? 4096 : 2560, (bucket === 'avatars' ? 5 : C.maxFileMb || 20) * 1048576);
    ext = extOf(file.name); mime = file.type;
  }
  const path = (folder ? folder + '/' : '') + rid() + '.' + ext;
  const { error } = await sb.storage.from(bucket).upload(path, file, { contentType: mime, upsert: false, cacheControl: '31536000' });
  if (error) throw new ApiError(pt(error));
  return { path, name: file.name.replace(/[\r\n"]/g, '').slice(0, 160), size: file.size, mime };
}
// Completa o arquivo com o endereço para ver e para baixar.
function publicFile(f, bucket) {
  if (!f || !f.path) return f;
  const s = sb.storage.from(bucket);
  f.url = s.getPublicUrl(f.path).data.publicUrl;
  f.dl = s.getPublicUrl(f.path, { download: f.name }).data.publicUrl;
  return f;
}
// Loja: capa pública (bucket posts) e arquivo do material com link temporário (bucket shop, privado).
function fixListing(l) {
  if (l && l.cover) l.cover_url = sb.storage.from('posts').getPublicUrl(l.cover).data.publicUrl;
  return l;
}
const fixListings = l => (l || []).map(fixListing);
async function fixListingFull(l) {
  fixListing(l);
  const f = l && l.access && l.access.file;
  if (f && f.path) {
    const s = sb.storage.from('shop');
    const [a, b] = await Promise.all([s.createSignedUrl(f.path, 3600), s.createSignedUrl(f.path, 3600, { download: f.name })]);
    f.url = a.data && a.data.signedUrl; f.dl = b.data && b.data.signedUrl;
  }
  return l;
}
const fixOrder = o => { if (o && o.listing) fixListing(o.listing); return o; };
const fixConv = c => { (c.orders || []).forEach(fixOrder); return c; };
// Monta o anúncio a partir do formulário (envia capa e arquivo antes).
async function listingBody(fd) {
  const p = JSON.parse(fd.get('data') || '{}');
  const cover = fd.get('cover'), file = fd.get('file');
  if (cover && cover.size) p.cover = await upload('posts', '', cover, true);
  if (file && file.size) p.file = await upload('shop', rid(), file, false);
  return p;
}
const fixPost = p => {
  if (p && p.file) publicFile(p.file, 'posts');
  if (p && p.quiz && !p.quiz.ended) p.quiz.until = Date.now() + p.quiz.left; // pelo relógio do aparelho, sem depender de ele estar certo
  return p;
};
const fixPosts = l => (l || []).map(fixPost);
async function fixMessages(list) {
  const fs = list.filter(m => m.file && m.file.path);
  if (!fs.length) return list;
  const s = sb.storage.from('chat');
  const { data } = await s.createSignedUrls(fs.map(m => m.file.path), 3600);
  const dl = await Promise.all(fs.map(m => s.createSignedUrl(m.file.path, 3600, { download: m.file.name })));
  fs.forEach((m, i) => { m.file.url = data && data[i] && data[i].signedUrl; m.file.dl = dl[i].data && dl[i].data.signedUrl; });
  return list;
}

// ---------- Rotas usadas pelas telas ----------
// Pagamento pelo app: Edge Function "pagamento" (fala com o Mercado Pago).
async function payFn(body) {
  if (!sb) return rpc('x');
  const offline = () => new ApiError('Sem conexão com o servidor. Confira sua internet e tente de novo.', 0);
  let res;
  try { res = await sb.functions.invoke('pagamento', { body }); } catch { throw offline(); }
  const { data, error } = res;
  if (error) {
    let msg = '', st = 500;
    try { const r = error.context; st = r.status; msg = (await r.json()).error; } catch { /* sem corpo */ }
    if (!msg && (navigator.onLine === false || /fetch|network/i.test(error.message || ''))) throw offline();
    if (!msg && /Failed to send/i.test(error.message || '')) msg = 'O pagamento pelo app ainda não foi instalado no servidor (função "pagamento").';
    throw new ApiError(msg || pt(error), st === 401 ? 401 : st);
  }
  return data;
}
// Sessão guardada no aparelho. Sem internet a biblioteca devolve "sem sessão" (e pode levar uns 25 s),
// mas a sessão continua guardada: isso é falta de conexão, não conta desconectada.
window.M_SESSION = async () => {
  const off = () => new ApiError(pt('Failed to fetch'), 0);
  let t;
  const late = new Promise((ok, no) => { t = setTimeout(() => no(off()), navigator.onLine === false ? 600 : 8000); });
  try {
    const { data, error } = await Promise.race([sb.auth.getSession().catch(() => { throw off(); }), late]);
    const s = data && data.session;
    if (!s && error && /Retryable|Discarded/.test(error.name)) throw off();
    return s || null;
  } finally { clearTimeout(t); }
};
const safeDec = s => { try { return decodeURIComponent(s); } catch { return s; } };
const num = v => (v === undefined || v === null || v === '' ? null : Number(v));
const routes = [
  ['GET', /^\/config$/, () => ({ appName: C.appName || 'M', googleEnabled: !!C.googleLogin && !!sb, maxFileMb: C.maxFileMb || 20, faculties: C.faculties || [], verifyEmail: C.verifyEmail || '', configured: !!sb })],

  // Conta
  ['POST', /^\/auth\/register$/, async (m, b) => {
    if (!sb) return rpc('x');
    if (String(b.name || '').trim().length < 2) throw new ApiError('Escreva seu nome.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(b.email || '').trim())) throw new ApiError('E-mail inválido.');
    if (String(b.password || '').length < 8) throw new ApiError('A senha precisa ter pelo menos 8 caracteres.');
    if (!b.adult) throw new ApiError('É preciso ter 18 anos ou mais para usar o app.');
    if (!b.accept_terms) throw new ApiError('Para criar a conta, aceite os Termos de uso e a Política de privacidade.');
    const { data, error } = await sb.auth.signUp({ email: b.email.trim(), password: b.password,
      options: { emailRedirectTo: HERE, data: { name: b.name.trim(), faculty: b.faculty || '', adult: true, accept_terms: true } } });
    if (error) throw new ApiError(pt(error));
    if (data.user && Array.isArray(data.user.identities) && !data.user.identities.length) throw new ApiError('Já existe uma conta com este e-mail. Toque em Entrar.');
    return { ok: true, confirm: !data.session };
  }],
  ['POST', /^\/auth\/login$/, async (m, b) => {
    if (!sb) return rpc('x');
    const { error } = await sb.auth.signInWithPassword({ email: String(b.email || '').trim(), password: String(b.password || '') });
    if (error) throw new ApiError(pt(error), 401);
    return { ok: true };
  }],
  ['POST', /^\/auth\/google$/, async () => {
    const { error } = await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: HERE } });
    if (error) throw new ApiError(pt(error));
    return { ok: true, redirect: true };
  }],
  ['POST', /^\/auth\/forgot$/, async (m, b) => {
    const { error } = await sb.auth.resetPasswordForEmail(String(b.email || '').trim(), { redirectTo: HERE });
    if (error) throw new ApiError(pt(error));
    return { ok: true };
  }],
  ['POST', /^\/auth\/logout$/, async () => {
    if (!sb) return { ok: true };
    // Sem internet a biblioteca devolve erro e deixa a sessão guardada: aí apaga só neste aparelho.
    const max = (p, ms) => Promise.race([p.catch(e => ({ error: e })), new Promise(ok => setTimeout(() => ok({ error: true }), ms))]);
    const r = navigator.onLine === false ? { error: true } : await max(sb.auth.signOut(), 8000);
    if (r && r.error) {
      await max(sb.auth.signOut({ scope: 'local' }), 2000);
      try { if (sb.auth.storageKey) localStorage.removeItem(sb.auth.storageKey); } catch { /* sem armazenamento */ }
    }
    return { ok: true };
  }],
  ['POST', /^\/auth\/password$/, async (m, b) => {
    if (String(b.next || '').length < 8) throw new ApiError('A nova senha precisa ter pelo menos 8 caracteres.');
    const { data: { user }, error: gone } = await sb.auth.getUser();
    if (!user) throw new ApiError(pt(gone || 'Failed to fetch'));
    // Quem entrou só pelo Google não tem senha para conferir.
    if (!b.current && !window.M_RECOVERY && (user.identities || []).some(i => i.provider === 'email')) throw new ApiError('Digite a senha atual.');
    if (b.current && !window.M_RECOVERY) {
      const { error } = await sb.auth.signInWithPassword({ email: user.email, password: b.current });
      if (error) throw new ApiError('Senha atual incorreta.');
    }
    const { error } = await sb.auth.updateUser({ password: b.next });
    if (error) throw new ApiError(pt(error));
    window.M_RECOVERY = false;
    return { ok: true };
  }],
  ['POST', /^\/auth\/accept-terms$/, (m, b) => rpc('accept_terms', { p_adult: !!b.adult, p_accept: !!b.accept_terms })],

  // Eu
  ['GET', /^\/me$/, async () => {
    if (!sb) throw new ApiError('Sem sessão', 401);
    const session = await window.M_SESSION();
    if (!session) throw new ApiError('Sem sessão', 401);
    const me = await rpc('get_me');
    me.has_password = (session.user.identities || []).some(i => i.provider === 'email');
    return me;
  }],
  ['PATCH', /^\/me$/, (m, b) => rpc('update_me', { p: b })],
  ['POST', /^\/me\/avatar$/, async (m, fd) => {
    const { data: { user } } = await sb.auth.getUser();
    const f = await upload('avatars', user.id, fd.get('file'), true);
    return rpc('update_me', { p: { avatar_url: sb.storage.from('avatars').getPublicUrl(f.path).data.publicUrl } });
  }],
  ['POST', /^\/me\/verify-request$/, () => rpc('request_verify', { p_cancel: false })],
  ['DELETE', /^\/me\/verify-request$/, () => rpc('request_verify', { p_cancel: true })],
  ['GET', /^\/me\/anon-posts$/, async () => fixPosts(await rpc('my_posts', { p_kind: 'anon' }))],
  ['GET', /^\/me\/saved$/, async () => fixPosts(await rpc('my_posts', { p_kind: 'saved' }))],
  // Novidades. Se o banco ainda for o antigo (sem a loja), cai no formato anterior.
  ['GET', /^\/ping$/, async (m, b, q) => {
    try { return await rpc('ping', { p_feed_seen: num(q.get('feed')), p_shop_seen: num(q.get('shop')) }); }
    catch (e) { if (e.status === 401) throw e; return rpc('ping'); }
  }],

  // Notificações
  ['GET', /^\/notices$/, () => rpc('notices_list')],
  ['GET', /^\/push\/key$/, async () => {
    const { data, error } = await sb.functions.invoke('avisos', { body: { action: 'key' } });
    if (error || !data || !data.key) throw new ApiError(navigator.onLine === false ? 'Sem conexão com o servidor. Confira sua internet.' : 'Não deu para ativar agora. Tente de novo em instantes.');
    return data.key;
  }],
  ['POST', /^\/push$/, (m, b) => rpc('push_on', { p_endpoint: b.endpoint, p_p256dh: b.keys.p256dh, p_auth: b.keys.auth, p_hello: !!b.hello })],
  ['DELETE', /^\/push$/, (m, b) => rpc('push_off', { p_endpoint: b.endpoint })],

  // Publicações
  ['GET', /^\/posts$/, async (m, b, q) => { const d = await rpc('feed', { p_before: num(q.get('before')) }); d.posts = fixPosts(d.posts); return d; }],
  ['GET', /^\/posts\/(\d+)$/, async ([, id]) => fixPost(await rpc('get_post', { p_id: +id }))],
  ['POST', /^\/posts$/, async (m, fd) => fixPost(await sendOnce('post', '', fd, async () => {
    const type = fd.get('type'), file = fd.get('file');
    let f = null;
    if (type === 'quiz') await rpc('quiz_used'); // banco sem o quiz: avisa em vez de publicar só a pergunta
    if ((type === 'photo' || type === 'file' || type === 'quiz') && file && file.size) f = await upload('posts', '', file, type !== 'file');
    const bool = k => fd.get(k) === '1';
    return { type, text: fd.get('text') || '', anon: bool('anon'), show_faculty: bool('show_faculty'),
      comments_open: bool('comments_open'), options: JSON.parse(fd.get('options') || '[]'), quiz: JSON.parse(fd.get('quiz') || '{}'), file: f };
  }, p => rpc('create_post', { p })))],
  ['GET', /^\/quizzes\/(open|ended|mine)$/, async ([, k], b, q) => { const d = await rpc('quiz_list', { p_which: k, p_before: num(q.get('before')) }); d.posts = fixPosts(d.posts); return d; }],
  // Caso da Semana
  ['GET', /^\/caso$/, () => rpc('caso_home')],
  ['GET', /^\/caso\/preview$/, () => rpc('caso_preview')], // link aberto sem conta
  ['POST', /^\/caso$/, (m, b) => rpc('caso_guess', { p_track: b.track, p_day: b.day, p_step: b.step, p_opt: b.opt })],
  // Plantão de Três: a pergunta que devolve a pessoa ao jogo
  ['POST', /^\/trinca$/, (m, b) => rpc('trinca_ask', { p_theme: b.theme, p_step: b.step })],
  ['POST', /^\/trinca\/answer$/, (m, b) => rpc('trinca_answer', { p_opt: b.opt })],
  // Giro Vital: dicas do quiz e do Revalida
  ['GET', /^\/tips$/, () => rpc('tip_list')],
  ['POST', /^\/tips$/, (m, b) => rpc('tip_next', { p_theme: b.theme })],
  // Jogo de quiz: rodada sozinho e duelo
  ['GET', /^\/game$/, () => rpc('game_home')],
  ['GET', /^\/game\/calls$/, () => rpc('game_calls')],
  ['POST', /^\/game\/solo$/, (m, b) => rpc('game_solo', { p_theme: b.theme || '', p_level: b.level || '' })],
  ['POST', /^\/game\/master$/, () => rpc('game_master')],
  ['POST', /^\/game\/skin$/, (m, b) => rpc('game_skin', { p_skin: b.skin || '' })],
  ['POST', /^\/game\/visible$/, (m, b) => rpc('game_visible', { p_on: !!b.on })],
  ['POST', /^\/game\/chest\/(\d+)$/, ([, id]) => rpc('game_open', { p_id: +id })],
  ['POST', /^\/game\/challenge$/, (m, b) => rpc('game_challenge', { p_user: b.user_id, p_theme: b.theme || '', p_level: b.level || '' })],
  ['GET', /^\/game\/(\d+)$/, ([, id]) => rpc('game_state', { p_round: +id })],
  ['GET', /^\/game\/(\d+)\/peek$/, ([, id]) => rpc('game_peek', { p_round: +id })],
  ['POST', /^\/game\/(\d+)\/next$/, ([, id], b) => rpc('game_next', { p_round: +id, p_pos: b.pos })],
  ['POST', /^\/game\/(\d+)\/answer$/, ([, id], b) => rpc('game_answer', { p_round: +id, p_pos: b.pos, p_opt: b.opt })],
  ['POST', /^\/game\/(\d+)\/away$/, ([, id], b) => rpc('game_away', { p_round: +id, p_pos: b.pos, p_seen: b.seen })],
  ['POST', /^\/game\/(\d+)\/(go|decline|rematch|quit|leave)$/, ([, id, a]) => rpc('game_' + a, { p_round: +id })],
  // Provas do Revalida e do Enare
  ['GET', /^\/reval$/, (m, b, q) => (q.get('pack') ? rpc('reval_home', { p_product: q.get('pack') }) : rpc('reval_home'))],
  ['POST', /^\/reval$/, (m, b) => rpc('reval_start', { p_exam: b.exam, p_mode: b.mode })],
  ['GET', /^\/reval\/(\d+)$/, ([, id]) => rpc('reval_get', { p_run: +id })],
  ['POST', /^\/reval\/(\d+)\/answer$/, ([, id], b) => rpc('reval_answer', { p_run: +id, p_n: b.n, p_opt: b.opt })],
  ['POST', /^\/reval\/(\d+)\/finish$/, ([, id]) => rpc('reval_finish', { p_run: +id })],
  ['GET', /^\/reval\/(\d+)\/talk\/(\d+)$/, ([, id, n]) => rpc('reval_comments', { p_run: +id, p_n: +n })],
  ['POST', /^\/reval\/(\d+)\/talk\/(\d+)$/, ([, id, n], b) => once(`reval:${id}:${n}:${b.text}`, key => rpc('reval_comment', { p_run: +id, p_n: +n, p_text: b.text, p_key: key }))],
  ['DELETE', /^\/reval\/talk\/(\d+)$/, ([, id]) => rpc('reval_comment_delete', { p_id: +id })],
  ['DELETE', /^\/posts\/(\d+)$/, ([, id]) => rpc('delete_post', { p_id: +id })],
  ['POST', /^\/posts\/(\d+)\/react$/, async ([, id], b) => fixPost(await rpc('react', { p_id: +id, p_value: b.value }))],
  ['POST', /^\/posts\/(\d+)\/vote$/, async ([, id], b) => fixPost(await rpc('vote', { p_id: +id, p_option: b.option_id }))],
  ['POST', /^\/posts\/(\d+)\/save$/, async ([, id]) => fixPost(await rpc('toggle_save', { p_id: +id }))],
  ['POST', /^\/posts\/(\d+)\/follow$/, async ([, id], b) => fixPost(await rpc('set_follow', { p_id: +id, p_on: !!b.on }))],
  ['POST', /^\/posts\/(\d+)\/comments-open$/, async ([, id], b) => fixPost(await rpc('set_comments_open', { p_id: +id, p_open: !!b.open }))],
  ['GET', /^\/posts\/(\d+)\/comments$/, ([, id]) => rpc('list_comments', { p_id: +id })],
  ['POST', /^\/posts\/(\d+)\/comments$/, ([, id], b) => sendOnce('comment', id, b, () => ({ id: +id, text: b.text }), p => rpc('add_comment', { p_id: p.id, p_text: p.text }))],
  ['GET', /^\/posts\/(\d+)\/mention$/, ([, id], b, q) => rpc('mention_list', { p_id: +id, p_q: q.get('q') || '' })],
  ['DELETE', /^\/comments\/(\d+)$/, ([, id]) => rpc('delete_comment', { p_id: +id })],
  ['POST', /^\/posts\/(\d+)\/report$/, ([, id], b) => rpc('report_post', { p_id: +id, p_reason: b.reason })],
  ['GET', /^\/ranking$/, async (m, b, q) => fixPosts(await rpc('ranking', { p_period: q.get('period') || 'week' }))],

  // Perfis e comunidade
  ['GET', /^\/users\/([^/]+)$/, async ([, id]) => { const d = await rpc('get_profile', { p_key: safeDec(id) }); d.posts = fixPosts(d.posts); d.listings = fixListings(d.listings); return d; }],
  ['GET', /^\/users\/([^/]+)\/posts$/, async ([, id], b, q) => fixPosts(await rpc('profile_posts', { p_user: id, p_anon: q.get('anon') === '1', p_before: num(q.get('before')) }))],
  ['GET', /^\/users$/, (m, b, q) => rpc('list_users', { p_filter: q.get('filter') || '', p_q: q.get('q') || '' })],

  // Chat
  ['GET', /^\/conversations$/, async () => (await rpc('list_conversations')).map(fixConv)],
  ['POST', /^\/conversations$/, (m, b) => rpc('open_conversation', { p_user: b.user_id })],
  ['GET', /^\/conversations\/(\d+)$/, async ([, id]) => fixConv(await rpc('get_conversation', { p_id: +id }))],
  ['GET', /^\/conversations\/(\d+)\/messages$/, async ([, id], b, q) => { const d = await rpc('get_messages', { p_id: +id, p_after: num(q.get('after')) || 0 }); await fixMessages(d.messages); return d; }],
  ['POST', /^\/conversations\/(\d+)\/messages$/, async ([, id], fd) => {
    const msg = await sendOnce('message', id, fd, async () => {
      const file = fd.get('file');
      return { id: +id, text: fd.get('text') || '', file: file && file.size ? await upload('chat', id, file, false) : null };
    }, p => rpc('send_message', { p_id: p.id, p_text: p.text, p_file: p.file }));
    await fixMessages([msg]);
    return msg;
  }],
  ['POST', /^\/conversations\/(\d+)\/timer$/, ([, id], b) => rpc('set_timer', { p_id: +id, p_seconds: b.seconds })],
  ['DELETE', /^\/messages\/(\d+)$/, ([, id]) => rpc('delete_message', { p_id: +id })],

  // Loja: Materiais de estudo
  ['GET', /^\/shop$/, async (m, b, q) => {
    const d = await rpc('shop_list', { p: { category: q.get('category') || '', q: q.get('q') || '', sort: q.get('sort') || 'new',
      semester: q.get('semester') || '', faculty: q.get('faculty') || '', subject: q.get('subject') || '', before: num(q.get('before')) } });
    d.items = fixListings(d.items); return d;
  }],
  ['GET', /^\/shop\/mine\/purchases$/, async () => (await rpc('shop_mine', { p_kind: 'purchases' })).map(fixOrder)],
  ['GET', /^\/shop\/mine\/sales$/, async () => { const d = await rpc('shop_mine', { p_kind: 'sales' }); d.orders.forEach(fixOrder); fixListings(d.listings); return d; }],
  ['GET', /^\/shop\/(\d+)$/, async ([, id]) => fixListingFull(await rpc('shop_get', { p_id: +id }))],
  ['POST', /^\/shop$/, async (m, fd) => fixListingFull(await sendOnce('listing', '', fd, () => listingBody(fd), p => rpc('shop_save', { p })))],
  ['PATCH', /^\/shop\/(\d+)$/, async ([, id], fd) => fixListingFull(await rpc('shop_save', { p: fd instanceof FormData ? await listingBody(fd) : fd, p_id: +id }))],
  ['DELETE', /^\/shop\/(\d+)$/, ([, id]) => rpc('shop_remove', { p_id: +id })],
  ['POST', /^\/shop\/(\d+)\/order$/, async ([, id]) => fixOrder(await rpc('shop_order', { p_id: +id }))],
  ['POST', /^\/shop\/(\d+)\/report$/, ([, id], b) => rpc('shop_report', { p_id: +id, p_reason: b.reason })],
  ['POST', /^\/orders\/(\d+)\/(release|refuse|cancel)$/, async ([, id, a]) => fixOrder(await rpc('shop_order_action', { p_order: +id, p_action: a }))],
  ['POST', /^\/orders\/(\d+)\/review$/, async ([, id], b) => fixListingFull(await rpc('shop_review', { p_order: +id, p_stars: b.stars, p_text: b.text || '' }))],

  // Pagamento pelo app, saldo e saque
  ['POST', /^\/pay\/start$/, (m, b) => payFn({ action: 'start', listing_id: b.listing_id, product: b.product })],
  ['POST', /^\/pay\/recheck$/, (m, b) => payFn({ action: 'recheck', payout_id: b.payout_id, hash: b.hash })],
  ['POST', /^\/pay\/ready$/, () => payFn({ action: 'ready' })],
  ['POST', /^\/pay\/check$/, (m, b) => payFn({ action: 'check', hash: b.hash, listing_id: b.listing_id, product: b.product })],
  ['GET', /^\/wallet$/, () => rpc('wallet_get')],
  ['POST', /^\/wallet\/payout$/, (m, b) => rpc('wallet_payout', { p: b })],
  ['POST', /^\/wallet\/payouts\/(\d+)\/cancel$/, ([, id]) => rpc('wallet_payout_cancel', { p_id: +id })],
  ['GET', /^\/admin\/wallet$/, () => rpc('admin_wallet')],
  ['GET', /^\/admin\/app-sales$/, () => rpc('admin_app_sales')],
  ['POST', /^\/admin\/pay-issues\/(\d+)\/done$/, ([, id]) => rpc('admin_pay_issue_done', { p_id: +id })],
  ['POST', /^\/admin\/payouts\/(\d+)\/(processing|paid|rejected)$/, ([, id, a], b) => rpc('admin_payout_set', { p_id: +id, p_action: a, p_note: b.note || '' })],
  ['POST', /^\/admin\/pay-settings$/, (m, b) => rpc('admin_pay_settings', { p: b })],

  // Moderação
  ['GET', /^\/admin\/shop\/reports$/, async () => Promise.all((await rpc('admin_shop_reports')).map(async r => { await fixListingFull(r.listing); return r; }))],
  ['POST', /^\/admin\/shop\/(\d+)\/(hide|restore|remove)$/, ([, id, a]) => rpc('admin_shop_moderate', { p_id: +id, p_action: a })],
  ['POST', /^\/admin\/shop\/(\d+)\/reveal$/, ([, id]) => rpc('admin_shop_reveal', { p_id: +id })],
  ['GET', /^\/admin\/summary$/, () => rpc('admin_summary')],
  ['GET', /^\/admin\/reports$/, async () => (await rpc('admin_reports')).map(r => { fixPost(r.post); return r; })],
  ['POST', /^\/admin\/posts\/(\d+)\/(hide|restore|remove)$/, ([, id, a]) => rpc('admin_moderate', { p_id: +id, p_action: a })],
  ['POST', /^\/admin\/posts\/(\d+)\/reveal$/, ([, id]) => rpc('admin_reveal', { p_id: +id })],
  ['POST', /^\/admin\/settings$/, (m, b) => rpc('admin_set_threshold', { p_n: b.report_threshold })],
  ['GET', /^\/admin\/verifications$/, () => rpc('admin_verifications')],
  ['POST', /^\/admin\/users\/([^/]+)\/verify$/, ([, id], b) => rpc('admin_verify', { p_user: id, p_approve: !!b.approve })],
  ['GET', /^\/admin\/users$/, (m, b, q) => rpc('admin_users', { p_q: q.get('q') || '', p_role: q.get('role') || '' })],
  ['POST', /^\/admin\/users\/([^/]+)\/role$/, ([, id], b) => rpc('admin_set_role', { p_user: id, p_role: b.role })],
  ['POST', /^\/admin\/users\/([^/]+)\/ban$/, ([, id], b) => rpc('admin_ban', { p_user: id, p_banned: !!b.banned })],
];

window.M_API = async function (method, url, body) {
  const u = new URL(url, 'http://x');
  for (const [m, re, fn] of routes) {
    if (m !== method) continue;
    const match = u.pathname.match(re);
    if (match) return fn(match, body || {}, u.searchParams);
  }
  // Link cortado ou adulterado (ex.: #post/abc).
  throw new ApiError({ posts: 'Publicação não encontrada.', shop: 'Anúncio não encontrado.', conversations: 'Conversa não encontrada.' }[u.pathname.split('/')[1]] || 'Página não encontrada.', 404);
};
window.M_ApiError = ApiError;
})();
