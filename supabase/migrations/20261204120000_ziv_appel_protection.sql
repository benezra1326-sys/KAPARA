-- ZIV — Protection des appels vidéo contre la nudité (Avishay, 04/12/2026).
--
-- La détection tourne sur le téléphone : aucune image n'est envoyée ici.
-- L'app prévient seulement le serveur qu'un contenu à caractère sexuel a été vu :
--   who = 'self' : sur ma propre caméra (mon téléphone l'a coupée) ;
--   who = 'peer' : sur la vidéo de l'autre personne (masquée chez moi).
-- Chaque alerte : journal de sécurité + signalement visible dans Admin.
-- Si ça se répète (2 appels différents vus par le téléphone de la personne elle-même,
-- ou 2 personnes différentes en 30 jours), le profil passe « en relecture » :
-- invisible et sans Live jusqu'à ce qu'Avishay le valide ou le refuse (Admin > Confiance).

create table if not exists public.call_guard_events (
  id bigint generated always as identity primary key,
  -- Journal : pas de clé étrangère, il garde la trace même si l'appel ou le compte disparaît.
  call_id uuid not null,
  offender_id text not null,
  reporter_id text not null,
  who text not null check (who in ('self', 'peer')),
  at timestamptz not null default now(),
  unique (call_id, offender_id, who)
);
create index if not exists call_guard_events_offender on public.call_guard_events (offender_id, at desc);
alter table public.call_guard_events enable row level security;
revoke all on public.call_guard_events from anon, authenticated;
grant select on public.call_guard_events to authenticated;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'call_guard_events') then
    create policy "protection appels : admin lit" on public.call_guard_events for select to authenticated using ((select public.is_admin()));
  end if;
end $$;

create or replace function public.call_guard_flag(call_id uuid, who text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me text := (auth.uid())::text;
  c public.calls;
  other text;
  offender text;
  fresh boolean;
  self_calls int;
  reporters int;
begin
  if me is null or who not in ('self', 'peer') then return jsonb_build_object('ok', false, 'error', 'not_allowed'); end if;
  select * into c from public.calls k where k.id = call_guard_flag.call_id;
  if c.id is null or me not in (c.caller_id, c.callee_id) then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  other := case when me = c.caller_id then c.callee_id else c.caller_id end;
  offender := case when who = 'self' then me else other end;

  insert into public.call_guard_events (call_id, offender_id, reporter_id, who)
  values (c.id, offender, me, who) on conflict do nothing;
  fresh := found;
  if not fresh then return jsonb_build_object('ok', true); end if;

  insert into public.security_events (kind, member_id, details)
  values ('call_nudity', offender, jsonb_build_object('call', c.id, 'who', who, 'by', me));

  -- Un signalement par appel, au nom de la personne en face, pour la file Admin.
  if not exists (select 1 from public.reports r where r.reported_id = offender and r.context = 'conversation'
                   and r.reason = 'inappropriate_content' and r.details like 'Détection automatique%' and r.created_at > now() - interval '2 hours'
                   and r.reporter_id = case when who = 'self' then other else me end) then
    begin
    insert into public.reports (reporter_id, reported_id, reason, details, context)
    values (case when who = 'self' then other else me end, offender, 'inappropriate_content',
            case when who = 'self' then 'Détection automatique : contenu à caractère sexuel sur sa propre caméra pendant un appel vidéo (caméra coupée).'
                 else 'Détection automatique : contenu à caractère sexuel vu sur sa vidéo pendant un appel (vidéo masquée).' end,
            'conversation');
    exception when others then null; -- plafond de signalements atteint : l'alerte reste au journal
    end;
  end if;

  select count(distinct e.call_id) into self_calls from public.call_guard_events e
   where e.offender_id = offender and e.who = 'self' and e.at > now() - interval '30 days';
  select count(distinct e.reporter_id) into reporters from public.call_guard_events e
   where e.offender_id = offender and e.who = 'peer' and e.at > now() - interval '30 days';
  if self_calls >= 2 or reporters >= 2 then
    insert into public.member_reviews (member_id, status) values (offender, 'pending')
    on conflict (member_id) do update set status = 'pending', decided_at = null, decided_by = null
      where public.member_reviews.status = 'approved';
    insert into public.security_events (kind, member_id, details)
    values ('call_nudity_review', offender, jsonb_build_object('selfCalls', self_calls, 'reporters', reporters));
  end if;
  return jsonb_build_object('ok', true);
end $$;
revoke execute on function public.call_guard_flag(uuid, text) from public, anon;
grant execute on function public.call_guard_flag(uuid, text) to authenticated;
