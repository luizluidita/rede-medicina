'use strict';
// Atualização automática: quando o app abre ou volta para a tela, compara os arquivos
// abertos com os do servidor e recarrega sozinho se houver versão nova.
// Nunca recarrega com algo sendo escrito ou enviado: espera a próxima vez que o app voltar.
// Não depende de número de versão: basta publicar os arquivos.
(() => {
const EVERY = 30e3;     // intervalo mínimo entre duas conferências
const LATE = 8e3;       // internet lenta: depois disso desiste, a pessoa já está usando; fica para a próxima
const AGAIN = 2 * 6e4;  // no máximo uma recarga automática a cada 2 minutos, para nunca entrar em loop

// ---------- Há algo que se perderia? ----------
const drafts = new Set();             // telas com algo preenchido
const KEEP = ['s-novo', 's-anunciar']; // guardam o rascunho mesmo quando a pessoa troca de tela
const SKIP = ['s-buscar', 's-loja', 's-chat', 's-ajustes', 's-admin', 's-perfil', 's-conversa']; // buscas e o que é salvo na hora (o texto da conversa é visto em busy)
const withFile = new Set();           // rascunhos com foto ou arquivo escolhido
let writing = 0;     // envios em andamento
let picking = false; // seletor de arquivo ou câmera aberto

function onEdit(e) {
  const t = e.target, s = t.closest && t.closest('.scr');
  if (t.type === 'file') picking = false;
  if (!s || SKIP.includes(s.id)) return;
  drafts.add(s.id);
  if (t.type === 'file') withFile.add(s.id);
}
const drop = id => { drafts.delete(id); withFile.delete(id); };
// Rascunho que a pessoa apagou por inteiro não segura mais a atualização.
const empty = id => !(id === 's-novo' && window.M_DRAFT ? window.M_DRAFT() : withFile.has(id)) && ![...document.querySelectorAll(`#${id} textarea, #${id} input`)]
  .some(x => !['checkbox', 'radio', 'file'].includes(x.type) && x.value.trim());
document.addEventListener('input', onEdit, true);
document.addEventListener('change', onEdit, true);
document.addEventListener('pointerdown', () => { picking = false; }, true);
document.addEventListener('cancel', () => { picking = false; }, true);
document.addEventListener('click', e => { if (e.target.type === 'file') picking = true; }, true);
addEventListener('hashchange', () => { for (const id of drafts) if (!KEEP.includes(id)) drop(id); });

const api = window.M_API;
window.M_API = async function (method, url, body) {
  if (method === 'GET') return api(method, url, body);
  writing++;
  try {
    const r = await api(method, url, body);
    if (method === 'POST' && url === '/posts') drop('s-novo');
    if (location.hash.startsWith('#anunciar') && url.startsWith('/shop')) drop('s-anunciar');
    return r;
  } finally { writing--; }
};

function busy() {
  for (const id of KEEP) if (drafts.has(id) && empty(id)) drop(id);
  const w = document.getElementById('shw'), cin = document.getElementById('cin');
  return writing > 0 || picking || drafts.size > 0 || !!window.M_RECOVERY
    || !!(window.M_PLAYING && window.M_PLAYING()) // no meio de uma partida do jogo de quiz
    || !!(window.M_TRINCA_ON && window.M_TRINCA_ON()) // no meio de uma fase do Plantão de Três
    || !!(window.M_GIRO_ON && window.M_GIRO_ON()) // no meio de uma fase do Giro Vital
    || !!(window.M_RONDA_ON && window.M_RONDA_ON()) // no meio de uma partida da Ronda Vital
    || !!location.search      // voltando do Google ou de um link de e-mail: o login ainda está sendo concluído
    || !!(cin && cin.value)   // mensagem não enviada, mesmo com a conversa fechada
    || !!(w && !w.hidden && w.querySelector('input, textarea'));
}

// ---------- Versão aberta x versão publicada ----------
const OPENED = location.href.split('#')[0]; // endereço exato que foi aberto
const ownFiles = page => [page, ...[...document.querySelectorAll('script[src], link[rel="stylesheet"]')]
  .map(x => x.src || x.href).filter(x => new URL(x).origin === location.origin)];
async function signature(cache, signal) {
  const all = await Promise.all(ownFiles(cache === 'force-cache' ? OPENED : location.pathname).map(async f => {
    const r = await fetch(f, { cache, signal, headers: cache === 'no-cache' ? { 'x-conferir': '1' } : {} });
    if (!r.ok) throw new Error('sem resposta: ' + f);
    return r.text();
  }));
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(all.join('\0')));
  return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, '0')).join('');
}

let mine = null, last = 0, waiting = false, running = false;
async function check() {
  if (running || !mine || document.hidden || navigator.onLine === false) return;
  const t0 = Date.now();
  if (!waiting && t0 - last < EVERY) return;
  running = true;
  try {
    const now = await signature('no-cache', AbortSignal.timeout(LATE));
    last = Date.now();
    waiting = now !== mine;
    if (!waiting || busy()) return;
    if (Math.abs(last - (sessionStorage.getItem('m_upd') || 0)) < AGAIN) return;
    sessionStorage.setItem('m_upd', last);
    location.reload();
  } catch { /* sem internet: tenta na próxima vez */ } finally { running = false; }
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  check();
  if ('serviceWorker' in navigator) navigator.serviceWorker.getRegistration().then(r => r && r.update()).catch(() => {});
});
addEventListener('pageshow', e => { if (e.persisted) check(); });
addEventListener('online', check);
addEventListener('load', () => {
  // A cópia que o navegador acabou de abrir é a versão em uso.
  // Só confere depois que o login terminou de ser lido, para não recarregar no meio dele.
  signature('force-cache').then(async s => {
    mine = s;
    if (window.M_SB) await window.M_SB.auth.getSession().catch(() => {});
    setTimeout(check, 0); // app.js limpa o endereço logo depois do login
  }).catch(() => {});
});
})();
