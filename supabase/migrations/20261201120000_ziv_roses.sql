-- ZIV : les roses (façon Hinge).
--
-- Une rose est un j'aime mis en avant : il passe en tête de « Ils vous ont remarqué », avec
-- une présentation à part, et la personne le voit même sans formule payante.
-- Chaque membre reçoit 1 rose gratuite par mois (mois calendaire, heure locale du membre,
-- non cumulable) ; il peut en acheter d'autres, qui n'expirent pas.
-- Ordre de la file « Ils vous ont remarqué » : roses d'abord, puis les j'aime des membres
-- Plus et Cercle, puis les autres, chaque groupe du plus récent au plus ancien.
--
-- Une rose ne consomme pas de réaction du jour. Elle ne s'envoie que par send_rose(), qui
-- la décompte ; le client ne peut ni écrire likes.rose ni créditer son solde.
-- Paiement : simulé dans la démo (buy_roses_demo). Les achats Apple passeront plus tard par
-- une fonction serveur qui vérifie le reçu puis appelle grant_roses().

-- ── Le j'aime porte la rose ───────────────────────────────────────────────
alter table public.likes add column rose boolean not null default false;

-- Solde de roses : la rose gratuite du mois et les roses achetées.
create table public.rose_wallets (
  member_id text primary key references public.members(id) on delete cascade,
  free_used_month text,                       -- 'YYYY-MM' du dernier mois où la rose gratuite a servi
  bought int not null default 0 check (bought >= 0),
  updated_at timestamptz not null default now()
);
alter table public.rose_wallets enable row level security;
create policy "roses : mon solde" on public.rose_wallets for select to authenticated
  using (member_id = (select auth.uid())::text or (select public.is_admin()));
-- Aucune écriture directe : seules les fonctions ci-dessous écrivent.

-- Journal des achats et crédits (démo, Apple, administrateur).
create table public.rose_purchases (
  id uuid primary key default gen_random_uuid(),
  member_id text not null references public.members(id) on delete cascade,
  quantity int not null check (quantity > 0),
  source text not null check (source in ('demo', 'apple', 'admin')),
  reference text check (char_length(reference) <= 200),   -- identifiant de transaction Apple, plus tard
  created_at timestamptz not null default now()
);
alter table public.rose_purchases enable row level security;
create policy "roses : mes achats" on public.rose_purchases for select to authenticated
  using (member_id = (select auth.uid())::text or (select public.is_admin()));

-- Mois en cours dans le fuseau du membre.
create function public.member_month(who text) returns text
language sql stable security definer set search_path = '' as $$
  select to_char(public.member_today((select timezone from public.members where id = who)), 'YYYY-MM');
$$;

-- ── Le client ne pose jamais la rose lui-même ─────────────────────────────
-- (déclencheur « likes_a_rose_guard » : passe avant « likes_quota », par ordre alphabétique)
create function public.likes_rose_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(current_setting('ziv.rose_write', true), '') <> 'on' then
    new.rose := case when tg_op = 'UPDATE' then old.rose else false end;
  end if;
  return new;
end $$;
create trigger likes_a_rose_guard before insert or update on public.likes
  for each row execute function public.likes_rose_guard();

-- Une rose ne compte pas dans les réactions du jour.
create or replace function public.likes_quota() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and new.from_id = (auth.uid())::text and not new.rose
     and not exists (select 1 from public.likes l where l.from_id = new.from_id and l.to_id = new.to_id) then
    perform public.consume_quota(new.from_id, 'like');
  end if;
  return new;
end $$;

-- ── Mon solde ─────────────────────────────────────────────────────────────
create function public.my_roses() returns jsonb
language sql stable security definer set search_path = '' as $$
  with me as (select id, timezone from public.members where id = (auth.uid())::text),
       w as (select * from public.rose_wallets where member_id = (auth.uid())::text),
       m as (select public.member_today((select timezone from me)) as today)
  select jsonb_build_object(
    'free', case when public.is_admin() then 1
                 when coalesce((select free_used_month from w), '') = to_char(m.today, 'YYYY-MM') then 0 else 1 end,
    'bought', coalesce((select bought from w), 0),
    'freePerMonth', 1,
    'nextFreeAt', ((date_trunc('month', m.today::timestamp) + interval '1 month')
                   at time zone coalesce(nullif((select timezone from me), ''), 'UTC'))
  ) from m;
$$;

-- ── Envoyer une rose ──────────────────────────────────────────────────────
-- Sur une photo ou une réponse précise, avec un mot facultatif, comme un j'aime.
-- Si un j'aime existait déjà vers cette personne, il devient une rose.
create function public.send_rose(to_member text, target jsonb, comment text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me text := (auth.uid())::text;
  month text;
  w public.rose_wallets;
  paid_with text;
  conv uuid;
begin
  if me is null then raise exception 'signed_out' using errcode = '42501'; end if;
  if to_member is null or to_member = me then raise exception 'invalid_target' using errcode = '22023'; end if;
  if comment is not null and char_length(comment) > 200 then raise exception 'comment_too_long' using errcode = '22023'; end if;
  if not exists (select 1 from public.visible_members() v where v.id = to_member) then
    raise exception 'not_visible' using errcode = '42501';
  end if;
  if exists (select 1 from public.likes l where l.from_id = me and l.to_id = to_member and l.rose) then
    raise exception 'rose_already_sent' using errcode = 'P0001';
  end if;

  month := public.member_month(me);
  insert into public.rose_wallets (member_id) values (me) on conflict (member_id) do nothing;
  select * into w from public.rose_wallets where member_id = me for update;

  if public.is_admin() then
    paid_with := 'admin';
  elsif coalesce(w.free_used_month, '') <> month then
    update public.rose_wallets set free_used_month = month, updated_at = now() where member_id = me;
    paid_with := 'free';
  elsif w.bought > 0 then
    update public.rose_wallets set bought = bought - 1, updated_at = now() where member_id = me;
    paid_with := 'bought';
  else
    raise exception 'no_roses' using errcode = 'P0001', hint = 'rose';
  end if;

  perform set_config('ziv.rose_write', 'on', true);
  insert into public.likes (from_id, to_id, target, comment, rose)
  values (me, to_member, coalesce(target, '{}'::jsonb), nullif(trim(comment), ''), true)
  on conflict (from_id, to_id) do update
    set rose = true, target = excluded.target, comment = coalesce(excluded.comment, public.likes.comment), created_at = now();
  perform set_config('ziv.rose_write', 'off', true);

  select c.id into conv from public.conversations c where c.a_id = least(me, to_member) and c.b_id = greatest(me, to_member);
  return jsonb_build_object('matched', conv is not null, 'conversationId', conv, 'paidWith', paid_with, 'roses', public.my_roses());
end $$;

-- ── Créditer des roses ────────────────────────────────────────────────────
-- Achat vérifié (Apple, plus tard, par le serveur) ou cadeau de l'administrateur.
create function public.grant_roses(member text, quantity int, source text, reference text default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not (public.is_admin() or coalesce(auth.role(), '') = 'service_role') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if quantity is null or quantity < 1 or quantity > 100 then raise exception 'invalid_quantity' using errcode = '22023'; end if;
  if source not in ('apple', 'admin') then raise exception 'invalid_source' using errcode = '22023'; end if;
  insert into public.rose_wallets (member_id, bought) values (member, quantity)
    on conflict (member_id) do update set bought = public.rose_wallets.bought + excluded.bought, updated_at = now();
  insert into public.rose_purchases (member_id, quantity, source, reference) values (member, quantity, source, reference);
end $$;

-- Achat simulé (démo) : un des trois lots proposés, aucun paiement.
create function public.buy_roses_demo(quantity int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me text := (auth.uid())::text;
begin
  if me is null then raise exception 'signed_out' using errcode = '42501'; end if;
  if quantity not in (1, 3, 12) then raise exception 'invalid_pack' using errcode = '22023'; end if;
  insert into public.rose_wallets (member_id, bought) values (me, quantity)
    on conflict (member_id) do update set bought = public.rose_wallets.bought + excluded.bought, updated_at = now();
  insert into public.rose_purchases (member_id, quantity, source) values (me, quantity, 'demo');
  return public.my_roses();
end $$;

-- ── « Ils vous ont remarqué » : roses, puis membres payants, puis les autres ──
create or replace function public.likes_received() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('from', public.public_card(m, (auth.uid())::text), 'target', l.target,
    'comment', l.comment, 'createdAt', l.created_at, 'rose', l.rose)
    order by l.rose desc, (public.member_plan(m) <> 'free') desc, l.created_at desc), '[]'::jsonb)
  from public.likes l join public.visible_members() m on m.id = l.from_id
  where l.to_id = (auth.uid())::text
    and not exists (select 1 from public.likes back where back.from_id = l.to_id and back.to_id = l.from_id);
$$;

-- Le nombre pour tous ; les roses visibles par tous (comme sur Hinge) ; le reste avec Plus ou Cercle.
create or replace function public.likes_inbox() returns jsonb
language sql stable security definer set search_path = '' as $$
  with r as (select public.likes_received() as items),
       p as (select see_likes from public.plans where id = public.my_plan_id())
  select jsonb_build_object(
    'count', jsonb_array_length(r.items),
    'roses', (select count(*) from jsonb_array_elements(r.items) e where (e->>'rose')::boolean),
    'locked', not p.see_likes,
    'items', case when p.see_likes then r.items
                  else coalesce((select jsonb_agg(e) from jsonb_array_elements(r.items) e where (e->>'rose')::boolean), '[]'::jsonb) end)
  from r, p;
$$;

-- ── Droits ─────────────────────────────────────────────────────────────────
revoke execute on function public.member_month(text) from public, anon, authenticated;
revoke execute on function public.likes_rose_guard() from public, anon, authenticated;
revoke execute on function public.likes_quota() from public, anon, authenticated;
revoke execute on function public.likes_received() from public, anon, authenticated;
revoke execute on function public.grant_roses(text, int, text, text) from public, anon;
grant execute on function public.grant_roses(text, int, text, text) to authenticated, service_role;
do $$ declare f text; begin
  foreach f in array array['public.my_roses()', 'public.send_rose(text, jsonb, text)', 'public.buy_roses_demo(int)', 'public.likes_inbox()'] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
