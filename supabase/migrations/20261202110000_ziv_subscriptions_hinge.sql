-- ZIV : abonnements façon Hinge (Avishay, 02/12/2026).
-- Deux niveaux payants (Plus, Cercle), quatre durées : 1 semaine, 1, 3 ou 6 mois.
-- Les roses restent vendues à l'unité (rose_wallets, inchangé).
-- Les crédits de messages ne sont plus vendus : écrire sans match est réservé à
-- Plus et Cercle. Les crédits déjà achetés restent utilisables jusqu'à épuisement.

-- ── Paiement simulé (démo) avec une durée ────────────────────────────────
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
  return public.my_plan();
end $$;
revoke execute on function public.subscribe_demo_term(text, text) from public, anon;
grant execute on function public.subscribe_demo_term(text, text) to authenticated;

-- ── Crédits : plus de vente ───────────────────────────────────────────────
create or replace function public.buy_credits_demo(quantity integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  raise exception 'credits_retired' using errcode = 'P0001', hint = 'direct';
end $$;

-- ── Message direct : abonnement, ou crédit restant d'avant le 02/12 ──────
create or replace function public.send_direct_message(to_member text, body text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me text := (auth.uid())::text;
  txt text := btrim(coalesce(body, ''));
  conv public.conversations;
  included boolean;
  bal int;
  paid text := 'none';
  msg uuid;
begin
  if me is null then raise exception 'signed_out' using errcode = '42501'; end if;
  if to_member is null or to_member = me then raise exception 'invalid_target' using errcode = '22023'; end if;
  if char_length(txt) < 1 or char_length(txt) > 2000 then raise exception 'invalid_body' using errcode = '22023'; end if;
  if not exists (select 1 from public.members where id = me and onboarded and not suspended) then
    raise exception 'profile_incomplete' using errcode = '42501';
  end if;
  if exists (select 1 from public.blocks b where (b.blocker_id = me and b.blocked_id = to_member) or (b.blocker_id = to_member and b.blocked_id = me)) then
    raise exception 'not_visible' using errcode = '42501';
  end if;
  select * into conv from public.conversations c where c.a_id = least(me, to_member) and c.b_id = greatest(me, to_member) for update;
  if found then
    if conv.closed_at is not null then raise exception 'conversation_closed' using errcode = 'P0001'; end if;
    if public.direct_awaiting_reply(conv, me) then raise exception 'wait_for_reply' using errcode = 'P0001'; end if;
  else
    if not exists (select 1 from public.visible_members() v where v.id = to_member) then
      raise exception 'not_visible' using errcode = '42501';
    end if;
    if exists (select 1 from public.members where id = to_member and is_demo) then
      raise exception 'demo_profile' using errcode = 'P0001';
    end if;
    included := public.plan_admin() or coalesce((select p.direct_messages from public.plans p where p.id = public.my_plan_id()), false);
    if included then
      paid := 'plan';
    else
      select balance into bal from public.credit_wallets where member_id = me for update;
      if coalesce(bal, 0) < 1 then raise exception 'premium_required' using errcode = 'P0001', hint = 'direct'; end if;
      update public.credit_wallets set balance = balance - 1, updated_at = now() where member_id = me;
      insert into public.credit_moves (member_id, delta, source, reference) values (me, -1, 'direct_message', to_member);
      paid := 'credit';
    end if;
    insert into public.conversations (a_id, b_id, origin, opened_by)
    values (least(me, to_member), greatest(me, to_member), 'other', me)
    returning * into conv;
  end if;
  insert into public.messages (conversation_id, sender_id, body) values (conv.id, me, txt) returning id into msg;
  return jsonb_build_object('conversationId', conv.id, 'messageId', msg, 'paidWith', paid, 'credits', public.my_credits());
end $$;
