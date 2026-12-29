-- Provas do Revalida (Inep) e do Enare (Ebserh): dois pacotes pagos, vendidos separados, com prova cronometrada e treino.
-- Rode depois do schema.sql e do produtos.sql. Pode rodar de novo sem perder dados.
--  * As questões ficam só no banco: node supabase/gera-revalida.js <arquivo.json> escreve o SQL que as carrega.
--  * Só quem comprou (ou a administração) recebe questões. A certa só sai depois da resposta (treino) ou do fim (prova).
--  * Cada questão tem uma conversa dos alunos: só lê e escreve quem tem o pacote e já viu a resposta certa.
--  * Texto igual ao do caderno oficial: a licença dos sites do Inep e da Ebserh (CC BY-ND 3.0) pede a fonte e não deixa alterar.
-- Entram fora de venda. Com as questões carregadas e conferidas: update app_products set active = true where key = 'revalida'; (ou 'enare')
insert into public.app_products(key, title, description, price, active) values
  ('revalida', 'Provas do Revalida', 'Provas objetivas oficiais do Revalida, com simulado cronometrado e treino.', 1990, false),
  ('enare', 'Provas do Enare', 'Provas objetivas oficiais do Enare (residência médica, acesso direto), com simulado cronometrado e treino.', 990, false) on conflict (key) do nothing;

create table if not exists public.reval_exams (
  key text primary key check (key ~ '^([0-9]{4}-[12]|enare-[0-9]{4})$'),
  product text not null default 'revalida' references public.app_products(key), -- pacote que abre esta prova
  title text not null,
  minutes int not null default 300,
  cut numeric,                       -- nota de corte divulgada (vazio = não informada)
  source text not null,              -- caderno usado, para citar a fonte
  url text not null,
  active boolean not null default false
);
create table if not exists public.reval_questions (
  exam text not null references public.reval_exams(key) on delete cascade,
  n int not null check (n between 1 and 200),
  body jsonb not null,               -- [{"t": texto} ou {"img": imagem, "alt": descrição}], na ordem do caderno
  options jsonb not null,            -- 4 textos (5 no Enare)
  answer int check (answer between 0 and 4), -- vazio = anulada pela banca
  primary key (exam, n)
);
-- Trava as tabelas na mesma ordem dos alunos (runs primeiro), para não brigar com quem está respondendo. Rode o arquivo inteiro de uma vez.
do $$ begin
  if to_regclass('public.reval_runs') is not null then
    set local lock_timeout = '8s';
    lock table public.reval_runs, public.reval_exams, public.reval_questions in access exclusive mode;
  end if;
end $$;
-- Banco criado antes do Enare: ganha o pacote de cada prova, a chave nova e a quinta alternativa.
alter table public.reval_exams add column if not exists product text not null default 'revalida' references public.app_products(key);
alter table public.reval_exams drop constraint if exists reval_exams_key_check, add constraint reval_exams_key_check check (key ~ '^([0-9]{4}-[12]|enare-[0-9]{4})$');
alter table public.reval_questions drop constraint if exists reval_questions_answer_check, add constraint reval_questions_answer_check check (answer between 0 and 4);
create table if not exists public.reval_runs (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  exam text not null references public.reval_exams(key),
  mode text not null check (mode in ('prova','treino')),
  answers jsonb not null default '{}', -- {"12": 3}
  hits int,
  valid int,
  started_at bigint not null,
  ends_at bigint,                    -- só na prova
  done_at bigint
);
create unique index if not exists reval_runs_open on public.reval_runs(user_id, exam, mode) where done_at is null;
create index if not exists reval_runs_user on public.reval_runs(user_id, id desc);
-- Conversa de cada questão. Sem ligação com reval_questions, para recarregar uma prova nunca apagar comentários.
create table if not exists public.reval_comments (
  id bigint generated always as identity primary key,
  exam text not null references public.reval_exams(key),
  n int not null,
  user_id uuid not null references public.profiles(id) on delete cascade,
  text text not null,
  key text not null,                 -- código do envio: tentar de novo depois de uma queda da internet não repete
  removed boolean not null default false,
  created_at bigint not null,
  unique (user_id, key)
);
create index if not exists reval_comments_q on public.reval_comments(exam, n, id) where not removed;
do $$
declare t text;
begin
  foreach t in array array['reval_exams','reval_questions','reval_runs','reval_comments'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;

create or replace function public._reval_open(me public.profiles, p_product text) returns boolean language sql stable security definer set search_path = public as
$$ select me.role = 'admin' or _owns(me.id, p_product) $$; -- a administração confere as questões sem comprar
-- Para tudo se a pessoa não tem o pacote desta prova. Um pacote não abre o outro.
create or replace function public._reval_need(me public.profiles, p_exam text) returns void language plpgsql stable security definer set search_path = public as $$
declare d app_products;
begin
  select p.* into d from reval_exams e join app_products p on p.key = e.product where e.key = p_exam;
  if d.key is null then perform _fail('Prova não encontrada.'); end if;
  if not _reval_open(me, d.key) then perform _fail('As ' || replace(d.title, 'Provas', 'provas') || ' abrem depois da compra.'); end if;
end $$;
create or replace function public._reval_count(p_exam text, p_answers jsonb) returns int language sql stable security definer set search_path = public as
$$ select count(*)::int from reval_questions q where q.exam = p_exam and q.answer = (p_answers->>q.n::text)::int $$;

-- Fecha a prova. Questão anulada não conta nem como certa nem como válida.
create or replace function public._reval_close(p_run bigint) returns public.reval_runs language sql security definer set search_path = public as $$
  update reval_runs r set hits = _reval_count(r.exam, r.answers), valid = (select count(*) from reval_questions q where q.exam = r.exam and q.answer is not null),
    done_at = least(_now(), coalesce(r.ends_at, _now())) where r.id = p_run and r.done_at is null returning r.*
$$;
-- Prova da própria pessoa, travada, já fechada se o tempo acabou.
create or replace function public._reval_run(p_run bigint, me public.profiles) returns public.reval_runs language plpgsql security definer set search_path = public as $$
declare r reval_runs;
begin
  select * into r from reval_runs where id = p_run and user_id = me.id for update;
  if r.id is null then perform _fail('Prova não encontrada.'); end if;
  perform _reval_need(me, r.exam);
  if r.done_at is null and r.ends_at <= _now() then r := _reval_close(r.id); end if;
  return r;
end $$;

create or replace function public._reval_talk(p_exam text, p_n int) returns int language sql stable security definer set search_path = public as
$$ select count(*)::int from reval_comments where exam = p_exam and n = p_n and not removed $$;
-- A certa já apareceu para a pessoa? A conversa entrega a resposta, então abre junto com ela.
create or replace function public._reval_shown(r public.reval_runs, p_n int) returns boolean language sql immutable as
$$ select r.done_at is not null or (r.mode = 'treino' and r.answers ? p_n::text) $$;

create or replace function public.reval_home(p_product text) returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _me(); d app_products; x bigint;
begin
  select * into d from app_products where key = p_product and key in ('revalida', 'enare');
  if d.key is null then perform _fail('Pacote não encontrado.'); end if;
  for x in select id from reval_runs where user_id = me.id and done_at is null and ends_at <= _now() for update loop perform _reval_close(x); end loop;
  return jsonb_build_object('open', _reval_open(me, d.key), 'price', d.price, 'selling', d.active and _app_sales_on(),
    'exams', coalesce((select jsonb_agg(jsonb_build_object('key', e.key, 'title', e.title, 'minutes', e.minutes, 'cut', e.cut, 'url', e.url,
      'n', (select count(*) from reval_questions q where q.exam = e.key),
      'runs', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'mode', r.mode, 'answered', (select count(*) from jsonb_object_keys(r.answers)), 'left', r.ends_at - _now()) order by r.id) from reval_runs r where r.user_id = me.id and r.exam = e.key and r.done_at is null), '[]'),
      'last', (select jsonb_build_object('id', r.id, 'hits', r.hits, 'valid', r.valid) from reval_runs r where r.user_id = me.id and r.exam = e.key and r.mode = 'prova' and r.done_at is not null order by r.id desc limit 1),
      'best', (select max(r.hits) from reval_runs r where r.user_id = me.id and r.exam = e.key and r.mode = 'prova' and r.done_at is not null)) order by e.key desc)
      from reval_exams e where e.active and e.product = d.key), '[]'));
end $$;
-- Sem o nome do pacote é o Revalida, como nas versões do app de antes do Enare.
create or replace function public.reval_home() returns jsonb language sql security definer set search_path = public as $$ select reval_home('revalida') $$;

create or replace function public.reval_start(p_exam text, p_mode text) returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _me(); e reval_exams; r reval_runs;
begin
  perform _reval_need(me, p_exam);
  if p_mode is null or p_mode not in ('prova','treino') then perform _fail('Escolha prova ou treino.'); end if;
  select * into e from reval_exams where key = p_exam and active;
  if e.key is null then perform _fail('Prova não encontrada.'); end if;
  for r in select * from reval_runs where user_id = me.id and exam = e.key and mode = p_mode and done_at is null and ends_at <= _now() loop perform _reval_close(r.id); end loop;
  insert into reval_runs(user_id, exam, mode, started_at, ends_at) values (me.id, e.key, p_mode, _now(), case when p_mode = 'prova' then _now() + e.minutes * 60000::bigint end)
    on conflict (user_id, exam, mode) where done_at is null do nothing;
  select * into r from reval_runs where user_id = me.id and exam = e.key and mode = p_mode and done_at is null;
  return jsonb_build_object('id', r.id);
end $$;

create or replace function public.reval_get(p_run bigint) returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _me(); r reval_runs := _reval_run(p_run, me); e reval_exams;
begin
  select * into e from reval_exams where key = r.exam;
  return jsonb_build_object('id', r.id, 'mode', r.mode, 'exam', r.exam, 'title', e.title, 'source', e.source, 'url', e.url, 'cut', e.cut, 'answers', r.answers, 'done', r.done_at is not null,
    'hits', r.hits, 'valid', r.valid, 'left', case when r.done_at is null then r.ends_at - _now() end, 'took', r.done_at - r.started_at,
    'questions', (select jsonb_agg(jsonb_build_object('n', q.n, 'body', q.body, 'options', q.options)
      || case when _reval_shown(r, q.n) then jsonb_build_object('right', q.answer, 'talk', _reval_talk(q.exam, q.n)) else '{}' end order by q.n) from reval_questions q where q.exam = r.exam));
end $$;

create or replace function public.reval_answer(p_run bigint, p_n int, p_opt int) returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _me(); r reval_runs := _reval_run(p_run, me); q reval_questions;
begin
  if r.done_at is not null then return jsonb_build_object('done', true); end if;
  select * into q from reval_questions where exam = r.exam and n = p_n;
  if q.n is null or p_opt is null or p_opt not between 0 and jsonb_array_length(q.options) - 1 then perform _fail('Resposta inválida.'); end if;
  if r.mode = 'treino' and r.answers ? p_n::text then return jsonb_build_object('opt', (r.answers->>p_n::text)::int, 'right', q.answer, 'talk', _reval_talk(q.exam, q.n)); end if; -- no treino vale a primeira
  update reval_runs set answers = answers || jsonb_build_object(p_n::text, p_opt) where id = r.id;
  return jsonb_build_object('opt', p_opt) || case when r.mode = 'treino' then jsonb_build_object('right', q.answer, 'talk', _reval_talk(q.exam, q.n)) else '{}' end;
end $$;

create or replace function public.reval_finish(p_run bigint) returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _me(); r reval_runs := _reval_run(p_run, me);
begin
  if r.done_at is null then perform _reval_close(r.id); end if;
  return reval_get(p_run);
end $$;

-- Conversa da questão, aberta a partir da própria prova ou treino.
create or replace function public._reval_talk_exam(p_run bigint, p_n int, me public.profiles) returns text language plpgsql security definer set search_path = public as $$
declare r reval_runs := _reval_run(p_run, me);
begin
  if not exists (select 1 from reval_questions where exam = r.exam and n = p_n) then perform _fail('Questão não encontrada.'); end if;
  if not _reval_shown(r, p_n) then perform _fail(case when r.mode = 'prova' then 'Os comentários abrem quando você entregar a prova.' else 'Responda a questão para ver os comentários.' end); end if;
  return r.exam;
end $$;

create or replace function public.reval_comments(p_run bigint, p_n int) returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _me(); e text := _reval_talk_exam(p_run, p_n, me);
begin
  return coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'text', c.text, 'created_at', c.created_at, 'mine', c.user_id = me.id, 'author', _user(u, me)) order by c.id)
    from reval_comments c join profiles u on u.id = c.user_id where c.exam = e and c.n = p_n and not c.removed), '[]');
end $$;

create or replace function public.reval_comment(p_run bigint, p_n int, p_text text, p_key text) returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _me(); e text := _reval_talk_exam(p_run, p_n, me); t text := _clip(p_text, 1000, 'O comentário');
begin
  perform _need_terms(me);
  if t !~ '[^[:space:]\u200b-\u200f\ufeff]' then perform _fail('Escreva o comentário.'); end if;
  if coalesce(length(p_key), 0) not between 1 and 64 then perform _fail('Envio inválido.'); end if;
  insert into reval_comments(exam, n, user_id, text, key, created_at) values (e, p_n, me.id, t, p_key, _now()) on conflict (user_id, key) do nothing;
  return jsonb_build_object('ok', true);
end $$;

-- Quem escreveu ou a moderação apaga. O texto continua guardado, como nos outros comentários.
create or replace function public.reval_comment_delete(p_id bigint) returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _me(); c reval_comments;
begin
  select * into c from reval_comments where id = p_id;
  if c.id is null or (c.user_id <> me.id and not _is_mod(me)) then perform _fail('Comentário não encontrado.'); end if;
  if not c.removed then
    update reval_comments set removed = true where id = c.id;
    if c.user_id <> me.id then perform _log(me.id, 'remove_reval_comment', c.id::text); end if;
  end if;
  return jsonb_build_object('ok', true);
end $$;

do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and (p.proname like 'reval\_%' or p.proname like '\_reval\_%') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    if left(f.proname, 1) <> '_' then execute format('grant execute on function %s to authenticated', f.sig); end if;
  end loop;
end $$;
