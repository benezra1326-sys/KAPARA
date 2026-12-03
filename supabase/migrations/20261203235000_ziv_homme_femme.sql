-- ZIV : Homme / Femme seulement (Avishay, 03/12). « Non-binaire » est retiré
-- de l'inscription, du profil, de « Qui je recherche » et du Live.
-- État vérifié le 03/12 : aucun vrai compte concerné ; un seul profil de démo
-- (demo-sacha), qui devient une femme qui recherche des hommes. Aucun compte supprimé.

-- 1. Données existantes
update public.members set gender = 'woman', seeks = array['man'], headline = 'Illustratrice jeunesse'
  where id = 'demo-sacha' and is_demo;
update public.members set gender = null where gender is not null and gender not in ('woman', 'man');
update public.members set seeks = array(select s from unnest(seeks) s where s in ('woman', 'man'))
  where exists (select 1 from unnest(seeks) s where s not in ('woman', 'man'));
update public.members set preferences = jsonb_set(preferences, '{genders}',
    coalesce((select jsonb_agg(g) from jsonb_array_elements_text(preferences -> 'genders') g where g in ('woman', 'man')), '[]'::jsonb))
  where jsonb_typeof(preferences -> 'genders') = 'array' and preferences -> 'genders' ? 'nonbinary';
update public.live_presence set want_gender = null where want_gender is not null and want_gender not in ('woman', 'man');

-- 2. Contraintes : plus aucune autre valeur possible
alter table public.members drop constraint if exists members_gender_check;
alter table public.members add constraint members_gender_check check (gender in ('woman', 'man'));
alter table public.members drop constraint if exists members_seeks_binary;
alter table public.members add constraint members_seeks_binary check (seeks <@ array['woman', 'man']::text[]);
alter table public.live_presence drop constraint if exists live_presence_want_gender_check;
alter table public.live_presence add constraint live_presence_want_gender_check check (want_gender in ('woman', 'man'));

-- 3. Valeur par défaut sans genre connu : hommes et femmes
create or replace function public.effective_seeks(m public.members) returns text[]
language sql immutable set search_path = '' as $$
  select case
    when cardinality(m.seeks) > 0 then m.seeks
    when m.gender = 'man' then array['woman']
    when m.gender = 'woman' then array['man']
    else array['woman', 'man']
  end;
$$;
