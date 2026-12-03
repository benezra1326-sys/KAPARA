-- ZIV : les demandes du Live restent actives pendant un appel (Avishay, 03/12/2026).
-- Quand quelqu'un répond, mes autres demandes ne sont plus annulées : elles sont mises en attente
-- (elles ne sonnent plus chez l'autre et n'expirent pas) tant que je suis en appel, puis sonnent
-- de nouveau 30 s quand je raccroche. En revenant au Live, je vois aussi ce qu'il s'est passé :
-- qui a refusé, qui n'a pas répondu. Toujours 5 demandes en même temps en gratuit (10 en payant).

-- Une personne est-elle en appel en ce moment ?
create or replace function public.in_call(member text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.calls k where k.ended_at is null and k.state <> 'invited' and member in (k.caller_id, k.callee_id));
$$;
revoke execute on function public.in_call(text) from public, anon, authenticated;

-- La vue d'un appel dit aussi si une demande Live est en attente (l'appelant est déjà en appel).
create or replace function public.call_view(call_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'callId', c.id, 'state', c.state, 'mode', c.mode, 'context', c.context,
    'direction', case when c.caller_id = (auth.uid())::text then 'outgoing' else 'incoming' end,
    'videoRequestedBy', case when c.video_requested_by is null then null
                             when c.video_requested_by = (auth.uid())::text then 'me' else 'peer' end,
    'conversationId', c.conversation_id,
    'startedAt', c.answered_at,
    'onHold', c.state = 'invited' and c.context = 'live' and public.in_call(c.caller_id),
    'peer', jsonb_build_object(
      'userId', o.id, 'firstName', o.first_name,
      'age', coalesce(extract(year from age(o.birth_date))::int, 18),
      'headline', nullif(o.headline, ''), 'photoUrl', o.photos->0->>'url',
      'regionCode', o.region_code,
      'verified', o.verified, 'isDemo', o.is_demo))
  from public.calls c
  join public.members o on o.id = case when c.caller_id = (auth.uid())::text then c.callee_id else c.caller_id end
  where c.id = call_id and (auth.uid())::text in (c.caller_id, c.callee_id);
$$;

-- Expiration : une demande Live sonne 30 s, mais le temps s'arrête tant que l'appelant est en appel.
create or replace function public.calls_expire() returns void
language sql security definer set search_path = '' as $$
  update public.calls set state = 'expired', ended_at = now(), updated_at = now()
   where state = 'invited'
     and ((context is distinct from 'live' and created_at < now() - interval '60 seconds')
          or (context = 'live' and updated_at < now() - interval '30 seconds' and not public.in_call(caller_id)));
  update public.calls set state = 'ended', ended_at = now(), updated_at = now()
   where ended_at is null and state <> 'invited' and updated_at < now() - interval '60 seconds';
  -- Plus de ménage de live_presence ici : une présence de plus de 45 s est déjà ignorée
  -- (live_can_call), et live_here la remet à jour. Une ligne au plus par membre.
$$;

-- Répondre : les autres demandes Live des deux personnes sont mises en attente, pas annulées.
-- On ne peut pas prendre une demande dont l'appelant est déjà en appel (« peer_busy »).
create or replace function public.call_respond(call_id uuid, accept boolean, with_video boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me text := (auth.uid())::text;
  c public.calls;
begin
  perform public.calls_expire();
  select * into c from public.calls k where k.id = call_id for update;
  if c.id is null or c.callee_id <> me or c.state <> 'invited' then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  if not accept then
    update public.calls set state = 'declined', ended_at = now(), updated_at = now() where id = c.id;
    return jsonb_build_object('ok', true);
  end if;
  if public.in_call(c.caller_id) then
    return jsonb_build_object('ok', false, 'error', 'peer_busy');
  end if;
  update public.calls set state = case when c.mode = 'video' and with_video then 'video_on' else 'connected' end,
                          answered_at = now(), updated_at = now()
   where id = c.id;
  -- Ce qui sonnait chez l'une ou l'autre personne s'arrête (elles ne peuvent pas répondre en appel).
  update public.calls set state = 'expired', ended_at = now(), updated_at = now()
   where id <> c.id and state = 'invited' and callee_id in (c.caller_id, c.callee_id);
  -- Leurs propres demandes Live restent actives, en attente : la mise à jour prévient l'autre côté.
  update public.calls set updated_at = now()
   where id <> c.id and state = 'invited' and context = 'live' and caller_id in (c.caller_id, c.callee_id);
  -- Les demandes qui ne sont pas du Live (appel avec un match) s'arrêtent comme avant.
  update public.calls set state = 'expired', ended_at = now(), updated_at = now()
   where id <> c.id and state = 'invited' and context is distinct from 'live' and caller_id in (c.caller_id, c.callee_id);
  return jsonb_build_object('ok', true);
end $$;

-- Raccrocher : mes demandes Live en attente sonnent de nouveau (30 s), pour les deux personnes.
create or replace function public.call_end(call_id uuid, reason text default 'ended') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me text := (auth.uid())::text;
  c public.calls;
begin
  select * into c from public.calls k where k.id = call_id for update;
  if c.id is null or me not in (c.caller_id, c.callee_id) then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  if c.ended_at is null then
    update public.calls
       set state = case when c.state = 'invited' and reason = 'expired' then 'expired'
                        when c.state = 'invited' and me = c.callee_id then 'declined'
                        else 'ended' end,
           ended_at = now(), updated_at = now()
     where id = c.id;
    if c.state <> 'invited' then
      update public.calls set updated_at = now()
       where id <> c.id and state = 'invited' and context = 'live' and caller_id in (c.caller_id, c.callee_id);
    end if;
  end if;
  return jsonb_build_object('ok', true);
end $$;

-- Mes demandes Live : celles qui sonnent (ou en attente), et ce qu'il s'est passé pour les autres
-- dans les 15 dernières minutes (refus, pas de réponse).
create or replace function public.live_pending() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me text := (auth.uid())::text;
begin
  if me is null then raise exception 'not_signed_in'; end if;
  perform public.calls_expire();
  return jsonb_build_object('ok', true, 'max', public.live_max_ringing(),
    'pending', (select coalesce(jsonb_agg(public.call_view(k.id) order by k.created_at), '[]'::jsonb) from public.calls k
                 where k.caller_id = me and k.context = 'live' and k.state = 'invited'),
    'recent', (select coalesce(jsonb_agg(public.call_view(x.id) order by x.ended_at desc), '[]'::jsonb) from (
                 select k.id, k.ended_at from public.calls k
                  where k.caller_id = me and k.context = 'live' and k.state in ('declined', 'expired')
                    and k.ended_at > now() - interval '15 minutes'
                    and not exists (select 1 from public.calls n where n.caller_id = me and n.callee_id = k.callee_id and n.created_at > k.created_at)
                  order by k.ended_at desc limit 10) x));
end $$;
