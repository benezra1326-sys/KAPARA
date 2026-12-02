-- ZIV : messages directs (écrire à un profil sans match) et crédits.
-- Règle (Avishay, 01/12) : écrire directement à quelqu'un sans match est inclus
-- dans Plus et Cercle. En gratuit, chaque message direct coûte 1 crédit ; les
-- crédits s'achètent par packs (paiement simulé tant qu'aucun achat Apple n'est
-- vérifié par le serveur). Répondre à quelqu'un qui vous a écrit reste gratuit,
-- comme écrire à ses matchs.
-- Anti-harcèlement : tant que la personne n'a pas répondu, on ne peut pas lui
-- envoyer un deuxième message (payé ou non).

-- ── Formules : message direct inclus ? ──────────────────────────────────────
alter table public.plans add column if not exists direct_messages boolean not null default false;
update public.plans set direct_messages = (id in ('plus', 'cercle'));

-- ── Conversations ouvertes par un message direct ──────────────────────────
-- Une conversation ouverte par un message direct garde origin = 'other' (contrainte
-- inchangée) et porte opened_by = celui qui a écrit en premier ; l'app la voit 'direct'.
alter table public.conversations add column if not exists opened_by text references public.members(id) on delete set null;

-- Celui qui a ouvert un message direct attend une réponse avant d'écrire à nouveau.
create or replace function public.direct_awaiting_reply(conv public.conversations, who text) returns boolean
language sql stable security definer set search_path = '' as $$
  select conv.opened_by is not null and conv.opened_by = who
     and not exists (select 1 from public.messages m where m.conversation_id = conv.id and m.sender_id <> who);
$$;
revoke execute on function public.direct_awaiting_reply(public.conversations, text) from public, anon;
grant execute on function public.direct_awaiting_reply(public.conversations, text) to authenticated;

alter policy "messages : participant écrit si ouverte" on public.messages
  with check (sender_id = (select auth.uid())::text and exists (
    select 1 from public.conversations c where c.id = conversation_id and c.closed_at is null
      and (select auth.uid())::text in (c.a_id, c.b_id)
      and not public.direct_awaiting_reply(c, (select auth.uid())::text)));

-- ── Crédits ───────────────────────────────────────────────────────────────
create table if not exists public.credit_wallets (
  member_id text primary key references public.members(id) on delete cascade,
  balance integer not null default 0 check (balance >= 0),
  updated_at timestamptz not null default now()
);
alter table public.credit_wallets enable row level security;
create policy "crédits : je lis mon solde" on public.credit_wallets for select to authenticated
  using (member_id = (select auth.uid())::text or (select public.is_admin()));
-- Aucune écriture directe : seulement par les fonctions ci-dessous.

create table if not exists public.credit_moves (
  id uuid primary key default gen_random_uuid(),
  member_id text not null references public.members(id) on delete cascade,
  delta integer not null check (delta <> 0),
  -- demo : achat simulé ; apple : achat vérifié ; admin : don ; direct_message : dépense
  source text not null check (source in ('demo', 'apple', 'admin', 'direct_message')),
  reference text,
  created_at timestamptz not null default now()
);
create index if not exists credit_moves_member_idx on public.credit_moves (member_id, created_at desc);
alter table public.credit_moves enable row level security;
create policy "crédits : je lis mes mouvements" on public.credit_moves for select to authenticated
  using (member_id = (select auth.uid())::text or (select public.is_admin()));

-- Packs vendus (même valeurs que CREDIT_PACKS dans @kapara/config).
create or replace function public.credit_pack_ok(quantity integer) returns boolean
language sql immutable set search_path = '' as $$ select quantity in (5, 15, 40); $$;

create or replace function public.my_credits() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'balance', coalesce((select balance from public.credit_wallets where member_id = (auth.uid())::text), 0),
    'directIncluded', public.is_admin() or coalesce((select p.direct_messages from public.plans p where p.id = public.my_plan_id()), false),
    'directCost', 1
  );
$$;
revoke execute on function public.my_credits() from public, anon;
grant execute on function public.my_credits() to authenticated;

-- Achat simulé (démo et bêta) : annoncé comme tel dans l'app.
create or replace function public.buy_credits_demo(quantity integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me text := (auth.uid())::text;
begin
  if me is null then raise exception 'signed_out' using errcode = '42501'; end if;
  if not public.credit_pack_ok(quantity) then raise exception 'invalid_pack' using errcode = '22023'; end if;
  insert into public.credit_wallets (member_id, balance) values (me, quantity)
    on conflict (member_id) do update set balance = public.credit_wallets.balance + excluded.balance, updated_at = now();
  insert into public.credit_moves (member_id, delta, source) values (me, quantity, 'demo');
  return public.my_credits();
end $$;
revoke execute on function public.buy_credits_demo(integer) from public, anon;
grant execute on function public.buy_credits_demo(integer) to authenticated;

-- Crochet pour les vrais achats (reçu Apple vérifié côté serveur) et les dons de l'administrateur.
create or replace function public.grant_credits(member text, quantity integer, source text, reference text default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not (public.is_admin() or coalesce(auth.role(), '') = 'service_role') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if quantity is null or quantity < 1 or quantity > 500 then raise exception 'invalid_quantity' using errcode = '22023'; end if;
  if source not in ('apple', 'admin') then raise exception 'invalid_source' using errcode = '22023'; end if;
  if source = 'apple' and reference is not null and exists (select 1 from public.credit_moves m where m.source = 'apple' and m.reference = grant_credits.reference) then
    return; -- même reçu déjà crédité
  end if;
  insert into public.credit_wallets (member_id, balance) values (member, quantity)
    on conflict (member_id) do update set balance = public.credit_wallets.balance + excluded.balance, updated_at = now();
  insert into public.credit_moves (member_id, delta, source, reference) values (member, quantity, source, reference);
end $$;
revoke execute on function public.grant_credits(text, integer, text, text) from public, anon;
grant execute on function public.grant_credits(text, integer, text, text) to authenticated, service_role;

-- ── Envoyer un message direct ─────────────────────────────────────────────
-- Conversation déjà ouverte (match, Live, message reçu) : simple message, gratuit.
-- Sinon : ouvre une conversation « direct ». Plus, Cercle, admin : inclus.
-- Gratuit : 1 crédit, refusé avec 'credits_required' si le solde est vide.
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
    -- Conversation déjà ouverte : on y écrit comme d'habitude (gratuit).
    if conv.closed_at is not null then raise exception 'conversation_closed' using errcode = 'P0001'; end if;
    if public.direct_awaiting_reply(conv, me) then raise exception 'wait_for_reply' using errcode = 'P0001'; end if;
  else
    -- Nouveau message direct : seulement vers un profil visible, jamais un profil de démonstration.
    if not exists (select 1 from public.visible_members() v where v.id = to_member) then
      raise exception 'not_visible' using errcode = '42501';
    end if;
    if exists (select 1 from public.members where id = to_member and is_demo) then
      raise exception 'demo_profile' using errcode = 'P0001';
    end if;
    included := public.is_admin() or coalesce((select p.direct_messages from public.plans p where p.id = public.my_plan_id()), false);
    if included then
      paid := 'plan';
    else
      insert into public.credit_wallets (member_id) values (me) on conflict (member_id) do nothing;
      select balance into bal from public.credit_wallets where member_id = me for update;
      if bal < 1 then raise exception 'credits_required' using errcode = 'P0001', hint = 'direct'; end if;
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
revoke execute on function public.send_direct_message(text, text) from public, anon;
grant execute on function public.send_direct_message(text, text) to authenticated;

-- ── Liste des conversations : on sait qui a ouvert un message direct ──────
create or replace function public.my_conversations() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(x order by x->>'sortAt' desc), '[]'::jsonb) from (
    select jsonb_build_object(
      'id', c.id, 'origin', case when c.opened_by is not null then 'direct' else c.origin end, 'createdAt', c.created_at, 'closed', c.closed_at is not null,
      'other', jsonb_build_object('id', o.id, 'firstName', o.first_name, 'photoUrl', o.photos->0->>'url', 'isDemo', o.is_demo),
      'lastMessage', (select jsonb_build_object('id', mm.id, 'senderId', mm.sender_id, 'mine', mm.sender_id = (auth.uid())::text,
                        'body', mm.body, 'createdAt', mm.created_at)
                      from public.messages mm where mm.conversation_id = c.id order by mm.created_at desc limit 1),
      'direct', case when c.opened_by is not null then jsonb_build_object(
                  'openedByMe', c.opened_by = (auth.uid())::text,
                  'awaitingReply', public.direct_awaiting_reply(c, (auth.uid())::text)) end,
      'sortAt', coalesce((select max(mm.created_at) from public.messages mm where mm.conversation_id = c.id), c.created_at)
    ) x
    from public.conversations c
    join public.members o on o.id = case when c.a_id = (auth.uid())::text then c.b_id else c.a_id end
    where (auth.uid())::text in (c.a_id, c.b_id) and c.closed_at is null
      and not exists (select 1 from public.blocks b where (b.blocker_id = (auth.uid())::text and b.blocked_id = o.id)
                                                    or (b.blocker_id = o.id and b.blocked_id = (auth.uid())::text))
  ) s;
$$;
revoke execute on function public.my_conversations() from public, anon;
grant execute on function public.my_conversations() to authenticated;
