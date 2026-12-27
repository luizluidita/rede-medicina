-- Caso da Semana: um paciente por semana em cada trilha, igual para todos, com até 5 pistas.
-- A semana vai de domingo a sábado e é guardada pelo domingo (caso_days.day). Até 27/12/2026 o caso era diário,
-- e aos domingos havia um a mais, a trilha 'sem', que valia o dobro: essas partidas continuam contando.
-- Rodar depois do schema.sql (usa _me, _now, _fail, _need_terms e _game_day). Pode rodar de novo sem perder dados.
-- Se o schema.sql for rodado outra vez, rode este arquivo em seguida: o schema.sql tira a permissão de quem não tem conta.
--  * Os casos NÃO ficam neste repositório, que é público. Entram direto na tabela caso_bank.
--  * Caso novo entra com active = false. Só vai para o sorteio depois da revisão de um médico ou professor.
--  * A semana vira à meia-noite de sábado para domingo, em São Paulo. O caso é sorteado quando a primeira pessoa abre; não há tarefa agendada.
--  * A pista seguinte só sai do banco depois de um palpite ou de "ver mais uma pista". Os dois gastam uma tentativa.
create table if not exists public.caso_bank (
  id text primary key,
  track text not null check (track in ('base','clin','sem')), -- base = 1º ao 5º semestre; clin = 6º em diante; sem = para todos os semestres, sai na trilha clínica
  subject text not null default '',
  q text not null,
  clues jsonb not null check (jsonb_array_length(clues) = 5),
  options jsonb not null check (jsonb_array_length(options) = 8),
  answer int not null check (answer between 0 and 7),
  explain text not null,
  active boolean not null default false
);
create table if not exists public.caso_days (
  day date not null,
  track text not null check (track in ('base','clin','sem')),
  n int not null,                    -- número do caso, para o resultado compartilhado
  case_id text not null references public.caso_bank(id),
  ord jsonb not null,                -- ordem das alternativas, igual para todos
  primary key (day, track)
);
create table if not exists public.caso_plays (
  day date not null,
  track text not null,
  user_id uuid not null references public.profiles(id) on delete cascade,
  picks jsonb not null default '[]', -- posição na tela de cada palpite; -1 = pediu mais uma pista
  won boolean not null default false,
  done_at bigint,
  primary key (day, track, user_id),
  foreign key (day, track) references public.caso_days(day, track) on delete cascade
);
-- Banco criado antes da trilha 'sem'.
alter table public.caso_bank drop constraint if exists caso_bank_track_check, add constraint caso_bank_track_check check (track in ('base','clin','sem'));
alter table public.caso_days drop constraint if exists caso_days_track_check, add constraint caso_days_track_check check (track in ('base','clin','sem'));
create index if not exists caso_plays_user on public.caso_plays(user_id, day desc);
do $$
declare t text;
begin
  foreach t in array array['caso_bank','caso_days','caso_plays'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;

-- O domingo que abriu a semana de hoje.
drop function if exists public._caso_sunday(date);
create or replace function public._caso_week() returns date language sql volatile as $$ select _game_day() - extract(dow from _game_day())::int $$;

-- Caso desta semana. Sorteia um que nunca saiu; se todos já saíram, volta o que saiu há mais tempo.
create or replace function public._caso_today(p_track text) returns public.caso_days language plpgsql security definer set search_path = public as $$
declare d caso_days; dt date := _caso_week(); c text;
begin
  if p_track is null or p_track not in ('base','clin') then perform _fail('Trilha inválida.'); end if;
  select * into d from caso_days where day = dt and track = p_track;
  if found then return d; end if;
  perform pg_advisory_xact_lock(7313);
  select * into d from caso_days where day = dt and track = p_track;
  if found then return d; end if;
  select b.id into c from caso_bank b left join caso_days x on x.case_id = b.id
    where b.active and (b.track = p_track or (p_track = 'clin' and b.track = 'sem')) group by b.id order by max(x.day) nulls first, random() limit 1;
  if c is null then return null; end if;
  insert into caso_days select dt, p_track, coalesce((select max(n) from caso_days where track = p_track), 0) + 1, c,
    (select jsonb_agg(i order by random()) from generate_series(0, 7) i) returning * into d;
  return d;
end $$;

-- Pontos de um caso: 500 na 1ª pista, 100 a menos a cada tentativa gasta. A trilha 'sem', que não sai mais, valia o dobro.
create or replace function public._caso_pts(p_track text, p_won boolean, p_k int) returns int language sql immutable as $$
  select case when p_won then (6 - p_k) * 100 * case when p_track = 'sem' then 2 else 1 end else 0 end
$$;

create or replace function public._caso_left() returns bigint language sql volatile as $$
  select ((extract(epoch from ((_caso_week() + 7)::timestamp at time zone 'America/Sao_Paulo')) * 1000)::bigint - _now())
$$;

-- O caso como a pessoa pode ver agora. A certa, a explicação e as outras pistas só vão no fim.
create or replace function public._caso_view(d public.caso_days, p_user uuid) returns jsonb language plpgsql security definer set search_path = public as $$
declare b caso_bank; p caso_plays; k int; o jsonb; tot int; worse int;
begin
  if d.day is null then return null; end if;
  select * into b from caso_bank where id = d.case_id;
  select * into p from caso_plays where day = d.day and track = d.track and user_id = p_user;
  k := coalesce(jsonb_array_length(p.picks), 0);
  o := jsonb_build_object('track', d.track, 'day', d.day, 'n', d.n, 'q', b.q, 'picks', coalesce(p.picks, '[]'), 'done', p.done_at is not null, 'won', coalesce(p.won, false),
    'options', (select jsonb_agg(b.options->(e::int) order by i) from jsonb_array_elements_text(d.ord) with ordinality x(e, i)),
    'clues', (select jsonb_agg(e order by i) from jsonb_array_elements(b.clues) with ordinality x(e, i) where i <= case when p.done_at is not null then 5 else least(5, k + 1) end));
  if p.done_at is null then return o; end if;
  -- Quem ficou abaixo: usou mais pistas ou não acertou.
  select count(*) filter (where user_id <> p_user), count(*) filter (where user_id <> p_user and p.won and (not won or jsonb_array_length(picks) > k)) into tot, worse
    from caso_plays where day = d.day and track = d.track and done_at is not null;
  return o || jsonb_build_object('pts', _caso_pts(d.track, p.won, k), 'subject', b.subject, 'explain', b.explain,
    'right', (select i - 1 from jsonb_array_elements_text(d.ord) with ordinality x(e, i) where e::int = b.answer),
    'players', tot + 1, 'better', case when tot >= 4 then round(100.0 * worse / tot) end,
    'dist', (select jsonb_agg((select count(*) from caso_plays y where y.day = d.day and y.track = d.track and y.done_at is not null and case when g = 6 then not y.won else y.won and jsonb_array_length(y.picks) = g end) order by g) from generate_series(1, 6) g));
end $$;

-- Semanas seguidas com pelo menos um caso terminado. Quem ainda não jogou nesta mantém a conta até sábado. Os casos diários antigos contam na semana deles.
create or replace function public._caso_streak(p_user uuid) returns int language sql volatile security definer set search_path = public as $$
  with d as (select distinct (day - extract(dow from day)::int) as w from caso_plays where user_id = p_user and done_at is not null),
  g as (select w, w + 7 * (row_number() over (order by w desc))::int as k from d)
  select coalesce((select count(*)::int from g where k = (select k from g order by w desc limit 1) and (select max(w) from d) >= _caso_week() - 7), 0)
$$;

-- Medalhas: [quanto já fez, quanto precisa]. As de quando o caso era diário (dias*, semana*, ouro) só aparecem para quem já ganhou.
-- Saem das partidas guardadas, então valem também para quem jogou antes de elas existirem.
create or replace function public._caso_medals(p_user uuid) returns jsonb language sql volatile security definer set search_path = public as $$
  with p as (select day, track, won, jsonb_array_length(picks) as k from caso_plays where user_id = p_user and done_at is not null),
  g as (select day - (row_number() over (order by day))::int as g from (select distinct day from p) d),
  s as (select coalesce(max(c), 0) as best from (select count(*) as c from g group by g) x),
  h as (select w - 7 * (row_number() over (order by w))::int as g from (select distinct day - extract(dow from day)::int as w from p) d),
  w as (select coalesce(max(c), 0) as best from (select count(*) as c from h group by g) x),
  c as (select count(*) as n, count(*) filter (where won) as won, count(*) filter (where won and k = 1) as k1, count(*) filter (where won and k <= 2) as k2, count(*) filter (where won and k = 5) as k5,
    count(*) filter (where won and track = 'sem') as sem, count(*) filter (where won and track = 'sem' and k <= 2) as sem2 from p),
  b as (select count(*) as n from (select day from p where won and track in ('base','clin') group by day having count(*) = 2) x)
  select jsonb_object_agg(m.k, jsonb_build_array(least(m.v, m.n), m.n)) from c, s, w, b, lateral (values
    ('estreia', c.n, 1, false), ('primeira', c.k1, 1, false), ('faro', c.k2, 5, false), ('fio', c.k5, 1, false), ('dobrado', b.n, 1, false), ('dez', c.won, 10, false),
    ('semanas2', w.best, 2, false), ('semanas4', w.best, 4, false), ('semanas12', w.best, 12, false),
    ('dias3', s.best, 3, true), ('dias7', s.best, 7, true), ('dias30', s.best, 30, true), ('semana', c.sem, 1, true), ('semana4', c.sem, 4, true), ('ouro', c.sem2, 1, true)) m(k, v, n, old)
    where not m.old or m.v >= m.n
$$;

create or replace function public._caso_home(p_user uuid) returns jsonb language sql volatile security definer set search_path = public as $$
  select jsonb_build_object('left', _caso_left(), 'streak', _caso_streak(p_user),
    'today', exists(select 1 from caso_plays where user_id = p_user and day >= _caso_week() and done_at is not null),
    'played', (select count(*) from caso_plays where user_id = p_user and done_at is not null),
    'won', (select count(*) from caso_plays where user_id = p_user and won),
    'points', (select coalesce(sum(_caso_pts(track, won, jsonb_array_length(picks))), 0) from caso_plays where user_id = p_user and done_at is not null),
    'medals', _caso_medals(p_user),
    'cases', jsonb_build_object('base', _caso_view(_caso_today('base'), p_user), 'clin', _caso_view(_caso_today('clin'), p_user)))
$$;

create or replace function public.caso_home() returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _me();
begin return _caso_home(me.id); end $$;

-- Palpite (0 a 7) ou mais uma pista (-1). p_step é quantas tentativas a tela já conhece: repetir o envio não gasta outra.
create or replace function public.caso_guess(p_track text, p_day date, p_step int, p_opt int) returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _me(); d caso_days; p caso_plays; k int; ok boolean; m0 jsonb; h jsonb;
begin
  perform _need_terms(me);
  if p_day is distinct from _caso_week() then perform _fail('Este caso terminou à meia-noite. Já tem um caso novo.'); end if;
  d := _caso_today(p_track);
  if d.day is null then perform _fail('Ainda não há caso esta semana. Volte mais tarde.'); end if;
  insert into caso_plays(day, track, user_id) values (d.day, d.track, me.id) on conflict do nothing;
  select * into p from caso_plays where day = d.day and track = d.track and user_id = me.id for update;
  k := jsonb_array_length(p.picks);
  if p.done_at is not null or p_step is distinct from k then return _caso_home(me.id); end if;
  if p_opt is null or p_opt not between -1 and 7 then perform _fail('Resposta inválida.'); end if;
  if p_opt = -1 and k >= 4 then perform _fail('Você já viu todas as pistas. Escolha uma resposta.'); end if;
  if p_opt >= 0 and p.picks @> to_jsonb(p_opt) then perform _fail('Você já tentou essa resposta.'); end if;
  ok := p_opt >= 0 and (d.ord->>p_opt)::int = (select answer from caso_bank where id = d.case_id);
  m0 := _caso_medals(me.id);
  update caso_plays set picks = picks || to_jsonb(p_opt), won = ok, done_at = case when ok or k = 4 then _now() end
    where day = d.day and track = d.track and user_id = me.id;
  h := _caso_home(me.id); -- new = medalhas ganhas com este palpite
  return h || jsonb_build_object('new', (select coalesce(jsonb_agg(key), '[]') from jsonb_each(h->'medals') where (value->>0)::int >= (value->>1)::int and (m0->key->>0)::int < (value->>1)::int));
end $$;

-- Para quem abriu o link sem ter conta: só a primeira pista e as alternativas.
create or replace function public.caso_preview() returns jsonb language sql volatile security definer set search_path = public as $$
  select jsonb_build_object('left', _caso_left(), 'cases', jsonb_build_object('base', _caso_view(_caso_today('base'), null), 'clin', _caso_view(_caso_today('clin'), null)))
$$;

do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname in ('_caso_week','_caso_pts','_caso_medals','_caso_today','_caso_left','_caso_view','_caso_streak','_caso_home','caso_home','caso_guess','caso_preview') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
  end loop;
end $$;
grant execute on function public.caso_home(), public.caso_guess(text, date, int, int), public.caso_preview() to authenticated;
grant execute on function public.caso_preview() to anon;
