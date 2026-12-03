-- Ville du profil : un compte gratuit ne peut plus en changer après l'inscription (Plus et Cercle seulement).
-- Même fonction que 20261203120100_ziv_securite_2.sql, avec la règle ajoutée à la fin.
create or replace function public.members_validate()
returns trigger language plpgsql security definer set search_path = '' as $$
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
  if jsonb_typeof(new.photos) <> 'array' or jsonb_array_length(new.photos) > 9 or pg_column_size(new.photos) > 8000 then
    perform public.security_refuse('profile_photos', me, 'invalid_profile');
  end if;
  own := 'https://gvtixevqemhsahhxiqsr.supabase.co/storage/v1/object/public/photos/' || new.id || '/';
  for ph in select * from jsonb_array_elements(new.photos) loop
    u := case when jsonb_typeof(ph) = 'object' then coalesce(ph->>'url', '') else '' end;
    if not ((left(u, length(own)) = own and substr(u, length(own) + 1) ~ '^[A-Za-z0-9._-]{1,120}$')
            or u ~ '^kapara-demo://[a-z0-9/_-]{1,80}\.(jpg|png|webp)$')
       or char_length(coalesce(ph->>'caption', '')) > 200
       or char_length(coalesce(ph->>'id', '')) > 200
       or exists (select 1 from jsonb_object_keys(ph) k where k not in ('id', 'url', 'caption', 'isDemo')) then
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
     or (new.region_code is not null and new.region_code !~ '^[a-z]{2}-[a-z0-9-]{2,40}$')
     or coalesce(new.first_name, '') ~ '[<>{}[:cntrl:]]'
     or char_length(coalesce(new.provider, '')) > 32 then
    perform public.security_refuse('profile_shape', me, 'invalid_profile');
  end if;
  if new.plan_source = 'demo' and new.plan <> 'free'
     and (tg_op = 'INSERT' or old.plan_source is distinct from 'demo' or new.plan_until is distinct from old.plan_until)
     and not public.demo_payments_on() then
    perform public.security_refuse('demo_payment', me, 'payments_unavailable');
  end if;
  -- Changer de ville une fois le profil créé est réservé à Plus et Cercle (règle validée le 03/12).
  -- La première ville (inscription) reste libre ; l'administrateur est déjà sorti plus haut.
  if tg_op = 'UPDATE' and old.onboarded and old.region_code is not null
     and new.region_code is distinct from old.region_code and public.my_plan_id() = 'free' then
    perform public.security_refuse('region_change_free', me, 'premium_required');
  end if;
  return new;
end $$;
revoke execute on function public.members_validate() from public, anon, authenticated;
