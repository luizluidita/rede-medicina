-- =====================================================================
--  RODADA DIÁRIA DOS ALUNOS DE TESTE (rode depois do demo-alunos.sql)
--  Uma tarefa agendada do Claude chama, 1 vez por dia, por 4 dias:
--    select demo.resumo();        -- o mínimo que ele precisa ler
--    select demo.rodada('{...}'); -- grava posts, respostas e chat de uma vez
--  Horários, votos, curtidas e quem está online são sorteados aqui no banco,
--  sem gastar tokens. O esquema "demo" não é acessível pelo app.
--  Para apagar tudo (alunos, conteúdo e estas funções): demo-remover.sql.
-- =====================================================================
create schema if not exists demo;
revoke all on schema demo from public, anon, authenticated;
create table if not exists demo.rodadas (id bigint generated always as identity primary key, em timestamptz not null default now(), resultado jsonb not null);
-- Travas: 1 rodada de teste + 4 dias, e nada depois que houver mais de 5 contas de verdade.
create table if not exists demo.limites (max_rodadas int not null, max_contas int not null);
insert into demo.limites select 5, 5 where not exists (select 1 from demo.limites);

create or replace view demo.alunos as
  select p.id, split_part(p.email, '@', 1) as u, p.semester, p.faculty
  from public.profiles p join auth.users a on a.id = p.id
  where a.raw_app_meta_data->>'demo' = 'alunos-20' and a.email like '%@exemplo.com' and p.role = 'user';

-- Como uma pessoa aparece no resumo: aluno de teste pelo usuário, conta de verdade como REAL.
create or replace function demo._quem(p_id uuid) returns text language sql stable set search_path = '' as $$
  select coalesce((select u from demo.alunos where id = p_id),
    'REAL:' || (select split_part(name, ' ', 1) from public.profiles where id = p_id)) $$;

create or replace function demo.resumo() returns text language sql stable set search_path = '' as $$
  with recentes as (
    select p.* from public.posts p
    where not p.removed and not p.hidden
      and (p.created_at > public._now() - 3 * 86400000::bigint
        or exists (select 1 from public.comments c where c.post_id = p.id and not c.removed and c.created_at > public._now() - 86400000 and c.user_id not in (select id from demo.alunos)))
    order by p.id desc limit 12)
  select concat_ws(E'\n',
    'ÚLTIMA RODADA: ' || coalesce((select to_char(max(em) at time zone 'America/Asuncion', 'DD/MM HH24:MI') from demo.rodadas), 'nunca')
      || ' | RODADAS QUE FALTAM: ' || greatest(0, (select max_rodadas from demo.limites) - (select count(*) from demo.rodadas)),
    'ALUNOS (usuário semestre): ' || (select string_agg(u || ' ' || regexp_replace(semester, '\D', '', 'g'), ', ' order by u) from demo.alunos),
    'QUESTÕES JÁ USADAS: ' || (select string_agg(left(split_part(text, E'\n\n', 2), 60), ' | ') from (select text from public.posts where text like '🩺%' and not removed order by id desc limit 25) q),
    'POSTS:', (select string_agg('#' || r.id || ' ' || case when r.anon then 'ANÔNIMO' else demo._quem(r.user_id) end
        || case when r.comments_open then '' else ' [comentários travados]' end
        || case when r.text like '🩺%' and not exists (select 1 from public.comments g where g.post_id = r.id and g.text like 'GABARITO%') then ' [FALTA GABARITO]' else '' end
        || ': ' || left(replace(r.text, E'\n', ' '), case when r.text like '🩺%' then 420 else 200 end)
        || coalesce(' {' || (select string_agg(o.label, ' / ' order by o.pos) from public.poll_options o where o.post_id = r.id) || '}', '')
        || coalesce((select string_agg(E'\n  - ' || case when r.anon and c.user_id = r.user_id then 'AUTOR' else demo._quem(c.user_id) end || ': ' || left(c.text, 140), '' order by c.id)
            from (select * from public.comments where post_id = r.id and not removed order by id desc limit 4) c), ''), E'\n' order by r.id desc) from recentes r),
    -- Conversas entre alunos de teste, e as do administrador quando ele espera resposta.
    'CHATS:', (select string_agg(z.linha, E'\n') from (
        select '@' || c.id || ' ' || (select string_agg(demo._quem(m.sender_id) || ': ' || left(public._dec(m.body_enc), 120), ' > ' order by m.id)
          from (select * from public.messages where conv_id = c.id and kind = 'msg' and deleted_at is null and timer_seconds = 0 order by id desc limit 2) m) as linha
        from public.conversations c
        where c.listing_id is null and (
          (c.a_id in (select id from demo.alunos) and c.b_id in (select id from demo.alunos))
          or ((c.a_id in (select id from demo.alunos)) <> (c.b_id in (select id from demo.alunos))
            and (select p.role from public.messages m join public.profiles p on p.id = m.sender_id where m.conv_id = c.id and m.kind = 'msg' and m.deleted_at is null order by m.id desc limit 1) = 'admin'))
        order by (c.a_id in (select id from demo.alunos) and c.b_id in (select id from demo.alunos)), c.last_at desc limit 6) z)) $$;

-- j: {"posts":[{"u","min","t","o":[...],"ok":n,"a":1}], "com":[["#id" ou "n1","usuário","texto"]], "chat":[["@id" ou "usuário+usuário","quem","texto"]]}
--  min = minutos atrás; ok = posição da opção certa (0 = primeira); "n1" = primeiro post desta rodada.
create or replace function demo.rodada(j jsonb) returns jsonb language plpgsql set search_path = '' as $$
declare
  t bigint := public._now(); m bigint := 60000; e jsonb; au uuid; ot uuid; p public.posts; c public.conversations; pid bigint; ts bigint; novos bigint[] := '{}';
  oid bigint; i int; n int; k int; np int := 0; nc int := 0; nm int := 0; res jsonb;
begin
  if (select count(*) from public.profiles where id not in (select id from demo.alunos) and email not like '%@exemplo.com') > (select max_contas from demo.limites) then
    raise exception 'Já há várias contas de verdade no app: hora de apagar os alunos de teste (demo-remover.sql).';
  end if;
  if (select count(*) from demo.rodadas) >= (select max_rodadas from demo.limites) then raise exception 'As rodadas combinadas já terminaram.'; end if;
  if exists (select 1 from demo.rodadas where em > now() - interval '12 hours') then raise exception 'A rodada de hoje já foi feita.'; end if;
  if jsonb_array_length(coalesce(j->'posts', '[]')) > 4 or jsonb_array_length(coalesce(j->'com', '[]')) > 20 or jsonb_array_length(coalesce(j->'chat', '[]')) > 12 then
    raise exception 'Rodada grande demais: até 4 posts, 20 comentários e 12 mensagens.';
  end if;

  for e in select v from jsonb_array_elements(coalesce(j->'posts', '[]')) v loop
    select id into au from demo.alunos where u = e->>'u';
    if au is null then raise exception 'Aluno desconhecido: %', e->>'u'; end if;
    if length(btrim(coalesce(e->>'t', ''))) not between 3 and 2000 then raise exception 'Texto do post inválido.'; end if;
    n := coalesce(jsonb_array_length(e->'o'), 0);
    if e ? 'o' and n not between 2 and 6 then raise exception 'A enquete precisa de 2 a 6 opções.'; end if;
    ts := t - greatest(1, least(coalesce((e->>'min')::int, 30), 720)) * m;
    insert into public.posts(user_id, type, text, anon, comments_open, created_at)
    values (au, case when n > 0 then 'poll' else 'text' end, e->>'t', e ? 'a', true, ts) returning id into pid;
    novos := novos || pid; np := np + 1;
    for i in 0 .. n - 1 loop
      insert into public.poll_options(post_id, label, pos) values (pid, left(e->'o'->>i, 80), i);
    end loop;
    if n > 0 then -- cerca de 60% acertam quando há resposta certa; o resto é sorteado
      insert into public.poll_votes(post_id, user_id, option_id)
        select pid, s.id, (select o.id from public.poll_options o where o.post_id = pid
            and o.pos = case when e ? 'ok' and s.r1 < 0.6 then (e->>'ok')::int else floor(s.r2 * n)::int end)
        from (select id, random() r1, random() r2 from demo.alunos where id <> au order by random() limit 9 + floor(random() * 6)::int) s;
    end if;
  end loop;

  n := jsonb_array_length(coalesce(j->'com', '[]')); i := 0;
  for e in select v from jsonb_array_elements(coalesce(j->'com', '[]')) v loop
    i := i + 1;
    select id into au from demo.alunos where u = e->>1;
    if au is null then raise exception 'Aluno desconhecido: %', e->>1; end if;
    pid := case when e->>0 like 'n%' then novos[substr(e->>0, 2)::int] else ltrim(e->>0, '#')::bigint end;
    select * into p from public.posts where id = pid and not removed and not hidden;
    if p.id is null or not p.comments_open then raise exception 'Post % não aceita comentário.', e->>0; end if;
    if length(btrim(coalesce(e->>2, ''))) not between 1 and 1000 then raise exception 'Comentário inválido.'; end if;
    -- Na ordem da lista, espalhados pela última hora e meia, nunca antes do post.
    ts := t - ((n - i) * 90 / n + 1) * m;
    insert into public.comments(post_id, user_id, text, created_at) values (pid, au, e->>2, least(t, greatest(ts, p.created_at + m)));
    nc := nc + 1;
  end loop;

  n := jsonb_array_length(coalesce(j->'chat', '[]')); i := 0;
  for e in select v from jsonb_array_elements(coalesce(j->'chat', '[]')) v loop
    i := i + 1; c := null;
    select id into au from demo.alunos where u = e->>1;
    if e->>0 like '@%' then select * into c from public.conversations where id = ltrim(e->>0, '@')::bigint and listing_id is null;
    else
      select id into ot from demo.alunos where u in (split_part(e->>0, '+', 1), split_part(e->>0, '+', 2)) and id <> au;
      if ot is null or au is null then raise exception 'Conversa inválida: %', e->>0; end if;
      select * into c from public.conversations where a_id = least(au, ot) and b_id = greatest(au, ot) and listing_id is null;
      if c.id is null then insert into public.conversations(a_id, b_id, last_at, created_at) values (least(au, ot), greatest(au, ot), t, t) returning * into c; end if;
    end if;
    if c.id is null or au is null or au not in (c.a_id, c.b_id) then raise exception 'Conversa inválida: %', e->>0; end if;
    if length(btrim(coalesce(e->>2, ''))) not between 1 and 1000 then raise exception 'Mensagem inválida.'; end if;
    ts := t - ((n - i) * 6 + 1) * m;
    update public.messages set read_at = ts where conv_id = c.id and sender_id <> au and read_at is null;
    insert into public.messages(conv_id, sender_id, body_enc, created_at) values (c.id, au, public._enc(e->>2), ts);
    update public.conversations set last_at = greatest(last_at, ts) where id = c.id;
    nm := nm + 1;
  end loop;

  -- Curtidas novas nos posts dos últimos 2 dias e quem está online até a próxima rodada.
  insert into public.reactions(post_id, user_id, value, created_at)
    select q.id, a.id, case when random() < 0.04 then -1 else 1 end, t - floor(random() * least(3600000, t - q.created_at))::bigint
    from public.posts q cross join demo.alunos a
    where q.created_at > t - 2 * 86400000::bigint and not q.removed and not q.hidden and a.id <> q.user_id
      and random() < case when q.id = any(novos) then 0.45 else 0.12 end
    on conflict do nothing;
  update public.profiles set last_seen = t - floor(5 + random() * 900)::bigint * m where id in (select id from demo.alunos);
  update public.profiles set last_seen = t + 1560 * m where id in (select id from demo.alunos order by random() limit 7);

  res := jsonb_build_object('posts', np, 'comentarios', nc, 'mensagens', nm);
  insert into demo.rodadas(resultado) values (res);
  return res;
end $$;
revoke all on all functions in schema demo from public, anon, authenticated;
revoke all on all tables in schema demo from public, anon, authenticated;
alter table demo.rodadas enable row level security;
alter table demo.limites enable row level security;
