-- Plantão de Três: a pergunta que decide se a pessoa volta ao jogo quando acabam as jogadas.
-- Rodar depois do schema.sql ou do jogo.sql (usa game_questions, _game_rested, _game_mark e _game_full). Pode rodar de novo sem perder dados.
--  * As perguntas são as do jogo de quiz. A certa e a explicação só saem depois da resposta.
--  * Uma pergunta por vez: pedir de novo sem responder devolve a mesma, para ninguém ficar trocando.
--  * Conta no máximo de perguntas do dia e no descanso de 30 dias, como no quiz. Não dá pontos, ficha nem baú, e não gasta rodada.
create table if not exists public.trinca_asks (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  qid text not null references public.game_questions(id) on delete cascade,
  ord jsonb not null,                 -- ordem das alternativas na tela
  opt int,                            -- resposta (vazio = ainda não respondeu)
  at bigint not null
);
alter table public.trinca_asks enable row level security;
revoke all on public.trinca_asks from anon, authenticated;

-- Pergunta do tema da fase (0 Corpo, 1 Digestório, 2 Esqueleto, 3 Sangue), mais difícil a cada volta (p_step = voltas já usadas).
-- Devolve vazio se a pessoa chegou ao máximo do dia; aí a tela usa uma pergunta própria.
create or replace function public.trinca_ask(p_theme int, p_step int default 0) returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _me(); a trinca_asks; q game_questions; lv text := case when coalesce(p_step, 0) < 1 then 'facil' when p_step < 3 then 'media' else 'dificil' end;
  sb text[] := case p_theme when 1 then array['Gastroenterologia','Fisiologia'] when 2 then array['Ossos e articulações'] when 3 then array['Hematologia','Imunologia','Histologia','Biologia celular'] else array['Anatomia','Fisiologia','Neuroanatomia'] end;
begin
  perform _need_terms(me);
  perform pg_advisory_xact_lock(hashtextextended('trinca' || me.id, 0));
  select * into a from trinca_asks where user_id = me.id and opt is null;
  if found then select * into q from game_questions where id = a.qid and active; end if;
  if q.id is null then
    if _game_full(me.id) then return '{}'; end if;
    select g.* into q from game_questions g left join _game_rested(array[me.id]) f(id) on f.id = g.id left join game_seen s on s.user_id = me.id and s.qid = g.id
      where g.active and g.kind in ('abcd','pistas') and not exists (select 1 from posts x where x.quiz_ref = g.id and not x.removed and _quiz_running(x))
      order by f.id is null, not (g.subject = any(sb) or g.topic = any(sb)), g.level <> lv, coalesce(s.at, 0), random() limit 1;
    if q.id is null then return '{}'; end if;
    insert into trinca_asks values (me.id, q.id, _game_ord(q.kind, q.options), null, _now()) on conflict (user_id) do update set qid = excluded.qid, ord = excluded.ord, opt = null, at = excluded.at returning * into a;
    perform _game_mark(me.id, q.id);
  end if;
  return jsonb_build_object('text', q.q, 'subject', q.subject, 'options', (select jsonb_agg(q.options->(o::int) order by k) from jsonb_array_elements_text(a.ord) with ordinality e(o, k)));
end $$;

-- Vale a primeira resposta; mandar de novo (internet ruim) devolve o mesmo resultado.
create or replace function public.trinca_answer(p_opt int) returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _me(); a trinca_asks; q game_questions; v_right int;
begin
  select * into a from trinca_asks where user_id = me.id for update;
  if not found then perform _fail('Peça a pergunta de novo.'); end if;
  if p_opt is null or p_opt not between 0 and jsonb_array_length(a.ord) - 1 then perform _fail('Alternativa inválida.'); end if;
  select * into q from game_questions where id = a.qid;
  select k - 1 into v_right from jsonb_array_elements_text(a.ord) with ordinality e(o, k) where o::int = q.answer;
  if a.opt is null then update trinca_asks set opt = p_opt where user_id = me.id; a.opt := p_opt; end if;
  return jsonb_build_object('opt', a.opt, 'right', v_right, 'ok', a.opt = v_right, 'explain', q.explain);
end $$;
revoke all on function public.trinca_ask(int, int), public.trinca_answer(int) from public, anon, authenticated;
grant execute on function public.trinca_ask(int, int), public.trinca_answer(int) to authenticated;
