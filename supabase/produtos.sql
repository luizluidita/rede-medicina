-- Produtos do próprio app, pagos pelo Mercado Pago (não passam pela loja dos alunos nem pela carteira do vendedor).
-- Rode depois do schema.sql. Pode rodar de novo sem perder dados.
--  * app_products: o que está à venda. once = true: compra única, o acesso fica para sempre.
--  * app_sales: uma linha por tentativa de pagamento. Só vale a que está com status 'paid'.
--  * Quem quiser reagir a uma venda (dar rodadas, por exemplo) conta as linhas 'paid' ou põe um gatilho em app_sales.
--  * As funções _sale_* são chamadas só pela função "pagamento" do Supabase, como as _pay_*.
create table if not exists public.app_products (
  key text primary key check (key ~ '^[a-z][a-z0-9_]{1,30}$'),
  title text not null,
  description text not null default '',
  price bigint not null check (price > 0), -- em centavos de real
  once boolean not null default true,
  active boolean not null default true
);
create table if not exists public.app_sales (
  id bigint generated always as identity primary key,
  user_id uuid references public.profiles(id) on delete set null,
  product text not null references public.app_products(key),
  amount bigint not null,
  hash text unique,                  -- nosso código, enviado ao Mercado Pago como external_reference
  status text not null default 'created' check (status in ('created','waiting','paid','cancelled','reversed','duplicate')),
  method text not null default '',
  mp_id text,
  refunded_ids text[] not null default '{}',
  raw jsonb,
  created_at bigint not null,
  paid_at bigint,
  updated_at bigint
);
create index if not exists app_sales_user on public.app_sales(user_id, product, id);
do $$
declare t text;
begin
  foreach t in array array['app_products','app_sales'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;

-- A pessoa tem este produto?
create or replace function public._owns(p_user uuid, p_product text) returns boolean language sql stable security definer set search_path = public as
$$ select exists(select 1 from app_sales where user_id = p_user and product = p_product and status = 'paid') $$;

-- A venda destes produtos tem chave própria: pode ficar ligada com a loja dos alunos ainda no pagamento pelo chat.
create or replace function public._app_sales_on() returns boolean language sql stable security definer set search_path = public as
$$ select _pay_online() or coalesce((select value from settings where key = 'app_sales'), '') = 'on' $$;

create or replace function public._sale_begin(p_product text, p_buyer uuid) returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles; d app_products; s app_sales;
begin
  if not _app_sales_on() then perform _fail('A compra pelo app ainda não está ligada.'); end if;
  select * into me from profiles where id = p_buyer for no key update; -- dois toques em Comprar: um espera o outro
  if me.id is null then raise exception 'Entre na sua conta para continuar.' using errcode = '28000'; end if;
  if me.banned then raise exception 'Esta conta foi suspensa pela administração.' using errcode = '28000'; end if;
  perform _need_terms(me);
  select * into d from app_products where key = p_product and active;
  if d.key is null then perform _fail('Este produto não está à venda agora.'); end if;
  if d.once and _owns(me.id, d.key) then perform _fail('Você já comprou. É só abrir e usar.'); end if;
  update app_sales set status = 'cancelled', updated_at = _now() where user_id = me.id and product = d.key and status = 'created';
  insert into app_sales(user_id, product, amount, created_at) values (me.id, d.key, d.price, _now()) returning * into s;
  return jsonb_build_object('payment_id', s.id, 'amount', s.amount, 'product', d.key, 'title', d.title, 'description', left(d.description, 200), 'buyer_name', me.name, 'buyer_email', me.email);
end $$;

create or replace function public._sale_set_hash(p_payment bigint, p_hash text) returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if coalesce(p_hash, '') !~ '^p[0-9]+-[0-9a-f]{24}$' then perform _fail('Código de pagamento inválido.'); end if;
  update app_sales set hash = p_hash, status = case when status = 'created' then 'waiting' else status end, updated_at = _now() where id = p_payment and hash is null;
  if not found then perform _fail('Pagamento não encontrado.'); end if;
  return jsonb_build_object('ok', true);
end $$;

-- Situação vinda do Mercado Pago. Pode chegar repetida e fora de ordem: segue as mesmas regras de _pay_update.
create or replace function public._sale_update(p_hash text, p_paid boolean, p_cancelled boolean, p_amount bigint, p_method text, p_raw jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare s app_sales; d app_products; other app_sales; mid text := nullif(p_raw->>'mp_id', ''); won boolean := coalesce((p_raw->>'won')::boolean, false); st text;
begin
  select * into s from app_sales where hash = p_hash;
  if s.id is null then
    perform _pay_issue(p_hash, 'unknown', p_amount, mid, p_raw);
    return jsonb_build_object('ok', false, 'reason', 'unknown');
  end if;
  perform 1 from profiles where id = s.user_id for no key update; -- mesma ordem de trava de _sale_begin
  select * into s from app_sales where id = s.id for update;
  select * into d from app_products where key = s.product;
  update app_sales set refunded_ids = array(
      select x from (select unnest(refunded_ids) x union select jsonb_array_elements_text(coalesce(p_raw->'refunded_ids', '[]'))) t
      where not (won and x = mid) order by x) where id = s.id returning * into s;
  if coalesce((p_raw->>'extra')::bigint, 0) > 0 then perform _pay_issue(p_hash, 'twice', (p_raw->>'extra')::bigint, p_raw->>'extra_ids', p_raw); end if;
  if s.status = 'paid' and coalesce((p_raw->>'partial')::bigint, 0) > 0 then perform _pay_issue(p_hash, 'partial', (p_raw->>'partial')::bigint, p_raw->>'partial_ids', p_raw); end if;
  if coalesce((p_raw->>'dispute')::bigint, 0) > 0 then perform _pay_issue(p_hash, 'dispute', (p_raw->>'dispute')::bigint, p_raw->>'dispute_ids', p_raw);
  elsif p_paid is not null then delete from pay_issues where hash = p_hash and reason = 'dispute'; end if;
  if p_paid then
    if mid = any(s.refunded_ids) then return jsonb_build_object('ok', true, 'status', s.status); end if; -- "aprovado" atrasado de um pagamento já devolvido
    if coalesce(p_amount, 0) < s.amount then
      if s.status not in ('paid','duplicate') or s.mp_id = any(s.refunded_ids) then perform _pay_issue(p_hash, 'amount', p_amount, mid, p_raw); end if;
      return jsonb_build_object('ok', false, 'reason', 'amount');
    end if;
    if s.status in ('paid','duplicate') then
      if mid is not null and s.mp_id = any(s.refunded_ids) then update app_sales set mp_id = mid, raw = p_raw, updated_at = _now() where id = s.id; end if;
      return jsonb_build_object('ok', true, 'status', s.status);
    end if;
    st := case when d.once and _owns(s.user_id, s.product) then 'duplicate' else 'paid' end; -- comprou duas vezes: a administração devolve
    update app_sales set status = st, mp_id = mid, method = left(coalesce(p_method, ''), 80), raw = p_raw, paid_at = _now(), updated_at = _now() where id = s.id;
    return jsonb_build_object('ok', true, 'status', st);
  end if;
  if p_paid is false and s.status in ('paid','duplicate') then
    if s.mp_id is not null and not (s.mp_id = any(s.refunded_ids)) then return jsonb_build_object('ok', true, 'status', s.status); end if;
    update app_sales set status = 'reversed', raw = p_raw, updated_at = _now() where id = s.id;
    if s.status = 'paid' and d.once then -- tinha pago duas vezes: a outra compra passa a valer
      select * into other from app_sales where user_id = s.user_id and product = s.product and status = 'duplicate' order by id limit 1;
      if other.id is not null then update app_sales set status = 'paid', updated_at = _now() where id = other.id; end if;
    end if;
    return jsonb_build_object('ok', true, 'status', 'reversed');
  end if;
  if p_cancelled and s.status in ('created','waiting') then
    update app_sales set status = 'cancelled', updated_at = _now() where id = s.id;
    return jsonb_build_object('ok', true, 'status', 'cancelled');
  end if;
  return jsonb_build_object('ok', true, 'status', s.status);
end $$;

create or replace function public._sale_status(p_hash text, p_user uuid) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare s app_sales;
begin
  select * into s from app_sales where hash = p_hash and user_id = p_user;
  if s.id is null then perform _fail('Pagamento não encontrado.'); end if;
  return jsonb_build_object('status', s.status, 'product', s.product, 'amount', s.amount);
end $$;
-- Links ainda não resolvidos (a pessoa pode ter aberto mais de um).
create or replace function public._sale_open_hashes(p_product text, p_user uuid) returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(hash order by id desc), '[]') from (select hash, id from app_sales
    where product = p_product and user_id = p_user and status in ('waiting','cancelled') and hash is not null and created_at > _now() - 30 * 86400000::bigint
    order by id desc limit 10) x
$$;

-- Vendas dos produtos do app, para o Painel > Pagamentos.
create or replace function public.admin_app_sales() returns jsonb language plpgsql stable security definer set search_path = public as $$
declare me profiles := _me();
begin
  if me.role <> 'admin' then perform _fail('Apenas a administração pode fazer isso.'); end if;
  return jsonb_build_object(
    'products', coalesce((select jsonb_agg(jsonb_build_object('key', d.key, 'title', d.title, 'price', d.price, 'active', d.active,
      'sales', (select count(*) from app_sales s where s.product = d.key and s.status = 'paid'), 'gross', (select coalesce(sum(s.amount), 0) from app_sales s where s.product = d.key and s.status = 'paid')) order by d.title) from app_products d), '[]'),
    'refund', coalesce((select jsonb_agg(jsonb_build_object('hash', s.hash, 'amount', s.amount, 'at', s.paid_at)) from app_sales s where s.status = 'duplicate'), '[]'));
end $$;
create or replace function public.admin_product_set(p_key text, p_price bigint, p_active boolean) returns jsonb language plpgsql security definer set search_path = public as $$
declare me profiles := _me();
begin
  if me.role <> 'admin' then perform _fail('Apenas a administração pode fazer isso.'); end if;
  if coalesce(p_price, 0) not between 100 and 100000 then perform _fail('O preço precisa ficar entre R$ 1,00 e R$ 1.000,00.'); end if;
  update app_products set price = p_price, active = coalesce(p_active, active) where key = p_key;
  if not found then perform _fail('Produto não encontrado.'); end if;
  perform _log(me.id, 'product_set', p_key || ' ' || p_price);
  return admin_app_sales();
end $$;

do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and (p.proname like '\_sale\_%' or p.proname in ('_owns','_app_sales_on','admin_app_sales','admin_product_set')) loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    if f.proname like '\_sale\_%' then
      if exists(select 1 from pg_roles where rolname = 'service_role') then execute format('grant execute on function %s to service_role', f.sig); end if;
    elsif f.proname like 'admin%' then execute format('grant execute on function %s to authenticated', f.sig); end if;
  end loop;
end $$;
