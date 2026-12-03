-- ZIV : abonnements, suite du benchmark (Avishay, 3/12/2026).
-- 1. Gratuit : 10 réactions par jour (au lieu de 20), comme Hinge. Aucune règle selon le sexe.
-- 2. Une semaine de Plus offerte, gagnée et non achetée :
--    a) quand son profil est vérifié (members.verified passe à vrai, quelle que soit la fonction qui le fait) ;
--    b) quand un ami invité (lien d'invitation) fait vérifier son profil.
--    Une seule fois par motif : une fois pour sa propre vérification, une fois par ami vérifié.
--    Membre en gratuit : Plus pendant 7 jours. Membre déjà abonné : 7 jours de plus sur sa formule.
-- 3. Prix fondateur : les premiers abonnés (1 000 places, réglable) gardent leur prix de lancement à vie.
--    On l'enregistre au premier abonnement ; l'achat réel (Apple) s'appuiera dessus.

-- ── 1. Réactions gratuites ────────────────────────────────────────────────
update public.plans set likes_per_day = 10 where id = 'free';

-- ── 2. Semaines offertes ──────────────────────────────────────────────────
create table if not exists public.plan_gifts (
  id bigserial primary key,
  member_id text not null references public.members(id) on delete cascade,
  reason text not null check (reason in ('verified', 'friend_verified')),
  ref text not null,                 -- le membre vérifié (soi-même ou l'ami invité)
  days int not null default 7,
  granted_at timestamptz not null default now(),
  unique (member_id, reason, ref)
);
alter table public.plan_gifts enable row level security;
create policy "semaines offertes : les siennes" on public.plan_gifts for select to authenticated using (member_id = (auth.uid())::text);

create table if not exists public.invite_codes (
  member_id text primary key references public.members(id) on delete cascade,
  code text not null unique check (code ~ '^[a-z0-9]{8}$'),
  created_at timestamptz not null default now()
);
alter table public.invite_codes enable row level security;
create policy "code d'invitation : le sien" on public.invite_codes for select to authenticated using (member_id = (auth.uid())::text);

create table if not exists public.invites (
  invitee_id text primary key references public.members(id) on delete cascade,
  inviter_id text not null references public.members(id) on delete cascade,
  created_at timestamptz not null default now(),
  rewarded_at timestamptz
);
alter table public.invites enable row level security;
create policy "invitations : les siennes" on public.invites for select to authenticated
  using ((auth.uid())::text in (invitee_id, inviter_id));

-- Offre 7 jours (une fois par motif). Interne : appelée par le déclencheur seulement.
create or replace function public.grant_plan_week(member text, why text, about text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare m public.members; n int;
begin
  insert into public.plan_gifts (member_id, reason, ref) values (member, why, about) on conflict do nothing;
  get diagnostics n = row_count;
  if n = 0 then return false; end if;
  select * into m from public.members where id = member for update;
  if not found then return false; end if;
  perform set_config('motek.plan_write', 'on', true);
  if public.member_plan(m) <> 'free' then
    -- Déjà abonné : 7 jours de plus (rien à ajouter à une formule sans échéance).
    if m.plan_until is not null then
      update public.members set plan_until = plan_until + interval '7 days' where id = member;
    end if;
  else
    update public.members set plan = 'plus', plan_until = now() + interval '7 days', plan_source = 'admin' where id = member;
  end if;
  perform set_config('motek.plan_write', 'off', true);
  return true;
end $$;
revoke execute on function public.grant_plan_week(text, text, text) from public, anon, authenticated;

create or replace function public.members_verified_reward() returns trigger
language plpgsql security definer set search_path = '' as $$
declare inv public.invites;
begin
  if new.verified and not coalesce(old.verified, false) then
    perform public.grant_plan_week(new.id, 'verified', new.id);
    select * into inv from public.invites where invitee_id = new.id and rewarded_at is null for update;
    if found then
      perform public.grant_plan_week(inv.inviter_id, 'friend_verified', new.id);
      update public.invites set rewarded_at = now() where invitee_id = new.id;
    end if;
  end if;
  return null;
end $$;
revoke execute on function public.members_verified_reward() from public, anon, authenticated;
create trigger members_verified_reward after update of verified on public.members
  for each row execute function public.members_verified_reward();

-- Mon code d'invitation (créé au premier appel).
create or replace function public.my_invite_code() returns text
language plpgsql security definer set search_path = '' as $$
declare me text := (auth.uid())::text; c text;
begin
  if me is null then raise exception 'signed_out' using errcode = '42501'; end if;
  select code into c from public.invite_codes where member_id = me;
  if c is not null then return c; end if;
  loop
    c := substr(md5(gen_random_uuid()::text), 1, 8);
    exit when not exists (select 1 from public.invite_codes where code = c);
  end loop;
  insert into public.invite_codes (member_id, code) values (me, c) on conflict (member_id) do nothing;
  return (select code from public.invite_codes where member_id = me);
end $$;
revoke execute on function public.my_invite_code() from public, anon;
grant execute on function public.my_invite_code() to authenticated;

-- Le nouveau membre rattache son compte à qui l'a invité : une fois, pas soi-même, avant d'être vérifié,
-- dans les 30 jours qui suivent son inscription.
create or replace function public.redeem_invite(invite_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me text := (auth.uid())::text; inviter text; m public.members;
begin
  if me is null then raise exception 'signed_out' using errcode = '42501'; end if;
  select member_id into inviter from public.invite_codes where code = lower(btrim(coalesce(invite_code, '')));
  if inviter is null then return jsonb_build_object('status', 'unknown'); end if;
  if inviter = me then return jsonb_build_object('status', 'self'); end if;
  if exists (select 1 from public.invites where invitee_id = me) then return jsonb_build_object('status', 'already'); end if;
  select * into m from public.members where id = me;
  if not found or m.verified or m.created_at < now() - interval '30 days' then return jsonb_build_object('status', 'too_late'); end if;
  insert into public.invites (invitee_id, inviter_id) values (me, inviter) on conflict do nothing;
  return jsonb_build_object('status', 'ok', 'inviter', (select first_name from public.members where id = inviter));
end $$;
revoke execute on function public.redeem_invite(text) from public, anon;
grant execute on function public.redeem_invite(text) to authenticated;

-- ── 3. Prix fondateur ─────────────────────────────────────────────────────
insert into public.app_settings (key, value) values ('founder_seats', '1000'::jsonb) on conflict (key) do nothing;
insert into public.app_settings (key, value) values ('founder_open', 'true'::jsonb) on conflict (key) do nothing;

create table if not exists public.founder_prices (
  member_id text primary key references public.members(id) on delete cascade,
  grid text not null default 'launch-2026',   -- la grille de prix gardée à vie (@kapara/config FOUNDER_GRID)
  locked_at timestamptz not null default now()
);
alter table public.founder_prices enable row level security;
create policy "prix fondateur : le sien" on public.founder_prices for select to authenticated using (member_id = (auth.uid())::text);

create or replace function public.founder_seats_left() returns int
language sql stable security definer set search_path = '' as $$
  select case when coalesce((select s.value = 'true'::jsonb from public.app_settings s where s.key = 'founder_open'), false)
    then greatest(0, coalesce((select (s.value #>> '{}')::int from public.app_settings s where s.key = 'founder_seats'), 0)
                     - (select count(*)::int from public.founder_prices)) else 0 end;
$$;

-- Au premier abonnement, tant qu'il reste des places.
create or replace function public.lock_founder_price(member text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.founder_prices where member_id = member) then return true; end if;
  if public.founder_seats_left() <= 0 then return false; end if;
  insert into public.founder_prices (member_id) values (member) on conflict do nothing;
  return true;
end $$;
revoke execute on function public.lock_founder_price(text) from public, anon, authenticated;
revoke execute on function public.founder_seats_left() from public, anon;
grant execute on function public.founder_seats_left() to authenticated;

create or replace function public.subscribe_demo_term(plan_id text, term text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare span interval;
begin
  if auth.uid() is null then raise exception 'signed_out' using errcode = '42501'; end if;
  if plan_id not in ('plus', 'cercle') then raise exception 'invalid_plan' using errcode = '22023'; end if;
  span := case term when '1w' then interval '7 days' when '1m' then interval '1 month'
                    when '3m' then interval '3 months' when '6m' then interval '6 months' end;
  if span is null then raise exception 'invalid_term' using errcode = '22023'; end if;
  perform set_config('motek.plan_write', 'on', true);
  update public.members set plan = plan_id, plan_until = now() + span, plan_source = 'demo'
    where id = (auth.uid())::text;
  perform set_config('motek.plan_write', 'off', true);
  perform public.lock_founder_price((auth.uid())::text);
  return public.my_plan();
end $$;

-- Ce que l'app montre : semaines gagnées, invitation, prix fondateur.
create or replace function public.my_rewards() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'verified', coalesce((select m.verified from public.members m where m.id = (auth.uid())::text), false),
    'gifts', coalesce((select jsonb_agg(jsonb_build_object('reason', g.reason, 'days', g.days, 'grantedAt', g.granted_at) order by g.granted_at desc)
                       from public.plan_gifts g where g.member_id = (auth.uid())::text), '[]'::jsonb),
    'friendsInvited', (select count(*) from public.invites i where i.inviter_id = (auth.uid())::text),
    'friendsVerified', (select count(*) from public.invites i where i.inviter_id = (auth.uid())::text and i.rewarded_at is not null),
    'invitedBy', (select mm.first_name from public.invites i join public.members mm on mm.id = i.inviter_id where i.invitee_id = (auth.uid())::text),
    'founder', exists (select 1 from public.founder_prices f where f.member_id = (auth.uid())::text),
    'founderSeatsLeft', public.founder_seats_left()
  );
$$;
revoke execute on function public.my_rewards() from public, anon;
grant execute on function public.my_rewards() to authenticated;
