-- ZIV, 3/12/2026 (Avishay, fil « Choisir ce qui est gratuit ou payant ») : en gratuit,
-- « Ils vous ont remarqué » montre les likes un par un, comme sur Hinge. Les roses restent
-- visibles par tous ; Plus et Cercle voient tout d'un coup. Pour passer au suivant, on répond
-- (like en retour : la conversation s'ouvre) ou on passe (« Pas pour moi »).

alter table public.likes add column if not exists passed_at timestamptz;

-- Likes reçus, sans ceux auxquels j'ai déjà répondu ou que j'ai passés.
create or replace function public.likes_received() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('from', public.public_card(m, (auth.uid())::text), 'target', l.target,
    'comment', l.comment, 'createdAt', l.created_at, 'rose', l.rose)
    order by l.rose desc, (public.member_plan(m) <> 'free') desc, l.created_at desc), '[]'::jsonb)
  from public.likes l join public.visible_members() m on m.id = l.from_id
  where l.to_id = (auth.uid())::text and l.passed_at is null
    and not exists (select 1 from public.likes back where back.from_id = l.to_id and back.to_id = l.from_id);
$$;
revoke execute on function public.likes_received() from public, anon, authenticated;

-- Le nombre pour tous ; roses visibles par tous ; en gratuit, le premier des autres likes ;
-- avec Plus ou Cercle, tout.
create or replace function public.likes_inbox() returns jsonb
language sql stable security definer set search_path = '' as $$
  with r as (select public.likes_received() as items),
       p as (select see_likes from public.plans where id = public.my_plan_id()),
       roses as (select coalesce(jsonb_agg(e order by n), '[]'::jsonb) as items
                 from r, jsonb_array_elements(r.items) with ordinality as x(e, n) where (e->>'rose')::boolean),
       next_one as (select coalesce(jsonb_agg(e), '[]'::jsonb) as items from (
                 select e from r, jsonb_array_elements(r.items) with ordinality as x(e, n)
                 where not coalesce((e->>'rose')::boolean, false) order by n limit 1) y)
  select jsonb_build_object(
    'count', jsonb_array_length(r.items),
    'roses', jsonb_array_length(roses.items),
    'locked', not p.see_likes,
    'oneByOne', not p.see_likes,
    'items', case when p.see_likes then r.items else roses.items || next_one.items end)
  from r, p, roses, next_one;
$$;

-- « Pas pour moi » sur un like reçu : il disparaît de ma liste, la personne n'est pas prévenue.
create or replace function public.pass_like(from_member text) returns void
language sql security definer set search_path = '' as $$
  update public.likes set passed_at = now()
   where to_id = (auth.uid())::text and from_id = from_member and passed_at is null;
$$;
revoke execute on function public.pass_like(text) from public, anon;
grant execute on function public.pass_like(text) to authenticated;
