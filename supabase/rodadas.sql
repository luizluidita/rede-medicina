-- Rodadas extras do jogo de quiz à venda: 10 por R$ 4,90. Rode depois do schema.sql (ou jogo.sql) e do produtos.sql. Pode rodar de novo.
--  * Preço e venda: tabela app_products, linha rodadas_10. Para parar de vender, active = false.
--  * Pagamento confirmado soma as rodadas na hora; estorno tira as que ainda não foram usadas.
--  * Rodada comprada nunca entra em sorteio de baú e não conta no ranking.
insert into public.app_products(key, title, description, price, once) values
  ('rodadas_10', '10 rodadas extras do quiz', 'Dez rodadas a mais no jogo de quiz. Não vencem.', 490, false) on conflict (key) do nothing;

create or replace function public._game_sold() returns trigger language plpgsql security definer set search_path = public as $$
declare n int := _game_n('shop');
begin
  if new.product <> 'rodadas_10' or new.user_id is null then return new; end if;
  if new.status = 'paid' and old.status <> 'paid' then perform _game_add(new.user_id, 0, 0, n);
  elsif old.status = 'paid' and new.status <> 'paid' then
    perform _game_wallet(new.user_id); update game_wallets set bought = greatest(bought - n, 0) where user_id = new.user_id;
  end if;
  return new;
end $$;
revoke all on function public._game_sold() from public, anon, authenticated;
drop trigger if exists app_sales_rounds on public.app_sales;
create trigger app_sales_rounds after update of status on public.app_sales for each row execute function public._game_sold();
