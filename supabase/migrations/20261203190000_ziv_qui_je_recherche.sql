-- « Qui je recherche » appliqué pour de vrai dans Pour toi (03/12).
-- Avant : seuls la ville et « Je recherche » comptaient ; l'âge et les critères
-- vie juive / projet de vie étaient enregistrés mais ignorés.
-- Même règle que l'API (apps/api/src/discovery/scoring.ts) :
--   * une réponse ne compte que si le membre a donné son accord, l'a cochée
--     « Utiliser pour mes suggestions » et n'a pas choisi « Je préfère ne pas répondre » ;
--   * un critère indispensable s'applique dans les deux sens ; une réponse
--     absente n'exclut jamais personne ;
--   * les préférences souples font remonter les profils, sans en cacher aucun.
-- Les profils de démo n'imposent pas leurs propres critères (fictifs).
-- viewer_seeks_match reste l'unique règle de genre (fil gratuit / payant).

create or replace function public.matchable_answers(jl jsonb, consents jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select coalesce(jsonb_object_agg(k, jl -> k ->> 'value'), '{}'::jsonb)
  from unnest(array['practice','partnerImportance','shabbat','holidays','kashrutHome','kashrutOutside',
                    'community','traditionPlace','relationshipIntent','children']) k
  where coalesce(consents, '{}'::jsonb) ? k
    and jsonb_typeof(jl -> k -> 'value') = 'string'
    and coalesce((jl -> k ->> 'useForMatching')::boolean, false)
    and not coalesce((jl -> k ->> 'preferNotToSay')::boolean, false)
$$;

-- a accepte-t-il b ? (âge et critères indispensables de a)
create or replace function public.prefs_accept(a public.members, b public.members) returns boolean
language plpgsql stable set search_path = '' as $$
declare
  p jsonb := coalesce(a.preferences, '{}'::jsonb);
  ans jsonb;
  yrs int;
  k text;
  accepted jsonb;
begin
  if b.birth_date is not null then
    yrs := extract(year from age(b.birth_date))::int;
    if (p ? 'ageMin') and yrs < (p ->> 'ageMin')::int then return false; end if;
    if (p ? 'ageMax') and yrs > (p ->> 'ageMax')::int then return false; end if;
  end if;
  if jsonb_typeof(p -> 'dealbreakers') is distinct from 'object' then return true; end if;
  ans := public.matchable_answers(b.jewish_life, b.consents);
  for k, accepted in select * from jsonb_each(p -> 'dealbreakers') loop
    if jsonb_typeof(accepted) = 'array' and jsonb_array_length(accepted) > 0
       and ans ? k and not (accepted ? (ans ->> k)) then
      return false;
    end if;
  end loop;
  return true;
end $$;

-- Poids des préférences souples de a satisfaites par b.
create or replace function public.prefs_fit(a public.members, b public.members) returns int
language sql stable set search_path = '' as $$
  select coalesce(sum(least(greatest(coalesce((s.value ->> 'weight')::int, 0), 0), 3)), 0)::int
  from jsonb_each(case when jsonb_typeof(a.preferences -> 'soft') = 'object' then a.preferences -> 'soft' else '{}'::jsonb end) s,
       lateral (select public.matchable_answers(b.jewish_life, b.consents) ans) x
  where x.ans ? s.key and jsonb_typeof(s.value -> 'values') = 'array' and (s.value -> 'values') ? (x.ans ->> s.key)
$$;

revoke all on function public.matchable_answers(jsonb, jsonb) from public, anon, authenticated;
revoke all on function public.prefs_accept(public.members, public.members) from public, anon, authenticated;
revoke all on function public.prefs_fit(public.members, public.members) from public, anon, authenticated;

create or replace function public.for_you(max_count integer default 12, region text default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $function$
declare
  home text := (select region_code from public.members where id = (auth.uid())::text);
  target text := coalesce(nullif(region, ''), home);
  n int := least(greatest(coalesce(max_count, 12), 1), (select picks_per_day from public.plans where id = public.my_plan_id()));
begin
  if auth.uid() is null then raise exception 'signed_out' using errcode = '42501'; end if;
  if target is distinct from home and not public.can_browse_other_city() then
    raise exception 'premium_required' using errcode = 'P0001', hint = 'otherCity';
  end if;
  return (
    with me as (select * from public.members where id = (auth.uid())::text)
    select coalesce(jsonb_agg(public.public_card(m.mem, (auth.uid())::text) order by m.ord), '[]'::jsonb)
    from (
      select v as mem, row_number() over (order by v.is_demo, public.prefs_fit(me, v) desc, v.created_at desc) as ord
      from public.visible_members() v, me
      where v.region_code = target
        and public.viewer_seeks_match(me, v)
        and public.prefs_accept(me, v)
        and (v.is_demo or public.prefs_accept(v, me))
        and not exists (select 1 from public.likes l where l.from_id = me.id and l.to_id = v.id)
      order by v.is_demo, public.prefs_fit(me, v) desc, v.created_at desc
      limit n
    ) m
  );
end $function$;
