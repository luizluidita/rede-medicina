-- =====================================================================
--  Apaga TODOS os estudantes de exemplo (e-mails @exemplo.com) e tudo o
--  que eles criaram: publicações, comentários, reações, conversas, denúncias e os
--  materiais de exemplo da loja (com os pedidos e avaliações deles).
--  Vale para o demo.sql e para os alunos de teste (demo-alunos.sql e demo-alunos-2.sql), com as fotos deles.
--  Contas reais não são tocadas. Rode no SQL Editor quando quiser.
--  (Reações/comentários de pessoas reais em posts de exemplo também saem.)
-- =====================================================================
do $$
declare demo uuid[];
begin
  drop schema if exists demo cascade;  -- funções da rodada diária (demo-agentes.sql)
  select coalesce(array_agg(id), '{}') into demo from auth.users where email like '%@exemplo.com';
  if array_length(demo, 1) is null then raise notice 'Não há exemplos para apagar.'; return; end if;

  delete from public.listing_reviews where buyer_id = any(demo) or seller_id = any(demo);
  delete from public.listing_reports where user_id = any(demo) or listing_id in (select id from public.listings where user_id = any(demo));
  delete from public.orders where buyer_id = any(demo) or seller_id = any(demo);
  delete from public.messages where conv_id in (select id from public.conversations where a_id = any(demo) or b_id = any(demo));
  delete from public.conversations where a_id = any(demo) or b_id = any(demo);
  delete from public.conversations where listing_id in (select id from public.listings where user_id = any(demo));
  delete from public.listings where user_id = any(demo);
  delete from public.poll_votes where user_id = any(demo) or post_id in (select id from public.posts where user_id = any(demo));
  delete from public.poll_options where post_id in (select id from public.posts where user_id = any(demo));
  delete from public.reactions where user_id = any(demo) or post_id in (select id from public.posts where user_id = any(demo));
  delete from public.fofocas where user_id = any(demo) or post_id in (select id from public.posts where user_id = any(demo));
  delete from public.comments where user_id = any(demo) or post_id in (select id from public.posts where user_id = any(demo));
  delete from public.reports where user_id = any(demo) or post_id in (select id from public.posts where user_id = any(demo));
  delete from public.saved where user_id = any(demo) or post_id in (select id from public.posts where user_id = any(demo));
  delete from public.posts where user_id = any(demo);
  perform set_config('storage.allow_delete_query', 'true', true);  -- o Supabase só deixa apagar por SQL com isto
  delete from storage.objects where bucket_id = 'avatars' and (storage.foldername(name))[1] in (select d::text from unnest(demo) d);
  delete from auth.identities where user_id = any(demo);
  delete from auth.users where id = any(demo);  -- apaga os perfis junto
  raise notice 'Exemplos apagados: % estudantes.', array_length(demo, 1);
end $$;
