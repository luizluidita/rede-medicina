-- =====================================================================
--  Estudantes e publicações de EXEMPLO (fictícios) para testar o app.
--  Rode DEPOIS do schema.sql: SQL Editor > New query > cole tudo > Run.
--  Todos os e-mails terminam em @exemplo.com e a senha de todos é: demo1234
--  Para apagar tudo isso depois, rode o arquivo demo-remover.sql.
--
--  Importante: os exemplos NÃO ficam como administradores. A primeira conta
--  de verdade que você criar no site continua virando a administradora.
-- =====================================================================
do $$
declare
  people text[][] := array[
    ['Ana Benítez','ana','UNA','0'],
    ['Lucas Giménez','lucas','UPAP','0'],
    ['Camila Ortiz','camila','UNINORTE','3'],
    ['Diego Ramírez','diego','UNIDA','0'],
    ['Mariana Acosta','mariana','U. Sudamericana','45'],
    ['Thiago Martins','thiago','UNINORTE','12'],
    ['Julia Fernandes','julia','UPAP','300'],
    ['Bruno Cabral','bruno','','0'],
    ['Sofía Vera','sofia','UNA','0'],
    ['Matías Rojas','matias','UPAP','8'],
    ['Laura Silva','laura','UNIDA','2000'],
    ['Valentina Paz','valentina','U. del Pacífico','0']];
  ids uuid[] := '{}';
  uid uuid; em text; i int;
  t bigint := public._now(); h bigint := 3600000; d bigint := 86400000;
  p1 bigint; p2 bigint; p3 bigint; p4 bigint; p5 bigint; p6 bigint; p7 bigint; p8 bigint;
  o1 bigint; o2 bigint; o3 bigint; conv bigint; a uuid; b uuid;
  ana uuid; lucas uuid; camila uuid; diego uuid; mariana uuid; thiago uuid; julia uuid; bruno uuid; sofia uuid; matias uuid; laura uuid; vale uuid;
begin
  if exists (select 1 from auth.users where email like '%@exemplo.com') then
    raise notice 'Os exemplos já existem. Para recriar, rode antes o demo-remover.sql.';
    return;
  end if;

  for i in 1 .. array_length(people, 1) loop
    uid := gen_random_uuid();
    em := people[i][2] || '@exemplo.com';
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, email_change, email_change_token_new, recovery_token)
    values ('00000000-0000-0000-0000-000000000000', uid, 'authenticated', 'authenticated', em,
      extensions.crypt('demo1234', extensions.gen_salt('bf')), now(),
      '{"provider":"email","providers":["email"]}',
      jsonb_build_object('name', people[i][1], 'faculty', people[i][3], 'adult', true, 'accept_terms', true),
      now(), now(), '', '', '', '');
    insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    values (gen_random_uuid(), uid, uid::text, jsonb_build_object('sub', uid::text, 'email', em, 'email_verified', true), 'email', now(), now(), now());
    -- minutos desde o último acesso (0 = online agora)
    update public.profiles set last_seen = t - people[i][4]::bigint * 60000, created_at = t - 20 * d where id = uid;
    ids := ids || uid;
  end loop;

  ana := ids[1]; lucas := ids[2]; camila := ids[3]; diego := ids[4]; mariana := ids[5]; thiago := ids[6];
  julia := ids[7]; bruno := ids[8]; sofia := ids[9]; matias := ids[10]; laura := ids[11]; vale := ids[12];

  -- Nenhum exemplo é admin (a sua conta real é que vira admin). Lucas e Camila são moderadores.
  update public.profiles set role = 'user' where id = any(ids);
  update public.profiles set role = 'mod' where id in (lucas, camila);
  update public.profiles set verified = true where id in (ana, camila, julia, laura);
  update public.profiles set verify_status = 'pending', verify_requested_at = t - 2 * h where id in (mariana, thiago);
  update public.profiles set bio = 'Futura cardiologista. Compartilho resumos de Fisio e Farmaco.', semester = '5º semestre' where id = ana;
  update public.profiles set bio = 'Plantão, café e Guyton.', semester = '8º semestre' where id = diego;
  update public.profiles set semester = '3º semestre' where id in (lucas, camila, sofia);

  -- Publicações
  insert into public.posts(user_id, type, text, created_at) values
    (ana, 'text', 'Montei um resumo de Farmacologia I só com antibióticos: mecanismo, espectro e efeitos adversos em tabelas. Quem quiser, me chama no chat que eu mando!', t - 26 * h) returning id into p1;
  insert into public.posts(user_id, type, text, anon, anon_faculty, comments_open, created_at) values
    (thiago, 'text', 'Dizem que a prova final de Fisiologia foi adiantada para a próxima sexta. Alguém da turma da manhã confirma?', true, 'UNINORTE', false, t - 50 * 60000) returning id into p2;
  insert into public.posts(user_id, type, text, created_at) values
    (lucas, 'text', 'Dica de estudo pra Cardio: desenha o ciclo cardíaco à mão umas 3 vezes. Depois disso nunca mais esquece as fases.', t - 4 * h) returning id into p3;
  insert into public.posts(user_id, type, text, created_at) values
    (camila, 'poll', 'Qual a matéria mais pesada do 3º semestre?', t - 5 * h) returning id into p4;
  insert into public.posts(user_id, type, text, anon, comments_open, created_at) values
    (bruno, 'text', 'Alguém tem as provas antigas de Bioquímica com gabarito? Posso trocar pelas de Histologia.', true, false, t - 7 * h) returning id into p5;
  insert into public.posts(user_id, type, text, created_at) values
    (diego, 'text', 'Dica pra quem começa o internato: anota tudo num caderninho de bolso. Doses, condutas e o ramal de cada setor. Salvou minha vida no plantão.', t - 30 * h) returning id into p6;
  insert into public.posts(user_id, type, text, anon, comments_open, created_at) values
    (matias, 'text', 'Resumos grátis neste link, só fazer cadastro: resumos-gratis.exemplo', true, false, t - 2 * h) returning id into p7;
  insert into public.posts(user_id, type, text, created_at) values
    (julia, 'text', 'Grupo de estudo de Anatomia na biblioteca, quinta às 14h. Quem topar, comenta aqui!', t - 9 * h) returning id into p8;

  insert into public.poll_options(post_id, label, pos) values (p4, 'Fisiologia', 0) returning id into o1;
  insert into public.poll_options(post_id, label, pos) values (p4, 'Bioquímica', 1) returning id into o2;
  insert into public.poll_options(post_id, label, pos) values (p4, 'Histologia', 2) returning id into o3;
  insert into public.poll_votes(post_id, user_id, option_id) select p4, u, o1 from unnest(array[ana, lucas, diego, sofia, vale]) u;
  insert into public.poll_votes(post_id, user_id, option_id) select p4, u, o2 from unnest(array[julia, matias, laura]) u;
  insert into public.poll_votes(post_id, user_id, option_id) values (p4, bruno, o3);

  -- Gostei / Não gostei
  insert into public.reactions(post_id, user_id, value, created_at) select p1, u, 1, t - h from unnest(array[lucas, camila, diego, mariana, thiago, julia, sofia, matias, laura, vale]) u;
  insert into public.reactions(post_id, user_id, value, created_at) values (p1, bruno, -1, t - h);
  insert into public.reactions(post_id, user_id, value, created_at) select p2, u, 1, t - h from unnest(array[lucas, diego, sofia]) u;
  insert into public.reactions(post_id, user_id, value, created_at) values (p2, julia, -1, t - h);
  insert into public.reactions(post_id, user_id, value, created_at) select p3, u, 1, t - h from unnest(array[ana, camila, mariana, julia, laura]) u;
  insert into public.reactions(post_id, user_id, value, created_at) select p4, u, 1, t - h from unnest(array[ana, diego, sofia]) u;
  insert into public.reactions(post_id, user_id, value, created_at) select p5, u, 1, t - h from unnest(array[ana, lucas, camila, sofia]) u;
  insert into public.reactions(post_id, user_id, value, created_at) select p6, u, 1, t - h from unnest(array[ana, lucas, julia, laura, sofia, matias, vale]) u;
  insert into public.reactions(post_id, user_id, value, created_at) select p8, u, 1, t - h from unnest(array[ana, lucas, sofia]) u;

  -- Fofoca
  insert into public.fofocas(post_id, user_id) select p2, u from unnest(array[diego, sofia, matias, vale]) u;

  -- Comentários
  insert into public.comments(post_id, user_id, text, created_at) values
    (p1, lucas, 'Salvou minha semana, obrigado!', t - 20 * h),
    (p1, sofia, 'Tem o de Farmaco II também?', t - 18 * h),
    (p1, ana, 'Tô montando, sai semana que vem', t - 17 * h),
    (p3, mariana, 'Vou fazer isso hoje mesmo', t - 3 * h),
    (p6, vale, 'Dica de ouro', t - 20 * h),
    (p8, diego, 'Eu vou!', t - 8 * h),
    (p8, sofia, 'Conta comigo', t - 7 * h);

  -- Denúncias (aparecem no painel de moderação)
  insert into public.reports(post_id, user_id, reason, created_at) values
    (p7, ana, 'Spam ou golpe', t - h), (p7, julia, 'Spam ou golpe', t - h), (p7, laura, 'Informação falsa', t - h),
    (p2, julia, 'Informação falsa', t - h);

  -- Uma conversa de exemplo entre Ana e Lucas (mensagens criptografadas)
  if ana < lucas then a := ana; b := lucas; else a := lucas; b := ana; end if;
  insert into public.conversations(a_id, b_id, last_at, created_at) values (a, b, t - 10 * 60000, t - d) returning id into conv;
  insert into public.messages(conv_id, sender_id, body_enc, created_at, read_at) values
    (conv, ana, public._enc('Oi! Você vai no grupo de estudo de Fisio amanhã?'), t - 40 * 60000, t - 39 * 60000),
    (conv, lucas, public._enc('Vou sim, umas 14h na biblioteca'), t - 35 * 60000, t - 34 * 60000),
    (conv, ana, public._enc('Perfeito, levo o resumo de antibióticos'), t - 10 * 60000, null);

  raise notice 'Pronto! 12 estudantes de exemplo criados. Senha de todos: demo1234';
end $$;
