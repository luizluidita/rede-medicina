-- Jogo de quiz: tudo o que ele muda no banco. Gerado por supabase/gera-jogo.js a partir do schema.sql: não edite à mão.
-- Pode rodar de novo sem perder dados.

-- Jogo de quiz: rodada sozinho e duelo entre dois estudantes
--  * O gabarito nunca vai para o aparelho antes da resposta: o banco entrega uma pergunta
--    por vez, marca o tempo dela, confere e só então devolve a certa e a explicação.
--  * O relógio de cada pergunta começa quando ela é entregue. Recarregar a página devolve
--    a mesma pergunta com o tempo que sobrou.
--  * Pontos: acerto vale de 1000 (na hora) a 500 (no fim do tempo), mais 100 por acerto
--    seguido a partir do segundo (até 500). Erro ou tempo esgotado vale 0.
--  * Trava sempre na mesma ordem: rodada, depois jogadores, depois placares por código.
--  * Sem tarefa agendada: prazos e virada de semana são resolvidos quando alguém usa o app.
--  * As perguntas vêm de supabase/jogo-perguntas.sql (gerado de quiz/prontos.json).
-- =====================================================================
create table if not exists public.game_questions (
  id text primary key,
  kind text not null check (kind in ('abcd','vf','foto','pistas')),
  topic text not null default '',    -- vazio = Variadas
  sem int,
  level text not null default '',
  subject text not null default '',
  q text not null,
  options jsonb not null,
  answer int not null,
  explain text not null default '',
  img text not null default '',
  active boolean not null default true
);
create table if not exists public.game_rounds (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('solo','duel')),
  theme text not null default '',    -- '' tudo, 'sem:1' semestre, 'Variadas' ou o tema
  qs jsonb not null,                 -- [{"id": pergunta, "ord": ordem das alternativas}], igual para os dois
  n int not null,
  status text not null check (status in ('wait','live','done','quit','declined','cancelled','expired')),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  pair text,                         -- os dois códigos, para existir só um duelo aberto por dupla
  rematch_of bigint unique references public.game_rounds(id) on delete set null,
  created_at bigint not null,
  expires_at bigint not null,        -- até quando dá para começar
  ended_at bigint
);
create unique index if not exists game_rounds_pair on public.game_rounds(pair) where status in ('wait','live');
create index if not exists game_rounds_owner on public.game_rounds(owner_id, created_at desc);
create table if not exists public.game_players (
  round_id bigint not null references public.game_rounds(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  starts_at bigint,                  -- fim da contagem 3, 2, 1
  limit_at bigint,                   -- depois disso a partida desta pessoa fecha sozinha
  pos int not null default 0,        -- perguntas já respondidas
  asked_at bigint,                   -- quando a pergunta atual foi entregue
  points int not null default 0,
  combo int not null default 0,
  best int not null default 0,
  hits int not null default 0,
  done_at bigint,
  quit boolean not null default false,
  seen_at bigint not null default 0, -- última vez que a tela da partida falou com o banco
  result text not null default '' check (result in ('','win','loss','draw')),
  xp int not null default 0,
  xp_before int not null default 0,
  counted boolean not null default false, -- entrou no ranking da semana
  medals jsonb not null default '[]',
  primary key (round_id, user_id)
);
create index if not exists game_players_user on public.game_players(user_id, round_id desc);
create index if not exists game_players_open on public.game_players(user_id) where done_at is null;
create table if not exists public.game_answers (
  round_id bigint not null,
  user_id uuid not null,
  pos int not null,
  qid text not null,
  opt int,                           -- posição mostrada na tela; null = tempo esgotado
  ok boolean not null,
  ms int not null,
  points int not null,
  combo int not null,
  at bigint not null,
  primary key (round_id, user_id, pos),
  foreign key (round_id, user_id) references public.game_players(round_id, user_id) on delete cascade
);
create index if not exists game_answers_user on public.game_answers(user_id, qid, at desc);
create table if not exists public.game_stats (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  xp int not null default 0,
  rounds int not null default 0,
  wins int not null default 0,
  losses int not null default 0,
  draws int not null default 0,
  best int not null default 0,       -- maior sequência de acertos
  streak int not null default 0,
  streak_best int not null default 0,
  last_day date,
  day_rounds int not null default 0, -- rodadas do último dia (as que contam no ranking têm limite)
  league int not null default 0,     -- 0 bronze, 1 prata, 2 ouro, 3 diamante
  league_note jsonb,                 -- subiu ou desceu na última virada
  medals jsonb not null default '{}'
);
create table if not exists public.game_weeks (
  week date not null,
  user_id uuid not null references public.profiles(id) on delete cascade,
  xp int not null default 0,
  at bigint not null,                -- quem chegou antes ao mesmo total fica na frente
  primary key (week, user_id)
);
do $$
declare t text;
begin
  foreach t in array array['game_questions','game_rounds','game_players','game_answers','game_stats','game_weeks'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;
alter table public.notices drop constraint if exists notices_kind_check;
alter table public.notices add constraint notices_kind_check check (kind in ('comment','like','order','payout','seal','duel'));

-- Dia e semana (começa na segunda) no horário de São Paulo.
create or replace function public._game_day() returns date language sql volatile as
$$ select (to_timestamp(_now() / 1000.0) at time zone 'America/Sao_Paulo')::date $$;
create or replace function public._game_week() returns date language sql volatile as
$$ select date_trunc('week', _game_day()::timestamp)::date $$;
create or replace function public._game_level(xp int) returns int language sql immutable as
$$ select floor((1 + sqrt(1 + 4 * greatest(xp, 0) / 50.0)) / 2)::int $$;  -- nível N começa em 50 x N x (N - 1)
create or replace function public._game_theme(q public.game_questions, p_theme text) returns boolean language sql immutable as $$
  select q.active and case when p_theme = '' then true when p_theme = 'Variadas' then q.topic = '' when p_theme like 'sem:%' then 'sem:' || q.sem = p_theme else q.topic = p_theme end
$$;

-- Virada da semana: em cada liga, sobem os 3 primeiros (ou 20%, se for mais) com pelo menos
-- 100 XP; nas ligas com 10 ou mais jogando, descem os 20% do fim. Quem não jogou fica onde está.
create or replace function public._game_settle() returns void language plpgsql security definer set search_path = public as $$
declare wk date := _game_week(); old date := (select value::date from settings where key = 'game_week');
begin
  if old >= wk then return; end if;
  perform pg_advisory_xact_lock(7312);
  select value::date into old from settings where key = 'game_week';
  if old >= wk then return; end if;
  if old is not null then
    perform 1 from game_stats s join game_weeks w on w.user_id = s.user_id and w.week = old order by s.user_id for update of s;
    with r as (
      select s.user_id, s.league, w.xp, row_number() over (partition by s.league order by w.xp desc, w.at, s.user_id) k, count(*) over (partition by s.league) c
      from game_weeks w join game_stats s on s.user_id = w.user_id join profiles p on p.id = w.user_id and not p.banned where w.week = old and w.xp > 0
    ), m as (
      select user_id, k, league, case when league < 3 and xp >= 100 and k <= greatest(3, ceil(c * .2)) then league + 1
        when league > 0 and c >= 10 and k > c - ceil(c * .2) then league - 1 else league end as nl from r
    )
    update game_stats s set league = m.nl, league_note = case when m.nl <> m.league then jsonb_build_object('week', wk, 'from', m.league, 'to', m.nl, 'pos', m.k) end
    from m where m.user_id = s.user_id;
  end if;
  insert into settings values ('game_week', wk::text) on conflict (key) do update set value = excluded.value;
end $$;

-- Sorteia as perguntas: primeiro as que ninguém da partida viu há mais tempo, deixando por último
-- as de quiz que ainda está valendo ponto na Comunidade. Vai das fáceis para as difíceis.
create or replace function public._game_pick(p_theme text, p_users uuid[]) returns jsonb language plpgsql security definer set search_path = public as $$
declare out jsonb;
begin
  with c as (
    select g.*, coalesce((select max(a.at) from game_answers a where a.user_id = any(p_users) and a.qid = g.id), 0) / 3600000 as seen,
      exists(select 1 from posts x where x.quiz_ref = g.id and not x.removed and _quiz_running(x)) as open, random() as rnd
    from game_questions g where _game_theme(g, p_theme)
  ), t as (select * from c order by open, seen, rnd limit 10)
  select jsonb_agg(jsonb_build_object('id', t.id, 'ord', case when t.kind = 'vf' then '[0,1]'::jsonb
    else (select jsonb_agg(i order by random()) from generate_series(0, jsonb_array_length(t.options) - 1) i) end)
    order by case t.level when 'facil' then 0 when 'dificil' then 2 else 1 end, t.rnd) into out from t;
  if coalesce(jsonb_array_length(out), 0) < 5 then perform _fail('Este tema ainda tem poucas perguntas. Escolha outro.'); end if;
  return out;
end $$;

-- Pergunta como aparece na tela. Com p_full vai também a certa e a explicação.
create or replace function public._game_q(r public.game_rounds, p_pos int, p_full boolean) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('pos', p_pos, 'kind', q.kind, 'text', q.q, 'img', q.img, 'level', q.level, 'subject', q.subject,
    'options', (select jsonb_agg(q.options->(o::int) order by k) from jsonb_array_elements_text(x.v->'ord') with ordinality e(o, k)))
    || case when p_full then jsonb_build_object('explain', q.explain,
      'right', (select k - 1 from jsonb_array_elements_text(x.v->'ord') with ordinality e(o, k) where o::int = q.answer)) else '{}' end
  from (select r.qs->p_pos as v) x join game_questions q on q.id = x.v->>'id'
$$;

-- Medalhas que a pessoa acabou de merecer (só as novas).
create or replace function public._game_medals(s public.game_stats, r public.game_rounds, p public.game_players) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare k text[] := '{}';
begin
  if s.rounds >= 1 then k := k || 'estreia'::text; end if;
  if s.wins >= 1 then k := k || 'vitoria'::text; end if;
  if s.best >= 5 then k := k || 'combo5'::text; end if;
  if s.best >= 10 then k := k || 'combo10'::text; end if;
  if p.pos = r.n and p.hits = r.n and r.n >= 8 then k := k || 'perfeita'::text; end if;
  if (select count(*) from game_answers a where a.round_id = r.id and a.user_id = p.user_id and a.ok and a.ms < 4000) >= 5 then k := k || 'raio'::text; end if;
  if s.streak >= 3 then k := k || 'dias3'::text; end if;
  if s.streak >= 7 then k := k || 'dias7'::text; end if;
  if s.wins >= 10 then k := k || 'duelos10'::text; end if;
  if (select count(distinct a.qid) from game_answers a join game_questions q on q.id = a.qid where a.user_id = p.user_id and a.ok and q.topic = 'Coração') >= 20 then k := k || 'coracao'::text; end if;
  return coalesce((select jsonb_agg(x) from unnest(k) x where not s.medals ? x), '[]');
end $$;
create or replace function public._game_give(p_round bigint, p_user uuid, p_medals jsonb) returns void language sql security definer set search_path = public as $$
  update game_stats set medals = medals || coalesce((select jsonb_object_agg(x, _now()) from jsonb_array_elements_text(p_medals) x), '{}') where user_id = p_user;
  update game_players set medals = medals || p_medals where round_id = p_round and user_id = p_user;
$$;

-- Fecha o duelo quando os dois terminaram. Quem saiu no meio perde de quem ficou.
create or replace function public._game_close(p_round bigint) returns void language plpgsql security definer set search_path = public as $$
declare r game_rounds; a game_players; b game_players; w uuid; x game_players; s game_stats; m jsonb; v int;
begin
  select * into r from game_rounds where id = p_round;
  select * into a from game_players where round_id = r.id and user_id = r.owner_id;
  select * into b from game_players where round_id = r.id and user_id <> r.owner_id;
  w := case when a.quit and b.quit then null when a.quit then b.user_id when b.quit then a.user_id
    when a.points > b.points then a.user_id when b.points > a.points then b.user_id end;
  update game_rounds set status = 'done', ended_at = _now() where id = r.id;
  for x in select * from game_players where round_id = r.id order by user_id loop
    v := case when x.quit or x.hits = 0 then 0 when x.user_id = w then 20 when w is null then 10 else 0 end;
    update game_players set result = case when w is null then 'draw' when x.user_id = w then 'win' else 'loss' end, xp = xp + v where round_id = r.id and user_id = x.user_id;
    update game_stats set xp = xp + v, wins = wins + (x.user_id is not distinct from w)::int, losses = losses + (w is not null and x.user_id <> w)::int, draws = draws + (w is null)::int
      where user_id = x.user_id returning * into s;
    if x.counted and v > 0 then
      insert into game_weeks values (_game_week(), x.user_id, v, _now()) on conflict (week, user_id) do update set xp = game_weeks.xp + excluded.xp, at = excluded.at;
    end if;
    m := _game_medals(s, r, x); if m <> '[]' then perform _game_give(r.id, x.user_id, m); end if;
    if x.seen_at < _now() - 8000 then perform _game_notify(x.user_id, r.id); end if; -- quem está com a partida aberta já vê o resultado
  end loop;
end $$;

-- Termina a partida de uma pessoa: pontos viram XP, dias seguidos, ranking da semana e medalhas.
-- Chamar com a rodada travada (for update).
create or replace function public._game_finish(p_round bigint, p_user uuid, p_quit boolean) returns void language plpgsql security definer set search_path = public as $$
declare r game_rounds; p game_players; s game_stats; full_ boolean; v int := 0; d date := _game_day(); m jsonb; other game_players;
begin
  select * into r from game_rounds where id = p_round;
  select * into p from game_players where round_id = p_round and user_id = p_user;
  if p.done_at is not null then return; end if;
  perform _game_settle();
  insert into game_stats(user_id) select user_id from game_players where round_id = r.id order by user_id on conflict do nothing;
  perform 1 from game_stats where user_id in (select user_id from game_players where round_id = r.id) order by user_id for update;
  select * into s from game_stats where user_id = p_user;
  full_ := p.pos >= r.n;
  if not p_quit and p.hits > 0 then v := round(p.points / 100.0) + case when full_ then 10 else 0 end + case when full_ and p.hits = r.n then 20 else 0 end; end if;
  if full_ then
    if s.last_day is distinct from d then
      s.streak := case when s.last_day = d - 1 then s.streak + 1 else 1 end; s.day_rounds := 0; s.last_day := d;
    end if;
    s.day_rounds := s.day_rounds + 1; s.rounds := s.rounds + 1;
  end if;
  p.counted := full_ and s.day_rounds <= 10; -- só as 10 primeiras rodadas do dia valem no ranking
  update game_players set done_at = _now(), asked_at = null, quit = p_quit, xp = v, xp_before = s.xp, counted = p.counted where round_id = r.id and user_id = p_user returning * into p;
  update game_stats set xp = xp + v, rounds = s.rounds, best = greatest(best, p.best), streak = s.streak, streak_best = greatest(streak_best, s.streak), last_day = s.last_day, day_rounds = s.day_rounds
    where user_id = p_user returning * into s;
  if p.counted and v > 0 then
    insert into game_weeks values (_game_week(), p_user, v, _now()) on conflict (week, user_id) do update set xp = game_weeks.xp + excluded.xp, at = excluded.at;
  end if;
  m := _game_medals(s, r, p); if m <> '[]' then perform _game_give(r.id, p_user, m); end if;
  if r.kind = 'solo' then update game_rounds set status = case when full_ then 'done' else 'quit' end, ended_at = _now() where id = r.id; return; end if;
  select * into other from game_players where round_id = r.id and user_id <> p_user;
  if other.done_at is not null then perform _game_close(r.id);
  elsif other.starts_at is null then
    if p_quit then update game_rounds set status = 'cancelled', ended_at = _now() where id = r.id; update notices set seen = true where user_id = other.user_id and kind = 'duel' and ref = r.id;
    else perform _game_notify(other.user_id, r.id); end if; -- "já jogou, é a sua vez"
  end if;
end $$;

-- Resolve prazos de uma rodada. Trava a rodada só quando há algo a fazer.
create or replace function public._game_check(p_round bigint) returns void language plpgsql security definer set search_path = public as $$
declare r game_rounds; x record; t bigint := _now();
begin
  if not exists (select 1 from game_rounds g join game_players p on p.round_id = g.id where g.id = p_round and g.status in ('wait','live') and p.done_at is null and (
    (p.starts_at is null and t > g.expires_at) or t > p.limit_at
    or (p.starts_at is not null and p.seen_at < t - 60000 and exists (select 1 from game_players o where o.round_id = g.id and o.user_id <> p.user_id and o.done_at is not null and o.done_at < t - 5000)))) then return; end if;
  select * into r from game_rounds where id = p_round for update;
  if r.status not in ('wait','live') then return; end if;
  -- Quem começou e passou do prazo, ou sumiu por 1 minuto com o outro já esperando, fecha com os pontos que fez.
  for x in select p.* from game_players p where p.round_id = r.id and p.done_at is null and p.starts_at is not null and (t > p.limit_at
    or (p.seen_at < t - 60000 and exists (select 1 from game_players o where o.round_id = r.id and o.user_id <> p.user_id and o.done_at is not null))) order by p.user_id loop
    perform _game_finish(r.id, x.user_id, false);
  end loop;
  if t > r.expires_at and exists (select 1 from game_players where round_id = r.id and starts_at is null)
    and not exists (select 1 from game_players where round_id = r.id and starts_at is not null and done_at is null) then
    update game_rounds set status = 'expired', ended_at = t where id = r.id and status in ('wait','live');
    for x in select * from game_players where round_id = r.id loop
      if x.done_at is not null then perform _game_notify(x.user_id, r.id); else update notices set seen = true where user_id = x.user_id and kind = 'duel' and ref = r.id; end if;
    end loop;
  end if;
end $$;
create or replace function public._game_sweep(p_user uuid) returns void language plpgsql security definer set search_path = public as $$
declare x record;
begin
  for x in select g.id from game_players p join game_rounds g on g.id = p.round_id where p.user_id = p_user and g.status in ('wait','live') order by g.id loop perform _game_check(x.id); end loop;
end $$;

-- Aviso no sino e no celular. O texto é montado por _notice_duel, conforme o momento do duelo.
create or replace function public._game_notify(p_user uuid, p_round bigint) returns void language plpgsql security definer set search_path = public as $$
begin perform _notify_push(p_user, 'duel', p_round);
exception when others then raise warning 'aviso: %', sqlerrm; end $$;
create or replace function public._game_theme_name(t text) returns text language sql immutable as
$$ select case when t = '' then 'Tudo misturado' when t like 'sem:%' then substr(t, 5) || 'º semestre' when t = 'Variadas' then 'Perguntas variadas' else t end $$;
create or replace function public._notice_duel(n public.notices) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r game_rounds; a game_players; b game_players; u profiles; who text; txt text; sub text;
begin
  select * into r from game_rounds where id = n.ref;
  select * into a from game_players where round_id = r.id and user_id = n.user_id;
  select * into b from game_players where round_id = r.id and user_id <> n.user_id;
  select * into u from profiles where id = b.user_id and not banned;
  if a.user_id is null or u.id is null then return null; end if;
  who := u.name; sub := 'Quiz · ' || _game_theme_name(r.theme);
  if r.status in ('wait','live') then
    if a.starts_at is not null then return null; end if;
    if r.owner_id = u.id then txt := 'desafiou você para um duelo'; if b.done_at is not null then sub := sub || ' · já jogou, é a sua vez'; end if;
    elsif b.done_at is not null then txt := 'aceitou o duelo e já jogou. É a sua vez'; else return null; end if;
  elsif r.status = 'done' then
    if a.result = 'draw' then txt := 'empatou o duelo com você'; elsif a.result = 'win' then who := 'Você venceu'; txt := 'o duelo contra ' || u.name; else txt := 'venceu o duelo contra você'; end if;
    sub := 'Placar: ' || a.points || ' x ' || b.points;
  elsif r.status = 'declined' and r.owner_id = n.user_id then txt := 'não quis o duelo desta vez';
  elsif r.status = 'expired' and a.done_at is not null then txt := 'não jogou o duelo a tempo';
  else return null; end if;
  return jsonb_build_object('id', n.id, 'kind', n.kind, 'who', who, 'text', txt, 'sub', sub, 'url', 'jogo/' || r.id, 'icon', 'swords', 'at', n.updated_at, 'new', not n.seen,
    'user', jsonb_build_object('id', u.id, 'avatar', u.avatar_url));
end $$;
-- Convites para o número da barra e a faixa "desafiou você". Nunca derruba o ping.
create or replace function public._game_ping(p_user uuid) returns jsonb language plpgsql security definer set search_path = public as $$
declare out jsonb;
begin
  perform _game_sweep(p_user);
  select jsonb_build_object('duels', count(*), 'duel', (array_agg(jsonb_build_object('id', g.id, 'name', u.name, 'avatar', u.avatar_url, 'uid', u.id, 'live', o.starts_at is null and o.seen_at > _now() - 7000) order by g.id desc))[1]) into out
  from game_players p join game_rounds g on g.id = p.round_id and g.kind = 'duel' and g.status in ('wait','live') join game_players o on o.round_id = g.id and o.user_id <> p.user_id join profiles u on u.id = o.user_id and not u.banned
  where p.user_id = p_user and p.starts_at is null and (g.owner_id <> p_user or o.done_at is not null);
  return out;
exception when others then raise warning 'jogo: %', sqlerrm; return '{}';
end $$;

create or replace function public._game_stats(uid uuid) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare s game_stats; l int; d date := _game_day();
begin
  select * into s from game_stats where user_id = uid;
  l := _game_level(coalesce(s.xp, 0));
  return jsonb_build_object('xp', coalesce(s.xp, 0), 'level', l, 'from', 50 * l * (l - 1), 'to', 50 * l * (l + 1), 'rounds', coalesce(s.rounds, 0), 'wins', coalesce(s.wins, 0), 'losses', coalesce(s.losses, 0), 'draws', coalesce(s.draws, 0),
    'best', coalesce(s.best, 0), 'streak', case when s.last_day >= d - 1 then s.streak else 0 end, 'today', coalesce(s.last_day = d, false), 'streak_best', coalesce(s.streak_best, 0),
    'league', coalesce(s.league, 0), 'note', case when s.league_note->>'week' = _game_week()::text then s.league_note end, 'medals', coalesce(s.medals, '{}'));
end $$;

-- O adversário. Se ele terminou antes de eu começar, mostra o placar dele na mesma altura da partida (sem entregar o final).
create or replace function public._game_rival(r public.game_rounds, me public.profiles) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare a game_players; b game_players; u profiles; ghost boolean;
begin
  if r.kind <> 'duel' then return null; end if;
  select * into a from game_players where round_id = r.id and user_id = me.id;
  select * into b from game_players where round_id = r.id and user_id <> me.id;
  select * into u from profiles where id = b.user_id;
  ghost := b.done_at is not null and a.done_at is null and (a.starts_at is null or b.done_at <= a.starts_at);
  return jsonb_build_object('user', jsonb_build_object('id', u.id, 'name', u.name, 'avatar', u.avatar_url, 'faculty', u.faculty), 'ghost', ghost,
    'answered', case when ghost then least(a.pos, b.pos) else b.pos end,
    'points', case when ghost then (select coalesce(sum(points), 0) from game_answers where round_id = r.id and user_id = b.user_id and pos < a.pos) else b.points end,
    'hits', case when a.done_at is not null then b.hits end, 'started', b.starts_at is not null, 'done', b.done_at is not null, 'quit', b.quit and not ghost,
    'here', b.seen_at > _now() - 7000);
end $$;

create or replace function public._game_get(p_round bigint, me public.profiles) returns public.game_rounds language plpgsql security definer set search_path = public as $$
declare r game_rounds;
begin
  select g.* into r from game_rounds g join game_players p on p.round_id = g.id and p.user_id = me.id where g.id = p_round;
  if r.id is null then perform _fail('Partida não encontrada.'); end if;
  return r;
end $$;
-- Resposta gravada: o que a tela mostra depois de responder.
create or replace function public._game_res(r public.game_rounds, p_user uuid, p_pos int) returns jsonb language sql stable security definer set search_path = public as $$
  select _game_q(r, p_pos, true) || jsonb_build_object('opt', a.opt, 'ok', a.ok, 'ms', a.ms, 'points', a.points, 'combo', a.combo) from game_answers a where a.round_id = r.id and a.user_id = p_user and a.pos = p_pos
$$;

-- Tudo o que a tela da partida precisa. Não entrega pergunta nova (isso é game_next).
create or replace function public._game_state(p_round bigint, me public.profiles) returns jsonb language plpgsql security definer set search_path = public as $$
declare r game_rounds; p game_players; t bigint := _now(); out jsonb;
begin
  r := _game_get(p_round, me);
  update game_players set seen_at = t where round_id = r.id and user_id = me.id returning * into p;
  update notices set seen = true where user_id = me.id and kind = 'duel' and ref = r.id and not seen;
  out := jsonb_build_object('id', r.id, 'kind', r.kind, 'theme', r.theme, 'theme_name', _game_theme_name(r.theme), 'n', r.n, 'status', r.status, 'owner', r.owner_id = me.id, 'left', greatest(r.expires_at - t, 0),
    'pos', p.pos, 'points', p.points, 'combo', p.combo, 'best', p.best, 'hits', p.hits, 'started', p.starts_at is not null, 'starts_in', greatest(p.starts_at - t, 0), 'done', p.done_at is not null, 'quit', p.quit,
    'rival', _game_rival(r, me));
  if p.done_at is null and p.asked_at is not null then
    out := out || jsonb_build_object('q', _game_q(r, p.pos, false) || jsonb_build_object('left', greatest(20000 - (t - p.asked_at), 0)));
  end if;
  if p.done_at is null then -- para as fotos já estarem no aparelho quando a pergunta chegar
    out := out || jsonb_build_object('imgs', (select coalesce(jsonb_agg(q.img order by q.img), '[]') from jsonb_array_elements(r.qs) x join game_questions q on q.id = x->>'id' where q.img <> ''));
  else
    out := out || jsonb_build_object('result', p.result, 'xp', p.xp, 'xp_before', p.xp_before, 'counted', p.counted, 'medals', p.medals, 'stats', _game_stats(me.id),
      'review', (select coalesce(jsonb_agg(_game_res(r, me.id, a.pos) order by a.pos), '[]') from game_answers a where a.round_id = r.id and a.user_id = me.id),
      'rematch', (select x.id from game_rounds x where x.rematch_of = r.id and x.status in ('wait','live')));
  end if;
  return out;
end $$;

-- ---------- Funções que o app chama ----------
create or replace function public.game_home() returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _me(); wk date; lg int;
begin
  perform _need_terms(me);
  perform _game_sweep(me.id); perform _game_settle();
  wk := _game_week(); lg := coalesce((select league from game_stats where user_id = me.id), 0);
  return jsonb_build_object('me', _game_stats(me.id),
    'themes', (select coalesce(jsonb_agg(jsonb_build_object('k', k, 'name', _game_theme_name(k), 'n', n) order by o, k), '[]') from (
      select '' k, 0 o, count(*) n from game_questions where active
      union all select 'sem:' || sem, 1, count(*) from game_questions where active and sem is not null group by sem
      union all select topic, 2, count(*) from game_questions where active and topic <> '' group by topic
      union all select 'Variadas', 3, count(*) from game_questions where active and topic = '') x where n >= 5),
    'solo', (select jsonb_build_object('id', g.id, 'pos', p.pos, 'n', g.n, 'theme_name', _game_theme_name(g.theme)) from game_rounds g join game_players p on p.round_id = g.id where p.user_id = me.id and g.kind = 'solo' and g.status = 'live' order by g.id desc limit 1),
    'open', (select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'theme_name', _game_theme_name(g.theme), 'owner', g.owner_id = me.id, 'started', p.starts_at is not null, 'done', p.done_at is not null, 'left', greatest(g.expires_at - _now(), 0), 'rival', _game_rival(g, me)) order by (p.starts_at is null and g.owner_id <> me.id) desc, g.id desc), '[]')
      from game_rounds g join game_players p on p.round_id = g.id join game_players o on o.round_id = g.id and o.user_id <> me.id join profiles u on u.id = o.user_id and not u.banned where p.user_id = me.id and g.kind = 'duel' and g.status in ('wait','live')),
    'past', (select coalesce(jsonb_agg(x.j order by x.id desc), '[]') from (select g.id, jsonb_build_object('id', g.id, 'result', p.result, 'points', p.points, 'at', g.ended_at, 'theme_name', _game_theme_name(g.theme), 'rival', _game_rival(g, me)) j
      from game_rounds g join game_players p on p.round_id = g.id where p.user_id = me.id and g.kind = 'duel' and g.status = 'done' order by g.id desc limit 5) x),
    'week_left', (extract(epoch from ((wk + 7)::timestamp at time zone 'America/Sao_Paulo')) * 1000)::bigint - _now(),
    'rank', _game_rank(me, wk, null), 'rank_lg', _game_rank(me, wk, lg));
end $$;
create or replace function public._game_rank(me public.profiles, wk date, lg int) returns jsonb language sql stable security definer set search_path = public as $$
  with r as (select w.user_id, w.xp, coalesce(s.league, 0) league, _game_level(s.xp) lv, row_number() over (order by w.xp desc, w.at, w.user_id) k, count(*) over () c
    from game_weeks w join profiles p on p.id = w.user_id and not p.banned left join game_stats s on s.user_id = w.user_id where w.week = wk and w.xp > 0 and (lg is null or coalesce(s.league, 0) = lg))
  select coalesce(jsonb_agg(jsonb_build_object('pos', r.k, 'of', r.c, 'xp', r.xp, 'league', r.league, 'level', r.lv, 'me', r.user_id = me.id, 'user', jsonb_build_object('id', p.id, 'name', p.name, 'avatar', p.avatar_url, 'faculty', p.faculty)) order by r.k), '[]')
  from r join profiles p on p.id = r.user_id where r.k <= 20 or r.user_id = me.id
$$;

create or replace function public._game_new(p_kind text, p_theme text, me public.profiles, p_other uuid, p_rematch bigint) returns bigint language plpgsql security definer set search_path = public as $$
declare v_id bigint; v_qs jsonb := _game_pick(p_theme, case when p_other is null then array[me.id] else array[me.id, p_other] end); t bigint := _now();
begin
  insert into game_rounds(kind, theme, qs, n, status, owner_id, pair, rematch_of, created_at, expires_at)
  values (p_kind, p_theme, v_qs, jsonb_array_length(v_qs), case when p_kind = 'solo' then 'live' else 'wait' end, me.id,
    case when p_other is not null then least(me.id, p_other) || '|' || greatest(me.id, p_other) end, p_rematch, t, t + 48 * 3600000::bigint) returning id into v_id;
  insert into game_players(round_id, user_id, seen_at) values (v_id, me.id, t);
  if p_other is not null then insert into game_players(round_id, user_id) values (v_id, p_other); end if;
  return v_id;
end $$;
create or replace function public.game_solo(p_theme text default '') returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _me(); x record; v_id bigint;
begin
  perform _need_terms(me); perform pg_advisory_xact_lock(7313, hashtext(me.id::text)); -- dois toques não abrem duas rodadas
  select g.id into v_id from game_rounds g where g.owner_id = me.id and g.kind = 'solo' and g.status = 'live' and g.theme = coalesce(p_theme, '') and g.created_at > _now() - 3000 order by g.id desc limit 1;
  if v_id is null then
    for x in select id from game_rounds where owner_id = me.id and kind = 'solo' and status = 'live' for update loop perform _game_finish(x.id, me.id, true); end loop;
    v_id := _game_new('solo', coalesce(p_theme, ''), me, null, null);
    update game_players set starts_at = _now() + 3500, limit_at = _now() + 1800000 where round_id = v_id;
  end if;
  return _game_state(v_id, me);
end $$;

create or replace function public._game_challenge(me public.profiles, p_user uuid, p_theme text, p_rematch bigint) returns bigint language plpgsql security definer set search_path = public as $$
declare o profiles; v_id bigint; t bigint := _now(); v_pair text := least(me.id, p_user) || '|' || greatest(me.id, p_user);
begin
  select * into o from profiles where id = p_user;
  if o.id is null or o.banned or o.accepted_terms_at is null then perform _fail('Este estudante não pode ser desafiado agora.'); end if;
  if o.id = me.id then perform _fail('Escolha outra pessoa para o duelo.'); end if;
  perform pg_advisory_xact_lock(7313, hashtext(v_pair));
  select id into v_id from game_rounds where pair = v_pair and status in ('wait','live');
  if v_id is not null then perform _game_check(v_id); select id into v_id from game_rounds where pair = v_pair and status in ('wait','live'); end if;
  if v_id is not null then return v_id; end if; -- já existe um duelo aberto entre os dois: abre esse
  perform pg_advisory_xact_lock(7314, hashtext(me.id::text));
  if (select count(*) from game_rounds g join game_players p on p.round_id = g.id and p.user_id <> me.id where g.owner_id = me.id and g.status in ('wait','live') and p.starts_at is null and g.expires_at > t) >= 5 then
    perform _fail('Você já tem 5 desafios esperando resposta. Espere alguém jogar ou cancele um.'); end if;
  if (select count(*) from game_rounds where pair = v_pair and owner_id = me.id and status in ('declined','cancelled','expired') and created_at > t - 86400000) >= 3 then
    perform _fail('Você já chamou esta pessoa várias vezes hoje. Tente de novo amanhã.'); end if;
  v_id := _game_new('duel', coalesce(p_theme, ''), me, o.id, p_rematch);
  perform _game_notify(o.id, v_id);
  return v_id;
end $$;
create or replace function public.game_challenge(p_user uuid, p_theme text default '') returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _me();
begin
  perform _need_terms(me);
  return _game_state(_game_challenge(me, p_user, p_theme, null), me);
end $$;

-- Começar: quem foi desafiado aceita; quem desafiou pode jogar sem esperar.
-- Se o outro está na sala de espera, os dois começam no mesmo instante.
create or replace function public.game_go(p_round bigint) returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _me(); r game_rounds; a game_players; b game_players; t bigint; v bigint;
begin
  perform _need_terms(me); r := _game_get(p_round, me); perform _game_check(r.id);
  select * into r from game_rounds where id = r.id for update; t := _now();
  select * into a from game_players where round_id = r.id and user_id = me.id;
  if a.starts_at is null then
    if r.status not in ('wait','live') then perform _fail(case r.status when 'expired' then 'O prazo deste duelo acabou.' when 'cancelled' then 'Este duelo foi cancelado.' else 'Este duelo já foi encerrado.' end); end if;
    select * into b from game_players where round_id = r.id and user_id <> me.id;
    v := t + 4500;
    if b.starts_at > t + 1500 then v := b.starts_at; end if;
    update game_players set starts_at = v, limit_at = v + r.n * 45000, seen_at = t where round_id = r.id and user_id = me.id;
    if r.owner_id <> me.id and b.starts_at is null and b.seen_at > t - 7000 then
      update game_players set starts_at = v, limit_at = v + r.n * 45000 where round_id = r.id and user_id = b.user_id;
    end if;
    update game_rounds set status = 'live' where id = r.id;
  end if;
  return _game_state(r.id, me);
end $$;
create or replace function public.game_decline(p_round bigint) returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _me(); r game_rounds; a game_players; b game_players;
begin
  r := _game_get(p_round, me); select * into r from game_rounds where id = r.id for update;
  select * into a from game_players where round_id = r.id and user_id = me.id;
  select * into b from game_players where round_id = r.id and user_id <> me.id;
  if r.status not in ('wait','live') then return _game_state(r.id, me); end if;
  if r.kind <> 'duel' or a.starts_at is not null then perform _fail('A partida já começou.'); end if;
  if r.owner_id = me.id and b.starts_at is not null then perform _fail('A outra pessoa já aceitou. Jogue a sua parte.'); end if;
  if b.starts_at is not null and b.done_at is null then perform _game_finish(r.id, b.user_id, false); end if;
  update game_rounds set status = case when r.owner_id = me.id then 'cancelled' else 'declined' end, ended_at = _now() where id = r.id;
  update notices set seen = true where user_id in (me.id, b.user_id) and kind = 'duel' and ref = r.id;
  if r.owner_id <> me.id and b.seen_at < _now() - 8000 then perform _game_notify(b.user_id, r.id); end if;
  return _game_state(r.id, me);
end $$;
-- Revanche: uma por duelo. Se o outro já pediu, entra na dele.
create or replace function public.game_rematch(p_round bigint) returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _me(); r game_rounds; o uuid; x game_rounds; v_id bigint;
begin
  perform _need_terms(me); r := _game_get(p_round, me);
  if r.kind <> 'duel' or r.status <> 'done' then perform _fail('A revanche abre quando o duelo termina.'); end if;
  select * into r from game_rounds where id = r.id for update;
  select user_id into o from game_players where round_id = r.id and user_id <> me.id;
  select * into x from game_rounds where rematch_of = r.id;
  v_id := _game_challenge(me, o, r.theme, case when x.id is null then r.id end);
  if (select owner_id from game_rounds where id = v_id) <> me.id then return game_go(v_id); end if;
  return _game_state(v_id, me);
end $$;

-- Pergunta que passou do tempo (20 s + 1,5 s de folga para a internet) vira erro. Com a rodada travada.
create or replace function public._game_late(p_round bigint, p_user uuid) returns void language plpgsql security definer set search_path = public as $$
declare p game_players; r game_rounds;
begin
  select * into p from game_players where round_id = p_round and user_id = p_user;
  if p.done_at is null and p.asked_at is not null and _now() - p.asked_at > 21500 then
    select * into r from game_rounds where id = p_round; perform _game_put(r, p, null);
  end if;
end $$;
-- Grava a resposta e soma os pontos; na última, termina a partida.
create or replace function public._game_put(r public.game_rounds, p public.game_players, p_opt int) returns void language plpgsql security definer set search_path = public as $$
declare v_ms int := least(greatest(_now() - p.asked_at, 0), 20000); v_ok boolean := false; v_c int := 0; v_pts int := 0; v_q jsonb := r.qs->p.pos;
begin
  if p_opt is not null then
    if p_opt not between 0 and jsonb_array_length(v_q->'ord') - 1 then perform _fail('Alternativa inválida.'); end if;
    v_ok := (v_q->'ord'->>p_opt)::int = (select answer from game_questions where id = v_q->>'id');
  end if;
  if v_ok then v_c := p.combo + 1; v_pts := 1000 - round(500 * greatest(v_ms - 500, 0) / 19500.0) + least(v_c - 1, 5) * 100; end if; -- meio segundo de folga para a internet
  insert into game_answers values (r.id, p.user_id, p.pos, v_q->>'id', p_opt, v_ok, v_ms, v_pts, v_c, _now());
  update game_players set pos = pos + 1, asked_at = null, points = points + v_pts, combo = v_c, best = greatest(best, v_c), hits = hits + v_ok::int where round_id = r.id and user_id = p.user_id;
  if p.pos + 1 >= r.n then perform _game_finish(r.id, p.user_id, false); end if;
end $$;
-- Entrega a pergunta p_pos e liga o relógio dela. Chamar de novo devolve a mesma, com o tempo que sobrou.
create or replace function public.game_next(p_round bigint, p_pos int) returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _me(); r game_rounds;
begin
  r := _game_get(p_round, me); perform _game_check(r.id);
  select * into r from game_rounds where id = r.id for update;
  perform _game_late(r.id, me.id);
  update game_players set asked_at = _now() where round_id = r.id and user_id = me.id and done_at is null and asked_at is null and pos = p_pos and starts_at <= _now() + 300;
  return _game_state(r.id, me);
end $$;
-- Responde. p_opt null = o tempo acabou. A primeira resposta vale; repetir devolve o mesmo resultado.
create or replace function public.game_answer(p_round bigint, p_pos int, p_opt int default null) returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _me(); r game_rounds; p game_players;
begin
  r := _game_get(p_round, me);
  select * into r from game_rounds where id = r.id for update;
  perform _game_late(r.id, me.id);
  select * into p from game_players where round_id = r.id and user_id = me.id;
  if p.pos = p_pos and p.asked_at is not null and p.done_at is null then perform _game_put(r, p, p_opt); end if;
  return _game_state(r.id, me) || jsonb_build_object('res', _game_res(r, me.id, p_pos));
end $$;
create or replace function public.game_state(p_round bigint) returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _me(); r game_rounds;
begin
  r := _game_get(p_round, me); perform _game_check(r.id);
  return _game_state(r.id, me);
end $$;
-- Consulta leve, a cada segundo, só com um duelo na tela.
create or replace function public.game_peek(p_round bigint) returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _me(); r game_rounds; p game_players; t bigint;
begin
  r := _game_get(p_round, me); perform _game_check(r.id);
  r := _game_get(p_round, me); t := _now();
  update game_players set seen_at = t where round_id = r.id and user_id = me.id and seen_at < t - 2000;
  select * into p from game_players where round_id = r.id and user_id = me.id;
  return jsonb_build_object('status', r.status, 'started', p.starts_at is not null, 'starts_in', greatest(p.starts_at - t, 0), 'done', p.done_at is not null, 'result', p.result, 'rival', _game_rival(r, me),
    'rematch', (select x.id from game_rounds x where x.rematch_of = r.id and x.status in ('wait','live') and x.owner_id <> me.id));
end $$;
create or replace function public.game_quit(p_round bigint) returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _me(); r game_rounds;
begin
  r := _game_get(p_round, me); select * into r from game_rounds where id = r.id for update;
  if r.status = 'live' and exists (select 1 from game_players where round_id = r.id and user_id = me.id and starts_at is not null and done_at is null) then perform _game_finish(r.id, me.id, true); end if;
  return jsonb_build_object('ok', true);
end $$;
-- ---------- fim do jogo de quiz ----------
create or replace function public._notice(n public.notices) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare p posts; o orders; l listings; po payouts; u profiles; c int; who text; txt text; sub text := ''; url text; pic text; ic text;
begin
  if n.kind = 'duel' then return _notice_duel(n); end if;
  if n.kind in ('comment','like') then
    select * into p from posts where id = n.ref and not removed and not hidden;
    if p.id is null then return null; end if;
    url := 'post/' || p.id; sub := left(regexp_replace(p.text, '\s+', ' ', 'g'), 90);
    if n.kind = 'like' then
      select count(*) into c from reactions where post_id = p.id and value = 1 and user_id <> p.user_id and created_at >= n.since;
      if c = 0 then return null; end if;
      ic := 'up'; who := c || case when c = 1 then ' pessoa' else ' pessoas' end;
      txt := (case when c = 1 then 'gostou' else 'gostaram' end) || case when p.ask then ' da sua pergunta' else ' da sua publicação' end;
    else
      select count(distinct user_id) into c from comments where post_id = p.id and not removed and user_id <> p.user_id and created_at >= n.since;
      if c = 0 then return null; end if;
      select x.* into u from comments k join profiles x on x.id = k.user_id where k.post_id = p.id and not k.removed and k.user_id <> p.user_id order by k.id desc limit 1;
      ic := 'chat'; who := u.name || case when c = 2 then ' e mais 1 pessoa' when c > 2 then ' e mais ' || (c - 1) || ' pessoas' else '' end;
      txt := case when p.ask then case when c = 1 then 'respondeu sua pergunta' else 'responderam sua pergunta' end
        else case when c = 1 then 'comentou na sua publicação' else 'comentaram na sua publicação' end end;
    end if;
    if p.anon then txt := txt || ' anônima'; end if;
  elsif n.kind = 'order' then
    select * into o from orders where id = n.ref;
    select * into l from listings where id = o.listing_id;
    if l.id is null then return null; end if;
    ic := 'bag'; sub := l.title;
    if o.seller_id = n.user_id then
      url := 'loja/vendas'; select * into u from profiles where id = o.buyer_id; who := u.name;
      txt := case when o.status = 'pending' then 'quer comprar seu material' when o.status = 'released' then 'comprou seu material'
        when o.cancelled_by = 'payment' then 'teve o pagamento estornado' when o.cancelled_by = 'buyer' then 'cancelou o pedido' end;
    else -- quem compra nunca vê aqui o nome do vendedor, que pode ser anônimo
      url := 'loja/compras';
      if o.status = 'released' then who := case when l.category = 'monitoria' then 'Monitoria confirmada' else 'Acesso liberado' end; txt := '';
      elsif o.status = 'cancelled' and o.cancelled_by <> 'buyer' then
        who := case when o.cancelled_by = 'payment' then 'Pagamento estornado' else 'Pedido cancelado' end;
        txt := case o.cancelled_by when 'seller' then 'pelo vendedor' when 'moderation' then 'pela moderação' else '' end;
        url := 'material/' || l.id;
      end if;
    end if;
    if txt is null then return null; end if;
  elsif n.kind = 'payout' then
    select * into po from payouts where id = n.ref;
    if po.status is null or po.status not in ('paid','rejected') then return null; end if;
    ic := 'wallet'; url := 'carteira'; who := 'Saque de ' || _brl(po.amount); txt := case when po.status = 'paid' then 'transferido' else 'recusado' end; sub := po.admin_note;
  else
    select * into u from profiles where id = n.user_id;
    if not u.verified and u.verify_status <> 'rejected' then return null; end if;
    ic := 'star'; url := 'selo'; who := 'Selo de verificado'; txt := case when u.verified then 'liberado' else 'recusado' end; u := null;
  end if;
  return jsonb_build_object('id', n.id, 'kind', n.kind, 'who', who, 'text', txt, 'sub', sub, 'url', url, 'icon', ic, 'at', n.updated_at, 'new', not n.seen,
    'user', case when u.id is not null then jsonb_build_object('id', u.id, 'avatar', u.avatar_url) end);
end $$;
create or replace function public.ping(p_feed_seen bigint default null, p_shop_seen bigint default null) returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _me();
begin
  return jsonb_build_object('t', _now(),
    'unread', (select count(*) from messages m join conversations c on c.id = m.conv_id
      where (c.a_id = me.id or c.b_id = me.id) and m.sender_id <> me.id and m.kind = 'msg' and m.read_at is null and m.deleted_at is null),
    'feed_top', coalesce((select max(id) from posts where not removed and type <> 'quiz' and not ask), 0),
    'feed_new', case when p_feed_seen is null then 0 else
      (select count(*) from (select 1 from posts where id > p_feed_seen and type <> 'quiz' and not ask and not removed and not hidden and user_id <> me.id limit 99) x) end,
    'quiz_open', (select count(*) from (select 1 from posts x where x.type = 'quiz' and not x.removed and not x.hidden and _quiz_running(x) and x.user_id <> me.id
      and not exists (select 1 from poll_votes v where v.post_id = x.id and v.user_id = me.id) limit 10) y),
    'ask_new', (select coalesce(sum(_ask_new(x)), 0) from posts x where x.ask and x.user_id = me.id and not x.removed and not x.hidden),
    'shop_top', coalesce((select max(id) from listings), 0),
    'shop_new', case when p_shop_seen is null then 0 else
      (select count(*) from (select 1 from listings l where l.id > p_shop_seen and l.user_id <> me.id and _listing_open(l) limit 99) x) end,
    'shop_orders', (select count(*) from orders where seller_id = me.id and status = 'pending' and payment_method = 'direct'),
    'shop_released', (select count(*) from orders where buyer_id = me.id and status = 'released' and not buyer_seen),
    'shop_sold', (select count(*) from orders where seller_id = me.id and status = 'released' and not seller_seen),
    'wallet_news', (select count(*) from payouts where user_id = me.id and not user_seen),
    'notices', _notices_new(me.id)) || _game_ping(me.id); -- duelos de quiz esperando a pessoa
end $$;
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' loop
    execute format('revoke all on function %s from public, anon', f.sig);
    if left(f.proname, 1) = '_' then execute format('revoke all on function %s from authenticated', f.sig);
    else execute format('grant execute on function %s to authenticated', f.sig); end if;
  end loop;
end $$;
-- Perguntas do jogo de quiz. Gerado por supabase/gera-jogo.js a partir de quiz/prontos.json: não edite à mão.
-- Pode rodar de novo: atualiza as que mudaram e tira do sorteio as que saíram da lista.
with l as (select * from jsonb_to_recordset($quiz$[
{"id":"abcd-01","kind":"abcd","topic":"Coração","sem":1,"level":"facil","subject":"Fisiologia","q":"Qual é o marca-passo natural do coração?","options":["Nó atrioventricular","Fibras de Purkinje","Nó sinoatrial","Feixe de His"],"answer":2,"explain":"O nó sinoatrial, no átrio direito, dispara sozinho e com a maior frequência. Por isso ele dita o ritmo para o resto do coração.","img":""},
{"id":"abcd-02","kind":"abcd","topic":"","sem":null,"level":"facil","subject":"Anatomia","q":"Qual é o principal músculo da inspiração em repouso?","options":["Diafragma","Reto abdominal","Peitoral maior","Trapézio"],"answer":0,"explain":"Ao contrair, o diafragma desce e aumenta o volume do tórax. A pressão interna cai e o ar entra.","img":""},
{"id":"abcd-03","kind":"abcd","topic":"","sem":null,"level":"facil","subject":"Bioquímica","q":"Qual vitamina a nossa pele começa a produzir quando toma sol?","options":["Vitamina C","Vitamina K","Vitamina B12","Vitamina D"],"answer":3,"explain":"A radiação UVB transforma o 7-desidrocolesterol da pele em vitamina D3, que depois é ativada no fígado e no rim.","img":""},
{"id":"abcd-04","kind":"abcd","topic":"","sem":null,"level":"media","subject":"Histologia","q":"Que epitélio recobre quase toda a superfície dos alvéolos pulmonares?","options":["Cilíndrico ciliado","Pavimentoso simples","Pavimentoso estratificado","De transição"],"answer":1,"explain":"Os pneumócitos tipo I são bem achatados e em camada única. A barreira fina facilita a troca de gases.","img":""},
{"id":"abcd-05","kind":"abcd","topic":"","sem":null,"level":"facil","subject":"Fisiologia","q":"Quais células do pâncreas produzem insulina?","options":["Células alfa","Células delta","Células acinares","Células beta"],"answer":3,"explain":"As células beta das ilhotas liberam insulina quando a glicose sobe. As alfa fazem glucagon e as delta, somatostatina.","img":""},
{"id":"abcd-06","kind":"abcd","topic":"","sem":null,"level":"facil","subject":"Anatomia","q":"Quantas vértebras cervicais o ser humano normalmente tem?","options":["5","7","8","12"],"answer":1,"explain":"São 7 cervicais, 12 torácicas e 5 lombares. A pegadinha é o 8, que é o número de pares de nervos cervicais.","img":""},
{"id":"abcd-07","kind":"abcd","topic":"","sem":null,"level":"facil","subject":"Microbiologia","q":"Qual destas bactérias é gram-negativa?","options":["Escherichia coli","Staphylococcus aureus","Streptococcus pneumoniae","Clostridium tetani"],"answer":0,"explain":"A E. coli tem parede fina e membrana externa, então perde o cristal violeta e cora de rosa. As outras três são gram-positivas.","img":""},
{"id":"abcd-08","kind":"abcd","topic":"","sem":null,"level":"facil","subject":"Farmacologia","q":"Qual fármaco é antagonista dos receptores opioides?","options":["Flumazenil","Atropina","Naloxona","Protamina"],"answer":2,"explain":"A naloxona compete com o opioide no receptor. O flumazenil age nos benzodiazepínicos, a atropina nos muscarínicos e a protamina na heparina.","img":""},
{"id":"abcd-09","kind":"abcd","topic":"","sem":null,"level":"media","subject":"Bioquímica","q":"Qual enzima é o principal ponto de controle da glicólise?","options":["Aldolase","Fosfofrutoquinase-1","Enolase","Lactato desidrogenase"],"answer":1,"explain":"A PFK-1 catalisa uma etapa irreversível e bem regulada: ATP e citrato freiam, AMP e frutose-2,6-bisfosfato aceleram.","img":""},
{"id":"abcd-10","kind":"abcd","topic":"","sem":null,"level":"facil","subject":"Embriologia","q":"O sistema nervoso central se origina de qual folheto embrionário?","options":["Ectoderma","Mesoderma","Endoderma","Saco vitelino"],"answer":0,"explain":"O ectoderma se espessa em placa neural, que se dobra e forma o tubo neural. Dele vêm o encéfalo e a medula.","img":""},
{"id":"abcd-11","kind":"abcd","topic":"","sem":null,"level":"media","subject":"Patologia","q":"Que tipo de necrose é típico do infarto cerebral?","options":["Coagulativa","Caseosa","Liquefativa","Gordurosa"],"answer":2,"explain":"No encéfalo, o tecido morto é digerido e vira uma área amolecida, depois cística. Na maioria dos outros órgãos sólidos, o infarto dá necrose coagulativa.","img":""},
{"id":"abcd-12","kind":"abcd","topic":"","sem":null,"level":"media","subject":"Anatomia","q":"Fratura no meio da diáfise do úmero: qual nervo corre mais risco por passar colado ao osso?","options":["Ulnar","Mediano","Axilar","Radial"],"answer":3,"explain":"O nervo radial passa no sulco do nervo radial, atrás da diáfise. A lesão pode causar a \"mão caída\".","img":""},
{"id":"abcd-13","kind":"abcd","topic":"","sem":null,"level":"media","subject":"Fisiologia","q":"Em que parte do néfron a maior parte do sódio filtrado é reabsorvida?","options":["Túbulo proximal","Alça de Henle","Túbulo distal","Ducto coletor"],"answer":0,"explain":"O túbulo proximal recupera cerca de dois terços do sódio filtrado, junto com água, glicose e aminoácidos.","img":""},
{"id":"abcd-14","kind":"abcd","topic":"","sem":null,"level":"facil","subject":"Semiologia","q":"A primeira bulha cardíaca (B1) vem principalmente do quê?","options":["Fechamento da aórtica e da pulmonar","Fechamento da mitral e da tricúspide","Abertura da mitral e da tricúspide","Enchimento rápido do ventrículo"],"answer":1,"explain":"B1 marca o início da sístole, quando as valvas atrioventriculares se fecham. B2 é o fechamento da aórtica e da pulmonar.","img":""},
{"id":"abcd-15","kind":"abcd","topic":"","sem":null,"level":"dificil","subject":"Histologia","q":"Onde ficam normalmente as células de Paneth?","options":["Fundo das glândulas gástricas","Topo das vilosidades","Glândulas do esôfago","Base das criptas do intestino delgado"],"answer":3,"explain":"Elas ficam no fundo das criptas de Lieberkühn e liberam lisozima e defensinas, que ajudam a controlar as bactérias.","img":""},
{"id":"abcd-16","kind":"abcd","topic":"","sem":null,"level":"media","subject":"Farmacologia","q":"Como o omeprazol reduz o ácido do estômago?","options":["Bloqueia o receptor H2","Neutraliza o ácido na luz","Inibe a H+/K+ ATPase","Bloqueia o receptor muscarínico"],"answer":2,"explain":"Ele inibe de forma irreversível a bomba de prótons da célula parietal, que é a etapa final da secreção de ácido.","img":""},
{"id":"abcd-17","kind":"abcd","topic":"","sem":null,"level":"dificil","subject":"Bioquímica","q":"Na fenilcetonúria clássica, qual enzima está deficiente?","options":["Tirosinase","Fenilalanina hidroxilase","Homogentisato oxidase","Cistationina beta-sintase"],"answer":1,"explain":"Sem ela, a fenilalanina não vira tirosina e se acumula. As outras lembram albinismo, alcaptonúria e homocistinúria.","img":""},
{"id":"abcd-18","kind":"abcd","topic":"","sem":null,"level":"dificil","subject":"Embriologia","q":"Os músculos da mastigação vêm de qual arco faríngeo?","options":["Primeiro","Segundo","Terceiro","Quarto"],"answer":0,"explain":"O primeiro arco forma os músculos da mastigação, inervados pelo trigêmeo. O segundo forma os da expressão facial, com o nervo facial.","img":""},
{"id":"vf-01","kind":"vf","topic":"","sem":null,"level":"facil","subject":"Anatomia","q":"No adulto, as artérias pulmonares levam sangue pobre em oxigênio.","options":["Verdadeiro","Falso"],"answer":0,"explain":"Artéria é o vaso que sai do coração, não o que tem sangue oxigenado. As pulmonares levam sangue venoso do ventrículo direito aos pulmões.","img":""},
{"id":"vf-02","kind":"vf","topic":"","sem":null,"level":"facil","subject":"Anatomia","q":"Na anatomia habitual, a maior parte do fígado fica do lado esquerdo do abdome.","options":["Verdadeiro","Falso"],"answer":1,"explain":"O fígado ocupa principalmente o hipocôndrio direito, sob o diafragma. Quem fica no hipocôndrio esquerdo é o baço.","img":""},
{"id":"vf-03","kind":"vf","topic":"","sem":null,"level":"facil","subject":"Histologia","q":"As hemácias maduras humanas têm núcleo.","options":["Verdadeiro","Falso"],"answer":1,"explain":"O núcleo é expulso ainda na medula óssea. Sobra mais espaço para a hemoglobina e a célula fica mais flexível.","img":""},
{"id":"vf-04","kind":"vf","topic":"","sem":null,"level":"facil","subject":"Anatomia","q":"Normalmente, o pulmão direito tem três lobos e o esquerdo tem dois.","options":["Verdadeiro","Falso"],"answer":0,"explain":"O direito tem lobos superior, médio e inferior. O esquerdo tem só superior e inferior, e a língula faz parte do superior.","img":""},
{"id":"vf-05","kind":"vf","topic":"","sem":null,"level":"facil","subject":"Microbiologia","q":"Antibióticos como a amoxicilina matam o vírus da gripe.","options":["Verdadeiro","Falso"],"answer":1,"explain":"A amoxicilina atrapalha a síntese da parede celular das bactérias. Vírus não têm parede celular, então ela não age neles.","img":""},
{"id":"vf-06","kind":"vf","topic":"","sem":null,"level":"facil","subject":"Fisiologia","q":"A bile é produzida no fígado e armazenada na vesícula biliar.","options":["Verdadeiro","Falso"],"answer":0,"explain":"Os hepatócitos fabricam a bile. A vesícula guarda, concentra e libera no duodeno quando a colecistocinina avisa.","img":""},
{"id":"vf-07","kind":"vf","topic":"","sem":null,"level":"media","subject":"Bioquímica","q":"A insulina estimula a gliconeogênese no fígado.","options":["Verdadeiro","Falso"],"answer":1,"explain":"A insulina inibe a gliconeogênese e favorece a síntese de glicogênio. Quem estimula a produção de glicose é o glucagon.","img":""},
{"id":"vf-08","kind":"vf","topic":"","sem":null,"level":"media","subject":"Microbiologia","q":"O Mycobacterium tuberculosis é um bacilo álcool-ácido resistente.","options":["Verdadeiro","Falso"],"answer":0,"explain":"Os ácidos micólicos da parede seguram o corante mesmo após a lavagem com álcool-ácido. Por isso se usa o Ziehl-Neelsen.","img":""},
{"id":"vf-09","kind":"vf","topic":"","sem":null,"level":"media","subject":"Patologia","q":"Hipertrofia é o aumento do número de células de um tecido.","options":["Verdadeiro","Falso"],"answer":1,"explain":"Hipertrofia é aumento do tamanho das células. O aumento do número se chama hiperplasia.","img":""},
{"id":"vf-10","kind":"vf","topic":"","sem":null,"level":"dificil","subject":"Neuroanatomia","q":"O troclear é o único nervo craniano que emerge na face posterior do tronco encefálico.","options":["Verdadeiro","Falso"],"answer":0,"explain":"O IV par sai no mesencéfalo, logo abaixo do colículo inferior, e contorna o tronco até a frente. Ele inerva o oblíquo superior.","img":""},
{"id":"vf-11","kind":"vf","topic":"","sem":null,"level":"media","subject":"Embriologia","q":"No feto, o ducto arterioso liga a artéria pulmonar à aorta.","options":["Verdadeiro","Falso"],"answer":0,"explain":"Ele leva a maior parte do sangue direto para a aorta, sem passar pelos pulmões, que ainda não fazem troca gasosa. Depois do nascimento, fecha e vira o ligamento arterial.","img":""},
{"id":"vf-12","kind":"vf","topic":"","sem":null,"level":"dificil","subject":"Farmacologia","q":"A heparina age inibindo a vitamina K epóxido redutase.","options":["Verdadeiro","Falso"],"answer":1,"explain":"Esse é o mecanismo da varfarina. A heparina potencializa a antitrombina, que inativa a trombina e o fator Xa.","img":""},
{"id":"pistas-01","kind":"pistas","topic":"","sem":null,"level":"facil","subject":"Anatomia","q":"No embrião, nasço na base da língua e desço pelo pescoço\nGuardo meu produto em folículos cheios de coloide\nUso iodo para fabricar T3 e T4","options":["Paratireoide","Timo","Tireoide","Hipófise"],"answer":2,"explain":"A tireoide desce a partir do forame cego da língua e produz T3 e T4 em folículos. Paratireoides e timo vêm das bolsas faríngeas.","img":""},
{"id":"pistas-02","kind":"pistas","topic":"","sem":null,"level":"media","subject":"Endocrinologia","q":"Sou fabricado a partir do colesterol\nMeu nível costuma ser mais alto pela manhã\nO ACTH manda a zona fasciculada me produzir","options":["Aldosterona","Cortisol","Adrenalina","Insulina"],"answer":1,"explain":"O cortisol é o glicocorticoide da zona fasciculada, controlado pelo ACTH. A aldosterona vem da zona glomerulosa.","img":""},
{"id":"pistas-03","kind":"pistas","topic":"","sem":null,"level":"media","subject":"Microbiologia","q":"Sou um bacilo anaeróbio que forma esporos\nMinha toxina bloqueia a liberação de glicina e GABA\nCauso trismo e espasmos musculares","options":["Clostridium botulinum","Bacillus anthracis","Clostridioides difficile","Clostridium tetani"],"answer":3,"explain":"Sem glicina e GABA, falta freio nos neurônios motores e o músculo fica rígido. Já a toxina botulínica causa paralisia flácida.","img":""},
{"id":"pistas-04","kind":"pistas","topic":"","sem":null,"level":"facil","subject":"Fisiologia","q":"Fico atrás do peritônio, ao lado da coluna\nProduzo eritropoetina\nFiltro o sangue e formo a urina","options":["Rim","Fígado","Baço","Bexiga"],"answer":0,"explain":"O rim é retroperitoneal, filtra o plasma nos glomérulos e libera eritropoetina quando falta oxigênio.","img":""},
{"id":"pistas-05","kind":"pistas","topic":"","sem":null,"level":"media","subject":"Farmacologia","q":"Acetilo uma enzima de forma irreversível\nReduzo o tromboxano A2 das plaquetas\nSou um salicilato famoso contra dor e febre","options":["Paracetamol","Clopidogrel","Ácido acetilsalicílico","Varfarina"],"answer":2,"explain":"O AAS acetila a cicloxigenase. Como a plaqueta não tem núcleo para repor a enzima, o efeito dura toda a vida dela.","img":""},
{"id":"pistas-06","kind":"pistas","topic":"","sem":null,"level":"media","subject":"Reumatologia","q":"Minha história começa no metabolismo das purinas\nMeus cristais têm birrefringência negativa\nAdoro inflamar o dedão do pé","options":["Gota","Pseudogota","Osteoartrite","Artrite reumatoide"],"answer":0,"explain":"A gota vem do depósito de cristais de urato, em forma de agulha. Na pseudogota os cristais são de pirofosfato de cálcio.","img":""},
{"id":"pistas-07","kind":"pistas","topic":"","sem":null,"level":"facil","subject":"Endocrinologia","q":"Sou um hormônio peptídico do pâncreas\nQuem me produz são as células alfa\nSubo no jejum e aumento a glicose do sangue","options":["Insulina","Glucagon","Somatostatina","Adrenalina"],"answer":1,"explain":"O glucagon estimula o fígado a quebrar glicogênio e a produzir glicose nova. É o contraponto da insulina.","img":""},
{"id":"pistas-08","kind":"pistas","topic":"","sem":null,"level":"facil","subject":"Biologia celular","q":"Passo quase sempre só da mãe para os filhos\nTenho DNA próprio e duas membranas\nProduzo a maior parte do ATP da célula","options":["Ribossomo","Lisossomo","Complexo de Golgi","Mitocôndria"],"answer":3,"explain":"A mitocôndria faz a fosforilação oxidativa na membrana interna. O DNA dela vem do óvulo, por isso a herança é materna.","img":""},
{"id":"pistas-09","kind":"pistas","topic":"","sem":null,"level":"dificil","subject":"Neurologia","q":"Posso aparecer junto com alterações do timo\nMeus anticorpos costumam atacar o receptor de acetilcolina\nCauso fraqueza que piora com esforço e melhora com repouso","options":["Esclerose múltipla","Síndrome de Lambert-Eaton","Miastenia gravis","Esclerose lateral amiotrófica"],"answer":2,"explain":"Na miastenia gravis, o ataque é na placa motora, no lado do músculo. Em Lambert-Eaton, o alvo é o canal de cálcio pré-sináptico.","img":""},
{"id":"pistas-10","kind":"pistas","topic":"","sem":null,"level":"facil","subject":"Hematologia","q":"Nasço da troca de um glutamato por valina\nCom o tempo, posso acabar com a função do baço\nDeixo as hemácias em forma de foice","options":["Talassemia beta","Anemia falciforme","Esferocitose hereditária","Anemia ferropriva"],"answer":1,"explain":"A troca na cadeia beta gera a hemoglobina S, que forma polímeros quando falta oxigênio e deforma a hemácia.","img":""},
{"id":"foto-01","kind":"foto","topic":"","sem":null,"level":"facil","subject":"Hematologia","q":"Que células do sangue são essas?","options":["Neutrófilos","Plaquetas","Linfócitos","Hemácias"],"answer":3,"explain":"São hemácias: sem núcleo e, no normal, em disco bicôncavo. De lado, podem se empilhar como moedas. As redondas e as com pontas mudaram de forma pela concentração do meio.","img":"quiz/f01.webp"},
{"id":"foto-02","kind":"foto","topic":"","sem":null,"level":"media","subject":"Anatomia","q":"Essa vértebra é de qual região da coluna?","options":["Lombar","Cervical","Torácica","Sacral"],"answer":0,"explain":"O corpo é grande e em forma de rim, sem forame no processo transverso (cervical) nem faceta para costela (torácica).","img":"quiz/f02.webp"},
{"id":"foto-03","kind":"foto","topic":"","sem":null,"level":"media","subject":"Anatomia","q":"Que vértebra é essa?","options":["Atlas","Áxis","Quinta lombar","Primeira torácica"],"answer":1,"explain":"O dente apontando para cima entrega: é o áxis (C2). O atlas gira em torno dele quando você faz \"não\" com a cabeça.","img":"quiz/f03.webp"},
{"id":"foto-04","kind":"foto","topic":"","sem":null,"level":"dificil","subject":"Anatomia","q":"Que estrutura é essa, vista aberta?","options":["Orelha média","Laringe","Orelha interna","Seio esfenoidal"],"answer":2,"explain":"É o labirinto ósseo da orelha interna: canais semicirculares, vestíbulo no meio e a cóclea em espiral.","img":"quiz/f04.webp"},
{"id":"foto-05","kind":"foto","topic":"","sem":null,"level":"facil","subject":"Anatomia","q":"Que estrutura é essa?","options":["Ureteres e pelve renal","Aorta e seus ramos","Esôfago e estômago","Traqueia e brônquios"],"answer":3,"explain":"Os anéis de cartilagem mantêm a via aérea aberta. Abaixo da laringe, a traqueia se divide em dois brônquios principais.","img":"quiz/f05.webp"},
{"id":"foto-06","kind":"foto","topic":"","sem":null,"level":"facil","subject":"Anatomia","q":"Que órgão alongado é esse, encaixado na curva do duodeno?","options":["Pâncreas","Baço","Vesícula biliar","Estômago"],"answer":0,"explain":"A cabeça do pâncreas fica abraçada pelo duodeno e a cauda aponta para o baço. O ducto pancreático percorre o órgão por dentro.","img":"quiz/f06.webp"},
{"id":"foto-07","kind":"foto","topic":"","sem":null,"level":"dificil","subject":"Anatomia","q":"Que órgão é esse, visto pelo lado do hilo?","options":["Rim","Pulmão","Baço","Fígado"],"answer":2,"explain":"É o baço: vasos entrando no hilo, chanfraduras na borda e marcas do contato com estômago, rim e cólon.","img":"quiz/f07.webp"},
{"id":"foto-08","kind":"foto","topic":"","sem":null,"level":"facil","subject":"Anatomia","q":"Que osso é esse?","options":["Clavícula","Costela","Fíbula","Ulna"],"answer":1,"explain":"A costela é longa, achatada e bem curva. Na face interna corre o sulco da costela, que abriga vasos e nervo intercostais.","img":"quiz/f08.webp"},
{"id":"abcd-101","kind":"abcd","topic":"Coração","sem":1,"level":"facil","subject":"Anatomia","q":"Qual camada do coração faz a contração?","options":["Endocárdio","Epicárdio","Miocárdio","Pericárdio fibroso"],"answer":2,"explain":"O miocárdio é a camada muscular. O endocárdio reveste por dentro e o epicárdio cobre por fora.","img":""},
{"id":"abcd-102","kind":"abcd","topic":"Coração","sem":1,"level":"facil","subject":"Anatomia","q":"Qual valva fica entre o átrio esquerdo e o ventrículo esquerdo?","options":["Mitral","Tricúspide","Aórtica","Pulmonar"],"answer":0,"explain":"A mitral, ou bicúspide, fecha na sístole do ventrículo e impede que o sangue volte para o átrio esquerdo. Do lado direito, esse papel é da tricúspide.","img":""},
{"id":"abcd-103","kind":"abcd","topic":"Coração","sem":1,"level":"facil","subject":"Anatomia","q":"O ápice do coração pertence a qual câmara?","options":["Átrio direito","Ventrículo direito","Átrio esquerdo","Ventrículo esquerdo"],"answer":3,"explain":"A ponta do coração é toda do ventrículo esquerdo. Ela costuma ficar no 4º ou 5º espaço intercostal esquerdo, perto da linha hemiclavicular.","img":""},
{"id":"abcd-104","kind":"abcd","topic":"Coração","sem":1,"level":"facil","subject":"Anatomia","q":"Qual sulco separa os átrios dos ventrículos por fora do coração?","options":["Interventricular anterior","Coronário","Terminal","Interatrial posterior"],"answer":1,"explain":"O sulco coronário, ou atrioventricular, marca essa divisão. Por ele correm partes das artérias coronárias e o seio coronário.","img":""},
{"id":"abcd-105","kind":"abcd","topic":"Coração","sem":1,"level":"media","subject":"Anatomia","q":"A base do coração é formada principalmente por qual câmara?","options":["Ventrículo direito","Ventrículo esquerdo","Átrio esquerdo","Átrio direito"],"answer":2,"explain":"A base olha para trás e é, em sua maior parte, a face posterior do átrio esquerdo, onde chegam as veias pulmonares. O átrio direito participa com uma parte menor.","img":""},
{"id":"abcd-106","kind":"abcd","topic":"Coração","sem":1,"level":"media","subject":"Anatomia","q":"Quais são os dois ramos terminais da artéria coronária esquerda?","options":["Interventricular anterior e circunflexa","Marginal direita e circunflexa","Interventricular anterior e interventricular posterior","Marginal direita e marginal esquerda"],"answer":0,"explain":"O tronco da coronária esquerda é curto e logo se divide: a interventricular anterior desce pela frente e a circunflexa segue pelo sulco coronário.","img":""},
{"id":"abcd-107","kind":"abcd","topic":"Coração","sem":1,"level":"media","subject":"Anatomia","q":"A artéria interventricular anterior irriga, em geral, que parte do septo interventricular?","options":["O terço posterior","Só a parte membranácea","Nenhuma parte","Os dois terços anteriores"],"answer":3,"explain":"Seus ramos septais nutrem cerca de dois terços do septo, pela frente. O terço posterior costuma ficar com a interventricular posterior.","img":""},
{"id":"abcd-108","kind":"abcd","topic":"Coração","sem":1,"level":"media","subject":"Anatomia","q":"Onde desemboca o seio coronário?","options":["Átrio esquerdo","Átrio direito","Veia cava superior","Ventrículo direito"],"answer":1,"explain":"O seio coronário recolhe a maior parte do sangue venoso do próprio coração e se abre no átrio direito, perto da veia cava inferior.","img":""},
{"id":"abcd-109","kind":"abcd","topic":"Coração","sem":1,"level":"media","subject":"Anatomia","q":"Em qual parede do átrio direito fica a fossa oval?","options":["Interatrial","Superior","Anterolateral","Atrioventricular"],"answer":0,"explain":"Ela fica no septo entre os dois átrios. É a marca do forame oval, que no feto deixava o sangue passar da direita para a esquerda.","img":""},
{"id":"abcd-110","kind":"abcd","topic":"Coração","sem":1,"level":"dificil","subject":"Anatomia","q":"Qual estrutura leva o ramo direito do feixe de His até o músculo papilar anterior?","options":["Crista supraventricular","Crista terminal","Trabécula septomarginal","Tendão de Todaro"],"answer":2,"explain":"A trabécula septomarginal, ou banda moderadora, vai do septo à base do músculo papilar anterior, dentro do ventrículo direito.","img":""},
{"id":"abcd-111","kind":"abcd","topic":"Coração","sem":1,"level":"dificil","subject":"Anatomia","q":"O triângulo de Koch é limitado pelo óstio do seio coronário, pelo tendão de Todaro e por qual outra estrutura?","options":["Crista terminal","Limbo da fossa oval","Óstio da veia cava superior","Válvula (cúspide) septal da tricúspide"],"answer":3,"explain":"O triângulo fica na parte de baixo do átrio direito e serve de guia para achar o nó atrioventricular.","img":""},
{"id":"abcd-112","kind":"abcd","topic":"Coração","sem":1,"level":"dificil","subject":"Anatomia","q":"A válvula de Tebésio fica na abertura de qual vaso?","options":["Veia cava inferior","Seio coronário","Veia cava superior","Tronco pulmonar"],"answer":1,"explain":"Não confunda: a de Tebésio fica no seio coronário e a de Eustáquio, na veia cava inferior. As duas estão no átrio direito.","img":""},
{"id":"vf-101","kind":"vf","topic":"Coração","sem":1,"level":"facil","subject":"Fisiologia","q":"Na sístole ventricular, os ventrículos relaxam e se enchem de sangue.","options":["Verdadeiro","Falso"],"answer":1,"explain":"É o contrário: na sístole os ventrículos se contraem e ejetam o sangue. O enchimento acontece na diástole.","img":""},
{"id":"vf-102","kind":"vf","topic":"Coração","sem":1,"level":"facil","subject":"Fisiologia","q":"Separado de todos os nervos, o coração ainda consegue bater.","options":["Verdadeiro","Falso"],"answer":0,"explain":"O próprio coração gera e conduz seus impulsos. Os nervos simpáticos e parassimpáticos só ajustam o ritmo e a força.","img":""},
{"id":"vf-103","kind":"vf","topic":"Coração","sem":1,"level":"media","subject":"Anatomia","q":"A face esternocostal do coração é formada em sua maior parte pelo ventrículo esquerdo.","options":["Verdadeiro","Falso"],"answer":1,"explain":"Quem domina a face da frente é o ventrículo direito. O esquerdo aparece como uma faixa menor, do lado esquerdo.","img":""},
{"id":"vf-104","kind":"vf","topic":"Coração","sem":1,"level":"media","subject":"Anatomia","q":"Na maioria das pessoas, a artéria interventricular posterior nasce da coronária direita.","options":["Verdadeiro","Falso"],"answer":0,"explain":"É a chamada dominância direita, a mais comum. Numa parte menor das pessoas, ela vem da artéria circunflexa.","img":""},
{"id":"vf-105","kind":"vf","topic":"Coração","sem":1,"level":"media","subject":"Anatomia","q":"Os músculos pectíneos do átrio direito ficam atrás da crista terminal, no seio das veias cavas.","options":["Verdadeiro","Falso"],"answer":1,"explain":"O seio das veias cavas, atrás da crista terminal, tem parede lisa. Os músculos pectíneos ficam à frente da crista e na aurícula.","img":""},
{"id":"vf-106","kind":"vf","topic":"Coração","sem":1,"level":"dificil","subject":"Anatomia","q":"O seio transverso do pericárdio passa atrás da aorta ascendente e do tronco pulmonar.","options":["Verdadeiro","Falso"],"answer":0,"explain":"Ele separa esses dois grandes vasos do teto dos átrios. O seio oblíquo é outro espaço, atrás do átrio esquerdo.","img":""},
{"id":"pistas-101","kind":"pistas","topic":"Coração","sem":1,"level":"facil","subject":"Anatomia","q":"Fico do lado direito do coração\nTenho músculos pectíneos na parede\nRecebo as duas veias cavas","options":["Ventrículo direito","Átrio direito","Átrio esquerdo","Tronco pulmonar"],"answer":1,"explain":"O átrio direito recebe o sangue venoso do corpo pelas veias cavas e o do próprio coração pelo seio coronário.","img":""},
{"id":"pistas-102","kind":"pistas","topic":"Coração","sem":1,"level":"media","subject":"Anatomia","q":"Moro na parede do átrio direito\nSou procurado dentro do triângulo de Koch\nPasso o impulso para o feixe de His","options":["Nó sinoatrial","Fibras de Purkinje","Banda moderadora","Nó atrioventricular"],"answer":3,"explain":"O nó atrioventricular, de Aschoff-Tawara, atrasa um pouco o impulso antes de mandá-lo aos ventrículos.","img":""},
{"id":"pistas-103","kind":"pistas","topic":"Coração","sem":1,"level":"media","subject":"Anatomia","q":"Sou ramo terminal da coronária esquerda\nMinha companheira de caminho é a veia cardíaca magna\nCorro pelo lado esquerdo do sulco coronário","options":["Artéria circunflexa","Artéria interventricular anterior","Artéria coronária direita","Artéria marginal direita"],"answer":0,"explain":"A circunflexa contorna a margem esquerda do coração. Um de seus ramos é a marginal esquerda.","img":""},
{"id":"pistas-104","kind":"pistas","topic":"Coração","sem":1,"level":"dificil","subject":"Anatomia","q":"Me abro no átrio direito\nTenho cerca de 3 cm e fico na face de baixo do coração\nSou a continuação da veia cardíaca magna","options":["Veia cava inferior","Veia cardíaca parva","Seio coronário","Veia oblíqua do átrio esquerdo"],"answer":2,"explain":"O seio coronário é o grande coletor das veias do coração. Ele fica no sulco coronário, na parte de trás e de baixo.","img":""},
{"id":"pistas-105","kind":"pistas","topic":"Coração","sem":1,"level":"facil","subject":"Anatomia","q":"Levo o impulso às paredes dos ventrículos\nMe espalho sob o endocárdio\nSou a rede final do sistema de condução","options":["Nó sinoatrial","Fibras de Purkinje","Feixe de His","Cordas tendíneas"],"answer":1,"explain":"As fibras de Purkinje, ou ramos subendocárdicos, vêm dos ramos do feixe de His e fazem os ventrículos contraírem quase juntos.","img":""},
{"id":"abcd-113","kind":"abcd","topic":"Tecido muscular","sem":1,"level":"facil","subject":"Histologia","q":"Qual tecido conjuntivo envolve cada fibra muscular, uma por uma?","options":["Epimísio","Perimísio","Endomísio","Tendão"],"answer":2,"explain":"Endomísio na fibra, perimísio no fascículo e epimísio no músculo inteiro. Vá de dentro para fora.","img":""},
{"id":"abcd-114","kind":"abcd","topic":"Tecido muscular","sem":1,"level":"facil","subject":"Histologia","q":"O sarcômero vai de onde até onde?","options":["De uma linha M à outra","De uma linha Z à próxima","De uma banda A à outra","De uma banda H à outra"],"answer":1,"explain":"O sarcômero é o trecho entre duas linhas Z vizinhas. Ele é a unidade de contração da miofibrila.","img":""},
{"id":"abcd-115","kind":"abcd","topic":"Tecido muscular","sem":1,"level":"media","subject":"Histologia","q":"Qual estrutura une as células do músculo cardíaco entre si?","options":["Discos intercalares","Placas motoras","Corpos densos","Linhas M"],"answer":0,"explain":"Os discos intercalares prendem uma célula à outra e têm junções comunicantes, por onde o impulso passa rápido.","img":""},
{"id":"abcd-116","kind":"abcd","topic":"Tecido muscular","sem":1,"level":"media","subject":"Histologia","q":"No sarcômero em repouso, o que há na banda I?","options":["Só filamentos grossos","Filamentos grossos e finos","Nenhum filamento","Filamentos finos, sem os grossos"],"answer":3,"explain":"A banda I é a faixa clara, com filamentos finos de actina. A banda A é a escura e contém os filamentos grossos de miosina.","img":""},
{"id":"vf-107","kind":"vf","topic":"Tecido muscular","sem":1,"level":"facil","subject":"Histologia","q":"O músculo liso não tem estrias transversais, mas tem actina e miosina.","options":["Verdadeiro","Falso"],"answer":0,"explain":"Os filamentos existem, só não formam sarcômeros. Eles se prendem a corpos densos, em direção oblíqua.","img":""},
{"id":"vf-108","kind":"vf","topic":"Tecido muscular","sem":1,"level":"facil","subject":"Histologia","q":"A fibra muscular esquelética tem um único núcleo, no centro da célula.","options":["Verdadeiro","Falso"],"answer":1,"explain":"Ela tem muitos núcleos, na periferia, logo abaixo da membrana. Núcleo central é típico do músculo cardíaco e do liso.","img":""},
{"id":"pistas-106","kind":"pistas","topic":"Tecido muscular","sem":1,"level":"facil","subject":"Histologia","q":"Minhas células se ramificam e formam uma rede\nTenho estrias, mas não obedeço à sua vontade\nSó existo no coração e no começo de grandes veias ligadas a ele","options":["Músculo esquelético","Músculo liso","Músculo cardíaco","Tecido conjuntivo denso"],"answer":2,"explain":"O músculo cardíaco é estriado e involuntário. Suas células se ligam pelos discos intercalares.","img":""},
{"id":"pistas-107","kind":"pistas","topic":"Tecido muscular","sem":1,"level":"media","subject":"Histologia","q":"Minhas células têm forma de fuso\nNão tenho estrias\nFico na parede dos vasos e das vísceras","options":["Músculo liso","Músculo esquelético","Músculo cardíaco","Cartilagem hialina"],"answer":0,"explain":"O músculo liso é involuntário. Cada célula tem um núcleo só, alongado e central.","img":""}
]$quiz$::jsonb) as x(id text, kind text, topic text, sem int, level text, subject text, q text, options jsonb, answer int, explain text, img text)),
off as (update public.game_questions set active = false where id not in (select id from l))
insert into public.game_questions(id, kind, topic, sem, level, subject, q, options, answer, explain, img) select * from l
on conflict (id) do update set kind = excluded.kind, topic = excluded.topic, sem = excluded.sem, level = excluded.level, subject = excluded.subject, q = excluded.q,
  options = excluded.options, answer = excluded.answer, explain = excluded.explain, img = excluded.img, active = true;
