'use strict';
// node supabase/gera-jogo.js
//   Refaz supabase/jogo.sql: só o que o jogo e o quiz mudam no banco, com trechos copiados do schema.sql. Rodar depois de mexer neles lá.
// node supabase/gera-jogo.js perguntas <arquivo.json> > /um/lugar/fora/do/repositorio.sql
//   Escreve o SQL que acrescenta ou corrige perguntas. O repositório é público: nem o arquivo de perguntas nem este SQL podem entrar nele.
const fs = require('node:fs'), path = require('node:path');
const D = __dirname;
function perguntas(l) {
  const rows = l.map(x => JSON.stringify({ id: x.id, kind: x.kind, topic: x.topic || '', sem: x.sem || null, level: x.level, subject: x.subject || '', q: x.q, options: x.options, answer: x.answer, explain: x.explain, img: x.img || '' }));
  if (rows.some(r => r.includes('$quiz$'))) throw new Error('texto inválido');
  return `-- Perguntas do jogo (NÃO colocar no repositório). Pode rodar de novo: atualiza as que mudaram e não mexe nas outras.
insert into public.game_questions(id, kind, topic, sem, level, subject, q, options, answer, explain, img)
select * from jsonb_to_recordset($quiz$[
${rows.join(',\n')}
]$quiz$::jsonb) as x(id text, kind text, topic text, sem int, level text, subject text, q text, options jsonb, answer int, explain text, img text)
on conflict (id) do update set kind = excluded.kind, topic = excluded.topic, sem = excluded.sem, level = excluded.level, subject = excluded.subject, q = excluded.q,
  options = excluded.options, answer = excluded.answer, explain = excluded.explain, img = excluded.img, active = true;
`;
}
function jogo() {
  const s = fs.readFileSync(path.join(D, 'schema.sql'), 'utf8');
  const cut = (a, b) => { const i = s.indexOf(a), j = s.indexOf(b, i); if (i < 0 || j < 0) throw new Error('trecho não encontrado: ' + a); return s.slice(i, j + b.length); };
  const fn = n => cut(`create or replace function public.${n}(`, 'end $$;');
  return ['-- Jogo de quiz: tudo o que ele muda no banco. Gerado por supabase/gera-jogo.js a partir do schema.sql: não edite à mão.\n-- Pode rodar de novo sem perder dados. Não traz perguntas (elas ficam só no banco).\n',
    cut('-- Jogo de quiz: rodada sozinho', '-- ---------- fim do jogo de quiz ----------'),
    cut('-- Quem acompanha uma publicação', 'revoke all on public.follows from anon, authenticated;'), // o _post consulta esta tabela
    ...['_post', 'create_post', 'vote', '_notice', 'ping'].map(fn),
    cut('do $$\ndeclare f record;', 'end $$;')].join('\n\n') + '\n';
}
module.exports = { perguntas, jogo };
if (require.main === module) {
  if (process.argv[2] === 'perguntas') process.stdout.write(perguntas(JSON.parse(fs.readFileSync(process.argv[3], 'utf8'))));
  else { fs.writeFileSync(path.join(D, 'jogo.sql'), jogo()); console.log('ok'); }
}
