-- Confiance avant le lancement (benchmark marché du 3 décembre 2026, validé par Avishay).
-- 1. Vérification par selfie : l'app demande un geste tiré au hasard, le membre envoie un selfie
--    (fonction « selfie », bucket privé), un administrateur compare avec les photos du profil
--    et décide. Le selfie est supprimé dès la décision. Aucune donnée biométrique n'est calculée.
-- 2. Relecture des nouveaux profils : réglage « review_new_profiles » (désactivé par défaut). Quand
--    il est actif, un nouveau membre reste invisible (Pour toi, Croisés, Live) tant qu'un
--    administrateur n'a pas validé son profil.
-- 3. Membres fondateurs : les « founder_limit » premiers vrais membres (1000 par défaut).
-- 4. Live : réservé aux profils vérifiés (« live_verified_only », désactivé par défaut) et
--    ouvert en continu ou seulement à heures fixes (« live_mode » = open | slots, « live_slots »,
--    heure locale de chaque membre). Les administrateurs passent toujours, pour tester.
-- Les réglages se changent dans l'administration de l'app (onglet Confiance).

insert into public.app_settings (key, value) values
  ('review_new_profiles', 'false'::jsonb),
  ('live_verified_only', 'false'::jsonb),
  ('live_mode', '"open"'::jsonb),
  ('live_slots', '[{"dow":4,"start":"21:00","end":"22:30"},{"dow":0,"start":"21:00","end":"22:30"}]'::jsonb),
  ('founder_limit', '1000'::jsonb)
on conflict (key) do nothing;

create or replace function public.setting(k text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select s.value from public.app_settings s where s.key = k;
$$;
revoke execute on function public.setting(text) from public, anon, authenticated;

-- ── 1. Vérification par selfie ──────────────────────────────────────────────

create table if not exists public.verification_requests (
  id uuid primary key default gen_random_uuid(),
  member_id text not null references public.members(id) on delete cascade,
  pose text not null check (pose in ('peace', 'thumb_up', 'hand_on_cheek', 'three_fingers', 'point_up', 'wave')),
  selfie_path text,
  status text not null default 'awaiting_selfie' check (status in ('awaiting_selfie', 'pending', 'approved', 'rejected', 'cancelled')),
  reject_reason text check (reject_reason in ('no_match', 'wrong_pose', 'unclear', 'other')),
  created_at timestamptz not null default now(),
  submitted_at timestamptz,
  decided_at timestamptz,
  decided_by text
);
create index if not exists verification_requests_member_idx on public.verification_requests (member_id, created_at desc);
create index if not exists verification_requests_pending_idx on public.verification_requests (status) where status = 'pending';
alter table public.verification_requests enable row level security;
-- Aucune politique : tout passe par les fonctions ci-dessous et par la fonction « selfie ».

-- Bucket privé : jamais lisible par les membres, seulement par un administrateur (URL signée).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('selfies', 'selfies', false, 5242880, array['image/jpeg'])
on conflict (id) do nothing;
drop policy if exists "selfies : admin lit" on storage.objects;
create policy "selfies : admin lit" on storage.objects for select to authenticated
  using (bucket_id = 'selfies' and (select public.is_admin()));
drop policy if exists "selfies : admin supprime" on storage.objects;
create policy "selfies : admin supprime" on storage.objects for delete to authenticated
  using (bucket_id = 'selfies' and (select public.is_admin()));

-- Démarrer (ou reprendre) une vérification : renvoie le geste à faire sur le selfie.
create or replace function public.verification_start() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me text := (auth.uid())::text;
  r public.verification_requests;
  poses text[] := array['peace', 'thumb_up', 'hand_on_cheek', 'three_fingers', 'point_up', 'wave'];
begin
  if me is null then raise exception 'not_signed_in'; end if;
  if (select m.verified from public.members m where m.id = me) then
    return jsonb_build_object('status', 'approved');
  end if;
  select * into r from public.verification_requests v
   where v.member_id = me and v.status in ('awaiting_selfie', 'pending') order by v.created_at desc limit 1;
  if found and r.status = 'pending' then
    return jsonb_build_object('status', 'pending', 'pose', r.pose);
  end if;
  if found then
    return jsonb_build_object('status', 'awaiting_selfie', 'pose', r.pose);
  end if;
  -- Au plus 5 essais par jour.
  if (select count(*) from public.verification_requests v where v.member_id = me and v.created_at > now() - interval '1 day') >= 5 then
    return jsonb_build_object('status', 'rate_limited');
  end if;
  insert into public.verification_requests (member_id, pose)
  values (me, poses[1 + floor(random() * array_length(poses, 1))::int])
  returning * into r;
  return jsonb_build_object('status', 'awaiting_selfie', 'pose', r.pose);
end $$;
revoke execute on function public.verification_start() from public, anon;
grant execute on function public.verification_start() to authenticated;

-- Où en est ma vérification ?
create or replace function public.my_verification() returns jsonb
language sql stable security definer set search_path = '' as $$
  select case
    when (select m.verified from public.members m where m.id = (auth.uid())::text) then jsonb_build_object('status', 'approved')
    else coalesce((
      select jsonb_build_object('status', v.status, 'pose', v.pose, 'rejectReason', v.reject_reason)
        from public.verification_requests v
       where v.member_id = (auth.uid())::text and v.status <> 'cancelled'
       order by v.created_at desc limit 1), jsonb_build_object('status', 'none'))
  end;
$$;
revoke execute on function public.my_verification() from public, anon;
grant execute on function public.my_verification() to authenticated;

-- Administration : selfies à comparer avec les photos du profil.
create or replace function public.admin_verifications() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', v.id, 'memberId', m.id, 'firstName', m.first_name, 'photos', m.photos,
      'pose', v.pose, 'selfiePath', v.selfie_path, 'submittedAt', v.submitted_at) order by v.submitted_at)
      from public.verification_requests v join public.members m on m.id = v.member_id
     where v.status = 'pending'), '[]'::jsonb);
end $$;
revoke execute on function public.admin_verifications() from public, anon;
grant execute on function public.admin_verifications() to authenticated;

-- Décision : le profil devient « vérifié » (ou pas). Renvoie le chemin du selfie, que l'app
-- d'administration supprime aussitôt du stockage.
create or replace function public.admin_decide_verification(request uuid, approve boolean, reason text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r public.verification_requests;
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  select * into r from public.verification_requests v where v.id = request and v.status = 'pending' for update;
  if not found then return jsonb_build_object('ok', false, 'error', 'not_pending'); end if;
  update public.verification_requests v
     set status = case when approve then 'approved' else 'rejected' end,
         reject_reason = case when approve then null else coalesce(reason, 'other') end,
         decided_at = now(), decided_by = (auth.uid())::text, selfie_path = null
   where v.id = request;
  if approve then
    update public.members set verified = true where id = r.member_id;
  end if;
  return jsonb_build_object('ok', true, 'selfiePath', r.selfie_path);
end $$;
revoke execute on function public.admin_decide_verification(uuid, boolean, text) from public, anon;
grant execute on function public.admin_decide_verification(uuid, boolean, text) to authenticated;

-- ── 2. Relecture des nouveaux profils ───────────────────────────────────────

create table if not exists public.member_reviews (
  member_id text primary key references public.members(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by text
);
alter table public.member_reviews enable row level security;

create or replace function public.member_reviews_on_signup() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not new.is_demo and coalesce(public.setting('review_new_profiles') = 'true'::jsonb, false) then
    insert into public.member_reviews (member_id) values (new.id) on conflict do nothing;
  end if;
  return new;
end $$;
revoke execute on function public.member_reviews_on_signup() from public, anon, authenticated;
drop trigger if exists member_reviews_on_signup on public.members;
create trigger member_reviews_on_signup after insert on public.members
  for each row execute function public.member_reviews_on_signup();

create or replace function public.under_review(member text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.member_reviews r where r.member_id = member and r.status <> 'approved');
$$;
revoke execute on function public.under_review(text) from public, anon, authenticated;

-- Même définition que 20261203120000_ziv_lancement.sql, plus : un profil en relecture est invisible.
create or replace function public.visible_members()
 returns setof public.members
 language sql
 stable security definer
 set search_path to ''
as $function$
  select m.* from public.members m
  where m.onboarded and not m.suspended and m.id <> (auth.uid())::text and auth.uid() is not null
    and jsonb_array_length(m.photos) > 0
    and not coalesce((m.privacy->>'paused')::boolean, false)
    and (not m.is_demo or public.show_demo_members_on() or public.is_admin())
    and (not public.under_review(m.id) or public.is_admin())
    and not exists (select 1 from public.blocks b where (b.blocker_id = (auth.uid())::text and b.blocked_id = m.id)
                                                  or (b.blocker_id = m.id and b.blocked_id = (auth.uid())::text))
    and not (coalesce((m.privacy->>'discreet')::boolean, false) and public.member_plan(m) = 'cercle'
             and not exists (select 1 from public.likes l where l.from_id = m.id and l.to_id = (auth.uid())::text));
$function$;
revoke execute on function public.visible_members() from public, anon, authenticated;

create or replace function public.admin_reviews() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'memberId', m.id, 'firstName', m.first_name, 'regionCode', m.region_code,
      'age', extract(year from age(m.birth_date))::int, 'headline', nullif(m.headline, ''),
      'photos', m.photos, 'prompts', m.prompts, 'onboarded', m.onboarded, 'createdAt', r.created_at) order by r.created_at)
      from public.member_reviews r join public.members m on m.id = r.member_id
     where r.status = 'pending'), '[]'::jsonb);
end $$;
revoke execute on function public.admin_reviews() from public, anon;
grant execute on function public.admin_reviews() to authenticated;

create or replace function public.admin_decide_review(member text, approve boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  update public.member_reviews set status = case when approve then 'approved' else 'rejected' end,
         decided_at = now(), decided_by = (auth.uid())::text
   where member_id = member;
  return jsonb_build_object('ok', found);
end $$;
revoke execute on function public.admin_decide_review(text, boolean) from public, anon;
grant execute on function public.admin_decide_review(text, boolean) to authenticated;

-- ── 3. Bienvenue et membres fondateurs ──────────────────────────────────────

create or replace function public.my_welcome() returns jsonb
language sql stable security definer set search_path = '' as $$
  with me as (select m.* from public.members m where m.id = (auth.uid())::text),
       num as (select count(*)::int as n from public.members o, me
                where not o.is_demo and (o.created_at, o.id) <= (me.created_at, me.id))
  select jsonb_build_object(
    'firstName', me.first_name, 'joinedAt', me.created_at, 'number', num.n,
    'founder', num.n <= coalesce((public.setting('founder_limit'))::int, 1000),
    'verified', me.verified,
    'review', coalesce((select r.status from public.member_reviews r where r.member_id = me.id), 'approved'))
  from me, num;
$$;
revoke execute on function public.my_welcome() from public, anon;
grant execute on function public.my_welcome() to authenticated;

-- ── 4. Live : vérifiés seulement, heures fixes ──────────────────────────────

-- Le créneau en cours (fin) ou le prochain (début), à l'heure locale du membre.
create or replace function public.live_window(tz text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  zone text := coalesce(nullif(tz, ''), 'Europe/Paris');
  today date;
  d int;
  s jsonb;
  starts timestamptz;
  ends timestamptz;
  next_start timestamptz;
begin
  begin
    today := (now() at time zone zone)::date;
  exception when others then
    zone := 'Europe/Paris';
    today := (now() at time zone zone)::date;
  end;
  for d in -1..7 loop
    for s in select * from jsonb_array_elements(coalesce(public.setting('live_slots'), '[]'::jsonb)) loop
      if extract(dow from today + d)::int = (s->>'dow')::int then
        starts := ((today + d) + (s->>'start')::time) at time zone zone;
        ends := ((today + d) + (s->>'end')::time) at time zone zone;
        if ends <= starts then ends := ends + interval '1 day'; end if;
        if now() >= starts and now() < ends then
          return jsonb_build_object('open', true, 'endsAt', ends);
        end if;
        if starts > now() and (next_start is null or starts < next_start) then next_start := starts; end if;
      end if;
    end loop;
  end loop;
  return jsonb_build_object('open', false, 'nextStart', next_start);
end $$;
revoke execute on function public.live_window(text) from public, anon, authenticated;

-- Ce que l'écran Live doit afficher avant la liste : rien (ouvert), « fais-toi vérifier »,
-- « fermé, prochain créneau à… » ou « profil en relecture ».
create or replace function public.live_status() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  me public.members;
  admin boolean := public.is_admin();
  slots boolean := coalesce(public.setting('live_mode') = '"slots"'::jsonb, false);
  w jsonb;
begin
  select * into me from public.members m where m.id = (auth.uid())::text;
  if not found then return jsonb_build_object('gate', 'not_available'); end if;
  w := case when slots then public.live_window(me.timezone) else jsonb_build_object('open', true) end;
  if not admin and public.under_review(me.id) then
    return jsonb_build_object('gate', 'under_review');
  end if;
  if not admin and coalesce(public.setting('live_verified_only') = 'true'::jsonb, false) and not me.verified then
    return jsonb_build_object('gate', 'verify_required');
  end if;
  if not admin and not (w->>'open')::boolean then
    return jsonb_build_object('gate', 'closed', 'nextStart', w->'nextStart', 'mode', 'slots');
  end if;
  return jsonb_build_object('gate', null, 'mode', case when slots then 'slots' else 'open' end, 'endsAt', w->'endsAt', 'admin', admin);
end $$;
revoke execute on function public.live_status() from public, anon;
grant execute on function public.live_status() to authenticated;

-- Même définition que 20261123151000_motek_live_random.sql, plus les règles ci-dessus :
-- sans présence, personne ne peut appeler ni être appelé.
create or replace function public.live_here(want_gender text default null, want_region text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me text := (auth.uid())::text;
  filters boolean := public.live_filters_allowed();
  gate jsonb;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  if not exists (select 1 from public.members m where m.id = me and m.onboarded and not m.suspended) then
    return jsonb_build_object('ok', false, 'error', 'not_available');
  end if;
  gate := public.live_status();
  if gate->>'gate' is not null then
    delete from public.live_presence where member_id = me;
    return jsonb_build_object('ok', false, 'error', gate->>'gate', 'nextStart', gate->'nextStart');
  end if;
  insert into public.live_presence (member_id, updated_at, want_gender, want_region)
  values (me, now(), case when filters then want_gender end, case when filters then want_region end)
  on conflict (member_id) do update set updated_at = now(),
    want_gender = excluded.want_gender, want_region = excluded.want_region;
  return jsonb_build_object('ok', true, 'filters', filters);
end $$;
revoke execute on function public.live_here(text, text) from public, anon;
grant execute on function public.live_here(text, text) to authenticated;
