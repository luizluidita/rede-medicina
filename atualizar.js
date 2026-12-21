'use strict';
// Atualização automática: quando o app abre ou volta para a tela, compara os arquivos
// abertos com os do servidor e recarrega sozinho se houver versão nova.
// Nunca recarrega com algo sendo escrito ou enviado: espera a próxima vez que o app voltar.
// Não depende de número de versão: basta publicar os arquivos.
(() => {
const EVERY = 30e3;     // intervalo mínimo entre duas conferências
const LATE = 8e3;       // internet lenta: depois disso desiste, a pessoa já está usando; fica para a próxima
const AGAIN = 10 * 6e4; // não recarrega duas vezes seguidas pela mesma versão

// ---------- Há algo que se perderia? ----------
const drafts = new Set();             // telas com algo preenchido
const KEEP = ['s-novo', 's-anunciar']; // guardam o rascunho mesmo quando a pessoa troca de tela
const SKIP = ['s-buscar', 's-loja', 's-chat', 's-ajustes', 's-admin']; // só buscas e opções salvas na hora
let writing = 0;     // envios em andamento
let picking = false; // seletor de arquivo ou câmera aberto

function onEdit(e) {
  const t = e.target, s = t.closest && t.closest('.scr');
  if (t.type === 'file') picking = false;
  if (!s || SKIP.includes(s.id)) return;
  if (s.id === 's-conversa' || s.id === 's-perfil') { // o arquivo é enviado na hora; só o texto fica na tela
    if (t.type !== 'file') drafts[t.value ? 'add' : 'delete'](s.id);
  } else drafts.add(s.id);
}
document.addEventListener('input', onEdit, true);
document.addEventListener('change', onEdit, true);
document.addEventListener('submit', e => { if (e.target.id === 'cbar') drafts.delete('s-conversa'); });
document.addEventListener('pointerdown', () => { picking = false; }, true);
document.addEventListener('cancel', () => { picking = false; }, true);
document.addEventListener('click', e => { if (e.target.type === 'file') picking = true; }, true);
addEventListener('hashchange', () => { for (const id of drafts) if (!KEEP.includes(id)) drafts.delete(id); });

const api = window.M_API;
window.M_API = async function (method, url, body) {
  if (method === 'GET') return api(method, url, body);
  writing++;
  try {
    const r = await api(method, url, body);
    if (method === 'POST' && url === '/posts') drafts.delete('s-novo');
    if (location.hash.startsWith('#anunciar') && url.startsWith('/shop')) drafts.delete('s-anunciar');
    return r;
  } finally { writing--; }
};

function busy() {
  const w = document.getElementById('shw'), cin = document.getElementById('cin');
  return writing > 0 || picking || drafts.size > 0 || !!window.M_RECOVERY
    || !!(cin && cin.value && cin.offsetParent) // mensagem que voltou para o campo porque o envio falhou
    || !!(w && !w.hidden && w.querySelector('input, textarea'));
}

// ---------- Versão aberta x versão publicada ----------
const ownFiles = () => [location.pathname, ...[...document.querySelectorAll('script[src], link[rel="stylesheet"]')]
  .map(x => x.src || x.href).filter(x => new URL(x).origin === location.origin)];
async function signature(cache, signal) {
  const all = await Promise.all(ownFiles().map(async f => {
    const r = await fetch(f, { cache, signal });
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
    const [sig, at] = (sessionStorage.getItem('m_upd') || '').split(' ');
    if (sig === now && last - at < AGAIN) return;
    sessionStorage.setItem('m_upd', now + ' ' + last);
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
  signature('force-cache').then(s => { mine = s; return check(); }).catch(() => {});
});
})();
