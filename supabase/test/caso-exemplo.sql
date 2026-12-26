-- Casos inventados só para os testes. Os de verdade não ficam no repositório, que é público.
insert into public.caso_bank(id, track, subject, q, clues, options, answer, explain, active)
select t || i, t, 'Matéria ' || i, 'Qual é o diagnóstico?',
  (select jsonb_agg(format('Pista %s do caso %s%s.', g, t, i) order by g) from generate_series(1, 5) g),
  (select jsonb_agg(case when g = 0 then 'Certa' else 'Errada ' || g end order by g) from generate_series(0, 7) g), 0, 'Explicação do caso ' || t || i || '.', true
from unnest(array['base','clin','sem']) t, generate_series(1, 3) i
on conflict (id) do nothing;
