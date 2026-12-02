-- ZIV : Live en mode swipe (retour d'Avishay du 01/12/2026).
-- On fait défiler les profils en ligne un par un ; « J'aime » lance l'appel vidéo.
-- Gratuit : on voit tout le monde (ni genre, ni ville, ni « Je recherche ») et 5 appels peuvent sonner en même temps.
-- Payant (Plus, Cercle) et admin : choix du genre et de la ville, et 10 appels en même temps.
-- Les filtres payants de l'autre personne restent respectés (si elle ne cherche que des femmes, un homme ne la voit pas).

-- Combien d'appels Live peuvent sonner en même temps pour moi.
create or replace function public.live_max_ringing() returns int
language sql stable security definer set search_path = '' as $$
  select case when public.live_filters_allowed() then 10 else 5 end;
$$;

-- Qui je peux appeler maintenant : plus de « Je recherche » dans le Live.
create or replace function public.live_can_call(me public.members, pres public.live_presence, m public.members, p public.live_presence)
returns boolean language sql stable security definer set search_path = '' as $$
  select p.updated_at > now() - interval '45 seconds'
    and m.id <> me.id and m.onboarded and not m.suspended and not m.is_demo
    and not exists (select 1 from public.blocks b where (b.blocker_id = me.id and b.blocked_id = m.id) or (b.blocker_id = m.id and b.blocked_id = me.id))
    and not exists (select 1 from public.calls k where k.ended_at is null and k.state <> 'invited' and m.id in (k.caller_id, k.callee_id))
    and not exists (select 1 from public.calls k where k.caller_id = me.id and k.callee_id = m.id and k.state = 'declined' and k.created_at > now() - interval '1 hour')
    and (pres.want_gender is null or m.gender = pres.want_gender)
    and (pres.want_region is null or m.region_code = pres.want_region)
    and (p.want_gender is null or me.gender = p.want_gender)
    and (p.want_region is null or me.region_code = p.want_region);
$$;

-- Mes appels Live qui sonnent encore, et combien je peux en avoir.
create or replace function public.live_pending() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me text := (auth.uid())::text;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  perform public.calls_expire();
  return jsonb_build_object('ok', true, 'max', public.live_max_ringing(),
    'pending', (select coalesce(jsonb_agg(public.call_view(k.id) order by k.created_at), '[]'::jsonb) from public.calls k
                 where k.caller_id = me and k.context = 'live' and k.state = 'invited'));
end $$;

-- « J'aime » sur un profil du Live = appel vidéo. 5 en même temps (gratuit), 10 (payant).
create or replace function public.live_call(peer text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me text := (auth.uid())::text;
  mine public.members;
  pres public.live_presence;
  other public.members;
  their public.live_presence;
  pending int;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  select * into mine from public.members where id = me;
  if mine.id is null or not mine.onboarded or mine.suspended then return jsonb_build_object('ok', false, 'error', 'not_available'); end if;
  select * into pres from public.live_presence where member_id = me;
  if pres.member_id is null then return jsonb_build_object('ok', false, 'error', 'live_disabled'); end if;
  perform public.calls_expire();
  if exists (select 1 from public.calls k where k.ended_at is null and k.state <> 'invited' and me in (k.caller_id, k.callee_id)) then
    return jsonb_build_object('ok', false, 'error', 'not_allowed');
  end if;
  select count(*) into pending from public.calls k where k.caller_id = me and k.context = 'live' and k.state = 'invited';
  if pending >= public.live_max_ringing() then return jsonb_build_object('ok', false, 'error', 'too_many_calls'); end if;
  select * into other from public.members where id = peer;
  select * into their from public.live_presence where member_id = peer;
  if other.id is null or their.member_id is null or not public.live_can_call(mine, pres, other, their) then
    return jsonb_build_object('ok', false, 'error', 'not_available');
  end if;
  if exists (select 1 from public.calls k where k.ended_at is null and k.caller_id = me and k.callee_id = peer) then
    return public.live_pending();
  end if;
  if to_regprocedure('public.consume_quota(text,text)') is not null then
    begin
      execute 'select public.consume_quota($1, $2)' using me, 'live_call';
    exception when others then
      if sqlerrm = 'quota_exceeded' then return jsonb_build_object('ok', false, 'error', 'quota_reached'); end if;
      raise;
    end;
  end if;
  insert into public.calls (caller_id, callee_id, mode, context) values (me, peer, 'video', 'live');
  return public.live_pending();
end $$;

-- Liste plus longue pour le swipe (jusqu'à 60 profils en ligne, au hasard).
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
    select jsonb_agg(x.j) from (
      select jsonb_build_object(
        'userId', m.id, 'firstName', m.first_name,
        'age', coalesce(extract(year from age(m.birth_date))::int, 18),
        'headline', nullif(m.headline, ''), 'photoUrl', m.photos->0->>'url',
        'regionCode', m.region_code, 'verified', m.verified, 'isDemo', m.is_demo) j
      from public.live_presence p join public.members m on m.id = p.member_id
      where public.live_can_call(mine, pres, m, p)
        and not exists (select 1 from public.calls k where k.ended_at is null and k.caller_id = me and k.callee_id = m.id)
      order by random()
      limit least(greatest(coalesce(max_count, 12), 1), 60)) x), '[]'::jsonb));
end $$;

-- Une sonnerie Live dure 30 s.
create or replace function public.calls_expire() returns void
language sql security definer set search_path = '' as $$
  update public.calls set state = 'expired', ended_at = now(), updated_at = now()
   where state = 'invited' and (created_at < now() - interval '60 seconds'
                                or (context = 'live' and created_at < now() - interval '30 seconds'));
  update public.calls set state = 'ended', ended_at = now(), updated_at = now()
   where ended_at is null and state <> 'invited' and updated_at < now() - interval '60 seconds';
  delete from public.live_presence where updated_at < now() - interval '2 minutes';
$$;

-- Droits : les règles internes ne sont pas appelables, les fonctions du Live le sont par les membres connectés.
revoke execute on function public.live_can_call(public.members, public.live_presence, public.members, public.live_presence) from public, anon, authenticated;
revoke execute on function public.live_max_ringing() from public, anon;
grant execute on function public.live_max_ringing() to authenticated;
revoke execute on function public.live_pending() from public, anon;
grant execute on function public.live_pending() to authenticated;
revoke execute on function public.live_suggestions(int) from public, anon;
grant execute on function public.live_suggestions(int) to authenticated;
revoke execute on function public.live_call(text) from public, anon;
grant execute on function public.live_call(text) to authenticated;
