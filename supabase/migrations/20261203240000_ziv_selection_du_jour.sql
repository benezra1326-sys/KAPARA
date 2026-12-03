-- ZIV : la sélection « Pour toi » devient vraiment quotidienne (3/12, liste d'optimisations, points 1, 3 et 4).
--
-- 1. Pour toi : la liste du jour est figée par membre, par jour (heure de Paris) et par ville. Rouvrir l'app
--    redonne la même liste, avec ce qui a déjà été fait (aimé ou écarté). « Pas pour moi » est enfin enregistré :
--    un profil écarté ne revient pas pendant 30 jours. La limite du gratuit (8 par jour) tient donc vraiment.
--    Si le membre passe à Plus dans la journée, la liste est complétée jusqu'à sa nouvelle limite.
--    Un profil devenu invisible (bloqué, en pause, critères changés) sort de la liste et laisse sa place.
-- 3. Live : la tranche d'âge et les indispensables de chacun s'appliquent, comme dans Pour toi.
-- 4. Live : les personnes de la même ville d'abord, puis du même pays, puis le reste (au hasard à l'intérieur).

-- ── « Pas pour moi » ─────────────────────────────────────────────────────
create table if not exists public.suggestion_passes (
  member_id text not null references public.members(id) on delete cascade,
  subject_id text not null references public.members(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (member_id, subject_id),
  check (member_id <> subject_id)
);
alter table public.suggestion_passes enable row level security;
-- Aucune policy : lu et écrit seulement par les fonctions ci-dessous.

create or replace function public.pass_suggestion(subject text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'signed_out' using errcode = '42501'; end if;
  if subject is null or subject = (auth.uid())::text then raise exception 'invalid_subject' using errcode = '22023'; end if;
  insert into public.suggestion_passes (member_id, subject_id) values ((auth.uid())::text, subject)
    on conflict (member_id, subject_id) do update set created_at = now();
  return jsonb_build_object('ok', true);
end $$;
revoke execute on function public.pass_suggestion(text) from public, anon;
grant execute on function public.pass_suggestion(text) to authenticated;

-- ── Sélection du jour ────────────────────────────────────────────────────
create table if not exists public.daily_picks (
  member_id text not null references public.members(id) on delete cascade,
  day date not null,
  region text not null,
  ids text[] not null default '{}',
  updated_at timestamptz not null default now(),
  primary key (member_id, day, region)
);
alter table public.daily_picks enable row level security;
-- Aucune policy : seulement par for_you().

-- Qui peut figurer dans la sélection de « me » (mêmes règles que l'ancien for_you).
create or replace function public.pick_eligible(me public.members, v public.members, target text) returns boolean
language sql stable set search_path = '' as $$
  select v.region_code = target
    and public.viewer_seeks_match(me, v)
    and public.prefs_accept(me, v)
    and (v.is_demo or public.prefs_accept(v, me))
$$;
revoke all on function public.pick_eligible(public.members, public.members, text) from public, anon, authenticated;

create or replace function public.for_you(max_count integer default 12, region text default null)
returns jsonb language plpgsql volatile security definer set search_path = '' as $function$
declare
  me public.members;
  target text;
  n int;
  today date := (now() at time zone 'Europe/Paris')::date;
  kept text[];
  fresh text[];
begin
  if auth.uid() is null then raise exception 'signed_out' using errcode = '42501'; end if;
  select * into me from public.members where id = (auth.uid())::text;
  target := coalesce(nullif(region, ''), me.region_code);
  if target is distinct from me.region_code and not public.can_browse_other_city() then
    raise exception 'premium_required' using errcode = 'P0001', hint = 'otherCity';
  end if;
  n := least(greatest(coalesce(max_count, 12), 1), (select picks_per_day from public.plans where id = public.my_plan_id()));

  -- Ce qui reste de la liste du jour : ce qui a déjà été fait aujourd'hui, et ce qui est toujours proposable.
  select coalesce(array_agg(x.id order by x.ord), '{}') into kept
  from unnest(coalesce((select d.ids from public.daily_picks d where d.member_id = me.id and d.day = today and d.region = target), '{}'))
       with ordinality as x(id, ord)
  join public.visible_members() v on v.id = x.id
  where exists (select 1 from public.likes l where l.from_id = me.id and l.to_id = x.id)
     or exists (select 1 from public.suggestion_passes s where s.member_id = me.id and s.subject_id = x.id and s.created_at >= today::timestamp at time zone 'Europe/Paris')
     or public.pick_eligible(me, v, target);
  kept := kept[1:n];

  -- Compléter jusqu'à la limite du jour (première ouverture, passage à Plus, profil sorti de la liste).
  if cardinality(kept) < n then
    select coalesce(array_agg(c.id order by c.ord), '{}') into fresh from (
      select v.id, row_number() over (order by v.is_demo, public.prefs_fit(me, v) desc, v.created_at desc) as ord
      from public.visible_members() v
      where public.pick_eligible(me, v, target)
        and not (v.id = any(kept))
        and not exists (select 1 from public.likes l where l.from_id = me.id and l.to_id = v.id)
        and not exists (select 1 from public.suggestion_passes s where s.member_id = me.id and s.subject_id = v.id and s.created_at > now() - interval '30 days')
      order by v.is_demo, public.prefs_fit(me, v) desc, v.created_at desc
      limit n - cardinality(kept)
    ) c;
    kept := kept || fresh;
  end if;

  insert into public.daily_picks (member_id, day, region, ids) values (me.id, today, target, kept)
    on conflict on constraint daily_picks_pkey do update set ids = excluded.ids, updated_at = now();
  delete from public.daily_picks where member_id = me.id and day < today - 7;

  return (
    select coalesce(jsonb_agg(public.public_card(v, me.id) || jsonb_build_object('pickState',
             case when exists (select 1 from public.likes l where l.from_id = me.id and l.to_id = v.id) then 'liked'
                  when exists (select 1 from public.suggestion_passes s where s.member_id = me.id and s.subject_id = v.id) then 'dismissed'
                  else 'new' end) order by x.ord), '[]'::jsonb)
    from unnest(kept) with ordinality as x(id, ord)
    join public.visible_members() v on v.id = x.id
  );
end $function$;
revoke execute on function public.for_you(integer, text) from public, anon;
grant execute on function public.for_you(integer, text) to authenticated;

-- ── Live : critères de chacun ────────────────────────────────────────────
-- Même fonction que 20261203120000_ziv_lancement.sql, avec l'âge et les indispensables des deux côtés.
create or replace function public.live_can_call(me public.members, pres public.live_presence, m public.members, p public.live_presence)
returns boolean language sql stable security definer set search_path = '' as $$
  select p.updated_at > now() - interval '45 seconds'
    and m.id <> me.id and m.onboarded and not m.suspended and not m.is_demo
    and m.gender is not null and m.gender = any(public.effective_seeks(me))
    and (me.gender is null or me.gender = any(public.effective_seeks(m)))
    and public.prefs_accept(me, m) and public.prefs_accept(m, me)
    and not exists (select 1 from public.blocks b where (b.blocker_id = me.id and b.blocked_id = m.id) or (b.blocker_id = m.id and b.blocked_id = me.id))
    and not exists (select 1 from public.calls k where k.ended_at is null and k.state <> 'invited' and m.id in (k.caller_id, k.callee_id))
    and not exists (select 1 from public.calls k where k.caller_id = me.id and k.callee_id = m.id and k.state = 'declined' and k.created_at > now() - interval '1 hour')
    and (pres.want_gender is null or m.gender = pres.want_gender)
    and (pres.want_region is null or m.region_code = pres.want_region)
    and (p.want_gender is null or me.gender = p.want_gender)
    and (p.want_region is null or me.region_code = p.want_region);
$$;
revoke execute on function public.live_can_call(public.members, public.live_presence, public.members, public.live_presence) from public, anon, authenticated;

-- ── Live : sa ville d'abord ──────────────────────────────────────────────
-- Même fonction que 20261201120000_ziv_live_swipe.sql ; seul l'ordre change.
create or replace function public.live_suggestions(max_count int default 12) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me text := (auth.uid())::text;
  mine public.members;
  pres public.live_presence;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  select * into mine from public.members where id = me;
  if mine.id is null or not mine.onboarded or mine.suspended then return jsonb_build_object('ok', false, 'error', 'not_available'); end if;
  select * into pres from public.live_presence where member_id = me;
  if pres.member_id is null then return jsonb_build_object('ok', false, 'error', 'live_disabled'); end if;
  perform public.calls_expire();
  return jsonb_build_object('ok', true, 'members', coalesce((
    select jsonb_agg(x.j order by x.ord) from (
      select jsonb_build_object(
        'userId', m.id, 'firstName', m.first_name,
        'age', coalesce(extract(year from age(m.birth_date))::int, 18),
        'headline', nullif(m.headline, ''), 'photoUrl', m.photos->0->>'url',
        'regionCode', m.region_code, 'verified', m.verified, 'isDemo', m.is_demo) j,
        row_number() over (order by (m.region_code = mine.region_code) desc,
                                    (split_part(m.region_code, '-', 1) = split_part(mine.region_code, '-', 1)) desc,
                                    random()) as ord
      from public.live_presence p join public.members m on m.id = p.member_id
      where public.live_can_call(mine, pres, m, p)
        and not exists (select 1 from public.calls k where k.ended_at is null and k.caller_id = me and k.callee_id = m.id)
      order by ord
      limit least(greatest(coalesce(max_count, 12), 1), 60)) x), '[]'::jsonb));
end $$;
revoke execute on function public.live_suggestions(int) from public, anon;
grant execute on function public.live_suggestions(int) to authenticated;

-- ── Messages en temps réel (points 6 et 7) ──────────────────────────────
-- Un nouveau match ou un nouveau like met à jour Messages et sa pastille sans recharger.
-- Le temps réel respecte les règles de lecture : chacun ne reçoit que ses conversations et ses likes.
do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'conversations') then
    alter publication supabase_realtime add table public.conversations;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'likes') then
    alter publication supabase_realtime add table public.likes;
  end if;
end $$;
