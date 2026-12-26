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

-- ---------- Ranking só do Plantão de Três: quem chegou à fase mais longe, na semana e no geral ----------
-- O jogo roda no aparelho, então a pontuação poderia ser inventada. O banco só confere o que dá: partida começada aqui, tempo mínimo
-- por fase e pontos possíveis para a fase. Por isso este ranking não vale prêmio, baú nem liga.
-- Quem saiu do ranking do quiz (game_stats.hidden) também não aparece aqui.
create table if not exists public.trinca_runs (user_id uuid primary key references public.profiles(id) on delete cascade, at bigint not null);
create table if not exists public.trinca_best (
  user_id uuid not null references public.profiles(id) on delete cascade,
  week date not null, far int not null, pts int not null, at bigint not null, primary key (user_id, week)
);
create index if not exists trinca_best_week on public.trinca_best(week, far desc, pts desc);
alter table public.trinca_runs enable row level security;
alter table public.trinca_best enable row level security;
revoke all on public.trinca_runs, public.trinca_best from anon, authenticated;

create or replace function public.trinca_start() returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _me();
begin
  perform _need_terms(me);
  insert into trinca_runs values (me.id, _now()) on conflict (user_id) do update set at = excluded.at;
  return '{"ok": true}';
end $$;
-- p_far = fase em que está, p_pts = pontos. Guarda a melhor partida da semana: fase, depois pontos; no empate, quem chegou antes.
create or replace function public.trinca_save(p_far int, p_pts int) returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _me(); t bigint := _now(); v_at bigint; wk date := _game_week();
begin
  select at into v_at from trinca_runs where user_id = me.id;
  if v_at is null or p_far is null or p_pts is null or p_far not between 1 and 500 or p_pts not between 0 and p_far * 20000 or t - v_at < (p_far - 1) * 4000::bigint then return '{"ok": false}'; end if;
  insert into trinca_best values (me.id, wk, p_far, p_pts, t) on conflict (user_id, week) do update set far = excluded.far, pts = excluded.pts, at = excluded.at
    where (excluded.far, excluded.pts) > (trinca_best.far, trinca_best.pts);
  return jsonb_build_object('ok', true, 'pos', (select (x->>'pos')::int from jsonb_array_elements(_trinca_rank(me.id, wk)) x where (x->>'me')::boolean));
end $$;
-- wk vazio = geral (a melhor semana de cada pessoa). Os 20 primeiros e a própria pessoa.
create or replace function public._trinca_rank(p_me uuid, wk date) returns jsonb language sql stable security definer set search_path = public as $$
  with b as (select distinct on (user_id) * from trinca_best where wk is null or week = wk order by user_id, far desc, pts desc, at),
    r as (select b.*, row_number() over (order by b.far desc, b.pts desc, b.at, b.user_id) k from b join profiles p on p.id = b.user_id and not p.banned left join game_stats s on s.user_id = b.user_id where not coalesce(s.hidden, false))
  select coalesce(jsonb_agg(jsonb_build_object('pos', r.k, 'far', r.far, 'pts', r.pts, 'me', r.user_id = p_me, 'user', jsonb_build_object('id', p.id, 'name', p.name, 'avatar', p.avatar_url, 'faculty', p.faculty)) order by r.k), '[]')
  from r join profiles p on p.id = r.user_id where r.k <= 20 or r.user_id = p_me
$$;
create or replace function public.trinca_rank(p_all boolean default false) returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _me();
begin
  return jsonb_build_object('list', _trinca_rank(me.id, case when not coalesce(p_all, false) then _game_week() end), 'hidden', exists (select 1 from game_stats where user_id = me.id and hidden));
end $$;
revoke all on function public.trinca_start(), public.trinca_save(int, int), public._trinca_rank(uuid, date), public.trinca_rank(boolean) from public, anon, authenticated;
grant execute on function public.trinca_start(), public.trinca_save(int, int), public.trinca_rank(boolean) to authenticated;
