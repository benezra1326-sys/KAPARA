-- Sécurité ZIV (audit du 2 décembre 2026).
-- 1. Droits des tables resserrés (anon ne lit plus que les formules).
-- 2. Profil validé côté serveur (photos hébergées chez nous uniquement, tailles bornées).
-- 3. Limites de débit côté serveur : messages, likes, signalements, partages.
-- 4. Interrupteur des achats de démonstration (abonnements, roses, crédits).
-- 5. Journal des activités suspectes (security_events) + détecteur toutes les 15 minutes.

-- ── 1. Droits ─────────────────────────────────────────────────────────────────
-- Les clients passent par l'API (RLS). Ils n'ont jamais besoin de TRUNCATE, REFERENCES
-- ou TRIGGER (TRUNCATE ignore la RLS), et le rôle anon (non connecté) n'a besoin que des formules.
do $$
declare t record;
begin
  for t in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'public' and c.relkind in ('r', 'p', 'v', 'm') loop
    execute format('revoke truncate, references, trigger on public.%I from anon, authenticated', t.relname);
    if t.relname <> 'plans' then
      execute format('revoke all on public.%I from anon', t.relname);
    end if;
  end loop;
end $$;
revoke insert, update, delete on public.plans from anon, authenticated;
alter default privileges for role postgres in schema public revoke truncate, references, trigger on tables from anon, authenticated;

-- ── 5 (d'abord, utilisé plus bas). Journal de sécurité ─────────────────────────
create table if not exists public.security_events (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  kind text not null,
  member_id text,
  details jsonb not null default '{}'::jsonb
);
create index if not exists security_events_at on public.security_events (at desc);
alter table public.security_events enable row level security;
revoke all on public.security_events from anon, authenticated;
grant select on public.security_events to authenticated;
drop policy if exists "sécurité : admin lit" on public.security_events;
create policy "sécurité : admin lit" on public.security_events for select to authenticated using ((select public.is_admin()));

-- Réglages de l'app (lecture/écriture admin uniquement).
create table if not exists public.app_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.app_settings enable row level security;
revoke all on public.app_settings from anon, authenticated;
grant select, insert, update on public.app_settings to authenticated;
drop policy if exists "réglages : admin" on public.app_settings;
create policy "réglages : admin" on public.app_settings for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
-- Bêta : pas encore de paiement réel, les achats « démo » restent ouverts. À passer à false
-- le jour où Stripe / Apple sont branchés.
insert into public.app_settings (key, value) values ('demo_payments', 'true'::jsonb) on conflict (key) do nothing;

create or replace function public.demo_payments_on() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select s.value = 'true'::jsonb from public.app_settings s where s.key = 'demo_payments'), false);
$$;
revoke execute on function public.demo_payments_on() from public, anon;
grant execute on function public.demo_payments_on() to authenticated;

-- Refus tracé dans le journal Postgres (le refus annule la transaction, donc pas d'écriture en table ;
-- le détecteur plus bas repère les abus qui, eux, laissent des lignes).
create or replace function public.security_refuse(what text, who text, code text default 'rate_limited') returns void
language plpgsql set search_path = '' as $$
begin
  raise log 'ziv_security refuse kind=% member=%', what, who;
  raise exception '%', code using errcode = 'P0001', hint = what;
end $$;
revoke execute on function public.security_refuse(text, text, text) from public, anon, authenticated;

-- ── 2. Validation du profil ───────────────────────────────────────────────────
create or replace function public.members_validate() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  me text := (auth.uid())::text;
  ph jsonb;
  u text;
  own text;
begin
  if me is null or public.is_admin() then return new; end if;
  if tg_op = 'UPDATE' then new.created_at := old.created_at; end if;
  if new.last_seen_at > now() + interval '5 minutes' then new.last_seen_at := now(); end if;

  -- Photos : uniquement dans notre stockage, dans le dossier du membre (ou un portrait illustré de l'app).
  new.photos := coalesce(new.photos, '[]'::jsonb);
  if jsonb_typeof(new.photos) <> 'array' or jsonb_array_length(new.photos) > 9 then
    perform public.security_refuse('profile_photos', me, 'invalid_profile');
  end if;
  own := 'https://gvtixevqemhsahhxiqsr.supabase.co/storage/v1/object/public/photos/' || new.id || '/';
  for ph in select * from jsonb_array_elements(new.photos) loop
    u := case when jsonb_typeof(ph) = 'object' then coalesce(ph->>'url', '') else '' end;
    if not ((left(u, length(own)) = own and substr(u, length(own) + 1) ~ '^[A-Za-z0-9._-]{1,120}$')
            or u ~ '^kapara-demo://[a-z0-9/_-]{1,80}\.(jpg|png|webp)$')
       or char_length(coalesce(ph->>'caption', '')) > 200
       or char_length(coalesce(ph->>'id', '')) > 200 then
      perform public.security_refuse('profile_photo_url', me, 'invalid_profile');
    end if;
  end loop;

  -- Textes et réglages : formes et tailles bornées.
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

  -- Abonnement « démo » : seulement tant que les achats de démonstration sont ouverts.
  if new.plan_source = 'demo' and new.plan <> 'free'
     and (tg_op = 'INSERT' or old.plan_source is distinct from 'demo' or new.plan_until is distinct from old.plan_until)
     and not public.demo_payments_on() then
    perform public.security_refuse('demo_payment', me, 'payments_unavailable');
  end if;
  return new;
end $$;
revoke execute on function public.members_validate() from public, anon, authenticated;
drop trigger if exists members_validate on public.members;
create trigger members_validate before insert or update on public.members
  for each row execute function public.members_validate();

-- ── 4. Achats de démonstration (roses, crédits) ───────────────────────────────
create or replace function public.demo_purchase_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.source = 'demo' and not public.demo_payments_on() then
    perform public.security_refuse('demo_payment', (auth.uid())::text, 'payments_unavailable');
  end if;
  return new;
end $$;
revoke execute on function public.demo_purchase_guard() from public, anon, authenticated;
drop trigger if exists rose_purchases_demo_guard on public.rose_purchases;
create trigger rose_purchases_demo_guard before insert on public.rose_purchases
  for each row execute function public.demo_purchase_guard();
do $$
begin
  if to_regclass('public.credit_moves') is not null then
    execute 'drop trigger if exists credit_moves_demo_guard on public.credit_moves';
    execute 'create trigger credit_moves_demo_guard before insert on public.credit_moves
             for each row when (new.delta > 0) execute function public.demo_purchase_guard()';
  end if;
end $$;

-- ── 3. Limites de débit ───────────────────────────────────────────────────────
create index if not exists messages_sender_at on public.messages (sender_id, created_at desc);
create index if not exists likes_from_at on public.likes (from_id, created_at desc);
create index if not exists reports_reporter_at on public.reports (reporter_id, created_at desc);

create or replace function public.rate_limit_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  me text := (auth.uid())::text;
  short_n int; day_n int;
begin
  if me is null then return new; end if;
  if tg_table_name = 'messages' then
    if new.sender_id <> me then return new; end if;
    select count(*) filter (where created_at > now() - interval '1 minute'), count(*)
      into short_n, day_n from public.messages
      where sender_id = me and created_at > now() - interval '1 day';
    if short_n >= 30 or day_n >= 1000 then perform public.security_refuse('messages', me); end if;
  elsif tg_table_name = 'likes' then
    if new.from_id <> me then return new; end if;
    select count(*) filter (where created_at > now() - interval '10 minutes'), count(*)
      into short_n, day_n from public.likes
      where from_id = me and created_at > now() - interval '1 day';
    if short_n >= 150 or day_n >= 1000 then perform public.security_refuse('likes', me); end if;
  elsif tg_table_name = 'reports' then
    if new.reporter_id <> me then return new; end if;
    if char_length(coalesce(new.reason, '')) > 64 or char_length(coalesce(new.context, '')) > 64 then
      perform public.security_refuse('report_shape', me, 'invalid_report');
    end if;
    select count(*) filter (where created_at > now() - interval '1 hour'), count(*)
      into short_n, day_n from public.reports
      where reporter_id = me and created_at > now() - interval '1 day';
    if short_n >= 10 or day_n >= 30 then perform public.security_refuse('reports', me); end if;
  elsif tg_table_name = 'profile_shares' then
    if new.shared_by <> me then return new; end if;
    select count(*) filter (where created_at > now() - interval '1 hour'), count(*)
      into short_n, day_n from public.profile_shares
      where shared_by = me and created_at > now() - interval '1 day';
    if short_n >= 30 or day_n >= 100 then perform public.security_refuse('shares', me); end if;
  end if;
  return new;
end $$;
revoke execute on function public.rate_limit_guard() from public, anon, authenticated;

drop trigger if exists messages_rate_limit on public.messages;
create trigger messages_rate_limit before insert on public.messages for each row execute function public.rate_limit_guard();
drop trigger if exists likes_rate_limit on public.likes;
create trigger likes_rate_limit before insert on public.likes for each row execute function public.rate_limit_guard();
drop trigger if exists reports_rate_limit on public.reports;
create trigger reports_rate_limit before insert on public.reports for each row execute function public.rate_limit_guard();
drop trigger if exists profile_shares_rate_limit on public.profile_shares;
create trigger profile_shares_rate_limit before insert on public.profile_shares for each row execute function public.rate_limit_guard();

-- ── 5. Détecteur d'activité suspecte ──────────────────────────────────────────
create or replace function public.security_scan() returns integer
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  with found as (
    select 'messages_burst'::text kind, sender_id member_id, jsonb_build_object('count', count(*), 'window', '15 min') details
      from public.messages where created_at > now() - interval '15 minutes' group by sender_id having count(*) >= 100
    union all
    select 'likes_burst', from_id, jsonb_build_object('count', count(*), 'window', '15 min')
      from public.likes where created_at > now() - interval '15 minutes' group by from_id having count(*) >= 120
    union all
    select 'reported_often', reported_id, jsonb_build_object('reporters', count(distinct reporter_id), 'window', '24 h')
      from public.reports where created_at > now() - interval '1 day' group by reported_id having count(distinct reporter_id) >= 3
    union all
    select 'reports_spam', reporter_id, jsonb_build_object('count', count(*), 'window', '24 h')
      from public.reports where created_at > now() - interval '1 day' group by reporter_id having count(*) >= 15
    union all
    select 'signup_burst', null, jsonb_build_object('count', count(*), 'window', '15 min')
      from auth.users where created_at > now() - interval '15 minutes' having count(*) >= 30
    union all
    select 'demo_purchases_burst', member_id, jsonb_build_object('count', count(*), 'window', '1 h')
      from public.rose_purchases where source = 'demo' and created_at > now() - interval '1 hour' group by member_id having count(*) >= 20
  )
  insert into public.security_events (kind, member_id, details)
  select f.kind, f.member_id, f.details from found f
  where not exists (select 1 from public.security_events e
                    where e.kind = f.kind and e.member_id is not distinct from f.member_id and e.at > now() - interval '6 hours');
  get diagnostics n = row_count;
  delete from public.security_events where at < now() - interval '180 days';
  return n;
end $$;
revoke execute on function public.security_scan() from public, anon, authenticated;

-- Lecture pour l'écran admin.
create or replace function public.admin_security_events(max_count integer default 200) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise log 'ziv_security refuse kind=admin_security_events member=%', auth.uid();
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return coalesce((select jsonb_agg(to_jsonb(e) order by e.at desc) from (
    select * from public.security_events order by at desc limit least(greatest(max_count, 1), 1000)) e), '[]'::jsonb);
end $$;
revoke execute on function public.admin_security_events(integer) from public, anon;
grant execute on function public.admin_security_events(integer) to authenticated;

-- Détecteur lancé toutes les 15 minutes.
create extension if not exists pg_cron;
select cron.unschedule(jobid) from cron.job where jobname = 'ziv-security-scan';
select cron.schedule('ziv-security-scan', '*/15 * * * *', 'select public.security_scan()');
