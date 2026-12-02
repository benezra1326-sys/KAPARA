-- ZIV, 02/12/2026 : les derniers noms techniques hérités (ancien nom de l'app) disparaissent de la base.
--  1. Le réglage de session qui autorise l'écriture de la formule s'appelle désormais `ziv.plan_write`.
--     Les quatre fonctions qui le lisent ou l'écrivent sont redéfinies ensemble, dans cette migration.
--  2. Les portraits illustrés des profils de démo utilisent le schéma `ziv-demo://`.
--     L'app (depuis cette version) lit l'ancien et le nouveau schéma : appliquer APRÈS le déploiement de l'app.
-- Les corps des fonctions sont ceux en base le 02/12 (pg_get_functiondef), seul le nom change.

begin;

create or replace function public.members_guard()
 returns trigger
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare plan_ok boolean := public.is_admin() or coalesce(current_setting('ziv.plan_write', true), '') = 'on';
begin
  if not public.is_admin() and auth.uid() is not null then
    if tg_op = 'INSERT' then
      new.verified := false; new.suspended := false; new.is_demo := false;
    else
      new.verified := old.verified; new.suspended := old.suspended; new.is_demo := old.is_demo;
    end if;
  end if;
  if auth.uid() is not null and not plan_ok then
    if tg_op = 'INSERT' then
      new.plan := 'free'; new.plan_until := null; new.plan_source := null;
    else
      new.plan := old.plan; new.plan_until := old.plan_until; new.plan_source := old.plan_source;
    end if;
  end if;
  new.updated_at := now();
  return new;
end $function$;

create or replace function public.subscribe_demo(plan_id text, months integer)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
begin
  if auth.uid() is null then raise exception 'signed_out' using errcode = '42501'; end if;
  if plan_id not in ('plus', 'cercle') or months not in (1, 3, 6) then raise exception 'invalid_plan' using errcode = '22023'; end if;
  perform set_config('ziv.plan_write', 'on', true);
  update public.members set plan = plan_id, plan_until = now() + make_interval(months => months), plan_source = 'demo'
    where id = (auth.uid())::text;
  perform set_config('ziv.plan_write', 'off', true);
  return public.my_plan();
end $function$;

create or replace function public.cancel_demo_plan()
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
begin
  if auth.uid() is null then raise exception 'signed_out' using errcode = '42501'; end if;
  perform set_config('ziv.plan_write', 'on', true);
  update public.members set plan = 'free', plan_until = null, plan_source = null
    where id = (auth.uid())::text and coalesce(plan_source, 'demo') = 'demo';
  perform set_config('ziv.plan_write', 'off', true);
  return public.my_plan();
end $function$;

create or replace function public.subscribe_demo_term(plan_id text, term text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare span interval;
begin
  if auth.uid() is null then raise exception 'signed_out' using errcode = '42501'; end if;
  if plan_id not in ('plus', 'cercle') then raise exception 'invalid_plan' using errcode = '22023'; end if;
  span := case term when '1w' then interval '7 days' when '1m' then interval '1 month'
                    when '3m' then interval '3 months' when '6m' then interval '6 months' end;
  if span is null then raise exception 'invalid_term' using errcode = '22023'; end if;
  perform set_config('ziv.plan_write', 'on', true);
  update public.members set plan = plan_id, plan_until = now() + span, plan_source = 'demo'
    where id = (auth.uid())::text;
  perform set_config('ziv.plan_write', 'off', true);
  return public.my_plan();
end $function$;

create or replace function public.members_validate()
 returns trigger
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  me text := (auth.uid())::text;
  ph jsonb;
  u text;
  own text;
begin
  if me is null or public.is_admin() then return new; end if;
  if tg_op = 'UPDATE' then new.created_at := old.created_at; end if;
  if new.last_seen_at > now() + interval '5 minutes' then new.last_seen_at := now(); end if;
  new.photos := coalesce(new.photos, '[]'::jsonb);
  if jsonb_typeof(new.photos) <> 'array' or jsonb_array_length(new.photos) > 9 then
    perform public.security_refuse('profile_photos', me, 'invalid_profile');
  end if;
  own := 'https://gvtixevqemhsahhxiqsr.supabase.co/storage/v1/object/public/photos/' || new.id || '/';
  for ph in select * from jsonb_array_elements(new.photos) loop
    u := case when jsonb_typeof(ph) = 'object' then coalesce(ph->>'url', '') else '' end;
    if not ((left(u, length(own)) = own and substr(u, length(own) + 1) ~ '^[A-Za-z0-9._-]{1,120}$')
            or u ~ '^ziv-demo://[a-z0-9/_-]{1,80}\.(jpg|png|webp)$')
       or char_length(coalesce(ph->>'caption', '')) > 200
       or char_length(coalesce(ph->>'id', '')) > 200 then
      perform public.security_refuse('profile_photo_url', me, 'invalid_profile');
    end if;
  end loop;
  if (new.prompts is not null and (jsonb_typeof(new.prompts) <> 'array' or jsonb_array_length(new.prompts) > 10 or pg_column_size(new.prompts) > 10000))
     or (new.jewish_life is not null and (jsonb_typeof(new.jewish_life) <> 'object' or pg_column_size(new.jewish_life) > 8000))
     or (new.preferences is not null and (jsonb_typeof(new.preferences) <> 'object' or pg_column_size(new.preferences) > 8000))
     or (new.privacy is not null and (jsonb_typeof(new.privacy) <> 'object' or pg_column_size(new.privacy) > 4000))
     or (new.consents is not null and (jsonb_typeof(new.consents) <> 'object' or pg_column_size(new.consents) > 4000))
     or coalesce(cardinality(new.languages), 0) > 12
     or exists (select 1 from unnest(new.languages) l where char_length(l) > 16)
     or coalesce(cardinality(new.seeks), 0) > 3
     or exists (select 1 from unnest(new.seeks) s where s not in ('woman', 'man', 'nonbinary'))
     or char_length(coalesce(new.region_code, '')) > 64
     or char_length(coalesce(new.provider, '')) > 32 then
    perform public.security_refuse('profile_shape', me, 'invalid_profile');
  end if;
  if new.plan_source = 'demo' and new.plan <> 'free'
     and (tg_op = 'INSERT' or old.plan_source is distinct from 'demo' or new.plan_until is distinct from old.plan_until)
     and not public.demo_payments_on() then
    perform public.security_refuse('demo_payment', me, 'payments_unavailable');
  end if;
  return new;
end $function$;

-- Portraits des profils de démo : nouveau schéma (sans connexion : les déclencheurs laissent passer).
update public.members
   set photos = replace(photos::text, 'kapara-demo://', 'ziv-demo://')::jsonb
 where photos::text like '%kapara-demo://%';

commit;
