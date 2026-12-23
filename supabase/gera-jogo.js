'use strict';
// Gera os arquivos do jogo a partir das fontes. Rodar depois de mexer em quiz/prontos.json ou na parte do jogo do schema.sql:
//   node supabase/gera-jogo.js
// - jogo-perguntas.sql: as perguntas de quiz/prontos.json (acrescentar perguntas = rodar só este arquivo no Supabase).
// - jogo.sql: só o que o jogo muda no banco, com trechos copiados do schema.sql, mais as perguntas.
const fs = require('node:fs'), path = require('node:path');
const D = __dirname;
function perguntas() {
  const l = JSON.parse(fs.readFileSync(path.join(D, '../quiz/prontos.json'), 'utf8'));
  const rows = l.map(x => JSON.stringify({ id: x.id, kind: x.kind, topic: x.topic || '', sem: x.sem || null, level: x.level, subject: x.subject || '', q: x.q, options: x.options, answer: x.answer, explain: x.explain, img: x.img || '' }));
  if (rows.some(r => r.includes('$quiz$'))) throw new Error('texto inválido');
  return `-- Perguntas do jogo de quiz. Gerado por supabase/gera-jogo.js a partir de quiz/prontos.json: não edite à mão.
-- Pode rodar de novo: atualiza as que mudaram e tira do sorteio as que saíram da lista.
with l as (select * from jsonb_to_recordset($quiz$[
${rows.join(',\n')}
]$quiz$::jsonb) as x(id text, kind text, topic text, sem int, level text, subject text, q text, options jsonb, answer int, explain text, img text)),
off as (update public.game_questions set active = false where id not in (select id from l))
insert into public.game_questions(id, kind, topic, sem, level, subject, q, options, answer, explain, img) select * from l
on conflict (id) do update set kind = excluded.kind, topic = excluded.topic, sem = excluded.sem, level = excluded.level, subject = excluded.subject, q = excluded.q,
  options = excluded.options, answer = excluded.answer, explain = excluded.explain, img = excluded.img, active = true;
`;
}
function jogo() {
  const s = fs.readFileSync(path.join(D, 'schema.sql'), 'utf8');
  const cut = (a, b) => { const i = s.indexOf(a), j = s.indexOf(b, i); if (i < 0 || j < 0) throw new Error('trecho não encontrado: ' + a); return s.slice(i, j + b.length); };
  return ['-- Jogo de quiz: tudo o que ele muda no banco. Gerado por supabase/gera-jogo.js a partir do schema.sql: não edite à mão.\n-- Pode rodar de novo sem perder dados.\n',
    cut('-- Jogo de quiz: rodada sozinho', '-- ---------- fim do jogo de quiz ----------'),
    cut('create or replace function public._notice(n public.notices)', 'end $$;'),
    cut('create or replace function public.ping(p_feed_seen', 'end $$;'),
    cut('do $$\ndeclare f record;', 'end $$;'),
    perguntas()].join('\n');
}
module.exports = { perguntas, jogo };
if (require.main === module) { fs.writeFileSync(path.join(D, 'jogo-perguntas.sql'), perguntas()); fs.writeFileSync(path.join(D, 'jogo.sql'), jogo()); console.log('ok'); }
