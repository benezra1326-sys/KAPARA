-- Préparation de la mise en production (3 décembre 2026).
-- 1. Profils de démonstration : cachés aux vrais membres par défaut. Un réglage (app_settings
--    « show_demo_members ») permet de les remontrer depuis l'administration de l'app, par exemple
--    tant qu'une ville compte trop peu de membres. Les administrateurs les voient toujours, pour tester.
-- 2. Alerte de modération : chaque nouveau signalement appelle la fonction report-alert (Telegram).
--    Si l'envoi échoue, le signalement est quand même enregistré.

insert into public.app_settings (key, value) values ('show_demo_members', 'false'::jsonb) on conflict (key) do nothing;

create or replace function public.show_demo_members_on() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select s.value = 'true'::jsonb from public.app_settings s where s.key = 'show_demo_members'), false);
$$;
revoke execute on function public.show_demo_members_on() from public, anon;
grant execute on function public.show_demo_members_on() to authenticated;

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
    and not exists (select 1 from public.blocks b where (b.blocker_id = (auth.uid())::text and b.blocked_id = m.id)
                                                  or (b.blocker_id = m.id and b.blocked_id = (auth.uid())::text))
    and not (coalesce((m.privacy->>'discreet')::boolean, false) and public.member_plan(m) = 'cercle'
             and not exists (select 1 from public.likes l where l.from_id = m.id and l.to_id = (auth.uid())::text));
$function$;
revoke execute on function public.visible_members() from public, anon, authenticated;

create extension if not exists pg_net with schema extensions;

create or replace function public.reports_alert() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  begin
    perform net.http_post(
      url := 'https://gvtixevqemhsahhxiqsr.supabase.co/functions/v1/report-alert',
      body := jsonb_build_object('report_id', new.id),
      headers := '{"content-type": "application/json"}'::jsonb);
  exception when others then
    raise log 'ziv report alert not sent: %', sqlerrm;
  end;
  return new;
end $$;
revoke execute on function public.reports_alert() from public, anon, authenticated;

drop trigger if exists reports_alert on public.reports;
create trigger reports_alert after insert on public.reports for each row execute function public.reports_alert();

-- 3. Gratuit (Avishay, 3/12, remplace la règle du 2/12) : seulement des profils compatibles,
--    dans les deux sens, d'après le « Je recherche » donné à l'inscription. Modifier ce choix
--    et choisir la ville restent réservés à Plus et Cercle (l'app ne propose pas de le changer en gratuit).
create or replace function public.viewer_seeks(me public.members)
returns text[] language sql stable set search_path = '' as $$
  select public.effective_seeks(me);
$$;

-- Live : même règle (le filtre payant de genre et de ville s'ajoute par-dessus).
create or replace function public.live_can_call(me public.members, pres public.live_presence, m public.members, p public.live_presence)
returns boolean language sql stable security definer set search_path = '' as $$
  select p.updated_at > now() - interval '45 seconds'
    and m.id <> me.id and m.onboarded and not m.suspended and not m.is_demo
    and m.gender is not null and m.gender = any(public.effective_seeks(me))
    and (me.gender is null or me.gender = any(public.effective_seeks(m)))
    and not exists (select 1 from public.blocks b where (b.blocker_id = me.id and b.blocked_id = m.id) or (b.blocker_id = m.id and b.blocked_id = me.id))
    and not exists (select 1 from public.calls k where k.ended_at is null and k.state <> 'invited' and m.id in (k.caller_id, k.callee_id))
    and not exists (select 1 from public.calls k where k.caller_id = me.id and k.callee_id = m.id and k.state = 'declined' and k.created_at > now() - interval '1 hour')
    and (pres.want_gender is null or m.gender = pres.want_gender)
    and (pres.want_region is null or m.region_code = pres.want_region)
    and (p.want_gender is null or me.gender = p.want_gender)
    and (p.want_region is null or me.region_code = p.want_region);
$$;
revoke execute on function public.live_can_call(public.members, public.live_presence, public.members, public.live_presence) from public, anon, authenticated;
-- « Je recherche » se modifie librement en gratuit (Avishay, 3/12, fil « Choisir ce qui est gratuit
-- ou payant ») : members.seeks n'a jamais été verrouillé côté base, seule l'app le cachait.
