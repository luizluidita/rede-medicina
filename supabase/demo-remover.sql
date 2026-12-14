-- =====================================================================
--  Apaga TODOS os estudantes de exemplo (e-mails @exemplo.com) e tudo o
--  que eles criaram: publicações, comentários, reações, conversas e denúncias.
--  Contas reais não são tocadas. Rode no SQL Editor quando quiser.
--  (Reações/comentários de pessoas reais em posts de exemplo também saem.)
-- =====================================================================
do $$
declare demo uuid[];
begin
  select coalesce(array_agg(id), '{}') into demo from auth.users where email like '%@exemplo.com';
  if array_length(demo, 1) is null then raise notice 'Não há exemplos para apagar.'; return; end if;

  delete from public.messages where conv_id in (select id from public.conversations where a_id = any(demo) or b_id = any(demo));
  delete from public.conversations where a_id = any(demo) or b_id = any(demo);
  delete from public.poll_votes where user_id = any(demo) or post_id in (select id from public.posts where user_id = any(demo));
  delete from public.poll_options where post_id in (select id from public.posts where user_id = any(demo));
  delete from public.reactions where user_id = any(demo) or post_id in (select id from public.posts where user_id = any(demo));
  delete from public.fofocas where user_id = any(demo) or post_id in (select id from public.posts where user_id = any(demo));
  delete from public.comments where user_id = any(demo) or post_id in (select id from public.posts where user_id = any(demo));
  delete from public.reports where user_id = any(demo) or post_id in (select id from public.posts where user_id = any(demo));
  delete from public.saved where user_id = any(demo) or post_id in (select id from public.posts where user_id = any(demo));
  delete from public.posts where user_id = any(demo);
  delete from auth.identities where user_id = any(demo);
  delete from auth.users where id = any(demo);  -- apaga os perfis junto
  raise notice 'Exemplos apagados: % estudantes.', array_length(demo, 1);
end $$;
