-- =====================================================================
--  RODADA DIÁRIA DOS ALUNOS DE TESTE (rode depois do demo-alunos.sql)
--  Uma tarefa agendada do Claude chama, 1 vez por dia, por 4 dias:
--    select demo.resumo();        -- o mínimo que ele precisa ler
--    select demo.rodada('{...}'); -- grava posts, respostas e chat de uma vez
--  Horários, votos, curtidas e quem está online são sorteados aqui no banco,
--  sem gastar tokens, e os quizzes saem prontos da fila demo.quiz_fila. O esquema "demo" não é acessível pelo app.
--  Para apagar tudo (alunos, conteúdo e estas funções): demo-remover.sql.
-- =====================================================================
create schema if not exists demo;
revoke all on schema demo from public, anon, authenticated;
create table if not exists demo.rodadas (id bigint generated always as identity primary key, em timestamptz not null default now(), resultado jsonb not null);
-- Travas: 1 rodada de teste + 4 dias, e nada depois que houver mais de 5 contas de verdade.
create table if not exists demo.limites (max_rodadas int not null, max_contas int not null);
insert into demo.limites select 5, 5 where not exists (select 1 from demo.limites);

-- Quizzes prontos (de quiz/prontos.json) que as rodadas publicam, na ordem.
create table if not exists demo.quiz_fila (ref text primary key, ordem int not null, j jsonb not null);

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
    where not p.removed and not p.hidden and p.type <> 'quiz'
      and (p.created_at > public._now() - 3 * 86400000::bigint
        or exists (select 1 from public.comments c where c.post_id = p.id and not c.removed and c.created_at > public._now() - 86400000 and c.user_id not in (select id from demo.alunos)))
    order by p.id desc limit 12)
  select concat_ws(E'\n',
    'ÚLTIMA RODADA: ' || coalesce((select to_char(max(em) at time zone 'America/Asuncion', 'DD/MM HH24:MI') from demo.rodadas), 'nunca')
      || ' | RODADAS QUE FALTAM: ' || greatest(0, (select max_rodadas from demo.limites) - (select count(*) from demo.rodadas)),
    'ALUNOS (usuário semestre): ' || (select string_agg(u || ' ' || regexp_replace(semester, '\D', '', 'g'), ', ' order by u) from demo.alunos),
    'SEM FALAR HÁ 2 DIAS (dê vez a eles): ' || (select string_agg(u, ', ') from (select u from demo.alunos a
      where not exists (select 1 from public.comments c where c.user_id = a.id and c.created_at > public._now() - 2 * 86400000::bigint)
        and not exists (select 1 from public.posts x where x.user_id = a.id and x.type <> 'quiz' and x.created_at > public._now() - 2 * 86400000::bigint) order by random() limit 12) z),
    'QUESTÕES JÁ USADAS: ' || (select string_agg(left(split_part(text, E'\n\n', 2), 60), ' | ') from (select text from public.posts where text like '🩺%' and not removed order by id desc limit 25) q),
    'POSTS:', (select string_agg('#' || r.id || ' ' || case when r.anon then 'ANÔNIMO' else demo._quem(r.user_id) end
        || case when r.comments_open then '' else ' [comentários travados]' end
        || case when r.text like '🩺%' and not exists (select 1 from public.comments g where g.post_id = r.id and g.text like 'GABARITO%') then ' [FALTA GABARITO]' else '' end
        || ': ' || left(replace(r.text, E'\n', ' '), case when r.text like '🩺%' then 420 else 200 end)
        || coalesce(' {' || (select string_agg(o.label, ' / ' order by o.pos) from public.poll_options o where o.post_id = r.id) || '}', '')
        || coalesce((select string_agg(E'\n  - ' || case when r.anon and c.user_id = r.user_id then 'AUTOR' else demo._quem(c.user_id) end || ': ' || left(c.text, 140), '' order by c.id)
            from (select * from public.comments where post_id = r.id and not removed order by id desc limit 4) c), ''), E'\n' order by r.id desc) from recentes r),
    'QUIZ ENCERRADO SEM CONVERSA:', (select string_agg('#' || q.id || ' de ' || demo._quem(q.user_id) || ': ' || replace(q.text, E'\n', ' / ')
        || ' CERTA: ' || (select label from public.poll_options where post_id = q.id and correct) || '. ' || q.quiz_explain
        || ' ACERTARAM: ' || coalesce((select string_agg(demo._quem(z.user_id), ', ') from (select v.user_id from public.poll_votes v join public.poll_options o on o.id = v.option_id where v.post_id = q.id and o.correct limit 6) z), '-')
        || ' ERRARAM: ' || coalesce((select string_agg(demo._quem(z.user_id), ', ') from (select v.user_id from public.poll_votes v join public.poll_options o on o.id = v.option_id where v.post_id = q.id and not o.correct limit 4) z), '-'), E'\n' order by q.id)
      from (select * from public.posts q where q.type = 'quiz' and not public._quiz_running(q) and not q.removed and not q.hidden and q.comments_open
        and q.quiz_ends_at > public._now() - 2 * 86400000::bigint
        and (select count(*) from public.comments c where c.post_id = q.id and not c.removed) < 2 order by q.id desc limit 3) q),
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

-- Publica n quizzes da fila e faz os alunos responderem os que estão correndo (inclusive os do Luiz),
-- pelas mesmas funções do app.
create or replace function demo.quiz(n int) returns int language plpgsql set search_path = '' as $$
declare z record; v record; autor uuid; k int := 0;
begin
  for z in select * from demo.quiz_fila f where not exists (select 1 from public.posts where quiz_ref = f.ref) order by ordem limit n loop
    select id into autor from demo.alunos
      where nullif(regexp_replace(semester, '\D', '', 'g'), '')::int >= case z.j->'quiz'->>'level' when 'dificil' then 7 when 'media' then 4 else 1 end
      order by (select count(*) from public.posts p where p.user_id = demo.alunos.id and p.type = 'quiz'), random() limit 1;
    perform set_config('request.jwt.claims', jsonb_build_object('sub', autor)::text, true);
    perform public.create_post(z.j); k := k + 1;
  end loop;
  for v in select p.id as pid, a.id as aid, random() as r from public.posts p
      cross join lateral (select d.id from demo.alunos d where d.id <> p.user_id
        and not exists (select 1 from public.poll_votes w where w.post_id = p.id and w.user_id = d.id) order by random() limit 8 + floor(random() * 6)::int) a
      where public._quiz_running(p) and not p.removed and not p.hidden and (select count(*) from public.poll_votes w where w.post_id = p.id) < 18 loop
    perform set_config('request.jwt.claims', jsonb_build_object('sub', v.aid)::text, true);
    perform public.vote(v.pid, (select id from public.poll_options where post_id = v.pid order by (correct and v.r < 0.55) desc, random() limit 1));
  end loop;
  perform set_config('request.jwt.claims', '', true);
  return k;
end $$;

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
        from (select id, random() r1, random() r2 from demo.alunos where id <> au order by random() limit 12 + floor(random() * 12)::int) s;
    end if;
  end loop;

  n := jsonb_array_length(coalesce(j->'com', '[]')); i := 0;
  for e in select v from jsonb_array_elements(coalesce(j->'com', '[]')) v loop
    i := i + 1;
    select id into au from demo.alunos where u = e->>1;
    if au is null then raise exception 'Aluno desconhecido: %', e->>1; end if;
    pid := case when e->>0 like 'n%' then novos[substr(e->>0, 2)::int] else ltrim(e->>0, '#')::bigint end;
    select * into p from public.posts where id = pid and not removed and not hidden;
    if p.id is null or not p.comments_open or public._quiz_running(p) then raise exception 'Post % não aceita comentário.', e->>0; end if;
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

  k := demo.quiz(2);
  -- Curtidas novas nos posts dos últimos 2 dias e quem está online até a próxima rodada.
  insert into public.reactions(post_id, user_id, value, created_at)
    select q.id, a.id, case when random() < 0.04 then -1 else 1 end, t - floor(random() * least(3600000, t - q.created_at))::bigint
    from public.posts q cross join demo.alunos a
    where q.created_at > t - 2 * 86400000::bigint and not q.removed and not q.hidden and a.id <> q.user_id
      and random() < case when q.id = any(novos) then 0.35 else 0.08 end
    on conflict do nothing;
  update public.profiles set last_seen = t - floor(5 + random() * 900)::bigint * m where id in (select id from demo.alunos);
  update public.profiles set last_seen = t + 1560 * m where id in (select id from demo.alunos order by random() limit 12);

  res := jsonb_build_object('posts', np, 'comentarios', nc, 'mensagens', nm, 'quizzes', k);
  insert into demo.rodadas(resultado) values (res);
  return res;
end $$;
-- Entrada de um grupo novo de alunos já conversando (usada pelo demo-alunos-2.sql).
--  alunos: [usuário, nome, faculdade, semestre, bio, verificado]; posts: {u,min,t,o,v,l,f,c:[[quem, minutos depois, texto]]};
--  com: [trecho do post existente, quem, minutos atrás, texto]; chat: [a, b, [[quem, minutos atrás, texto]]]; loja: anúncios com r = avaliações.
create or replace function demo.carregar(j jsonb) returns jsonb language plpgsql set search_path = '' as $$
declare t bigint := public._now(); m bigint := 60000; e jsonb; x jsonb; ids jsonb; novos uuid[] := '{}'; ordem uuid[];
  uid uuid; au uuid; a uuid; b uuid; em text; pid bigint; oid bigint; cid bigint; ts bigint; i int; n int; k int; nc int := 0;
begin
  if exists (select 1 from auth.users where email = (j->'alunos'->0->>0) || '@exemplo.com') then raise exception 'Este grupo de alunos já existe.'; end if;
  for e in select * from jsonb_array_elements(j->'alunos') loop
    uid := gen_random_uuid(); em := (e->>0) || '@exemplo.com';
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, email_change, email_change_token_new, recovery_token)
    values ('00000000-0000-0000-0000-000000000000', uid, 'authenticated', 'authenticated', em,
      extensions.crypt('demo1234', extensions.gen_salt('bf')), now(), '{"provider":"email","providers":["email"],"demo":"alunos-20"}',
      jsonb_build_object('name', e->>1, 'faculty', e->>2, 'adult', true, 'accept_terms', true), now(), now(), '', '', '', '');
    insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    values (gen_random_uuid(), uid, uid::text, jsonb_build_object('sub', uid::text, 'email', em, 'email_verified', true), 'email', now(), now(), now());
    update public.profiles set semester = e->>3, bio = e->>4, verified = (e->>5) = '1', created_at = t - floor((1 + random() * 8) * 1440)::bigint * m where id = uid;
    novos := novos || uid;
  end loop;
  select jsonb_object_agg(u, id) into ids from demo.alunos;

  for e in select v from jsonb_array_elements(j->'posts') v order by (v->>'min')::int desc loop
    au := (ids->>(e->>'u'))::uuid; ts := t - (e->>'min')::bigint * m;
    insert into public.posts(user_id, type, text, created_at) values (au, case when e ? 'o' then 'poll' else 'text' end, e->>'t', ts) returning id into pid;
    select array_agg(id order by random()) into ordem from demo.alunos where id <> au;
    n := 0;
    for i in 0 .. coalesce(jsonb_array_length(e->'o'), 0) - 1 loop
      insert into public.poll_options(post_id, label, pos) values (pid, e->'o'->>i, i) returning id into oid;
      k := (e->'v'->>i)::int;
      insert into public.poll_votes(post_id, user_id, option_id) select pid, q, oid from unnest(ordem[n + 1 : n + k]) q;
      n := n + k;
    end loop;
    select array_agg(q order by random()) into ordem from unnest(ordem) q;
    insert into public.reactions(post_id, user_id, value, created_at) select pid, q, 1, ts + floor(random() * (t - ts))::bigint from unnest(ordem[1 : coalesce((e->>'l')::int, 0)]) q;
    insert into public.fofocas(post_id, user_id) select pid, q from unnest(ordem[1 : coalesce((e->>'f')::int, 0)]) q;
    for x in select * from jsonb_array_elements(coalesce(e->'c', '[]')) loop
      insert into public.comments(post_id, user_id, text, created_at) values (pid, (ids->>(x->>0))::uuid, x->>2, least(t, ts + (x->>1)::bigint * m)); nc := nc + 1;
    end loop;
  end loop;

  for e in select v from jsonb_array_elements(j->'com') with ordinality w(v, o) order by (v->>2)::int desc, o loop
    select p.id into pid from public.posts p where strpos(p.text, e->>0) > 0 and not p.removed and not p.hidden and p.comments_open and not public._quiz_running(p) order by p.id desc limit 1;
    continue when pid is null;
    insert into public.comments(post_id, user_id, text, created_at) values (pid, (ids->>(e->>1))::uuid, e->>3, t - (e->>2)::bigint * m); nc := nc + 1;
  end loop;

  for e in select * from jsonb_array_elements(j->'chat') loop
    a := least((ids->>(e->>0))::uuid, (ids->>(e->>1))::uuid); b := greatest((ids->>(e->>0))::uuid, (ids->>(e->>1))::uuid); n := jsonb_array_length(e->2);
    insert into public.conversations(a_id, b_id, last_at, created_at) values (a, b, t - (e->2->(n - 1)->>1)::bigint * m, t - (e->2->0->>1)::bigint * m) returning id into cid;
    for i in 0 .. n - 1 loop
      x := e->2->i; ts := t - (x->>1)::bigint * m;
      insert into public.messages(conv_id, sender_id, body_enc, created_at, read_at) values (cid, (ids->>(x->>0))::uuid, public._enc(x->>2), ts, case when i < n - 1 then ts + m end);
    end loop;
  end loop;

  for e in select v from jsonb_array_elements(j->'loja') v order by (v->>'min')::int desc loop
    au := (ids->>(e->>'u'))::uuid; ts := t - (e->>'min')::bigint * m;
    insert into public.listings(user_id, category, title, description, subject, semester, price, preview_text, link_url, created_at, updated_at)
    values (au, e->>'cat', e->>'title', e->>'d', e->>'s', (e->>'sem')::smallint, (e->>'p')::bigint, coalesce(e->>'pv', ''),
      case when e->>'cat' <> 'monitoria' then 'https://exemplo.com/material-de-exemplo' end, ts, ts) returning id into pid;
    for x in select * from jsonb_array_elements(coalesce(e->'r', '[]')) loop
      insert into public.orders(listing_id, buyer_id, seller_id, price, status, payment_status, created_at, released_at)
      values (pid, (ids->>(x->>0))::uuid, au, (e->>'p')::bigint, 'released', 'confirmed_by_seller', ts + (t - ts) / 4, ts + (t - ts) / 3) returning id into oid;
      insert into public.listing_reviews(order_id, listing_id, buyer_id, seller_id, stars, text, created_at) values (oid, pid, (ids->>(x->>0))::uuid, au, (x->>1)::int, x->>2, ts + (t - ts) / 2);
    end loop;
  end loop;

  -- Os novos também votam (seguindo a proporção que já existe) e curtem o que os outros postaram nos últimos 5 dias.
  insert into public.poll_votes(post_id, user_id, option_id)
    select p.id, q, (select v.option_id from public.poll_votes v where v.post_id = p.id and q is not null order by random() limit 1)
    from public.posts p cross join unnest(novos) q
    where p.type = 'poll' and not p.removed and not p.hidden and p.user_id <> q and p.created_at > t - 5 * 86400000::bigint and random() < 0.5
      and exists (select 1 from public.poll_votes v where v.post_id = p.id)
    on conflict do nothing;
  insert into public.reactions(post_id, user_id, value, created_at)
    select p.id, q, 1, t - floor(random() * least(10800000, t - p.created_at))::bigint from public.posts p cross join unnest(novos) q
    where not p.removed and not p.hidden and p.type <> 'quiz' and p.user_id <> q and p.created_at > t - 5 * 86400000::bigint and random() < 0.3
    on conflict do nothing;
  return jsonb_build_object('alunos', array_length(novos, 1), 'posts', jsonb_array_length(j->'posts'), 'comentarios', nc);
end $$;
revoke all on all functions in schema demo from public, anon, authenticated;
revoke all on all tables in schema demo from public, anon, authenticated;
alter table demo.rodadas enable row level security;
alter table demo.quiz_fila enable row level security;
alter table demo.limites enable row level security;

insert into demo.quiz_fila(ref, ordem, j)
  select x->'quiz'->>'ref', n, x from jsonb_array_elements($q$[
{"type":"quiz","text":"Sou um hormônio peptídico do pâncreas\nQuem me produz são as células alfa\nSubo no jejum e aumento a glicose do sangue","options":["Insulina","Glucagon","Somatostatina","Adrenalina"],"quiz":{"kind":"pistas","level":"facil","answer":"1","explain":"O glucagon estimula o fígado a quebrar glicogênio e a produzir glicose nova. É o contraponto da insulina.","ref":"pistas-07","hours":"6"}},
{"type":"quiz","text":"O Mycobacterium tuberculosis é um bacilo álcool-ácido resistente.","options":["Verdadeiro","Falso"],"quiz":{"kind":"vf","level":"media","answer":"0","explain":"Os ácidos micólicos da parede seguram o corante mesmo após a lavagem com álcool-ácido. Por isso se usa o Ziehl-Neelsen.","ref":"vf-08","hours":"6"}},
{"type":"quiz","text":"Passo quase sempre só da mãe para os filhos\nTenho DNA próprio e duas membranas\nProduzo a maior parte do ATP da célula","options":["Ribossomo","Lisossomo","Complexo de Golgi","Mitocôndria"],"quiz":{"kind":"pistas","level":"facil","answer":"3","explain":"A mitocôndria faz a fosforilação oxidativa na membrana interna. O DNA dela vem do óvulo, por isso a herança é materna.","ref":"pistas-08","hours":"6"}},
{"type":"quiz","text":"Como o omeprazol reduz o ácido do estômago?","options":["Bloqueia o receptor H2","Neutraliza o ácido na luz","Inibe a H+/K+ ATPase","Bloqueia o receptor muscarínico"],"quiz":{"kind":"abcd","level":"media","answer":"2","explain":"Ele inibe de forma irreversível a bomba de prótons da célula parietal, que é a etapa final da secreção de ácido.","ref":"abcd-16","hours":"6"}},
{"type":"quiz","text":"No feto, o ducto arterioso liga a artéria pulmonar à aorta.","options":["Verdadeiro","Falso"],"quiz":{"kind":"vf","level":"media","answer":"0","explain":"Ele leva a maior parte do sangue direto para a aorta, sem passar pelos pulmões, que ainda não fazem troca gasosa. Depois do nascimento, fecha e vira o ligamento arterial.","ref":"vf-11","hours":"6"}},
{"type":"quiz","text":"Na fenilcetonúria clássica, qual enzima está deficiente?","options":["Tirosinase","Fenilalanina hidroxilase","Homogentisato oxidase","Cistationina beta-sintase"],"quiz":{"kind":"abcd","level":"dificil","answer":"1","explain":"Sem ela, a fenilalanina não vira tirosina e se acumula. As outras lembram albinismo, alcaptonúria e homocistinúria.","ref":"abcd-17","hours":"6"}},
{"type":"quiz","text":"Nasço da troca de um glutamato por valina\nCom o tempo, posso acabar com a função do baço\nDeixo as hemácias em forma de foice","options":["Talassemia beta","Anemia falciforme","Esferocitose hereditária","Anemia ferropriva"],"quiz":{"kind":"pistas","level":"facil","answer":"1","explain":"A troca na cadeia beta gera a hemoglobina S, que forma polímeros quando falta oxigênio e deforma a hemácia.","ref":"pistas-10","hours":"6"}},
{"type":"quiz","text":"A primeira bulha cardíaca (B1) vem principalmente do quê?","options":["Fechamento da aórtica e da pulmonar","Fechamento da mitral e da tricúspide","Abertura da mitral e da tricúspide","Enchimento rápido do ventrículo"],"quiz":{"kind":"abcd","level":"facil","answer":"1","explain":"B1 marca o início da sístole, quando as valvas atrioventriculares se fecham. B2 é o fechamento da aórtica e da pulmonar.","ref":"abcd-14","hours":"6"}},
{"type":"quiz","text":"O troclear é o único nervo craniano que emerge na face posterior do tronco encefálico.","options":["Verdadeiro","Falso"],"quiz":{"kind":"vf","level":"dificil","answer":"0","explain":"O IV par sai no mesencéfalo, logo abaixo do colículo inferior, e contorna o tronco até a frente. Ele inerva o oblíquo superior.","ref":"vf-10","hours":"6"}},
{"type":"quiz","text":"Que tipo de necrose é típico do infarto cerebral?","options":["Coagulativa","Caseosa","Liquefativa","Gordurosa"],"quiz":{"kind":"abcd","level":"media","answer":"2","explain":"No encéfalo, o tecido morto é digerido e vira uma área amolecida, depois cística. Na maioria dos outros órgãos sólidos, o infarto dá necrose coagulativa.","ref":"abcd-11","hours":"6"}},
{"type":"quiz","text":"Minha história começa no metabolismo das purinas\nMeus cristais têm birrefringência negativa\nAdoro inflamar o dedão do pé","options":["Gota","Pseudogota","Osteoartrite","Artrite reumatoide"],"quiz":{"kind":"pistas","level":"media","answer":"0","explain":"A gota vem do depósito de cristais de urato, em forma de agulha. Na pseudogota os cristais são de pirofosfato de cálcio.","ref":"pistas-06","hours":"6"}},
{"type":"quiz","text":"Normalmente, o pulmão direito tem três lobos e o esquerdo tem dois.","options":["Verdadeiro","Falso"],"quiz":{"kind":"vf","level":"facil","answer":"0","explain":"O direito tem lobos superior, médio e inferior. O esquerdo tem só superior e inferior, e a língula faz parte do superior.","ref":"vf-04","hours":"6"}}
]$q$::jsonb) with ordinality z(x, n) on conflict (ref) do nothing;
