-- Nouvelles questions de profil (03/12, benchmark « Les questions et les critères ») :
-- situation, études, tabac, alcool, où je veux vivre (+ horizon), houppa,
-- école des enfants, niveau d'hébreu, ouverture à une personne convertie. Elles deviennent des critères possibles
-- (préférence ou « Non négociable », dans les deux sens), avec la même règle :
-- une réponse compte seulement avec l'accord du membre, cochée pour les
-- suggestions, et jamais « Je préfère ne pas répondre ». Taille et métier
-- s'affichent mais ne servent pas de critère.
-- Même liste que MATCHABLE_FIELDS (packages/shared/src/profile-edit.ts).

create or replace function public.matchable_answers(jl jsonb, consents jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select coalesce(jsonb_object_agg(k, jl -> k ->> 'value'), '{}'::jsonb)
  from unnest(array['practice','partnerImportance','shabbat','holidays','kashrutHome','kashrutOutside',
                    'community','traditionPlace','relationshipIntent','children',
                    'houppa','kidsSchool','livingPlan','moveHorizon','hebrew','conversionOpenness',
                    'situation','education','smoking','drinking']) k
  where coalesce(consents, '{}'::jsonb) ? k
    and jsonb_typeof(jl -> k -> 'value') = 'string'
    and coalesce((jl -> k ->> 'useForMatching')::boolean, false)
    and not coalesce((jl -> k ->> 'preferNotToSay')::boolean, false)
$$;

revoke all on function public.matchable_answers(jsonb, jsonb) from public, anon, authenticated;
