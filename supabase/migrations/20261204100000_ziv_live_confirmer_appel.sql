-- ZIV : dans le Live, l'appel ne démarre plus tout seul (Avishay, 03/12/2026).
-- Je like un profil, la demande sonne chez l'autre. Si l'autre accepte, je reçois à mon tour
-- l'appel et je le confirme (ou je refuse) : rien n'est validé automatiquement.
-- Toujours 5 demandes en même temps en gratuit (10 en payant).
--
-- Nouvel état « accepted » : l'autre a dit oui, j'ai 30 s pour confirmer.

alter table public.calls drop constraint if exists calls_state_check;
alter table public.calls add constraint calls_state_check
  check (state = any (array['invited', 'accepted', 'connected', 'video_requested', 'video_on', 'declined', 'expired', 'ended']));
-- Ce que la personne appelée a choisi en acceptant (caméra ou non), appliqué à la confirmation.
alter table public.calls add column if not exists answer_video boolean not null default false;

-- Expiration : une acceptation non confirmée en 30 s s'arrête (sans compter comme un refus).
create or replace function public.calls_expire() returns void
language sql security definer set search_path = '' as $$
  update public.calls set state = 'expired', ended_at = now(), updated_at = now()
   where state = 'invited'
     and ((context is distinct from 'live' and created_at < now() - interval '60 seconds')
          or (context = 'live' and updated_at < now() - interval '30 seconds' and not public.in_call(caller_id)));
  update public.calls set state = 'ended', ended_at = now(), updated_at = now()
   where ended_at is null and state = 'accepted' and updated_at < now() - interval '30 seconds';
  update public.calls set state = 'ended', ended_at = now(), updated_at = now()
   where ended_at is null and state not in ('invited', 'accepted') and updated_at < now() - interval '60 seconds';
$$;

-- Répondre : dans le Live, accepter met l'appel en « accepted » ; l'appelant doit confirmer.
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
  if c.context = 'live' then
    update public.calls set state = 'accepted', answer_video = coalesce(with_video, false), updated_at = now() where id = c.id;
  else
    update public.calls set state = case when c.mode = 'video' and with_video then 'video_on' else 'connected' end,
                            answered_at = now(), updated_at = now()
     where id = c.id;
  end if;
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

-- Confirmer (ou refuser) l'appel que l'autre vient d'accepter. Seul l'appelant le peut.
create or replace function public.call_confirm(call_id uuid, accept boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me text := (auth.uid())::text;
  c public.calls;
begin
  perform public.calls_expire();
  select * into c from public.calls k where k.id = call_id for update;
  if c.id is null or c.caller_id <> me or c.state <> 'accepted' then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;
  if not accept then
    update public.calls set state = 'ended', ended_at = now(), updated_at = now() where id = c.id;
    -- Mes autres demandes et celles de l'autre sonnent de nouveau.
    update public.calls set updated_at = now()
     where id <> c.id and state = 'invited' and context = 'live' and caller_id in (c.caller_id, c.callee_id);
    return jsonb_build_object('ok', true);
  end if;
  update public.calls set state = case when c.mode = 'video' and c.answer_video then 'video_on' else 'connected' end,
                          answered_at = now(), updated_at = now()
   where id = c.id;
  return jsonb_build_object('ok', true);
end $$;
revoke execute on function public.call_confirm(uuid, boolean) from public, anon;
grant execute on function public.call_confirm(uuid, boolean) to authenticated;
