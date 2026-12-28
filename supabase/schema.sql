-- =====================================================================
--  M · Rede social para estudantes de medicina  ·  Banco no Supabase
--  Cole este arquivo inteiro no Supabase: SQL Editor > New query > Run.
--  Pode rodar de novo sem perder dados (cria só o que faltar e atualiza as funções).
--
--  Como a segurança funciona:
--  * Todas as tabelas têm RLS ligado e NENHUMA política de leitura/escrita:
--    o app não lê tabelas diretamente. Tudo passa pelas funções abaixo
--    (RPC), que conferem quem está logado e devolvem só o que a pessoa pode ver.
--  * Em post anônimo, o autor nunca sai do banco, exceto para administradores
--    (função admin_reveal, que fica registrada no audit_log).
--  * O texto das mensagens é criptografado com uma chave guardada no Vault
--    do Supabase. O disco do Supabase também é criptografado (AES-256) e
--    toda conexão usa HTTPS.
--  * Mensagens temporárias e apagadas somem para os usuários, mas continuam
--    guardadas no banco (backup de segurança previsto nos Termos).
-- =====================================================================

create extension if not exists pgcrypto with schema extensions;

-- Chave das mensagens, guardada no Vault (criada uma única vez).
do $$
begin
  if not exists (select 1 from vault.secrets where name = 'm_message_key') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'm_message_key', 'Chave de criptografia das mensagens do chat');
  end if;
end $$;

-- ---------------------------------------------------------------------
-- Tabelas
-- ---------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null default '',
  name text not null,
  username text not null unique,
  faculty text not null default '',
  semester text not null default '',
  bio text not null default '',
  avatar_url text,
  role text not null default 'user' check (role in ('user','mod','admin')),
  verified boolean not null default false,
  verify_status text not null default 'none' check (verify_status in ('none','pending','rejected')),
  verify_requested_at bigint,
  show_online boolean not null default true,
  last_seen bigint not null default 0,
  banned boolean not null default false,
  accepted_terms_at bigint,
  adult_confirmed boolean not null default false,
  created_at bigint not null
);

create table if not exists public.posts (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles(id),
  type text not null check (type in ('text','photo','file','poll')),
  text text not null default '',
  anon boolean not null default false,
  anon_faculty text not null default '',
  comments_open boolean not null default true,
  file_path text, file_name text, file_size bigint, file_mime text,
  hidden boolean not null default false,
  hidden_reason text not null default '',
  removed boolean not null default false,
  reviewed boolean not null default false,
  created_at bigint not null
);
create index if not exists posts_user on public.posts(user_id);

create table if not exists public.poll_options (
  id bigint generated always as identity primary key,
  post_id bigint not null references public.posts(id),
  label text not null, pos int not null
);
-- Quiz: usa as mesmas opções e votos da enquete, com uma resposta certa.
alter table public.posts drop constraint if exists posts_type_check;
alter table public.posts add constraint posts_type_check check (type in ('text','photo','file','poll','quiz'));
alter table public.posts add column if not exists quiz_kind text not null default '';    -- abcd, vf, foto ou pistas
alter table public.posts add column if not exists quiz_level text not null default '';   -- facil, media, dificil ou vazio
alter table public.posts add column if not exists quiz_explain text not null default ''; -- explicação que aparece depois de responder
alter table public.posts add column if not exists quiz_ref text not null default '';     -- código da pergunta do banco (game_questions)
alter table public.posts add column if not exists quiz_ends_at bigint;                  -- fim do tempo: mostra a resposta e abre os comentários
-- Pergunte a um veterano: post de texto marcado como pergunta; ask_seen é o último comentário que o autor já viu.
alter table public.posts add column if not exists ask boolean not null default false;
alter table public.posts add column if not exists ask_seen bigint not null default 0;
create index if not exists posts_ask on public.posts(id) where ask;
alter table public.poll_options add column if not exists correct boolean not null default false;
create index if not exists posts_quiz_ref on public.posts(created_at) where quiz_ref <> '';
create index if not exists posts_quiz on public.posts(id desc) where type = 'quiz';
create table if not exists public.poll_votes (
  post_id bigint not null references public.posts(id),
  user_id uuid not null references public.profiles(id),
  option_id bigint not null references public.poll_options(id),
  primary key (post_id, user_id)
);
create index if not exists poll_votes_user on public.poll_votes(user_id);
create table if not exists public.reactions (
  post_id bigint not null references public.posts(id),
  user_id uuid not null references public.profiles(id),
  value int not null check (value in (1,-1)),
  created_at bigint not null,
  primary key (post_id, user_id)
);
create table if not exists public.fofocas (
  post_id bigint not null references public.posts(id),
  user_id uuid not null references public.profiles(id),
  primary key (post_id, user_id)
);
create table if not exists public.comments (
  id bigint generated always as identity primary key,
  post_id bigint not null references public.posts(id),
  user_id uuid not null references public.profiles(id),
  text text not null,
  removed boolean not null default false,
  created_at bigint not null
);
create index if not exists comments_post on public.comments(post_id);
-- Pessoas marcadas com @: {"nome.de.usuario": "id"} do momento do comentário (quem troca de nome de usuário continua marcado).
alter table public.comments add column if not exists mentions jsonb not null default '{}';
create table if not exists public.reports (
  id bigint generated always as identity primary key,
  post_id bigint not null references public.posts(id),
  user_id uuid not null references public.profiles(id),
  reason text not null,
  status text not null default 'open',
  created_at bigint not null,
  unique (post_id, user_id)
);
create table if not exists public.saved (
  post_id bigint not null references public.posts(id),
  user_id uuid not null references public.profiles(id),
  created_at bigint not null,
  primary key (post_id, user_id)
);
-- Quem acompanha uma publicação recebe aviso a cada comentário novo.
create table if not exists public.follows (
  post_id bigint not null references public.posts(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at bigint not null,
  primary key (post_id, user_id)
);
alter table public.follows enable row level security;
revoke all on public.follows from anon, authenticated;
create table if not exists public.conversations (
  id bigint generated always as identity primary key,
  a_id uuid not null references public.profiles(id),
  b_id uuid not null references public.profiles(id),
  timer_seconds int not null default 0,
  last_at bigint not null,
  created_at bigint not null
);
create table if not exists public.messages (
  id bigint generated always as identity primary key,
  conv_id bigint not null references public.conversations(id),
  sender_id uuid not null references public.profiles(id),
  kind text not null default 'msg',
  body_enc bytea,
  file_path text, file_name text, file_size bigint, file_mime text,
  timer_seconds int not null default 0,
  read_at bigint,
  expires_at bigint,
  deleted_at bigint,
  created_at bigint not null
);
create index if not exists messages_conv on public.messages(conv_id, id);
create table if not exists public.settings (key text primary key, value text not null);
create table if not exists public.audit_log (
  id bigint generated always as identity primary key,
  actor_id uuid not null,
  action text not null,
  target text not null default '',
  created_at bigint not null
);

-- Loja de materiais de estudo
create table if not exists public.listings (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles(id),
  category text not null check (category in ('resumo','mapa','questoes','flashcards','videoaula','monitoria','outro')),
  title text not null,
  description text not null default '',
  subject text not null default '',
  price bigint not null check (price > 0), -- em centavos de real (2550 = R$ 25,50)
  currency text not null default 'BRL',
  anon boolean not null default false,
  anon_faculty text not null default '',
  preview_text text not null default '',
  cover_path text,
  file_path text, file_name text, file_size bigint, file_mime text,
  link_url text,
  status text not null default 'active' check (status in ('active','paused','removed')),
  hidden boolean not null default false,
  hidden_reason text not null default '',
  reviewed boolean not null default false,
  created_at bigint not null,
  updated_at bigint not null
);
create index if not exists listings_user on public.listings(user_id);
-- Semestre do curso para o qual o material serve (vazio = não informado).
alter table public.listings add column if not exists semester smallint check (semester between 1 and 12);
-- Pedido de compra. payment_method 'direct' = combinado pelo chat (v1).
-- Para pagamento dentro do app: payment_method 'mercadopago', payment_ref
-- (código da transação) e fee_amount (comissão do app, ver settings.shop_fee_percent).
create table if not exists public.orders (
  id bigint generated always as identity primary key,
  listing_id bigint not null references public.listings(id),
  buyer_id uuid not null references public.profiles(id),
  seller_id uuid not null references public.profiles(id),
  price bigint not null,
  currency text not null default 'BRL',
  status text not null default 'pending' check (status in ('pending','released','cancelled')),
  cancelled_by text not null default '',
  payment_method text not null default 'direct',
  payment_status text not null default 'unconfirmed',
  payment_ref text,
  fee_amount bigint not null default 0,
  conv_id bigint references public.conversations(id),
  buyer_seen boolean not null default true,
  created_at bigint not null,
  released_at bigint,
  cancelled_at bigint
);
create unique index if not exists orders_one_open on public.orders(listing_id, buyer_id) where status <> 'cancelled';
create index if not exists orders_seller on public.orders(seller_id, status);
-- Venda paga pelo app que o vendedor ainda não viu (bolinha em Vendas).
alter table public.orders add column if not exists seller_seen boolean not null default true;
create index if not exists orders_buyer on public.orders(buyer_id);
create table if not exists public.listing_reviews (
  order_id bigint primary key references public.orders(id),
  listing_id bigint not null references public.listings(id),
  buyer_id uuid not null references public.profiles(id),
  seller_id uuid not null references public.profiles(id),
  stars int not null check (stars between 1 and 5),
  text text not null default '',
  created_at bigint not null
);
create index if not exists listing_reviews_listing on public.listing_reviews(listing_id);
create table if not exists public.listing_reports (
  id bigint generated always as identity primary key,
  listing_id bigint not null references public.listings(id),
  user_id uuid not null references public.profiles(id),
  reason text not null,
  status text not null default 'open',
  created_at bigint not null,
  unique (listing_id, user_id)
);
-- Pagamento pelo app (Mercado Pago). Cada tentativa de pagamento de um pedido é uma
-- linha em payments; o "hash" é o nosso código, enviado como external_reference.
create table if not exists public.payments (
  id bigint generated always as identity primary key,
  order_id bigint not null references public.orders(id),
  provider text not null default 'mercadopago',
  hash text unique,
  amount bigint not null,
  fee bigint not null default 0,
  status text not null default 'created' check (status in ('created','waiting','paid','cancelled','reversed','duplicate')),
  method text not null default '',
  raw jsonb,
  created_at bigint not null,
  paid_at bigint,
  updated_at bigint
);
create index if not exists payments_order on public.payments(order_id);
-- Saque do vendedor. dest_enc = dados de recebimento (Pix, conta ou carteira), criptografados.
create table if not exists public.payouts (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles(id),
  amount bigint not null check (amount > 0),
  method text not null check (method in ('pix','banco','carteira')),
  dest_enc bytea,
  status text not null default 'requested' check (status in ('requested','processing','paid','rejected','cancelled')),
  admin_note text not null default '',
  user_seen boolean not null default true,
  created_at bigint not null,
  done_at bigint,
  done_by uuid
);
create index if not exists payouts_user on public.payouts(user_id, id);
alter table public.payouts drop constraint if exists payouts_status_check;
alter table public.payouts add constraint payouts_status_check check (status in ('requested','processing','paid','rejected','cancelled'));
alter table public.payments alter column provider set default 'mercadopago';
-- mp_id: número do pagamento que valeu. refunded_ids: números já devolvidos (um aviso
-- atrasado dizendo "aprovado" não vale mais). disputed: valor segurado por contestação.
alter table public.payments add column if not exists mp_id text;
alter table public.payments add column if not exists refunded_ids text[] not null default '{}';
alter table public.payments add column if not exists disputed boolean not null default false;
-- Pagamentos que precisam ser conferidos à mão (código desconhecido, valor menor,
-- pago duas vezes no mesmo link, devolvido só em parte).
create table if not exists public.pay_issues (
  id bigint generated always as identity primary key,
  hash text not null,
  reason text not null,
  amount bigint,
  raw jsonb,
  resolved boolean not null default false,
  created_at bigint not null,
  unique (hash, reason)
);
create index if not exists payouts_status on public.payouts(status);
-- Extrato do vendedor: o saldo é a soma. Venda entra (já sem a comissão) e fica
-- "a liberar" até available_at; saque sai na hora; estorno tira o valor de volta.
create table if not exists public.wallet_entries (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles(id),
  kind text not null check (kind in ('sale','reversal','payout','payout_back')),
  amount bigint not null,
  order_id bigint references public.orders(id),
  payout_id bigint references public.payouts(id),
  available_at bigint not null,
  created_at bigint not null
);
create index if not exists wallet_entries_user on public.wallet_entries(user_id, id);
-- Loja em reais: todo valor é guardado em centavos. Banco antigo (guaranis)
-- é convertido uma vez só: Gs. 1100 = R$ 1,00, arredondado para real inteiro.
alter table public.listings alter column currency set default 'BRL';
alter table public.orders alter column currency set default 'BRL';
do $$ begin
  if not exists(select 1 from public.settings where key = 'shop_currency') then
    if exists(select 1 from public.payments) or exists(select 1 from public.payouts) or exists(select 1 from public.wallet_entries) then
      raise exception 'Há pagamentos em guaranis: converta à mão antes de passar a loja para reais.';
    end if;
    update public.listings set price = greatest(1, round(price / 1100.0)) * 100, currency = 'BRL' where currency = 'PYG';
    update public.orders set price = greatest(1, round(price / 1100.0)) * 100, fee_amount = 0, currency = 'BRL' where currency = 'PYG';
    delete from public.settings where key = 'shop_min_payout';
    insert into public.settings(key, value) values ('shop_currency', 'BRL');
  end if;
end $$;
insert into public.settings(key, value) values ('shop_fee_percent', '20'), ('shop_hold_days', '7'), ('shop_min_payout', '4000'), ('pay_online', 'off')
  on conflict (key) do nothing;

-- Conversa de pedido em anúncio anônimo: uma por anúncio, e o vendedor (anon_id)
-- aparece para o comprador como "Vendedor anônimo".
alter table public.conversations add column if not exists listing_id bigint references public.listings(id);
alter table public.conversations add column if not exists anon_id uuid references public.profiles(id);
alter table public.conversations drop constraint if exists conversations_a_id_b_id_key;
create unique index if not exists conversations_pair on public.conversations (a_id, b_id, coalesce(listing_id, 0));

-- RLS ligado em tudo, sem políticas: acesso só pelas funções.
do $$
declare t text;
begin
  foreach t in array array['profiles','posts','poll_options','poll_votes','reactions','fofocas','comments','reports','saved','conversations','messages','settings','audit_log','listings','orders','listing_reviews','listing_reports','payments','payouts','wallet_entries','pay_issues'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- Funções auxiliares (internas)
-- ---------------------------------------------------------------------
create or replace function public._now() returns bigint language sql volatile as
$$ select (extract(epoch from clock_timestamp()) * 1000)::bigint $$;

create or replace function public._msg_key() returns text
language sql stable security definer set search_path = '' as
$$ select decrypted_secret from vault.decrypted_secrets where name = 'm_message_key' limit 1 $$;

create or replace function public._enc(t text) returns bytea
language sql security definer set search_path = '' as
$$ select case when coalesce(t, '') = '' then null else extensions.pgp_sym_encrypt(t, public._msg_key()) end $$;

create or replace function public._dec(b bytea) returns text
language sql security definer set search_path = '' as
$$ select case when b is null then '' else extensions.pgp_sym_decrypt(b, public._msg_key()) end $$;

-- Usuário logado (e atualiza o "visto por último").
create or replace function public._me() returns public.profiles
language plpgsql security definer set search_path = public as $$
declare me profiles;
begin
  select * into me from profiles where id = auth.uid();
  if me.id is null then raise exception 'Entre na sua conta para continuar.' using errcode = '28000'; end if;
  if me.banned then raise exception 'Esta conta foi suspensa pela administração.' using errcode = '28000'; end if;
  if me.last_seen < _now() - 30000 then
    update profiles set last_seen = _now() where id = me.id;
    me.last_seen := _now();
  end if;
  return me;
end $$;

create or replace function public._need_terms(me public.profiles) returns void language plpgsql as $$
begin
  if me.accepted_terms_at is null or not me.adult_confirmed then
    raise exception 'Confirme que tem 18 anos ou mais e aceite os Termos para continuar.' using errcode = 'P0001';
  end if;
end $$;

create or replace function public._is_mod(me public.profiles) returns boolean language sql immutable as
$$ select me.role in ('mod','admin') $$;

create or replace function public._fail(msg text) returns void language plpgsql as
$$ begin raise exception '%', msg using errcode = 'P0001'; end $$;

create or replace function public._clip(v text, maxlen int, field text) returns text language plpgsql as $$
declare s text := btrim(coalesce(v, ''));
begin
  if length(s) > maxlen then perform _fail(field || ' pode ter no máximo ' || maxlen || ' caracteres.'); end if;
  return s;
end $$;

create or replace function public._log(actor uuid, action text, target text) returns void
language sql security definer set search_path = public as
$$ insert into audit_log(actor_id, action, target, created_at) values (actor, action, target, _now()) $$;

-- Status online respeitando a privacidade (quem esconde também não vê).
-- O horário sai arredondado no minuto: exato, ele coincidia com o da publicação e revelava o autor anônimo.
create or replace function public._presence(u public.profiles, viewer public.profiles) returns jsonb language sql stable as $$
  select case
    when viewer.id is null or not viewer.show_online or not u.show_online then null
    when _now() - u.last_seen < 120000 then jsonb_build_object('state','online','last_seen',u.last_seen / 60000 * 60000)
    when _now() - u.last_seen < 3*86400000::bigint then jsonb_build_object('state','recent','last_seen',u.last_seen / 60000 * 60000)
    else jsonb_build_object('state','off','last_seen',u.last_seen / 60000 * 60000) end
$$;

create or replace function public._user(u public.profiles, viewer public.profiles) returns jsonb language sql stable as $$
  select case when u.id is null then null else jsonb_build_object(
    'id', u.id, 'name', u.name, 'username', u.username, 'faculty', u.faculty, 'semester', u.semester,
    'verified', u.verified, 'role', u.role, 'avatar', u.avatar_url, 'presence', _presence(u, viewer)) end
$$;

create or replace function public._file(path text, name text, size bigint, mime text) returns jsonb language sql immutable as $$
  select case when path is null then null else jsonb_build_object(
    'path', path, 'name', name, 'size', size, 'mime', mime, 'image', coalesce(mime, '') like 'image/%') end
$$;

-- Quiz ainda no tempo de responder (até lá, sem resposta certa e sem comentários).
create or replace function public._quiz_running(p public.posts) returns boolean language sql volatile as
$$ select p.type = 'quiz' and p.quiz_ends_at is not null and public._now() < p.quiz_ends_at $$;

-- Respostas que quem perguntou ainda não viu.
create or replace function public._ask_new(p public.posts) returns bigint language sql stable security definer set search_path = public as $$
  select count(*) from comments c where c.post_id = p.id and not c.removed and c.user_id <> p.user_id and c.id > p.ask_seen
$$;

-- Monta a publicação como o usuário pode ver.
create or replace function public._post(p public.posts, viewer public.profiles, moderation boolean default false) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare out jsonb; author profiles; up int; dn int; my int; fo int; myfo boolean; v_mine bigint; v_done boolean; v_run boolean := _quiz_running(p);
begin
  if p.hidden and not moderation then
    return jsonb_build_object('id', p.id, 'hidden', true, 'hidden_reason', p.hidden_reason, 'mine', p.user_id = viewer.id, 'created_at', p.created_at);
  end if;
  if not p.anon then select * into author from profiles where id = p.user_id; end if;
  select coalesce(sum((value = 1)::int), 0), coalesce(sum((value = -1)::int), 0), coalesce(max(case when user_id = viewer.id then value end), 0)
    into up, dn, my from reactions where post_id = p.id;
  select count(*), coalesce(bool_or(user_id = viewer.id), false) into fo, myfo from fofocas where post_id = p.id;
  out := jsonb_build_object(
    'id', p.id, 'type', p.type, 'text', p.text, 'created_at', p.created_at,
    'anon', p.anon, 'anon_faculty', case when p.anon then p.anon_faculty else '' end,
    'author', case when p.anon then null else _user(author, viewer) end,
    'mine', p.user_id = viewer.id, 'comments_open', p.comments_open and not v_run,
    'comment_count', (select count(*) from comments where post_id = p.id and not removed),
    'up', up, 'dn', dn, 'my', my, 'fofoca', fo, 'my_fofoca', myfo,
    'saved', exists(select 1 from saved where post_id = p.id and user_id = viewer.id),
    'following', exists(select 1 from follows where post_id = p.id and user_id = viewer.id),
    'file', _file(p.file_path, p.file_name, p.file_size, p.file_mime),
    'hidden', p.hidden, 'hidden_reason', p.hidden_reason);
  if p.ask then
    -- Resposta é comentário de outra pessoa. Só quem perguntou recebe o número de novas.
    out := out || jsonb_build_object('ask', true,
      'answers', (select count(*) from comments c where c.post_id = p.id and not c.removed and c.user_id <> p.user_id),
      'new_answers', case when p.user_id = viewer.id then _ask_new(p) else 0 end);
  end if;
  if p.type = 'poll' then
    out := out || jsonb_build_object('poll', jsonb_build_object(
      'options', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'label', o.label,
          'votes', (select count(*) from poll_votes v where v.option_id = o.id)) order by o.pos)
        from poll_options o where o.post_id = p.id), '[]'::jsonb),
      'total', (select count(*) from poll_votes where post_id = p.id),
      'my_vote', (select option_id from poll_votes where post_id = p.id and user_id = viewer.id)));
  end if;
  if p.type = 'quiz' then
    -- A resposta certa, a explicação e os votos só saem do banco quando o tempo acaba (antes, só para o autor e para a moderação, e só em quiz escrito por ele).
    -- Pergunta do banco (quiz_ref): ninguém vê antes, nem quem publicou nem a moderação, senão publicar seria um jeito de colher respostas.
    select option_id into v_mine from poll_votes where post_id = p.id and user_id = viewer.id;
    v_done := not v_run or (p.quiz_ref = '' and (p.user_id = viewer.id or moderation));
    out := out || jsonb_build_object('quiz', jsonb_build_object(
      'kind', p.quiz_kind, 'level', p.quiz_level, 'bank', p.quiz_ref <> '', 'done', v_done, 'ended', not v_run, 'left', case when v_run then greatest(p.quiz_ends_at - _now(), 0) else 0 end, 'will_open', p.comments_open, 'my_vote', v_mine,
      'explain', case when v_done then p.quiz_explain else '' end,
      'options', coalesce((select jsonb_agg(case when v_done
          then jsonb_build_object('id', o.id, 'label', o.label, 'correct', o.correct, 'votes', (select count(*) from poll_votes v where v.option_id = o.id))
          else jsonb_build_object('id', o.id, 'label', o.label) end order by o.pos)
        from poll_options o where o.post_id = p.id), '[]'::jsonb),
      'total', (select count(*) from poll_votes where post_id = p.id),
      'hits', case when v_done then (select count(*) from poll_votes v join poll_options o on o.id = v.option_id where v.post_id = p.id and o.correct) end));
  end if;
  return out;
end $$;

create or replace function public._get_post(pid bigint) returns public.posts
language plpgsql stable security definer set search_path = public as $$
declare p posts;
begin
  select * into p from posts where id = pid and not removed;
  if p.id is null then perform _fail('Publicação não encontrada ou removida.'); end if;
  return p;
end $$;

-- "Gostei" recebidos só em posts NÃO anônimos (para não revelar autores).
create or replace function public._likes(uid uuid, since bigint default 0) returns int language sql stable security definer set search_path = public as $$
  select count(*)::int from reactions r join posts p on p.id = r.post_id
  where p.user_id = uid and not p.anon and not p.removed and not p.hidden and r.value = 1 and r.created_at >= since
$$;

-- Novo usuário: cria o perfil. A primeira conta vira administradora.
create or replace function public._username(base text) returns text language plpgsql security definer set search_path = public as $$
declare u text; c text; n int := 1;
begin
  u := lower(regexp_replace(translate(coalesce(base, ''), 'áàâãäéèêëíìîïóòôõöúùûüçñÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑ', 'aaaaaeeeeiiiiooooouuuucnAAAAAEEEEIIIIOOOOOUUUUCN'), '[^a-zA-Z0-9._]+', '.', 'g'));
  u := left(btrim(u, '.'), 20);
  if length(u) < 3 then u := 'estudante'; end if;
  c := u;
  while exists(select 1 from profiles where username = c) loop n := n + 1; c := u || n; end loop;
  return c;
end $$;

create or replace function public._on_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare md jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb); nm text; parts text[];
begin
  nm := left(btrim(coalesce(md->>'name', md->>'full_name', split_part(new.email, '@', 1))), 60);
  if length(nm) < 2 then nm := 'Estudante'; end if;
  parts := regexp_split_to_array(nm, '\s+');
  insert into profiles(id, email, name, username, faculty, avatar_url, role, accepted_terms_at, adult_confirmed, last_seen, created_at)
  values (new.id, coalesce(new.email, ''), nm,
    _username(parts[1] || coalesce('.' || parts[2], '')),
    left(coalesce(md->>'faculty', ''), 60),
    null,
    case when exists(select 1 from profiles where role = 'admin') then 'user' else 'admin' end,
    case when (md->>'accept_terms')::boolean is true then _now() end,
    coalesce((md->>'adult')::boolean, false),
    _now(), _now());
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function public._on_new_user();

-- ---------------------------------------------------------------------
-- Conta e perfil
-- ---------------------------------------------------------------------
create or replace function public.get_me() returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _me();
begin
  return _user(me, me) || jsonb_build_object('email', me.email, 'bio', me.bio, 'show_online', me.show_online,
    'verify_status', me.verify_status, 'needs_terms', me.accepted_terms_at is null or not me.adult_confirmed,
    'unread', (select count(*) from messages m join conversations c on c.id = m.conv_id
      where (c.a_id = me.id or c.b_id = me.id) and m.sender_id <> me.id and m.kind = 'msg' and m.read_at is null and m.deleted_at is null));
end $$;

-- Para quem entrou com Google: confirma 18+ e aceite dos Termos.
create or replace function public.accept_terms(p_adult boolean, p_accept boolean) returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _me();
begin
  if not coalesce(p_adult, false) then perform _fail('É preciso ter 18 anos ou mais para usar o app.'); end if;
  if not coalesce(p_accept, false) then perform _fail('Aceite os Termos de uso e a Política de privacidade para continuar.'); end if;
  update profiles set adult_confirmed = true, accepted_terms_at = _now() where id = me.id;
  return get_me();
end $$;

create or replace function public.update_me(p jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _me(); v_name text; v_user text;
begin
  v_name := case when p ? 'name' then _clip(p->>'name', 60, 'Nome') else me.name end;
  if length(v_name) < 2 then perform _fail('Escreva seu nome.'); end if;
  v_user := me.username;
  if p ? 'username' then
    v_user := lower(ltrim(_clip(p->>'username', 24, 'Nome de usuário'), '@'));
    if v_user !~ '^[a-z0-9._]{3,24}$' then perform _fail('Nome de usuário: 3 a 24 letras, números, ponto ou _.'); end if;
    if exists(select 1 from profiles where username = v_user and id <> me.id) then perform _fail('Esse nome de usuário já está em uso.'); end if;
  end if;
  update profiles set name = v_name, username = v_user,
    faculty = case when p ? 'faculty' then _clip(p->>'faculty', 60, 'Faculdade') else faculty end,
    semester = case when p ? 'semester' then _clip(p->>'semester', 30, 'Semestre') else semester end,
    bio = case when p ? 'bio' then _clip(p->>'bio', 300, 'Bio') else bio end,
    show_online = case when p ? 'show_online' then (p->>'show_online')::boolean else show_online end,
    avatar_url = case when p ? 'avatar_url' then left(p->>'avatar_url', 500) else avatar_url end
  where id = me.id;
  return get_me();
end $$;

create or replace function public.request_verify(p_cancel boolean default false) returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _me();
begin
  if p_cancel then update profiles set verify_status = 'none' where id = me.id and verify_status = 'pending';
  else
    if me.verified then perform _fail('Seu perfil já é verificado.'); end if;
    update profiles set verify_status = 'pending', verify_requested_at = _now() where id = me.id;
  end if;
  return get_me();
end $$;

-- Ponto de novidades: o app manda até onde a pessoa já viu (feed e loja) e
-- recebe o que há de novo desde então, além de mensagens e pedidos.
drop function if exists public.ping();
create or replace function public.ping(p_feed_seen bigint default null, p_shop_seen bigint default null) returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _me();
begin
  return jsonb_build_object('t', _now(),
    'unread', (select count(*) from messages m join conversations c on c.id = m.conv_id
      where (c.a_id = me.id or c.b_id = me.id) and m.sender_id <> me.id and m.kind = 'msg' and m.read_at is null and m.deleted_at is null),
    'feed_top', coalesce((select max(id) from posts x where not removed and not ask and (type <> 'quiz' or _quiz_running(x))), 0),
    'feed_new', case when p_feed_seen is null then 0 else
      (select count(*) from (select 1 from posts x where id > p_feed_seen and not ask and (type <> 'quiz' or _quiz_running(x)) and not removed and not hidden and user_id <> me.id limit 99) x) end,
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

-- ---------------------------------------------------------------------
-- Feed e publicações
-- ---------------------------------------------------------------------
create or replace function public.feed(p_before bigint default null) returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _me(); arr jsonb;
begin
  perform _need_terms(me);
  select coalesce(jsonb_agg(_post(p, me) order by p.id desc), '[]') into arr
  from (select * from posts x where not removed and not ask and (type <> 'quiz' or _quiz_running(x)) and id < coalesce(p_before, 9223372036854775807) order by id desc limit 20) p; -- quiz só enquanto corre; depois fica em quiz_list 'mine'
  return jsonb_build_object('posts', arr, 'more', jsonb_array_length(arr) = 20);
end $$;

create or replace function public.get_post(p_id bigint) returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _me();
begin return _post(_get_post(p_id), me); end $$;

create or replace function public.create_post(p jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _me(); v_type text := coalesce(p->>'type', 'text'); v_text text; v_anon boolean := coalesce((p->>'anon')::boolean, false);
  v_opts text[]; v_id bigint; o text; i int := 0; f jsonb := p->'file';
  v_ask boolean := v_type = 'text' and coalesce((p->>'ask')::boolean, false);
  z jsonb := coalesce(p->'quiz', '{}'); v_kind text := ''; v_ans int; v_exp text := '';
begin
  perform _need_terms(me);
  if v_type not in ('text','photo','file','poll','quiz') then v_type := 'text'; end if;
  -- As perguntas do banco só existem no jogo. App antigo que manda só o código sorteado recebe o aviso.
  if v_type = 'quiz' and z->>'ref' <> '' and not z ? 'answer' then perform _fail('As perguntas prontas agora ficam só no jogo. Escreva a sua.'); end if;
  if v_type = 'quiz' and exists (select 1 from game_questions where kind <> 'foto' and _quiz_same(q, coalesce(p->>'text', ''))) then perform _fail('Esta pergunta é do jogo e não pode ser publicada. Escreva a sua.'); end if;
  v_text := _clip(p->>'text', 5000, 'O texto');
  if v_type = 'poll' then
    select array_agg(btrim(x)) into v_opts from jsonb_array_elements_text(coalesce(p->'options', '[]')) x where btrim(x) <> '';
    if v_text = '' then perform _fail('Escreva a pergunta da enquete.'); end if;
    if coalesce(array_length(v_opts, 1), 0) not between 2 and 6 then perform _fail('A enquete precisa de 2 a 6 opções.'); end if;
  end if;
  if v_type = 'quiz' then
    v_kind := coalesce(z->>'kind', '');
    if v_kind not in ('abcd','vf','foto','pistas') then perform _fail('Modelo de quiz inválido.'); end if;
    if v_text !~ '[^[:space:]\u200b-\u200f\ufeff]' then perform _fail(case when v_kind = 'pistas' then 'Escreva as pistas.' else 'Escreva a pergunta do quiz.' end); end if;
    if v_kind = 'vf' then v_opts := array['Verdadeiro','Falso'];
    else select array_agg(btrim(x) order by n) into v_opts from jsonb_array_elements_text(coalesce(p->'options', '[]')) with ordinality t(x, n); end if;
    if coalesce(array_length(v_opts, 1), 0) not between 2 and 6 or exists(select 1 from unnest(v_opts) x where x !~ '[^[:space:]\u200b-\u200f\ufeff]') then perform _fail('O quiz precisa de 2 a 6 alternativas preenchidas.'); end if;
    if (select count(distinct lower(left(x, 80))) from unnest(v_opts) x) < array_length(v_opts, 1) then perform _fail('Há alternativas repetidas.'); end if;
    v_ans := case when z->>'answer' ~ '^[0-5]$' then (z->>'answer')::int end;
    if v_ans is null or v_ans >= array_length(v_opts, 1) then perform _fail('Marque qual é a resposta certa.'); end if;
    v_exp := _clip(z->>'explain', 500, 'A explicação');
    if v_kind = 'foto' and (f is null or f->>'path' is null or coalesce(f->>'mime', '') not like 'image/%') then perform _fail('Escolha uma foto para o quiz.'); end if;
  end if;
  if v_ask and v_text !~ '[^[:space:]\u200b-\u200f\ufeff]' then perform _fail('Escreva a sua pergunta.'); end if;
  if v_type = 'text' and v_text = '' then perform _fail('Escreva alguma coisa.'); end if;
  if v_type in ('photo','file') and (f is null or f->>'path' is null) then perform _fail(case when v_type = 'photo' then 'Escolha uma foto.' else 'Escolha um arquivo.' end); end if;
  if v_type = 'photo' and coalesce(f->>'mime', '') not like 'image/%' then perform _fail('Envie uma foto (JPG, PNG, WEBP ou GIF).'); end if;
  insert into posts(user_id, type, text, anon, anon_faculty, comments_open, file_path, file_name, file_size, file_mime, quiz_kind, quiz_level, quiz_explain, quiz_ref, quiz_ends_at, ask, created_at)
  values (me.id, v_type, v_text, v_anon,
    case when v_anon and coalesce((p->>'show_faculty')::boolean, false) then me.faculty else '' end,
    v_ask or coalesce((p->>'comments_open')::boolean, not v_anon),  -- pergunta sempre nasce aberta, mesmo anônima
    case when v_type in ('photo','file') or v_kind = 'foto' then left(f->>'path', 300) end,
    case when v_kind = 'foto' then 'quiz' || coalesce(substring(f->>'path' from '\.[A-Za-z0-9]{1,5}$'), '')  -- o nome original poderia entregar a resposta
      when v_type in ('photo','file') then left(f->>'name', 160) end,
    case when v_type in ('photo','file') or v_kind = 'foto' then (f->>'size')::bigint end,
    case when v_type in ('photo','file') or v_kind = 'foto' then left(f->>'mime', 120) end,
    v_kind,
    case when v_type = 'quiz' and z->>'level' in ('facil','media','dificil') then z->>'level' else '' end,
    v_exp,
    '',
    case when v_type = 'quiz' then _now() + (case when z->>'hours' in ('1','6','24') then (z->>'hours')::int else 24 end) * 3600000::bigint end,
    v_ask, _now())
  returning id into v_id;
  if v_type in ('poll','quiz') then
    foreach o in array v_opts loop
      insert into poll_options(post_id, label, pos, correct) values (v_id, left(o, 80), i, v_type = 'quiz' and i = v_ans); i := i + 1;
    end loop;
  end if;
  return _post(_get_post(v_id), me);
end $$;

create or replace function public.delete_post(p_id bigint) returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _me(); p posts := _get_post(p_id);
begin
  if p.user_id <> me.id then perform _fail('Só o autor pode apagar.'); end if;
  update posts set removed = true where id = p.id;  -- continua guardado no banco
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.react(p_id bigint, p_value int) returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _me(); p posts := _get_post(p_id);
begin
  if p_value = 0 then delete from reactions where post_id = p.id and user_id = me.id;
  elsif p_value in (1,-1) then
    insert into reactions(post_id, user_id, value, created_at) values (p.id, me.id, p_value, _now())
    on conflict (post_id, user_id) do update set value = excluded.value, created_at = excluded.created_at;
  else perform _fail('Reação inválida.'); end if;
  return _post(p, me);
end $$;

create or replace function public.toggle_fofoca(p_id bigint) returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _me(); p posts := _get_post(p_id);
begin
  if exists(select 1 from fofocas where post_id = p.id and user_id = me.id) then delete from fofocas where post_id = p.id and user_id = me.id;
  else insert into fofocas(post_id, user_id) values (p.id, me.id) on conflict do nothing; end if;
  return _post(p, me);
end $$;

create or replace function public.vote(p_id bigint, p_option bigint) returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _me(); p posts := _get_post(p_id);
begin
  if not exists(select 1 from poll_options where id = p_option and post_id = p.id) then perform _fail('Opção inválida.'); end if;
  if p.type = 'quiz' then  -- quiz: uma resposta só, e o autor não responde o próprio
    if p.user_id = me.id then perform _fail(case when p.quiz_ref <> '' then 'Quem publica não responde o próprio quiz.' else 'Você já sabe a resposta deste quiz.' end); end if;
    if p.hidden then perform _fail('Publicação ocultada.'); end if;
    if not _quiz_running(p) then return _post(p, me); end if;  -- o tempo acabou: devolve o resultado
    insert into poll_votes(post_id, user_id, option_id) values (p.id, me.id, p_option) on conflict (post_id, user_id) do nothing;
    if p.quiz_ref <> '' then perform _game_mark(me.id, p.quiz_ref); end if; -- já viu: descansa no jogo e no sorteio
    return _post(p, me);
  end if;
  insert into poll_votes(post_id, user_id, option_id) values (p.id, me.id, p_option)
  on conflict (post_id, user_id) do update set option_id = excluded.option_id;
  return _post(p, me);
end $$;

-- Perguntas prontas já publicadas nos últimos 30 dias (só apps antigos usam; o sorteio agora é quiz_draw).
create or replace function public.quiz_used() returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _me();
begin
  return coalesce((select jsonb_agg(r) from (select distinct quiz_ref as r from posts where quiz_ref <> '' and not removed and created_at > _now() - 30*86400000::bigint limit 1000) x), '[]');
end $$;

-- Listas de quizzes: 'open' (ainda dá tempo e a pessoa não respondeu), 'ended' (encerrados)
-- e 'mine' (os que ela respondeu ou publicou, com o placar dos que já terminaram).
create or replace function public.quiz_list(p_which text, p_before bigint default null) returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _me(); ids bigint[]; arr jsonb; res jsonb; v_all int; v_hits int;
begin
  perform _need_terms(me);
  if p_which is null or p_which not in ('open','ended','mine') then perform _fail('Lista de quizzes inválida.'); end if;
  select array_agg(p.id order by p.id desc) into ids
  from (select x.id from posts x where x.type = 'quiz' and not x.removed and not x.hidden and x.id < coalesce(p_before, 9223372036854775807)
      and case p_which
        when 'open' then _quiz_running(x) and x.user_id <> me.id and not exists (select 1 from poll_votes v where v.post_id = x.id and v.user_id = me.id)
        when 'ended' then not _quiz_running(x)
        else x.user_id = me.id or exists (select 1 from poll_votes v where v.post_id = x.id and v.user_id = me.id) end
    order by x.id desc limit 21) p; -- pede um a mais só para saber se há outra página
  select coalesce(jsonb_agg(_post(p, me) order by p.id desc), '[]') into arr from posts p where p.id = any(ids[1:20]);
  res := jsonb_build_object('posts', arr, 'more', coalesce(array_length(ids, 1), 0) > 20);
  if p_which = 'mine' and p_before is null then
    select count(*), count(*) filter (where o.correct) into v_all, v_hits
    from poll_votes v join posts x on x.id = v.post_id join poll_options o on o.id = v.option_id
    where v.user_id = me.id and x.type = 'quiz' and not x.removed and not x.hidden and not _quiz_running(x);
    res := res || jsonb_build_object('answered', v_all, 'hits', v_hits);
  end if;
  return res;
end $$;

-- Pergunte a um veterano: 'all' (todas) e 'mine' (as que a pessoa fez).
-- A busca olha a pergunta e as respostas, sem acento.
create or replace function public.ask_list(p_filter text default 'all', p_q text default '', p_before bigint default null) returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _me(); q text[] := regexp_split_to_array(btrim(_plain(p_q)), '\s+'); ids bigint[];
begin
  perform _need_terms(me);
  select array_agg(y.id order by y.id desc) into ids
  from (select x.id from posts x where x.ask and not x.removed and not x.hidden and x.id < coalesce(p_before, 9223372036854775807)
      and (p_filter is distinct from 'mine' or x.user_id = me.id)
      and not exists (select 1 from unnest(q) w where w <> '' and strpos(_plain(x.text), w) = 0
        and not exists (select 1 from comments c where c.post_id = x.id and not c.removed and strpos(_plain(c.text), w) > 0))
    order by x.id desc limit 21) y;
  return jsonb_build_object('posts', coalesce((select jsonb_agg(_post(p, me) order by p.id desc) from posts p where p.id = any(ids[1:20])), '[]'),
    'more', coalesce(array_length(ids, 1), 0) > 20);
end $$;

create or replace function public.toggle_save(p_id bigint) returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _me(); p posts := _get_post(p_id);
begin
  if exists(select 1 from saved where post_id = p.id and user_id = me.id) then delete from saved where post_id = p.id and user_id = me.id;
  else insert into saved(post_id, user_id, created_at) values (p.id, me.id, _now()) on conflict do nothing; end if;
  return _post(p, me);
end $$;

-- Acompanhar: o sino avisa quando alguém comentar. O autor já recebe esse aviso.
create or replace function public.set_follow(p_id bigint, p_on boolean) returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _me(); p posts := _get_post(p_id);
begin
  if p_on then
    if p.hidden then perform _fail('Publicação ocultada.'); end if;
    if p.user_id = me.id then perform _fail('Você já recebe os avisos da sua publicação.'); end if;
    insert into follows(post_id, user_id, created_at) values (p.id, me.id, _now()) on conflict do nothing;
  else
    delete from follows where post_id = p.id and user_id = me.id;
    delete from notices where user_id = me.id and kind = 'follow' and ref = p.id;
  end if;
  return _post(p, me);
end $$;

create or replace function public.set_comments_open(p_id bigint, p_open boolean) returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _me(); p posts := _get_post(p_id);
begin
  if p.user_id <> me.id then perform _fail('Só o autor pode travar ou abrir os comentários.'); end if;
  if _quiz_running(p) then perform _fail('Os comentários abrem quando o quiz terminar.'); end if;
  update posts set comments_open = p_open where id = p.id;
  return _post(_get_post(p.id), me);
end $$;

-- O autor de um post anônimo comenta como "Autor (anônimo)".
create or replace function public.list_comments(p_id bigint) returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _me(); p posts := _get_post(p_id);
begin
  if p.hidden then perform _fail('Publicação ocultada.'); end if;
  if p.user_id = me.id then update notices set seen = true where user_id = me.id and kind = 'comment' and ref = p.id and not seen; end if;
  update notices set seen = true where user_id = me.id and kind in ('mention','follow') and ref = p.id and not seen;
  if p.ask and p.user_id = me.id then -- quem perguntou abriu as respostas: deixam de ser novas
    update posts set ask_seen = greatest(ask_seen, coalesce((select max(id) from comments where post_id = p.id), 0)) where id = p.id;
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'text', c.text, 'created_at', c.created_at,
      'mine', c.user_id = me.id, 'anon_author', p.anon and c.user_id = p.user_id,
      'author', case when p.anon and c.user_id = p.user_id then null else _user(u, me) end,
      'mentions', coalesce((select jsonb_agg(jsonb_build_object('at', m.key, 'id', x.id, 'username', x.username))
        from jsonb_each_text(c.mentions) m join profiles x on x.id::text = m.value and not x.banned), '[]')) order by c.id)
    from comments c join profiles u on u.id = c.user_id where c.post_id = p.id and not c.removed), '[]');
end $$;

-- Quem foi marcado num texto. Vale "@ana.souza" (com ponto final depois também); e-mail não conta.
-- Marcar a si mesmo também vira link: se não virasse, revelaria o autor de um post anônimo.
create or replace function public._mentions(t text) returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_object_agg(u.username, u.id), '{}')
  from (select distinct lower(m[1]) w from regexp_matches(t, '(?:^|[^[:alnum:]_.@])@([A-Za-z0-9._]+)', 'g') m) x
  cross join lateral (select username, id from profiles where username in (x.w, rtrim(x.w, '.')) and not banned order by length(username) desc limit 1) u
$$;

-- Lista que aparece ao digitar @: primeiro quem já está na conversa (nunca o autor anônimo), depois os outros por nome.
create or replace function public.mention_list(p_id bigint, p_q text default '') returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _me(); p posts := _get_post(p_id); q text := left(_plain(btrim(coalesce(p_q, ''))), 24);
begin
  if p.hidden then return '[]'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', y.id, 'name', y.name, 'username', y.username, 'faculty', y.faculty, 'verified', y.verified, 'avatar', y.avatar_url) order by y.here desc, y.name, y.id)
    from (select u.*, not (p.anon and u.id = p.user_id) and (u.id = p.user_id or exists (select 1 from comments c where c.post_id = p.id and c.user_id = u.id and not c.removed)) as here
      from profiles u where not u.banned and u.id <> me.id and (starts_with(u.username, q) or strpos(' ' || _plain(u.name), ' ' || q) > 0)
      order by here desc, u.name, u.id limit 8) y), '[]');
end $$;

create or replace function public.add_comment(p_id bigint, p_text text) returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _me(); p posts := _get_post(p_id); t text := _clip(p_text, 1000, 'O comentário'); mt jsonb;
begin
  perform _need_terms(me);
  if _quiz_running(p) then perform _fail('Os comentários abrem quando o quiz terminar.'); end if;
  if not p.comments_open or p.hidden then perform _fail('Os comentários desta publicação estão travados.'); end if;
  if t !~ '[^[:space:]\u200b-\u200f\ufeff]' then perform _fail('Escreva o comentário.'); end if;
  mt := _mentions(t);
  if (select count(*) from jsonb_object_keys(mt)) > 10 then perform _fail('Marque no máximo 10 pessoas por comentário.'); end if;
  insert into comments(post_id, user_id, text, mentions, created_at) values (p.id, me.id, t, mt, _now());
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.delete_comment(p_id bigint) returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _me(); c comments; owner uuid;
begin
  select * into c from comments where id = p_id;
  if c.id is null then perform _fail('Comentário não encontrado.'); end if;
  select user_id into owner from posts where id = c.post_id;
  if c.user_id <> me.id and owner <> me.id and not _is_mod(me) then perform _fail('Sem permissão.'); end if;
  update comments set removed = true where id = c.id;
  return jsonb_build_object('ok', true);
end $$;

-- Denúncia: com muitas, a publicação some do feed até a moderação revisar.
create or replace function public.report_post(p_id bigint, p_reason text) returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _me(); p posts := _get_post(p_id); n int; lim int;
  reasons text[] := array['Informação falsa','Ofensa ou assédio','Exposição de uma pessoa','Spam ou golpe','Conteúdo impróprio','Direitos autorais','Outro motivo'];
begin
  if p.user_id = me.id then perform _fail('Você não pode denunciar a sua própria publicação.'); end if;
  insert into reports(post_id, user_id, reason, created_at)
  values (p.id, me.id, case when p_reason = any(reasons) then p_reason else 'Outro motivo' end, _now())
  on conflict (post_id, user_id) do update set reason = excluded.reason, status = 'open';
  select count(*) into n from reports where post_id = p.id and status = 'open';
  lim := coalesce((select value::int from settings where key = 'report_threshold'), 10);
  if not p.hidden and not p.reviewed and n >= lim then update posts set hidden = true, hidden_reason = 'auto' where id = p.id; end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.ranking(p_period text default 'week') returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _me(); since bigint;
begin
  since := case p_period when 'week' then _now() - 7*86400000::bigint when 'month' then _now() - 30*86400000::bigint else 0 end;
  return coalesce((select jsonb_agg(_post(y.p, me) order by y.score desc, (y.p).id desc) from (
    select x.p, x.score from (
      select p, (select coalesce(sum(value), 0) from reactions r where r.post_id = p.id) as score
      from posts p where not p.removed and not p.hidden and p.created_at >= since) x
    where x.score > 0 order by x.score desc, (x.p).id desc limit 20) y), '[]');
end $$;

-- ---------------------------------------------------------------------
-- Perfis e comunidade
-- ---------------------------------------------------------------------
create or replace function public.get_profile(p_key text) returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _me(); u profiles; rk int;
begin
  select * into u from profiles where (id::text = p_key or username = p_key) and not banned;
  if u.id is null then perform _fail('Perfil não encontrado.'); end if;
  select pos into rk from (select p.user_id, row_number() over (order by count(*) desc, p.user_id) pos
    from reactions r join posts p on p.id = r.post_id join profiles a on a.id = p.user_id and not a.banned
    where not p.anon and not p.removed and not p.hidden and r.value = 1 and r.created_at >= _now() - 7*86400000::bigint group by p.user_id) t where t.user_id = u.id;
  return jsonb_build_object(
    'user', _user(u, me) || jsonb_build_object('bio', u.bio),
    'stats', jsonb_build_object('posts', (select count(*) from posts where user_id = u.id and not anon and not removed), 'likes', _likes(u.id), 'rank', rk),
    'seller_rating', _rating(null, u.id),
    'listings', coalesce((select jsonb_agg(_listing(l, me) order by l.id desc) from (select * from listings l where l.user_id = u.id and not l.anon and (_listing_open(l) or (u.id = me.id and l.status <> 'removed')) order by id desc limit 60) l), '[]'),
    'posts', coalesce((select jsonb_agg(_post(p, me) order by p.id desc) from (select * from posts where user_id = u.id and not anon and not removed order by id desc limit 60) p), '[]'));
end $$;

-- Páginas seguintes do perfil: publicações de alguém ou as minhas anônimas.
create or replace function public.profile_posts(p_user uuid, p_anon boolean, p_before bigint) returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _me();
begin
  if p_anon and p_user <> me.id then perform _fail('Perfil não encontrado.'); end if;
  if not exists (select 1 from profiles where id = p_user and not banned) then perform _fail('Perfil não encontrado.'); end if;
  return coalesce((select jsonb_agg(_post(p, me) order by p.id desc) from (select * from posts where user_id = p_user and anon = coalesce(p_anon, false) and not removed and id < p_before order by id desc limit 60) p), '[]');
end $$;

create or replace function public.my_posts(p_kind text) returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _me();
begin
  if p_kind = 'anon' then
    return coalesce((select jsonb_agg(_post(p, me) order by p.id desc) from (select * from posts where user_id = me.id and anon and not removed order by id desc limit 100) p), '[]');
  end if;
  return coalesce((select jsonb_agg(_post(p, me) order by s.created_at desc) from saved s join posts p on p.id = s.post_id where s.user_id = me.id and not p.removed), '[]');
end $$;

-- Texto sem acento e em minúsculas, para a busca.
create or replace function public._plain(t text) returns text language sql immutable set search_path = public as $$
  select lower(translate(coalesce(t, ''), 'áàâãäéèêëíìîïóòôõöúùûüçñÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑ', 'aaaaaeeeeiiiiooooouuuucnAAAAAEEEEIIIIOOOOOUUUUCN'))
$$;

create or replace function public.list_users(p_filter text default '', p_q text default '') returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _me(); q text[] := regexp_split_to_array(ltrim(btrim(_plain(p_q)), '@'), '\s+'); t bigint := _now(); wk bigint := _now() - 7*86400000::bigint;
begin
  if btrim(coalesce(p_q, '')) <> '' then
    return jsonb_build_object('hidden_self', not me.show_online, 'users', coalesce((select jsonb_agg(_user(u, me) || jsonb_build_object('week_likes', _likes(u.id, wk), 'me', u.id = me.id) order by u.name)
      from (select * from profiles s where not banned and q <> '{""}' -- cada palavra digitada precisa aparecer no nome, no @usuário ou na faculdade
        and not exists (select 1 from unnest(q) w where strpos(_plain(s.name || ' ' || s.username || ' ' || coalesce(s.faculty, '')), w) = 0) order by name, id limit 30) u), '[]'));
  end if;
  if p_filter in ('online','recent') then
    if not me.show_online then return jsonb_build_object('users', '[]'::jsonb, 'hidden_self', true); end if;
    return jsonb_build_object('hidden_self', false, 'users', coalesce((select jsonb_agg(_user(u, me) || jsonb_build_object('week_likes', _likes(u.id, wk), 'me', u.id = me.id) order by u.last_seen / 60000 desc, u.name, u.id)
      from (select * from profiles where not banned and show_online and
        case when p_filter = 'online' then last_seen > t - 120000 else last_seen <= t - 120000 and last_seen > t - 3*86400000::bigint end
        order by last_seen / 60000 desc, name, id limit 100) u), '[]')); -- pelo minuto, para a ordem não mostrar quem acabou de publicar
  end if;
  if p_filter = 'top' then
    return jsonb_build_object('hidden_self', not me.show_online, 'users', coalesce((select jsonb_agg(_user(u, me) || jsonb_build_object('week_likes', x.n, 'me', u.id = me.id) order by x.n desc, x.user_id)
      from (select p.user_id, count(*) n from reactions r join posts p on p.id = r.post_id join profiles a on a.id = p.user_id and not a.banned
            where not p.anon and not p.removed and not p.hidden and r.value = 1 and r.created_at >= wk group by p.user_id order by n desc, p.user_id limit 20) x
      join profiles u on u.id = x.user_id), '[]'));
  end if;
  return jsonb_build_object('hidden_self', not me.show_online, 'users', coalesce((select jsonb_agg(_user(u, me) || jsonb_build_object('week_likes', _likes(u.id, wk), 'me', u.id = me.id) order by u.name, u.id)
    from (select * from profiles where not banned order by name, id limit 100) u), '[]'));
end $$;

-- ---------------------------------------------------------------------
-- Chat 1 a 1
-- ---------------------------------------------------------------------
create or replace function public._conv(p_id bigint, me public.profiles) returns public.conversations
language plpgsql stable security definer set search_path = public as $$
declare c conversations;
begin
  select * into c from conversations where id = p_id and (a_id = me.id or b_id = me.id);
  if c.id is null then perform _fail('Conversa não encontrada.'); end if;
  return c;
end $$;

-- A outra pessoa da conversa. Em pedido de anúncio anônimo, o vendedor fica oculto.
create or replace function public._conv_other(c public.conversations, me public.profiles) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare other profiles; oid uuid := case when c.a_id = me.id then c.b_id else c.a_id end;
begin
  if c.anon_id is not null and c.anon_id = oid then
    return jsonb_build_object('id', null, 'anon', true, 'name', 'Vendedor anônimo', 'username', '', 'semester', '', 'verified', false, 'role', 'user',
      'avatar', null, 'presence', null, 'faculty', coalesce((select anon_faculty from listings where id = c.listing_id), ''));
  end if;
  select * into other from profiles where id = oid;
  return _user(other, me);
end $$;

-- Dados da conversa ligados à loja: anúncio (se for conversa de anúncio anônimo) e pedidos em aberto.
create or replace function public._conv_shop(c public.conversations, me public.profiles) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  return jsonb_build_object(
    'anon_me', c.anon_id is not null and c.anon_id = me.id,
    'listing', (select jsonb_build_object('id', l.id, 'title', l.title) from listings l where l.id = c.listing_id),
    'orders', coalesce((select jsonb_agg(_order(o, me) order by o.id) from orders o where o.conv_id = c.id and o.status = 'pending' and o.payment_method = 'direct'), '[]'));
end $$;

-- Visível para os usuários: não apagada e dentro do tempo. No banco, tudo fica guardado.
create or replace function public._visible(m public.messages) returns boolean language sql stable as
$$ select m.deleted_at is null and (m.expires_at is null or m.expires_at > _now()) $$;

create or replace function public._msg(m public.messages, me public.profiles) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', m.id, 'kind', m.kind, 'mine', m.sender_id = me.id, 'text', _dec(m.body_enc),
    'file', _file(m.file_path, m.file_name, m.file_size, m.file_mime), 'timer', m.timer_seconds,
    'expires_at', m.expires_at, 'read', m.read_at is not null, 'created_at', m.created_at)
$$;

create or replace function public._add_msg(c bigint, sender uuid, kind text, body text, f jsonb, timer int) returns public.messages
language plpgsql security definer set search_path = public as $$
declare m messages;
begin
  insert into messages(conv_id, sender_id, kind, body_enc, file_path, file_name, file_size, file_mime, timer_seconds, created_at)
  values (c, sender, kind, _enc(body), left(f->>'path', 300), left(f->>'name', 160), (f->>'size')::bigint, left(f->>'mime', 120), timer, _now())
  returning * into m;
  update conversations set last_at = m.created_at where id = c;
  return m;
end $$;

create or replace function public.list_conversations() returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _me(); out jsonb := '[]'; c conversations; last messages; lm jsonb;
begin
  for c in select * from conversations where a_id = me.id or b_id = me.id order by last_at desc loop
    select * into last from messages m where m.conv_id = c.id and _visible(m) order by m.id desc limit 1;
    continue when last.id is null;
    lm := _msg(last, me);
    out := out || jsonb_build_array(_conv_shop(c, me) || jsonb_build_object('id', c.id, 'other', _conv_other(c, me), 'timer', c.timer_seconds, 'last_at', c.last_at,
      'unread', (select count(*) from messages where conv_id = c.id and sender_id <> me.id and kind = 'msg' and read_at is null and deleted_at is null),
      'last', case when last.kind = 'sys' then lm->>'text' else (case when last.sender_id = me.id then 'Você: ' else '' end) ||
        coalesce(nullif(lm->>'text', ''), case when last.file_mime like 'image/%' then 'Foto' when last.file_mime like 'audio/%' then 'Áudio' else last.file_name end, '') end));
  end loop;
  return out;
end $$;

-- Se os dois abrirem ao mesmo tempo, o segundo recebe a conversa do primeiro.
create or replace function public.open_conversation(p_user uuid) returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _me(); a uuid; b uuid; cid bigint;
begin
  perform _need_terms(me);
  if p_user = me.id then perform _fail('Você não pode conversar com você mesmo.'); end if;
  if not exists(select 1 from profiles where id = p_user and not banned) then perform _fail('Estudante não encontrado.'); end if;
  if me.id < p_user then a := me.id; b := p_user; else a := p_user; b := me.id; end if;
  select id into cid from conversations where a_id = a and b_id = b and listing_id is null;
  if cid is null then insert into conversations(a_id, b_id, last_at, created_at) values (a, b, _now(), _now()) on conflict do nothing returning id into cid; end if;
  if cid is null then select id into cid from conversations where a_id = a and b_id = b and listing_id is null; end if;
  return jsonb_build_object('id', cid);
end $$;

create or replace function public.get_conversation(p_id bigint) returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _me(); c conversations := _conv(p_id, me);
begin
  return _conv_shop(c, me) || jsonb_build_object('id', c.id, 'other', _conv_other(c, me), 'timer', c.timer_seconds);
end $$;

-- Ao ler, as temporárias começam a contar o tempo para sumir.
create or replace function public.get_messages(p_id bigint, p_after bigint default 0) returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _me(); c conversations := _conv(p_id, me); t bigint := _now();
begin
  update messages set read_at = t, expires_at = case when timer_seconds > 0 then t + timer_seconds * 1000::bigint end
  where conv_id = c.id and sender_id <> me.id and read_at is null;
  return jsonb_build_object('timer', c.timer_seconds,
    'messages', coalesce((select jsonb_agg(_msg(m, me) order by m.id) from (select * from messages m where m.conv_id = c.id and m.id > coalesce(p_after, 0) and _visible(m) order by m.id limit 300) m), '[]'),
    'visible', coalesce((select jsonb_agg(m.id) from messages m where m.conv_id = c.id and _visible(m)), '[]'));
end $$;

create or replace function public.send_message(p_id bigint, p_text text, p_file jsonb default null) returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _me(); c conversations := _conv(p_id, me); t text := _clip(p_text, 4000, 'A mensagem');
begin
  perform _need_terms(me);
  if t = '' and (p_file is null or p_file->>'path' is null) then perform _fail('Mensagem vazia.'); end if;
  if p_file is not null and p_file->>'path' not like c.id || '/%' then perform _fail('Arquivo inválido.'); end if;
  return _msg(_add_msg(c.id, me.id, 'msg', t, p_file, c.timer_seconds), me);
end $$;

create or replace function public.set_timer(p_id bigint, p_seconds int) returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _me(); c conversations := _conv(p_id, me); lbl text; first text := split_part(me.name, ' ', 1);
begin
  if c.anon_id = me.id then first := 'O vendedor'; end if;  -- não revela o vendedor anônimo
  lbl := case p_seconds when 0 then null when 3600 then '1 hora' when 86400 then '24 horas' when 604800 then '7 dias' else 'x' end;
  if lbl = 'x' then perform _fail('Tempo inválido.'); end if;
  update conversations set timer_seconds = p_seconds where id = c.id;
  perform _add_msg(c.id, me.id, 'sys', case when lbl is null then first || ' desativou as mensagens temporárias.'
    else first || ' ativou mensagens temporárias: somem ' || lbl || ' depois de vistas.' end, null, 0);
  return jsonb_build_object('ok', true, 'timer', p_seconds);
end $$;

-- Apagar para todos: some da conversa, mas continua no backup.
create or replace function public.delete_message(p_id bigint) returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _me();
begin
  update messages set deleted_at = _now() where id = p_id and sender_id = me.id and kind = 'msg' and deleted_at is null;
  if not found then perform _fail('Mensagem não encontrada.'); end if;
  return jsonb_build_object('ok', true);
end $$;

-- Quem participa da conversa (usado pelas regras do Storage para fotos/arquivos do chat).
create or replace function public.is_participant(p_conv text) returns boolean language sql stable security definer set search_path = public as $$
  select exists(select 1 from conversations where id::text = p_conv and (a_id = auth.uid() or b_id = auth.uid()))
$$;

-- ---------------------------------------------------------------------
-- Moderação (moderadores e administração)
-- ---------------------------------------------------------------------
create or replace function public._mod() returns public.profiles language plpgsql security definer set search_path = public as $$
declare me profiles := _me();
begin
  if not _is_mod(me) then perform _fail('Apenas moderação.'); end if;
  return me;
end $$;
create or replace function public._admin() returns public.profiles language plpgsql security definer set search_path = public as $$
declare me profiles := _me();
begin
  if me.role <> 'admin' then perform _fail('Apenas administração.'); end if;
  return me;
end $$;

create or replace function public.admin_summary() returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _mod();
begin
  return jsonb_build_object('role', me.role,
    'report_threshold', coalesce((select value::int from settings where key = 'report_threshold'), 10),
    'open_reports', (select count(distinct r.post_id) from reports r join posts p on p.id = r.post_id where r.status = 'open' and not p.removed),
    'pending_verifications', (select count(*) from profiles where verify_status = 'pending'));
end $$;

create or replace function public.admin_reports() returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _mod();
begin
  return coalesce((select jsonb_agg(jsonb_build_object('count', x.n, 'reasons', x.reasons, 'auto_hidden', p.hidden and p.hidden_reason = 'auto',
      'post', _post(p, me, true)) order by x.n desc, x.last desc)
    from (select post_id, sum(c)::int n, max(created_at) last, jsonb_object_agg(reason, c) reasons
          from (select post_id, reason, count(*) c, max(created_at) created_at from reports where status = 'open' group by post_id, reason) g group by post_id) x
    join posts p on p.id = x.post_id and not p.removed), '[]');
end $$;

create or replace function public.admin_moderate(p_id bigint, p_action text) returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _mod(); p posts := _get_post(p_id);
begin
  if p_action = 'hide' then update posts set hidden = true, hidden_reason = 'moderacao' where id = p.id;
  elsif p_action = 'restore' then update posts set hidden = false, hidden_reason = '', reviewed = true where id = p.id; update reports set status = 'closed' where post_id = p.id;
  elsif p_action = 'remove' then update posts set removed = true where id = p.id; update reports set status = 'closed' where post_id = p.id;
  else perform _fail('Ação inválida.'); end if;
  perform _log(me.id, p_action || '_post', p.id::text);
  return jsonb_build_object('ok', true);
end $$;

-- Só administração: autor real de post anônimo (fica registrado).
create or replace function public.admin_reveal(p_id bigint) returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _admin(); u profiles;
begin
  select pr.* into u from posts p join profiles pr on pr.id = p.user_id where p.id = p_id;
  if u.id is null then perform _fail('Publicação não encontrada.'); end if;
  perform _log(me.id, 'reveal_anon_author', p_id::text);
  return _user(u, me) || jsonb_build_object('email', u.email);
end $$;

create or replace function public.admin_set_threshold(p_n int) returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _admin();
begin
  if p_n is null or p_n < 2 or p_n > 100 then perform _fail('Escolha um número entre 2 e 100.'); end if;
  insert into settings(key, value) values ('report_threshold', p_n::text) on conflict (key) do update set value = excluded.value;
  perform _log(me.id, 'set_report_threshold', p_n::text);
  return jsonb_build_object('ok', true, 'report_threshold', p_n);
end $$;

create or replace function public.admin_verifications() returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _admin();
begin
  return coalesce((select jsonb_agg(_user(u, me) || jsonb_build_object('email', u.email, 'requested_at', u.verify_requested_at) order by u.verify_requested_at)
    from profiles u where verify_status = 'pending'), '[]');
end $$;

-- Tirar o selo não é recusar um pedido.
create or replace function public.admin_verify(p_user uuid, p_approve boolean) returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _admin();
begin
  update profiles set verified = p_approve, verify_status = case when p_approve then 'none' when verify_status = 'pending' then 'rejected' else verify_status end where id = p_user;
  if not found then perform _fail('Usuário não encontrado.'); end if;
  perform _log(me.id, case when p_approve then 'verify_user' else 'reject_verify' end, p_user::text);
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.admin_users(p_q text default '', p_role text default '') returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _admin(); q text[] := regexp_split_to_array(ltrim(btrim(_plain(p_q)), '@'), '\s+');
begin
  return coalesce((select jsonb_agg(_user(u, me) || jsonb_build_object('email', u.email, 'banned', u.banned) order by u.name)
    from (select * from profiles where case when coalesce(p_role, '') <> '' then role = p_role
      else not exists (select 1 from unnest(q) w where strpos(_plain(name || ' ' || username || ' ' || email), w) = 0) end order by name limit 50) u), '[]');
end $$;

create or replace function public.admin_set_role(p_user uuid, p_role text) returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _admin();
begin
  if p_role not in ('user','mod') then perform _fail('Papel inválido.'); end if;
  update profiles set role = p_role where id = p_user and role <> 'admin';
  if not found then perform _fail('Não é possível mudar o papel desta conta.'); end if;
  perform _log(me.id, 'set_role_' || p_role, p_user::text);
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.admin_ban(p_user uuid, p_banned boolean) returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _admin();
begin
  update profiles set banned = p_banned where id = p_user and role <> 'admin';
  if not found then perform _fail('Não é possível suspender esta conta.'); end if;
  perform _log(me.id, case when p_banned then 'ban_user' else 'unban_user' end, p_user::text);
  return jsonb_build_object('ok', true);
end $$;

-- ---------------------------------------------------------------------
-- Loja: Materiais de estudo
--  * O aluno anuncia um material feito por ele (ou monitoria) com preço.
--  * Pagamento na v1: direto entre os alunos, combinado pelo chat. O vendedor
--    libera o acesso quando recebe. A estrutura já prevê pagamento dentro do
--    app (colunas payment_* e fee_amount em orders, função _release_order).
--  * A compra é invisível para os outros alunos: só comprador e vendedor veem.
--  * Anúncio anônimo: o vendedor não aparece no anúncio nem na conversa do
--    pedido (aparece como "Vendedor anônimo"). A administração consegue
--    identificar (admin_shop_reveal, registrado no audit_log).
-- ---------------------------------------------------------------------
drop function if exists public._gs(bigint);
-- Centavos para texto: 125050 vira "R$ 1.250,50".
create or replace function public._brl(n bigint) returns text language sql immutable as
$$ select 'R$ ' || translate(to_char(n / 100.0, 'FM999,999,999,990.00'), ',.', '.,') $$;

create or replace function public._shop_fee(price bigint) returns bigint language sql stable security definer set search_path = public as
$$ select (price * coalesce((select value::numeric from settings where key = 'shop_fee_percent'), 0) / 100)::bigint $$;

-- Reputação: média e quantidade de avaliações. Por anúncio ou por vendedor
-- (por vendedor só conta anúncios NÃO anônimos, para não revelar ninguém).
create or replace function public._rating(p_listing bigint, p_seller uuid) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('avg', coalesce(round(avg(r.stars)::numeric, 1), 0), 'count', count(*))
  from listing_reviews r join listings l on l.id = r.listing_id
  where case when p_listing is not null then r.listing_id = p_listing else l.user_id = p_seller and not l.anon end
$$;

create or replace function public._listing(l public.listings, viewer public.profiles, detail boolean default false, moderation boolean default false) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare out jsonb; seller profiles; o orders; mine boolean := l.user_id = viewer.id; access boolean;
begin
  select * into o from orders where listing_id = l.id and buyer_id = viewer.id and status <> 'cancelled';
  access := mine or o.status = 'released';
  if not l.anon then select * into seller from profiles where id = l.user_id; end if;
  out := jsonb_build_object(
    'id', l.id, 'category', l.category, 'title', l.title, 'subject', l.subject, 'semester', l.semester, 'price', l.price, 'currency', l.currency,
    'anon', l.anon, 'anon_faculty', case when l.anon then l.anon_faculty else '' end,
    'seller', case when l.anon then null else _user(seller, viewer) end,
    'cover', l.cover_path, 'rating', _rating(l.id, null), 'mine', mine, 'status', l.status, 'hidden', l.hidden,
    'service', l.category = 'monitoria', 'has_file', l.file_path is not null, 'has_link', l.link_url is not null,
    'my_order', case when o.id is null then null else jsonb_build_object('id', o.id, 'status', o.status, 'conv_id', o.conv_id, 'method', o.payment_method,
      'pay_waiting', exists(select 1 from payments y where y.order_id = o.id and y.status = 'waiting'),
      'reviewed', exists(select 1 from listing_reviews where order_id = o.id)) end,
    'created_at', l.created_at);
  if mine then
    out := out || jsonb_build_object(
      'sales', (select count(*) from orders where listing_id = l.id and status = 'released'),
      'pending', (select count(*) from orders where listing_id = l.id and status = 'pending' and payment_method = 'direct'));
  end if;
  if detail then
    out := out || jsonb_build_object('description', l.description, 'preview_text', l.preview_text, 'pay_online', _pay_online(),
      'file_info', case when l.file_path is null then null else jsonb_build_object('name', l.file_name, 'size', l.file_size) end,
      'seller_rating', case when l.anon then null else _rating(null, l.user_id) end,
      'access', case when access or moderation then jsonb_build_object('file', _file(l.file_path, l.file_name, l.file_size, l.file_mime), 'link', l.link_url) end,
      'my_review', (select jsonb_build_object('stars', r.stars, 'text', r.text) from listing_reviews r where r.order_id = o.id),
      'reviews', coalesce((select jsonb_agg(jsonb_build_object('stars', r.stars, 'text', r.text, 'created_at', r.created_at) order by r.created_at desc)
        from (select * from listing_reviews where listing_id = l.id order by created_at desc limit 30) r), '[]'));
  end if;
  return out;
end $$;

create or replace function public._order(o public.orders, viewer public.profiles) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare l listings; buyer profiles; seller boolean := o.seller_id = viewer.id;
begin
  select * into l from listings where id = o.listing_id;
  if seller then select * into buyer from profiles where id = o.buyer_id; end if;
  return jsonb_build_object('id', o.id, 'status', o.status, 'price', o.price, 'role', case when seller then 'seller' else 'buyer' end,
    'conv_id', o.conv_id, 'created_at', o.created_at, 'released_at', o.released_at, 'cancelled_by', o.cancelled_by,
    'payment_method', o.payment_method, 'seen', o.buyer_seen,
    'seller_amount', case when seller and o.payment_method <> 'direct' then o.price - o.fee_amount end,
    'reviewed', exists(select 1 from listing_reviews where order_id = o.id),
    'buyer', case when seller then _user(buyer, viewer) end,
    'listing', jsonb_build_object('id', l.id, 'title', l.title, 'category', l.category, 'cover', l.cover_path, 'service', l.category = 'monitoria',
      'anon', l.anon, 'status', l.status));
end $$;

-- Anúncio visível na loja: ativo, não oculto e de conta não suspensa.
create or replace function public._listing_open(l public.listings) returns boolean language sql stable security definer set search_path = public as
$$ select l.status = 'active' and not l.hidden and not exists(select 1 from profiles where id = l.user_id and banned) $$;

-- Faculdade que aparece no anúncio. Anônimo que escondeu a faculdade fica vazio,
-- para o filtro não revelar o que o vendedor escolheu ocultar.
create or replace function public._listing_faculty(l public.listings) returns text language sql stable security definer set search_path = public as
$$ select case when l.anon then l.anon_faculty else (select faculty from profiles where id = l.user_id) end $$;

create or replace function public._get_listing(p_id bigint, me public.profiles) returns public.listings
language plpgsql stable security definer set search_path = public as $$
declare l listings;
begin
  select * into l from listings where id = p_id;
  if l.id is null then perform _fail('Anúncio não encontrado.'); end if;
  -- Removido, pausado ou oculto: só o dono e quem já comprou ou tem pedido em aberto (para poder cancelar) continuam vendo.
  if not _listing_open(l) and l.user_id <> me.id and not _is_mod(me)
     and not exists(select 1 from orders where listing_id = l.id and buyer_id = me.id and status in ('pending','released')) then
    perform _fail('Este anúncio não está mais disponível.');
  end if;
  return l;
end $$;

create or replace function public.shop_list(p jsonb default '{}') returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _me(); arr jsonb; cat text := coalesce(p->>'category', '');
  q text[] := regexp_split_to_array(btrim(_plain(p->>'q')), '\s+'); -- cada palavra precisa aparecer, com ou sem acento
  before bigint := coalesce((p->>'before')::bigint, 9223372036854775807);
  sem int := nullif(p->>'semester', '')::int; fac text := coalesce(p->>'faculty', ''); sub text := lower(btrim(coalesce(p->>'subject', '')));
  subs jsonb;
begin
  perform _need_terms(me);
  -- Matérias que existem na loja (opções do filtro), sem repetir por maiúscula/minúscula.
  if p->>'before' is null then
    select coalesce(jsonb_agg(s order by lower(s)), '[]') into subs from (
      select min(btrim(l.subject)) s from listings l where btrim(l.subject) <> '' and _listing_open(l) group by lower(btrim(l.subject)) order by lower(btrim(l.subject)) limit 200) x;
  end if;
  if coalesce(p->>'sort', 'new') = 'top' then
    select coalesce(jsonb_agg(_listing(x.l, me) order by x.av desc, x.n desc, (x.l).id desc), '[]') into arr from (
      select l, coalesce((select avg(stars) from listing_reviews r where r.listing_id = l.id), 0) av,
        (select count(*) from listing_reviews r where r.listing_id = l.id) n
      from listings l where _listing_open(l) and (cat = '' or l.category = cat)
        and (sem is null or l.semester = sem) and (fac = '' or _listing_faculty(l) = fac) and (sub = '' or lower(btrim(l.subject)) = sub)
        and not exists (select 1 from unnest(q) w where strpos(_plain(l.title || ' ' || l.subject || ' ' || l.description), w) = 0)
      order by av desc, n desc, l.id desc limit 40) x;
    return jsonb_build_object('items', arr, 'more', false, 'subjects', subs);
  end if;
  select coalesce(jsonb_agg(_listing(l, me) order by l.id desc), '[]') into arr from (
    select * from listings l where _listing_open(l) and l.id < before and (cat = '' or l.category = cat)
        and (sem is null or l.semester = sem) and (fac = '' or _listing_faculty(l) = fac) and (sub = '' or lower(btrim(l.subject)) = sub)
      and not exists (select 1 from unnest(q) w where strpos(_plain(l.title || ' ' || l.subject || ' ' || l.description), w) = 0)
    order by l.id desc limit 20) l;
  return jsonb_build_object('items', arr, 'more', jsonb_array_length(arr) = 20, 'subjects', subs);
end $$;

create or replace function public.shop_get(p_id bigint) returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _me();
begin return _listing(_get_listing(p_id, me), me, true); end $$;

-- Cria (p_id nulo) ou edita um anúncio. Categoria e anonimato não mudam depois de criado.
-- Não aceita o arquivo de outro vendedor.
create or replace function public.shop_save(p jsonb, p_id bigint default null) returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _me(); l listings; f jsonb; c jsonb; v_price bigint; v_link text; v_anon boolean;
begin
  perform _need_terms(me);
  if p_id is not null then
    select * into l from listings where id = p_id and user_id = me.id and status <> 'removed';
    if l.id is null then perform _fail('Anúncio não encontrado.'); end if;
  else
    l.category := coalesce(p->>'category', '');
    if l.category not in ('resumo','mapa','questoes','flashcards','videoaula','monitoria','outro') then perform _fail('Escolha o tipo de material.'); end if;
    if not coalesce((p->>'declared')::boolean, false) then
      perform _fail('Confirme que o material foi feito por você e que não é prova oficial nem material de terceiros.');
    end if;
    v_anon := coalesce((p->>'anon')::boolean, false);
    l.anon := v_anon;
    l.anon_faculty := case when v_anon and coalesce((p->>'show_faculty')::boolean, false) then me.faculty else '' end;
    l.status := 'active'; l.description := ''; l.subject := ''; l.preview_text := '';
  end if;
  if p ? 'title' or p_id is null then l.title := _clip(p->>'title', 80, 'O título'); end if;
  if length(l.title) < 3 then perform _fail('Escreva um título para o anúncio.'); end if;
  if p ? 'description' or p_id is null then l.description := _clip(p->>'description', 2000, 'A descrição'); end if;
  if length(l.description) < 10 then perform _fail('Descreva o material em pelo menos uma frase.'); end if;
  if p ? 'subject' then l.subject := _clip(p->>'subject', 40, 'A matéria'); end if;
  if p ? 'semester' then
    begin l.semester := nullif(p->>'semester', '')::smallint; exception when others then l.semester := 0; end;
    if l.semester not between 1 and 12 then perform _fail('Escolha um semestre de 1 a 12.'); end if;
  end if;
  if p ? 'preview_text' then l.preview_text := _clip(p->>'preview_text', 1500, 'A prévia'); end if;
  if p ? 'price' or p_id is null then
    begin v_price := (p->>'price')::bigint; exception when others then v_price := null; end;
    if v_price is null or v_price < 100 or v_price > 4000000 then perform _fail('Informe o preço em reais, de R$ 1,00 a R$ 40.000,00.'); end if;
    l.price := v_price;
  end if;
  if p ? 'status' and p_id is not null then
    if p->>'status' not in ('active','paused') then perform _fail('Situação inválida.'); end if;
    l.status := p->>'status';
  end if;
  if p ? 'cover' then
    c := p->'cover';
    if c is null or c = 'null'::jsonb then l.cover_path := null;
    else
      if coalesce(c->>'mime', '') not like 'image/%' or coalesce(c->>'path', '') !~ '^[^/]+$' then perform _fail('A capa precisa ser uma foto.'); end if;
      l.cover_path := left(c->>'path', 300);
    end if;
  end if;
  if p ? 'file' and p->'file' <> 'null'::jsonb then
    f := p->'file';
    if coalesce(f->>'path', '') !~ '^[0-9a-f-]{36}/[^/]+$' then perform _fail('Arquivo inválido.'); end if;
    if exists (select 1 from listings where file_path = left(f->>'path', 300) and user_id <> me.id) then perform _fail('Arquivo inválido.'); end if;
    l.file_path := left(f->>'path', 300); l.file_name := left(f->>'name', 160); l.file_size := (f->>'size')::bigint; l.file_mime := left(f->>'mime', 120);
    l.link_url := null;
  end if;
  if p ? 'link' and coalesce(btrim(p->>'link'), '') <> '' then
    v_link := btrim(p->>'link');
    if v_link !~* '^https://[^\s]+$' or length(v_link) > 500 then perform _fail('O link precisa começar com https://'); end if;
    l.link_url := v_link; l.file_path := null; l.file_name := null; l.file_size := null; l.file_mime := null;
  end if;
  if l.category <> 'monitoria' and l.file_path is null and l.link_url is null then
    perform _fail('Envie o arquivo do material ou informe o link de acesso.');
  end if;
  if p_id is null then
    insert into listings(user_id, category, title, description, subject, semester, price, anon, anon_faculty, preview_text, cover_path,
      file_path, file_name, file_size, file_mime, link_url, status, created_at, updated_at)
    values (me.id, l.category, l.title, l.description, l.subject, l.semester, l.price, l.anon, l.anon_faculty, l.preview_text, l.cover_path,
      l.file_path, l.file_name, l.file_size, l.file_mime, l.link_url, 'active', _now(), _now())
    returning * into l;
  else
    update listings set title = l.title, description = l.description, subject = l.subject, semester = l.semester, price = l.price, preview_text = l.preview_text,
      cover_path = l.cover_path, file_path = l.file_path, file_name = l.file_name, file_size = l.file_size, file_mime = l.file_mime,
      link_url = l.link_url, status = l.status, updated_at = _now() where id = l.id
    returning * into l;
  end if;
  return _listing(l, me, true);
end $$;

-- Mensagem automática na conversa do pedido (nunca cita o nome do vendedor).
create or replace function public._order_note(o public.orders, sender uuid, txt text) returns void language plpgsql security definer set search_path = public as $$
begin
  if o.conv_id is not null then perform _add_msg(o.conv_id, sender, 'sys', txt, null, 0); end if;
end $$;

create or replace function public.shop_remove(p_id bigint) returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _me(); l listings; o orders;
begin
  select * into l from listings where id = p_id and user_id = me.id and status <> 'removed';
  if l.id is null then perform _fail('Anúncio não encontrado.'); end if;
  update listings set status = 'removed', updated_at = _now() where id = l.id;  -- quem já comprou continua com acesso
  for o in select * from orders where listing_id = l.id and status = 'pending' for update loop
    update orders set status = 'cancelled', cancelled_by = 'seller', cancelled_at = _now() where id = o.id and status = 'pending';
    perform _order_note(o, me.id, 'Pedido cancelado: o anúncio “' || l.title || '” foi encerrado.');
  end loop;
  return jsonb_build_object('ok', true);
end $$;

-- Conversa do pedido entre comprador e vendedor (separada quando o anúncio é anônimo).
create or replace function public._order_conv(l public.listings, buyer uuid) returns bigint language plpgsql security definer set search_path = public as $$
declare a uuid; b uuid; cid bigint;
begin
  if buyer < l.user_id then a := buyer; b := l.user_id; else a := l.user_id; b := buyer; end if;
  if l.anon then
    select id into cid from conversations where a_id = a and b_id = b and listing_id = l.id;
    if cid is null then
      insert into conversations(a_id, b_id, listing_id, anon_id, last_at, created_at) values (a, b, l.id, l.user_id, _now(), _now()) returning id into cid;
    end if;
  else
    select id into cid from conversations where a_id = a and b_id = b and listing_id is null;
    if cid is null then insert into conversations(a_id, b_id, last_at, created_at) values (a, b, _now(), _now()) returning id into cid; end if;
  end if;
  return cid;
end $$;

create or replace function public._pay_online() returns boolean language sql stable security definer set search_path = public as
$$ select coalesce((select value from settings where key = 'pay_online'), 'off') = 'on' $$;
drop function if exists public._pay_ready();  -- trava do tempo do Pagopar, que cobrava em guaranis

-- Pedido de compra: abre a conversa com o vendedor para combinar o pagamento.
-- Com o pagamento pelo app ligado, a compra passa pelo Mercado Pago (ver _pay_begin).
create or replace function public.shop_order(p_id bigint) returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _me(); l listings := _get_listing(p_id, me); o orders; cid bigint;
begin
  perform _need_terms(me);
  if l.user_id = me.id then perform _fail('Este anúncio é seu.'); end if;
  select * into o from orders where listing_id = l.id and buyer_id = me.id and status <> 'cancelled';
  if o.id is not null and o.status = 'pending' and o.payment_method <> 'direct' and not _pay_online() then
    -- Pagamento pelo app foi desligado: o pedido em aberto volta a ser combinado pelo chat.
    update orders set payment_method = 'direct', payment_status = 'unconfirmed', fee_amount = 0, conv_id = coalesce(conv_id, _order_conv(l, me.id))
      where id = o.id returning * into o;
    perform _order_note(o, me.id, 'Pedido de compra: “' || l.title || '” por ' || _brl(l.price) || '. Combinem o pagamento por aqui. O vendedor libera o acesso depois de receber.');
  end if;
  if o.id is not null then return _order(o, me); end if;
  if not _listing_open(l) then perform _fail('Este anúncio não está mais disponível.'); end if;
  if _pay_online() then perform _fail('A compra agora é paga pelo app. Atualize a página e toque em Comprar.'); end if;
  cid := _order_conv(l, me.id);
  insert into orders(listing_id, buyer_id, seller_id, price, currency, status, payment_method, fee_amount, conv_id, created_at)
  values (l.id, me.id, l.user_id, l.price, l.currency, 'pending', 'direct', 0, cid, _now())  -- combinado pelo chat: sem comissão
  returning * into o;
  perform _order_note(o, me.id, case when l.category = 'monitoria'
    then 'Pedido de monitoria: “' || l.title || '” por ' || _brl(l.price) || '. Combinem aqui o horário e o pagamento.'
    else 'Pedido de compra: “' || l.title || '” por ' || _brl(l.price) || '. Combinem o pagamento por aqui. O vendedor libera o acesso depois de receber.' end);
  return _order(o, me);
end $$;

-- Libera o acesso do comprador. Hoje é chamada pelo vendedor (pagamento direto);
-- no futuro, a confirmação do Mercado Pago chama esta mesma função.
create or replace function public._release_order(o public.orders, p_method text, p_ref text) returns public.orders
language plpgsql security definer set search_path = public as $$
declare l listings;
begin
  select * into l from listings where id = o.listing_id;
  update orders set status = 'released', released_at = _now(), buyer_seen = false, seller_seen = p_method = 'direct', payment_method = p_method, payment_ref = p_ref,
    payment_status = case when p_method = 'direct' then 'confirmed_by_seller' else 'paid' end
  where id = o.id and status = 'pending' returning * into o;
  if o.id is null then perform _fail('Este pedido já foi concluído ou cancelado.'); end if;
  perform _order_note(o, o.seller_id, case when l.category = 'monitoria'
    then 'Monitoria confirmada: “' || l.title || '”. Depois da aula, o aluno pode avaliar em Materiais de estudo > Compras.'
    else 'Acesso liberado: “' || l.title || '”. O material está em Materiais de estudo > Compras.' end);
  return o;
end $$;

create or replace function public.shop_order_action(p_order bigint, p_action text) returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _me(); o orders; l listings;
begin
  select * into o from orders where id = p_order and (buyer_id = me.id or seller_id = me.id) for update;
  if o.id is null then perform _fail('Pedido não encontrado.'); end if;
  select * into l from listings where id = o.listing_id;
  if o.status <> 'pending' then perform _fail('Este pedido já foi concluído ou cancelado.'); end if;
  if p_action in ('release','refuse') and o.payment_method <> 'direct' then
    perform _fail('Este pedido é pago pelo app: o acesso é liberado sozinho quando o pagamento é confirmado.');
  end if;
  if p_action = 'release' and o.seller_id = me.id then
    o := _release_order(o, 'direct', null);
  elsif p_action = 'refuse' and o.seller_id = me.id then
    update orders set status = 'cancelled', cancelled_by = 'seller', cancelled_at = _now() where id = o.id and status = 'pending' returning * into o;
    perform _order_note(o, me.id, 'O vendedor recusou o pedido de “' || l.title || '”.');
  elsif p_action = 'cancel' and o.buyer_id = me.id then
    update orders set status = 'cancelled', cancelled_by = 'buyer', cancelled_at = _now() where id = o.id and status = 'pending' returning * into o;
    perform _order_note(o, me.id, 'O comprador cancelou o pedido de “' || l.title || '”.');
  else perform _fail('Ação não permitida.'); end if;
  return _order(o, me);
end $$;

-- Minhas compras, meus anúncios e minhas vendas.
create or replace function public.shop_mine(p_kind text) returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _me(); out jsonb;
begin
  if p_kind = 'purchases' then
    select coalesce(jsonb_agg(_order(o, me) order by o.id desc), '[]') into out
      from (select * from orders where buyer_id = me.id and status <> 'cancelled' order by id desc limit 100) o;
    update orders set buyer_seen = true where buyer_id = me.id and not buyer_seen;
    return out;
  elsif p_kind = 'sales' then
    out := jsonb_build_object(
      'orders', coalesce((select jsonb_agg(_order(o, me) order by (o.status = 'pending') desc, o.id desc)
        from (select * from orders where seller_id = me.id and (status = 'released' or (status = 'pending' and payment_method = 'direct'))
          order by (status = 'pending') desc, id desc limit 100) o), '[]'),
      'listings', coalesce((select jsonb_agg(_listing(l, me) order by l.id desc)
        from (select * from listings where user_id = me.id and status <> 'removed' order by id desc limit 100) l), '[]'),
      'rating', (select jsonb_build_object('avg', coalesce(round(avg(stars)::numeric, 1), 0), 'count', count(*)) from listing_reviews where seller_id = me.id),
      'total', (select count(*) from orders where seller_id = me.id and status = 'released'));
    update orders set seller_seen = true where seller_id = me.id and not seller_seen;
    return out;
  end if;
  perform _fail('Lista inválida.');
end $$;

-- Avaliação: só quem comprou e teve o acesso liberado. Aparece sem o nome de quem avaliou.
create or replace function public.shop_review(p_order bigint, p_stars int, p_text text default '') returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _me(); o orders; t text := _clip(p_text, 600, 'A avaliação'); l listings;
begin
  select * into o from orders where id = p_order and buyer_id = me.id and status = 'released';
  if o.id is null then perform _fail('Só quem comprou pode avaliar, depois que o acesso for liberado.'); end if;
  if p_stars is null or p_stars < 1 or p_stars > 5 then perform _fail('Escolha de 1 a 5 estrelas.'); end if;
  insert into listing_reviews(order_id, listing_id, buyer_id, seller_id, stars, text, created_at)
  values (o.id, o.listing_id, me.id, o.seller_id, p_stars, t, _now())
  on conflict (order_id) do update set stars = excluded.stars, text = excluded.text;
  select * into l from listings where id = o.listing_id;
  return _listing(l, me, true);
end $$;

create or replace function public.shop_report(p_id bigint, p_reason text) returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _me(); l listings := _get_listing(p_id, me); n int; lim int;
  reasons text[] := array['Prova oficial ou material de terceiros','Não recebi o material','Material diferente do anunciado','Golpe ou cobrança indevida','Revenda de material comprado','Conteúdo impróprio','Outro motivo'];
begin
  if l.user_id = me.id then perform _fail('Você não pode denunciar o seu próprio anúncio.'); end if;
  insert into listing_reports(listing_id, user_id, reason, created_at)
  values (l.id, me.id, case when p_reason = any(reasons) then p_reason else 'Outro motivo' end, _now())
  on conflict (listing_id, user_id) do update set reason = excluded.reason, status = 'open';
  select count(*) into n from listing_reports where listing_id = l.id and status = 'open';
  lim := coalesce((select value::int from settings where key = 'report_threshold'), 10);
  if not l.hidden and not l.reviewed and n >= lim then update listings set hidden = true, hidden_reason = 'auto' where id = l.id; end if;
  return jsonb_build_object('ok', true);
end $$;

-- Quem pode baixar um arquivo da loja: o vendedor e quem teve o acesso liberado
-- (usado pelas regras do Storage; moderação também, para analisar denúncias).
create or replace function public.shop_can_read(p_path text) returns boolean language sql stable security definer set search_path = public as $$
  select exists(select 1 from listings l where l.file_path = p_path and (
    l.user_id = auth.uid()
    or exists(select 1 from orders o where o.listing_id = l.id and o.buyer_id = auth.uid() and o.status = 'released')
    or exists(select 1 from profiles p where p.id = auth.uid() and p.role in ('mod','admin') and not p.banned)))
$$;

-- Moderação da loja
create or replace function public.admin_shop_reports() returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _mod();
begin
  return coalesce((select jsonb_agg(jsonb_build_object('count', x.n, 'reasons', x.reasons, 'auto_hidden', l.hidden and l.hidden_reason = 'auto',
      'listing', _listing(l, me, true, true)) order by x.n desc, x.last desc)
    from (select listing_id, sum(c)::int n, max(created_at) last, jsonb_object_agg(reason, c) reasons
          from (select listing_id, reason, count(*) c, max(created_at) created_at from listing_reports where status = 'open' group by listing_id, reason) g group by listing_id) x
    join listings l on l.id = x.listing_id and l.status <> 'removed'), '[]');
end $$;

create or replace function public.admin_shop_moderate(p_id bigint, p_action text) returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _mod(); l listings; o orders;
begin
  select * into l from listings where id = p_id;
  if l.id is null then perform _fail('Anúncio não encontrado.'); end if;
  if p_action = 'hide' then update listings set hidden = true, hidden_reason = 'moderacao' where id = l.id;
  elsif p_action = 'restore' then update listings set hidden = false, hidden_reason = '', reviewed = true where id = l.id; update listing_reports set status = 'closed' where listing_id = l.id;
  elsif p_action = 'remove' then
    update listings set status = 'removed', hidden_reason = 'moderacao_removido', updated_at = _now() where id = l.id; update listing_reports set status = 'closed' where listing_id = l.id;
    for o in select * from orders where listing_id = l.id and status = 'pending' for update loop
      update orders set status = 'cancelled', cancelled_by = 'moderation', cancelled_at = _now() where id = o.id and status = 'pending';
      perform _order_note(o, o.buyer_id, 'Pedido cancelado: o anúncio “' || l.title || '” foi removido pela moderação.');
    end loop;
  else perform _fail('Ação inválida.'); end if;
  perform _log(me.id, p_action || '_listing', l.id::text);
  return jsonb_build_object('ok', true);
end $$;

-- Só administração: vendedor real de anúncio anônimo (fica registrado).
create or replace function public.admin_shop_reveal(p_id bigint) returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _admin(); u profiles;
begin
  select pr.* into u from listings l join profiles pr on pr.id = l.user_id where l.id = p_id;
  if u.id is null then perform _fail('Anúncio não encontrado.'); end if;
  perform _log(me.id, 'reveal_anon_seller', p_id::text);
  return _user(u, me) || jsonb_build_object('email', u.email);
end $$;

-- ---------------------------------------------------------------------
-- Pagamento pelo app, comissão, saldo e saque
--  1. O comprador paga ao app (Mercado Pago). O dinheiro cai na conta do app.
--  2. Confirmado o pagamento, o acesso é liberado e o valor da venda, já sem a
--     comissão (settings.shop_fee_percent), entra no saldo do vendedor. Ele
--     fica "a liberar" por settings.shop_hold_days dias, para cobrir estornos.
--  3. O vendedor pede o saque (mínimo settings.shop_min_payout) por Pix, conta
--     bancária ou carteira; a administração transfere e marca como pago.
-- As funções _pay_* são chamadas só pela função "pagamento" do Supabase
-- (Edge Function, com a chave secreta). O app nunca confirma pagamento sozinho.
-- ---------------------------------------------------------------------
create or replace function public._setting_int(k text, def bigint) returns bigint language sql stable security definer set search_path = public as
$$ select coalesce((select nullif(value, '')::bigint from settings where key = k), def) $$;

-- Começa (ou recomeça) o pagamento de um anúncio. Devolve os dados que a Edge
-- Function manda ao Mercado Pago. Cada tentativa vira uma linha nova em payments.
create or replace function public._pay_begin(p_listing bigint, p_buyer uuid) returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles; l listings; o orders; pay payments; v_fee bigint;
begin
  if not _pay_online() then perform _fail('O pagamento pelo app ainda não está ligado.'); end if;
  select * into me from profiles where id = p_buyer;
  if me.id is null then raise exception 'Entre na sua conta para continuar.' using errcode = '28000'; end if;
  if me.banned then raise exception 'Esta conta foi suspensa pela administração.' using errcode = '28000'; end if;
  perform _need_terms(me);
  l := _get_listing(p_listing, me);
  if l.user_id = me.id then perform _fail('Este anúncio é seu.'); end if;
  if not _listing_open(l) then perform _fail('Este anúncio não está mais disponível.'); end if;
  select * into o from orders where listing_id = l.id and buyer_id = me.id and status <> 'cancelled' for update;
  if o.status = 'released' then perform _fail('Você já tem acesso a este material. Veja em Materiais de estudo > Compras.'); end if;
  v_fee := _shop_fee(l.price);
  if o.id is null then
    insert into orders(listing_id, buyer_id, seller_id, price, currency, status, payment_method, payment_status, fee_amount, conv_id, created_at)
    values (l.id, me.id, l.user_id, l.price, l.currency, 'pending', 'mercadopago', 'awaiting', v_fee, null, _now())
    returning * into o;
  else
    -- Pedido antigo combinado pelo chat também pode ser pago pelo app.
    update orders set price = l.price, fee_amount = v_fee, payment_method = 'mercadopago', payment_status = 'awaiting' where id = o.id returning * into o;
  end if;
  update payments set status = 'cancelled', updated_at = _now() where order_id = o.id and status = 'created';
  insert into payments(order_id, amount, fee, status, created_at) values (o.id, l.price, v_fee, 'created', _now()) returning * into pay;
  return jsonb_build_object('payment_id', pay.id, 'ref', 'M' || pay.id, 'order_id', o.id, 'amount', pay.amount,
    'listing_id', l.id, 'title', l.title, 'description', left(l.description, 200), 'cover', l.cover_path,
    'buyer_name', me.name, 'buyer_email', me.email);
end $$;

create or replace function public._pay_set_hash(p_payment bigint, p_hash text) returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if coalesce(p_hash, '') !~ '^[A-Za-z0-9_-]{8,200}$' then perform _fail('Código de pagamento inválido.'); end if;
  -- Grava o código mesmo se a tentativa já foi trocada por outra (dois toques em Pagar):
  -- se esse código for pago, o pagamento continua sendo reconhecido.
  update payments set hash = p_hash, status = case when status = 'created' then 'waiting' else status end, updated_at = _now()
    where id = p_payment and hash is null;
  if not found then perform _fail('Pagamento não encontrado.'); end if;
  return jsonb_build_object('ok', true);
end $$;

-- Aviso para a administração conferir. Volta a aparecer depois de "Já conferi" se o valor
-- aumentar ou se for outro pagamento.
create or replace function public._pay_issue(p_hash text, p_reason text, p_amount bigint, p_key text, p_raw jsonb) returns void language sql security definer set search_path = public as $$
  insert into pay_issues(hash, reason, amount, raw, created_at) values (left(p_hash, 200), p_reason, p_amount, coalesce(p_raw, '{}') || jsonb_build_object('key', coalesce(p_key, '')), _now())
  on conflict (hash, reason) do update set amount = excluded.amount, raw = excluded.raw, resolved = false, created_at = excluded.created_at
    where coalesce(excluded.amount, 0) > coalesce(pay_issues.amount, 0)
      or (excluded.raw->>'key' is distinct from pay_issues.raw->>'key' and coalesce(excluded.amount, 0) = coalesce(pay_issues.amount, 0))
$$;

-- O que a administração reconfere no Mercado Pago: um pagamento (p_hash) ou, antes de transferir
-- um saque, as vendas pagas dos últimos 180 dias daquele vendedor.
create or replace function public._pay_recheck_list(p_payout bigint, p_admin uuid, p_hash text) returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not exists(select 1 from profiles where id = p_admin and role = 'admin' and not banned) then perform _fail('Apenas a administração pode fazer isso.'); end if;
  if p_hash is not null then return coalesce((select jsonb_agg(hash) from payments where hash = p_hash and provider = 'mercadopago'), '[]'); end if;
  return coalesce((select jsonb_agg(y.hash order by y.id desc) from payments y join orders o on o.id = y.order_id
    where o.seller_id = (select user_id from payouts where id = p_payout) and y.status = 'paid' and y.provider = 'mercadopago'
      and y.hash is not null and y.paid_at > _now() - 180 * 86400000::bigint), '[]');
end $$;

-- Recebe a situação do pagamento vinda do Mercado Pago (aviso automático ou consulta).
-- Pode ser chamada várias vezes para o mesmo pagamento sem duplicar nada.
create or replace function public._pay_update(p_hash text, p_paid boolean, p_cancelled boolean, p_amount bigint, p_method text, p_raw jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare pay payments; other_pay payments; o orders; other orders; l listings; cid bigint; net bigint; v_avail bigint;
  mid text := nullif(p_raw->>'mp_id', ''); won boolean := coalesce((p_raw->>'won')::boolean, false);
begin
  select * into pay from payments where hash = p_hash for update;
  if pay.id is null then
    perform _pay_issue(p_hash, 'unknown', p_amount, mid, p_raw);
    return jsonb_build_object('ok', false, 'reason', 'unknown');
  end if;
  select * into o from orders where id = pay.order_id for update;
  select * into l from listings where id = o.listing_id;
  net := pay.amount - pay.fee;
  -- Guarda os números já devolvidos (contestação ganha sai da lista: o dinheiro voltou).
  update payments set refunded_ids = array(
      select x from (select unnest(refunded_ids) x union select jsonb_array_elements_text(coalesce(p_raw->'refunded_ids', '[]'))) t
      where not (won and x = mid) order by x)
    where id = pay.id returning * into pay;
  -- Pago duas vezes no mesmo link, devolvido em parte ou contestado: a administração confere.
  if coalesce((p_raw->>'extra')::bigint, 0) > 0 then perform _pay_issue(p_hash, 'twice', (p_raw->>'extra')::bigint, p_raw->>'extra_ids', p_raw); end if;
  if pay.status = 'paid' and coalesce((p_raw->>'partial')::bigint, 0) > 0 then perform _pay_issue(p_hash, 'partial', (p_raw->>'partial')::bigint, p_raw->>'partial_ids', p_raw); end if;
  if coalesce((p_raw->>'dispute')::bigint, 0) > 0 then
    perform _pay_issue(p_hash, 'dispute', (p_raw->>'dispute')::bigint, p_raw->>'dispute_ids', p_raw);
    -- Só há dinheiro contestado neste link: segura a venda até a decisão do Mercado Pago.
    if p_paid is null and pay.status = 'paid' and not pay.disputed then
      update wallet_entries set available_at = available_at + 3650 * 86400000::bigint where order_id = o.id and kind in ('sale','reversal');
      update payments set disputed = true, updated_at = _now() where id = pay.id returning * into pay;
    end if;
  end if;
  if pay.disputed and p_paid is not null then -- decidido: a venda volta ao prazo normal (ou é estornada abaixo)
    update wallet_entries set available_at = available_at - 3650 * 86400000::bigint where order_id = o.id and kind in ('sale','reversal');
    delete from pay_issues where hash = p_hash and reason = 'dispute';  -- decidida: o aviso sai sozinho (e volta se houver outra)
    update payments set disputed = false, updated_at = _now() where id = pay.id returning * into pay;
  end if;
  -- Avisos podem chegar fora de ordem. "Aprovado" de um pagamento já devolvido e "devolvido"
  -- que não é do pagamento que valeu não mudam nada.
  if p_paid and mid = any(pay.refunded_ids) then return jsonb_build_object('ok', true, 'status', pay.status); end if;
  if p_paid is false and pay.mp_id is not null and not (pay.mp_id = any(pay.refunded_ids)) then return jsonb_build_object('ok', true, 'status', pay.status); end if;
  if p_paid then
    if pay.status in ('paid','duplicate') then
      -- O pagamento que valia foi devolvido, mas há outro no mesmo link: ele passa a valer.
      if mid is not null and pay.mp_id = any(pay.refunded_ids) then
        if coalesce(p_amount, 0) >= pay.amount then update payments set mp_id = mid, raw = p_raw, updated_at = _now() where id = pay.id;
        else perform _pay_issue(p_hash, 'amount', p_amount, mid, p_raw); end if;
      end if;
      return jsonb_build_object('ok', true, 'status', pay.status);
    end if;
    if coalesce(p_amount, 0) < pay.amount then
      update payments set raw = p_raw, updated_at = _now() where id = pay.id;
      perform _pay_issue(p_hash, 'amount', p_amount, mid, p_raw);
      perform _log(o.buyer_id, 'pay_amount_mismatch', pay.id::text);
      return jsonb_build_object('ok', false, 'reason', 'amount');
    end if;
    if o.status <> 'released' and (o.cancelled_by = 'moderation' or l.hidden or l.hidden_reason = 'moderacao_removido') then
      -- Anúncio oculto ou removido pela moderação: não libera nem credita; fica para a administração devolver.
      update payments set status = 'duplicate', mp_id = mid, paid_at = _now(), method = left(coalesce(p_method, ''), 80), raw = p_raw, updated_at = _now() where id = pay.id;
      perform _log(o.buyer_id, 'pay_refund_moderated', pay.id::text);
      return jsonb_build_object('ok', true, 'status', 'duplicate');
    end if;
    if o.status = 'cancelled' then
      -- Pagou um código de um pedido já cancelado: vale para o pedido em aberto do mesmo
      -- material, se houver; senão o pedido cancelado volta a valer.
      select * into other from orders where listing_id = o.listing_id and buyer_id = o.buyer_id and status <> 'cancelled' for update;
      if other.id is null then
        update orders set status = 'pending', cancelled_by = '', cancelled_at = null where id = o.id returning * into o;
      elsif other.status = 'pending' then
        o := other;
        update payments set order_id = o.id where id = pay.id returning * into pay;
      else
        o := other;
      end if;
    end if;
    if o.status <> 'pending' then
      -- Já tinha acesso (pagou duas vezes): fica para a administração devolver.
      update payments set status = 'duplicate', mp_id = mid, order_id = o.id, paid_at = _now(), method = left(coalesce(p_method, ''), 80), raw = p_raw, updated_at = _now() where id = pay.id;
      perform _log(o.buyer_id, 'pay_duplicate', pay.id::text);
      return jsonb_build_object('ok', true, 'status', 'duplicate');
    end if;
    cid := coalesce(o.conv_id, _order_conv(l, o.buyer_id));
    update orders set conv_id = cid, price = pay.amount, fee_amount = pay.fee where id = o.id returning * into o;
    perform _order_note(o, o.buyer_id, 'Pagamento de ' || _brl(pay.amount) || ' confirmado pelo app.');
    o := _release_order(o, 'mercadopago', p_hash);
    update payments set status = 'paid', mp_id = mid, paid_at = _now(), method = left(coalesce(p_method, ''), 80), raw = p_raw, updated_at = _now() where id = pay.id;
    update payments set status = 'cancelled', updated_at = _now() where order_id = o.id and id <> pay.id and status in ('created','waiting');
    insert into wallet_entries(user_id, kind, amount, order_id, available_at, created_at)
    values (o.seller_id, 'sale', net, o.id, _now() + _setting_int('shop_hold_days', 7) * 86400000, _now());
    return jsonb_build_object('ok', true, 'status', 'paid');
  end if;
  -- Daqui para baixo só com "não pago" explícito (p_paid = false), nunca com campo faltando.
  if p_paid is false and pay.status = 'duplicate' then
    update payments set status = 'reversed', raw = p_raw, updated_at = _now() where id = pay.id;
    return jsonb_build_object('ok', true, 'status', 'reversed');
  end if;
  if p_paid is false and pay.status = 'paid' and exists(select 1 from payments where order_id = o.id and id <> pay.id and status = 'duplicate') then
    -- Pagou duas vezes e o primeiro foi devolvido: o segundo passa a valer e o acesso continua.
    -- Se os valores forem diferentes (preço mudou), a diferença entra no extrato do vendedor.
    update payments set status = 'reversed', raw = p_raw, updated_at = _now() where id = pay.id;
    select * into other_pay from payments where order_id = o.id and id <> pay.id and status = 'duplicate' order by id limit 1 for update;
    update payments set status = 'paid', updated_at = _now() where id = other_pay.id;
    update orders set payment_ref = other_pay.hash, price = other_pay.amount, fee_amount = other_pay.fee where id = o.id;
    if (other_pay.amount - other_pay.fee) <> net then
      select max(available_at) into v_avail from wallet_entries where order_id = o.id and kind = 'sale';
      insert into wallet_entries(user_id, kind, amount, order_id, available_at, created_at)
        values (o.seller_id, case when other_pay.amount - other_pay.fee > net then 'sale' else 'reversal' end,
          (other_pay.amount - other_pay.fee) - net, o.id, greatest(_now(), coalesce(v_avail, 0)), _now());
    end if;
    perform _log(o.buyer_id, 'pay_reversed_kept', pay.id::text);
    return jsonb_build_object('ok', true, 'status', 'reversed');
  end if;
  if p_paid is false and pay.status = 'paid' then
    -- Estorno: o acesso é encerrado e o valor sai do saldo do vendedor. Se a venda ainda
    -- estava "a liberar", o débito também fica "a liberar" (não mexe no disponível).
    update payments set status = 'reversed', raw = p_raw, updated_at = _now() where id = pay.id;
    select max(available_at) into v_avail from wallet_entries where order_id = o.id and kind = 'sale';
    insert into wallet_entries(user_id, kind, amount, order_id, available_at, created_at)
      values (o.seller_id, 'reversal', -net, o.id, greatest(_now(), coalesce(v_avail, 0)), _now());
    update orders set status = 'cancelled', cancelled_by = 'payment', cancelled_at = _now(), payment_status = 'reversed' where id = o.id and status = 'released';
    perform _order_note(o, o.buyer_id, 'O pagamento de “' || l.title || '” foi estornado e o acesso foi encerrado.');
    perform _log(o.buyer_id, 'pay_reversed', pay.id::text);
    return jsonb_build_object('ok', true, 'status', 'reversed');
  end if;
  if p_cancelled and pay.status in ('created','waiting') then
    update payments set status = 'cancelled', raw = p_raw, updated_at = _now() where id = pay.id;
    return jsonb_build_object('ok', true, 'status', 'cancelled');
  end if;
  return jsonb_build_object('ok', true, 'status', pay.status);
end $$;

-- Situação do pagamento para o comprador, na volta do Mercado Pago.
create or replace function public._pay_status(p_hash text, p_user uuid) returns jsonb language plpgsql security definer set search_path = public as $$
declare pay payments; o orders;
begin
  select * into pay from payments where hash = p_hash;
  if pay.id is not null then select * into o from orders where id = pay.order_id; end if;
  if pay.id is null or o.buyer_id <> p_user then perform _fail('Pagamento não encontrado.'); end if;
  return jsonb_build_object('status', pay.status, 'listing_id', o.listing_id, 'amount', pay.amount, 'order_status', o.status);
end $$;

-- Links de pagamento de um anúncio ainda não resolvidos (o comprador pode ter aberto mais de um).
drop function if exists public._pay_last_hash(bigint, uuid);
create or replace function public._pay_open_hashes(p_listing bigint, p_user uuid) returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(hash order by id desc), '[]') from (
    select y.hash, y.id from payments y join orders o on o.id = y.order_id
    where o.listing_id = p_listing and o.buyer_id = p_user and o.status <> 'released' and y.status in ('waiting','cancelled')
      and y.hash is not null and y.created_at > _now() - 30 * 86400000::bigint
    order by y.id desc limit 10) x
$$;

-- Carteira do vendedor
create or replace function public._wallet(uid uuid) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'available', coalesce(sum(amount) filter (where available_at <= _now()), 0),
    'held', coalesce(sum(amount) filter (where available_at > _now()), 0),
    'earned', coalesce(sum(amount) filter (where kind in ('sale','reversal')), 0),
    'paid_out', coalesce(-sum(amount) filter (where kind in ('payout','payout_back')), 0))
  from wallet_entries where user_id = uid
$$;

create or replace function public._payout_dest(p jsonb, m text) returns jsonb language plpgsql as $$
declare d jsonb := coalesce(p->'dest', '{}'); holder text := btrim(coalesce(d->>'holder', ''));
begin
  if length(holder) < 3 or length(holder) > 80 then perform _fail('Informe o nome completo do titular.'); end if;
  if m = 'pix' then
    if length(btrim(coalesce(d->>'key', ''))) < 5 or length(d->>'key') > 120 then perform _fail('Informe a chave Pix.'); end if;
    return jsonb_build_object('holder', holder, 'key', btrim(d->>'key'));
  elsif m = 'banco' then
    if length(btrim(coalesce(d->>'bank', ''))) < 2 or length(d->>'bank') > 60 then perform _fail('Informe o banco.'); end if;
    if length(btrim(coalesce(d->>'account', ''))) < 4 or length(d->>'account') > 40 then perform _fail('Informe o número da conta.'); end if;
    if length(btrim(coalesce(d->>'doc', ''))) < 4 or length(d->>'doc') > 20 then perform _fail('Informe o documento (CI) do titular.'); end if;
    return jsonb_build_object('holder', holder, 'bank', btrim(d->>'bank'), 'account', btrim(d->>'account'), 'doc', btrim(d->>'doc'));
  elsif m = 'carteira' then
    if coalesce(d->>'wallet', '') not in ('Tigo Money','Billetera Personal','Claro Giros','Zimple','Outra') then perform _fail('Escolha a carteira.'); end if;
    if coalesce(d->>'phone', '') !~ '^\+?[0-9 ()-]{6,20}$' then perform _fail('Informe o número da carteira.'); end if;
    return jsonb_build_object('holder', holder, 'wallet', d->>'wallet', 'phone', btrim(d->>'phone'));
  end if;
  perform _fail('Escolha como quer receber.');
end $$;

create or replace function public._payout(p payouts, with_dest boolean) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', p.id, 'amount', p.amount, 'method', p.method, 'status', p.status, 'note', p.admin_note,
    'created_at', p.created_at, 'done_at', p.done_at) ||
    case when with_dest then jsonb_build_object('dest', nullif(_dec(p.dest_enc), '')::jsonb) else '{}'::jsonb end
$$;

create or replace function public.wallet_get() returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _me(); out jsonb; last payouts;
begin
  select * into last from payouts where user_id = me.id order by id desc limit 1;
  out := _wallet(me.id) || jsonb_build_object(
    'pay_online', _pay_online(),
    'fee_percent', _setting_int('shop_fee_percent', 0), 'hold_days', _setting_int('shop_hold_days', 7), 'min_payout', _setting_int('shop_min_payout', 4000),
    'open_payout', (select _payout(x, false) from payouts x where user_id = me.id and status in ('requested','processing') order by id desc limit 1),
    'last_dest', case when last.id is null then null else jsonb_build_object('method', last.method, 'dest', nullif(_dec(last.dest_enc), '')::jsonb) end,
    'payouts', coalesce((select jsonb_agg(_payout(x, false) order by x.id desc) from (select * from payouts where user_id = me.id order by id desc limit 30) x), '[]'),
    'entries', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'kind', e.kind, 'amount', e.amount, 'available_at', e.available_at, 'created_at', e.created_at,
        'title', (select l.title from orders o join listings l on l.id = o.listing_id where o.id = e.order_id)) order by e.id desc)
      from (select * from wallet_entries where user_id = me.id order by id desc limit 50) e), '[]'));
  update payouts set user_seen = true where user_id = me.id and not user_seen;
  return out;
end $$;

create or replace function public.wallet_payout(p jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _me(); v_amount bigint; m text := coalesce(p->>'method', ''); d jsonb; bal bigint; po payouts;
begin
  perform _need_terms(me);
  perform 1 from profiles where id = me.id for update;  -- um pedido de saque por vez
  if exists(select 1 from payouts where user_id = me.id and status in ('requested','processing')) then
    perform _fail('Você já tem um saque em andamento. Aguarde a transferência.');
  end if;
  begin v_amount := (p->>'amount')::bigint; exception when others then v_amount := null; end;
  bal := (_wallet(me.id)->>'available')::bigint;
  if v_amount is null or v_amount <= 0 then perform _fail('Informe o valor do saque.'); end if;
  if v_amount < _setting_int('shop_min_payout', 4000) then perform _fail('O saque mínimo é de ' || _brl(_setting_int('shop_min_payout', 4000)) || '.'); end if;
  if v_amount > bal then perform _fail('Seu saldo disponível é de ' || _brl(greatest(bal, 0)) || '.'); end if;
  d := _payout_dest(p, m);
  insert into payouts(user_id, amount, method, dest_enc, created_at) values (me.id, v_amount, m, _enc(d::text), _now()) returning * into po;
  insert into wallet_entries(user_id, kind, amount, payout_id, available_at, created_at) values (me.id, 'payout', -v_amount, po.id, _now(), _now());
  return wallet_get();
end $$;

create or replace function public.wallet_payout_cancel(p_id bigint) returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _me(); po payouts;
begin
  update payouts set status = 'cancelled', done_at = _now() where id = p_id and user_id = me.id and status = 'requested' returning * into po;
  if po.id is null then perform _fail('A administração já está fazendo a transferência deste saque; ele não pode mais ser cancelado.'); end if;
  insert into wallet_entries(user_id, kind, amount, payout_id, available_at, created_at) values (me.id, 'payout_back', po.amount, po.id, _now(), _now());
  return wallet_get();
end $$;

-- Administração dos pagamentos (só admin)
create or replace function public.admin_wallet() returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _admin();
begin
  return jsonb_build_object(
    'settings', jsonb_build_object('pay_online', _pay_online(), 'fee_percent', _setting_int('shop_fee_percent', 0),
      'hold_days', _setting_int('shop_hold_days', 7), 'min_payout', _setting_int('shop_min_payout', 4000)),
    'totals', jsonb_build_object(
      'gross', (select coalesce(sum(amount), 0) from payments where status = 'paid'),
      'fees', (select coalesce(sum(fee), 0) from payments where status = 'paid'),
      'sales', (select count(*) from payments where status = 'paid'),
      'balances', (select coalesce(sum(amount), 0) from wallet_entries),
      'requested', (select coalesce(sum(amount), 0) from payouts where status in ('requested','processing')),
      'paid_out', (select coalesce(sum(amount), 0) from payouts where status = 'paid'),
      'duplicates', (select count(*) from payments where status = 'duplicate')),
    'payouts', coalesce((select jsonb_agg(_payout(x, true) || jsonb_build_object('user', _user(u, me) || jsonb_build_object('email', u.email),
          'balance', (_wallet(x.user_id)->>'available')::bigint)
        order by (x.status in ('requested','processing')) desc, x.id desc)
      from (select * from payouts order by (status in ('requested','processing')) desc, id desc limit 60) x join profiles u on u.id = x.user_id), '[]'),
    'issues', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'hash', i.hash, 'reason', i.reason, 'amount', i.amount, 'created_at', i.created_at,
        'expected', (select amount from payments where hash = i.hash)) order by i.id desc)
      from pay_issues i where not i.resolved), '[]'),
    'payments', coalesce((select jsonb_agg(jsonb_build_object('id', y.id, 'amount', y.amount, 'fee', y.fee, 'status', y.status, 'method', y.method,
        'hash', y.hash, 'created_at', y.created_at, 'paid_at', y.paid_at, 'title', l.title) order by y.id desc)
      from (select * from payments where status in ('paid','reversed','duplicate') order by id desc limit 40) y
      join orders o on o.id = y.order_id join listings l on l.id = o.listing_id), '[]'));
end $$;

-- Saque: "processing" (vou transferir agora: o vendedor não cancela mais) > "paid" (já transferi),
-- ou "rejected" (o valor volta ao saldo).
create or replace function public.admin_payout_set(p_id bigint, p_action text, p_note text default '') returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _admin(); po payouts; n text := _clip(p_note, 300, 'A observação'); bal bigint;
begin
  if p_action not in ('processing','paid','rejected') then perform _fail('Ação inválida.'); end if;
  select * into po from payouts where id = p_id for update;
  if po.id is null then perform _fail('Saque não encontrado.'); end if;
  if p_action = 'processing' and po.status <> 'requested' then perform _fail('Este saque não está mais aguardando.'); end if;
  if p_action = 'paid' and po.status <> 'processing' then perform _fail('Toque em "Vou transferir agora" antes de transferir.'); end if;
  if p_action = 'rejected' and po.status not in ('requested','processing') then perform _fail('Este saque já foi resolvido.'); end if;
  -- A checagem fica antes de transferir: depois de "Vou transferir agora" o dinheiro pode já ter saído,
  -- então "Já transferi" sempre registra o que aconteceu (e um saldo negativo fica como dívida do vendedor).
  if p_action = 'processing' then
    bal := (_wallet(po.user_id)->>'available')::bigint;
    if bal < 0 then perform _fail('O saldo deste vendedor ficou negativo (' || _brl(bal) || ') por um estorno. Não transfira: recuse o saque.'); end if;
  end if;
  if p_action = 'processing' then
    update payouts set status = 'processing' where id = po.id returning * into po;
  else
    update payouts set status = p_action, admin_note = n, done_at = _now(), done_by = me.id, user_seen = false where id = po.id returning * into po;
  end if;
  if p_action = 'rejected' then
    insert into wallet_entries(user_id, kind, amount, payout_id, available_at, created_at) values (po.user_id, 'payout_back', po.amount, po.id, _now(), _now());
  end if;
  perform _log(me.id, 'payout_' || p_action, po.id::text);
  return admin_wallet();
end $$;

create or replace function public.admin_pay_issue_done(p_id bigint) returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _admin();
begin
  -- Contestação aberta segura o dinheiro do vendedor: o aviso só sai com a decisão do Mercado Pago.
  if exists(select 1 from pay_issues i join payments y on y.hash = i.hash where i.id = p_id and i.reason = 'dispute' and y.disputed) then
    perform _fail('A contestação ainda está aberta no Mercado Pago. Este aviso sai quando ela for decidida.');
  end if;
  update pay_issues set resolved = true where id = p_id;
  perform _log(me.id, 'pay_issue_done', p_id::text);
  return admin_wallet();
end $$;

create or replace function public.admin_pay_settings(p jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _admin(); v bigint;
begin
  if p ? 'fee_percent' then
    v := (p->>'fee_percent')::bigint; if v < 0 or v > 50 then perform _fail('A comissão vai de 0% a 50%.'); end if;
    insert into settings values ('shop_fee_percent', v::text) on conflict (key) do update set value = excluded.value;
  end if;
  if p ? 'hold_days' then
    v := (p->>'hold_days')::bigint; if v < 0 or v > 30 then perform _fail('O prazo vai de 0 a 30 dias.'); end if;
    insert into settings values ('shop_hold_days', v::text) on conflict (key) do update set value = excluded.value;
  end if;
  if p ? 'min_payout' then
    v := (p->>'min_payout')::bigint; if v < 100 or v > 400000 then perform _fail('O saque mínimo vai de R$ 1,00 a R$ 4.000,00.'); end if;
    insert into settings values ('shop_min_payout', v::text) on conflict (key) do update set value = excluded.value;
  end if;
  if p ? 'pay_online' then
    insert into settings values ('pay_online', case when (p->>'pay_online')::boolean then 'on' else 'off' end) on conflict (key) do update set value = excluded.value;
  end if;
  perform _log(me.id, 'pay_settings', p::text);
  return admin_wallet();
end $$;

-- ---------------------------------------------------------------------
-- Notificações
--  * No app (sino do Início): uma linha por assunto (publicação, pedido, saque,
--    selo). O texto é montado na hora de ler, então comentário apagado ou
--    curtida desfeita some sozinho. Mensagens do chat não entram na lista,
--    porque já têm o número em Mensagens.
--  * No celular (Web Push): quem ativa registra o aparelho em push_subs. O aviso
--    entra em push_queue e a Edge Function "avisos" é chamada (pg_net) para enviar.
--  * O aviso do celular aparece na tela bloqueada: nunca leva o texto da mensagem,
--    nem revela publicação ou anúncio anônimo.
-- ---------------------------------------------------------------------
do $$ begin
  if exists (select 1 from pg_available_extensions where name = 'pg_net') then create extension if not exists pg_net; end if;
end $$;
create table if not exists public.notices (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('comment','like','order','payout','seal')),
  ref bigint not null default 0,     -- publicação, pedido ou saque
  since bigint not null,             -- conta comentários e curtidas a partir daqui
  seen boolean not null default false,
  updated_at bigint not null,
  unique (user_id, kind, ref)
);
create index if not exists notices_user on public.notices(user_id, updated_at desc);
create table if not exists public.push_subs (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  created_at bigint not null
);
create index if not exists push_subs_user on public.push_subs(user_id);
create table if not exists public.push_queue (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null, body text not null, url text not null, tag text not null,
  created_at bigint not null
);
do $$
declare t text;
begin
  foreach t in array array['notices','push_subs','push_queue'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;

-- Põe um aviso na fila do celular. Sem aparelho registrado, não faz nada.
create or replace function public._push(p_user uuid, p_title text, p_body text, p_url text, p_tag text) returns void language plpgsql security definer set search_path = public as $$
declare v_url text := (select value from settings where key = 'push_url');
begin
  if v_url is null or not exists(select 1 from push_subs s join profiles u on u.id = s.user_id where s.user_id = p_user and not u.banned) then return; end if;
  insert into push_queue(user_id, title, body, url, tag, created_at) values (p_user, left(p_title, 120), left(p_body, 160), p_url, p_tag, _now());
  begin perform net.http_post(url := v_url, body := '{}'::jsonb, timeout_milliseconds := 10000);
  exception when others then raise warning 'push: %', sqlerrm; end; -- fica na fila e sai junto com o próximo
end $$;

-- Cria ou renova a linha do sino. Devolve true se vale avisar no celular
-- (primeira novidade desde que a pessoa olhou, ou mais de 1 hora depois da última).
create or replace function public._notify(p_user uuid, p_kind text, p_ref bigint, p_at bigint) returns boolean language plpgsql security definer set search_path = public as $$
declare old notices;
begin
  select * into old from notices where user_id = p_user and kind = p_kind and ref = p_ref for update;
  insert into notices(user_id, kind, ref, since, updated_at) values (p_user, p_kind, p_ref, p_at, p_at)
  on conflict (user_id, kind, ref) do update set since = case when notices.seen then excluded.since else notices.since end, seen = false, updated_at = excluded.updated_at;
  return old.id is null or old.seen or old.updated_at < p_at - 3600000;
end $$;

-- Gatilhos. Um erro no aviso nunca pode impedir o comentário, a mensagem ou a venda.
create or replace function public._on_comment() returns trigger language plpgsql security definer set search_path = public as $$
declare p posts; who text;
begin
  select * into p from posts where id = new.post_id;
  if p.user_id = new.user_id or p.removed or p.hidden then return null; end if;
  if _notify(p.user_id, 'comment', p.id, new.created_at) then
    select name into who from profiles where id = new.user_id;
    if p.anon then perform _push(p.user_id, case when p.ask then 'Nova resposta' else 'Novo comentário' end, 'Toque para ver no app.', 'post/' || p.id, 'p' || p.id);
    else perform _push(p.user_id, who || case when p.ask then ' respondeu sua pergunta' else ' comentou na sua publicação' end, new.text, 'post/' || p.id, 'p' || p.id); end if;
  end if;
  return null;
exception when others then raise warning 'aviso: %', sqlerrm; return null;
end $$;
create or replace trigger m_notice after insert on public.comments for each row execute function public._on_comment();

-- Marcação com @. O dono da publicação já recebe o aviso de comentário, então não recebe outro.
-- Autor de post anônimo que marca alguém aparece como "Autor (anônimo)".
create or replace function public._on_mention() returns trigger language plpgsql security definer set search_path = public as $$
declare p posts; who text; uid uuid;
begin
  select * into p from posts where id = new.post_id;
  if p.removed or p.hidden then return null; end if;
  if p.anon and new.user_id = p.user_id then who := 'Autor (anônimo)'; else select name into who from profiles where id = new.user_id; end if;
  for uid in select distinct value::uuid from jsonb_each_text(new.mentions) loop
    continue when uid in (new.user_id, p.user_id);
    if _notify(uid, 'mention', p.id, new.created_at) then perform _push(uid, who || ' marcou você em um comentário', new.text, 'post/' || p.id, 'm' || p.id); end if;
  end loop;
  return null;
exception when others then raise warning 'aviso: %', sqlerrm; return null;
end $$;
create or replace trigger m_mention after insert on public.comments for each row when (new.mentions <> '{}') execute function public._on_mention();

-- Quem acompanha a publicação. Quem foi marcado neste comentário já recebe o aviso da marcação.
create or replace function public._on_follow() returns trigger language plpgsql security definer set search_path = public as $$
declare p posts; who text; uid uuid;
begin
  select * into p from posts where id = new.post_id;
  if p.removed or p.hidden then return null; end if;
  if p.anon and new.user_id = p.user_id then who := 'Autor (anônimo)'; else select name into who from profiles where id = new.user_id; end if;
  for uid in select f.user_id from follows f where f.post_id = p.id and f.user_id not in (new.user_id, p.user_id)
    and not exists (select 1 from jsonb_each_text(new.mentions) m where m.value = f.user_id::text) order by f.user_id loop
    if _notify(uid, 'follow', p.id, new.created_at) then perform _push(uid, who || ' comentou em uma publicação que você acompanha', new.text, 'post/' || p.id, 'f' || p.id); end if;
  end loop;
  return null;
exception when others then raise warning 'aviso: %', sqlerrm; return null;
end $$;
create or replace trigger m_follow after insert on public.comments for each row execute function public._on_follow();

create or replace function public._on_like() returns trigger language plpgsql security definer set search_path = public as $$
declare p posts;
begin
  select * into p from posts where id = new.post_id;
  if p.user_id <> new.user_id and not p.removed and not p.hidden then perform _notify(p.user_id, 'like', p.id, new.created_at); end if; -- só no sino, sem tocar o celular
  return null;
exception when others then raise warning 'aviso: %', sqlerrm; return null;
end $$;
create or replace trigger m_notice after insert on public.reactions for each row when (new.value = 1) execute function public._on_like();
create or replace trigger m_notice_up after update on public.reactions for each row when (new.value = 1 and old.value <> 1) execute function public._on_like();

create or replace function public._on_message() returns trigger language plpgsql security definer set search_path = public as $$
declare c conversations; me profiles;
begin
  select * into c from conversations where id = new.conv_id;
  select * into me from profiles where id = case when c.a_id = new.sender_id then c.b_id else c.a_id end;
  perform _push(me.id, _conv_other(c, me)->>'name', case when new.file_path is null then 'Enviou uma mensagem para você' when new.file_mime like 'image/%' then 'Enviou uma foto para você' when new.file_mime like 'audio/%' then 'Enviou um áudio para você' else 'Enviou um arquivo para você' end,
    'conversa/' || c.id, 'c' || c.id);
  return null;
exception when others then raise warning 'aviso: %', sqlerrm; return null;
end $$;
create or replace trigger m_notice after insert on public.messages for each row when (new.kind = 'msg') execute function public._on_message();

-- Texto de uma linha do sino; null quando não há mais o que mostrar.
create or replace function public._notice(n public.notices) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare p posts; o orders; l listings; po payouts; u profiles; c int; who text; txt text; sub text := ''; url text; pic text; ic text;
begin
  if n.kind = 'duel' then return _notice_duel(n); end if;
  if n.kind in ('mention','follow') then
    select * into p from posts where id = n.ref and not removed and not hidden;
    select count(distinct k.user_id) into c from comments k where k.post_id = p.id and not k.removed and k.user_id <> n.user_id and k.created_at >= n.since
      and (n.kind = 'follow' or exists (select 1 from jsonb_each_text(k.mentions) m where m.value = n.user_id::text));
    if p.id is null or c = 0 then return null; end if;
    select x.* into u from comments k join profiles x on x.id = k.user_id where k.post_id = p.id and not k.removed and k.user_id <> n.user_id and k.created_at >= n.since
      and (n.kind = 'follow' or exists (select 1 from jsonb_each_text(k.mentions) m where m.value = n.user_id::text)) order by k.id desc limit 1;
    who := u.name;
    if p.anon and u.id = p.user_id then who := 'Autor (anônimo)'; u := null; end if; -- nem o nome, nem a foto
    who := who || case when c = 2 then ' e mais 1 pessoa' when c > 2 then ' e mais ' || (c - 1) || ' pessoas' else '' end;
    ic := 'chat'; url := 'post/' || p.id; sub := left(regexp_replace(p.text, '\s+', ' ', 'g'), 90);
    txt := case when n.kind = 'follow' then case when c = 1 then 'comentou' else 'comentaram' end || ' em uma publicação que você acompanha'
      when c = 1 then 'marcou você em um comentário' else 'marcaram você nos comentários' end;
  elsif n.kind in ('comment','like') then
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

-- Pedido, saque e selo: o aviso do celular usa o mesmo texto do sino.
create or replace function public._notify_push(p_user uuid, p_kind text, p_ref bigint) returns void language plpgsql security definer set search_path = public as $$
declare n notices; j jsonb; hid boolean;
begin
  perform _notify(p_user, p_kind, p_ref, _now());
  select * into n from notices where user_id = p_user and kind = p_kind and ref = p_ref;
  j := _notice(n);
  if j is null then update notices set seen = true where id = n.id; return; end if;
  hid := p_kind = 'order' and exists(select 1 from orders o join listings l on l.id = o.listing_id where o.id = p_ref and o.seller_id = p_user and l.anon);
  if hid then perform _push(p_user, 'Novidade em Materiais', 'Toque para ver no app.', j->>'url', p_kind || p_ref); return; end if; -- não mostra na tela bloqueada que o anúncio anônimo é dele
  perform _push(p_user, btrim((j->>'who') || ' ' || (j->>'text')), j->>'sub', j->>'url', p_kind || p_ref);
end $$;

create or replace function public._on_order() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' then -- abriu Compras ou Vendas: já viu
    if new.buyer_seen and not old.buyer_seen then update notices set seen = true where user_id = new.buyer_id and kind = 'order' and ref = new.id; end if;
    if new.seller_seen and not old.seller_seen then update notices set seen = true where user_id = new.seller_id and kind = 'order' and ref = new.id; end if;
  end if;
  if new.status = 'pending' and new.payment_method = 'direct' and (tg_op = 'INSERT' or old.payment_method <> 'direct') then
    perform _notify_push(new.seller_id, 'order', new.id);
  elsif tg_op = 'UPDATE' and new.status <> old.status then
    if new.status = 'released' then
      perform _notify_push(new.buyer_id, 'order', new.id);
      if new.payment_method <> 'direct' then perform _notify_push(new.seller_id, 'order', new.id);
      else update notices set seen = true where user_id = new.seller_id and kind = 'order' and ref = new.id; end if;
    elsif new.status = 'cancelled' then
      if new.cancelled_by <> 'buyer' then perform _notify_push(new.buyer_id, 'order', new.id); end if;
      if new.cancelled_by = 'payment' or (new.cancelled_by = 'buyer' and new.payment_method = 'direct') then perform _notify_push(new.seller_id, 'order', new.id); end if;
    end if;
  end if;
  return null;
exception when others then raise warning 'aviso: %', sqlerrm; return null;
end $$;
create or replace trigger m_notice after insert or update on public.orders for each row execute function public._on_order();

create or replace function public._on_payout() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status <> old.status and new.status in ('paid','rejected') then perform _notify_push(new.user_id, 'payout', new.id);
  elsif new.user_seen and not old.user_seen then update notices set seen = true where user_id = new.user_id and kind = 'payout' and ref = new.id; end if;
  return null;
exception when others then raise warning 'aviso: %', sqlerrm; return null;
end $$;
create or replace trigger m_notice after update on public.payouts for each row execute function public._on_payout();

create or replace function public._on_seal() returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform _notify_push(new.id, 'seal', 0); return null;
exception when others then raise warning 'aviso: %', sqlerrm; return null;
end $$;
create or replace trigger m_notice after update on public.profiles for each row
  when ((new.verified and not old.verified) or (new.verify_status = 'rejected' and old.verify_status = 'pending')) execute function public._on_seal();

create or replace function public._notices_new(uid uuid) returns bigint language sql stable security definer set search_path = public as $$
  select count(*) from (select 1 from notices n where n.user_id = uid and not n.seen and _notice(n) is not null limit 100) x
$$;
-- Lista do sino. Abrir a lista marca tudo como visto.
create or replace function public.notices_list() returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _me(); out jsonb;
begin
  select coalesce(jsonb_agg(x.j order by x.updated_at desc), '[]') into out from
    (select n.updated_at, _notice(n) j from (select * from notices where user_id = me.id order by updated_at desc limit 60) n) x where x.j is not null;
  update notices set seen = true where user_id = me.id and not seen;
  return out;
end $$;

-- Registrar e tirar este aparelho. Só endereços dos serviços de push dos navegadores.
create or replace function public.push_on(p_endpoint text, p_p256dh text, p_auth text, p_hello boolean default false) returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _me();
begin
  if coalesce(p_endpoint, '') !~ '^https://(fcm\.googleapis\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)*notify\.windows\.com)/' or length(p_endpoint) > 1000
    or coalesce(p_p256dh, '') !~ '^[A-Za-z0-9_-]{87}$' or coalesce(p_auth, '') !~ '^[A-Za-z0-9_-]{22}$' then perform _fail('Este navegador não aceita notificações.'); end if;
  insert into push_subs(user_id, endpoint, p256dh, auth, created_at) values (me.id, p_endpoint, p_p256dh, p_auth, _now())
  on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth;
  delete from push_subs where user_id = me.id and id not in (select id from push_subs where user_id = me.id order by id desc limit 10);
  if p_hello then perform _push(me.id, 'Notificações ativadas', 'É assim que os avisos vão chegar no seu aparelho.', 'avisos', 'hello'); end if;
  return jsonb_build_object('ok', true);
end $$;
create or replace function public.push_off(p_endpoint text) returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _me();
begin
  delete from push_subs where endpoint = p_endpoint and user_id = me.id;
  return jsonb_build_object('ok', true);
end $$;

-- Usadas só pela Edge Function "avisos" (service_role).
-- Chaves do push: criadas pela própria função na primeira vez e guardadas no Vault.
create or replace function public._push_config(p_url text, p_keys text default null) returns text language plpgsql security definer set search_path = public as $$
declare k text;
begin
  perform pg_advisory_xact_lock(7311);
  select decrypted_secret into k from vault.decrypted_secrets where name = 'm_push_keys' limit 1;
  if k is null and p_keys is not null then perform vault.create_secret(p_keys, 'm_push_keys', 'Chaves das notificações no celular (Web Push)'); k := p_keys; end if;
  if k is not null then insert into settings values ('push_url', p_url) on conflict (key) do update set value = excluded.value where settings.value <> excluded.value; end if;
  return k;
end $$;
-- Retira a fila para enviar. Cada aviso sai uma vez só; os de mais de 6 horas são descartados.
create or replace function public._push_take() returns jsonb language plpgsql security definer set search_path = public as $$
declare out jsonb;
begin
  with q as (delete from push_queue where id in (select id from push_queue order by id limit 200 for update skip locked) returning *)
  select coalesce(jsonb_agg(jsonb_build_object('title', q.title, 'body', q.body, 'url', q.url, 'tag', q.tag, 'sub', s.id, 'endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth) order by q.id), '[]')
    into out from q join push_subs s on s.user_id = q.user_id where q.created_at > _now() - 21600000;
  return out;
end $$;
create or replace function public._push_gone(p_ids bigint[]) returns void language sql security definer set search_path = public as
$$ delete from push_subs where id = any(p_ids) $$;

-- =====================================================================
-- Jogo de quiz: rodada sozinho e duelo entre dois estudantes
--  * O banco entrega uma pergunta por vez, marca o tempo dela, confere e só então devolve a
--    certa e a explicação. As perguntas e respostas NÃO ficam em nenhum arquivo do repositório (que é público).
--  * O relógio de cada pergunta começa quando ela é entregue. Recarregar a página devolve
--    a mesma pergunta com o tempo que sobrou.
--  * Tempos, tamanhos e limites ficam todos em _game_cfg.
--  * O tempo é de cada pergunta: ler (180 palavras por minuto) mais pensar, conforme o nível (_game_secs). Acerto vale
--    de 1000 (na hora) a 500 (no fim do tempo), mais 100 por acerto seguido a partir do segundo (até 500), tudo vezes
--    o nível (difícil x2, médio x1,5). Erro ou tempo esgotado vale 0.
--  * Pergunta vista (no jogo, no sorteio para publicar ou respondida na Comunidade) descansa 30 dias (game_seen), e cada
--    conta vê no máximo 100 diferentes por dia, somando tudo.
--  * As difíceis só aparecem no jogo, e só no nível Difícil, no Mestre e (até 3) em Todos.
--  * A certa só é mostrada logo depois da resposta: não existe gabarito da rodada.
--  * Desafio Mestre: rodada sozinho com level = 'mestre'. Acaba no 3º erro.
--  * Rodadas do dia: 3 grátis, 2 no nível 4 e 1 do nível 5 em diante, contando sozinho e Mestre (game_wallets). Depois
--    usa as extras: primeiro as de bônus (baú), depois as compradas, que dão XP mas não contam no ranking.
--  * Desafiar gasta 1 ficha, que volta se o duelo não acontecer. Terminar uma rodada dá 1; vencer duelo, mais 1.
--  * Baú da sorte: sorteado no fim da 1ª rodada grátis do dia, só para quem aparece no ranking. Baú da meta: 80% de
--    acerto numa rodada extra, com prêmio certo. Nada pago entra em sorteio.
--  * Quem sai do ranking (game_stats.hidden) não aparece, não conta e não muda de liga; o resto continua igual.
--  * Trava sempre na mesma ordem: rodada, depois jogadores, depois placares por código, depois carteiras.
--  * Sem tarefa agendada: prazos e virada de semana são resolvidos quando alguém usa o app.
--  * Perguntas novas: node supabase/gera-jogo.js perguntas <arquivo.json> escreve o SQL (ver README).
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
  theme text not null default '',    -- '' tudo, 'fase:base' ou 'fase:clin', 'Variadas' ou o tema ('sem:1', um semestre só, ficou nas partidas antigas)
  level text not null default '',    -- '' todos, facil, media ou dificil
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
alter table public.game_rounds add column if not exists repeats boolean not null default false; -- faltou pergunta descansada: algumas vão repetir
alter table public.game_players add column if not exists total_ms int;                          -- tempo da pergunta atual (vazio = 20 s, de antes dos níveis)
alter table public.game_stats add column if not exists master int not null default 0;           -- melhor marca no Desafio Mestre
alter table public.game_stats add column if not exists hidden boolean not null default false;   -- saiu do ranking
alter table public.game_rounds add column if not exists paid text not null default '';          -- free, bonus, bought (sozinho); ficha ou back (duelo; back = devolvida)
alter table public.game_rounds add column if not exists lives int;                              -- vidas no Desafio Mestre (vazio = 3)
alter table public.game_players add column if not exists chest text not null default '';        -- o que o fim da rodada deu: lucky, goal, no (não veio) ou max (3 na semana)
alter table public.game_players add column if not exists away int not null default 0;           -- vezes que saiu do app com a pergunta na tela
-- O que a pessoa tem para jogar. A conta do dia é refeita no primeiro uso (_game_wallet).
create table if not exists public.game_wallets (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  day date,                          -- dia das duas contas abaixo
  free int not null default 0,       -- rodadas grátis do dia, pelo nível no começo dele
  used int not null default 0,       -- grátis já usadas
  bonus int not null default 0,      -- rodadas extras ganhas
  bought int not null default 0,     -- rodadas extras compradas
  fichas int not null default 1,
  lives int not null default 0,      -- vidas extras para o Desafio Mestre
  skins text[] not null default '{}', -- temas de cor ganhos
  skin text not null default '',     -- tema em uso
  draw_day date                      -- último dia em que concorreu ao baú da sorte
);
create table if not exists public.game_chests (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('lucky','goal')),
  round_id bigint references public.game_rounds(id) on delete set null,
  created_at bigint not null,
  opened_at bigint,
  prize jsonb                        -- decidido ao abrir
);
create index if not exists game_chests_user on public.game_chests(user_id, created_at desc);
create index if not exists posts_quiz_ref_id on public.posts(quiz_ref, created_at) where quiz_ref <> '';
create table if not exists public.game_seen (
  user_id uuid not null references public.profiles(id) on delete cascade,
  qid text not null,
  at bigint not null,                -- última vez que a pergunta apareceu para a pessoa
  primary key (user_id, qid)
);
-- Dicas do Giro Vital: no fim de cada fase, a resposta de uma pergunta do quiz ou o assunto de uma questão do Revalida.
-- Não contam como pergunta vista (game_seen): a graça é a pergunta aparecer depois, no quiz, e a pessoa acertar.
create table if not exists public.game_tips (
  user_id uuid not null references public.profiles(id) on delete cascade,
  qid text not null,                 -- id da pergunta do quiz, ou 'r:prova:questão'
  at bigint not null,
  primary key (user_id, qid)
);
-- Frases próprias sobre o assunto de questões do Revalida (a questão original não é copiada nem mudada). O conteúdo fica só no banco.
create table if not exists public.reval_hints (
  exam text not null, n int not null,
  theme int not null default 2,      -- tema do Giro Vital: 0 Pronto-socorro, 1 Enfermagem, 2 História (qualquer assunto), 3 Laboratório
  title text not null, body text not null,
  primary key (exam, n)
);
-- Pergunta sorteada para publicar: uma por pessoa, até publicar ou trocar.
create table if not exists public.quiz_draws (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  qid text,
  day date,                          -- dia das contas abaixo
  first boolean not null default false, -- já usou o primeiro sorteio do dia
  swaps int not null default 0,      -- trocas usadas no dia
  free int not null default 0        -- sorteios depois de publicar no dia
);
-- Primeira vez de cada aluno em cada pergunta, para conferir se o nível dela está certo (sem contas de teste).
create table if not exists public.game_qstats (
  qid text primary key references public.game_questions(id) on delete cascade,
  tries int not null default 0,
  hits int not null default 0,
  ms bigint not null default 0       -- soma do tempo das respostas
);
-- O que já tinha sido visto antes de existir a tabela.
insert into public.game_seen(user_id, qid, at)
  select user_id, qid, max(at) from (
    select user_id, qid, at from public.game_answers
    union all select v.user_id, x.quiz_ref, x.created_at from public.poll_votes v join public.posts x on x.id = v.post_id where x.quiz_ref <> ''
    union all select user_id, quiz_ref, created_at from public.posts where quiz_ref <> '') t
  join public.profiles p on p.id = t.user_id group by user_id, qid on conflict do nothing;
do $$
declare t text;
begin
  foreach t in array array['game_questions','game_rounds','game_players','game_answers','game_stats','game_weeks','game_seen','quiz_draws','game_qstats','game_wallets','game_chests','game_tips','reval_hints'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;
alter table public.notices drop constraint if exists notices_kind_check;
alter table public.notices add constraint notices_kind_check check (kind in ('comment','like','order','payout','seal','duel','mention','follow'));

-- Números do jogo, todos aqui. Para ajustar, mude e rode de novo (as telas falam em "cerca de" 20, 19 e 17 segundos: jogo.js).
create or replace function public._game_cfg() returns jsonb language sql immutable as $$ select '{
  "wpm": 180, "think": {"facil": 15, "media": 12, "dificil": 10}, "secs_min": 12, "secs_max": 45, "secs_pic": 20,
  "mult": {"facil": 1, "media": 1.5, "dificil": 2},
  "size": {"": 10, "facil": 10, "media": 15, "dificil": 20}, "size_one": 10, "size_min": 5, "hard_in_all": 3,
  "master": {"media": 5, "dificil": 25, "min": 15, "miss": 3, "day": 3, "level": 4, "xp_max": 500, "crown": 15, "streak": [1, 1.5, 2, 2.5, 3]},
  "rest_days": 30, "club_days": 7, "pair_day": 3, "day_max": 100,
  "rounds": [[5, 1], [4, 2], [1, 3]], "shop": 10, "xp_max": 150,
  "fichas": {"max": 5, "open": 3},
  "chest": {"base": 0.35, "podium": 0.7, "full": 0.5, "fichas": 4, "extra": 3, "week": 3, "goal": 0.8, "xp": 30, "lives": 2},
  "prizes": [["rodada", 45], ["ficha", 20], ["rodada2", 10], ["vida", 10], ["tema", 15]],
  "skins": ["oceano", "floresta", "aurora", "noite", "brasa"],
  "check_tries": 30, "rate": {"facil": [0.65, 1], "media": [0.35, 0.8], "dificil": [0, 0.5]}
}'::jsonb $$;
create or replace function public._game_n(p_key text, p_sub text default null) returns numeric language sql immutable as
$$ select (case when p_sub is null then _game_cfg()->>p_key else _game_cfg()->p_key->>p_sub end)::numeric $$;
create or replace function public._game_rest_ms() returns bigint language sql immutable as $$ select _game_n('rest_days')::bigint * 86400000 $$;

-- Dia e semana (começa na segunda) no horário de São Paulo.
create or replace function public._game_day() returns date language sql volatile as
$$ select (to_timestamp(_now() / 1000.0) at time zone 'America/Sao_Paulo')::date $$;
create or replace function public._game_day0() returns bigint language sql volatile as -- começo do dia, em ms
$$ select (extract(epoch from (_game_day()::timestamp at time zone 'America/Sao_Paulo')) * 1000)::bigint $$;
create or replace function public._game_week() returns date language sql volatile as
$$ select date_trunc('week', _game_day()::timestamp)::date $$;
create or replace function public._game_level(xp int) returns int language sql immutable as
$$ select floor((1 + sqrt(1 + 4 * greatest(xp, 0) / 50.0)) / 2)::int $$;  -- nível N começa em 50 x N x (N - 1)
-- Fases do curso, as mesmas do Caso da Semana: base = 1º ao 5º semestre; clin = 6º em diante.
create or replace function public._game_fase(p_sem int) returns text language sql immutable as
$$ select case when p_sem <= 5 then 'base' when p_sem >= 6 then 'clin' end $$;
create or replace function public._game_theme(q public.game_questions, p_theme text) returns boolean language sql immutable as $$
  select q.active and case when p_theme = '' then true when p_theme = 'Variadas' then q.topic = '' when p_theme like 'sem:%' then 'sem:' || q.sem = p_theme when p_theme like 'fase:%' then 'fase:' || _game_fase(q.sem) = p_theme else q.topic = p_theme end
$$;

-- Virada da semana: em cada liga, sobem os 3 primeiros (ou 20%, se for mais) com pelo menos
-- 100 XP; nas ligas com 10 ou mais jogando, descem os 20% do fim. Quem não jogou, ou saiu do ranking, fica onde está.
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
      from game_weeks w join game_stats s on s.user_id = w.user_id join profiles p on p.id = w.user_id and not p.banned where w.week = old and w.xp > 0 and not s.hidden
    ), m as (
      select user_id, k, league, case when league < 3 and xp >= 100 and k <= greatest(3, ceil(c * .2)) then league + 1
        when league > 0 and c >= 10 and k > c - ceil(c * .2) then league - 1 else league end as nl from r
    )
    update game_stats s set league = m.nl, league_note = case when m.nl <> m.league then jsonb_build_object('week', wk, 'from', m.league, 'to', m.nl, 'pos', m.k) end
    from m where m.user_id = s.user_id;
  end if;
  insert into settings values ('game_week', wk::text) on conflict (key) do update set value = excluded.value;
end $$;

-- ---------- Rodadas do dia, fichas e baús ----------
-- Rodadas grátis por dia no nível de agora.
create or replace function public._game_free(p_user uuid) returns int language sql stable security definer set search_path = public as $$
  select (x->>1)::int from jsonb_array_elements(_game_cfg()->'rounds') x where (x->>0)::int <= _game_level(coalesce((select xp from game_stats where user_id = p_user), 0)) order by (x->>0)::int desc limit 1
$$;
-- Carteira da pessoa, travada e com a conta de hoje em dia. Quem trava placares trava antes disto.
create or replace function public._game_wallet(p_user uuid) returns public.game_wallets language plpgsql security definer set search_path = public as $$
declare w game_wallets;
begin
  insert into game_wallets(user_id) values (p_user) on conflict do nothing;
  select * into w from game_wallets where user_id = p_user for update;
  if w.day is distinct from _game_day() then
    update game_wallets set day = _game_day(), used = 0, fichas = greatest(fichas, 1), -- ninguém começa o dia sem poder desafiar
      free = _game_free(p_user)
      where user_id = p_user returning * into w;
  end if;
  return w;
end $$;
-- Soma à carteira. Ficha acima do máximo se perde. É por aqui que entram também as rodadas compradas.
create or replace function public._game_add(p_user uuid, p_bonus int, p_fichas int, p_bought int default 0) returns void language plpgsql security definer set search_path = public as $$
begin
  perform _game_wallet(p_user);
  update game_wallets set bonus = bonus + p_bonus, bought = bought + p_bought, fichas = greatest(fichas, least(fichas + p_fichas, _game_n('fichas', 'max'))) where user_id = p_user;
end $$;
-- Gasta uma rodada: grátis, depois bônus, depois comprada. Devolve qual foi.
create or replace function public._game_pay(p_user uuid) returns text language plpgsql security definer set search_path = public as $$
declare w game_wallets := _game_wallet(p_user);
begin
  if w.used < w.free then update game_wallets set used = used + 1 where user_id = p_user; return 'free'; end if;
  if w.bonus > 0 then update game_wallets set bonus = bonus - 1 where user_id = p_user; return 'bonus'; end if;
  if w.bought > 0 then update game_wallets set bought = bought - 1 where user_id = p_user; return 'bought'; end if;
  perform _fail('Suas rodadas de hoje acabaram. Amanhã tem mais.');
end $$;
-- Duelo que não aconteceu: a ficha volta para quem desafiou, uma vez só. Com a rodada travada.
create or replace function public._game_back(p_round bigint) returns void language plpgsql security definer set search_path = public as $$
declare u uuid;
begin
  update game_rounds set paid = 'back' where id = p_round and paid = 'ficha' returning owner_id into u;
  if u is not null then perform _game_add(u, 0, 1); end if;
end $$;
-- Mesmo texto, sem contar maiúsculas, pontuação e espaços: impede copiar para a Comunidade uma pergunta do jogo.
create or replace function public._quiz_same(a text, b text) returns boolean language sql immutable as $$
  select length(k) > 25 and k = regexp_replace(lower(a), '[^[:alnum:]]', '', 'g') from (select regexp_replace(lower(b), '[^[:alnum:]]', '', 'g') k) x
$$;
create or replace function public._game_rnd() returns float language sql volatile as $$ select random() $$; -- os testes trocam esta função
create or replace function public._game_week0() returns bigint language sql volatile as
$$ select (extract(epoch from (_game_week()::timestamp at time zone 'America/Sao_Paulo')) * 1000)::bigint $$;
create or replace function public._game_chests_week(p_user uuid) returns int language sql volatile security definer set search_path = public as
$$ select count(*)::int from game_chests where user_id = p_user and kind = 'lucky' and created_at >= _game_week0() $$;
create or replace function public._game_goal_left(p_user uuid) returns boolean language sql volatile security definer set search_path = public as
$$ select not exists (select 1 from game_chests where user_id = p_user and kind = 'goal' and created_at >= _game_day0()) $$;
-- Lugar da pessoa na semana entre os que aparecem, mesmo que ela não apareça. Sem XP na semana, vazio.
create or replace function public._game_place(p_user uuid, lg int) returns int language sql volatile security definer set search_path = public as $$
  select (select 1 + count(*) from game_weeks w join profiles p on p.id = w.user_id and not p.banned left join game_stats s on s.user_id = w.user_id
      where w.week = m.week and w.xp > 0 and w.user_id <> p_user and not coalesce(s.hidden, false) and (lg is null or coalesce(s.league, 0) = lg)
        and (w.xp > m.xp or (w.xp = m.xp and (w.at, w.user_id) < (m.at, m.user_id))))::int
  from game_weeks m where m.week = _game_week() and m.user_id = p_user and m.xp > 0
$$;
-- O baú do fim da rodada. w = carteira antes dos prêmios desta rodada; s = placar já com ela.
create or replace function public._game_chest(r public.game_rounds, p public.game_players, s public.game_stats, w public.game_wallets) returns void language plpgsql security definer set search_path = public as $$
declare v text; f float;
begin
  if r.paid = 'free' and w.draw_day is distinct from _game_day() then
    update game_wallets set draw_day = _game_day() where user_id = p.user_id;
    if s.hidden or not p.counted then return; end if;
    f := case when least(_game_place(p.user_id, null), _game_place(p.user_id, s.league)) <= 3 then _game_n('chest', 'podium') else _game_n('chest', 'base') end;
    if w.fichas >= _game_n('chest', 'fichas') or w.bonus + w.bought >= _game_n('chest', 'extra') then f := f * _game_n('chest', 'full'); end if; -- quem já tem muito ganha menos
    v := case when _game_chests_week(p.user_id) >= _game_n('chest', 'week') then 'max' when _game_rnd() < f then 'lucky' else 'no' end;
  elsif r.paid in ('bonus','bought') and r.level <> 'mestre' and p.hits >= ceil(r.n * _game_n('chest', 'goal')) and _game_goal_left(p.user_id) then v := 'goal';
  else return; end if;
  if v in ('lucky','goal') then insert into game_chests(user_id, kind, round_id, created_at) values (p.user_id, v, r.id, _now()); end if;
  update game_players set chest = v where round_id = r.id and user_id = p.user_id;
end $$;
-- Rodadas à venda (supabase/rodadas.sql). Vazio = o app não oferece nada. Só o que dá para comprar agora aparece.
create or replace function public._game_shop() returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if to_regclass('public.app_products') is null or to_regprocedure('public._app_sales_on()') is null then return null; end if;
  return (select jsonb_build_object('product', key, 'price', price, 'n', _game_n('shop')) from app_products where key = 'rodadas_10' and active and _app_sales_on());
end $$;
-- Materiais da loja da matéria em que a pessoa mais errou na rodada (2 erros ou mais, e pelo menos metade). Até 2, só se houver.
create or replace function public._game_mats(r public.game_rounds, p_user uuid) returns jsonb language sql stable security definer set search_path = public as $$
  with s as (
    select lower(btrim(v.t)) t, count(*) filter (where not a.ok) miss, count(*) n
    from game_answers a join game_questions q on q.id = r.qs->a.pos->>'id' cross join lateral (values (case when q.topic = '' then q.subject else q.topic end)) v(t)
    where a.round_id = r.id and a.user_id = p_user and v.t <> '' group by 1
  ), w as (select * from s where miss >= 2 and miss * 2 >= n order by miss desc, n, t limit 1)
  select coalesce(jsonb_agg(to_jsonb(x)), '[]') from (
    select l.id, l.title, l.price, btrim(l.subject) as subject from w join listings l on lower(btrim(l.subject)) = w.t
    where l.user_id <> p_user and _listing_open(l) and not exists (select 1 from orders o where o.listing_id = l.id and o.buyer_id = p_user and o.status = 'released')
    order by l.created_at desc, l.id desc limit 2) x
$$;
-- A carteira como a tela mostra.
create or replace function public._game_purse(p_user uuid) returns jsonb language plpgsql security definer set search_path = public as $$
declare w game_wallets := _game_wallet(p_user);
begin
  return jsonb_build_object('free', greatest(w.free - w.used, 0), 'of', w.free, 'next', _game_free(p_user), 'bonus', w.bonus, 'bought', w.bought, 'left', greatest(w.free - w.used, 0) + w.bonus + w.bought,
    'fichas', w.fichas, 'fichas_max', _game_n('fichas', 'max'), 'lives', w.lives, 'skins', to_jsonb(w.skins), 'skin', w.skin, 'goal', _game_goal_left(p_user),
    'week', _game_chests_week(p_user), 'week_max', _game_n('chest', 'week'), 'prizes', _game_cfg()->'prizes',
    'chests', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'kind', kind) order by id), '[]') from game_chests where user_id = p_user and opened_at is null));
end $$;

-- Tempo da pergunta em segundos: ler enunciado e alternativas, mais pensar.
create or replace function public._game_secs(q public.game_questions) returns int language sql immutable as $$
  select least(_game_n('secs_max'), greatest(case when q.kind in ('pistas','foto') then _game_n('secs_pic') else _game_n('secs_min') end,
    ceil(cardinality(regexp_split_to_array(btrim(q.q || ' ' || (select string_agg(o, ' ') from jsonb_array_elements_text(q.options) o)), '\s+')) * 60 / _game_n('wpm')
      + coalesce(_game_n('think', q.level), _game_n('think', 'facil')))))::int
$$;
create or replace function public._game_mult(p_level text) returns numeric language sql immutable as
$$ select coalesce(_game_n('mult', p_level), 1) $$;
-- Desafio Mestre: cada acerto seguido aumenta o multiplicador (x1 a x3). Nos outros modos fica vazio, e vale o bônus de até 500.
create or replace function public._game_streak(p_level text, p_combo int) returns numeric language sql immutable as
$$ select case when p_level = 'mestre' then (_game_cfg()->'master'->'streak'->>(least(greatest(p_combo, 1), 5) - 1))::numeric end $$;
create or replace function public._game_mark(p_user uuid, p_qid text) returns void language sql security definer set search_path = public as
$$ insert into game_seen values (p_user, p_qid, _now()) on conflict (user_id, qid) do update set at = excluded.at $$;
-- Quantas perguntas diferentes do banco a pessoa já viu hoje, por qualquer caminho, e se chegou ao máximo.
create or replace function public._game_today(p_user uuid) returns int language sql volatile security definer set search_path = public as
$$ select count(*)::int from game_seen where user_id = p_user and at >= _game_day0() $$;
create or replace function public._game_full(p_user uuid) returns boolean language sql volatile security definer set search_path = public as
$$ select _game_today(p_user) >= _game_n('day_max') $$;
-- Só barra partida ou sorteio novo: rodada já começada vai até o fim.
create or replace function public._game_limit(p_user uuid) returns void language plpgsql security definer set search_path = public as $$
begin if _game_full(p_user) then perform _fail('Você já viu ' || _game_n('day_max') || ' perguntas hoje. Descanse e volte amanhã!'); end if; end $$;
-- Perguntas descansadas: nenhuma destas pessoas viu nos últimos 30 dias, e não está valendo num quiz aberto da Comunidade.
create or replace function public._game_rested(p_users uuid[]) returns setof text language sql stable security definer set search_path = public as $$
  select q.id from game_questions q where q.active
    and not exists (select 1 from game_seen s where s.user_id = any(p_users) and s.qid = q.id and s.at > _now() - _game_rest_ms())
    and q.id not in (select quiz_ref from posts where quiz_ref <> '' and not removed and quiz_ends_at > _now() - _game_n('club_days')::bigint * 86400000) -- a resposta aparece na lista de encerrados
$$;
-- As descansadas que valem para competir (duelo e Desafio Mestre): fora também o que alguma destas pessoas ganhou como dica nos últimos 30 dias.
create or replace function public._game_fair(p_users uuid[]) returns setof text language sql stable security definer set search_path = public as $$
  select r.id from _game_rested(p_users) r(id) where not exists (select 1 from game_tips d where d.user_id = any(p_users) and d.qid = r.id and d.at > _now() - _game_rest_ms())
$$;
create or replace function public._game_ord(p_kind text, p_options jsonb) returns jsonb language sql volatile as $$
  select case when p_kind = 'vf' then '[0,1]'::jsonb else (select jsonb_agg(i order by random()) from generate_series(0, jsonb_array_length(p_options) - 1) i) end
$$;
-- Tamanho da rodada, a partir de quantas perguntas o tema tem por nível: r = descansadas, a = todas.
--  * Tamanho cheio (fácil 10, médio 15, difícil 20) só em Tudo misturado, Variadas e fases do curso; uma matéria só, até 10.
--  * Difícil: só difíceis; com menos de 5, as médias completam até 10. Fácil e Médio completam um com o outro até 10,
--    nunca com difíceis. Todos: 10, com no máximo 3 difíceis.
--  * Com 5 a 9 descansadas a rodada é mais curta; com menos de 5, repete as vistas há mais tempo (rep).
-- n = perguntas da rodada, same = quantas são do nível escolhido.
create or replace function public._game_plan(p_theme text, p_level text, r jsonb, a jsonb) returns jsonb language plpgsql immutable as $$
declare v_size int := _game_n('size', p_level); lo int := _game_n('size_min'); one int := _game_n('size_one'); same int; rest int; tot int; need int; h int := _game_n('hard_in_all');
begin
  if p_theme not in ('', 'Variadas') and p_theme not like 'sem:%' and p_theme not like 'fase:%' then v_size := least(v_size, one); end if;
  if p_level = '' then
    rest := (r->>'facil')::int + (r->>'media')::int + least((r->>'dificil')::int, h); tot := (a->>'facil')::int + (a->>'media')::int + least((a->>'dificil')::int, h);
    return jsonb_build_object('n', least(v_size, case when rest >= lo then rest else tot end), 'same', least(v_size, case when rest >= lo then rest else tot end), 'rep', rest < lo and tot > 0);
  end if;
  same := (r->>p_level)::int; need := case when p_level = 'dificil' then lo else one end; -- a partir daqui, só o nível escolhido
  if same >= need then return jsonb_build_object('n', least(v_size, same), 'same', least(v_size, same), 'rep', false); end if;
  rest := same + (r->>case p_level when 'media' then 'facil' else 'media' end)::int;
  if rest >= lo then return jsonb_build_object('n', least(one, rest), 'same', same, 'rep', false); end if;
  tot := (a->>p_level)::int + (a->>case p_level when 'media' then 'facil' else 'media' end)::int;
  return jsonb_build_object('n', least(one, tot), 'same', least(one, tot, (a->>p_level)::int), 'rep', true);
end $$;
create or replace function public._game_pick(p_theme text, p_level text, p_users uuid[]) returns jsonb language plpgsql security definer set search_path = public as $$
declare out jsonb; v jsonb; n int; only_ boolean; duo boolean := cardinality(p_users) > 1; rest_ text[] := case when cardinality(p_users) > 1 then array(select _game_fair(p_users)) else array(select _game_rested(p_users)) end;
begin
  select _game_plan(p_theme, p_level, jsonb_build_object('facil', count(f.id) filter (where g.level = 'facil'), 'media', count(f.id) filter (where g.level = 'media'), 'dificil', count(f.id) filter (where g.level = 'dificil')),
      jsonb_build_object('facil', count(*) filter (where g.level = 'facil'), 'media', count(*) filter (where g.level = 'media'), 'dificil', count(*) filter (where g.level = 'dificil')))
    into v from game_questions g left join unnest(rest_) f(id) on f.id = g.id where _game_theme(g, p_theme);
  n := (v->>'n')::int; only_ := p_level <> '' and n = (v->>'same')::int and not (v->>'rep')::boolean;
  if n < _game_n('size_min') then perform _fail('Este tema ainda tem poucas perguntas neste nível. Escolha outro.'); end if;
  with c as (
    select g.*, f.id is not null as ok, greatest((select max(s.at) from game_seen s where s.user_id = any(p_users) and s.qid = g.id), (select max(d.at) from game_tips d where duo and d.user_id = any(p_users) and d.qid = g.id), 0) as seen,
      exists(select 1 from posts x where x.quiz_ref = g.id and not x.removed and _quiz_running(x)) as open, random() as rnd, p_level <> '' and g.level <> p_level as other,
      not duo and exists (select 1 from game_tips d where d.user_id = p_users[1] and d.qid = g.id and d.at > coalesce((select s.at from game_seen s where s.user_id = d.user_id and s.qid = d.qid), 0)) as tip -- dica do Giro Vital ainda não perguntada
    from game_questions g left join unnest(rest_) f(id) on f.id = g.id
    where _game_theme(g, p_theme) and g.level = any(case p_level when '' then array['facil','media','dificil'] when 'media' then array['media','facil'] else array[p_level, 'media'] end)
  ), h as (select c.*, case when not tip then 1 when row_number() over (partition by tip order by ok desc, open, other, p_level = '' and level = 'dificil', rnd) <= 2 then 0 else 2 end as hint from c), -- 2 dicas por rodada entram primeiro; as outras, só se faltar pergunta
  k as (select h.*, row_number() over (partition by level order by ok desc, open, hint, seen, rnd) as k from h),
  t as (select * from k where (p_level <> '' or level <> 'dificil' or k.k <= _game_n('hard_in_all')) and (ok or (v->>'rep')::boolean) and not (only_ and other)
    order by ok desc, open, other, hint, seen, rnd limit n)
  select jsonb_agg(jsonb_build_object('id', t.id, 'ord', _game_ord(t.kind, t.options)) order by t.other, case t.level when 'facil' then 0 when 'dificil' then 2 else 1 end, t.rnd) into out from t;
  return out;
end $$;
-- Desafio Mestre: todas as matérias, 5 médias e depois 25 difíceis (um nível completa o outro), só descansadas.
-- Com menos de 15 descansadas, completa até 15 com as vistas há mais tempo.
create or replace function public._game_pick_master(p_user uuid) returns jsonb language plpgsql security definer set search_path = public as $$
declare out jsonb;
begin
  with c as (
    select g.*, f.id is not null as ok, coalesce(s.at, 0) as seen, random() as rnd, exists(select 1 from posts x where x.quiz_ref = g.id and not x.removed and _quiz_running(x)) as open
    from game_questions g left join _game_fair(array[p_user]) f(id) on f.id = g.id left join game_seen s on s.user_id = p_user and s.qid = g.id where g.active and g.level in ('media','dificil')
  ), k as (select c.*, row_number() over (partition by level order by ok desc, open, seen, rnd) as k, count(*) filter (where ok) over () as rest from c),
  t as (select * from k where ok or rest < _game_n('master', 'min') order by ok desc, open, k > _game_n('master', level), seen, rnd limit (select case when max(rest) < _game_n('master', 'min') then _game_n('master', 'min') else _game_n('master', 'media') + _game_n('master', 'dificil') end from k))
  select jsonb_agg(jsonb_build_object('id', t.id, 'ord', _game_ord(t.kind, t.options)) order by t.level = 'dificil', t.rnd) into out from t;
  if coalesce(jsonb_array_length(out), 0) < _game_n('master', 'min') then perform _fail('O Desafio Mestre ainda está recebendo perguntas. Volte em breve.'); end if;
  return out;
end $$;

-- Pergunta como aparece na tela. Com p_full vai também a certa e a explicação.
create or replace function public._game_q(r public.game_rounds, p_pos int, p_full boolean) returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('pos', p_pos, 'kind', q.kind, 'text', q.q, 'img', q.img, 'level', q.level, 'x', _game_mult(q.level), 'subject', q.subject,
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
  if r.level = 'mestre' and p.hits >= _game_n('master', 'crown') then k := k || 'mestre'::text; end if;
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
    v := greatest(least(v, _game_n('xp_max') - x.xp), 0);
    update game_players set result = case when w is null then 'draw' when x.user_id = w then 'win' else 'loss' end, xp = xp + v where round_id = r.id and user_id = x.user_id;
    update game_stats set xp = xp + v, wins = wins + (x.user_id is not distinct from w)::int, losses = losses + (w is not null and x.user_id <> w)::int, draws = draws + (w is null)::int
      where user_id = x.user_id returning * into s;
    if x.counted and v > 0 then
      insert into game_weeks values (_game_week(), x.user_id, v, _now()) on conflict (week, user_id) do update set xp = game_weeks.xp + excluded.xp, at = excluded.at;
    end if;
    -- Uma ficha por terminar (só agora, com os dois tendo jogado: jogar e cancelar não rende) e mais uma pela vitória.
    perform _game_add(x.user_id, 0, (x.pos >= r.n and not x.quit)::int + (x.user_id is not distinct from w)::int);
    m := _game_medals(s, r, x); if m <> '[]' then perform _game_give(r.id, x.user_id, m); end if;
    perform _game_notify(x.user_id, r.id);
  end loop;
end $$;

-- Desafio Mestre: o terceiro erro acaba a rodada (o quarto, com vida extra).
create or replace function public._game_out(r public.game_rounds, p_miss int) returns boolean language sql immutable as
$$ select r.level = 'mestre' and p_miss >= coalesce(r.lives, _game_n('master', 'miss')) $$;
-- Termina a partida de uma pessoa: pontos viram XP, dias seguidos, ranking da semana e medalhas.
-- Chamar com a rodada travada (for update).
create or replace function public._game_finish(p_round bigint, p_user uuid, p_quit boolean) returns void language plpgsql security definer set search_path = public as $$
declare r game_rounds; p game_players; s game_stats; full_ boolean; v int := 0; d date := _game_day(); m jsonb; other game_players; wl game_wallets;
begin
  select * into r from game_rounds where id = p_round;
  select * into p from game_players where round_id = p_round and user_id = p_user;
  if p.done_at is not null then return; end if;
  perform _game_settle();
  insert into game_stats(user_id) select user_id from game_players where round_id = r.id order by user_id on conflict do nothing;
  perform 1 from game_stats where user_id in (select user_id from game_players where round_id = r.id) order by user_id for update;
  select * into s from game_stats where user_id = p_user;
  wl := _game_wallet(p_user); -- antes do XP: as rodadas de hoje seguem o nível do começo do dia
  full_ := p.pos >= r.n or _game_out(r, p.pos - p.hits);
  if not p_quit and p.hits > 0 then v := round(p.points / 100.0) + case when full_ then 10 else 0 end + case when p.hits = r.n then 20 else 0 end; end if;
  v := least(v, case when r.level = 'mestre' then _game_n('master', 'xp_max') else _game_n('xp_max') end); -- uma rodada difícil não pula vários níveis; o Mestre, mais difícil, vale mais
  if full_ then
    if s.last_day is distinct from d then
      s.streak := case when s.last_day = d - 1 then s.streak + 1 else 1 end; s.day_rounds := 0; s.last_day := d;
    end if;
    s.day_rounds := s.day_rounds + 1; s.rounds := s.rounds + 1;
  end if;
  -- No ranking não valem as compradas. Valem só as 10 primeiras rodadas do dia e, contra a mesma pessoa, os 3 primeiros duelos.
  p.counted := full_ and r.paid <> 'bought' and s.day_rounds <= 10 and (r.kind = 'solo' or (select count(*) from game_players x join game_rounds g on g.id = x.round_id
    where x.user_id = p_user and x.counted and x.done_at >= _game_day0() and g.kind = 'duel' and g.pair = r.pair) < _game_n('pair_day'));
  update game_players set done_at = _now(), asked_at = null, quit = p_quit, xp = v, xp_before = s.xp, counted = p.counted where round_id = r.id and user_id = p_user returning * into p;
  update game_stats set xp = xp + v, rounds = s.rounds, best = greatest(best, p.best), master = case when r.level = 'mestre' then greatest(master, p.hits) else master end, streak = s.streak, streak_best = greatest(streak_best, s.streak), last_day = s.last_day, day_rounds = s.day_rounds
    where user_id = p_user returning * into s;
  if p.counted and v > 0 then
    insert into game_weeks values (_game_week(), p_user, v, _now()) on conflict (week, user_id) do update set xp = game_weeks.xp + excluded.xp, at = excluded.at;
  end if;
  m := _game_medals(s, r, p); if m <> '[]' then perform _game_give(r.id, p_user, m); end if;
  if full_ and r.kind = 'solo' then perform _game_add(p_user, 0, 1); perform _game_chest(r, p, s, wl); end if;
  if r.kind = 'solo' then update game_rounds set status = case when full_ then 'done' else 'quit' end, ended_at = _now() where id = r.id; return; end if;
  select * into other from game_players where round_id = r.id and user_id <> p_user;
  if r.status not in ('wait','live') or other.user_id is null then return; end if; -- recusado, ou a outra conta foi apagada
  if other.done_at is not null then perform _game_close(r.id);
  elsif other.starts_at is null then
    if p_quit then
      update game_rounds set status = 'cancelled', ended_at = _now() where id = r.id; perform _game_back(r.id); update notices set seen = true where user_id = other.user_id and kind = 'duel' and ref = r.id;
      if other.user_id = r.owner_id then perform _game_notify(other.user_id, r.id); end if; -- quem desafiou fica sabendo
    else perform _game_notify(other.user_id, r.id); end if; -- "já jogou, é a sua vez"
  end if;
end $$;

-- Duelo: a contagem acabou há 15 s, a pessoa não está na tela e nunca recebeu a primeira pergunta.
create or replace function public._game_never(g public.game_rounds, p public.game_players, t bigint) returns boolean language sql immutable as $$
  select g.kind = 'duel' and p.done_at is null and p.pos = 0 and p.asked_at is null and p.starts_at < t - 15000 and p.seen_at < t - 15000
$$;
-- Duelo ao vivo: sumiu há 1 minuto e o outro, que jogava ao mesmo tempo, já terminou.
create or replace function public._game_gone(p public.game_players, t bigint) returns boolean language sql stable security definer set search_path = public as $$
  select p.done_at is null and p.starts_at is not null and p.seen_at < t - 60000
    and exists (select 1 from game_players o where o.round_id = p.round_id and o.user_id <> p.user_id and o.done_at > p.starts_at and o.done_at < t - 5000)
$$;
-- Resolve prazos de uma rodada. Trava a rodada só quando há algo a fazer. Devolve true se encerrou
-- a partida de alguém (ou seja, se travou placares). p_skip: se a rodada está em uso, deixa para depois.
create or replace function public._game_check(p_round bigint, p_skip boolean default false) returns boolean language plpgsql security definer set search_path = public as $$
declare r game_rounds; x record; t bigint := _now(); acted boolean := false; alone boolean;
begin
  if not exists (select 1 from game_rounds g join game_players p on p.round_id = g.id where g.id = p_round and g.status in ('wait','live') and (
    (g.kind = 'duel' and not exists (select 1 from game_players o where o.round_id = g.id and o.user_id <> p.user_id)) or (p.done_at is null and (
    (p.starts_at is null and t > g.expires_at) or t > p.limit_at or _game_never(g, p, t) or _game_gone(p, t))))) then return false; end if;
  if p_skip then select * into r from game_rounds where id = p_round for update skip locked; else select * into r from game_rounds where id = p_round for update; end if;
  if r.id is null or r.status not in ('wait','live') then return false; end if;
  -- Começou junto com o outro, mas não chegou a receber pergunta nenhuma: joga depois, em vez de perder de zero.
  for x in select p.* from game_players p where p.round_id = r.id and _game_never(r, p, t) loop
    update game_players set starts_at = null, limit_at = null where round_id = r.id and user_id = x.user_id;
    if exists (select 1 from game_players where round_id = r.id and user_id <> x.user_id and done_at is not null) then perform _game_notify(x.user_id, r.id); end if; -- senão, avisa quando o outro terminar
  end loop;
  -- Quem passou do prazo, ou sumiu por 1 minuto num duelo ao vivo com o outro já esperando, fecha com os pontos que fez.
  alone := r.kind = 'duel' and (select count(*) from game_players where round_id = r.id) < 2; -- a outra conta foi apagada
  for x in select p.* from game_players p where p.round_id = r.id and p.done_at is null and p.starts_at is not null and (alone or t > p.limit_at or _game_gone(p, t)) order by p.user_id loop
    perform _game_finish(r.id, x.user_id, false); acted := true;
  end loop;
  if alone or (t > r.expires_at and exists (select 1 from game_players where round_id = r.id and starts_at is null)
    and not exists (select 1 from game_players where round_id = r.id and starts_at is not null and done_at is null)) then
    update game_rounds set status = 'expired', ended_at = t where id = r.id and status in ('wait','live');
    if found then perform _game_back(r.id); end if;
    for x in select * from game_players where round_id = r.id loop
      if x.done_at is not null and not alone then perform _game_notify(x.user_id, r.id); else update notices set seen = true where user_id = x.user_id and kind = 'duel' and ref = r.id; end if;
    end loop;
  end if;
  return acted;
end $$;
-- A cada consulta encerra no máximo uma partida: travar placares de várias na mesma transação poderia
-- prender (deadlock) com alguém respondendo. As outras ficam para a próxima, segundos depois.
create or replace function public._game_sweep(p_user uuid) returns void language plpgsql security definer set search_path = public as $$
declare x record;
begin
  for x in select g.id from game_players p join game_rounds g on g.id = p.round_id where p.user_id = p_user and g.status in ('wait','live') order by g.id loop
    if _game_check(x.id, true) then return; end if;
  end loop;
end $$;

-- Aviso no sino e no celular. O texto é montado por _notice_duel, conforme o momento do duelo.
create or replace function public._game_notify(p_user uuid, p_round bigint) returns void language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from game_players where round_id = p_round and user_id = p_user and seen_at > _now() - 15000) then
    perform _notify(p_user, 'duel', p_round, _now()); -- está com a partida aberta: só o sino, que ela mesma marca como visto ao mostrar o resultado
    update notices n set seen = true where n.user_id = p_user and n.kind = 'duel' and n.ref = p_round and _notice(n) is null;
  else perform _notify_push(p_user, 'duel', p_round); end if;
exception when others then raise warning 'aviso: %', sqlerrm; end $$;
create or replace function public._game_theme_name(t text, lv text) returns text language sql immutable as
$$ select case when lv = 'mestre' then 'Desafio Mestre' when t = '' then 'Tudo misturado' when t like 'sem:%' then substr(t, 5) || 'º semestre' when t = 'fase:base' then 'Início do curso' when t = 'fase:clin' then 'Clínico' when t = 'Variadas' then 'Perguntas variadas' else t end
  || case lv when 'facil' then ' · Fácil' when 'media' then ' · Médio' when 'dificil' then ' · Difícil' else '' end $$;
create or replace function public._notice_duel(n public.notices) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r game_rounds; a game_players; b game_players; u profiles; who text; txt text; sub text;
begin
  select * into r from game_rounds where id = n.ref;
  select * into a from game_players where round_id = r.id and user_id = n.user_id;
  select * into b from game_players where round_id = r.id and user_id <> n.user_id;
  select * into u from profiles where id = b.user_id and not banned;
  if a.user_id is null or u.id is null then return null; end if;
  who := u.name; sub := 'Quiz · ' || _game_theme_name(r.theme, r.level);
  if r.status in ('wait','live') then
    if a.starts_at is not null then return null; end if;
    if r.owner_id = u.id then txt := 'desafiou você para um duelo'; if b.done_at is not null then sub := sub || ' · já jogou, é a sua vez'; end if;
    elsif b.done_at is not null then txt := 'aceitou o duelo e já jogou. É a sua vez';
    else return null; end if;
  elsif r.status = 'done' then
    if a.result = 'draw' then txt := 'empatou o duelo com você'; elsif a.result = 'win' then who := 'Você venceu'; txt := 'o duelo contra ' || u.name; else txt := 'venceu o duelo contra você'; end if;
    sub := 'Placar: ' || replace(to_char(a.points, 'FM999,999,990'), ',', '.') || ' x ' || replace(to_char(b.points, 'FM999,999,990'), ',', '.');
  elsif r.status = 'declined' and r.owner_id = n.user_id then txt := 'não quis o duelo desta vez';
  elsif r.status = 'cancelled' and r.owner_id = n.user_id and b.quit then txt := 'aceitou o duelo, mas saiu antes do fim';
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
  select jsonb_build_object('duels', count(*), 'calls', coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'name', u.name, 'avatar', u.avatar_url, 'uid', u.id, 'rematch', g.rematch_of is not null) order by g.id desc)
    filter (where o.starts_at is null and o.seen_at > _now() - 7000), '[]')) into out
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
    'best', coalesce(s.best, 0), 'master', coalesce(s.master, 0), 'streak', case when s.last_day >= d - 1 then s.streak else 0 end, 'today', coalesce(s.last_day = d, false), 'streak_best', coalesce(s.streak_best, 0),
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
  return jsonb_build_object('user', jsonb_build_object('id', u.id, 'name', coalesce(u.name, 'Conta apagada'), 'avatar', u.avatar_url, 'faculty', u.faculty), 'ghost', ghost,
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
-- Resposta gravada: o que a tela mostra logo depois de responder. Só a última, e por 10 minutos (tempo de a internet
-- voltar): pedir as anteriores, ou de novo mais tarde, não devolve a certa. Assim a rodada nunca vira um gabarito.
create or replace function public._game_res(r public.game_rounds, p_user uuid, p_pos int) returns jsonb language sql stable security definer set search_path = public as $$
  select _game_q(r, p_pos, true) || jsonb_build_object('tip', exists (select 1 from game_tips d where d.user_id = p_user and d.qid = r.qs->p_pos->>'id'), 'opt', a.opt, 'ok', a.ok, 'ms', a.ms, 'points', a.points, 'combo', a.combo) from game_answers a join game_players p using (round_id, user_id)
    where a.round_id = r.id and a.user_id = p_user and a.pos = p_pos and p.pos = p_pos + 1 and p.asked_at is null and a.at > _now() - 600000
$$;

-- O máximo do dia segura o duelo até amanhã. Se o prazo dele acaba antes, deixa jogar.
create or replace function public._game_blocked(r public.game_rounds, p_user uuid) returns boolean language sql volatile security definer set search_path = public as
$$ select r.expires_at > _game_day0() + 86400000 + 3600000 and _game_full(p_user) $$;
-- Tudo o que a tela da partida precisa. Não entrega pergunta nova (isso é game_next).
create or replace function public._game_state(p_round bigint, me public.profiles) returns jsonb language plpgsql security definer set search_path = public as $$
declare r game_rounds; p game_players; t bigint := _now(); out jsonb;
begin
  r := _game_get(p_round, me);
  update game_players set seen_at = t where round_id = r.id and user_id = me.id returning * into p;
  update notices set seen = true where user_id = me.id and kind = 'duel' and ref = r.id and not seen;
  out := jsonb_build_object('id', r.id, 'kind', r.kind, 'theme', r.theme, 'level', r.level, 'theme_name', _game_theme_name(r.theme, r.level), 'n', r.n,
    'repeats', r.repeats, 'lives', case when r.level = 'mestre' then greatest(coalesce(r.lives, _game_n('master', 'miss')) - (p.pos - p.hits), 0) end, 'lives_max', case when r.level = 'mestre' then coalesce(r.lives, _game_n('master', 'miss')) end,
    'paid', r.paid, 'goal', case when p.done_at is null and r.paid in ('bonus','bought') and r.level <> 'mestre' and _game_goal_left(me.id) then ceil(r.n * _game_n('chest', 'goal')) end, 'skin', coalesce((select skin from game_wallets where user_id = me.id), ''),
    'mixed', r.level not in ('', 'mestre') and exists (select 1 from jsonb_array_elements(r.qs) x join game_questions q on q.id = x->>'id' where q.level <> r.level), 'status', r.status, 'owner', r.owner_id = me.id, 'again', r.rematch_of is not null, 'left', greatest(r.expires_at - t, 0),
    'pos', p.pos, 'points', p.points, 'combo', p.combo, 'streak', _game_streak(r.level, p.combo), 'best', p.best, 'hits', p.hits, 'started', p.starts_at is not null, 'starts_in', greatest(p.starts_at - t, 0), 'done', p.done_at is not null, 'quit', p.quit, 'away', p.away,
    'rival', _game_rival(r, me));
  if p.done_at is null and p.asked_at is not null then
    out := out || jsonb_build_object('q', _game_q(r, p.pos, false) || jsonb_build_object('left', greatest(coalesce(p.total_ms, 20000) - (t - p.asked_at), 0), 'total', coalesce(p.total_ms, 20000)));
  end if;
  if p.starts_at is null and r.status in ('wait','live') then out := out || jsonb_build_object('full', case when _game_blocked(r, me.id) then _game_n('day_max') end); end if; -- já viu o máximo de perguntas de hoje
  if p.done_at is null then -- para as fotos já estarem no aparelho quando a pergunta chegar
    out := out || jsonb_build_object('imgs', (select coalesce(jsonb_agg(q.img order by q.img), '[]') from jsonb_array_elements(r.qs) x join game_questions q on q.id = x->>'id' where q.img <> ''));
  else
    out := out || jsonb_build_object('result', p.result, 'xp', p.xp, 'xp_before', p.xp_before, 'counted', p.counted, 'medals', p.medals, 'stats', _game_stats(me.id),
      'review', '[]'::jsonb, -- app antigo espera a lista; o gabarito da rodada não é mais enviado
      'rematch', (select x.id from game_rounds x where x.rematch_of = r.id and x.status in ('wait','live')),
      'chest', p.chest, 'chest_id', (select id from game_chests where round_id = r.id and user_id = me.id and opened_at is null), 'wallet', _game_purse(me.id),
      'would', case when p.counted and (select hidden from game_stats where user_id = me.id) then _game_place(me.id, null) end,
      'mats', case when r.kind = 'solo' and not p.quit then _game_mats(r, me.id) else '[]' end);
  end if;
  return out;
end $$;

-- ---------- Funções que o app chama ----------
-- Só os convites, para o "desafiou você" aparecer em poucos segundos sem repetir o ping inteiro.
create or replace function public.game_calls() returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _me();
begin return _game_ping(me.id); end $$;
-- Tentativas que ainda restam hoje no Desafio Mestre.
create or replace function public._game_master_left(p_user uuid) returns int language sql stable security definer set search_path = public as $$
  select greatest(_game_n('master', 'day') - count(*), 0)::int from game_rounds where owner_id = p_user and level = 'mestre' and created_at >= _game_day0()
$$;
create or replace function public.game_home() returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _me(); wk date; lg int; hid boolean;
begin
  perform _need_terms(me);
  perform _game_sweep(me.id); perform _game_settle();
  wk := _game_week(); lg := coalesce((select league from game_stats where user_id = me.id), 0); hid := coalesce((select hidden from game_stats where user_id = me.id), false);
  return jsonb_build_object('me', _game_stats(me.id),
    -- plan: a rodada que cada nível vai dar agora a esta pessoa (_game_plan)
    'themes', (select coalesce(jsonb_agg(jsonb_build_object('k', k, 'name', _game_theme_name(k, ''), 'n', n, 'lv', a, 'plan', (select jsonb_object_agg(l, _game_plan(k, l, r, a)) from unnest(array['','facil','media','dificil']) l)) order by o, k), '[]') from (
      select t.k, t.o, count(*) n, jsonb_build_object('facil', count(*) filter (where q.level = 'facil'), 'media', count(*) filter (where q.level = 'media'), 'dificil', count(*) filter (where q.level = 'dificil')) a,
        jsonb_build_object('facil', count(f.id) filter (where q.level = 'facil'), 'media', count(f.id) filter (where q.level = 'media'), 'dificil', count(f.id) filter (where q.level = 'dificil')) r
      from game_questions q left join _game_rested(array[me.id]) f(id) on f.id = q.id cross join lateral (values ('', 0), ('fase:' || _game_fase(q.sem), 1), (case when q.topic = '' then 'Variadas' else q.topic end, case when q.topic = '' then 3 else 2 end)) t(k, o)
      where q.active and t.k is not null group by t.k, t.o) x where n >= _game_n('size_min')),
    'wallet', _game_purse(me.id), 'shop', _game_shop(),
    'hidden', hid, 'would', case when hid then _game_place(me.id, null) end, -- só a própria pessoa recebe
    'master', jsonb_build_object('level', _game_n('master', 'level'), 'left', _game_master_left(me.id)),
    'solo', (select jsonb_build_object('id', g.id, 'master', g.level = 'mestre', 'pos', p.pos, 'n', g.n, 'theme_name', _game_theme_name(g.theme, g.level)) from game_rounds g join game_players p on p.round_id = g.id where p.user_id = me.id and g.kind = 'solo' and g.status = 'live' order by g.id desc limit 1),
    'open', (select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'theme_name', _game_theme_name(g.theme, g.level), 'owner', g.owner_id = me.id, 'rematch', g.rematch_of is not null, 'started', p.starts_at is not null, 'done', p.done_at is not null, 'quit', p.quit, 'left', greatest(g.expires_at - _now(), 0), 'rival', _game_rival(g, me)) order by (p.starts_at is null and g.owner_id <> me.id) desc, g.id desc), '[]')
      from game_rounds g join game_players p on p.round_id = g.id join game_players o on o.round_id = g.id and o.user_id <> me.id join profiles u on u.id = o.user_id and not u.banned where p.user_id = me.id and g.kind = 'duel' and g.status in ('wait','live')),
    'past', (select coalesce(jsonb_agg(x.j order by x.id desc), '[]') from (select g.id, jsonb_build_object('id', g.id, 'result', p.result, 'points', p.points, 'at', g.ended_at, 'theme_name', _game_theme_name(g.theme, g.level), 'rival', _game_rival(g, me)) j
      from game_rounds g join game_players p on p.round_id = g.id where p.user_id = me.id and g.kind = 'duel' and g.status = 'done' order by g.id desc limit 5) x),
    'week_left', (extract(epoch from ((wk + 7)::timestamp at time zone 'America/Sao_Paulo')) * 1000)::bigint - _now(),
    'rank', _game_rank(me, wk, null), 'rank_lg', _game_rank(me, wk, lg));
end $$;
-- Coroa de Mestre: 15 acertos ou mais num Desafio Mestre terminado naquela semana. Rodada comprada não vale, como no ranking.
create or replace function public._game_crown(p_user uuid, wk date) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from game_players p join game_rounds g on g.id = p.round_id where p.user_id = p_user and g.level = 'mestre' and g.paid <> 'bought' and not p.quit and p.hits >= _game_n('master', 'crown')
    and p.done_at >= extract(epoch from (wk::timestamp at time zone 'America/Sao_Paulo')) * 1000 and p.done_at < extract(epoch from ((wk + 7)::timestamp at time zone 'America/Sao_Paulo')) * 1000)
$$;
create or replace function public._game_rank(me public.profiles, wk date, lg int) returns jsonb language sql stable security definer set search_path = public as $$
  with r as (select w.user_id, w.xp, coalesce(s.league, 0) league, _game_level(s.xp) lv, row_number() over (order by w.xp desc, w.at, w.user_id) k, count(*) over () c
    from game_weeks w join profiles p on p.id = w.user_id and not p.banned left join game_stats s on s.user_id = w.user_id where w.week = wk and w.xp > 0 and not coalesce(s.hidden, false) and (lg is null or coalesce(s.league, 0) = lg))
  select coalesce(jsonb_agg(jsonb_build_object('pos', r.k, 'of', r.c, 'xp', r.xp, 'league', r.league, 'level', r.lv, 'me', r.user_id = me.id, 'crown', _game_crown(r.user_id, wk), 'user', jsonb_build_object('id', p.id, 'name', p.name, 'avatar', p.avatar_url, 'faculty', p.faculty)) order by r.k), '[]')
  from r join profiles p on p.id = r.user_id where r.k <= 20 or r.user_id = me.id
$$;

create or replace function public._game_lv(p text) returns text language sql immutable as
$$ select case when p in ('facil','media','dificil') then p else '' end $$;
create or replace function public._game_new(p_kind text, p_theme text, p_level text, me public.profiles, p_other uuid, p_rematch bigint) returns bigint language plpgsql security definer set search_path = public as $$
declare v_id bigint; v_us uuid[] := case when p_other is null then array[me.id] else array[me.id, p_other] end; t bigint := _now();
  v_qs jsonb := case when p_level = 'mestre' then _game_pick_master(me.id) else _game_pick(p_theme, p_level, v_us) end;
begin
  insert into game_rounds(kind, theme, level, qs, n, status, owner_id, pair, rematch_of, repeats, created_at, expires_at)
  values (p_kind, p_theme, p_level, v_qs, jsonb_array_length(v_qs), case when p_kind = 'solo' then 'live' else 'wait' end, me.id,
    case when p_other is not null then least(me.id, p_other) || '|' || greatest(me.id, p_other) end, p_rematch,
    exists (select 1 from jsonb_array_elements(v_qs) x join game_seen s on s.qid = x->>'id' and s.user_id = any(v_us) and s.at > t - _game_rest_ms()), t, t + 48 * 3600000::bigint) returning id into v_id;
  insert into game_players(round_id, user_id, seen_at) values (v_id, me.id, t);
  if p_other is not null then insert into game_players(round_id, user_id) values (v_id, p_other); end if;
  return v_id;
end $$;
create or replace function public._game_solo(me public.profiles, p_theme text, p_level text) returns jsonb language plpgsql security definer set search_path = public as $$
declare x record; v_id bigint;
begin
  perform _need_terms(me); perform pg_advisory_xact_lock(7313, hashtext(me.id::text)); -- dois toques não abrem duas rodadas
  select g.id into v_id from game_rounds g where g.owner_id = me.id and g.kind = 'solo' and g.status = 'live' and g.theme = p_theme and g.level = p_level and g.created_at > _now() - 3000 order by g.id desc limit 1;
  if v_id is null then
    perform _game_limit(me.id);
    if p_level = 'mestre' then
      if _game_level(coalesce((select xp from game_stats where user_id = me.id), 0)) < _game_n('master', 'level') then perform _fail('O Desafio Mestre abre no nível ' || _game_n('master', 'level') || '.'); end if;
      if _game_master_left(me.id) < 1 then perform _fail('Você já usou as ' || _game_n('master', 'day') || ' tentativas de hoje. Amanhã tem mais.'); end if;
    end if;
    for x in select id from game_rounds where owner_id = me.id and kind = 'solo' and status = 'live' for update loop perform _game_finish(x.id, me.id, true); end loop;
    v_id := _game_new('solo', p_theme, p_level, me, null, null);
    update game_rounds set paid = _game_pay(me.id) where id = v_id;
    if p_level = 'mestre' then -- usa a vida extra guardada
      update game_wallets set lives = lives - 1 where user_id = me.id and lives > 0;
      if found then update game_rounds set lives = _game_n('master', 'miss') + 1 where id = v_id; end if;
    end if;
    update game_players set starts_at = _now() + 3500, limit_at = _now() + (select greatest(1800000, n * 90000) from game_rounds where id = v_id) where round_id = v_id;
  end if;
  return _game_state(v_id, me);
end $$;
create or replace function public.game_solo(p_theme text default '', p_level text default '') returns jsonb language plpgsql security definer set search_path = public as $$
begin return _game_solo(_me(), coalesce(p_theme, ''), _game_lv(p_level)); end $$;
create or replace function public.game_master() returns jsonb language plpgsql security definer set search_path = public as $$
begin return _game_solo(_me(), '', 'mestre'); end $$;

create or replace function public._game_challenge(me public.profiles, p_user uuid, p_theme text, p_level text, p_rematch bigint) returns bigint language plpgsql security definer set search_path = public as $$
declare o profiles; v_id bigint; t bigint := _now(); v_pair text := least(me.id, p_user) || '|' || greatest(me.id, p_user);
begin
  select * into o from profiles where id = p_user;
  if o.id is null or o.banned or o.accepted_terms_at is null then perform _fail('Este estudante não pode ser desafiado agora.'); end if;
  if o.id = me.id then perform _fail('Escolha outra pessoa para o duelo.'); end if;
  perform pg_advisory_xact_lock(7313, hashtext(v_pair));
  select id into v_id from game_rounds where pair = v_pair and status in ('wait','live');
  if v_id is not null then perform _game_check(v_id); select id into v_id from game_rounds where pair = v_pair and status in ('wait','live'); end if;
  if v_id is not null then return v_id; end if; -- já existe um duelo aberto entre os dois: abre esse
  perform _game_limit(me.id); perform pg_advisory_xact_lock(7314, hashtext(me.id::text));
  if (select count(*) from game_rounds where owner_id = me.id and kind = 'duel' and status in ('wait','live') and (expires_at > t or exists (select 1 from game_players p where p.round_id = id and p.done_at is null and p.limit_at > t))) >= _game_n('fichas', 'open') then
    perform _fail('Você já tem ' || _game_n('fichas', 'open') || ' duelos abertos. Espere um terminar ou cancele um.'); end if;
  if (select count(*) from game_rounds where pair = v_pair and owner_id = me.id and status in ('declined','cancelled','expired') and created_at > t - 86400000) >= 3 then
    perform _fail('Você já chamou esta pessoa várias vezes hoje. Tente de novo amanhã.'); end if;
  if p_rematch is null and (select count(*) from game_rounds where owner_id = me.id and kind = 'duel' and rematch_of is null and created_at > t - 86400000) >= 30 then
    perform _fail('Você já fez 30 desafios hoje. Tente de novo amanhã.'); end if;
  v_id := _game_new('duel', coalesce(p_theme, ''), _game_lv(p_level), me, o.id, p_rematch);
  perform _game_wallet(me.id); update game_wallets set fichas = fichas - 1 where user_id = me.id and fichas > 0;
  if not found then perform _fail('Você está sem fichas de desafio. Termine uma rodada para ganhar outra.'); end if;
  update game_rounds set paid = 'ficha' where id = v_id;
  perform _game_notify(o.id, v_id);
  return v_id;
end $$;
create or replace function public.game_challenge(p_user uuid, p_theme text default '', p_level text default '') returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _me();
begin
  perform _need_terms(me);
  return _game_state(_game_challenge(me, p_user, p_theme, p_level, null), me);
end $$;

-- Prazo de um duelo ao vivo: o tempo de cada pergunta mais 25 s para ler a explicação e seguir.
create or replace function public._game_span(r public.game_rounds) returns bigint language sql stable security definer set search_path = public as $$
  select coalesce(sum(_game_secs(g) * 1000 + 25000), 0)::bigint from jsonb_array_elements(r.qs) x join game_questions g on g.id = x->>'id'
$$;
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
    if _game_blocked(r, me.id) then perform _game_limit(me.id); end if;
    select * into b from game_players where round_id = r.id and user_id <> me.id;
    v := t + 4500;
    if b.starts_at > t + 1500 then v := b.starts_at; end if;
    -- Jogando ao mesmo tempo o prazo é curto, para ninguém esperar demais; sozinho, meia hora.
    update game_players set starts_at = v, limit_at = v + case when b.starts_at is not null and b.done_at is null then _game_span(r) else greatest(1800000, r.n * 90000) end, seen_at = t where round_id = r.id and user_id = me.id;
    update game_players set limit_at = least(limit_at, v + _game_span(r)) where round_id = r.id and user_id = b.user_id and starts_at is not null and done_at is null;
    if r.owner_id <> me.id and b.starts_at is null and b.seen_at > t - 7000 and not _game_blocked(r, b.user_id) then
      update game_players set starts_at = v, limit_at = v + _game_span(r) where round_id = r.id;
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
  if r.kind <> 'duel' or (a.starts_at is not null and not (r.owner_id = me.id and a.done_at is not null)) then perform _fail('A partida já começou.'); end if;
  if r.owner_id = me.id and b.starts_at is not null then perform _fail('A outra pessoa já aceitou. Jogue a sua parte.'); end if;
  update game_rounds set status = case when r.owner_id = me.id then 'cancelled' else 'declined' end, ended_at = _now() where id = r.id;
  if b.starts_at is not null and b.done_at is null then perform _game_finish(r.id, b.user_id, false); end if;
  if a.done_at is null then perform _game_back(r.id); end if; -- quem já jogou a sua parte e desiste gasta a ficha
  update notices set seen = true where user_id in (me.id, b.user_id) and kind = 'duel' and ref = r.id;
  if r.owner_id <> me.id then perform _game_notify(b.user_id, r.id); end if;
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
  v_id := _game_challenge(me, o, r.theme, r.level, case when x.id is null then r.id end);
  if (select owner_id from game_rounds where id = v_id) <> me.id then return game_go(v_id); end if;
  return _game_state(v_id, me);
end $$;

-- Pergunta que passou do tempo dela (mais 1,5 s de folga para a internet) vira erro. Com a rodada travada.
create or replace function public._game_late(p_round bigint, p_user uuid) returns void language plpgsql security definer set search_path = public as $$
declare p game_players; r game_rounds;
begin
  select * into p from game_players where round_id = p_round and user_id = p_user;
  if p.done_at is null and p.asked_at is not null and _now() - p.asked_at > coalesce(p.total_ms, 20000) + 1500 then
    select * into r from game_rounds where id = p_round; perform _game_put(r, p, null);
  end if;
end $$;
-- Grava a resposta e soma os pontos; na última, termina a partida.
create or replace function public._game_put(r public.game_rounds, p public.game_players, p_opt int) returns void language plpgsql security definer set search_path = public as $$
declare v_tot int := coalesce(p.total_ms, 20000); v_ms int := least(greatest(_now() - p.asked_at, 0), v_tot); v_ok boolean := false; v_c int := 0; v_pts int := 0; v_q jsonb := r.qs->p.pos; q game_questions;
begin
  select * into q from game_questions where id = v_q->>'id';
  if p_opt is not null then
    if p_opt not between 0 and jsonb_array_length(v_q->'ord') - 1 then perform _fail('Alternativa inválida.'); end if;
    v_ok := (v_q->'ord'->>p_opt)::int = q.answer;
  end if;
  if v_ok then v_c := p.combo + 1; v_pts := round((1000 - 500.0 * greatest(v_ms - 500, 0) / (v_tot - 500) + case when r.level = 'mestre' then 0 else least(v_c - 1, 5) * 100 end) * _game_mult(q.level) * coalesce(_game_streak(r.level, v_c), 1)); end if; -- meio segundo de folga para a internet
  -- Conta só a primeira vez da pessoa com esta pergunta (nem no jogo, nem votando na Comunidade), sem alunos de teste nem quem largou a tela.
  if not (p_opt is null and (p.away > case when r.level = 'mestre' then 0 else 1 end or _now() - p.asked_at > v_tot + 10000)) and not exists (select 1 from game_answers where user_id = p.user_id and qid = q.id)
    and not exists (select 1 from poll_votes v join posts x on x.id = v.post_id where v.user_id = p.user_id and x.quiz_ref = q.id)
    and not exists (select 1 from game_tips where user_id = p.user_id and qid = q.id) and not exists (select 1 from auth.users where id = p.user_id and raw_app_meta_data ? 'demo') then
    insert into game_qstats values (q.id, 1, v_ok::int, v_ms) on conflict (qid) do update set tries = game_qstats.tries + 1, hits = game_qstats.hits + excluded.hits, ms = game_qstats.ms + excluded.ms;
  end if;
  insert into game_answers values (r.id, p.user_id, p.pos, v_q->>'id', p_opt, v_ok, v_ms, v_pts, v_c, _now());
  update game_players set pos = pos + 1, asked_at = null, points = points + v_pts, combo = v_c, best = greatest(best, v_c), hits = hits + v_ok::int where round_id = r.id and user_id = p.user_id;
  if p.pos + 1 >= r.n or _game_out(r, p.pos + 1 - p.hits - v_ok::int) then perform _game_finish(r.id, p.user_id, false); end if;
end $$;
-- Entrega a pergunta p_pos e liga o relógio dela. Chamar de novo devolve a mesma, com o tempo que sobrou.
create or replace function public.game_next(p_round bigint, p_pos int) returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _me(); r game_rounds;
begin
  r := _game_get(p_round, me); perform _game_check(r.id);
  select * into r from game_rounds where id = r.id for update;
  perform _game_late(r.id, me.id);
  update game_players set asked_at = _now(), total_ms = (select _game_secs(g) * 1000 from game_questions g where g.id = r.qs->p_pos->>'id')
    where round_id = r.id and user_id = me.id and done_at is null and asked_at is null and pos = p_pos and starts_at <= _now() + 300;
  if found then perform _game_mark(me.id, r.qs->p_pos->>'id'); end if; -- só a entregue conta como vista: sair no meio não gasta as outras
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
-- Saiu do app com a pergunta na tela: a primeira vez só avisa (pode ser uma ligação); da segunda em diante perde a pergunta.
-- No Desafio Mestre perde já na primeira, e a pergunta perdida custa uma vida.
-- p_seen é quantas saídas o app já conhecia: repetir o mesmo envio, por internet ruim, não conta duas vezes.
create or replace function public.game_away(p_round bigint, p_pos int, p_seen int default 0) returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _me(); r game_rounds; p game_players;
begin
  r := _game_get(p_round, me); select * into r from game_rounds where id = r.id for update;
  select * into p from game_players where round_id = r.id and user_id = me.id;
  if p.away = p_seen and p.done_at is null and (p.pos = p_pos and p.asked_at is not null or p.pos = p_pos + 1) then
    update game_players set away = away + 1 where round_id = r.id and user_id = me.id returning * into p;
    if (p.away > 1 or r.level = 'mestre') and p.pos = p_pos then perform _game_put(r, p, null); end if;
  end if;
  return _game_state(r.id, me) || jsonb_build_object('res', _game_res(r, me.id, p_pos));
end $$;
-- Saiu da tela (não da partida): deixa de contar como presente na hora, para não começar um duelo sem a pessoa e para o aviso chegar.
create or replace function public.game_leave(p_round bigint) returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _me();
begin
  update game_players set seen_at = least(seen_at, _now() - 20000) where round_id = p_round and user_id = me.id;
  return jsonb_build_object('ok', true);
end $$;
create or replace function public.game_quit(p_round bigint) returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _me(); r game_rounds;
begin
  r := _game_get(p_round, me); select * into r from game_rounds where id = r.id for update;
  if r.status = 'live' and exists (select 1 from game_players where round_id = r.id and user_id = me.id and starts_at is not null and done_at is null) then perform _game_finish(r.id, me.id, true); end if;
  return jsonb_build_object('ok', true);
end $$;

-- Abre um baú. O prêmio é decidido aqui e guardado: abrir de novo devolve o mesmo, sem somar outra vez.
create or replace function public.game_open(p_id bigint) returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _me(); w game_wallets; c game_chests; k text; v jsonb := '{}'; x float; y jsonb; v_xp int := 0; v_skin text;
begin
  insert into game_stats(user_id) values (me.id) on conflict do nothing; perform 1 from game_stats where user_id = me.id for update; -- placar antes da carteira
  w := _game_wallet(me.id);
  select * into c from game_chests where id = p_id and user_id = me.id for update;
  if c.id is null then perform _fail('Baú não encontrado.'); end if;
  if c.opened_at is null then
    if c.kind = 'goal' then k := 'meta'; v := jsonb_build_object('rounds', 1);
    else
      x := _game_rnd() * (select sum((e->>1)::numeric) from jsonb_array_elements(_game_cfg()->'prizes') e);
      for y in select e from jsonb_array_elements(_game_cfg()->'prizes') with ordinality t(e, i) order by i loop k := y->>0; x := x - (y->>1)::numeric; exit when x < 0; end loop;
      if k = 'tema' then select e into v_skin from jsonb_array_elements_text(_game_cfg()->'skins') e where e <> all(w.skins) order by random() limit 1; end if;
      v := case when v_skin is not null then jsonb_build_object('skin', v_skin) when k = 'vida' and w.lives < _game_n('chest', 'lives') then '{"lives": 1}' when k = 'ficha' then '{}' when k = 'rodada2' then '{"rounds": 2}' else '{"rounds": 1}' end;
    end if;
    if k in ('ficha','meta') then -- sem lugar para a ficha: vira XP
      if w.fichas < _game_n('fichas', 'max') then v := v || '{"fichas": 1}'; else v_xp := _game_n('chest', 'xp'); v := v || jsonb_build_object('xp', v_xp); end if;
    end if;
    perform _game_add(me.id, coalesce((v->>'rounds')::int, 0), coalesce((v->>'fichas')::int, 0));
    update game_wallets set lives = lives + coalesce((v->>'lives')::int, 0), skins = case when v_skin is null then skins else skins || v_skin end where user_id = me.id;
    if v_xp > 0 then update game_stats set xp = xp + v_xp where user_id = me.id; end if;
    update game_chests set opened_at = _now(), prize = v || jsonb_build_object('k', k) where id = c.id returning * into c;
  end if;
  return jsonb_build_object('kind', c.kind, 'prize', c.prize, 'wallet', _game_purse(me.id));
end $$;
-- Tema de cor das telas da partida, entre os ganhos ('' = o normal).
create or replace function public.game_skin(p_skin text) returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _me(); w game_wallets := _game_wallet(me.id);
begin
  if p_skin is null or (p_skin <> '' and p_skin <> all(w.skins)) then perform _fail('Você ainda não ganhou este tema.'); end if;
  update game_wallets set skin = p_skin where user_id = me.id;
  return _game_purse(me.id);
end $$;
-- Aparecer ou não no ranking. A semana continua somando, para quem volta não perder nada.
create or replace function public.game_visible(p_on boolean) returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _me();
begin
  perform _need_terms(me); perform _game_settle();
  insert into game_stats(user_id, hidden) values (me.id, not coalesce(p_on, true)) on conflict (user_id) do update set hidden = excluded.hidden;
  return jsonb_build_object('hidden', not coalesce(p_on, true));
end $$;

-- Perguntas em que o acerto real não combina com o nível, para revisar. Só no SQL do Supabase: o app não tem acesso.
create or replace view public.game_level_check with (security_invoker = on) as
  select q.id, q.subject, q.level, s.tries, round(s.hits::numeric / s.tries, 2) as rate, round(s.ms / 1000.0 / s.tries, 1) as secs,
    case when s.hits::numeric / s.tries < (_game_cfg()->'rate'->q.level->>0)::numeric then 'mais difícil que o nível' else 'mais fácil que o nível' end as note
  from game_qstats s join game_questions q on q.id = s.qid
  where s.tries >= _game_n('check_tries') and s.hits::numeric / s.tries not between (_game_cfg()->'rate'->q.level->>0)::numeric and (_game_cfg()->'rate'->q.level->>1)::numeric;
revoke all on public.game_level_check from anon, authenticated;

-- ---------- Sorteio para publicar na Comunidade ----------
-- Devolve a pergunta sorteada da pessoa, sem resposta nem explicação. Só olhar (p_from vazio) nunca sorteia nem gasta.
-- p_from = 'nova' (sem nenhuma na mão) ou o código da que está na tela pede outra; repetir o mesmo pedido não gasta de novo.
-- De graça: a primeira do dia e, depois de publicar, até 3 por dia. Fora isso, cada pedido gasta 1 das 3 trocas do dia.
-- Só fáceis e médias: as difíceis ficam para o jogo. A trocada também conta como vista.
create or replace function public.quiz_draw(p_theme text default '', p_level text default '', p_kind text default '', p_from text default '') returns jsonb language plpgsql security definer set search_path = public as $$
begin -- só para o app antigo guardado no celular: não há mais sorteio
  perform _me(); return jsonb_build_object('swaps', 0, 'free', false, 'item', null, 'bank', '[]'::jsonb);
end $$;
-- ---------- Dicas do Giro Vital ----------
create or replace function public._tip_json(d public.game_tips) returns jsonb language sql stable security definer set search_path = public as $$
  select case when d.qid like 'r:%' then
    (select jsonb_build_object('src', 'reval', 'exam', replace(h.exam, '-', '/'), 'a', h.title, 'd', h.body) from reval_hints h where 'r:' || h.exam || ':' || h.n = d.qid)
  else (select jsonb_build_object('id', d.qid, 'src', 'quiz', 'subject', q.subject, 'q', q.q, 'a', q.options->>q.answer, 'd', q.explain) from game_questions q where q.id = d.qid and q.active) end
$$;
-- Uma dica nova, no assunto do tema. De cada 3, 1 é do Revalida. No máximo 10 por dia: o banco não vira uma lista de respostas.
-- Vazio = acabaram as de hoje; a fase termina sem dica.
create or replace function public.tip_next(p_theme int) returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _me(); d game_tips; v text; n int; today int; busy text[]; pend text;
  sb text[] := case p_theme when 0 then array['Urgência e emergência','Cardiologia','Pneumologia','Neurologia'] when 1 then array['Semiologia','Farmacologia','Pediatria','Ginecologia e obstetrícia','Saúde pública']
    when 3 then array['Microbiologia','Bioquímica','Imunologia','Hematologia','Infectologia','Endocrinologia','Nefrologia'] else array[]::text[] end;
begin
  perform _need_terms(me);
  perform pg_advisory_xact_lock(hashtextextended('dica' || me.id, 0));
  select count(*), count(*) filter (where at >= _game_day0()) into n, today from game_tips where user_id = me.id;
  if today >= 10 then return '{}'; end if;
  -- Fora: prova do Revalida que a pessoa tem aberta e pergunta à espera no Plantão de Três (tabelas de outros arquivos, que podem não existir)
  if to_regclass('public.reval_runs') is not null then execute 'select array_agg(exam) from reval_runs where user_id = $1 and done_at is null' into busy using me.id; end if;
  if to_regclass('public.trinca_asks') is not null then execute 'select qid from trinca_asks where user_id = $1 and opt is null' into pend using me.id; end if;
  if n % 3 = 0 then
    select 'r:' || h.exam || ':' || h.n into v from reval_hints h where not exists (select 1 from game_tips t where t.user_id = me.id and t.qid = 'r:' || h.exam || ':' || h.n) and not (h.exam = any(coalesce(busy, '{}')))
      order by h.theme is distinct from p_theme, random() limit 1;
  end if;
  if v is null then -- a resposta de quiz aberto na Comunidade não sai aqui
    select g.id into v from game_questions g where g.active and g.kind = 'abcd' and g.img = '' and g.id is distinct from pend and length(g.q || (g.options->>g.answer) || g.explain) <= 260 -- cabe na tela junto com os botões
        and not exists (select 1 from game_tips t where t.user_id = me.id and t.qid = g.id)
        and not exists (select 1 from posts x where x.quiz_ref = g.id and not x.removed and _quiz_running(x))
        and not exists (select 1 from game_players p join game_rounds r on r.id = p.round_id where p.user_id = me.id and p.done_at is null and r.qs @> jsonb_build_array(jsonb_build_object('id', g.id))) -- nem a de partida em andamento
      order by exists (select 1 from game_seen s where s.user_id = me.id and s.qid = g.id), not (g.subject = any(sb)), g.level = 'dificil', random() limit 1;
  end if;
  if v is null then return '{}'; end if;
  insert into game_tips values (me.id, v, _now()) returning * into d;
  return coalesce(_tip_json(d), '{}');
end $$;
-- As que a pessoa já ganhou, da mais nova para a mais antiga, para revisar antes de jogar.
create or replace function public.tip_list() returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _me();
begin
  return jsonb_build_object('tips', coalesce((select jsonb_agg(x.j order by x.at desc) from (select t.at, j from game_tips t cross join lateral _tip_json(t) j where t.user_id = me.id and j is not null
    and not exists (select 1 from game_players p join game_rounds r on r.id = p.round_id where p.user_id = me.id and p.done_at is null and r.qs @> jsonb_build_array(jsonb_build_object('id', t.qid))) -- a de partida em andamento só volta depois dela
    order by t.at desc limit 60) x), '[]'));
end $$;
-- ---------- fim do jogo de quiz ----------

-- ---------------------------------------------------------------------
-- Envio que não se repete: se a internet cair depois de o servidor salvar, o app tenta de novo
-- com o mesmo código e recebe o que já foi salvo, em vez de criar outro.
-- ---------------------------------------------------------------------
create table if not exists public.sent_keys (
  user_id uuid not null references public.profiles(id) on delete cascade,
  key text not null check (length(key) between 8 and 64),
  kind text not null,
  ref bigint,
  created_at bigint not null,
  primary key (user_id, key)
);
alter table public.sent_keys enable row level security;
revoke all on public.sent_keys from anon, authenticated;

-- Duas tentativas ao mesmo tempo: a segunda espera a primeira no insert de sent_keys.
create or replace function public.send_once(p_key text, p_kind text, p jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _me(); s sent_keys; r jsonb; m messages; l listings;
begin
  if p_kind is null or p_kind not in ('post','comment','message','listing') then perform _fail('Envio inválido.'); end if;
  delete from sent_keys where user_id = me.id and created_at < _now() - 86400000::bigint;
  insert into sent_keys(user_id, key, kind, created_at) values (me.id, p_key, p_kind, _now()) on conflict do nothing;
  if not found then
    select * into s from sent_keys where user_id = me.id and key = p_key;
    if s.kind is distinct from p_kind then perform _fail('Envio inválido.'); end if;
    if p_kind = 'post' then return _post(_get_post(s.ref), me); end if;
    if p_kind = 'message' then select * into m from messages where id = s.ref; return _msg(m, me); end if;
    if p_kind = 'listing' then select * into l from listings where id = s.ref; return _listing(l, me, true); end if;
    return jsonb_build_object('ok', true);
  end if;
  r := case p_kind when 'post' then create_post(p) when 'listing' then shop_save(p)
    when 'comment' then add_comment((p->>'id')::bigint, p->>'text')
    else send_message((p->>'id')::bigint, p->>'text', nullif(p->'file', 'null'::jsonb)) end;
  update sent_keys set ref = (r->>'id')::bigint where user_id = me.id and key = p_key;
  return r;
end $$;

-- ---------------------------------------------------------------------
-- Permissões das funções: só as públicas (sem "_") ficam disponíveis ao app.
-- ---------------------------------------------------------------------
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' loop
    execute format('revoke all on function %s from public, anon', f.sig);
    if left(f.proname, 1) = '_' then execute format('revoke all on function %s from authenticated', f.sig);
    else execute format('grant execute on function %s to authenticated', f.sig); end if;
  end loop;
  if to_regprocedure('public.caso_preview()') is not null then grant execute on function public.caso_preview() to anon; end if; -- Caso do Dia: link aberto sem conta
end $$;
-- _visible é usada dentro de funções do próprio dono; nada mais precisa ser exposto.
-- A Edge Function "pagamento" usa a chave secreta (papel service_role) para chamar as funções _pay_*.
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public._pay_begin(bigint, uuid), public._pay_set_hash(bigint, text),
      public._pay_update(text, boolean, boolean, bigint, text, jsonb), public._pay_status(text, uuid), public._pay_open_hashes(bigint, uuid),
      public._pay_recheck_list(bigint, uuid, text) to service_role;
    grant execute on function public._push_config(text, text), public._push_take(), public._push_gone(bigint[]) to service_role; -- Edge Function "avisos"
  end if;
end $$;

-- ---------------------------------------------------------------------
-- Storage (fotos e arquivos)
--  posts:   público por link (nomes aleatórios, sem dados de quem enviou)
--  avatars: público
--  chat:    privado, só as duas pessoas da conversa (pasta = número da conversa)
--  shop:    privado, só o vendedor e quem teve o acesso liberado
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('posts', 'posts', true, 20971520, array['image/jpeg','image/png','image/webp','image/gif','application/pdf','application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation','application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','text/plain']),
  ('chat', 'chat', false, 20971520, null),
  ('shop', 'shop', false, 20971520, null),
  ('avatars', 'avatars', true, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
update storage.buckets set allowed_mime_types = (select allowed_mime_types from storage.buckets where id = 'posts') where id in ('chat', 'shop');
update storage.buckets set allowed_mime_types = allowed_mime_types || array['audio/mp4','audio/webm','audio/ogg'] where id = 'chat'; -- áudio gravado na conversa

drop policy if exists "m posts upload" on storage.objects;
create policy "m posts upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'posts' and name !~ '/');
drop policy if exists "m avatars upload" on storage.objects;
create policy "m avatars upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "m chat upload" on storage.objects;
create policy "m chat upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'chat' and public.is_participant((storage.foldername(name))[1]));
drop policy if exists "m chat read" on storage.objects;
create policy "m chat read" on storage.objects for select to authenticated
  using (bucket_id = 'chat' and public.is_participant((storage.foldername(name))[1]));
grant execute on function public.is_participant(text) to authenticated;

-- Loja: arquivo do material em bucket privado, em pasta de nome aleatório
-- (sem o código do vendedor, para não revelar anúncio anônimo).
drop policy if exists "m shop upload" on storage.objects;
create policy "m shop upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'shop' and name ~ '^[0-9a-f-]{36}/[^/]+$');
drop policy if exists "m shop read" on storage.objects;
create policy "m shop read" on storage.objects for select to authenticated
  using (bucket_id = 'shop' and public.shop_can_read(name));
grant execute on function public.shop_can_read(text) to authenticated;
